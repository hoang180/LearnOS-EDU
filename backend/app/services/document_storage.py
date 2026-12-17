from pathlib import Path, PureWindowsPath

from app.core.config import settings


def pdf_path(stored_path: str) -> Path:
    # Old records use both "./uploads/name.pdf" and Windows path separators.
    root = Path(settings.UPLOAD_DIR).resolve()
    name = PureWindowsPath(stored_path).name
    path = (root / name).resolve()
    if not name or path.parent != root:
        raise ValueError("Đường dẫn PDF không hợp lệ.")
    return path
