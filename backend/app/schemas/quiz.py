from typing import List, Optional, Any
from datetime import datetime
from pydantic import BaseModel, Field


class QuestionResponse(BaseModel):
    id: str
    concept_id: str
    concept_name: Optional[str] = None
    question_text: str
    question_type: str
    options: Optional[Any] = None
    difficulty: float


class QuizSubmissionRequest(BaseModel):
    user_id: Optional[str] = None
    concept_id: str
    question_id: str
    user_answer: str
    selected_index: Optional[int] = None
    response_time_seconds: Optional[int] = 30


class QuizSubmissionResponse(BaseModel):
    is_correct: bool
    user_answer: str
    correct_answer: str
    correct_index: Optional[int] = None
    explanation: str
    
    # BKT & Knowledge Tracing
    previous_mastery: float
    new_mastery: float
    delta_mastery: float
    
    # Ebbinghaus Decay & Retention
    effective_mastery: float
    retention_rate: float
    is_at_decay_risk: bool
    
    # Mistake Intelligence
    error_type: Optional[str] = "NONE"
    ai_feedback: Optional[str] = None
    remediation_suggestion: Optional[str] = None
    suspected_prerequisite: Optional[str] = None


class LearnerConceptStateResponse(BaseModel):
    concept_id: str
    concept_name: str
    slug: str
    raw_mastery: float
    effective_mastery: float
    retention_rate: float
    repetition_count: int
    is_at_decay_risk: bool
    status: str
    last_studied_at: Optional[datetime] = None


class EvidenceItemResponse(BaseModel):
    activity: Optional[str] = None
    question_text: Optional[str] = None
    mastery_before: Optional[float] = None
    mastery_after: Optional[float] = None
    id: str
    concept_id: str
    is_correct: bool
    user_response: Optional[str] = None
    error_type: Optional[str] = None
    ai_feedback: Optional[str] = None
    created_at: datetime


class ExamQuestionItem(BaseModel):
    question_id: str
    selected_index: Optional[int] = None
    concept_id: Optional[str] = None
    user_answer: Optional[str] = None


class ExamSubmissionRequest(BaseModel):
    attempt_id: str
    user_id: Optional[str] = None
    course_id: str
    time_spent_seconds: int = Field(default=0, ge=0)
    submissions: List[ExamQuestionItem]


class ConceptMasteryDelta(BaseModel):
    concept_id: str
    concept_name: str
    previous_mastery: float
    new_mastery: float
    delta: float


class ExamSubmissionResponse(BaseModel):
    breakdown: dict[str, dict[str, int]]
    total_questions: int
    correct_count: int
    score_10: float
    percentage: int
    letter_grade: str
    grade_label: str
    grade_color: str
    time_spent_seconds: int
    concept_updates: List[ConceptMasteryDelta]
    message: str


class AdaptiveNextQuestionRequest(BaseModel):
    user_id: Optional[str] = None
    concept_id: str
    suspected_prerequisite: Optional[str] = None
    last_question_id: Optional[str] = None
    was_correct: Optional[bool] = None
    error_type: Optional[str] = None
    answered_question_ids: Optional[List[str]] = []


class AdaptiveNextQuestionResponse(BaseModel):
    question: QuestionResponse
    adaptive_strategy: str  # 'CHALLENGE_ADVANCED', 'PREREQUISITE_REMEDIATION', 'FOUNDATION_CONSOLIDATION', 'STANDARD'
    adaptive_reason: str
    theta_mastery: float
    is_prerequisite_remediation: bool = False
    remediation_concept_name: Optional[str] = None
    total_remaining: int = 0

