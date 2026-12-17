from datetime import datetime
from typing import List, Optional, Dict, Any
from pydantic import BaseModel, Field


class RecommendationActionItem(BaseModel):
    id: Optional[str] = None
    concept_id: str
    concept_name: str
    concept_slug: str
    action_type: str = Field(description="REVIEW_PREREQUISITE, DECAY_REFRESH, PRACTICE_APPLICATION, LEARN_NEW_CONCEPT, TEACH_BACK_CHALLENGE")
    priority_score: float = Field(ge=0.0, description="Điểm ưu tiên tính từ hàm đa tiêu chí")
    estimated_duration_minutes: int = Field(default=15, description="Thời lượng khuyến nghị (phút)")
    
    # Explainable AI metrics
    why_explanation: str = Field(description="Lời giải thích sư phạm tường minh vì sao AI chọn hành động này")
    metrics_breakdown: Dict[str, Any] = Field(description="Các chỉ số định lượng: effective_mastery, decay_risk, prerequisite_gap, bottleneck_impact")
    is_completed: bool = False


class TodayAutopilotPlanResponse(BaseModel):
    course_id: str
    course_title: str
    user_id: str
    time_available_minutes: int
    total_allocated_minutes: int
    
    # Tổng quan rủi ro nhận thức
    concepts_at_decay_risk: int
    prerequisite_bottlenecks_count: int
    average_effective_mastery: float
    
    # Danh sách các hành động được tối ưu hóa
    recommended_actions: List[RecommendationActionItem]


class CompleteRecommendationResponse(BaseModel):
    recommendation_id: str
    is_completed: bool
    completed_at: datetime
