import io
import logging
from typing import List, Dict, Any
from pypdf import PdfReader

logger = logging.getLogger(__name__)


def sanitize_pdf_text(text: str) -> str:
    """Loại bỏ ký tự NUL (\\x00) và surrogate lỗi mã hóa để tương thích tuyệt đối với PostgreSQL UTF-8."""
    if not text:
        return ""
    cleaned = text.replace("\x00", "")
    return cleaned.encode("utf-8", "ignore").decode("utf-8")


class PDFParserService:
    """Service trích xuất và tiền xử lý văn bản từ tài liệu PDF / Slide bài giảng."""

    @staticmethod
    def extract_text_from_bytes(file_bytes: bytes) -> Dict[str, Any]:
        """
        Đọc file PDF từ byte buffer, trích xuất text theo từng trang và gộp lại.
        """
        reader = PdfReader(io.BytesIO(file_bytes), strict=False)
        if reader.is_encrypted:
            try:
                decrypted = reader.decrypt("")
            except Exception as exc:
                raise ValueError("Tệp PDF đang được bảo vệ bằng mật khẩu.") from exc
            if not decrypted:
                raise ValueError("Tệp PDF đang được bảo vệ bằng mật khẩu.")

        total_pages = len(reader.pages)
        pages_content: List[Dict[str, Any]] = []
        full_text_chunks: List[str] = []

        for idx, page in enumerate(reader.pages):
            try:
                raw_text = page.extract_text() or ""
            except Exception as exc:
                logger.warning("Không đọc được văn bản trang %d của PDF (%s)", idx + 1, type(exc).__name__)
                raw_text = ""
            safe_text = sanitize_pdf_text(raw_text)
            cleaned_text = "\n".join(
                line.strip() for line in safe_text.splitlines() if line.strip()
            )
            pages_content.append({
                "page_number": idx + 1,
                "text": cleaned_text
            })
            if cleaned_text:
                full_text_chunks.append(f"--- Trang {idx + 1} ---\n{cleaned_text}")

        return {
            "total_pages": total_pages,
            "pages": pages_content,
            "full_text": sanitize_pdf_text("\n\n".join(full_text_chunks)),
        }

    @staticmethod
    def extract_text_from_file(file_path: str) -> Dict[str, Any]:
        with open(file_path, "rb") as f:
            return PDFParserService.extract_text_from_bytes(f.read())
