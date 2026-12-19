from __future__ import annotations

import json
import urllib.error
import urllib.request
from typing import Any


class TelegramApiError(RuntimeError):
    """Error al enviar mensajes mediante la API de Telegram."""


class TelegramClient:
    def __init__(self, token: str, timeout: int = 15) -> None:
        self.token = token.strip()
        self.timeout = timeout

    def send_message(
        self,
        chat_id: str,
        text: str,
        parse_mode: str = "HTML",
    ) -> dict[str, Any]:
        url = f"https://api.telegram.org/bot{self.token}/sendMessage"
        payload = {
            "chat_id": chat_id,
            "text": text,
            "parse_mode": parse_mode,
        }
        data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:
                result = json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as exc:
            detail = exc.read().decode("utf-8", errors="ignore")
            raise TelegramApiError(
                f"Error HTTP {exc.code} al enviar mensaje a Telegram: {detail[:250]}"
            ) from exc
        except urllib.error.URLError as exc:
            raise TelegramApiError(
                f"Error de conexión con Telegram: {exc.reason}"
            ) from exc

        if not result.get("ok"):
            raise TelegramApiError(f"Telegram devolvió error: {result}")
        return result
