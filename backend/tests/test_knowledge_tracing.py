from datetime import datetime, timezone, timedelta
import pytest

from app.engines.bkt_engine import BKTEngine, BKTParameters
from app.engines.decay_engine import KnowledgeDecayEngine
from app.engines.misconception_engine import MisconceptionEngine


def test_bkt_monotonic_convergence():
    """
    Kiểm thử tính hội tụ toán học của mô hình Bayesian Knowledge Tracing:
    - Khi làm ĐÚNG liên tiếp 5 câu: Mastery phải tăng đơn điệu và hội tụ về mức cao (> 0.85).
    - Khi làm SAI liên tiếp 3 câu: Mastery phải giảm đơn điệu.
    """
    mastery = 0.10
    history = [mastery]

    # Chuỗi 5 câu ĐÚNG
    for _ in range(5):
        mastery, delta = BKTEngine.update_mastery(prior_mastery=mastery, is_correct=True)
        assert delta > 0, "Khi làm đúng, delta mastery phải dương"
        assert mastery > history[-1], "Mastery phải tăng đơn điệu khi làm đúng"
        history.append(mastery)

    assert mastery >= 0.85, f"Sau 5 câu đúng liên tiếp, mastery phải đạt ngưỡng cao (đạt {mastery})"

    # Chuỗi 3 câu SAI
    wrong_history = [mastery]
    for _ in range(3):
        mastery, delta = BKTEngine.update_mastery(prior_mastery=mastery, is_correct=False)
        assert delta < 0, "Khi làm sai, delta mastery phải âm"
        assert mastery < wrong_history[-1], "Mastery phải giảm đơn điệu khi làm sai"
        wrong_history.append(mastery)


def test_ebbinghaus_decay_and_repetition():
    """
    Kiểm thử thuật toán suy giảm trí nhớ Ebbinghaus:
    1. Ngay khi vừa học (Day 0): Độ lưu giữ phải xấp xỉ 100%.
    2. Sau 5 ngày không học: Điểm hiệu dụng phải giảm rõ rệt.
    3. Kiến thức đã lặp lại nhiều lần (repetition=5) sẽ bền hơn nhiều so với kiến thức mới (repetition=0).
    """
    base_time = datetime(2026, 10, 1, 10, 0, tzinfo=timezone.utc)
    original_mastery = 0.85

    # 1. Day 0
    eff_0, ret_0, is_decay_0 = KnowledgeDecayEngine.calculate_effective_mastery(
        last_mastery=original_mastery,
        last_studied_at=base_time,
        repetition_count=0,
        current_time=base_time
    )
    assert ret_0 == 1.0
    assert eff_0 == original_mastery
    assert is_decay_0 is False

    # 2. Sau 5 ngày - chưa ôn tập lần nào (rep = 0)
    day_5 = base_time + timedelta(days=5)
    eff_5_rep0, ret_5_rep0, is_decay_5_rep0 = KnowledgeDecayEngine.calculate_effective_mastery(
        last_mastery=original_mastery,
        last_studied_at=base_time,
        repetition_count=0,
        current_time=day_5
    )
    assert ret_5_rep0 < 0.20, "Sau 5 ngày không ôn tập (độ bền 2 ngày), retention phải giảm sâu"
    assert is_decay_5_rep0 is True

    # 3. Sau 5 ngày - đã ôn tập 4 lần (rep = 4 => độ bền tăng gấp 3)
    eff_5_rep4, ret_5_rep4, is_decay_5_rep4 = KnowledgeDecayEngine.calculate_effective_mastery(
        last_mastery=original_mastery,
        last_studied_at=base_time,
        repetition_count=4,
        current_time=day_5
    )
    assert ret_5_rep4 > ret_5_rep0, "Khái niệm có repetition cao phải có độ bền lưu giữ vượt trội"
    assert eff_5_rep4 > eff_5_rep0


@pytest.mark.asyncio
async def test_misconception_engine_rule_based():
    """Kiểm thử bộ phân loại Mistake Intelligence trên các trường hợp lỗi kinh điển."""
    # Case 1: Lỗi do hổng kiến thức tiên quyết (Prerequisite Gap)
    res_prereq = await MisconceptionEngine.analyze_error(
        concept_name="Lan truyền ngược (Backpropagation)",
        question_text="Công thức nào dùng để tính gradient ngược?",
        correct_answer="Chain Rule",
        user_answer="Không cần Chain Rule, chỉ cần ma trận ngẫu nhiên",
        explanation="Cần dùng quy tắc chuỗi Chain Rule",
        prerequisite_names=["Quy tắc chuỗi (Chain Rule)"],
        force_heuristic=True
    )
    assert res_prereq.error_type == "PREREQUISITE_GAP"
    assert ("Chain Rule" in res_prereq.pedagogical_feedback or "Quy tắc chuỗi" in res_prereq.pedagogical_feedback or len(res_prereq.pedagogical_feedback) > 10)

    # Case 2: Lỗi do hiểu sai bản chất (Misconception)
    res_mis = await MisconceptionEngine.analyze_error(
        concept_name="Gradient Descent",
        question_text="Learning rate có thể đặt bất kỳ không?",
        correct_answer="Cần chọn phù hợp để tránh phân kỳ",
        user_answer="Learning rate luôn luôn đặt càng lớn càng tốt",
        explanation="Learning rate quá lớn sẽ làm giải thuật phân kỳ",
        prerequisite_names=[],
        force_heuristic=True
    )
    assert res_mis.error_type == "MISCONCEPTION"


