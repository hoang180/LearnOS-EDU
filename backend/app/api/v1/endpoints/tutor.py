import asyncio
import json
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, and_

from app.core.database import get_db
from app.models import MasteryObservation, Concept, ConceptPrerequisite, LearnerState, Evidence, User, Course, Document
from app.schemas.tutor import (
    TutorChatRequest,
    TutorChatResponse,
    TeachBackSubmissionRequest,
    TeachBackGradingResponse,
    FeynmanPromptResponse,
    ConceptLectureResponse
)
from app.schemas.pedagogical_agents import (
    DialogueProbeResponse,
    DialogueKTSubmitRequest,
    DialogueKTSubmitResponse,
)
from app.engines.tutor_engine import PedagogicalTutorEngine, FeynmanTeachBackGrader, ConceptLectureEngine
from app.engines.pedagogical_agents_engine import MultiAgentDialogueKTEngine
from app.services.tutor_sources import find_concept_passages_async
from app.engines.decay_engine import KnowledgeDecayEngine
from pydantic import BaseModel

from app.core.security import current_user, own_id, check_course
from app.services.assessments import new_attempt, claim_attempt
from app.services.lecture_sources import find_lecture_source
from app.services.tutor_groundwork import casual_reply
from app.engines.bkt_engine import BKTEngine

router = APIRouter()


@router.post("/chat", response_model=TutorChatResponse)
async def chat_with_pedagogical_tutor(
    req: TutorChatRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Tương tác hỏi đáp với Gia sư AI có nhận thức sư phạm:
    - Thích ứng phong cách giải thích theo điểm Mastery hiện tại của học viên.
    - Hướng dẫn gợi mở (Socratic) thay vì giải bài hộ.
    - Trả về năng lực hiện tại để giao diện giữ ngữ cảnh.
    """
    # 1. Lấy thông tin Concept
    c_res = await db.execute(select(Concept).where(Concept.id == req.concept_id))
    concept = c_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    # 2. Lấy User
    user_id = own_id(actor, req.user_id)
    await check_course(db, actor, concept.course_id)

    # 3. Lấy trạng thái LearnerState
    s_res = await db.execute(
        select(LearnerState).where(
            and_(LearnerState.user_id == user_id, LearnerState.concept_id == req.concept_id)
        )
    )
    learner_state = s_res.scalar_one_or_none()
    current_mastery = learner_state.mastery_score if learner_state else 0.0

    # 4. Lấy danh sách tên khái niệm tiên quyết
    p_edges_res = await db.execute(
        select(ConceptPrerequisite).where(ConceptPrerequisite.target_id == req.concept_id)
    )
    p_ids = [e.prerequisite_id for e in p_edges_res.scalars().all()]
    prereq_names = []
    if p_ids:
        names_res = await db.execute(select(Concept.name).where(Concept.id.in_(p_ids), Concept.course_id == concept.course_id))
        prereq_names = [r[0] for r in names_res.fetchall()]

    # Search only the authorized course, and skip document retrieval for social turns.
    documents = []
    if not casual_reply(req.user_message):
        docs = await db.execute(
            select(Document.id, Document.filename, Document.extracted_text, Document.status)
            .where(Document.course_id == concept.course_id, Document.status == "completed")
        )
        documents = docs.all()

    # 5. Kích hoạt Tutor Engine
    response = await PedagogicalTutorEngine.generate_response(
        concept_name=concept.name,
        concept_description=concept.description,
        prerequisite_names=prereq_names,
        current_mastery=current_mastery,
        user_message=req.user_message,
        chat_history=req.chat_history,
        documents=documents
    )
    response.concept_id = concept.id

    response.new_mastery = current_mastery
    response.delta_boost = 0
    response.effective_mastery = KnowledgeDecayEngine.calculate_effective_mastery(
        current_mastery, learner_state.last_studied_at if learner_state else None,
        learner_state.repetition_count if learner_state else 0
    )[0]
    return response


@router.post("/chat/stream")
async def stream_chat_with_pedagogical_tutor(
    req: TutorChatRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Streaming Server-Sent Events (SSE) endpoint cho Gia sư AI."""
    c_res = await db.execute(select(Concept).where(Concept.id == req.concept_id))
    concept = c_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    user_id = own_id(actor, req.user_id)
    await check_course(db, actor, concept.course_id)

    s_res = await db.execute(
        select(LearnerState).where(
            and_(LearnerState.user_id == user_id, LearnerState.concept_id == req.concept_id)
        )
    )
    learner_state = s_res.scalar_one_or_none()
    current_mastery = learner_state.mastery_score if learner_state else 0.0

    p_edges_res = await db.execute(
        select(ConceptPrerequisite).where(ConceptPrerequisite.target_id == req.concept_id)
    )
    p_ids = [e.prerequisite_id for e in p_edges_res.scalars().all()]
    prereq_names = []
    if p_ids:
        names_res = await db.execute(
            select(Concept.name).where(Concept.id.in_(p_ids), Concept.course_id == concept.course_id)
        )
        prereq_names = [r[0] for r in names_res.fetchall()]

    documents = []
    if not casual_reply(req.user_message):
        docs = await db.execute(
            select(Document.id, Document.filename, Document.extracted_text, Document.status)
            .where(Document.course_id == concept.course_id, Document.status == "completed")
        )
        documents = docs.all()

    async def event_stream():
        try:
            async for event in PedagogicalTutorEngine.stream_response(
                concept_name=concept.name,
                concept_description=concept.description,
                prerequisite_names=prereq_names,
                current_mastery=current_mastery,
                user_message=req.user_message,
                chat_history=req.chat_history,
                documents=documents,
            ):
                yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        except Exception as exc:
            err_payload = {"type": "error", "message": f"Không thể hoàn tất phản hồi: {exc}"}
            yield f"data: {json.dumps(err_payload, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/feynman-prompt/{concept_id}", response_model=FeynmanPromptResponse)
