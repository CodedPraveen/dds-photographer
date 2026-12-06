import logging
import json
from datetime import datetime, timezone


class _PrivacySafeJsonFormatter(logging.Formatter):
    def format(self, record: logging.LogRecord) -> str:
        payload = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname.lower(),
            "logger": "dds_ai",
            "event": (
                record.getMessage()
                if record.name == "dds_ai.http"
                and record.getMessage() in {"http_request", "request_failed"}
                else "service_event"
            ),
        }
        for field in ("request_id", "method", "status_code", "duration_ms"):
            value = getattr(record, field, None)
            if value is not None:
                payload[field] = value
        return json.dumps(payload, separators=(",", ":"), ensure_ascii=True)


def setup_logging():
    logging.basicConfig(
        level=logging.INFO,
        format="%(message)s",
        handlers=[logging.StreamHandler()],
    )
    for handler in logging.getLogger().handlers:
        handler.setFormatter(_PrivacySafeJsonFormatter())
