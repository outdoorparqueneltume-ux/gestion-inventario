from __future__ import annotations

import html
from dataclasses import dataclass
from datetime import datetime
from zoneinfo import ZoneInfo

from sheets_client import CatalogItem, Reservation

ITEM_ICONS: dict[str, str] = {
    "arneses-rojos": "🔴",
    "arneses-azules": "🔵",
    "cascos-grises": "⚫",
    "cascos-blancos": "⚪",
}


@dataclass(frozen=True)
class ItemStats:
    item: CatalogItem
    disponible: int
    reservado: int
    en_uso: int


def compute_inventory_stats(
    catalog: list[CatalogItem],
    rentals: list[Reservation],
) -> list[ItemStats]:
    stats: list[ItemStats] = []
    for item in catalog:
        if rentals:
            reservado = sum(
                r.qty for r in rentals if r.item_id == item.id and r.status == "reservado"
            )
            en_uso = sum(
                r.qty for r in rentals if r.item_id == item.id and r.status == "enUso"
            )
            disponible = max(0, item.total - reservado - en_uso)
        elif (
            item.sheet_disponible is not None
            and item.sheet_reservado is not None
            and item.sheet_en_uso is not None
        ):
            disponible = item.sheet_disponible
            reservado = item.sheet_reservado
            en_uso = item.sheet_en_uso
        else:
            reservado = 0
            en_uso = 0
            disponible = item.total

        stats.append(
            ItemStats(
                item=item,
                disponible=disponible,
                reservado=reservado,
                en_uso=en_uso,
            )
        )
    return stats


def format_inventory_message(
    catalog: list[CatalogItem],
    rentals: list[Reservation],
    *,
    now: datetime | None = None,
    tz_name: str = "America/Santiago",
) -> str:
    current_time = now or datetime.now(ZoneInfo(tz_name))
    hora = current_time.strftime("%H:%M")

    stats = compute_inventory_stats(catalog, rentals)
    lines = [f"<b>Inventario · {hora}</b>", ""]

    if not stats:
        lines.append("Sin artículos registrados.")
    else:
        for entry in stats:
            icon = ITEM_ICONS.get(entry.item.id, "🎒")
            name = html.escape(entry.item.name)
            detail_parts: list[str] = []
            if entry.reservado > 0:
                detail_parts.append(f"{entry.reservado} res")
            if entry.en_uso > 0:
                detail_parts.append(f"{entry.en_uso} uso")

            detail = f" <i>({' · '.join(detail_parts)})</i>" if detail_parts else ""
            lines.append(
                f"{icon} {name}: <b>{entry.disponible}/{entry.item.total}</b>{detail}"
            )

    reserved_count = sum(1 for r in rentals if r.status == "reservado")
    in_use_count = sum(1 for r in rentals if r.status == "enUso")
    total_active = reserved_count + in_use_count

    if total_active > 0:
        summary_parts: list[str] = []
        if reserved_count > 0:
            summary_parts.append(f"{reserved_count} res")
        if in_use_count > 0:
            summary_parts.append(f"{in_use_count} uso")
        lines.append("")
        lines.append(f"Activos: <b>{total_active}</b> <i>({' · '.join(summary_parts)})</i>")

    return "\n".join(lines)
