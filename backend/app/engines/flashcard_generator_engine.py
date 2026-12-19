import json
import re
import uuid
from typing import List, Dict, Any, Optional
from app.core.config import settings
from app.services.gemini import generate_content


_VI_DIACRITIC_RE = re.compile(
    r"[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]",
    re.IGNORECASE,
)


def _clean_pdf_text(text: str) -> str:
    """Làm sạch lỗi ngắt dòng dấu gạch nối và ký tự ghép từ PDF."""
    if not text:
        return ""
    cleaned = text.replace("ﬃ", "ffi").replace("ﬀ", "ff").replace("ﬁ", "fi").replace("ﬂ", "fl")
    cleaned = re.sub(r"([A-Za-zÀ-ỹ]{2,})-\s+([a-zà-ỹ]{2,})", r"\1\2", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    return cleaned


def _clean_ui_vietnamese(text: str) -> str:
    """Chuẩn hóa câu tiếng Việt ngắn gọn, loại bỏ ký hiệu & thừa trong văn bản thẻ."""
    cleaned = _clean_pdf_text(text)
    cleaned = re.sub(r"\s+&\s+", " và ", cleaned)
    return cleaned.strip()


def _is_mostly_english(text: str) -> bool:
    """Nhận diện đoạn văn bản chủ yếu là tiếng Anh để tránh dán nguyên văn vào nội dung tiếng Việt."""
    if not text:
        return False
    letters = sum(1 for ch in text if ch.isalpha())
    if letters < 20:
        return False
    vi_count = len(_VI_DIACRITIC_RE.findall(text))
    return (vi_count / letters) < 0.015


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
        from app.services.tutor_sources import _is_toc_or_boilerplate_chunk
        non_toc_passages = [p for p in passages_list if not _is_toc_or_boilerplate_chunk(getattr(p, "excerpt", "") or "")]
        if non_toc_passages:
            passages_list = non_toc_passages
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

NGUYÊN TẮC BẮT BUỘC (RÕ RÀNG, GỌN ĐẸP, 100% TIẾNG VIỆT):
1. Đọc hiểu tài liệu nguồn rồi diễn giải HOÀN TOÀN bằng tiếng Việt tự nhiên, súc tích, dễ học cho sinh viên (nếu tài liệu gốc bằng tiếng Anh, PHẢI dịch ý và tóm lược sang tiếng Việt, chỉ giữ tên thuật ngữ gốc ngắn gọn trong ngoặc khi cần, tuyệt đối KHÔNG chép nguyên đoạn văn tiếng Anh vào thẻ).
2. Trình bày gọn gàng theo chuẩn Active Recall: không lan man, không lặp lại cùng một ý hoặc trích dẫn nguyên văn giữa các ô (`back_definition` và `analogy`), tuyệt đối KHÔNG dùng ký hiệu `&` thay chữ "và", không dùng các câu ví von sáo rỗng (như "nền móng công trình", "chiếc la bàn", "đường trơn", "không nên học vẹt").
3. Có thể dùng Markdown nhẹ (`**in đậm**`, tối đa 3 gạch đầu dòng `- ...`) và LaTeX (`$...$`) cho công thức.
4. Phân bổ thẻ hợp lý qua các nhóm `category` phù hợp nhất với nội dung thật:
   - DEFINITION: Khái niệm, cấu trúc và bản chất cốt lõi.
   - FORMULA: Công thức, độ phức tạp thuật toán hoặc quy luật cần nhớ.
   - INTUITION: Cơ chế hoạt động từng bước hoặc cách hiểu trực quan.
   - PITFALL: Điểm dễ nhầm lẫn, điều kiện biên hoặc ngoại lệ quan trọng.
   - APPLICATION: Tình huống áp dụng thực tế trong bài toán.
5. `front_title`: Câu hỏi gợi nhớ ngắn gọn, rõ trọng tâm bằng tiếng Việt (8-18 từ).
6. `back_definition`: Phần trả lời súc tích, dễ quét bằng mắt (45-95 từ tiếng Việt): nêu 1 câu ý chính rõ ràng kèm tối đa 3 gạch đầu dòng `- ...` chứa cơ chế, độ phức tạp hoặc bước thực hiện.
7. `analogy`: 1-2 câu ví dụ cụ thể hoặc phép so sánh ngắn gọn bằng tiếng Việt giúp nhớ bài, KHÔNG chép lại định nghĩa hay trích dẫn PDF gốc.
8. `pitfall`: 1 câu ngắn cảnh báo lỗi sai kỹ thuật hoặc trường hợp biên hay nhầm của "{concept_name}".
9. `source_id`: Số nguyên 1..{max(1, len(passages))} tương ứng với `[Nguồn i]` bạn đã dùng để tạo thẻ (hoặc `null` nếu không có nguồn).
10. `importance`: Số nguyên từ 1 đến 5.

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

                front = _clean_ui_vietnamese(str(item.get("front_title", f"{concept_name}")))
                back = re.sub(r"\s+&\s+", " và ", _clean_pdf_text(str(item.get("back_definition", concept_description)).strip()))
                # Khôi phục xuống dòng gạch đầu dòng nếu AI trả về Markdown danh sách
                raw_back = re.sub(r"\s+&\s+", " và ", str(item.get("back_definition", concept_description)).strip())
                raw_back = _clean_pdf_text(raw_back) if "\n" not in raw_back else "\n".join(
                    re.sub(r"\s+&\s+", " và ", _clean_pdf_text(line)) for line in raw_back.splitlines()
                ).strip()
                analogy_txt = _clean_ui_vietnamese(
                    str(item.get("analogy", f"Đối chiếu ví dụ minh họa của {concept_name} trong bài giảng."))
                )
                if analogy_txt and raw_back and analogy_txt.lower() in raw_back.lower():
                    analogy_txt = f"Kiểm tra ví dụ minh họa tại nguồn tài liệu đính kèm của {concept_name}."
                pitfall_txt = _clean_ui_vietnamese(
                    str(item.get("pitfall", f"Kiểm tra kỹ điều kiện áp dụng và trường hợp biên của {concept_name}."))
                )

                normalized_cards.append({
                    "id": f"fc-{uuid.uuid4().hex[:8]}",
                    "front_title": front,
                    "category": cat,
                    "back_definition": raw_back,
                    "analogy": analogy_txt,
                    "pitfall": pitfall_txt,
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
    def needs_vietnamese_cleanup(cls, card: Any) -> bool:
        """Nhận diện thẻ seed cũ còn dán nguyên văn tiếng Anh lộn xộn hoặc lặp trích dẫn."""
        if getattr(card, "source_type", None) != "seed":
            return False
        back = str(getattr(card, "back_definition", "") or "")
        analogy = str(getattr(card, "analogy", "") or "")
        if "Nội dung mở rộng tại" in analogy or "Trích trực tiếp giáo trình" in analogy:
            return True
        if _is_mostly_english(back) or "§" in back:
            return True
        return False

    @classmethod
    def _clip_excerpt(cls, text: str, max_chars: int = 650) -> str:
        if not text:
            return ""
        cleaned = _clean_pdf_text(text)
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
        cleaned = _clean_pdf_text(text)
        # Chỉ giữ các câu tiếng Việt tự nhiên; bỏ qua đoạn tiếng Anh dài hoặc tiêu đề mục § bị cắt
        if _is_mostly_english(cleaned):
            return []
        cleaned = re.sub(r"[•§]+\s*\d+(?:\.\d+)*\s*", "", cleaned)
        parts = re.split(r"(?<=[.!?])\s+", cleaned)
        return [s.strip() for s in parts if 24 <= len(s.strip()) <= 260 and not _is_mostly_english(s)]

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
        Bộ sinh Flashcards dự phòng sạch tiếng Việt, bám sát mô tả khái niệm và trỏ trang PDF gốc
        (không dán nguyên văn đoạn tiếng Anh lộn xộn lên mặt thẻ).
        """
        passages_list = list(passages or [])
        from app.services.tutor_sources import _is_toc_or_boilerplate_chunk
        non_toc_passages = [p for p in passages_list if not _is_toc_or_boilerplate_chunk(getattr(p, "excerpt", "") or "")]
        if non_toc_passages:
            passages_list = non_toc_passages
        clean_course = _clean_ui_vietnamese(course_title)
        raw_desc = _clean_ui_vietnamese((concept_description or "").strip())
        if not raw_desc or _is_mostly_english(raw_desc):
            desc = f"Khái niệm trọng tâm thuộc học phần {clean_course}, dùng làm nền tảng phân tích cơ chế và giải bài tập chuyên đề."
        else:
            desc = raw_desc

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

        def src_ref(p) -> str:
            if not p:
                return f"học phần {clean_course}"
            page_txt = f" (trang {p.page})" if getattr(p, "page", None) is not None else ""
            return f"tài liệu {p.filename}{page_txt}"

        def build_bullets(base_desc: str, sents: List[str], fallback_bullets: List[str]) -> str:
            chosen = []
            seen = {base_desc.strip().lower()}
            for s in sents:
                if s.lower() not in seen and len(chosen) < 2:
                    seen.add(s.lower())
                    chosen.append(s)
            lines = [f"**Trọng tâm:** {base_desc}"]
            bullets = chosen if chosen else fallback_bullets
            if bullets:
                lines.append("")
                for b in bullets[:3]:
                    lines.append(f"- {b}")
            return "\n".join(lines)

        templates = [
            {
                "category": "DEFINITION",
                "front_title": f"{concept_name} là gì và giữ vai trò gì trong bài học?",
                "back_definition": build_bullets(
                    desc,
                    p0_sents[:2],
                    [
                        f"Là thành phần kiến thức nền trong học phần **{clean_course}**.",
                        "Cần nắm rõ đặc trưng cấu tạo, điều kiện áp dụng và mục tiêu xử lý chính của khái niệm.",
                    ],
                ),
                "analogy": f"Mở trang trích dẫn tại {src_ref(p0)} để đối chiếu định nghĩa đầy đủ và bấm \"Tạo lại bằng AI\" nếu muốn AI tóm lược sâu hơn từ giáo trình.",
                "pitfall": f"Cần phân biệt rõ định nghĩa chuẩn của {concept_name} với các khái niệm cùng nhóm tránh học thuộc tên gọi rời rạc.",
                "importance": 5,
                "source": p0,
            },
            {
                "category": "INTUITION",
                "front_title": f"Cơ chế vận hành từng bước của {concept_name} diễn ra như thế nào?",
                "back_definition": build_bullets(
                    p1_sents[0] if p1_sents else f"Trong **{clean_course}**, {concept_name} hoạt động theo nguyên lý: {desc}",
                    p1_sents[1:3] if len(p1_sents) > 1 else p0_sents[1:3],
                    [
                        "Xác định trạng thái đầu vào, thao tác xử lý trung gian và kết quả đầu ra ở mỗi bước.",
                        "Liên kết trực tiếp với các khái niệm tiên quyết đứng trước trong bản đồ tri thức.",
                    ],
                ),
                "analogy": f"Thử mô phỏng lại một luồng chạy mẫu với dữ liệu nhỏ, sau đó đối chiếu sơ đồ tại {src_ref(p1)}.",
                "pitfall": f"Không bỏ qua bước trung gian hay giả thiết ngầm định khi giải thích cơ chế của {concept_name}.",
                "importance": 4,
                "source": p1,
            },
            {
                "category": "PITFALL",
                "front_title": f"Điều kiện áp dụng và lỗi dễ nhầm khi dùng {concept_name}?",
                "back_definition": build_bullets(
                    f"Khi vận dụng **{concept_name}**, cần kiểm tra chặt điều kiện tiên quyết và trường hợp biên trước khi kết luận.",
                    p2_sents[:2] or p0_sents[-2:],
                    [
                        f"Bản chất cần giữ đúng: {desc}",
                        "Kiểm tra ngoại lệ, kích thước dữ liệu biên hoặc giả thiết có bị vi phạm trong bài toán hay không.",
                    ],
                ),
                "analogy": f"So sánh ranh giới khác biệt giữa {concept_name} và khái niệm dễ nhầm ngay trong {src_ref(p2)}.",
                "pitfall": f"Dễ mất điểm khi đảo ngược điều kiện biên hoặc áp dụng {concept_name} sai ngữ cảnh.",
                "importance": 5,
                "source": p2,
            },
            {
                "category": "FORMULA",
                "front_title": f"Nguyên lý, công thức hoặc độ phức tạp cần nhớ của {concept_name}?",
                "back_definition": build_bullets(
                    p0_sents[-1] if p0_sents else f"Thông số và nguyên lý kỹ thuật cốt lõi của **{concept_name}**: {desc}",
                    p0_sents[:2] if len(p0_sents) > 1 else p1_sents[:2],
                    ["Kiểm tra nhất quán ký hiệu, đơn vị và chi phí thời gian hoặc không gian trước khi kết luận."],
                ),
                "analogy": f"Tự thử kiểm chứng công thức hoặc độ phức tạp trên một ví dụ nhỏ ở {src_ref(p0)}.",
                "pitfall": "Lỗi thường gặp là nhầm bậc đánh giá trường hợp trung bình với trường hợp xấu nhất hoặc quên điều kiện ràng buộc.",
                "importance": 4,
                "source": p0,
            },
            {
                "category": "APPLICATION",
                "front_title": f"{concept_name} giải quyết bài toán thực tế nào trong {clean_course}?",
                "back_definition": build_bullets(
                    f"Ứng dụng trọng tâm của {concept_name}: {desc}",
                    p2_sents[:2] or p1_sents[:2],
                    [
                        "Thường xuất hiện trong các bài toán phân tích tình huống, tối ưu xử lý và câu hỏi tổng hợp.",
                        "Giúp lựa chọn đúng cấu trúc, mô hình hoặc phương án phù hợp cho từng yêu cầu.",
                    ],
                ),
                "analogy": f"Đối chiếu đầu vào, mục tiêu tối ưu và tiêu chí đánh giá của {concept_name} tại {src_ref(p1)}.",
                "pitfall": f"Tránh áp dụng máy móc {concept_name} cho mọi bài toán mà không cân nhắc chi phí đánh đổi.",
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
