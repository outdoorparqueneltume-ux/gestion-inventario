from __future__ import annotations

import hmac
import json
import sys
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from typing import Any

# Permite importar los módulos compartidos desde telegram-bot/
BOT_DIR = Path(__file__).resolve().parent.parent / "telegram-bot"
if str(BOT_DIR) not in sys.path:
    sys.path.insert(0, str(BOT_DIR))

from config import load_config
from inventory_report import format_inventory_message
from sheets_client import SheetsApiError, SheetsClient
from telegram_client import TelegramApiError, TelegramClient

HELP_MESSAGE = (
    "<b>Bot de Inventario — Parque Neltume</b>\n\n"
    "Comandos disponibles:\n"
    "• /inventario — Muestra el estado actual del inventario\n"
    "• /ayuda — Muestra esta ayuda"
)


def extract_command(text: str) -> str:
    """Devuelve el comando en minúsculas sin el sufijo @NombreDelBot."""
    cleaned = text.strip()
    if not cleaned.startswith("/"):
        return ""
    first_token = cleaned.split()[0]
    return first_token.split("@")[0].lower()


def process_update(update: dict[str, Any]) -> dict[str, Any]:
    message = update.get("message") or update.get("edited_message")
    if not isinstance(message, dict):
        return {"ok": True, "ignored": "no_message"}

    chat = message.get("chat") or {}
    chat_id = str(chat.get("id", "")).strip()
    text = str(message.get("text", "")).strip()
    if not chat_id or not text:
        return {"ok": True, "ignored": "empty_message"}

    config = load_config(require_telegram=True, require_channel=False, require_sheets=True)

    if config.allowed_chat_ids and chat_id not in config.allowed_chat_ids:
        return {"ok": True, "ignored": "unauthorized_chat"}

    command = extract_command(text)
    if not command:
        return {"ok": True, "ignored": "not_a_command"}

    telegram = TelegramClient(config.telegram_bot_token)

    if command in ("/start", "/ayuda", "/help"):
        telegram.send_message(chat_id, HELP_MESSAGE)
        return {"ok": True, "handled": command}

    if command == "/inventario":
        sheets = SheetsClient(config.apps_script_url, config.apps_script_token)
        try:
            catalog = sheets.fetch_inventory()
            rentals = sheets.fetch_active_rentals()
            reply = format_inventory_message(catalog, rentals, tz_name=config.timezone)
        except SheetsApiError as exc:
            print(f"[telegram_webhook] Error leyendo Sheets: {exc}", file=sys.stderr)
            reply = "⚠️ No pude consultar el inventario en este momento. Intenta nuevamente."

        telegram.send_message(chat_id, reply)
        return {"ok": True, "handled": "/inventario"}

    return {"ok": True, "ignored": f"unknown_command:{command}"}


class handler(BaseHTTPRequestHandler):
    def _send_json(self, status_code: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:
        self._send_json(
            200,
            {"ok": True, "service": "neltume-telegram-webhook"},
        )

    def do_POST(self) -> None:
        try:
            config = load_config(
                require_telegram=True,
                require_channel=False,
                require_sheets=False,
            )
        except ValueError as exc:
            print(f"[telegram_webhook] Error de configuración: {exc}", file=sys.stderr)
            self._send_json(500, {"ok": False, "error": "server_misconfigured"})
            return

        if config.telegram_webhook_secret:
            received_secret = self.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
            if not hmac.compare_digest(received_secret, config.telegram_webhook_secret):
                self._send_json(403, {"ok": False, "error": "invalid_secret"})
                return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            content_length = 0

        raw_body = self.rfile.read(content_length) if content_length > 0 else b"{}"
        try:
            update = json.loads(raw_body.decode("utf-8"))
        except json.JSONDecodeError:
            self._send_json(400, {"ok": False, "error": "invalid_json"})
            return

        if not isinstance(update, dict):
            self._send_json(400, {"ok": False, "error": "invalid_payload"})
            return

        try:
            result = process_update(update)
            self._send_json(200, result)
        except (TelegramApiError, ValueError) as exc:
            # Devolvemos 200 para evitar reintentos en bucle de Telegram
            print(f"[telegram_webhook] Error procesando update: {exc}", file=sys.stderr)
            self._send_json(200, {"ok": False, "error": "processing_failed"})
