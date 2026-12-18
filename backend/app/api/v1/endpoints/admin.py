import uuid
from typing import List, Optional
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc, delete
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models import User, LearnerState, Evidence, Concept, Course, CourseEnrollment, Recommendation
from app.schemas.auth import (
    UserResponse,
    StudentSummaryResponse,
    StudentDetailResponse,
    AdminCreateStudentRequest
)
from app.api.v1.endpoints.auth import hash_password
from app.engines.decay_engine import KnowledgeDecayEngine

from app.core.security import educator, administrator, check_course

router = APIRouter(dependencies=[Depends(educator)])


@router.get("/students", dependencies=[Depends(administrator)], response_model=List[StudentSummaryResponse])
async def list_students(db: AsyncSession = Depends(get_db)):
    """
    Lấy danh sách tất cả học viên trong hệ thống kèm chỉ số học tập:
    - Danh sách lớp học phần đã ghi danh
    - Số khái niệm đã thực hành
    - Điểm Mastery trung bình
    - Số lượng cảnh báo suy giảm trí nhớ (Decay Warnings)
    """
    u_res = await db.execute(select(User).where(User.role == "student").order_by(desc(User.created_at)))
    students = u_res.scalars().all()
    if not students:
        return []

    student_ids = [s.id for s in students]

    # Lấy toàn bộ learner states của các học viên
    states_res = await db.execute(
        select(LearnerState).where(LearnerState.user_id.in_(student_ids))
    )
    all_states = states_res.scalars().all()

    # Nhóm state theo user_id
    user_state_map = {}
    for st in all_states:
        user_state_map.setdefault(st.user_id, []).append(st)

    # Lấy thông tin các môn học mà sinh viên đã ghi danh
    enr_res = await db.execute(
        select(CourseEnrollment, Course)
        .join(Course, Course.id == CourseEnrollment.course_id)
        .where(CourseEnrollment.user_id.in_(student_ids), CourseEnrollment.status == "active")
    )
    user_courses_map = {}
    for enr, c in enr_res.all():
        user_courses_map.setdefault(enr.user_id, []).append({
            "id": c.id,
            "title": c.title,
            "code": c.code,
            "enrolled_at": enr.enrolled_at.isoformat() if enr.enrolled_at else None
        })

    results = []
    for s in students:
        states = user_state_map.get(s.id, [])
        practiced = len(states)
        avg_m = sum(st.mastery_score for st in states) / max(1, practiced) if practiced > 0 else 0.0

        decay_count = 0
        for st in states:
            eff_m, ret, is_decay = KnowledgeDecayEngine.calculate_effective_mastery(
                last_mastery=st.mastery_score,
                last_studied_at=st.last_studied_at,
                repetition_count=st.repetition_count
            )
            if is_decay:
                decay_count += 1

        results.append(
            StudentSummaryResponse(
                id=s.id,
                email=s.email,
                full_name=s.full_name,
                role=s.role,
                created_at=s.created_at.isoformat() if s.created_at else None,
                concepts_practiced=practiced,
                avg_mastery=round(avg_m, 2),
                decay_warning_count=decay_count,
                enrolled_courses=user_courses_map.get(s.id, [])
            )
        )

    return results


