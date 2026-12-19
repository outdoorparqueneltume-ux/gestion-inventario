from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any

BOT_DIR = Path(__file__).resolve().parent
if str(BOT_DIR) not in sys.path:
    sys.path.insert(0, str(BOT_DIR))

from config import load_config


def call_telegram(token: str, method: str, payload: dict[str, Any] | None = None) -> dict[str, Any]:
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"} if payload is not None else {}
    req = urllib.request.Request(url, data=data, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        detail = exc.read().decode("utf-8", errors="ignore")
        raise SystemExit(f"Error HTTP {exc.code} en {method}: {detail}")
    except urllib.error.URLError as exc:
        raise SystemExit(f"Error de conexión en {method}: {exc.reason}")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Registra, consulta o elimina el Webhook de Telegram para Vercel."
    )
    sub = parser.add_subparsers(dest="action", required=True)

    p_set = sub.add_parser("set", help="Registra la URL del webhook en Telegram.")
    p_set.add_argument(
        "url",
        help="URL pública del endpoint (ej. https://tu-app.vercel.app/api/telegram_webhook)",
    )

    sub.add_parser("info", help="Muestra el estado actual del webhook en Telegram.")
    sub.add_parser("delete", help="Elimina el webhook activo.")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    try:
        config = load_config(require_telegram=True, require_channel=False, require_sheets=False)
    except ValueError as exc:
        print(f"Error de configuración: {exc}", file=sys.stderr)
        return 1

    if args.action == "set":
        payload: dict[str, Any] = {
            "url": args.url.strip(),
            "allowed_updates": ["message", "edited_message"],
        }
        if config.telegram_webhook_secret:
            payload["secret_token"] = config.telegram_webhook_secret
        else:
            print(
                "Aviso: TELEGRAM_WEBHOOK_SECRET no está definido en .env; "
                "se registrará el webhook sin secret_token.",
                file=sys.stderr,
            )
        result = call_telegram(config.telegram_bot_token, "setWebhook", payload)
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0

    if args.action == "info":
        result = call_telegram(config.telegram_bot_token, "getWebhookInfo")
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0

    if args.action == "delete":
        result = call_telegram(config.telegram_bot_token, "deleteWebhook", {"drop_pending_updates": False})
        print(json.dumps(result, indent=2, ensure_ascii=False))
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
