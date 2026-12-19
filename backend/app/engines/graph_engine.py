import asyncio
import json
import logging
import re
import unicodedata
from typing import Dict, Any, List, Tuple

from app.core.config import settings
from app.services.gemini import generate_content_with_meta
from app.schemas.graph import (
    ConceptExtractionItem,
    PrerequisiteExtractionItem,
    KnowledgeGraphExtractionResult,
)
from app.engines.graph_validator import GraphValidatorEngine

logger = logging.getLogger(__name__)

_PAGE_SPLIT_RE = re.compile(r"(?m)^--- Trang \d+ ---[ \t]*\r?\n?")
_FRONT_MATTER_MARKERS = (
    "library of congress",
    "cataloging-in-publication",
    "cataloguing in publication",
    "all rights reserved",
    "creative commons",
    "open paths to enriched",
    "title. ii. series",
    "ii. series:",
    "i. title.",
    "phone emergency",
    "printed in ",
    "isbn",
    "issn",
    "© 19",
    "© 20",
    "copyright ©",
)
_NOISE_LINE_MARKERS = _FRONT_MATTER_MARKERS + (
    "http://",
    "https://",
    "www.",
    "@",
    "doi:",
    "preface",
    "acknowledgment",
    "lời nói đầu",
    "mục lục",
    "table of contents",
)


def slugify(text: str) -> str:
    """Chuyển đổi chuỗi tiếng Việt có dấu thành slug ASCII chuẩn."""
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "D")
    text = re.sub(r"[^a-zA-Z0-9\s-]", "", text).strip().lower()
    return re.sub(r"[\s-]+", "-", text).strip("-")[:50]


def is_corrupted_font(text: str) -> bool:
    """Phát hiện các ký tự rác từ font TCVN3 / VNI lỗi thời trong slide cũ."""
    return any(c in text for c in ["©", "µ", "®", "¶", "¾", "»", "§", "«", "lµ", "cña", "nh©n", "®ång", "\uf097"])


def _is_boilerplate_noise(text: str) -> bool:
    """Nhận diện dòng metadata xuất bản, CIP thư mục, số trang hoặc câu bị cắt lửng."""
    low = text.lower().strip()
    if not low or len(low) < 3:
        return True
    if any(m in low for m in _NOISE_LINE_MARKERS):
        return True
    # Chuỗi biên mục dạng "1. Data structures. 2. Abstract data types. I. Title."
    if re.search(r"\b(?:1\.|2\.|3\.)\s+[^.]+\.\s*(?:2\.|3\.|i\.\s+title|ii\.\s+series)", low):
        return True
    # Đường số điện thoại / mã phân loại (9-1-1, QA76.73...)
    if re.search(r"\(\d+-\d+-\d+\)|qa\d+\.\d+", low):
        return True
    # Mục lục có dãy dấu chấm "...... 42"
    if re.search(r"\.{4,}\s*\d*$", low):
        return True
    alpha_chars = sum(1 for c in low if c.isalpha())
    if alpha_chars < max(4, len(low) * 0.45):
        return True
    return False


def clean_title(title: str) -> str:
    """Làm sạch tiêu đề khái niệm khỏi ký tự phân đoạn, bullet, tiền tố chương và số thứ tự."""
    t = re.sub(r"[\r\n]+", " ", title).strip()
    t = re.sub(r"^(?:Chương|Phần|Bài|Chủ đề|Chapter|Section|Unit|Module|Part|Topic|Lecture)\s+[0-9IVXLCDM]+[\.\:\-\s]+", "", t, flags=re.IGNORECASE).strip()
    t = re.sub(r"^[✓•\-\*0-9\.\:\s]+", "", t).strip()
    t = re.sub(r"[\.\:\-\s]+\d{1,3}\.?$", "", t).strip()
    t = re.sub(r"[\?:\.,;\-]+$", "", t).strip()
    t = re.sub(r"\s{2,}", " ", t)
    if t.isupper() and len(t) > 6:
        t = t.title()
    return t


