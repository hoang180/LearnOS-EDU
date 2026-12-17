import json
from typing import Dict, Any, List, Optional
from pydantic import BaseModel, Field
from app.core.config import settings
from app.services.gemini import generate_content


class MisconceptionAnalysisResult(BaseModel):
    error_type: str = Field(description="Phân loại: 'PREREQUISITE_GAP', 'MISCONCEPTION', hoặc 'CARELESS'")
    pedagogical_feedback: str = Field(description="Lời giải thích sư phạm chỉ ra bản chất tại sao câu trả lời đó chưa đúng")
    root_cause_concept: Optional[str] = Field(default=None, description="Khái niệm gốc rễ gây ra lỗi (nếu là Prerequisite Gap)")
    remediation_suggestion: str = Field(description="Hành động khắc phục gợi ý cho người học")


class MisconceptionEngine:
    """
    Engine phân tích lỗi sai và phát hiện Misconception (Mistake Intelligence):
    - Không đối xử mọi câu sai như nhau.
    - Phân biệt giữa hổng kiến thức tiên quyết, hiểu sai bản chất, và bất cẩn.
    - Hỗ trợ cả LLM (Gemini) và Heuristic Rule-Based Mode.
    """

    @classmethod
    async def analyze_error(
        cls,
        concept_name: str,
        question_text: str,
        correct_answer: str,
        user_answer: str,
        explanation: str,
        prerequisite_names: List[str] = [],
        force_heuristic: bool = False
    ) -> MisconceptionAnalysisResult:
        """
        Phân tích câu trả lời sai của người học.
        """
        if settings.GEMINI_API_KEY and not force_heuristic:
            try:
                return await cls._analyze_with_gemini(
                    concept_name, question_text, correct_answer,
                    user_answer, explanation, prerequisite_names
                )
            except Exception as e:
                print(f"[Warning] Gemini Misconception analysis failed: {e}. Fallback to rule-based.")
                return cls._analyze_with_heuristic(
                    concept_name, question_text, correct_answer,
                    user_answer, explanation, prerequisite_names
                )
        else:
            return cls._analyze_with_heuristic(
                concept_name, question_text, correct_answer,
                user_answer, explanation, prerequisite_names
            )

    @classmethod
    async def _analyze_with_gemini(
        cls,
        concept_name: str,
        question_text: str,
        correct_answer: str,
        user_answer: str,
        explanation: str,
        prerequisite_names: List[str]
    ) -> MisconceptionAnalysisResult:
        from google.genai import types


        prereq_str = ", ".join(prerequisite_names) if prerequisite_names else "Không có"
        prompt = f"""
Bạn là chuyên gia Phân tích Tâm lý Học tập và Sư phạm Trí tuệ Nhân tạo.
Người học vừa làm SAI một câu hỏi trong môn học. Hãy phân tích bản chất lỗi sai:

THÔNG TIN:
- Khái niệm đang học: {concept_name}
- Các khái niệm tiên quyết (Prerequisites): {prereq_str}
- Câu hỏi: {question_text}
- Đáp án đúng: {correct_answer}
- Đáp án người học chọn: {user_answer}
- Giải thích chuẩn: {explanation}

NHIỆM VỤ:
1. Phân loại lỗi sai thành đúng 1 trong 3 nhóm:
   - 'PREREQUISITE_GAP': Nếu người học chọn sai do bị hổng hoặc nhầm lẫn kiến thức ở một trong các khái niệm tiên quyết ({prereq_str}).
   - 'MISCONCEPTION': Nếu người học hiểu sai bản chất khái niệm chính (ví dụ nhầm lẫn định nghĩa, quy luật hoặc điều kiện áp dụng).
   - 'CARELESS': Nếu người học hiểu bài nhưng bất cẩn tính nhầm hoặc đọc lướt đề.
2. Viết lời phản hồi sư phạm (pedagogical_feedback) giải thích nhẹ nhàng, giúp người học nhận ra điểm mâu thuẫn trong tư duy.
3. Đề xuất hành động khắc phục cụ thể (remediation_suggestion).
"""
        response = await generate_content(
            model=settings.GEMINI_MODEL,
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=MisconceptionAnalysisResult,
                temperature=0.1
            ),
        )

        return MisconceptionAnalysisResult(**json.loads(response.text))

    @classmethod
    def _analyze_with_heuristic(
        cls,
        concept_name: str,
        question_text: str,
        correct_answer: str,
        user_answer: str,
        explanation: str,
        prerequisite_names: List[str]
    ) -> MisconceptionAnalysisResult:
        """
        Bộ quy tắc phân loại dựa trên phân tích từ khóa và quan hệ tiên quyết.
        """
        user_ans_lower = str(user_answer).lower()
        q_lower = question_text.lower()

        # Kiểm tra xem có liên quan đến khái niệm tiên quyết hay không
        matched_prereq = None
        for prereq in prerequisite_names:
            # Tách cụm từ (ví dụ: "Chain Rule", "Quy tắc chuỗi" từ "Quy tắc chuỗi (Chain Rule)")
            terms = [prereq.lower()]
            if "(" in prereq and ")" in prereq:
                inside = prereq[prereq.find("(") + 1 : prereq.find(")")].strip().lower()
                outside = prereq[: prereq.find("(")].strip().lower()
                terms.extend([inside, outside])

            for term in terms:
                if len(term) >= 3 and (term in user_ans_lower or term in q_lower):
                    matched_prereq = prereq
                    break
            if matched_prereq:
                break

        if matched_prereq:
            return MisconceptionAnalysisResult(
                error_type="PREREQUISITE_GAP",
                pedagogical_feedback=f"Câu trả lời gợi ý bạn có thể cần ôn '{matched_prereq}' để hiểu '{concept_name}'.",
                root_cause_concept=matched_prereq,
                remediation_suggestion=f"Thử một câu về '{matched_prereq}' để kiểm tra nguyên nhân."
            )

        # Phân loại Misconception đối với các trường hợp nhầm lẫn phổ biến
        misconception_keywords = ["không cần", "ngược lại", "luôn luôn", "tất cả", "tương đương", "không thay đổi"]
        if any(kw in user_ans_lower for kw in misconception_keywords):
            return MisconceptionAnalysisResult(
                error_type="MISCONCEPTION",
                pedagogical_feedback=f"Bạn có thể đang hiểu nhầm cơ chế cốt lõi của '{concept_name}'. Đáp án bạn chọn phản ánh một quan niệm trực giác chưa chính xác.",
                root_cause_concept=concept_name,
                remediation_suggestion=f"Hãy đọc lại phần giải thích chi tiết: {explanation}"
            )

        # Mặc định là lỗi bất cẩn hoặc cần đối chiếu lại định nghĩa chuẩn
        exp_text = explanation.strip() if explanation else f"Xem lại định nghĩa cốt lõi của '{concept_name}'."
        return MisconceptionAnalysisResult(
            error_type="CARELESS",
            pedagogical_feedback=f"Lựa chọn '{user_answer}' chưa khớp với bản chất câu hỏi về '{concept_name}'. Đáp án đúng là '{correct_answer}'.",
            root_cause_concept=None,
            remediation_suggestion=f"Đối chiếu lại giải thích chuẩn: {exp_text}"
        )