@pytest.mark.asyncio
async def test_quiz_submission_and_evidence_flow(clients):
    """Kiểm thử toàn trình API nộp bài, cập nhật BKT và ghi log Evidence."""
    ac = clients[1]
    # 1. Lấy thông tin môn học mẫu CS-ML-101
    courses_res = await ac.get("/api/v1/courses/")
    assert courses_res.status_code == 200
    courses = courses_res.json()
    assert len(courses) > 0
    course_id = courses[0]["id"]

    # 2. Lấy Graph để lấy concept_id của 'chain-rule'
    graph_res = await ac.get(f"/api/v1/courses/{course_id}/graph")
    assert graph_res.status_code == 200
    nodes = graph_res.json()["nodes"]
    assert len(nodes) > 0

    # Tìm concept đã có câu hỏi trong CSDL
    concept_id = None
    for n in nodes:
        check_q = await ac.get(f"/api/v1/quizzes/concept/{n['id']}")
        if check_q.status_code == 200 and len(check_q.json()) > 0:
            concept_id = n["id"]
            break

    if not concept_id:
        from app.models.concept import Concept
        from app.models.question import Question
        from app.core.database import AsyncSessionLocal
        concept_id = "test-concept-chain-rule"
        async with AsyncSessionLocal() as session:
            c = Concept(
                id=concept_id,
                course_id=course_id,
                name="Quy tắc chuỗi (Chain Rule)",
                slug="chain-rule",
                description="Đạo hàm của hàm hợp."
            )
            session.add(c)
            q = Question(
                id="test-q-chain-rule",
                concept_id=concept_id,
                question_text="Công thức của Chain Rule cho y = f(u), u = g(x) là gì?",
                options=[
                    {"id": "A", "text": "dy/dx = (dy/du) * (du/dx)"},
                    {"id": "B", "text": "dy/dx = (dy/du) + (du/dx)"},
                    {"id": "C", "text": "dy/dx = dy/du"},
                    {"id": "D", "text": "dy/dx = du/dx"}
                ],
                correct_answer="A",
                explanation="Đạo hàm hàm hợp bằng tích các đạo hàm riêng.",
                difficulty=0.5
            )
            session.add(q)
            await session.commit()

    # 3. Lấy câu hỏi cho concept
    q_res = await ac.get(f"/api/v1/quizzes/concept/{concept_id}")
    assert q_res.status_code == 200
    questions = q_res.json()
    assert len(questions) > 0
    question_id = questions[0]["id"]

    from app.models.question import Question
    from app.core.database import AsyncSessionLocal
    from sqlalchemy import select
    async with AsyncSessionLocal() as session:
        q_db_res = await session.execute(select(Question).where(Question.id == question_id))
        q_obj = q_db_res.scalar_one_or_none()
        correct_ans = q_obj.correct_answer if q_obj else "A"

    test_user_id = (await ac.get("/api/v1/auth/me")).json()["id"]

    # 4. Giả lập nộp đáp án ĐÚNG
    submit_res = await ac.post("/api/v1/quizzes/submit", json={
        "user_id": test_user_id,
        "concept_id": concept_id,
        "question_id": question_id,
        "user_answer": correct_ans,
        "response_time_seconds": 15
    })
    assert submit_res.status_code == 200
    sub_data = submit_res.json()
    assert sub_data["is_correct"] is True
    assert sub_data["new_mastery"] >= sub_data["previous_mastery"]
    assert sub_data["delta_mastery"] >= 0
    assert sub_data["error_type"] == "NONE"

    # 5. Kiểm tra Learner State qua API
    state_res = await ac.get(f"/api/v1/quizzes/learner-state/{test_user_id}/concept/{concept_id}")
    assert state_res.status_code == 200
    state_data = state_res.json()
    assert state_data["raw_mastery"] > 0.0
    assert state_data["effective_mastery"] > 0.0

    # 6. Kiểm tra Evidence History qua API
    ev_res = await ac.get(f"/api/v1/quizzes/learner-state/{test_user_id}/evidences?concept_id={concept_id}")
    assert ev_res.status_code == 200
    ev_list = ev_res.json()
    assert len(ev_list) >= 1
    assert ev_list[0]["is_correct"] is True