def _clean_json_payload(raw_text: str) -> dict:
    txt = (raw_text or "").strip()
    if txt.startswith("```"):
        txt = re.sub(r"^```(?:json)?\s*", "", txt)
        txt = re.sub(r"\s*```$", "", txt)
    return json.loads(txt.strip())


def _build_extract_digest(text_content: str, max_chars: int = 36000) -> str:
    """
    Lọc bỏ trang bìa/metadata CIP xuất bản và lấy mẫu đều cấu trúc chương mục trên toàn bộ giáo trình,
    giúp Gemini xử lý nhanh không quá thời gian chờ và bao quát cả sách dài hàng trăm trang.
    """
    raw = (text_content or "").strip()
    if not raw:
        return ""

    pages = [p.strip() for p in _PAGE_SPLIT_RE.split(raw) if p.strip()]
    if not pages:
        pages = [raw]

    filtered_pages: list[str] = []
    for idx, page in enumerate(pages):
        low = page.lower()
        fm_hits = sum(1 for marker in _FRONT_MATTER_MARKERS if marker in low)
        # Chỉ bỏ trang đầu mang tính chất bìa/CIP/bản quyền khi tài liệu còn nhiều trang nội dung khác
        if idx < min(8, max(1, len(pages) // 4)) and fm_hits >= 2 and len(pages) > 3:
            continue
        clean_lines = [
            ln.strip()
            for ln in page.splitlines()
            if ln.strip() and not _is_boilerplate_noise(ln) and not is_corrupted_font(ln)
        ]
        if clean_lines:
            filtered_pages.append("\n".join(clean_lines))

    usable_pages = filtered_pages or pages
    joined = "\n\n".join(usable_pages)
    if len(joined) <= max_chars:
        return joined

    # Khi sách dài hơn ngưỡng, lấy mẫu đều các phân đoạn từ đầu tới cuối + các dòng đề mục quan trọng
    sample_count = min(24, len(usable_pages))
    per_page_budget = max(900, max_chars // sample_count)
    selected_chunks: list[str] = []
    for i in range(sample_count):
        page_idx = int(i * (len(usable_pages) - 1) / max(1, sample_count - 1)) if sample_count > 1 else 0
        chunk = usable_pages[page_idx][:per_page_budget]
        selected_chunks.append(f"[Đoạn {page_idx + 1}/{len(usable_pages)}]\n{chunk}")
    return "\n\n".join(selected_chunks)[:max_chars]


class KnowledgeGraphEngine:
    """
    Engine trích xuất Đồ thị Tri thức (Concepts & Prerequisite Edges) từ tài liệu:
    - Sử dụng LLM (Google Gemini Flash) với Structured Output & tóm lược toàn văn bản.
    - Hỗ trợ Dynamic Document Structure Extractor lọc nhiễu cho môi trường kiểm thử / offline.
    - Tự động chuẩn hóa DAG thông qua GraphValidatorEngine.
    """

    @classmethod
    async def extract_from_text(
        cls,
        text_content: str,
        course_title: str = "Khóa học",
    ) -> Tuple[List[ConceptExtractionItem], List[PrerequisiteExtractionItem], List[str]]:
        concepts, edges, topo, _ = await cls.extract_from_text_with_meta(text_content, course_title)
        return concepts, edges, topo

    @classmethod
    async def extract_from_text_with_meta(
        cls,
        text_content: str,
        course_title: str = "Khóa học",
    ) -> Tuple[List[ConceptExtractionItem], List[PrerequisiteExtractionItem], List[str], Dict[str, Any]]:
        """
        Trích xuất concepts, quan hệ tiên quyết và metadata nguồn (gemini hay heuristic_fallback).
        """
        raw_result: KnowledgeGraphExtractionResult
        meta: Dict[str, Any]

        if settings.GEMINI_API_KEY:
            try:
                raw_result, used_model = await cls._extract_with_gemini(text_content, course_title)
                meta = {"source": "gemini", "model": used_model, "fallback_reason": None}
            except Exception as e:
                logger.warning(
                    "KnowledgeGraphEngine Gemini extraction failed (%s: %s); falling back to heuristic.",
                    type(e).__name__,
                    str(e)[:220],
                )
                raw_result = await asyncio.to_thread(cls._extract_with_heuristic, text_content, course_title)
                meta = {
                    "source": "heuristic_fallback",
                    "model": "heuristic",
                    "fallback_reason": f"{type(e).__name__}: {str(e)[:160]}",
                }
        else:
            raw_result = await asyncio.to_thread(cls._extract_with_heuristic, text_content, course_title)
            meta = {
                "source": "heuristic_fallback",
                "model": "heuristic",
                "fallback_reason": "Chưa cấu hình GEMINI_API_KEY",
            }

        # Chuẩn hóa tên khái niệm gọn sạch và chuẩn hóa DAG bằng NetworkX
        cleaned_concepts = []
        seen_slugs = set()
        slug_remap: dict[str, str] = {}
        for item in raw_result.concepts:
            nice_name = clean_title(item.name)[:72]
            if not nice_name or _is_boilerplate_noise(nice_name):
                continue
            new_slug = item.slug.strip() or slugify(nice_name)
            if not new_slug:
                new_slug = slugify(nice_name)
            slug_remap[item.slug] = new_slug
            if new_slug in seen_slugs:
                continue
            seen_slugs.add(new_slug)
            cleaned_concepts.append(
                ConceptExtractionItem(
                    name=nice_name,
                    slug=new_slug,
                    description=(item.description or f"Khái niệm trọng tâm trong {course_title}.").strip()[:500],
                    importance_weight=item.importance_weight,
                )
            )

        remapped_edges = [
            PrerequisiteExtractionItem(
                source_slug=slug_remap.get(e.source_slug, e.source_slug),
                target_slug=slug_remap.get(e.target_slug, e.target_slug),
                confidence_score=e.confidence_score,
                reason=e.reason,
            )
            for e in raw_result.prerequisites
        ]
        sanitized_raw = KnowledgeGraphExtractionResult(
            concepts=cleaned_concepts or raw_result.concepts,
            prerequisites=remapped_edges,
        )

        valid_concepts, valid_edges, topo_order = await asyncio.to_thread(
            GraphValidatorEngine.validate_and_sanitize_graph, sanitized_raw
        )
        return valid_concepts, valid_edges, topo_order, meta

    @classmethod
    async def _extract_with_gemini(
        cls, text_content: str, course_title: str
    ) -> Tuple[KnowledgeGraphExtractionResult, str]:
        """Gọi Google Gemini API để trích xuất Concepts và Prerequisites theo Pydantic schema."""
        from google.genai import types

        digest = await asyncio.to_thread(_build_extract_digest, text_content, 36000)
        prompt = f"""
Bạn là một chuyên gia Sư phạm Trí tuệ Nhân tạo (AI Pedagogical Expert) cho môn học: {course_title}.
Nhiệm vụ của bạn là phân tích tài liệu giáo trình dưới đây và thiết kế Cây Đồ Thị Tri Thức (Knowledge Graph) súc tích, đúng sư phạm.

YÊU CẦU BẮT BUỘC:
1. Danh sách Khái niệm (Concepts):
   - Trích xuất 8 đến 15 khái niệm học thuật trọng tâm phủ đều nội dung cốt lõi của môn '{course_title}'.
   - Đặt `name` THẬT NGẮN GỌN, RÕ RÀNG (2 đến 6 từ, không đánh số chương "1.2", không dấu "...", không cắt nguyên cả câu văn).
   - TUYỆT ĐỐI BỎ QUA metadata xuất bản, trang bìa, ISBN, Library of Congress, Title/Series, lời cảm ơn, hoặc ví dụ vụn vặt (như số điện thoại, tên nhà xuất bản).
   - Nếu tài liệu gốc viết bằng tiếng Anh: trình bày `description` (1-2 câu) bằng tiếng Việt dễ hiểu, và đặt `name` kèm thuật ngữ gốc trong ngoặc (ví dụ: `Danh sách liên kết (Linked List)`, `Cây nhị phân (Binary Tree)`, `Bảng băm (Hash Table)`).
   - `slug` chuẩn hóa không dấu viết thường (ví dụ: `linked-list`, `binary-tree`) và `importance_weight` trong đoạn [0.5, 2.0].

2. Danh sách Quan hệ Tiên quyết (Prerequisites):
   - `source_slug` phải là kiến thức nền BẮT BUỘC học trước `target_slug`, tạo thành đồ thị DAG liên kết mạch lạc từ nền tảng đến nâng cao (không chỉ nối 1 đường thẳng đơn điệu nếu có nhánh song song hợp lý).
   - Cung cấp `confidence_score` trong [0.6, 1.0] và `reason` ngắn gọn bằng tiếng Việt.

Nội dung giáo trình cần phân tích:
{digest}
"""
        response, used_model = await generate_content_with_meta(
            model=settings.GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=KnowledgeGraphExtractionResult,
                temperature=0.1,
            ),
            timeout_seconds=45.0,
        )
        result_dict = _clean_json_payload(response.text)
        return KnowledgeGraphExtractionResult(**result_dict), used_model

    @classmethod
    def _extract_with_heuristic(cls, text: str, course_title: str = "Khóa học") -> KnowledgeGraphExtractionResult:
        """
        Bộ trích xuất cấu trúc văn bản động (Dynamic Document Structure Extractor):
        Lọc bỏ metadata bìa sách/CIP và trích xuất các chủ đề học thuật làm fallback khi không gọi được Gemini.
        """
        raw_concepts = []
        seen_slugs = set()

        # Lọc các dòng sạch trước khi quét đề mục
        all_lines = [l.strip() for l in text.splitlines() if l.strip()]
        clean_lines = [
            l for l in all_lines
            if not l.startswith("---") and not is_corrupted_font(l) and not _is_boilerplate_noise(l)
        ]

        # 1. Phân tích cụm liệt kê khái niệm (bỏ qua dòng CIP / biên mục)
        clean_joined = "\n".join(clean_lines)
        list_match = re.search(
            r"(?:gồm|bao gồm|chứa|các khái niệm|nội dung chính|topics include)\s*[:\-]?\s*([^\n\r.]+)",
            clean_joined,
            re.IGNORECASE,
        )
        if list_match:
            raw_items = re.split(r"[,;]|\bvà\b|\bhoặc\b|\band\b", list_match.group(1))
            for item in raw_items:
                clean = clean_title(item)
                if (
                    3 <= len(clean) <= 55
                    and clean[:1].isupper()
                    and 1 <= len(clean.split()) <= 6
                    and not _is_boilerplate_noise(clean)
                ):
                    s = slugify(clean)
                    if s and s not in seen_slugs and len(s) >= 3:
                        seen_slugs.add(s)
                        raw_concepts.append(ConceptExtractionItem(
                            name=clean,
                            slug=s,
                            description=f"Khái niệm nền tảng trong môn {course_title}.",
                            importance_weight=1.0,
                        ))

        # 2. Phân tích tiêu đề theo cấu trúc đề mục rõ ràng (ưu tiên Chapter/Chương trước, rồi mục đánh số sạch)
        heading_patterns = [
            r"^(?:Chương|Phần|Bài|Chủ đề|Chapter|Section|Unit|Module|Part|Topic|Lecture)\s+[0-9IVXLCDM]+[\.\:\-\s]+(.+)",
            r"^C\d+\.\d+\s*[·:\-\.]\s*([A-ZÀ-Ỹ][^.\n]{4,60})",
            r"^[0-9]+(?:\.[0-9]+)?\s+([A-ZÀ-Ỹ][^.?!]{4,60})$",
            r"^[•\-\*✓]\s*(?:[0-9]+\.?\s*)?([A-ZÀ-Ỹ][^.?!]{4,60})$",
        ]

        for i, line in enumerate(clean_lines):
            if _is_boilerplate_noise(line):
                continue
            for pat in heading_patterns:
                m = re.match(pat, line)
                if m:
                    raw_name = m.group(1).strip()
                    clean = clean_title(raw_name)
                    words = clean.split()
                    if (
                        2 <= len(words) <= 8
                        and 6 <= len(clean) <= 65
                        and not clean.endswith("...")
                        and not _is_boilerplate_noise(clean)
                    ):
                        s = slugify(clean)
                        if s and s not in seen_slugs and len(s) >= 4:
                            seen_slugs.add(s)
                            desc = f"Nội dung trọng tâm về {clean} trong môn học {course_title}."
                            for next_idx in range(i + 1, min(i + 6, len(clean_lines))):
                                nxt = clean_title(clean_lines[next_idx])
                                if nxt and not _is_boilerplate_noise(nxt) and 20 <= len(nxt) <= 220:
                                    desc = nxt
                                    break
                            raw_concepts.append(ConceptExtractionItem(
                                name=clean,
                                slug=s,
                                description=desc,
                                importance_weight=1.2,
                            ))
                    break

        # 3. Nếu chưa đủ khái niệm, quét dòng chữ IN HOA sạch
        if len(raw_concepts) < 4:
            for line in clean_lines:
                if line.isupper() and 2 <= len(line.split()) <= 7 and 8 <= len(line) <= 55 and not line.startswith("TRANG"):
                    clean = clean_title(line)
                    if _is_boilerplate_noise(clean):
                        continue
                    s = slugify(clean)
                    if s and s not in seen_slugs and len(s) >= 4:
                        seen_slugs.add(s)
                        raw_concepts.append(ConceptExtractionItem(
                            name=clean,
                            slug=s,
                            description=f"Chủ đề trọng tâm trong {course_title}.",
                            importance_weight=1.1,
                        ))

        # 4. Nếu tài liệu rỗng/ảnh scan không có lớp text, sinh khung tối thiểu theo Course Title
        if len(raw_concepts) < 3:
            default_topics = [
                f"Tổng quan {course_title}",
                f"Nguyên lý cốt lõi {course_title}",
                f"Vận dụng thực hành {course_title}",
            ]
            for t_name in default_topics:
                s = slugify(t_name)
                if s not in seen_slugs:
                    seen_slugs.add(s)
                    raw_concepts.append(ConceptExtractionItem(
                        name=t_name,
                        slug=s,
                        description=f"Chủ đề nền tảng bắt buộc của học phần {course_title}.",
                        importance_weight=1.0,
                    ))

        concepts = raw_concepts[:12]

        prerequisites = []
        for idx in range(len(concepts) - 1):
            src = concepts[idx]
            tgt = concepts[idx + 1]
            prerequisites.append(PrerequisiteExtractionItem(
                source_slug=src.slug,
                target_slug=tgt.slug,
                confidence_score=0.95,
                reason=f"Khái niệm '{src.name}' là điều kiện nền tảng để hiểu sâu '{tgt.name}'.",
            ))

        if len(concepts) >= 4:
            prerequisites.append(PrerequisiteExtractionItem(
                source_slug=concepts[0].slug,
                target_slug=concepts[2].slug,
                confidence_score=0.90,
                reason=f"Khái niệm mở đầu '{concepts[0].name}' trực tiếp định hướng cho '{concepts[2].name}'.",
            ))

        return KnowledgeGraphExtractionResult(
            concepts=concepts,
            prerequisites=prerequisites,
        )
