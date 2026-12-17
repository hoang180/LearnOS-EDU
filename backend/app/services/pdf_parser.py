import io
from typing import List, Dict, Any
from pypdf import PdfReader


class PDFParserService:
    """Service trích xuất và tiền xử lý văn bản từ tài liệu PDF / Slide bài giảng."""

    @staticmethod
    def extract_text_from_bytes(file_bytes: bytes) -> Dict[str, Any]:
        """
        Đọc file PDF từ byte buffer, trích xuất text theo từng trang và gộp lại.
        """
        reader = PdfReader(io.BytesIO(file_bytes))
        total_pages = len(reader.pages)
        pages_content: List[Dict[str, Any]] = []
        full_text_chunks: List[str] = []

        for idx, page in enumerate(reader.pages):
            text = page.extract_text() or ""
            # Chuẩn hóa khoảng trắng và dòng trống thừa
            cleaned_text = "\n".join(
                line.strip() for line in text.splitlines() if line.strip()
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
            "full_text": "\n\n".join(full_text_chunks)
        }

    @staticmethod
    def extract_text_from_file(file_path: str) -> Dict[str, Any]:
        with open(file_path, "rb") as f:
            return PDFParserService.extract_text_from_bytes(f.read())
