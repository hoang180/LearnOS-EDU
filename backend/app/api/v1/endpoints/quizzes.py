from datetime import datetime, timezone
from typing import List, Optional, Any, Tuple
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, desc
from sqlalchemy.orm import selectinload

from app.core.database import get_db
from app.models import MasteryObservation, Concept, Question, LearnerState, Evidence, User, ConceptPrerequisite
from app.schemas.quiz import (
    QuestionResponse,
    QuizSubmissionRequest,
    QuizSubmissionResponse,
    LearnerConceptStateResponse,
    EvidenceItemResponse,
    ExamSubmissionRequest,
    ExamSubmissionResponse,
    ConceptMasteryDelta,
    AdaptiveNextQuestionRequest,
    AdaptiveNextQuestionResponse
)
from app.engines.bkt_engine import BKTEngine
from app.engines.decay_engine import KnowledgeDecayEngine
from app.engines.misconception_engine import MisconceptionEngine

from app.core.security import current_user, own_id, check_course, check_concept
from app.services.assessments import new_attempt, claim_attempt
from pydantic import BaseModel, Field
import random

router = APIRouter()


@router.get("/concept/{concept_id}", response_model=List[QuestionResponse])
async def get_questions_by_concept(
    concept_id: str,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Lấy danh sách các câu hỏi đánh giá theo Concept."""
    concept_res = await db.execute(select(Concept).where(Concept.id == concept_id))
    concept = concept_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm (Concept) không tồn tại.")

    await check_concept(db, actor, concept_id)
    q_res = await db.execute(select(Question).where(Question.concept_id == concept_id))
    questions = q_res.scalars().all()

    return [
        QuestionResponse(
            id=q.id,
            concept_id=q.concept_id,
            concept_name=concept.name,
            question_text=q.question_text,
            question_type=q.question_type,
            options=q.options,
            difficulty=q.difficulty
        )
        for q in questions
    ]


def evaluate_quiz_answer(
    question_options: Any,
    correct_answer: str,
    user_answer: str,
    selected_index: Optional[int] = None
) -> tuple[bool, Optional[int]]:
    """
    Xác định tính đúng/sai và chỉ số (0..3) của đáp án đúng một cách toàn diện:
    - Hỗ trợ options dạng danh sách dict [{"id": "A", "text": "..."}]
    - Hỗ trợ options dạng danh sách chuỗi ["A. ...", "B. ..."] hoặc ["Giải thuật...", "Mô hình..."]
    - Hỗ trợ user_answer là ký tự 'A'/'B'/'C'/'D', chỉ số selected_index, hoặc chuỗi văn bản
    """
    options = question_options if isinstance(question_options, list) else []
    correct_str = str(correct_answer or "").strip()
    correct_upper = correct_str.upper()
    correct_idx = None

    # 1. Tìm vị trí (index) của đáp án đúng trong danh sách options
    for idx, opt in enumerate(options):
        if isinstance(opt, dict):
            opt_id = str(opt.get("id", "")).strip().upper()
            opt_text = str(opt.get("text", "")).strip()
            if opt_id and opt_id == correct_upper:
                correct_idx = idx
                break
            if opt_text and (opt_text.lower() == correct_str.lower() or opt_text.upper() == correct_upper):
                correct_idx = idx
                break
            combined = f"{opt_id}. {opt_text}".strip().upper()
            if combined == correct_upper or combined.startswith(correct_upper):
                correct_idx = idx
                break
        elif isinstance(opt, str):
            opt_clean = opt.strip()
            opt_upper = opt_clean.upper()
            if opt_clean.lower() == correct_str.lower():
                correct_idx = idx
                break
            if correct_upper in ["A", "B", "C", "D"]:
                if idx == (ord(correct_upper) - 65):
                    correct_idx = idx
                    break
                if opt_upper.startswith(f"{correct_upper}.") or opt_upper.startswith(f"{correct_upper}:") or opt_upper.startswith(f"{correct_upper} "):
                    correct_idx = idx
                    break
            if len(correct_str) > 3:
                if opt_clean.lower().startswith(correct_str.lower()) or correct_str.lower().startswith(opt_clean.lower()):
                    correct_idx = idx
                    break

    # Nếu chưa tìm thấy và correct_answer là A, B, C, D
    if correct_idx is None and correct_upper in ["A", "B", "C", "D"]:
        cand_idx = ord(correct_upper) - 65
        if 0 <= cand_idx < len(options):
            correct_idx = cand_idx

    # 2. Xác định user_idx (chỉ số phương án học viên đã chọn)
    user_str = str(user_answer or "").strip()
    user_upper = user_str.upper()
    user_idx = None

    if selected_index is not None and 0 <= selected_index < len(options):
        user_idx = selected_index
    elif user_upper in ["A", "B", "C", "D"]:
        cand_idx = ord(user_upper) - 65
        if 0 <= cand_idx < len(options):
            user_idx = cand_idx
    else:
        for idx, opt in enumerate(options):
            if isinstance(opt, dict):
                opt_id = str(opt.get("id", "")).strip().upper()
                opt_text = str(opt.get("text", "")).strip()
                if opt_id and opt_id == user_upper:
                    user_idx = idx
                    break
                if opt_text.lower() == user_str.lower():
                    user_idx = idx
                    break
            elif isinstance(opt, str):
                if opt.strip().lower() == user_str.lower():
                    user_idx = idx
                    break

    # 3. So sánh tính đúng / sai
    is_correct = False
    if user_idx is not None and correct_idx is not None:
        is_correct = (user_idx == correct_idx)
    else:
        if user_upper == correct_upper or user_str.lower() == correct_str.lower():
            is_correct = True
        elif len(user_str) > 3 and (user_str.lower() in correct_str.lower() or correct_str.lower() in user_str.lower()):
            is_correct = True

    return is_correct, correct_idx


@router.post("/submit", response_model=QuizSubmissionResponse)
async def submit_quiz_answer(
    req: QuizSubmissionRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Nộp bài giải của học viên:
    1. Kiểm tra tính đúng / sai.
    2. Cập nhật điểm Mastery theo mô hình Bayesian Knowledge Tracing (BKT).
    3. Nếu sai: Phân loại lỗi sai và Misconception bằng Mistake Intelligence.
    4. Cập nhật Ebbinghaus Decay và lưu vết Evidence vào Database.
    """
    # 1. Lấy thông tin Question và Concept
    q_res = await db.execute(select(Question).where(Question.id == req.question_id))
    question = q_res.scalar_one_or_none()
    if not question:
        raise HTTPException(status_code=404, detail="Câu hỏi không tồn tại.")

    c_res = await db.execute(select(Concept).where(Concept.id == req.concept_id))
    concept = c_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    if question.concept_id != concept.id:
        raise HTTPException(400, "Câu hỏi thuộc khái niệm khác.")
    await check_course(db, actor, concept.course_id)
    user_id = own_id(actor, req.user_id)

    is_correct, correct_index = evaluate_quiz_answer(
        question_options=question.options,
        correct_answer=question.correct_answer,
        user_answer=req.user_answer,
        selected_index=req.selected_index
    )

    # 3. Lấy hoặc tạo LearnerState
    state_res = await db.execute(
        select(LearnerState).where(
            LearnerState.user_id == user_id,
            LearnerState.concept_id == req.concept_id
        )
    )
    learner_state = state_res.scalar_one_or_none()
    previous_mastery = learner_state.mastery_score if learner_state else 0.0

    # 4. Cập nhật BKT Mastery thích ứng theo độ khó câu hỏi (Adaptive Item BKT)
    new_mastery, delta_mastery = BKTEngine.update_mastery(
        prior_mastery=previous_mastery,
        is_correct=is_correct,
        difficulty=question.difficulty
    )

    # 5. Phân tích lỗi sai bằng MisconceptionEngine (nếu sai)
    error_type = "NONE"
    ai_feedback = "Tuyệt vời! Bạn đã nắm vững khái niệm này."
    remediation_suggestion = None
    suspected_prerequisite = None

    if not is_correct:
        # Lấy tên các prerequisite concepts để hỗ trợ phân loại lỗi
        prereq_edges_res = await db.execute(
            select(ConceptPrerequisite).where(ConceptPrerequisite.target_id == req.concept_id)
        )
        prereq_ids = [e.prerequisite_id for e in prereq_edges_res.scalars().all()]
        
        prereq_names = []
        if prereq_ids:
            p_res = await db.execute(select(Concept.name).where(Concept.id.in_(prereq_ids)))
            prereq_names = [row[0] for row in p_res.fetchall()]

        analysis = await MisconceptionEngine.analyze_error(
            concept_name=concept.name,
            question_text=question.question_text,
            correct_answer=question.correct_answer,
            user_answer=req.user_answer,
            explanation=question.explanation,
            prerequisite_names=prereq_names
        )
        suspected_prerequisite = analysis.root_cause_concept if analysis.root_cause_concept in prereq_names else None
        error_type = analysis.error_type
        ai_feedback = analysis.pedagogical_feedback
        remediation_suggestion = analysis.remediation_suggestion

    # 6. Cập nhật LearnerState vào DB
    now = datetime.now(timezone.utc)
    if not learner_state:
        learner_state = LearnerState(
            user_id=user_id,
            concept_id=req.concept_id,
            mastery_score=new_mastery,
            stability=2.0,
            repetition_count=1,
            last_studied_at=now
        )
        db.add(learner_state)
    else:
        learner_state.mastery_score = new_mastery
        learner_state.repetition_count += 1
        learner_state.last_studied_at = now
        learner_state.stability = round(learner_state.stability * 1.2, 2)

    # 7. Tính Effective Mastery & Decay
    effective_mastery, retention_rate, is_at_decay_risk = KnowledgeDecayEngine.calculate_effective_mastery(
        last_mastery=new_mastery,
        last_studied_at=now,
        repetition_count=learner_state.repetition_count,
        current_time=now
    )

    # 8. Lưu Evidence Log
    evidence = Evidence(
        user_id=user_id,
        concept_id=req.concept_id,
        question_id=req.question_id,
        is_correct=is_correct,
        user_response=str(req.user_answer),
        response_time_seconds=req.response_time_seconds or 30,
        error_type=error_type,
        ai_feedback=ai_feedback
    )
    evidence.observation = MasteryObservation(before=previous_mastery, after=new_mastery, activity="Trắc nghiệm")
    db.add(evidence)
    await db.commit()

    return QuizSubmissionResponse(
        is_correct=is_correct,
        user_answer=str(req.user_answer),
        correct_answer=question.correct_answer,
        correct_index=correct_index,
        explanation=question.explanation,
        previous_mastery=previous_mastery,
        new_mastery=new_mastery,
        delta_mastery=delta_mastery,
        effective_mastery=effective_mastery,
        retention_rate=retention_rate,
        is_at_decay_risk=is_at_decay_risk,
        error_type=error_type,
        ai_feedback=ai_feedback,
        suspected_prerequisite=suspected_prerequisite,
        remediation_suggestion=remediation_suggestion
    )


@router.get("/learner-state/{user_id}/concept/{concept_id}", response_model=LearnerConceptStateResponse)
async def get_concept_learner_state(
    user_id: str,
    concept_id: str,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Lấy trạng thái học tập chi tiết của học viên cho một Concept."""
    c_res = await db.execute(select(Concept).where(Concept.id == concept_id))
    concept = c_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    s_res = await db.execute(
        select(LearnerState).where(
            LearnerState.user_id == user_id,
            LearnerState.concept_id == concept_id
        )
    )
    state = s_res.scalar_one_or_none()

    own_id(actor, user_id)
    raw_m = state.mastery_score if state else 0.0
    last_studied = state.last_studied_at if state else None
    rep_count = state.repetition_count if state else 0

    eff_m, retention, is_decay = KnowledgeDecayEngine.calculate_effective_mastery(
        last_mastery=raw_m,
        last_studied_at=last_studied,
        repetition_count=rep_count
    )

    status_str = "NOT_STARTED"
    if is_decay:
        status_str = "DECAY_RISK"
    elif eff_m >= 0.8:
        status_str = "MASTERED"
    elif eff_m >= 0.5:
        status_str = "LEARNING"
    elif eff_m > 0.0:
        status_str = "WEAK"

    return LearnerConceptStateResponse(
        concept_id=concept.id,
        concept_name=concept.name,
        slug=concept.slug,
        raw_mastery=raw_m,
        effective_mastery=eff_m,
        retention_rate=retention,
        repetition_count=rep_count,
        is_at_decay_risk=is_decay,
        status=status_str,
        last_studied_at=last_studied
    )


@router.get("/learner-state/{user_id}/evidences", response_model=List[EvidenceItemResponse])
async def list_user_evidences(
    user_id: str,
    concept_id: Optional[str] = None,
    course_id: Optional[str] = None,
    limit: int = 20,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Lấy danh sách bằng chứng học tập (Evidence History) của người học."""
    own_id(actor, user_id)
    query = select(Evidence).where(Evidence.user_id == user_id)
    if course_id:
        await check_course(db, actor, course_id)
        query = query.join(Concept).where(Concept.course_id == course_id)
    query = query.options(selectinload(Evidence.observation), selectinload(Evidence.question))
    if concept_id:
        query = query.where(Evidence.concept_id == concept_id)
    query = query.order_by(desc(Evidence.created_at)).limit(limit)

    result = await db.execute(query)
    evidences = result.scalars().all()

    return [
        EvidenceItemResponse(
            id=ev.id,
            concept_id=ev.concept_id,
            is_correct=ev.is_correct,
            user_response=ev.user_response,
            question_text=ev.question.question_text if ev.question else None,
            activity=ev.observation.activity if ev.observation else None,
            mastery_before=ev.observation.before if ev.observation else None,
            mastery_after=ev.observation.after if ev.observation else None,
            error_type=ev.error_type,
            ai_feedback=ev.ai_feedback,
            created_at=ev.created_at
        )
        for ev in evidences
    ]


@router.get("/learner/{user_id}/state")
async def get_all_learner_states(
    user_id: str,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Lấy danh sách toàn bộ trạng thái làm chủ của học viên."""
    own_id(actor, user_id)
    states_res = await db.execute(
        select(LearnerState).where(LearnerState.user_id == user_id)
    )
    states = states_res.scalars().all()

    result_states = []
    for s in states:
        eff_m, ret, is_decay = KnowledgeDecayEngine.calculate_effective_mastery(
            last_mastery=s.mastery_score,
            last_studied_at=s.last_studied_at,
            repetition_count=s.repetition_count
        )
        result_states.append({
            "concept_id": s.concept_id,
            "raw_mastery": s.mastery_score,
            "effective_mastery": eff_m,
            "retention_rate": ret,
            "decay_risk_flag": is_decay,
            "repetition_count": s.repetition_count,
            "last_practiced_at": s.last_studied_at.isoformat() if s.last_studied_at else None
        })

    return {
        "user_id": user_id,
        "states": result_states
    }


class ExamStart(BaseModel):
    course_id: str
    count: int = Field(ge=1, le=100)


@router.post("/exam-start")
async def start_exam(req: ExamStart, actor: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    await check_course(db, actor, req.course_id)
    rows = list((await db.execute(select(Question, Concept.name).join(Concept)
                             .where(Concept.course_id == req.course_id))).all())

    # Tự động bổ sung ngân hàng đề nếu khóa học hiện có ít câu hỏi hơn số lượng yêu cầu của bài thi
    if len(rows) < req.count:
        from app.models import Course, Document
        from app.engines.quiz_generator_engine import QuizGeneratorEngine
        from app.services.tutor_sources import find_concept_passages_async

        course_obj = await db.get(Course, req.course_id)
        concepts = list((await db.scalars(select(Concept).where(Concept.course_id == req.course_id))).all())
        if concepts:
            docs = list((await db.scalars(
                select(Document).where(Document.course_id == req.course_id, Document.status == "completed")
            )).all())
            existing_texts = {q.question_text.strip().lower() for q, _ in rows if q.question_text}
            missing = req.count - len(rows)
            per_concept = max(2, min(4, (missing + len(concepts) - 1) // len(concepts) + 1))

            for c in concepts:
                if len(rows) >= req.count:
                    break
                passages = await find_concept_passages_async(c.name, c.description or "", docs, limit=2)
                generated = await QuizGeneratorEngine.generate_questions(
                    concept_name=c.name,
                    concept_description=c.description or "",
                    course_title=course_obj.title if course_obj else "Khóa học",
                    count=per_concept,
                    passages=passages,
                )
                for item in generated:
                    q_txt = str(item.get("question_text", "")).strip()
                    if not q_txt or q_txt.lower() in existing_texts:
                        continue
                    opts = item.get("options") or []
                    if not isinstance(opts, list) or len(opts) < 2:
                        continue
                    new_q = Question(
                        concept_id=c.id,
                        question_text=q_txt,
                        question_type="MULTIPLE_CHOICE",
                        options=opts,
                        correct_answer=str(item.get("correct_answer", "")).strip(),
                        explanation=str(item.get("explanation", f"Giải thích cho {c.name}")).strip(),
                        difficulty=float(item.get("difficulty", 0.5)),
                    )
                    db.add(new_q)
                    await db.flush()
                    rows.append((new_q, c.name))
                    existing_texts.add(q_txt.lower())
                    if len(rows) >= req.count:
                        break

    random.shuffle(rows)
    items = {}
    questions = []
    for q, name in rows:
        _, key = evaluate_quiz_answer(q.options, q.correct_answer, "")
        if key is None or not isinstance(q.options, list) or len(q.options) < 2:
            continue
        options = [opt if isinstance(opt, str) else opt.get("text", opt.get("id", "")) for opt in q.options]
        items[q.id] = dict(concept_id=q.concept_id, concept_name=name, key=key, options=options)
        questions.append(dict(id=q.id, concept_id=q.concept_id, conceptName=name, question_text=q.question_text, options=options))
        if len(questions) == req.count:
            break
    if not questions:
        raise HTTPException(409, "Môn này chưa có câu trắc nghiệm đủ đáp án để mở đề thi.")
    attempt = new_attempt(db, actor, "exam", req.course_id, items)
    await db.commit()
    return {"attempt_id": attempt.id, "questions": questions}


@router.post("/exam-submit", response_model=ExamSubmissionResponse)
async def submit_exam_session(
    req: ExamSubmissionRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Nộp kết quả bài thi thử Exam Simulator:
    1. Xác định User hợp lệ.
    2. Duyệt qua từng câu trả lời trong bài thi và cập nhật BKT Mastery cho từng Concept tương ứng.
    3. Ghi nhận vết Evidence bài thi vào Database cho từng câu.
    4. Cập nhật độ bền trí nhớ Ebbinghaus và thời gian học cuối.
    5. Tính điểm hệ 10 và xếp loại học thuật chuẩn hóa (A, B, C, D, F).
    """
    user_id = own_id(actor, req.user_id)
    await check_course(db, actor, req.course_id)
    attempt = await claim_attempt(db, actor, req.attempt_id, "exam", req.course_id)
    if attempt.result is not None:
        return attempt.result
    submitted = {item.question_id for item in req.submissions}
    if submitted != set(attempt.items) or len(submitted) != len(req.submissions):
        raise HTTPException(400, "Danh sách câu hỏi khác với đề thi đã cấp.")
    graded = {}
    breakdown = {}
    for item in req.submissions:
        snapshot = attempt.items[item.question_id]
        choice = item.selected_index
        if choice is not None and not 0 <= choice < len(snapshot["options"]):
            raise HTTPException(400, "Phương án không hợp lệ.")
        item.concept_id = snapshot["concept_id"]
        graded[item.question_id] = choice == snapshot["key"]
        item.user_answer = snapshot["options"][choice] if choice is not None else "Bỏ trống"
        counts = breakdown.setdefault(snapshot["concept_name"], {"correct": 0, "total": 0})
        counts["total"] += 1
        counts["correct"] += int(graded[item.question_id])
    now = datetime.now(timezone.utc)
    total_q = len(req.submissions)
    correct_cnt = sum(graded.values())
    score10 = round((correct_cnt / max(1, total_q)) * 10, 1)
    percentage = round((correct_cnt / max(1, total_q)) * 100)

    # Xác định Xếp loại
    if score10 >= 8.5:
        letter_grade, grade_label, grade_color = "A", "Xuất sắc", "#10b981"
    elif score10 >= 7.0:
        letter_grade, grade_label, grade_color = "B", "Khá giỏi", "#3b82f6"
    elif score10 >= 5.5:
        letter_grade, grade_label, grade_color = "C", "Trung bình khá", "#f59e0b"
    elif score10 >= 4.0:
        letter_grade, grade_label, grade_color = "D", "Trung bình", "#f97316"
    else:
        letter_grade, grade_label, grade_color = "F", "Chưa đạt", "#ef4444"

    # Nhóm câu hỏi theo concept để cập nhật BKT
    concept_map = {}
    for item in req.submissions:
        concept_map.setdefault(item.concept_id, []).append(item)

    concept_updates: List[ConceptMasteryDelta] = []

    for c_id, items in concept_map.items():
        # Lấy Concept Entity
        c_res = await db.execute(select(Concept).where(Concept.id == c_id))
        concept_obj = c_res.scalar_one_or_none()
        if not concept_obj:
            raise HTTPException(409, "Chủ đề của đề thi đã bị xóa. Vui lòng mở đề mới.")
        c_name = concept_obj.name

        # Lấy LearnerState
        s_res = await db.execute(
            select(LearnerState).where(
                LearnerState.user_id == user_id,
                LearnerState.concept_id == c_id
            )
        )
        learner_state = s_res.scalar_one_or_none()
        initial_m = learner_state.mastery_score if learner_state else 0.10
        cur_m = initial_m

        for item in items:
            before = cur_m
            cur_m, _ = BKTEngine.update_mastery(prior_mastery=cur_m, is_correct=graded[item.question_id])

            # Ghi nhận Evidence
            ev = Evidence(
                user_id=user_id,
                concept_id=c_id,
                question_id=item.question_id if await db.get(Question, item.question_id) else None,
                is_correct=graded[item.question_id],
                user_response=item.user_answer or f"Lựa chọn index {item.selected_index}",
                response_time_seconds=max(5, req.time_spent_seconds // max(1, total_q)),
                error_type="NONE" if graded[item.question_id] else "EXAM_MISTAKE",
                ai_feedback=f"Bài thi thử Exam Simulator (Điểm: {score10}/10 - {letter_grade})"
            )
            ev.observation = MasteryObservation(before=before, after=cur_m, activity="Thi thử")
            db.add(ev)

        # Cập nhật State
        if not learner_state:
            learner_state = LearnerState(
                user_id=user_id,
                concept_id=c_id,
                mastery_score=cur_m,
                stability=2.5,
                repetition_count=len(items),
                last_studied_at=now
            )
            db.add(learner_state)
        else:
            learner_state.mastery_score = cur_m
            learner_state.repetition_count += len(items)
            learner_state.last_studied_at = now
            learner_state.stability = round(learner_state.stability * 1.3, 2)

        concept_updates.append(ConceptMasteryDelta(
            concept_id=c_id,
            concept_name=c_name,
            previous_mastery=initial_m,
            new_mastery=cur_m,
            delta=round(cur_m - initial_m, 4)
        ))

    result = ExamSubmissionResponse(
        breakdown=breakdown,
        total_questions=total_q,
        correct_count=correct_cnt,
        score_10=score10,
        percentage=percentage,
        letter_grade=letter_grade,
        grade_label=grade_label,
        grade_color=grade_color,
        time_spent_seconds=req.time_spent_seconds,
        concept_updates=concept_updates,
        message=f"Đã lưu kết quả bài thi thành công vào hồ sơ học viên. Điểm: {score10}/10 ({letter_grade} - {grade_label})."
    )
    attempt.result = result.model_dump()
    await db.commit()
    return result


@router.post("/adaptive-next", response_model=AdaptiveNextQuestionResponse)
async def get_adaptive_next_question(
    req: AdaptiveNextQuestionRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Computerized Adaptive Testing (CAT) Engine:
    Thuật toán chọn câu hỏi tiếp theo thích ứng theo thực lực người học và phân tích lỗi sai:
    1. Nếu sai do PREREQUISITE_GAP -> Lùi về câu hỏi tiên quyết (Remediation Branching).
    2. Nếu đúng liên tiếp hoặc Mastery >= 0.65 -> Tăng độ khó câu hỏi (Challenge Branching D >= 0.7).
    3. Nếu sai hoặc Mastery < 0.45 -> Hạ độ khó câu hỏi về Nhận biết/Thông hiểu (Consolidation Branching D <= 0.55).
    """
    concept_res = await db.execute(select(Concept).where(Concept.id == req.concept_id))
    concept = concept_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    # 1. Xác định năng lực học viên
    user_id = own_id(actor, req.user_id)
    await check_course(db, actor, concept.course_id)

    current_mastery = 0.25
    if user_id:
        st_res = await db.execute(
            select(LearnerState).where(
                LearnerState.user_id == user_id,
                LearnerState.concept_id == req.concept_id
            )
        )
        st = st_res.scalar_one_or_none()
        if st:
            current_mastery = st.mastery_score

    answered_set = set(req.answered_question_ids or [])
    if req.last_question_id:
        answered_set.add(req.last_question_id)

    # 2. Kiểm tra Nhánh 1: Cứu trợ tiên quyết (PREREQUISITE REMEDIATION)
    if req.was_correct is False and req.error_type == "PREREQUISITE_GAP":
        candidates = (await db.scalars(
            select(Concept).join(ConceptPrerequisite, ConceptPrerequisite.prerequisite_id == Concept.id)
            .where(ConceptPrerequisite.target_id == concept.id, Concept.course_id == concept.course_id)
            .order_by(Concept.name)
        )).all()
        candidates.sort(key=lambda c: c.name != req.suspected_prerequisite)
        for p_concept in candidates:
            # Tìm câu hỏi của concept tiên quyết này
            pq_res = await db.execute(select(Question).where(Question.concept_id == p_concept.id))
            pq_list = [q for q in pq_res.scalars().all() if q.id not in answered_set]
            if pq_list:
                selected_q = pq_list[0]
                return AdaptiveNextQuestionResponse(
                    question=QuestionResponse(
                        id=selected_q.id,
                        concept_id=p_concept.id,
                        concept_name=p_concept.name,
                        question_text=selected_q.question_text,
                        question_type=selected_q.question_type,
                        options=selected_q.options,
                        difficulty=selected_q.difficulty
                    ),
                    adaptive_strategy="PREREQUISITE_REMEDIATION",
                    adaptive_reason=f"Một nguyên nhân có thể là kiến thức nền. Hãy kiểm tra giả thuyết này bằng một câu về '{p_concept.name}'.",
                    theta_mastery=current_mastery,
                    is_prerequisite_remediation=True,
                    remediation_concept_name=p_concept.name,
                    total_remaining=len(pq_list)
                )

    # 3. Lấy danh sách câu hỏi của concept hiện tại
    all_q_res = await db.execute(select(Question).where(Question.concept_id == req.concept_id))
    all_questions = all_q_res.scalars().all()

    if not all_questions:
        raise HTTPException(status_code=404, detail="Khái niệm này chưa có câu hỏi nào trong ngân hàng đề.")

    available_questions = [q for q in all_questions if q.id not in answered_set]
    if not available_questions:
        # Nếu đã làm hết câu hỏi, cho phép lặp lại câu hỏi có độ khó phù hợp
        available_questions = all_questions

    # 4. Xác định Nhánh thích ứng theo năng lực
    selected_question = None
    strategy = "STANDARD"
    reason = "Lựa chọn câu hỏi chuẩn mực theo đồ thị năng lực."

    # Nhánh 2: Thử thách nâng cao (CHALLENGE_ADVANCED)
    if (req.was_correct is True and current_mastery >= 0.60) or current_mastery >= 0.75:
        hard_candidates = [q for q in available_questions if q.difficulty >= 0.65]
        if hard_candidates:
            # Chọn câu khó nhất
            hard_candidates.sort(key=lambda x: x.difficulty, reverse=True)
            selected_question = hard_candidates[0]
            strategy = "CHALLENGE_ADVANCED"
            reason = f"Xuất sắc! Năng lực BKT θ = {round(current_mastery * 100)}%. CAT nâng độ khó lên mức Vận dụng cao (D={selected_question.difficulty}) để kiểm tra độ hiểu sâu."
        
    # Nhánh 3: Củng cố nền tảng (FOUNDATION_CONSOLIDATION)
    if not selected_question and (req.was_correct is False or current_mastery < 0.45):
        easy_candidates = [q for q in available_questions if q.difficulty <= 0.60]
        if easy_candidates:
            # Chọn câu nhận biết/thông hiểu
            easy_candidates.sort(key=lambda x: x.difficulty)
            selected_question = easy_candidates[0]
            strategy = "FOUNDATION_CONSOLIDATION"
            reason = f"Hệ thống điều chỉnh độ khó về mức Thông hiểu (D={selected_question.difficulty}) để bạn củng cố lại nguyên lý then chốt trước khi thử lại."

    # Nhánh 4: Standard
    if not selected_question:
        # Sắp xếp câu hỏi gần độ khó mong muốn nhất
        target_diff = min(0.9, max(0.3, current_mastery))
        available_questions.sort(key=lambda q: abs(q.difficulty - target_diff))
        selected_question = available_questions[0]
        strategy = "STANDARD"
        reason = f"Độ khó cân bằng phù hợp năng lực hiện tại (D={selected_question.difficulty}, θ={round(current_mastery * 100)}%)."

    remaining_cnt = len([q for q in all_questions if q.id not in answered_set and q.id != selected_question.id])

    if req.last_question_id:
        previous_question = await db.get(Question, req.last_question_id)
        if previous_question and previous_question.concept_id != concept.id:
            reason = "Quay lại chủ đề ban đầu để kiểm tra lại sau câu hỏi kiến thức nền."
    if selected_question.id in answered_set:
        reason += " Bạn đã làm hết câu mới của chủ đề, đây là câu ôn lại."
    return AdaptiveNextQuestionResponse(
        question=QuestionResponse(
            id=selected_question.id,
            concept_id=concept.id,
            concept_name=concept.name,
            question_text=selected_question.question_text,
            question_type=selected_question.question_type,
            options=selected_question.options,
            difficulty=selected_question.difficulty
        ),
        adaptive_strategy=strategy,
        adaptive_reason=reason,
        theta_mastery=current_mastery,
        is_prerequisite_remediation=False,
        remediation_concept_name=None,
        total_remaining=remaining_cnt
    )



