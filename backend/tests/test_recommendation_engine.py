from datetime import datetime, timezone, timedelta
from typing import Optional, List, Dict
import pytest

from app.models import Concept, ConceptPrerequisite, LearnerState, Evidence
from app.engines.recommendation_engine import NextActionRecommendationEngine


class MockConcept:
    def __init__(self, id: str, name: str, slug: str, importance: float = 1.0):
        self.id = id
        self.name = name
        self.slug = slug
        self.importance_weight = importance


class MockPrereq:
    def __init__(self, prereq_id: str, target_id: str):
        self.prerequisite_id = prereq_id
        self.target_id = target_id


class MockLearnerState:
    def __init__(self, concept_id: str, mastery: float, last_studied: Optional[datetime], reps: int = 1):
        self.concept_id = concept_id
        self.mastery_score = mastery
        self.last_studied_at = last_studied
        self.repetition_count = reps


class MockEvidence:
    def __init__(self, concept_id: str, is_correct: bool):
        self.concept_id = concept_id
        self.is_correct = is_correct


def test_recommendation_prioritizes_prerequisite_bottleneck():
    """
    Kiểm thử hành vi thông minh cốt lõi:
    Sinh viên đang học Backpropagation nhưng yếu Chain Rule (0.22) và làm sai 3 lần liên tiếp.
    Động cơ Recommendation BẮT BUỘC phải ưu tiên đề xuất REVIEW_PREREQUISITE cho Chain Rule
    thay vì tiếp tục bắt sinh viên làm bài Backpropagation.
    """
    c_chain = MockConcept("1", "Quy tắc chuỗi (Chain Rule)", "chain-rule", importance=1.3)
    c_backprop = MockConcept("2", "Lan truyền ngược (Backpropagation)", "backpropagation", importance=1.5)

    concepts = [c_chain, c_backprop]
    prereqs = [MockPrereq("1", "2")]  # Chain Rule là tiên quyết của Backpropagation

    now = datetime(2026, 10, 5, 10, 0, tzinfo=timezone.utc)
    learner_states = {
        "1": MockLearnerState("1", mastery=0.22, last_studied=now - timedelta(days=2), reps=1),
        "2": MockLearnerState("2", mastery=0.29, last_studied=now - timedelta(hours=1), reps=1),
    }

    recent_evidences = {
        "1": [MockEvidence("1", False), MockEvidence("1", False), MockEvidence("1", False)],
        "2": [MockEvidence("2", False)]
    }

    plan = NextActionRecommendationEngine.generate_autopilot_plan(
        course_id="c1",
        course_title="Machine Learning",
        user_id="u1",
        concepts=concepts,
        prerequisites=prereqs,
        learner_states=learner_states,
        recent_evidences=recent_evidences,
        time_available_minutes=60,
        current_time=now
    )

    assert len(plan.recommended_actions) > 0
    top_action = plan.recommended_actions[0]

    # Hành động đầu tiên bắt buộc phải là ôn tập Chain Rule
    assert top_action.concept_id == "1"
    assert top_action.action_type == "REVIEW_PREREQUISITE"
    assert "Chain Rule" in top_action.why_explanation
    assert top_action.metrics_breakdown["recent_mistakes"] == 3


