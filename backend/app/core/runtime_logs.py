from collections import deque
from datetime import datetime, timezone
import logging
import re
from threading import Lock

_MAX_ENTRIES = 200
_SECRET_PATTERNS = (
    (re.compile(r"AIza[0-9A-Za-z_-]{15,}"), "[MASKED_GEMINI_KEY]"),
    (re.compile(r"Bearer\s+[A-Za-z0-9._-]{10,}", re.IGNORECASE), "Bearer [MASKED_TOKEN]"),
    (re.compile(r"postgresql(?:\+asyncpg)?://[^\s]+", re.IGNORECASE), "postgresql://[MASKED_DSN]"),
)


def _mask_secrets(text: str) -> str:
    masked = text
    for pattern, repl in _SECRET_PATTERNS:
        masked = pattern.sub(repl, masked)
    return masked


class _RuntimeLogBuffer(logging.Handler):
    def __init__(self) -> None:
        super().__init__(level=logging.INFO)
        self._records: deque[dict] = deque(maxlen=_MAX_ENTRIES)
        self._lock = Lock()
        self._exc_formatter = logging.Formatter()

    def emit(self, record: logging.LogRecord) -> None:
        # Bỏ qua log INFO nhiễu từ thư viện bên ngoài, chỉ giữ WARNING+ của thư viện ngoài và INFO+ của app.*
        if not record.name.startswith(("app", "uvicorn.error")) and record.levelno < logging.WARNING:
            return
        try:
            msg = record.getMessage()
            if record.exc_info and not record.exc_text:
                record.exc_text = self._exc_formatter.formatException(record.exc_info)
            full_msg = f"{msg}\n{record.exc_text}" if record.exc_text else msg
            ts = datetime.fromtimestamp(record.created, tz=timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
            entry = {
                "time": ts,
                "level": record.levelname,
                "logger": record.name,
                "message": _mask_secrets(full_msg)[-2000:],
            }
            with self._lock:
                self._records.append(entry)
        except Exception:
            self.handleError(record)

    def snapshot(self, limit: int = 100, min_level: str | None = None) -> list[dict]:
        min_num = logging.getLevelName(min_level.upper()) if min_level else logging.NOTSET
        if not isinstance(min_num, int):
            min_num = logging.NOTSET
        with self._lock:
            items = list(self._records)
        if min_num > logging.NOTSET:
            items = [item for item in items if logging.getLevelName(item["level"]) >= min_num]
        return list(reversed(items[-max(1, min(limit, _MAX_ENTRIES)):]))


_BUFFER_HANDLER = _RuntimeLogBuffer()


def install_runtime_log_handler() -> None:
    """Gắn bộ đệm nhật ký bộ nhớ nhỏ gọn cho hệ thống (an toàn khi gọi nhiều lần)."""
    root_logger = logging.getLogger()
    if root_logger.level == logging.NOTSET or root_logger.level > logging.INFO:
        root_logger.setLevel(logging.INFO)
    if _BUFFER_HANDLER not in root_logger.handlers:
        root_logger.addHandler(_BUFFER_HANDLER)


def get_runtime_logs(limit: int = 100, min_level: str | None = None) -> list[dict]:
    """Trả về danh sách nhật ký gần nhất từ mới tới cũ."""
    return _BUFFER_HANDLER.snapshot(limit=limit, min_level=min_level)
