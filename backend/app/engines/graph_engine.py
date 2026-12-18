import asyncio
import os
import json
import re
import unicodedata
from typing import Dict, Any, List, Tuple
from app.core.config import settings
from app.services.gemini import generate_content
from app.schemas.graph import (
    ConceptExtractionItem,
    PrerequisiteExtractionItem,
    KnowledgeGraphExtractionResult
)
from app.engines.graph_validator import GraphValidatorEngine


def slugify(text: str) -> str:
    """Chuyển đổi chuỗi tiếng Việt có dấu thành slug ASCII chuẩn."""
    text = unicodedata.normalize('NFD', text)
    text = ''.join(c for c in text if unicodedata.category(c) != 'Mn')
    text = text.replace('đ', 'd').replace('Đ', 'D')
    text = re.sub(r'[^a-zA-Z0-9\s-]', '', text).strip().lower()
    return re.sub(r'[\s-]+', '-', text).strip('-')[:50]


def is_corrupted_font(text: str) -> bool:
    """Phát hiện các ký tự rác từ font TCVN3 / VNI lỗi thời trong slide cũ."""
    return any(c in text for c in ['©', 'µ', '®', '¶', '¾', '»', '§', '«', 'lµ', 'cña', 'nh©n', '®ång', '\uf097'])


def clean_title(title: str) -> str:
    """Làm sạch tiêu đề khái niệm khỏi ký tự phân đoạn, bullet và số thứ tự."""
    t = re.sub(r'[\r\n]+', ' ', title).strip()
    t = re.sub(r'^[✓•\-\*0-9\.\:\s]+', '', t).strip()
    t = re.sub(r'[\?:\.]+$', '', t).strip()
    if t.isupper() and len(t) > 6:
        t = t.title()
    return t


