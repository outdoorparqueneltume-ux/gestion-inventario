from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def load_dotenv() -> Path | None:
    """Busca y carga variables desde .env (cwd, carpeta telegram-bot o raíz del repo)."""
    candidates = [
        Path.cwd() / ".env",
        Path(__file__).resolve().parent / ".env",
        Path(__file__).resolve().parent.parent / ".env",
    ]
    for path in candidates:
        if path.exists():
            for raw_line in path.read_text(encoding="utf-8").splitlines():
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                key, value = line.split("=", 1)
                os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))
            return path
    return None


@dataclass(frozen=True)
class BotConfig:
    telegram_bot_token: str
    telegram_channel_id: str
    apps_script_url: str
    apps_script_token: str
    timezone: str = "America/Santiago"
    warning_minutes_before: int = 15
    telegram_webhook_secret: str = ""
    allowed_chat_ids: tuple[str, ...] = ()


def load_config(
    *,
    require_telegram: bool = True,
    require_channel: bool = True,
    require_sheets: bool = True,
) -> BotConfig:
    load_dotenv()

    bot_token = os.getenv("TELEGRAM_BOT_TOKEN", "").strip()
    channel_id = os.getenv("TELEGRAM_CHANNEL_ID", "").strip()
    webhook_secret = os.getenv("TELEGRAM_WEBHOOK_SECRET", "").strip()
    allowed_raw = os.getenv("ALLOWED_CHAT_IDS", "").strip()
    allowed_chat_ids = tuple(
        cid.strip() for cid in allowed_raw.split(",") if cid.strip()
    )
    apps_script_url = (
        os.getenv("APPS_SCRIPT_URL", "").strip()
        or os.getenv("VITE_API_URL", "").strip()
    )
    apps_script_token = (
        os.getenv("APPS_SCRIPT_TOKEN", "").strip()
        or os.getenv("VITE_API_TOKEN", "").strip()
    )
    timezone = os.getenv("TIMEZONE", "America/Santiago").strip() or "America/Santiago"

    warning_raw = os.getenv("WARNING_MINUTES_BEFORE", "15").strip()
    try:
        warning_minutes = max(1, int(warning_raw))
    except ValueError:
        warning_minutes = 15

    missing: list[str] = []
    if require_telegram:
        if not bot_token:
            missing.append("TELEGRAM_BOT_TOKEN")
        if require_channel and not channel_id:
            missing.append("TELEGRAM_CHANNEL_ID")
    if require_sheets and not apps_script_url:
        missing.append("APPS_SCRIPT_URL")

    if missing:
        raise ValueError(
            "Faltan variables obligatorias en .env o entorno: " + ", ".join(missing)
        )

    return BotConfig(
        telegram_bot_token=bot_token,
        telegram_channel_id=channel_id,
        apps_script_url=apps_script_url,
        apps_script_token=apps_script_token,
        timezone=timezone,
        warning_minutes_before=warning_minutes,
        telegram_webhook_secret=webhook_secret,
        allowed_chat_ids=allowed_chat_ids,
    )