def test_recommendation_decay_refresh_urgency():
    """
    Kiểm thử cảnh báo trí nhớ:
    Khái niệm Linear Algebra đã từng đạt Mastery cao (0.85), nhưng 10 ngày chưa ôn.
    Hệ thống phải nhận diện rủi ro quên và đề xuất DECAY_REFRESH.
    """
    c_linalg = MockConcept("1", "Đại số tuyến tính", "linear-algebra", importance=1.0)
    c_reg = MockConcept("2", "Hồi quy tuyến tính", "linear-regression", importance=1.2)

    concepts = [c_linalg, c_reg]
    prereqs = [MockPrereq("1", "2")]

    now = datetime(2026, 10, 5, 10, 0, tzinfo=timezone.utc)
    # 10 ngày chưa ôn lại
    learner_states = {
        "1": MockLearnerState("1", mastery=0.85, last_studied=now - timedelta(days=10), reps=1),
        "2": MockLearnerState("2", mastery=0.40, last_studied=now, reps=1),
    }

    plan = NextActionRecommendationEngine.generate_autopilot_plan(
        course_id="c1",
        course_title="Machine Learning",
        user_id="u1",
        concepts=concepts,
        prerequisites=prereqs,
        learner_states=learner_states,
        recent_evidences={},
        time_available_minutes=45,
        current_time=now
    )

    decay_actions = [a for a in plan.recommended_actions if a.action_type == "DECAY_REFRESH"]
    assert len(decay_actions) > 0
    decay_act = decay_actions[0]
    assert decay_act.concept_id == "1"
    assert "Ebbinghaus" in decay_act.why_explanation


def test_recommendation_time_budget_constraint():
    """Kiểm thử ràng buộc quỹ thời gian: Tổng thời lượng không được vượt quá số phút rảnh."""
    c1 = MockConcept("1", "Concept 1", "c1")
    c2 = MockConcept("2", "Concept 2", "c2")
    c3 = MockConcept("3", "Concept 3", "c3")

    now = datetime.now(timezone.utc)
    learner_states = {
        "1": MockLearnerState("1", 0.3, now),
        "2": MockLearnerState("2", 0.4, now),
        "3": MockLearnerState("3", 0.5, now),
    }

    # Người học chỉ rảnh 25 phút
    plan = NextActionRecommendationEngine.generate_autopilot_plan(
        course_id="c1",
        course_title="ML",
        user_id="u1",
        concepts=[c1, c2, c3],
        prerequisites=[],
        learner_states=learner_states,
        recent_evidences={},
        time_available_minutes=25,
        current_time=now
    )

    assert plan.total_allocated_minutes <= 25


@pytest.mark.asyncio
async def test_recommendations_api_today_and_complete(clients):
    """Kiểm thử End-to-End API lấy kế hoạch hôm nay và đánh dấu hoàn thành."""
    ac = clients[1]
    # 1. Lấy khóa học mẫu
    courses_res = await ac.get("/api/v1/courses/")
    assert courses_res.status_code == 200
    courses = courses_res.json()
    assert len(courses) > 0
    course_id = courses[0]["id"]

    # Đảm bảo có concept để sinh recommendations
    from app.models.concept import Concept
    from app.core.database import AsyncSessionLocal
    from sqlalchemy import select
    async with AsyncSessionLocal() as session:
        c_res = await session.execute(select(Concept).where(Concept.course_id == course_id))
        if not c_res.scalars().first():
            c = Concept(
                id="test-rec-concept-1",
                course_id=course_id,
                name="Đại số Tuyến tính",
                slug="dai-so-tuyen-tinh",
                description="Các phép toán vector và ma trận cơ bản."
            )
            session.add(c)
            await session.commit()

    # 2. Gọi API Today's Autopilot Plan
    plan_res = await ac.get(f"/api/v1/recommendations/today?course_id={course_id}&time_available_minutes=60")
    assert plan_res.status_code == 200
    plan_data = plan_res.json()
    assert plan_data["total_allocated_minutes"] <= 60
    assert len(plan_data["recommended_actions"]) > 0

    # Kiểm tra tính tường minh của hành động đầu tiên
    first_action = plan_data["recommended_actions"][0]
    assert first_action["id"] is not None
    assert len(first_action["why_explanation"]) > 20
    assert "effective_mastery" in first_action["metrics_breakdown"]

    # 3. Đánh dấu hoàn thành hành động đó
    rec_id = first_action["id"]
    complete_res = await ac.post(f"/api/v1/recommendations/{rec_id}/complete")
    assert complete_res.status_code == 200
    complete_data = complete_res.json()
    assert complete_data["is_completed"] is True