@router.post("/students", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_student(
    req: AdminCreateStudentRequest,
    actor: User = Depends(educator),
    db: AsyncSession = Depends(get_db)
):
    """
    Admin thêm tài khoản học viên mới vào hệ thống (tùy chọn tự động ghi danh vào khóa học cụ thể).
    """
    if actor.role == "teacher" and not req.course_id:
        raise HTTPException(400, "Hãy chọn lớp để ghi danh học viên mới.")
    if req.course_id:
        await check_course(db, actor, req.course_id)
        if not await db.get(Course, req.course_id):
            raise HTTPException(404, "Không tìm thấy lớp học.")
    email_clean = req.email.strip().lower()
    existing = await db.execute(select(User).where(User.email == email_clean))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email học viên đã tồn tại.")

    new_user = User(
        email=email_clean,
        hashed_password=hash_password(req.password),
        full_name=req.full_name.strip(),
        role="student"
    )
    db.add(new_user)
    await db.flush()

    # Tự động ghi danh vào khóa học nếu được chỉ định
    if req.course_id:
        c_res = await db.execute(select(Course).where(Course.id == req.course_id))
        course = c_res.scalar_one_or_none()
        if course:
            db.add(CourseEnrollment(
                course_id=course.id,
                user_id=new_user.id,
                status="active"
            ))

    await db.commit()
    await db.refresh(new_user)

    return UserResponse(
        id=new_user.id,
        email=new_user.email,
        full_name=new_user.full_name,
        role=new_user.role,
        created_at=new_user.created_at.isoformat() if new_user.created_at else None
    )


@router.delete("/students/{user_id}", dependencies=[Depends(administrator)], response_model=dict)
async def delete_student(
    user_id: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Admin xóa tài khoản học viên khỏi hệ thống (đồng thời xóa cascade dữ liệu học tập).
    """
    res = await db.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Học viên không tồn tại.")

    if user.role != "student":
        raise HTTPException(status_code=400, detail="Chỉ có thể xóa tài khoản học viên tại đây.")

    from app.models.session import LoginSession, AssessmentAttempt
    from app.models.flashcard import FlashcardProgress
    await db.execute(delete(LoginSession).where(LoginSession.user_id == user_id))
    await db.execute(delete(AssessmentAttempt).where(AssessmentAttempt.user_id == user_id))
    await db.execute(delete(FlashcardProgress).where(FlashcardProgress.user_id == user_id))
    await db.execute(delete(CourseEnrollment).where(CourseEnrollment.user_id == user_id))
    await db.execute(delete(LearnerState).where(LearnerState.user_id == user_id))
    await db.execute(delete(Evidence).where(Evidence.user_id == user_id))
    await db.execute(delete(Recommendation).where(Recommendation.user_id == user_id))

    await db.delete(user)
    await db.commit()
    return {"message": "Đã xóa học viên thành công.", "deleted_id": user_id}


@router.get("/students/{user_id}/detail", response_model=StudentDetailResponse)
async def get_student_detail(
    user_id: str,
    course_id: Optional[str] = None,
    actor: User = Depends(educator),
    db: AsyncSession = Depends(get_db)
):
    """
    Lấy hồ sơ học tập toàn diện (Learner Dossier) của một học viên:
    - Thông tin cá nhân
    - Chi tiết trạng thái Mastery và độ phân rã trí nhớ cho từng khái niệm
    - Lịch sử 15 bằng chứng kiểm tra gần nhất
    """
    if actor.role == "teacher" and not course_id:
        raise HTTPException(403, "Chọn lớp để xem hồ sơ.")
    if course_id:
        await check_course(db, actor, course_id)
        if not await db.scalar(select(CourseEnrollment.id).where(CourseEnrollment.course_id == course_id,
                               CourseEnrollment.user_id == user_id, CourseEnrollment.status == "active")):
            raise HTTPException(404, "Học viên chưa ghi danh vào lớp.")
    concept_query = select(Concept)
    if course_id:
        concept_query = concept_query.where(Concept.course_id == course_id)
    concept_ids = concept_query.with_only_columns(Concept.id)
    u_res = await db.execute(select(User).where(User.id == user_id))
    user = u_res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=404, detail="Học viên không tồn tại.")

    # Lấy learner states
    states_res = await db.execute(
        select(LearnerState).where(LearnerState.user_id == user_id, LearnerState.concept_id.in_(concept_ids))
    )
    states = states_res.scalars().all()

    # Lấy map concept name
    concept_res = await db.execute(concept_query)
    concepts = concept_res.scalars().all()
    concept_map = {c.id: c.name for c in concepts}

    learner_states_data = []
    for st in states:
        eff_m, ret, is_decay = KnowledgeDecayEngine.calculate_effective_mastery(
            last_mastery=st.mastery_score,
            last_studied_at=st.last_studied_at,
            repetition_count=st.repetition_count
        )
        learner_states_data.append({
            "concept_id": st.concept_id,
            "concept_name": concept_map.get(st.concept_id, "Khái niệm chưa đặt tên"),
            "mastery_score": round(st.mastery_score, 2),
            "effective_mastery": round(eff_m, 2),
            "retention_rate": round(ret, 2),
            "is_decay_warning": is_decay,
            "repetition_count": st.repetition_count,
            "stability": round(st.stability, 1),
            "last_studied_at": st.last_studied_at.isoformat() if st.last_studied_at else None
        })

    # Lấy 15 bằng chứng gần nhất
    ev_res = await db.execute(
        select(Evidence).where(Evidence.user_id == user_id, Evidence.concept_id.in_(concept_ids)).order_by(desc(Evidence.created_at)).limit(15)
    )
    evidences = ev_res.scalars().all()
    recent_evidences_data = []
    for ev in evidences:
        recent_evidences_data.append({
            "id": ev.id,
            "concept_name": concept_map.get(ev.concept_id, "N/A"),
            "is_correct": ev.is_correct,
            "error_type": ev.error_type,
            "user_response": ev.user_response,
            "response_time_seconds": ev.response_time_seconds,
            "ai_feedback": ev.ai_feedback,
            "created_at": ev.created_at.isoformat() if ev.created_at else None
        })

    # Lấy danh sách khóa học mà sinh viên đã ghi danh
    enr_res = await db.execute(
        select(Course)
        .join(CourseEnrollment, CourseEnrollment.course_id == Course.id)
        .where(CourseEnrollment.user_id == user_id, CourseEnrollment.status == "active", Course.id == course_id if course_id else True)
    )
    enrolled_courses_data = [
        {"id": c.id, "title": c.title, "code": c.code}
        for c in enr_res.scalars().all()
    ]

    return StudentDetailResponse(
        student=UserResponse(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            created_at=user.created_at.isoformat() if user.created_at else None
        ),
        enrolled_courses=enrolled_courses_data,
        learner_states=learner_states_data,
        recent_evidences=recent_evidences_data
    )


# =========================================================================
# AI CONFIGURATION & CLEAN SLATE RESET ENDPOINTS
# =========================================================================

from pydantic import BaseModel
from app.core.config import settings
from app.services.gemini import generate_content
import os
import time

class AIKeyUpdateRequest(BaseModel):
    api_key: str

class AITestRequest(BaseModel):
    api_key: Optional[str] = None


@router.get("/ai-config", dependencies=[Depends(administrator)], response_model=dict)
async def get_ai_config():
    """Lấy trạng thái cấu hình Google Gemini AI."""
    key = settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY") or ""
    has_key = bool(key and len(key.strip()) > 5)
    masked_key = ""
    if has_key:
        clean_k = key.strip()
        masked_key = clean_k[:6] + "..." + clean_k[-4:] if len(clean_k) > 10 else "******"
    
    return {
        "is_configured": has_key,
        "masked_key": masked_key,
        "model_name": getattr(settings, "GEMINI_MODEL", "gemini-flash-lite-latest")
    }


@router.post("/ai-config", dependencies=[Depends(administrator)], response_model=dict)
async def save_ai_config(body: AIKeyUpdateRequest):
    """Lưu Google Gemini API Key vào hệ thống và ghi bền vững vào file .env."""
    new_key = body.api_key.strip()
    if not new_key:
        raise HTTPException(status_code=400, detail="API Key không được để trống.")

    if any(c.isspace() for c in new_key):
        raise HTTPException(400, "API key không hợp lệ.")
    from dotenv import set_key
    from app.core.config import BASE_DIR
    try:
        set_key(os.path.join(BASE_DIR, ".env"), "GEMINI_API_KEY", new_key)
    except OSError:
        raise HTTPException(500, "Chưa lưu được cấu hình AI.")
    settings.GEMINI_API_KEY = new_key
    os.environ["GEMINI_API_KEY"] = new_key

    masked = new_key[:6] + "..." + new_key[-4:] if len(new_key) > 10 else "******"
    return {
        "success": True,
        "message": "Đã lưu Google Gemini API Key thành công!",
        "masked_key": masked
    }


@router.post("/ai-test", dependencies=[Depends(administrator)], response_model=dict)
async def test_ai_connection(body: Optional[AITestRequest] = None):
    """Thử nghiệm gọi Google Gemini API thực tế để xác thực kết nối."""
    test_key = (body.api_key.strip() if body and body.api_key else None) or settings.GEMINI_API_KEY or os.environ.get("GEMINI_API_KEY")
    if not test_key:
        raise HTTPException(status_code=400, detail="Chưa có API Key để kiểm tra. Vui lòng nhập Gemini API Key.")

    start_t = time.time()
    try:
        response = await generate_content(
            api_key=test_key,
            model=getattr(settings, "GEMINI_MODEL", "gemini-flash-lite-latest"),
            contents="Phản hồi đúng 1 từ tiếng Việt: 'SẴN SÀNG'"
        )
        latency_ms = int((time.time() - start_t) * 1000)
        return {
            "success": True,
            "message": f"Kết nối Gemini AI thành công ({latency_ms}ms)!",
            "reply": response.text.strip(),
            "latency_ms": latency_ms
        }
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Lỗi kết nối Gemini API: {str(e)}")


@router.post("/reset-data", dependencies=[Depends(administrator)], response_model=dict)
async def reset_system_data(db: AsyncSession = Depends(get_db)):
    """Dọn sạch toàn bộ dữ liệu (concepts, questions, learner states, documents), sẵn sàng cho nạp dữ liệu thực."""
    from app.models import Evidence, LearnerState, Question, ConceptPrerequisite, Concept, Document
    from sqlalchemy import delete
    import os

    from app.services.document_storage import pdf_path
    from app.models import AssessmentAttempt, Recommendation, MasteryObservation
    paths = [pdf_path(path) for path in (await db.scalars(select(Document.file_path))).all()]
    await db.execute(delete(MasteryObservation))
    await db.execute(delete(AssessmentAttempt))
    await db.execute(delete(Recommendation))
    await db.execute(delete(Evidence))
    await db.execute(delete(LearnerState))
    await db.execute(delete(Question))
    await db.execute(delete(ConceptPrerequisite))
    await db.execute(delete(Concept))
    await db.execute(delete(Document))
    await db.commit()
    for path in paths:
        if path.is_file():
            path.unlink(missing_ok=True)

    return {
        "success": True,
        "message": "Đã dọn dẹp sạch toàn bộ dữ liệu mẫu! Hệ thống sẵn sàng cho dữ liệu thực tế."
    }


@router.get("/logs", dependencies=[Depends(administrator)], response_model=dict)
async def get_system_runtime_logs(limit: int = 80, level: Optional[str] = None):
    """Xem nhật ký sự kiện và lỗi gần nhất của máy chủ trực tiếp trong giao diện quản trị."""
    from app.core.runtime_logs import get_runtime_logs

    entries = get_runtime_logs(limit=limit, min_level=level)
    return {
        "count": len(entries),
        "logs": entries,
    }
