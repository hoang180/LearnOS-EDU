import json
import re
import uuid
from typing import List, Dict, Any, Optional
from app.core.config import settings
from app.services.gemini import generate_content


class FlashcardGeneratorEngine:
    """
    Engine AI sinh Flashcards bám sát từng trang tài liệu PDF (Page-Grounded Flashcard Generator).
    """

    @classmethod
    async def generate_flashcards(
        cls,
        concept_name: str,
        concept_description: str,
        course_title: str = "Khoa học Dữ liệu & Trí tuệ Nhân tạo",
        document_context: Optional[str] = None,
        count: int = 4,
        passages: Optional[List[Any]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Sinh danh sách thẻ Flashcards bám sát trích đoạn tài liệu của khái niệm.
        Ưu tiên Google Gemini; fallback sang bộ trích xuất từ đoạn PDF/định nghĩa khi không có API key.
        """
        passages_list = list(passages or [])
        if settings.GEMINI_API_KEY:
            try:
                cards = await cls._generate_with_gemini(
                    concept_name, concept_description, course_title, document_context, count, passages_list
                )
                if cards:
                    return cards
            except Exception as e:
                print(f"[Warning] Gemini Flashcard Generation failed: {e}. Falling back to Grounded Heuristic.")

        return cls._generate_with_heuristic(
            concept_name, concept_description, course_title, count, passages_list
        )

    @classmethod
    async def _generate_with_gemini(
        cls,
        concept_name: str,
        concept_description: str,
        course_title: str,
        document_context: Optional[str],
        count: int,
        passages: List[Any],
    ) -> List[Dict[str, Any]]:
        from google.genai import types

        if passages:
            source_blocks = []
            for idx, p in enumerate(passages, 1):
                page_info = f"Trang {p.page}" if getattr(p, "page", None) is not None else "Toàn văn"
                source_blocks.append(f"[Nguồn {idx} | {p.filename} | {page_info}]\n{p.excerpt}")
            context_snippet = "\n\n".join(source_blocks)
        else:
            context_snippet = (document_context[:3500] if document_context else "(Chưa có trích đoạn PDF)")

        prompt = f"""
Bạn là giảng viên chuyên môn môn "{course_title}".
Hãy tạo chính xác {count} thẻ Flashcard chất lượng cao, giàu kiến thức bài giảng để sinh viên tự kiểm tra trí nhớ (Active Recall) và ôn tập chuyên sâu về khái niệm sau, bám sát NỘI DUNG TÀI LIỆU NGUỒN được cung cấp bên dưới.

THÔNG TIN KHÁI NIỆM:
- Tên khái niệm: {concept_name}
- Mô tả gốc: {concept_description}

TRÍCH ĐOẠN TÀI LIỆU NGUỒN:
{context_snippet}

NGUYÊN TẮC BẮT BUỘC (GIÀU THÔNG TIN, TRÁNH VĂN MẪU AI):
1. Viết toàn bộ thẻ bằng tiếng Việt tự nhiên, trực diện và chính xác theo đúng thuật ngữ, số liệu, công thức, tham số hoặc luận điểm trong tài liệu nguồn (nếu nguồn bằng tiếng Anh, đọc hiểu rồi trình bày bằng tiếng Việt kèm thuật ngữ gốc trong ngoặc khi cần). Có thể dùng Markdown (`**in đậm**`, danh sách `- ...`) và LaTeX (`$...$`) cho công thức.
2. TUYỆT ĐỐI KHÔNG viết các câu ví von sáo rỗng chung chung (như "giống như nền móng công trình", "như chiếc la bàn", "như đường trơn", "không nên học vẹt").
3. Phân bổ thẻ hợp lý qua các nhóm `category` phù hợp nhất với nội dung thật:
   - DEFINITION: Khái niệm, đặc điểm, bản chất, điều kiện hoặc tiêu chí nhận diện chi tiết.
   - FORMULA: Công thức toán học, độ phức tạp, thuật toán, hoặc nguyên lý/quy luật cốt lõi.
   - INTUITION: Cơ chế hoạt động từng bước, cách hiểu bản chất hoặc ví dụ minh họa cụ thể trong bài.
   - PITFALL: Điểm dễ nhầm lẫn, điều kiện giới hạn hoặc ngoại lệ thực sự của khái niệm này.
   - APPLICATION: Tình huống áp dụng, bài toán thực tế hoặc ý nghĩa vận dụng cụ thể.
4. `front_title`: Câu hỏi gợi nhớ cụ thể, đi thẳng vào trọng tâm kiến thức (tối đa 24 từ).
5. `back_definition`: Phần giải thích chi tiết chuẩn bài giảng (60-140 từ): nêu rõ định nghĩa/nguyên lý chính, kèm các ý chốt hoặc công thức/bước thực hiện cụ thể từ giáo trình (nên tách bằng dấu gạch đầu dòng `- ` nếu có nhiều ý để sinh viên dễ đọc).
6. `analogy`: Ví dụ cụ thể, số liệu mẫu hoặc liên hệ thực tế của riêng "{concept_name}" (1-2 câu rõ ràng, có ích cho ôn tập).
7. `pitfall`: 1-2 câu lưu ý phân biệt, điều kiện biên hoặc lỗi sai kỹ thuật thường gặp của "{concept_name}".
8. `source_id`: Số nguyên 1..{max(1, len(passages))} tương ứng với `[Nguồn i]` bạn đã dùng để tạo thẻ (hoặc `null` nếu không có nguồn).
9. `importance`: Số nguyên từ 1 đến 5.

Trả về duy nhất JSON array thuần túy:
[
  {{
    "front_title": "...",
    "category": "DEFINITION",
    "back_definition": "...",
    "analogy": "...",
    "pitfall": "...",
    "importance": 5,
    "source_id": 1
  }}
]
"""
        response = await generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.25,
            )
        )

        try:
            raw_text = (response.text or "").strip()
            if raw_text.startswith("```json"):
                raw_text = raw_text[7:]
            if raw_text.startswith("```"):
                raw_text = raw_text[3:]
            if raw_text.endswith("```"):
                raw_text = raw_text[:-3]
            data = json.loads(raw_text.strip())

            valid_categories = {"DEFINITION", "FORMULA", "INTUITION", "PITFALL", "APPLICATION"}
            normalized_cards = []
            for item in data:
                cat = str(item.get("category", "DEFINITION")).upper()
                if cat not in valid_categories:
                    cat = "DEFINITION"

                src_id = item.get("source_id")
                src_doc_id = None
                src_filename = None
                src_page = None
                src_excerpt = None
                if isinstance(src_id, int) and 1 <= src_id <= len(passages):
                    matched_p = passages[src_id - 1]
                    src_doc_id = matched_p.document_id
                    src_filename = matched_p.filename
                    src_page = matched_p.page
                    src_excerpt = cls._clip_excerpt(matched_p.excerpt, 650)
                elif passages:
                    matched_p = passages[0]
                    src_doc_id = matched_p.document_id
                    src_filename = matched_p.filename
                    src_page = matched_p.page
                    src_excerpt = cls._clip_excerpt(matched_p.excerpt, 650)

                normalized_cards.append({
                    "id": f"fc-{uuid.uuid4().hex[:8]}",
                    "front_title": str(item.get("front_title", f"{concept_name}")).strip(),
                    "category": cat,
                    "back_definition": str(item.get("back_definition", concept_description)).strip(),
                    "analogy": str(item.get("analogy", f"Ví dụ minh họa gắn với {concept_name} trong bài giảng.")).strip(),
                    "pitfall": str(item.get("pitfall", f"Kiểm tra kỹ điều kiện áp dụng của {concept_name}.")).strip(),
                    "importance": max(1, min(5, int(item.get("importance", 4)))),
                    "source_document_id": src_doc_id,
                    "source_filename": src_filename,
                    "source_page": src_page,
                    "source_excerpt": src_excerpt,
                })
            return normalized_cards
        except Exception as err:
            print(f"[Error] Failed to parse Gemini Flashcard JSON: {err}")
            return []

    @classmethod
    def _clip_excerpt(cls, text: str, max_chars: int = 650) -> str:
        if not text:
            return ""
        cleaned = re.sub(r"\s+", " ", text).strip()
        if len(cleaned) <= max_chars:
            return cleaned
        sliced = cleaned[:max_chars]
        last_dot = max(sliced.rfind(". "), sliced.rfind("! "), sliced.rfind("? "))
        if last_dot >= int(max_chars * 0.55):
            return sliced[: last_dot + 1].strip()
        return sliced.rsplit(" ", 1)[0].strip() + "..."

    @classmethod
    def _extract_clean_sentences(cls, text: str) -> List[str]:
        if not text:
            return []
        cleaned = re.sub(r"\s+", " ", text).strip()
        parts = re.split(r"(?<=[.!?])\s+", cleaned)
        return [s.strip() for s in parts if len(s.strip()) >= 24]

    @classmethod
    def _generate_with_heuristic(
        cls,
        concept_name: str,
        concept_description: str,
        course_title: str,
        count: int = 4,
        passages: Optional[List[Any]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Bộ sinh Flashcards bám sát mô tả khái niệm và trích đoạn PDF thật (giàu thông tin bài giảng).
        """
        passages_list = list(passages or [])
        desc = (concept_description or "").strip() or f"Khái niệm trọng tâm trong học phần {course_title}."

        p0 = passages_list[0] if len(passages_list) > 0 else None
        p1 = passages_list[1] if len(passages_list) > 1 else p0
        p2 = passages_list[2] if len(passages_list) > 2 else p1

        p0_sents = cls._extract_clean_sentences(p0.excerpt) if p0 else []
        p1_sents = cls._extract_clean_sentences(p1.excerpt) if p1 else []
        p2_sents = cls._extract_clean_sentences(p2.excerpt) if p2 else []

        def src_meta(p):
            if not p:
                return None, None, None, None
            return p.document_id, p.filename, p.page, cls._clip_excerpt(p.excerpt, 650)

        def build_bullets(base_desc: str, sents: List[str], fallback_bullets: List[str]) -> str:
            chosen = []
            seen = {base_desc.strip().lower()}
            for s in sents:
                if s.lower() not in seen and len(chosen) < 3:
                    seen.add(s.lower())
                    chosen.append(s)
            lines = [f"**Trọng tâm:** {base_desc}"]
            if chosen:
                lines.append("")
                for s in chosen:
                    lines.append(f"- {s}")
            elif fallback_bullets:
                lines.append("")
                for fb in fallback_bullets:
                    lines.append(f"- {fb}")
            return "\n".join(lines)

        excerpt_lead = cls._clip_excerpt(p0.excerpt, 280) if p0 else ""
        excerpt_mech_lead = cls._clip_excerpt(p1.excerpt, 280) if p1 else excerpt_lead

        templates = [
            {
                "category": "DEFINITION",
                "front_title": f"{concept_name}: Định nghĩa chuẩn & các điểm cốt lõi trong bài giảng?",
                "back_definition": build_bullets(
                    desc,
                    p0_sents[:3],
                    [f"Thuộc chương trình **{course_title}**, là kiến thức nền để giải quyết bài tập và phân tích hệ thống."],
                ),
                "analogy": (
                    f"Trích trực tiếp giáo trình ({p0.filename}" + (f" · trang {p0.page}" if p0.page else "") + f"): \"{excerpt_lead}\""
                    if p0 else f"Khi gặp bài toán thuộc chủ đề {concept_name} ({course_title}), hãy kiểm tra định nghĩa trước khi tính toán."
                ),
                "pitfall": f"Tránh học vẹt tên khái niệm; cần đối chiếu đủ các yếu tố đầu vào và tiêu chí phân loại của {concept_name}.",
                "importance": 5,
                "source": p0,
            },
            {
                "category": "INTUITION",
                "front_title": f"Cơ chế hoạt động và luận điểm chính của {concept_name}?",
                "back_definition": build_bullets(
                    p1_sents[0] if p1_sents else f"Trong **{course_title}**, {concept_name} vận hành theo nguyên lý: {desc}",
                    p1_sents[1:4] if len(p1_sents) > 1 else p0_sents[1:3],
                    [
                        f"Liên kết trực tiếp giữa các khái niệm tiền đề và mục tiêu đầu ra của {concept_name}.",
                        "Cần nắm thứ tự các bước biến đổi hoặc quan hệ nhân quả được trình bày trong slide bài giảng.",
                    ],
                ),
                "analogy": (
                    f"Nội dung mở rộng tại {p1.filename}" + (f" (trang {p1.page})" if p1.page else "") + f": \"{excerpt_mech_lead}\""
                    if p1 else f"Đặt {concept_name} vào sơ đồ luồng xử lý từ dữ liệu đầu vào đến kết quả cuối trong {course_title}."
                ),
                "pitfall": f"Không bỏ qua bước trung gian hoặc giả thiết ngầm định khi giải thích cơ chế của {concept_name}.",
                "importance": 4,
                "source": p1,
            },
            {
                "category": "PITFALL",
                "front_title": f"Điều kiện áp dụng & lỗi sai thường gặp ở {concept_name}?",
                "back_definition": build_bullets(
                    f"Khi vận dụng **{concept_name}**, phải đảm bảo điều kiện tiên quyết và ranh giới đúng theo giáo trình.",
                    p2_sents[:2] or p0_sents[-2:],
                    [
                        f"Đối chiếu bản chất: {desc}",
                        "Kiểm tra xem trường hợp thực tế có vi phạm giả thiết mô hình/thuật toán hay không.",
                    ],
                ),
                "analogy": (
                    f"Đối chiếu dẫn chứng tại {p2.filename}" + (f" · trang {p2.page}" if p2.page else "") + "."
                    if p2 else f"So sánh trực tiếp ranh giới khác biệt giữa {concept_name} và khái niệm dễ nhầm trong cùng học phần."
                ),
                "pitfall": f"Dễ mất điểm nếu nhầm điều kiện biên, đảo ngược vai trò tham số hoặc tách rời {concept_name} khỏi ngữ cảnh bài toán.",
                "importance": 5,
                "source": p2,
            },
            {
                "category": "FORMULA",
                "front_title": f"Nguyên lý / Tiêu chuẩn kỹ thuật cần nhớ của {concept_name}?",
                "back_definition": build_bullets(
                    p0_sents[-1] if p0_sents else f"Nguyên lý kỹ thuật của **{concept_name}**: {desc}",
                    p0_sents[:2] if len(p0_sents) > 1 else p1_sents[:2],
                    ["Kiểm tra tính nhất quán về tham số, ký hiệu và đơn vị trước khi thay số hoặc kết luận."],
                ),
                "analogy": f"Thử kiểm chứng với một ví dụ nhỏ bằng tay để xác nhận chiều biến thiên hoặc kết quả của {concept_name}.",
                "pitfall": "Lỗi phổ biến: sai dấu, nhầm thứ tự áp dụng quy tắc hoặc quên chuẩn hóa dữ liệu/tham số.",
                "importance": 4,
                "source": p0,
            },
            {
                "category": "APPLICATION",
                "front_title": f"{concept_name} giải quyết bài toán thực tiễn nào trong {course_title}?",
                "back_definition": build_bullets(
                    f"**Ứng dụng trọng tâm:** {desc}",
                    p2_sents[:2] or p1_sents[:2],
                    [
                        "Xuất hiện trong câu hỏi phân tích tình huống, bài tập thực hành và đánh giá năng lực tổng hợp.",
                        "Giúp chuyển hóa lý thuyết thành quy trình ra quyết định có kiểm chứng.",
                    ],
                ),
                "analogy": f"Xác định đầu vào, mục tiêu tối ưu và tiêu chí đánh giá kết quả khi triển khai {concept_name}.",
                "pitfall": f"Tránh áp dụng máy móc {concept_name} cho mọi bài toán mà không đánh giá độ phù hợp.",
                "importance": 4,
                "source": p1,
            },
        ]

        selected = templates[:max(1, min(count, len(templates)))]
        results = []
        for t in selected:
            doc_id, fname, page, excerpt = src_meta(t["source"])
            results.append({
                "id": f"fc-{uuid.uuid4().hex[:8]}",
                "front_title": t["front_title"],
                "category": t["category"],
                "back_definition": t["back_definition"],
                "analogy": t["analogy"],
                "pitfall": t["pitfall"],
                "importance": t["importance"],
                "source_document_id": doc_id,
                "source_filename": fname,
                "source_page": page,
                "source_excerpt": excerpt,
            })
        return results