class KnowledgeGraphEngine:
    """
    Engine trích xuất Đồ thị Tri thức (Concepts & Prerequisite Edges) từ tài liệu:
    - Sử dụng LLM (Google Gemini Flash) với Structured Output.
    - Hỗ trợ Dynamic Document Structure Extractor cho môi trường kiểm thử / offline.
    - Tự động chuẩn hóa DAG thông qua GraphValidatorEngine.
    """

    @classmethod
    async def extract_from_text(
        cls,
        text_content: str,
        course_title: str = "Khóa học"
    ) -> Tuple[List[ConceptExtractionItem], List[PrerequisiteExtractionItem], List[str]]:
        """
        Trích xuất concepts và quan hệ tiên quyết từ văn bản tài liệu của môn học.
        """
        raw_result: KnowledgeGraphExtractionResult

        if settings.GEMINI_API_KEY:
            try:
                raw_result = await cls._extract_with_gemini(text_content, course_title)
            except Exception as e:
                print(f"[Warning] Gemini API failed: {e}. Fallback to dynamic document structure extractor.")
                raw_result = await asyncio.to_thread(cls._extract_with_heuristic, text_content, course_title)
        else:
            raw_result = await asyncio.to_thread(cls._extract_with_heuristic, text_content, course_title)

        # Chuẩn hóa đồ thị bằng NetworkX (loại bỏ cycle, kiểm tra DAG, tính topological order)
        valid_concepts, valid_edges, topo_order = await asyncio.to_thread(
            GraphValidatorEngine.validate_and_sanitize_graph, raw_result
        )
        return valid_concepts, valid_edges, topo_order

    @classmethod
    async def _extract_with_gemini(cls, text_content: str, course_title: str) -> KnowledgeGraphExtractionResult:
        """
        Gọi Google Gemini API để trích xuất Concepts và Prerequisites theo Pydantic schema.
        """
        from google.genai import types

        
        prompt = f"""
Bạn là một chuyên gia Sư phạm Trí tuệ Nhân tạo (AI Pedagogical Expert) cho môn học: {course_title}.
Nhiệm vụ của bạn là phân tích tài liệu bài giảng dưới đây và trích xuất một Cây Đồ Thị Tri Thức (Knowledge Graph):

Yêu cầu chi tiết:
1. Danh sách Khái niệm (Concepts):
   - Trích xuất các khái niệm học thuật trọng tâm (5-15 khái niệm) PHÙ HỢP CHÍNH XÁC VỚI NỘI DUNG TÀI LIỆU VÀ MÔN HỌC '{course_title}'.
   - TUYỆT ĐỐI KHÔNG sinh khái niệm của môn học khác hoặc Machine Learning nếu tài liệu không đề cập.
   - Mỗi khái niệm cần có tên (name), định danh chuẩn hóa viết thường không dấu (slug, ví dụ: linear-regression hoặc van-de-dan-toc), định nghĩa bản chất (description) và độ quan trọng (importance_weight từ 0.5 đến 2.0).
   - Nếu tài liệu nguồn viết bằng tiếng Anh: trình bày `description` bằng tiếng Việt tự nhiên và ghi kèm thuật ngữ gốc trong ngoặc ở `name` (ví dụ: `Quá khớp (Overfitting)` hoặc giữ thuật ngữ chuẩn như `Gradient Descent`) để giữ liên kết tra cứu chính xác với tài liệu gốc.

2. Danh sách Quan hệ Tiên quyết (Prerequisites):
   - Xác định rõ mối quan hệ: Khái niệm A (source_slug) là điều kiện TIÊN QUYẾT BẮT BUỘC để hiểu được Khái niệm B (target_slug).
   - Đảm bảo tính sư phạm thực tế và không tạo chu trình lặp (DAG).
   - Cung cấp confidence_score (từ 0.0 đến 1.0) và lý do sư phạm (reason).

Nội dung tài liệu cần phân tích:
{text_content[:settings.MAX_EXTRACT_CHARS]}
"""
        model_name = settings.GEMINI_MODEL
        try:
            response = await generate_content(
                model=model_name,
                contents=prompt,
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=KnowledgeGraphExtractionResult,
                    temperature=0.1
                ),
            )
        except Exception as e:
            # Fallback sang gemini-1.5-flash nếu model gemini-2.0-flash gặp giới hạn quota hoặc khu vực
            if model_name != "gemini-1.5-flash":
                print(f"[Warning] Gemini {model_name} failed: {e}. Thử lại với gemini-1.5-flash...")
                response = await generate_content(
                    model="gemini-1.5-flash",
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        response_mime_type="application/json",
                        response_schema=KnowledgeGraphExtractionResult,
                        temperature=0.1
                    ),
                )
            else:
                raise e

        result_dict = json.loads(response.text)
        return KnowledgeGraphExtractionResult(**result_dict)

    @classmethod
    def _extract_with_heuristic(cls, text: str, course_title: str = "Khóa học") -> KnowledgeGraphExtractionResult:
        """
        Bộ trích xuất cấu trúc văn bản động (Dynamic Document Structure Extractor):
        Phân tích chính xác nội dung tài liệu đã upload và tiêu đề khóa học để tạo Concepts & Prerequisites,
        tuyệt đối không hardcode khái niệm sai lệch môn học.
        """
        raw_concepts = []
        seen_slugs = set()

        # 1. Phân tích cụm liệt kê khái niệm (ví dụ: 'gồm X, Y và Z')
        list_match = re.search(
            r'(?:gồm|bao gồm|chứa|các khái niệm|nội dung chính|như)\s*[:\-]?\s*([^\n\r.]+)',
            text,
            re.IGNORECASE
        )
        if list_match:
            raw_items = re.split(r'[,;]|\bvà\b|\bhoặc\b|\band\b', list_match.group(1))
            for item in raw_items:
                clean = clean_title(item)
                if 3 <= len(clean) <= 60 and not is_corrupted_font(clean) and len(clean.split()) <= 6:
                    s = slugify(clean)
                    if s and s not in seen_slugs and len(s) >= 3:
                        seen_slugs.add(s)
                        raw_concepts.append(ConceptExtractionItem(
                            name=clean,
                            slug=s,
                            description=f"Khái niệm nền tảng trong môn {course_title}.",
                            importance_weight=1.0
                        ))

        # 2. Phân tích tiêu đề theo cấu trúc đề mục (Chương, Phần, La Mã I/II/III, Đánh số 1./2.)
        heading_patterns = [
            r'^(?:Chương|Phần|Bài|Chủ đề|Chapter|Section|Unit|Module|Part|Topic|Lecture)\s+[0-9IVXLCDM]+[\.\:\-\s]+(.+)',
            r'^[I|V|X]+\.\s+(.+)',
            r'^[0-9]+\.\s+([A-ZÀ-Ỹ].+)',
            r'^[•\-\*✓]\s*(?:[0-9]+\.?\s*)?([A-ZÀ-Ỹ].+)',
        ]

        lines = [l.strip() for l in text.split('\n') if l.strip()]
        for i, line in enumerate(lines):
            if line.startswith('---') or is_corrupted_font(line):
                continue
            for pat in heading_patterns:
                m = re.match(pat, line)
                if m:
                    raw_name = m.group(1).strip()
                    clean = clean_title(raw_name)
                    words = clean.split()
                    if 2 <= len(words) <= 10 and 6 <= len(clean) <= 70 and not is_corrupted_font(clean):
                        s = slugify(clean)
                        if s and s not in seen_slugs and len(s) >= 4:
                            seen_slugs.add(s)
                            desc = f"Nội dung trọng tâm về {clean} trong môn học {course_title}."
                            for next_idx in range(i + 1, min(i + 6, len(lines))):
                                nxt = clean_title(lines[next_idx])
                                if nxt and not nxt.startswith('---') and not is_corrupted_font(nxt) and 20 <= len(nxt) <= 250:
                                    desc = nxt
                                    break
                            raw_concepts.append(ConceptExtractionItem(
                                name=clean,
                                slug=s,
                                description=desc,
                                importance_weight=1.2
                            ))
                    break

        # 3. Nếu chưa đủ khái niệm, quét các dòng tiêu đề chữ in hoa
        if len(raw_concepts) < 4:
            for line in lines:
                if line.isupper() and 2 <= len(line.split()) <= 8 and 8 <= len(line) <= 60 and not line.startswith('TRANG'):
                    clean = clean_title(line)
                    s = slugify(clean)
                    if s and s not in seen_slugs and len(s) >= 4:
                        seen_slugs.add(s)
                        raw_concepts.append(ConceptExtractionItem(
                            name=clean,
                            slug=s,
                            description=f"Chủ đề trọng tâm trong {course_title}.",
                            importance_weight=1.1
                        ))

        # 4. Nếu tài liệu rỗng hoặc không trích xuất được đề mục nào, sinh khái niệm dựa trên chính Course Title
        if len(raw_concepts) < 3:
            default_topics = [
                f"Tổng quan & Cơ sở lý luận {course_title}",
                f"Nguyên lý & Nội dung cốt lõi của {course_title}",
                f"Phương pháp vận dụng & Thực tiễn trong {course_title}"
            ]
            for t_name in default_topics:
                s = slugify(t_name)
                if s not in seen_slugs:
                    seen_slugs.add(s)
                    raw_concepts.append(ConceptExtractionItem(
                        name=t_name,
                        slug=s,
                        description=f"Chủ đề nền tảng bắt buộc của học phần {course_title}.",
                        importance_weight=1.0
                    ))

        # Giới hạn tối đa 12 concepts trọng tâm
        concepts = raw_concepts[:12]

        # 5. Xây dựng đồ thị có hướng (DAG) tiên quyết hợp lý giữa các khái niệm liên tiếp
        prerequisites = []
        for idx in range(len(concepts) - 1):
            src = concepts[idx]
            tgt = concepts[idx + 1]
            prerequisites.append(PrerequisiteExtractionItem(
                source_slug=src.slug,
                target_slug=tgt.slug,
                confidence_score=0.95,
                reason=f"Khái niệm '{src.name}' là điều kiện nền tảng để hiểu sâu '{tgt.name}'."
            ))

        # Nếu có từ 4 concepts trở lên, thêm một số cạnh phụ thuộc bổ trợ để đồ thị phong phú
        if len(concepts) >= 4:
            prerequisites.append(PrerequisiteExtractionItem(
                source_slug=concepts[0].slug,
                target_slug=concepts[2].slug,
                confidence_score=0.90,
                reason=f"Khái niệm mở đầu '{concepts[0].name}' trực tiếp định hướng cho '{concepts[2].name}'."
            ))

        return KnowledgeGraphExtractionResult(
            concepts=concepts,
            prerequisites=prerequisites
        )

