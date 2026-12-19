from __future__ import annotations

import argparse
import sys
from pathlib import Path

# Permite ejecutar el script desde cualquier carpeta (ej. raíz del repo)
BOT_DIR = Path(__file__).resolve().parent
if str(BOT_DIR) not in sys.path:
    sys.path.insert(0, str(BOT_DIR))

from config import load_config
from inventory_report import format_inventory_message
from sheets_client import SheetsApiError, SheetsClient
from telegram_client import TelegramApiError, TelegramClient


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Lee la planilla de inventario desde Apps Script y envía el estado a Telegram."
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Muestra el mensaje en consola sin enviarlo al canal de Telegram.",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()

    try:
        config = load_config(require_telegram=not args.dry_run, require_sheets=True)
    except ValueError as exc:
        print(f"Error de configuración: {exc}", file=sys.stderr)
        return 1

    sheets = SheetsClient(config.apps_script_url, config.apps_script_token)
    try:
        catalog = sheets.fetch_inventory()
        rentals = sheets.fetch_active_rentals()
    except SheetsApiError as exc:
        print(f"Error leyendo Google Sheets: {exc}", file=sys.stderr)
        return 1

    message = format_inventory_message(catalog, rentals, tz_name=config.timezone)

    if args.dry_run:
        print("--- MODO DRY-RUN (no enviado a Telegram) ---")
        print(message)
        return 0

    telegram = TelegramClient(config.telegram_bot_token)
    try:
        telegram.send_message(config.telegram_channel_id, message)
    except TelegramApiError as exc:
        print(f"Error enviando a Telegram: {exc}", file=sys.stderr)
        return 1

    print(f"Reporte de inventario enviado correctamente al canal {config.telegram_channel_id}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
