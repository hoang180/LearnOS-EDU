import os
import json
import random
from typing import List, Dict, Any, Optional
from app.core.config import settings
from app.services.gemini import generate_content


class QuizGeneratorEngine:
    """
    Engine tự động sinh câu hỏi trắc nghiệm (AI Quiz Generator) từ Khái niệm (Concept)
    và nội dung bài giảng/tài liệu môn học (Document Context).
    
    - Tích hợp Google Gemini (nếu có GEMINI_API_KEY) để sinh câu hỏi sư phạm chuyên sâu.
    - Tích hợp Fallback Heuristic Generator thông minh, đảm bảo hệ thống luôn hoạt động mượt mà.
    """

    @classmethod
    async def generate_questions(
        cls,
        concept_name: str,
        concept_description: str,
        course_title: str = "Machine Learning",
        document_context: Optional[str] = None,
        count: int = 3,
        passages: Optional[List[Any]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Sinh danh sách câu hỏi trắc nghiệm kèm 4 lựa chọn, đáp án đúng, giải thích và độ khó.
        """
        passages_list = list(passages or [])
        if settings.GEMINI_API_KEY:
            try:
                questions = await cls._generate_with_gemini(
                    concept_name, concept_description, course_title, document_context, count, passages_list
                )
                if questions and len(questions) > 0:
                    return questions
            except Exception as e:
                print(f"[Warning] Gemini Quiz Generation failed: {e}. Falling back to Domain Heuristic Generator.")

        return cls._generate_with_heuristic(concept_name, concept_description, course_title, count, passages_list)

    @classmethod
    async def _generate_with_gemini(
        cls,
        concept_name: str,
        concept_description: str,
        course_title: str,
        document_context: Optional[str],
        count: int,
        passages: Optional[List[Any]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Sử dụng Google Gemini API để sinh câu hỏi trắc nghiệm chuẩn cấu trúc JSON, bám sát trích đoạn PDF.
        """
        from google.genai import types

        passages_list = list(passages or [])
        if passages_list:
            blocks = []
            for idx, p in enumerate(passages_list, 1):
                page_info = f"Trang {p.page}" if getattr(p, "page", None) is not None else "Toàn văn"
                blocks.append(f"[Nguồn {idx} | {p.filename} | {page_info}]\n{p.excerpt}")
            context_snippet = "\n\n".join(blocks)
        else:
            context_snippet = (document_context[:3500] if document_context else "")

        prompt = f"""
Bạn là chuyên gia khảo thí và sư phạm Trí tuệ Nhân tạo cho môn học: {course_title}.
Hãy tạo chính xác {count} câu hỏi trắc nghiệm (Multiple Choice) chất lượng cao để kiểm tra mức độ hiểu sâu (Deep Conceptual Understanding) của học viên về khái niệm:

Khái niệm: {concept_name}
Mô tả khái niệm: {concept_description}
Tài liệu tham khảo trích xuất từ giáo trình:
{context_snippet}

YÊU CẦU BẮT BUỘC:
1. Viết toàn bộ câu hỏi, 4 phương án và lời giải thích bằng tiếng Việt tự nhiên (có thể giữ thuật ngữ chuyên ngành gốc trong ngoặc nếu tài liệu nguồn viết bằng tiếng Anh).
2. Mỗi câu hỏi gồm 4 phương án lựa chọn (A, B, C, D).
3. Các phương án sai (distractors) phải mô phỏng chính xác các ngộ nhận phổ biến của sinh viên (common misconceptions), không tạo các đáp án ngớ ngẩn hoặc quá hiển nhiên.
4. Đáp án đúng phải là một trong 4 phương án đó.
5. Lời giải thích (explanation) phải nêu rõ lý do tại sao phương án đó đúng và giải thích ngộ nhận ở các phương án còn lại.
6. Độ khó (difficulty) từ 0.3 (cơ bản/nhận biết) đến 0.85 (tổng hợp/vận dụng).
7. Trả về đúng định dạng JSON list các object theo cấu trúc sau (không kèm markdown code block hoặc text rác):
[
  {{
    "question_text": "Nội dung câu hỏi...",
    "options": ["Phương án A", "Phương án B", "Phương án C", "Phương án D"],
    "correct_answer": "Phương án A",
    "explanation": "Giải thích chi tiết sư phạm...",
    "difficulty": 0.6
  }}
]
"""
        response = await generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.3,
            )
        )

        try:
            raw_text = response.text.strip()
            if raw_text.startswith("```json"):
                raw_text = raw_text[7:]
            if raw_text.endswith("```"):
                raw_text = raw_text[:-3]
            parsed = json.loads(raw_text.strip())
            if isinstance(parsed, list):
                valid_items = []
                for item in parsed:
                    if "question_text" in item and "options" in item and "correct_answer" in item:
                        valid_items.append({
                            "question_text": str(item["question_text"]).strip(),
                            "options": list(item["options"]),
                            "correct_answer": str(item["correct_answer"]).strip(),
                            "explanation": str(item.get("explanation", f"Giải thích cho {concept_name}")).strip(),
                            "difficulty": float(item.get("difficulty", 0.5))
                        })
                return valid_items
        except Exception as e:
            print(f"[Error] Failed to parse Gemini Quiz JSON: {e}")

        return []

    @classmethod
    def _generate_with_heuristic(
        cls,
        concept_name: str,
        concept_description: str,
        course_title: str,
        count: int = 3,
        passages: Optional[List[Any]] = None,
    ) -> List[Dict[str, Any]]:
        """
        Bộ sinh câu hỏi bám sát định nghĩa khái niệm và trích đoạn PDF khi không có kết nối Gemini API.
        """
        desc = concept_description if concept_description else f"Khái niệm cốt lõi trong học phần {course_title}."
        passages_list = list(passages or [])
        source_note = ""
        if passages_list:
            p0 = passages_list[0]
            page_txt = f" (trang {p0.page})" if getattr(p0, "page", None) is not None else ""
            source_note = f" Nguồn tham chiếu: {p0.filename}{page_txt}."
        
        templates = [
            {
                "type": "definition_purpose",
                "question": f"Trong học phần '{course_title}', bản chất và nội dung cốt lõi của '{concept_name}' là gì?",
                "correct": f"Nội dung trọng tâm: {desc}",
                "distractors": [
                    f"Là một quy định hành chính mang tính hình thức, không ảnh hưởng đến hệ thống lý luận của {course_title}.",
                    f"Là quan điểm cá nhân hoàn toàn tách rời khỏi các nguyên lý nền tảng của {course_title}.",
                    f"Là công cụ phụ trợ chỉ được áp dụng trong giai đoạn sơ khai và đã bị bãi bỏ."
                ],
                "explanation": f"Khái niệm '{concept_name}' được xác định rõ: {desc}.{source_note} Các phương án khác mô tả sai lệch bản chất và vai trò học thuật của khái niệm này.",
                "difficulty": 0.45
            },
            {
                "type": "mechanism_operation",
                "question": f"Khi phân tích và vận dụng kiến thức về '{concept_name}', yêu cầu phương pháp luận nào sau đây là quan trọng nhất?",
                "correct": f"Cần đặt '{concept_name}' trong mối liên hệ biện chứng với toàn bộ hệ thống tri thức của môn học.",
                "distractors": [
                    f"Chỉ cần ghi nhớ máy móc câu chữ mà không cần hiểu bối cảnh ra đời và điều kiện thực tiễn.",
                    f"Tách rời '{concept_name}' thành một yếu tố độc lập tuyệt đối không chịu sự chi phối của các quy luật chung.",
                    f"Mặc định rằng nội dung của '{concept_name}' luôn bất biến và áp dụng nguyên mẫu vào mọi tình huống."
                ],
                "explanation": f"Để nắm vững '{concept_name}', người học phải hiểu rõ các điều kiện tiền đề và mối liên hệ bản chất thay vì tiếp cận một cách phiến diện, siêu hình.",
                "difficulty": 0.60
            },
            {
                "type": "tradeoff_pitfall",
                "question": f"Ngộ nhận hoặc sai lầm thường gặp nhất khi nghiên cứu về '{concept_name}' là gì?",
                "correct": f"Đồng nhất bản chất của '{concept_name}' với những biểu hiện hiện tượng bên ngoài mang tính cá biệt.",
                "distractors": [
                    f"Cho rằng '{concept_name}' là tiền đề logic của các phạm trù khoa học tiếp theo.",
                    f"Thừa nhận tính khách quan và tính quy luật nội tại của '{concept_name}'.",
                    f"Đánh giá đúng mức vai trò của '{concept_name}' trong thực tiễn xã hội và chuyên môn."
                ],
                "explanation": f"Ngộ nhận phổ biến là việc nhầm lẫn giữa bản chất quy luật của '{concept_name}' với các hiện tượng ngẫu nhiên, nhất thời.",
                "difficulty": 0.70
            },
            {
                "type": "application_scenario",
                "question": f"Ý nghĩa thực tiễn nổi bật nhất của việc quán triệt và làm chủ khái niệm '{concept_name}' là gì?",
                "correct": f"Cung cấp cơ sở khoa học để đánh giá, định hướng giải pháp và xử lý chính xác các vấn đề thực tiễn nảy sinh.",
                "distractors": [
                    f"Chỉ nhằm mục đích kiểm tra lý thuyết thuần túy mà không có giá trị vận dụng.",
                    f"Thay thế hoàn toàn mọi nguyên tắc và quy luật khách quan khác trong ngành.",
                    f"Giúp giải quyết tất cả mọi vấn đề mà không cần dựa trên điều kiện thực tế."
                ],
                "explanation": f"'{concept_name}' là kim chỉ nam lý luận giúp người học có thế giới quan và phương pháp luận đúng đắn khi giải quyết các vấn đề phức tạp.",
                "difficulty": 0.65
            }
        ]

        selected_templates = templates[:min(count, len(templates))]
        results = []

        for idx, t in enumerate(selected_templates):
            options = [t["correct"]] + t["distractors"]
            random.shuffle(options)
            results.append({
                "question_text": t["question"],
                "options": options,
                "correct_answer": t["correct"],
                "explanation": t["explanation"],
                "difficulty": t["difficulty"]
            })

        return results