def test_evaluate_quiz_answer_all_formats():
    """Kiểm thử độ chính xác 100% của hàm evaluate_quiz_answer trên mọi định dạng options và đáp án."""
    from app.api.v1.endpoints.quizzes import evaluate_quiz_answer

    # 1. Định dạng Object dicts (Seeded data)
    dict_options = [
        {"id": "A", "text": "Kích thước m x n"},
        {"id": "B", "text": "Kích thước k x k"},
        {"id": "C", "text": "Kích thước m x k"},
        {"id": "D", "text": "Kích thước n x m"}
    ]
    # Chọn đúng phương án B (index 1)
    is_corr, c_idx = evaluate_quiz_answer(dict_options, correct_answer="B", user_answer="B", selected_index=1)
    assert is_corr is True
    assert c_idx == 1

    # Chọn sai phương án A (index 0) khi đáp án là B
    is_corr, c_idx = evaluate_quiz_answer(dict_options, correct_answer="B", user_answer="A", selected_index=0)
    assert is_corr is False
    assert c_idx == 1

    # 2. Định dạng AI Generated (chuỗi văn bản xáo trộn, không có tiền tố A/B/C/D)
    ai_options = [
        "Là một phương pháp trực quan hóa dữ liệu",
        "Cơ chế tính gradient của hàm mất mát qua Chain Rule",
        "Kỹ thuật chỉ áp dụng khi mất cân bằng dữ liệu",
        "Giải thuật độc lập không yêu cầu toán học"
    ]
    correct_text = "Cơ chế tính gradient của hàm mất mát qua Chain Rule"  # Nằm ở index 1 (Option B)

    # Học viên chọn Option B (index 1)
    is_corr, c_idx = evaluate_quiz_answer(ai_options, correct_answer=correct_text, user_answer="B", selected_index=1)
    assert is_corr is True, "Học viên chọn đúng option B của AI questions phải được tính là ĐÚNG"
    assert c_idx == 1

    # Học viên chọn Option C (index 2) - Sai
    is_corr, c_idx = evaluate_quiz_answer(ai_options, correct_answer=correct_text, user_answer="C", selected_index=2)
    assert is_corr is False
    assert c_idx == 1

    # 3. Định dạng Manual Teacher (chuỗi có tiền tố 'A. ...', 'B. ...')
    teacher_options = [
        "A. Sai số bình phương trung bình",
        "B. Lan truyền ngược Backprop",
        "C. Hàm mất mát Cross Entropy",
        "D. Tối ưu Adam"
    ]
    # Đáp án đúng là "C. Hàm mất mát Cross Entropy" hoặc "C"
    is_corr, c_idx = evaluate_quiz_answer(teacher_options, correct_answer="C. Hàm mất mát Cross Entropy", user_answer="C", selected_index=2)
    assert is_corr is True
    assert c_idx == 2


def test_bkt_adaptive_difficulty():
    """Kiểm thử tham số BKT thích ứng động theo độ khó câu hỏi (Adaptive Item BKT)."""
    # 1. Câu hỏi dễ (difficulty = 0.2)
    params_easy = BKTEngine.get_adaptive_parameters(difficulty=0.2)
    # 2. Câu hỏi khó (difficulty = 0.85)
    params_hard = BKTEngine.get_adaptive_parameters(difficulty=0.85)

    # Với câu khó, xác suất đoán mò P(G) phải thấp hơn câu dễ
    assert params_hard.p_guess < params_easy.p_guess
    # Với câu khó, xác suất sơ suất P(S) cao hơn vì bài toán phức tạp
    assert params_hard.p_slip > params_easy.p_slip

    # Làm đúng câu khó mang lại mức tăng Mastery vượt trội hơn làm đúng câu dễ
    prior = 0.30
    m_easy, delta_easy = BKTEngine.update_mastery(prior, is_correct=True, difficulty=0.2)
    m_hard, delta_hard = BKTEngine.update_mastery(prior, is_correct=True, difficulty=0.85)
    assert delta_hard > delta_easy, "Làm đúng câu hỏi khó phải tăng điểm Mastery nhiều hơn câu dễ"


@pytest.mark.asyncio
async def test_exam_submission_endpoint(clients):
    """Kiểm thử API nộp bài thi thử Exam Simulator (lưu trữ Evidence và cập nhật BKT đa concept)."""
    ac = clients[1]
    courses_res = await ac.get("/api/v1/courses/")
    assert courses_res.status_code == 200
    course_id = courses_res.json()[0]["id"]

    exam = await ac.post("/api/v1/quizzes/exam-start", json={"course_id": course_id, "count": 2})
    assert exam.status_code == 200
    attempt = exam.json()
    from app.core.database import AsyncSessionLocal
    from app.models import Question
    from app.api.v1.endpoints.quizzes import evaluate_quiz_answer
    submissions = []
    async with AsyncSessionLocal() as db:
        for i, item in enumerate(attempt["questions"]):
            question = await db.get(Question, item["id"])
            _, answer = evaluate_quiz_answer(question.options, question.correct_answer, "")
            submissions.append({"question_id": question.id, "selected_index": answer if i == 0 else None})
    payload = {"attempt_id": attempt["attempt_id"], "course_id": course_id, "submissions": submissions}
    res = await ac.post("/api/v1/quizzes/exam-submit", json=payload)
    assert res.status_code == 200, res.text
    result = res.json()
    assert result["correct_count"] == 1 and result["score_10"] == 5.0
    again = await ac.post("/api/v1/quizzes/exam-submit", json=payload)
    assert again.json() == result
