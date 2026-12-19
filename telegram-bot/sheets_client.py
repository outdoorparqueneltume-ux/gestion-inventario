from __future__ import annotations

import json
import urllib.error
import urllib.parse
import urllib.request
import unicodedata
from dataclasses import dataclass, field
from typing import Any

NAME_TO_ITEM_ID: dict[str, str] = {
    "arnes rojo": "arneses-rojos",
    "arneses rojos": "arneses-rojos",
    "arnes azul": "arneses-azules",
    "arneses azules": "arneses-azules",
    "casco gris": "cascos-grises",
    "cascos grises": "cascos-grises",
    "casco blanco": "cascos-blancos",
    "cascos blancos": "cascos-blancos",
}


def normalize_item_id(name: str) -> str:
    ascii_text = (
        unicodedata.normalize("NFKD", name)
        .encode("ascii", "ignore")
        .decode("ascii")
        .lower()
        .strip()
    )
    if ascii_text in NAME_TO_ITEM_ID:
        return NAME_TO_ITEM_ID[ascii_text]
    return "-".join(ascii_text.split())


def _safe_int(value: Any, default: int = 0) -> int:
    try:
        return max(0, int(value))
    except (TypeError, ValueError):
        return default


@dataclass(frozen=True)
class CatalogItem:
    id: str
    name: str
    total: int
    sheet_disponible: int | None = None
    sheet_reservado: int | None = None
    sheet_en_uso: int | None = None


@dataclass(frozen=True)
class Reservation:
    id: str
    item_id: str
    qty: int
    start_time: str
    end_time: str
    owner: str
    status: str
    date: str = ""
    sent_alerts: list[str] = field(default_factory=list)


class SheetsApiError(RuntimeError):
    """Error al comunicarse con la Web App de Google Apps Script."""


class SheetsClient:
    def __init__(self, base_url: str, token: str = "", timeout: int = 15) -> None:
        self.base_url = base_url.strip()
        self.token = token.strip()
        self.timeout = timeout

    def _build_url(self, params: dict[str, str]) -> str:
        parsed = urllib.parse.urlsplit(self.base_url)
        query = dict(urllib.parse.parse_qsl(parsed.query))
        query.update({k: v for k, v in params.items() if v})
        if self.token:
            query["token"] = self.token
        return urllib.parse.urlunsplit(
            (
                parsed.scheme,
                parsed.netloc,
                parsed.path,
                urllib.parse.urlencode(query),
                parsed.fragment,
            )
        )

    def _get_json(self, action: str) -> Any:
        url = self._build_url({"action": action})
        req = urllib.request.Request(
            url,
            headers={"Accept": "application/json", "User-Agent": "neltume-telegram-bot/1.0"},
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                raw = resp.read().decode("utf-8")
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")
            raise SheetsApiError(
                f"Error HTTP {exc.code} al consultar action='{action}': {detail[:200]}"
            ) from exc
        except urllib.error.URLError as exc:
            raise SheetsApiError(
                f"Error de conexión al consultar action='{action}': {exc.reason}"
            ) from exc

        try:
            data = json.loads(raw)
        except json.JSONDecodeError as exc:
            raise SheetsApiError(
                f"Respuesta no válida (no es JSON) para action='{action}': {raw[:200]}"
            ) from exc

        if isinstance(data, dict) and "error" in data:
            raise SheetsApiError(f"Apps Script devolvió error: {data['error']}")
        return data

    @staticmethod
    def _extract_list(
        payload: Any,
        action: str,
        candidate_keys: tuple[str, ...],
    ) -> list[Any]:
        if isinstance(payload, list):
            return payload
        if isinstance(payload, dict):
            for key in candidate_keys:
                value = payload.get(key)
                if isinstance(value, list):
                    return value
        preview = json.dumps(payload, ensure_ascii=False)[:250]
        raise SheetsApiError(
            f"La respuesta de '{action}' debe ser una lista JSON, pero se recibió: {preview}"
        )

    def fetch_inventory(self) -> list[CatalogItem]:
        payload = self._get_json("inventario")
        entries = self._extract_list(
            payload, "inventario", ("inventario", "items", "data", "result", "values")
        )

        items: list[CatalogItem] = []
        for entry in entries:
            if isinstance(entry, dict):
                item_id = str(entry.get("id", "")).strip()
                name = str(entry.get("name", "")).strip()
                if not name:
                    continue
                if not item_id:
                    item_id = normalize_item_id(name)
                items.append(
                    CatalogItem(
                        id=item_id,
                        name=name,
                        total=_safe_int(entry.get("total", 0)),
                    )
                )
            elif isinstance(entry, list) and len(entry) >= 2:
                name = str(entry[0]).strip()
                if not name or name.lower() == "equipamiento":
                    continue
                total = _safe_int(entry[1])
                sheet_disp = _safe_int(entry[2]) if len(entry) >= 3 else None
                sheet_res = _safe_int(entry[3]) if len(entry) >= 4 else None
                sheet_uso = _safe_int(entry[4]) if len(entry) >= 5 else None
                item_id = (
                    str(entry[5]).strip()
                    if len(entry) >= 6 and str(entry[5]).strip()
                    else normalize_item_id(name)
                )
                items.append(
                    CatalogItem(
                        id=item_id,
                        name=name,
                        total=total,
                        sheet_disponible=sheet_disp,
                        sheet_reservado=sheet_res,
                        sheet_en_uso=sheet_uso,
                    )
                )
        return items

    def fetch_active_rentals(self) -> list[Reservation]:
        payload = self._get_json("prestamos")
        entries = self._extract_list(
            payload, "prestamos", ("prestamos", "reservas", "data", "result", "values")
        )

        rentals: list[Reservation] = []
        for entry in entries:
            if isinstance(entry, dict):
                res_id = str(entry.get("id", "")).strip()
                item_id = str(entry.get("itemId", "")).strip()
                status = str(entry.get("status", "")).strip()
                if not res_id or not item_id or status not in ("reservado", "enUso"):
                    continue

                raw_alerts = entry.get("alertasEnviadas", [])
                sent_alerts = (
                    [str(a).strip() for a in raw_alerts if str(a).strip()]
                    if isinstance(raw_alerts, list)
                    else []
                )

                rentals.append(
                    Reservation(
                        id=res_id,
                        item_id=item_id,
                        qty=_safe_int(entry.get("qty", 0)),
                        start_time=str(entry.get("startTime", "")).strip(),
                        end_time=str(entry.get("endTime", "")).strip(),
                        owner=str(entry.get("owner", "")).strip(),
                        status=status,
                        date=str(entry.get("date", "")).strip(),
                        sent_alerts=sent_alerts,
                    )
                )
            elif isinstance(entry, list) and len(entry) >= 8:
                res_id = str(entry[0]).strip()
                status = str(entry[7]).strip()
                if not res_id or res_id.lower() == "id" or status not in ("reservado", "enUso"):
                    continue
                alerts_raw = str(entry[9]).strip() if len(entry) >= 10 else ""
                sent_alerts = [a.strip() for a in alerts_raw.split(",") if a.strip()]
                rentals.append(
                    Reservation(
                        id=res_id,
                        date=str(entry[1]).strip(),
                        item_id=str(entry[2]).strip(),
                        qty=_safe_int(entry[3]),
                        start_time=str(entry[4]).strip(),
                        end_time=str(entry[5]).strip(),
                        owner=str(entry[6]).strip(),
                        status=status,
                        sent_alerts=sent_alerts,
                    )
                )
        return rentals
