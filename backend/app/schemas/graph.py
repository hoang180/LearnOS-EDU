from typing import List, Optional
from pydantic import BaseModel, Field


class ConceptExtractionItem(BaseModel):
    name: str = Field(description="Tên khái niệm học thuật (ví dụ: Gradient Descent)")
    slug: str = Field(description="Slug chuẩn hóa không dấu, viết thường cách nhau bởi dấu gạch ngang (ví dụ: gradient-descent)")
    description: str = Field(description="Định nghĩa bản chất ngắn gọn súc tích trong 1-2 câu")
    importance_weight: float = Field(default=1.0, ge=0.5, le=2.0, description="Độ quan trọng của khái niệm trong môn học")


class PrerequisiteExtractionItem(BaseModel):
    source_slug: str = Field(description="Slug của khái niệm TIÊN QUYẾT (học trước)")
    target_slug: str = Field(description="Slug của khái niệm ĐÍCH (học sau, đòi hỏi phải biết source trước)")
    confidence_score: float = Field(default=1.0, ge=0.0, le=1.0, description="Độ tin cậy của quan hệ tiên quyết")
    reason: Optional[str] = Field(default="", description="Lý giải sư phạm vì sao source là tiên quyết của target")


class KnowledgeGraphExtractionResult(BaseModel):
    concepts: List[ConceptExtractionItem] = Field(description="Danh sách các khái niệm cốt lõi trích xuất được")
    prerequisites: List[PrerequisiteExtractionItem] = Field(description="Danh sách các quan hệ tiên quyết giữa các khái niệm")


# Schemas for API responses
class ConceptResponse(BaseModel):
    id: str
    name: str
    slug: str
    description: str
    importance_weight: float
    mastery_score: Optional[float] = 0.0
    status: Optional[str] = "NOT_STARTED"  # NOT_STARTED, LEARNING, WEAK, MASTERED, PREREQUISITE_GAP, DECAY_RISK


class EdgeResponse(BaseModel):
    id: str
    source: str  # concept id or slug
    target: str
    relationship_type: str
    confidence_score: float


class GraphResponse(BaseModel):
    course_id: str
    course_title: str
    nodes: List[ConceptResponse]
    edges: List[EdgeResponse]
    topological_order: List[str]
