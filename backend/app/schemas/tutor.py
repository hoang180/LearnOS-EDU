from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, StringConstraints
from typing_extensions import Annotated


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=12_000)


class TutorChatRequest(BaseModel):
    user_id: Optional[str] = None
    concept_id: str
    user_message: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=4000)]
    chat_history: Optional[List[ChatMessage]] = Field(default_factory=list, max_length=12)


class TutorCitation(BaseModel):
    number: int
    document_id: str
    filename: str
    page: int | None = None


class TutorChatResponse(BaseModel):
    concept_id: str
    concept_name: str
    pedagogical_strategy: str
    current_mastery: float
    new_mastery: Optional[float] = None
    delta_boost: Optional[float] = 0.0
    effective_mastery: Optional[float] = None
    tutor_reply: str
    suggested_followups: List[str] = Field(default_factory=list)
    citations: List[TutorCitation] = Field(default_factory=list)
    answer_source: Literal["gemini", "course", "reference", "casual", "limited"]


class TeachBackSubmissionRequest(BaseModel):
    user_id: Optional[str] = None
    concept_id: str
    explanation_text: str = Field(min_length=10, description="Lời giải thích khái niệm của học viên")
    task_prompt: Optional[str] = Field(default=None, max_length=1200, description="Đề bài giải thích lại đang chọn")


class FeynmanPromptResponse(BaseModel):
    concept_id: str
    concept_name: str
    angle_label: str
    prompt_text: str
    placeholder: str
    variant_index: int = 0
    source: Literal["gemini", "template"] = "template"


class RubricBreakdown(BaseModel):
    intuition_and_analogy: float = Field(ge=0.0, le=30.0, description="Điểm tính trực quan & ví dụ (tối đa 30)")
    scientific_correctness: float = Field(ge=0.0, le=30.0, description="Điểm tính chính xác khoa học (tối đa 30)")
    clarity_and_simplicity: float = Field(ge=0.0, le=20.0, description="Điểm độ sáng rõ, dễ hiểu (tối đa 20)")
    boundary_and_application: float = Field(ge=0.0, le=20.0, description="Điểm hiểu rõ phạm vi & điều kiện áp dụng (tối đa 20)")


class TwoAgentAuditTrail(BaseModel):
    generator_draft: str = Field(description="Nhận xét sơ bộ từ Tác tử Chấm bài (Agent 1 - Generator)")
    critic_verification: str = Field(description="Phản biện & kiểm chứng từ Tác tử Phản biện (Agent 2 - Critic)")
    overpraise_checked: bool = True
    grounding_verified: bool = True
    next_revision_prompt: str = Field(default="", description="Câu hỏi gợi mở để học viên tự hoàn thiện mà không giải hộ")
    citations: List[TutorCitation] = Field(default_factory=list)


class TeachBackGradingResponse(BaseModel):
    concept_id: str
    concept_name: str
    overall_score: float = Field(ge=0.0, le=100.0)
    passed: bool
    rubric: RubricBreakdown
    strengths: List[str]
    areas_for_improvement: List[str]
    pedagogical_verdict: str
    
    # Cập nhật Mastery sau khi Teach-back
    previous_mastery: float
    new_mastery: float
    delta_boost: float
    agent_audit: Optional[TwoAgentAuditTrail] = None


class LectureSlide(BaseModel):
    title: str
    content: str
    bullet_points: List[str] = []
    visual_type: Optional[str] = None  # 'analogy', 'formula', 'example', 'misconception'
    highlight: Optional[str] = None


class ConceptLectureResponse(BaseModel):
    concept_id: str
    concept_name: str
    course_id: str
    title: str
    estimated_read_minutes: int = 3
    source: Optional[Dict[str, Any]] = None
    citation: Optional[str] = None
    slides: List[LectureSlide] = []
    voice_script: str
    quick_checkpoint: Optional[Dict[str, Any]] = None