async def get_feynman_prompt(
    concept_id: str,
    variant: int = 0,
    exclude_prompt: str = "",
    use_ai: bool = False,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    """Sinh hoặc đổi đề bài cho bài tập Giải thích lại (Feynman)."""
    concept = await db.scalar(select(Concept).where(Concept.id == concept_id))
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")
    await check_course(db, actor, concept.course_id)

    p_ids = list((await db.scalars(
        select(ConceptPrerequisite.prerequisite_id).where(ConceptPrerequisite.target_id == concept_id)
    )).all())
    prereq_names = []
    if p_ids:
        prereq_names = list((await db.scalars(
            select(Concept.name).where(Concept.id.in_(p_ids), Concept.course_id == concept.course_id)
        )).all())

    passages = []
    if use_ai:
        docs = list((await db.scalars(
            select(Document).where(Document.course_id == concept.course_id, Document.status == "completed")
        )).all())
        passages = await find_concept_passages_async(concept.name, concept.description or "", docs, limit=2)

    return await FeynmanTeachBackGrader.generate_prompt(
        concept_id=concept.id,
        concept_name=concept.name,
        concept_description=concept.description or "",
        prerequisite_names=prereq_names,
        variant_index=variant,
        exclude_prompt=exclude_prompt,
        passages=passages,
        use_ai=use_ai,
    )


@router.post("/teach-back", response_model=TeachBackGradingResponse)
async def submit_feynman_teach_back(
    req: TeachBackSubmissionRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Nộp bài giải thích khái niệm theo phương pháp Feynman:
    - AI chấm điểm theo rubric 4 tiêu chí (thang 100).
    - Cập nhật năng lực theo kết quả rubric.
    - Tự động ghi nhận Evidence vào lịch sử học tập.
    """
    # 1. Lấy Concept
    c_res = await db.execute(select(Concept).where(Concept.id == req.concept_id))
    concept = c_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    # 2. Lấy User
    user_id = own_id(actor, req.user_id)
    await check_course(db, actor, concept.course_id)

    # 3. Lấy LearnerState
    s_res = await db.execute(
        select(LearnerState).where(
            and_(LearnerState.user_id == user_id, LearnerState.concept_id == req.concept_id)
        )
    )
    learner_state = s_res.scalar_one_or_none()
    current_mastery = learner_state.mastery_score if learner_state else 0.0

    # 4. Lấy trích đoạn tài liệu PDF liên quan để kiểm định căn cứ (Agent 2 Critic)
    docs_res = await db.execute(
        select(Document).where(Document.course_id == concept.course_id, Document.status == "completed")
    )
    docs = docs_res.scalars().all()
    passages = await find_concept_passages_async(concept.name, concept.description or "", docs, limit=3)

    # 5. Kích hoạt FeynmanTeachBackGrader (Generator + Critic Audit)
    grading = await FeynmanTeachBackGrader.grade_explanation(
        concept_name=concept.name,
        concept_description=concept.description,
        user_explanation=req.explanation_text,
        current_mastery=current_mastery,
        passages=passages,
        task_prompt=req.task_prompt,
    )
    grading.concept_id = concept.id

    # 5. Cập nhật Database nếu học viên nộp bài
    now = datetime.now(timezone.utc)
    if not learner_state:
        learner_state = LearnerState(
            user_id=user_id,
            concept_id=req.concept_id,
            mastery_score=grading.new_mastery,
            stability=2.5,
            repetition_count=1,
            last_studied_at=now
        )
        db.add(learner_state)
    else:
        learner_state.mastery_score = grading.new_mastery
        learner_state.repetition_count += 1
        learner_state.last_studied_at = now
        learner_state.stability = round(learner_state.stability * 1.3, 2)

    # 6. Ghi nhận Evidence
    evidence = Evidence(
        user_id=user_id,
        concept_id=req.concept_id,
        is_correct=grading.passed,
        user_response=req.explanation_text,
        response_time_seconds=90,
        error_type="NONE" if grading.passed else "MISCONCEPTION",
        ai_feedback=grading.pedagogical_verdict
    )
    evidence.observation = MasteryObservation(before=current_mastery, after=grading.new_mastery, activity="Giải thích lại")
    db.add(evidence)
    await db.commit()

    return grading


class CheckpointSubmitRequest(BaseModel):
    user_id: Optional[str] = None
    concept_id: str
    selected_option_index: int
    attempt_id: str


@router.get("/lecture/{concept_id}", response_model=ConceptLectureResponse)
async def get_concept_lecture(
    concept_id: str,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Lấy bài giảng Mini tương tác (AI Micro-Lecture & Voice Script) cho khái niệm:
    - Rút trích từ tài liệu PDF của khóa học.
    - Cung cấp kịch bản Voice Tutor tiếng Việt.
    - Cung cấp câu hỏi Checkpoint tương tác.
    """
    c_res = await db.execute(select(Concept).where(Concept.id == concept_id))
    concept = c_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    course_res = await db.execute(select(Course).where(Course.id == concept.course_id))
    course = course_res.scalar_one_or_none()
    course_title = course.title if course else "Khóa học"

    await check_course(db, actor, concept.course_id)
    docs_res = await db.execute(select(Document).where(Document.course_id == concept.course_id))
    docs = docs_res.scalars().all()
    source = await asyncio.to_thread(find_lecture_source, concept.name, docs)
    passages = await find_concept_passages_async(concept.name, concept.description or "", docs, limit=3)
    if not source and passages:
        p0 = passages[0]
        source = {"document_id": p0.document_id, "filename": p0.filename, "page": p0.page, "excerpt": p0.excerpt}

    context_parts = []
    if source and source.get("excerpt"):
        context_parts.append(source["excerpt"])
    for p in passages:
        if p.excerpt and p.excerpt not in context_parts:
            context_parts.append(p.excerpt)
    doc_context = "\n\n".join(context_parts)
    doc_name = (source or {}).get("filename") or (passages[0].filename if passages else "")

    lecture = await ConceptLectureEngine.generate_lecture(
        concept_name=concept.name,
        concept_description=concept.description or "",
        course_title=course_title,
        document_context=doc_context,
        document_filename=doc_name
    )
    lecture.concept_id = concept.id
    lecture.concept_name = concept.name
    lecture.course_id = concept.course_id
    lecture.source = source
    lecture.citation = f"{doc_name} · trang {source['page']}" if source else None
    cp = lecture.quick_checkpoint
    if cp and isinstance(cp.get("options"), list) and isinstance(cp.get("correct_index"), int) and 0 <= cp["correct_index"] < len(cp["options"]):
        from random import shuffle
        order = list(range(len(cp["options"])))
        shuffle(order)
        cp = {**cp, "options": [cp["options"][i] for i in order], "correct_index": order.index(cp["correct_index"])}
        attempt = new_attempt(db, actor, "checkpoint", concept.id, dict(cp))
        lecture.quick_checkpoint = {"attempt_id": attempt.id, "question": cp["question"], "options": cp["options"]}
        await db.commit()
    else:
        lecture.quick_checkpoint = None
    return lecture


@router.post("/checkpoint-submit")
async def submit_lecture_checkpoint(
    req: CheckpointSubmitRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Nộp câu trả lời bài kiểm tra nhanh sau khi xem bài giảng mini:
    - Đối chiếu đáp án của lượt học, cập nhật BKT và lưu bằng chứng một lần.
    """
    c_res = await db.execute(select(Concept).where(Concept.id == req.concept_id))
    concept = c_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    user_id = own_id(actor, req.user_id)
    await check_course(db, actor, concept.course_id)

    attempt = await claim_attempt(db, actor, req.attempt_id, "checkpoint", concept.id)
    if attempt.result is not None:
        return attempt.result
    cp = attempt.items
    if not 0 <= req.selected_option_index < len(cp["options"]):
        raise HTTPException(400, "Phương án không hợp lệ.")
    correct = req.selected_option_index == cp["correct_index"]

    s_res = await db.execute(
        select(LearnerState).where(
            and_(LearnerState.user_id == user_id, LearnerState.concept_id == req.concept_id)
        )
    )
    learner_state = s_res.scalar_one_or_none()
    current_mastery = learner_state.mastery_score if learner_state else 0.0

    new_mastery, delta = BKTEngine.update_mastery(current_mastery, correct)
    now = datetime.now(timezone.utc)

    if not learner_state:
        learner_state = LearnerState(
            user_id=user_id,
            concept_id=req.concept_id,
            mastery_score=new_mastery,
            stability=2.2,
            repetition_count=1,
            last_studied_at=now
        )
        db.add(learner_state)
    else:
        learner_state.mastery_score = new_mastery
        learner_state.repetition_count += 1
        learner_state.last_studied_at = now
        learner_state.stability = round(learner_state.stability * (1.25 if correct else 1.05), 2)

    evidence = Evidence(
        user_id=user_id,
        concept_id=req.concept_id,
        is_correct=correct,
        user_response=f"Lựa chọn đáp án #{req.selected_option_index}",
        response_time_seconds=None,
        error_type="NONE" if correct else "MISCONCEPTION",
        ai_feedback=f"Hoàn thành Checkpoint sau bài giảng Mini của AI Tutor về {concept.name}."
    )
    evidence.observation = MasteryObservation(before=current_mastery, after=new_mastery, activity="Checkpoint")
    db.add(evidence)
    result = {
        "correct_index": cp["correct_index"],
        "explanation": cp.get("explanation", ""),
        "success": True,
        "is_correct": correct,
        "new_mastery": new_mastery,
        "delta_boost": delta
    }
    attempt.result = result
    await db.commit()
    return result


@router.get("/dialogue-probe/{concept_id}", response_model=DialogueProbeResponse)
async def get_multi_agent_dialogue_probe(
    concept_id: str,
    exclude_question: str = "",
    variant: int = 0,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Administrator Agent (§ 3.2.2 arXiv:2503.11733):
    Thiết kế câu hỏi vấn đáp dò ranh giới hiểu dựa trên BKT Mastery hiệu dụng, đồ thị tiên quyết và tài liệu PDF.
    """
    concept = await db.scalar(select(Concept).where(Concept.id == concept_id))
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")
    await check_course(db, actor, concept.course_id)

    learner_state = await db.scalar(
        select(LearnerState).where(
            and_(LearnerState.user_id == actor.id, LearnerState.concept_id == concept_id)
        )
    )
    raw_mastery = learner_state.mastery_score if learner_state else 0.10
    eff_mastery, _, _ = KnowledgeDecayEngine.calculate_effective_mastery(
        raw_mastery,
        learner_state.last_studied_at if learner_state else None,
        learner_state.repetition_count if learner_state else 0,
    )

    p_ids = list((await db.scalars(
        select(ConceptPrerequisite.prerequisite_id).where(ConceptPrerequisite.target_id == concept_id)
    )).all())
    prereq_names = []
    if p_ids:
        prereq_names = list((await db.scalars(
            select(Concept.name).where(Concept.id.in_(p_ids), Concept.course_id == concept.course_id)
        )).all())

    docs = list((await db.scalars(
        select(Document).where(Document.course_id == concept.course_id, Document.status == "completed")
    )).all())
    passages = await find_concept_passages_async(concept.name, concept.description or "", docs, limit=3)

    return await MultiAgentDialogueKTEngine.generate_probe(
        concept_id=concept.id,
        concept_name=concept.name,
        concept_description=concept.description or "",
        prerequisite_names=prereq_names,
        current_mastery=eff_mastery if learner_state else raw_mastery,
        passages=passages,
        exclude_question=exclude_question,
        variant=variant,
    )


@router.post("/dialogue-kt", response_model=DialogueKTSubmitResponse)
async def submit_multi_agent_dialogue_kt(
    req: DialogueKTSubmitRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Multi-Agent Conversational Knowledge Tracing (Administrator -> Judger -> Critic — § 3.2.2 arXiv:2503.11733):
    Đánh giá câu trả lời ngôn ngữ tự nhiên, chống đoán mò bằng từ khóa rời rạc, cập nhật BKT Mastery và lưu vết Evidence.
    """
    concept = await db.scalar(select(Concept).where(Concept.id == req.concept_id))
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    user_id = own_id(actor, req.user_id)
    await check_course(db, actor, concept.course_id)

    learner_state = await db.scalar(
        select(LearnerState).where(
            and_(LearnerState.user_id == user_id, LearnerState.concept_id == req.concept_id)
        )
    )
    current_mastery = learner_state.mastery_score if learner_state else 0.10
    rep_count = learner_state.repetition_count if learner_state else 0

    p_ids = list((await db.scalars(
        select(ConceptPrerequisite.prerequisite_id).where(ConceptPrerequisite.target_id == req.concept_id)
    )).all())
    prereq_names = []
    if p_ids:
        prereq_names = list((await db.scalars(
            select(Concept.name).where(Concept.id.in_(p_ids), Concept.course_id == concept.course_id)
        )).all())

    docs = list((await db.scalars(
        select(Document).where(Document.course_id == concept.course_id, Document.status == "completed")
    )).all())
    passages = await find_concept_passages_async(concept.name, concept.description or "", docs, limit=3)

    kt_result = await MultiAgentDialogueKTEngine.evaluate_dialogue_turn(
        concept_id=concept.id,
        concept_name=concept.name,
        concept_description=concept.description or "",
        prerequisite_names=prereq_names,
        probe_question=req.probe_question,
        student_answer=req.student_answer,
        current_mastery=current_mastery,
        last_studied_at=learner_state.last_studied_at if learner_state else None,
        repetition_count=rep_count,
        passages=passages,
    )

    now = datetime.now(timezone.utc)
    if not learner_state:
        learner_state = LearnerState(
            user_id=user_id,
            concept_id=concept.id,
            mastery_score=kt_result.new_mastery,
            stability=2.4 if kt_result.calibrated_is_correct else 1.8,
            repetition_count=1,
            last_studied_at=now,
        )
        db.add(learner_state)
    else:
        learner_state.mastery_score = kt_result.new_mastery
        learner_state.repetition_count += 1
        learner_state.last_studied_at = now
        learner_state.stability = round(
            learner_state.stability * (1.25 if kt_result.calibrated_is_correct else 1.05), 2
        )

    evidence = Evidence(
        user_id=user_id,
        concept_id=concept.id,
        is_correct=kt_result.calibrated_is_correct,
        user_response=req.student_answer,
        response_time_seconds=60,
        error_type=kt_result.detected_error_type,
        ai_feedback=f"[{kt_result.demonstrated_label}] {kt_result.pedagogical_feedback}",
    )
    evidence.observation = MasteryObservation(
        before=current_mastery,
        after=kt_result.new_mastery,
        activity="Vấn đáp đa tác tử",
    )
    db.add(evidence)
    await db.commit()

    return kt_result
