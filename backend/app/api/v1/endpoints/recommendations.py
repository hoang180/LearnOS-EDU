from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_

from app.core.database import get_db
from app.models import Course, Concept, ConceptPrerequisite, LearnerState, Evidence, Recommendation, User
from app.schemas.recommendation import TodayAutopilotPlanResponse, CompleteRecommendationResponse
from app.engines.recommendation_engine import NextActionRecommendationEngine

from app.core.security import current_user, own_id, check_course

router = APIRouter()


@router.get("/today", response_model=TodayAutopilotPlanResponse)
async def get_today_autopilot_plan(
    course_id: Optional[str] = Query(None, description="ID của khóa học (mặc định lấy khóa học đầu tiên)"),
    user_id: Optional[str] = Query(None, description="ID của học viên (mặc định lấy student hiện tại)"),
    time_available_minutes: int = Query(60, ge=15, le=180, description="Quỹ thời gian rảnh hôm nay (phút)"),
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Sinh phiên học hôm nay (Today's Autopilot Plan):
    - Đánh giá lỗ hổng tiên quyết, rủi ro quên kiến thức (Decay), và nhu cầu vận dụng.
    - Tối ưu hóa phân bổ theo ngân sách thời gian rảnh.
    - Cung cấp lời giải thích sư phạm tường minh ('Why this action?').
    """
    # 1. Lấy thông tin khóa học
    if course_id:
        c_res = await db.execute(select(Course).where(Course.id == course_id))
        course = c_res.scalar_one_or_none()
    else:
        c_first = await db.execute(select(Course).limit(1))
        course = c_first.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Không tìm thấy khóa học nào trong hệ thống.")
    course_id = course.id

    # 2. Lấy thông tin User
    user_id = own_id(actor, user_id)
    await check_course(db, actor, course_id)

    # 3. Lấy Concepts và Prerequisites của khóa học
    concepts_res = await db.execute(select(Concept).where(Concept.course_id == course_id))
    concepts = concepts_res.scalars().all()
    concept_ids = [c.id for c in concepts]

    if not concepts:
        return TodayAutopilotPlanResponse(
            course_id=course_id,
            course_title=course.title,
            user_id=user_id,
            time_available_minutes=time_available_minutes,
            total_allocated_minutes=0,
            concepts_at_decay_risk=0,
            prerequisite_bottlenecks_count=0,
            average_effective_mastery=0.0,
            recommended_actions=[]
        )

    prereqs_res = await db.execute(
        select(ConceptPrerequisite).where(ConceptPrerequisite.prerequisite_id.in_(concept_ids))
    )
    prerequisites = prereqs_res.scalars().all()

    # 4. Lấy Learner States của User
    states_res = await db.execute(
        select(LearnerState).where(
            and_(LearnerState.user_id == user_id, LearnerState.concept_id.in_(concept_ids))
        )
    )
    learner_states = {s.concept_id: s for s in states_res.scalars().all()}

    # 5. Lấy Evidences gần nhất
    evidences_res = await db.execute(
        select(Evidence).where(
            and_(Evidence.user_id == user_id, Evidence.concept_id.in_(concept_ids))
        ).order_by(Evidence.created_at.desc())
    )
    all_evs = evidences_res.scalars().all()
    recent_evidences = {}
    for ev in all_evs:
        recent_evidences.setdefault(ev.concept_id, []).append(ev)

    # 6. Kích hoạt NextActionRecommendationEngine
    plan = NextActionRecommendationEngine.generate_autopilot_plan(
        course_id=course.id,
        course_title=course.title,
        user_id=user_id,
        concepts=concepts,
        prerequisites=prerequisites,
        learner_states=learner_states,
        recent_evidences=recent_evidences,
        time_available_minutes=time_available_minutes
    )

    # 7. Lưu các recommendations vào Database để theo dõi tiến độ
    for action in plan.recommended_actions:
        rec_record = Recommendation(
            user_id=user_id,
            course_id=course_id,
            concept_id=action.concept_id,
            action_type=action.action_type,
            priority_score=action.priority_score,
            estimated_duration_minutes=action.estimated_duration_minutes,
            reason=action.why_explanation,
            is_completed=False
        )
        db.add(rec_record)
        await db.flush()
        action.id = rec_record.id

    await db.commit()

    return plan


@router.post("/{recommendation_id}/complete", response_model=CompleteRecommendationResponse)
async def complete_recommendation(
    recommendation_id: str,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Đánh dấu học viên đã hoàn thành một hành động học tập đề xuất."""
    res = await db.execute(select(Recommendation).where(Recommendation.id == recommendation_id, Recommendation.user_id == actor.id))
    rec = res.scalar_one_or_none()
    if not rec:
        raise HTTPException(status_code=404, detail="Hành động đề xuất không tồn tại.")

    rec.is_completed = True
    await db.commit()

    return CompleteRecommendationResponse(
        recommendation_id=rec.id,
        is_completed=True,
        completed_at=datetime.now(timezone.utc)
    )
