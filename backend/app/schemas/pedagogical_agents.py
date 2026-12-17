from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, StringConstraints
from typing_extensions import Annotated

from app.schemas.tutor import TutorCitation


# =====================================================================
# § 3.1.1 CLASSROOM SIMULATION (CGMI / Classroom Simulacra)
# =====================================================================

class ClassroomSimulationRequest(BaseModel):
    concept_id: str
    lesson_draft: Optional[str] = Field(
        default="",
        max_length=8000,
        description="Bản nháp bài giảng, lời giải thích hoặc câu hỏi kiểm tra giảng viên dự định dùng trên lớp",
    )
    teaching_goal: Optional[str] = Field(
        default="",
        max_length=600,
        description="Mục tiêu sư phạm của tiết học",
    )


class SimulatedStudentPersonaResult(BaseModel):
    persona_id: str
    persona_name: str
    cognitive_profile: str
    comprehension_percent: int = Field(ge=0, le=100)
    risk_level: Literal["HIGH", "MEDIUM", "LOW"]
    predicted_error_type: Literal["PREREQUISITE_GAP", "MISCONCEPTION", "BOUNDARY_CHALLENGE", "CLEAR"]
    internal_monologue: str
    student_question: str
    blocking_factor: str


class SupervisorReflectionReport(BaseModel):
    readiness_score: int = Field(ge=0, le=100)
    pedagogical_assessment: str
    predicted_bottlenecks: List[str] = Field(default_factory=list)
    lesson_refinements: List[str] = Field(default_factory=list)
    entry_diagnostic_question: str


class ClassroomSimulationResponse(BaseModel):
    course_id: str
    course_title: str
    concept_id: str
    concept_name: str
    prerequisite_names: List[str] = Field(default_factory=list)
    lesson_analyzed: str
    class_telemetry: Dict[str, Any] = Field(default_factory=dict)
    personas: List[SimulatedStudentPersonaResult] = Field(default_factory=list)
    supervisor_reflection: SupervisorReflectionReport
    citations: List[TutorCitation] = Field(default_factory=list)
    engine_mode: Literal["gemini_multi_agent", "grounded_cognitive_heuristic"]


# =====================================================================
# § 3.1.2 TWO-AGENT FEEDBACK COMMENT GENERATION (Generator + Critic)
# =====================================================================

class TwoAgentFeedbackRequest(BaseModel):
    concept_id: str
    assignment_prompt: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=3000)]
    student_submission: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=8000)]
    rubric_focus: Optional[str] = Field(default="", max_length=1500)


class AssignmentRubricScores(BaseModel):
    conceptual_accuracy: float = Field(ge=0.0, le=35.0)
    causal_reasoning: float = Field(ge=0.0, le=30.0)
    practical_application: float = Field(ge=0.0, le=20.0)
    clarity_and_boundaries: float = Field(ge=0.0, le=15.0)


class TwoAgentFeedbackResponse(BaseModel):
    course_id: str
    concept_id: str
    concept_name: str
    overall_score: float = Field(ge=0.0, le=100.0)
    recommended_grade_band: str
    rubric: AssignmentRubricScores
    generator_initial_draft: str
    critic_audit_notes: str
    overpraise_corrected: bool
    grounding_verified: bool
    refined_student_feedback: str
    strengths: List[str] = Field(default_factory=list)
    actionable_improvements: List[str] = Field(default_factory=list)
    socratic_revision_question: str
    citations: List[TutorCitation] = Field(default_factory=list)
    engine_mode: Literal["gemini_two_agent", "grounded_two_agent_heuristic"]


# =====================================================================
# § 3.2.2 MULTI-AGENT DIALOGUE KNOWLEDGE TRACING (Admin - Judger - Critic)
# =====================================================================

class DialogueProbeResponse(BaseModel):
    concept_id: str
    concept_name: str
    current_mastery: float
    probe_tier: Literal["FOUNDATIONAL_MECHANISM", "CAUSAL_REASONING", "BOUNDARY_COUNTEREXAMPLE"]
    probe_tier_label: str
    probe_question: str
    administrator_plan: str
    target_criteria: List[str] = Field(default_factory=list)
    prerequisite_focus: List[str] = Field(default_factory=list)
    citations: List[TutorCitation] = Field(default_factory=list)


class DialogueKTSubmitRequest(BaseModel):
    user_id: Optional[str] = None
    concept_id: str
    probe_question: Annotated[str, StringConstraints(strip_whitespace=True, min_length=5, max_length=2000)]
    student_answer: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=6000)]


class MultiAgentKTTrace(BaseModel):
    administrator_directive: str
    judger_observation: str
    judger_proposed_level: str
    critic_decision: Literal["APPROVED", "CALIBRATED_DOWN", "CALIBRATED_UP"]
    critic_rationale: str


class DialogueKTSubmitResponse(BaseModel):
    concept_id: str
    concept_name: str
    demonstrated_level: Literal[
        "MASTERED_BOUNDARY",
        "SOLID_UNDERSTANDING",
        "PARTIAL_OR_VAGUE",
        "PREREQUISITE_GAP",
        "MISCONCEPTION",
    ]
    demonstrated_label: str
    detected_error_type: Literal["NONE", "PREREQUISITE_GAP", "MISCONCEPTION", "INCOMPLETE_REASONING"]
    calibrated_is_correct: bool
    pedagogical_feedback: str
    followup_probe: str
    previous_mastery: float
    new_mastery: float
    delta_boost: float
    effective_mastery: float
    agent_trace: MultiAgentKTTrace
    citations: List[TutorCitation] = Field(default_factory=list)
    engine_mode: Literal["gemini_multi_agent_kt", "grounded_multi_agent_kt"]
