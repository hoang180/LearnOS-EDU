import pytest
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.core.database import AsyncSessionLocal
from app.models import Concept, ConceptPrerequisite, Document, Evidence


async def _ensure_grounded_course_graph(course_id: str) -> tuple[str, str]:
    """Đảm bảo khóa học có tài liệu PDF trích xuất theo trang và cặp khái niệm Tiên quyết -> Đích."""
    async with AsyncSessionLocal() as session:
        prereq = Concept(
            id="ped-prereq-gradient",
            course_id=course_id,
            name="Đạo hàm và Vector Gradient",
            slug="dao-ham-va-vector-gradient",
            description="Đạo hàm riêng và vector chỉ hướng tăng nhanh nhất của hàm đa biến.",
        )
        target = Concept(
            id="ped-target-gd",
            course_id=course_id,
            name="Giải thuật Gradient Descent",
            slug="giai-thuat-gradient-descent",
            description="Thuật toán tối ưu lặp cập nhật tham số ngược hướng gradient theo hệ số học learning rate.",
        )
        edge = ConceptPrerequisite(
            prerequisite_id=prereq.id,
            target_id=target.id,
            relationship_type="DIRECT_PREREQUISITE",
            confidence_score=1.0,
        )
        doc = Document(
            course_id=course_id,
            filename="giao_trinh_toi_uu.pdf",
            file_path="giao_trinh_toi_uu.pdf",
            status="completed",
            extracted_text=(
                "--- Trang 12 ---\n"
                "Giải thuật Gradient Descent cập nhật tham số ngược hướng đạo hàm riêng của hàm mất mát. "
                "Nếu hệ số học learning rate quá lớn thì quỹ đạo cập nhật phân kỳ qua cực tiểu; nếu hàm không lồi "
                "thì thuật toán có thể hội tụ về cực tiểu cục bộ hoặc điểm yên ngựa."
            ),
        )
        session.add_all([prereq, target, edge, doc])
        await session.commit()
        return prereq.id, target.id


@pytest.mark.asyncio
async def test_classroom_simulation_responds_to_lesson_refinements_and_enforces_roles(clients):
    """
    arXiv:2503.11733 § 3.1.1 — Classroom Simulation:
    - Sinh viên không được gọi endpoint giảng viên (403).
    - Giảng viên mô phỏng 3 nhóm nhận thức + Supervisor Reflection.
    - Khi giáo án bổ sung cầu nối tiên quyết, ví dụ thực tế và điều kiện biên, điểm sẵn sàng sư phạm tăng rõ rệt.
    """
    admin, student = clients
    course_id = (await admin.get("/api/v1/courses/")).json()[0]["id"]
    _, target_id = await _ensure_grounded_course_graph(course_id)

    # Kiểm tra phân quyền: Học viên bị từ chối 403
    forbidden = await student.post(
        f"/api/v1/courses/{course_id}/classroom-simulation",
        json={"concept_id": target_id, "lesson_draft": "Bản nháp ngắn."},
    )
    assert forbidden.status_code == 403

    # Bản nháp sơ sài (chưa nhắc tiên quyết, chưa có ví dụ, chưa có ca biên)
    bare_res = await admin.post(
        f"/api/v1/courses/{course_id}/classroom-simulation",
        json={
            "concept_id": target_id,
            "lesson_draft": "Giải thuật Gradient Descent là công thức lặp cập nhật trọng số để tối ưu hàm mục tiêu.",
            "teaching_goal": "Hiểu công thức cập nhật tham số.",
        },
    )
    assert bare_res.status_code == 200, bare_res.text
    bare_data = bare_res.json()
    assert len(bare_data["personas"]) == 3
    assert any(c["filename"] == "giao_trinh_toi_uu.pdf" and c["page"] == 12 for c in bare_data["citations"])

    # Bản nháp đã hoàn thiện theo khuyến nghị của Supervisor Agent
    enriched_res = await admin.post(
        f"/api/v1/courses/{course_id}/classroom-simulation",
        json={
            "concept_id": target_id,
            "lesson_draft": (
                "Trước tiên ta ôn lại tiên quyết Đạo hàm và Vector Gradient để hiểu vì sao gradient chỉ hướng dốc lên. "
                "Ví dụ thực tế như người đi xuống thung lũng trong sương mù với từng bước chân tỉ lệ với learning rate. "
                "Tuy nhiên trong trường hợp giới hạn khi learning rate quá lớn hoặc hàm không lồi, thuật toán sẽ dao động "
                "phân kỳ hoặc mắc kẹt tại điểm yên ngựa."
            ),
            "teaching_goal": "Hiểu bản chất nhân quả và điều kiện hội tụ của Gradient Descent.",
        },
    )
    assert enriched_res.status_code == 200, enriched_res.text
    enriched_data = enriched_res.json()

    assert enriched_data["supervisor_reflection"]["readiness_score"] > bare_data["supervisor_reflection"]["readiness_score"]
    bare_prereq_comp = next(p for p in bare_data["personas"] if p["persona_id"] == "prereq_gap")["comprehension_percent"]
    rich_prereq_comp = next(p for p in enriched_data["personas"] if p["persona_id"] == "prereq_gap")["comprehension_percent"]
    assert rich_prereq_comp > bare_prereq_comp


@pytest.mark.asyncio
async def test_two_agent_feedback_catches_shallow_overpraise_and_grounds_citations(clients):
    """
    arXiv:2503.11733 § 3.1.2 — 2-Agent Feedback Comment Generation (Generator + Critic):
    - Bài nộp sơ sài nhồi từ khóa bị Critic phát hiện over-praise và hiệu chỉnh điểm thấp hơn bài giải thích sâu.
    - Trả về trích dẫn trang PDF gốc và câu hỏi gợi mở Socratic.
    """
    admin, _ = clients
    course_id = (await admin.get("/api/v1/courses/")).json()[0]["id"]
    _, target_id = await _ensure_grounded_course_graph(course_id)

    prompt = "Phân tích cơ chế cập nhật tham số của Gradient Descent và rủi ro khi chọn learning rate sai."

    shallow_res = await admin.post(
        f"/api/v1/courses/{course_id}/agent-feedback",
        json={
            "concept_id": target_id,
            "assignment_prompt": prompt,
            "student_submission": "Gradient Descent dùng đạo hàm và learning rate để tối ưu hàm mất mát nhanh.",
        },
    )
    assert shallow_res.status_code == 200, shallow_res.text
    shallow = shallow_res.json()
    assert shallow["overpraise_corrected"] is True
    assert shallow["grounding_verified"] is True
    assert any(c["filename"] == "giao_trinh_toi_uu.pdf" and c["page"] == 12 for c in shallow["citations"])
    assert len(shallow["socratic_revision_question"]) > 15

    deep_res = await admin.post(
        f"/api/v1/courses/{course_id}/agent-feedback",
        json={
            "concept_id": target_id,
            "assignment_prompt": prompt,
            "student_submission": (
                "Giải thuật Gradient Descent tính đạo hàm riêng của hàm mất mát vì vector gradient chỉ chiều tăng mạnh nhất, "
                "do đó cập nhật ngược hướng gradient giúp giảm giá trị mất mát sau mỗi vòng lặp. Ví dụ trong thực tế huấn luyện "
                "mô hình hồi quy trên dữ liệu giá nhà, bước nhảy phụ thuộc trực tiếp vào hệ số học learning rate. "
                "Tuy nhiên điều kiện giới hạn rất quan trọng: nếu learning rate quá lớn thì bước cập nhật nhảy vọt qua đáy "
                "gây phân kỳ, còn trên bề mặt hàm không lồi thuật toán dễ dừng ở điểm yên ngựa hoặc cực tiểu cục bộ."
            ),
        },
    )
    assert deep_res.status_code == 200, deep_res.text
    deep = deep_res.json()
    assert deep["overall_score"] > shallow["overall_score"] + 15


@pytest.mark.asyncio
async def test_multi_agent_dialogue_kt_critic_calibration_and_bkt_evidence(clients):
    """
    arXiv:2503.11733 § 3.2.2 — Multi-Agent Conversational Knowledge Tracing (Admin - Judger - Critic):
    - GET /tutor/dialogue-probe/{concept_id} sinh câu hỏi theo tầng năng lực kèm tiên quyết.
    - Câu trả lời đoán từ khóa quá ngắn bị Critic hiệu chỉnh giảm (CALIBRATED_DOWN) chống đoán mò.
    - Câu trả lời giải thích đầy đủ nhân quả & điều kiện biên giúp tăng BKT Mastery và ghi Evidence 'Vấn đáp đa tác tử'.
    """
    _, student = clients
    course_id = (await student.get("/api/v1/courses/")).json()[0]["id"]
    _, target_id = await _ensure_grounded_course_graph(course_id)

    probe_res = await student.get(f"/api/v1/tutor/dialogue-probe/{target_id}")
    assert probe_res.status_code == 200, probe_res.text
    probe = probe_res.json()
    assert probe["concept_id"] == target_id
    assert "Đạo hàm và Vector Gradient" in probe["prerequisite_focus"]
    assert len(probe["probe_question"]) > 20

    # Lần 1: Học viên chỉ ném vài từ khóa ngắn (< 15 từ) -> Critic chặn đoán mò
    short_ans_res = await student.post(
        "/api/v1/tutor/dialogue-kt",
        json={
            "concept_id": target_id,
            "probe_question": probe["probe_question"],
            "student_answer": "Gradient Descent ngược hướng đạo hàm riêng learning rate cực tiểu hàm mất mát.",
        },
    )
    assert short_ans_res.status_code == 200, short_ans_res.text
    short_kt = short_ans_res.json()
    assert short_kt["agent_trace"]["critic_decision"] == "CALIBRATED_DOWN"
    assert short_kt["calibrated_is_correct"] is False

    # Lần 2: Học viên lập luận đầy đủ nhân quả và điều kiện biên -> Mastery tăng và lưu Evidence
    full_ans_res = await student.post(
        "/api/v1/tutor/dialogue-kt",
        json={
            "concept_id": target_id,
            "probe_question": probe["probe_question"],
            "student_answer": (
                "Vì vector đạo hàm riêng chỉ hướng hàm mất mát tăng nhanh nhất nên ta phải cập nhật tham số ngược hướng đó "
                "để giảm sai số qua từng bước lặp. Ví dụ khi huấn luyện mô hình dự báo, bước nhảy được kiểm soát bởi hệ số "
                "learning rate; tuy nhiên nếu hệ số learning rate quá lớn thì nghiệm sẽ dao động phân kỳ qua đáy cực tiểu, "
                "và khi hàm mục tiêu không lồi thì thuật toán có giới hạn là dễ kẹt ở cực tiểu cục bộ."
            ),
        },
    )
    assert full_ans_res.status_code == 200, full_ans_res.text
    full_kt = full_ans_res.json()
    assert full_kt["calibrated_is_correct"] is True
    assert full_kt["new_mastery"] > full_kt["previous_mastery"]
    assert any(c["filename"] == "giao_trinh_toi_uu.pdf" and c["page"] == 12 for c in full_kt["citations"])

    async with AsyncSessionLocal() as session:
        evidences = list(
            (
                await session.scalars(
                    select(Evidence)
                    .options(selectinload(Evidence.observation))
                    .where(Evidence.concept_id == target_id)
                )
            ).all()
        )
        assert len(evidences) >= 2
        assert any(
            ev.observation is not None and ev.observation.activity == "Vấn đáp đa tác tử"
            for ev in evidences
        )


@pytest.mark.asyncio
async def test_feynman_teach_back_returns_two_agent_audit_and_architecture_blueprint(clients):
    """
    Kiểm thử biên bản 2-Agent Critic trên Feynman Teach-Back và endpoint /agent-architecture đối chiếu arXiv:2503.11733.
    """
    _, student = clients
    course_id = (await student.get("/api/v1/courses/")).json()[0]["id"]
    _, target_id = await _ensure_grounded_course_graph(course_id)

    tb_res = await student.post(
        "/api/v1/tutor/teach-back",
        json={
            "concept_id": target_id,
            "explanation_text": (
                "Hãy tưởng tượng Giải thuật Gradient Descent giống như việc dò đường xuống chân núi trong màn sương dày. "
                "Vì không thấy đáy thung lũng, ta cảm nhận độ dốc dưới chân là đạo hàm riêng rồi bước ngược chiều dốc lên "
                "với độ dài bước chân là learning rate, ứng dụng trực tiếp để giảm hàm mất mát khi huấn luyện mô hình học máy."
            ),
        },
    )
    assert tb_res.status_code == 200, tb_res.text
    tb = tb_res.json()
    assert tb.get("agent_audit") is not None
    assert tb["agent_audit"]["overpraise_checked"] is True
    assert tb["agent_audit"]["grounding_verified"] is True
    assert any(c["filename"] == "giao_trinh_toi_uu.pdf" and c["page"] == 12 for c in tb["agent_audit"]["citations"])
    assert len(tb["agent_audit"]["next_revision_prompt"]) > 10

    arch_res = await student.get(f"/api/v1/courses/{course_id}/agent-architecture")
    assert arch_res.status_code == 200, arch_res.text
    arch = arch_res.json()
    assert arch["paper_reference"]["arxiv_id"] == "2503.11733"
    assert arch["live_telemetry"]["documents_count"] >= 1
    assert arch["live_telemetry"]["concepts_count"] >= 2
    assert arch["live_telemetry"]["prerequisite_edges_count"] >= 1
    assert len(arch["core_agent_modules"]) == 3
    assert len(arch["pedagogical_agents"]["teaching_assistance"]) == 3
    assert len(arch["pedagogical_agents"]["student_support"]) == 3


@pytest.mark.asyncio
async def test_exam_start_auto_top_up_and_document_delete_concepts(clients):
    """
    Kiểm thử 2 nâng cấp:
    1) POST /quizzes/exam-start khi yêu cầu 28 câu hỏi tự động bổ sung đủ 28 câu hợp lệ từ các khái niệm của môn.
    2) DELETE /courses/{id}/documents/{doc_id}?delete_concepts=true xóa cả tài liệu lẫn khái niệm cũ của môn.
    """
    admin, student = clients
    course_id = (await admin.get("/api/v1/courses/")).json()[0]["id"]

    # 1. Thi thử yêu cầu 28 câu -> Seed có 24 câu nên backend phải tự sinh bổ sung đủ 28 câu
    exam_res = await student.post("/api/v1/quizzes/exam-start", json={"course_id": course_id, "count": 28})
    assert exam_res.status_code == 200, exam_res.text
    exam = exam_res.json()
    assert len(exam["questions"]) == 28

    # 2. Xóa tài liệu với delete_concepts=true trên một khóa học test riêng
    created_c = await admin.post("/api/v1/courses/", data={"title": "Test Cascade", "code": "CASC-101"})
    assert created_c.status_code == 201
    cid = created_c.json()["id"]

    async with AsyncSessionLocal() as session:
        from app.models import Flashcard, Question
        d = Document(
            id="doc-cascade-1",
            course_id=cid,
            filename="cascade.pdf",
            file_path="./uploads/cascade.pdf",
            extracted_text="--- Trang 1 ---\nNội dung kiểm thử xóa tài liệu kèm khái niệm.",
            status="completed",
        )
        c1 = Concept(id="c-casc-1", course_id=cid, name="Khái niệm A", slug="khai-niem-a", description="Mô tả A")
        c2 = Concept(id="c-casc-2", course_id=cid, name="Khái niệm B", slug="khai-niem-b", description="Mô tả B")
        edge = ConceptPrerequisite(prerequisite_id=c1.id, target_id=c2.id)
        q = Question(
            concept_id=c1.id,
            question_text="Câu hỏi A?",
            options=["A", "B"],
            correct_answer="A",
            explanation="Giải thích",
            difficulty=0.5,
        )
        fc = Flashcard(
            course_id=cid,
            concept_id=c1.id,
            front_title="Mặt trước",
            back_definition="Mặt sau",
            source_document_id=d.id,
        )
        session.add_all([d, c1, c2, edge, q, fc])
        await session.commit()

    del_res = await admin.delete(f"/api/v1/courses/{cid}/documents/doc-cascade-1?delete_concepts=true")
    assert del_res.status_code == 200, del_res.text
    assert del_res.json()["deleted_concepts"] == 2

    graph_after = (await admin.get(f"/api/v1/courses/{cid}/graph")).json()
    assert graph_after["nodes"] == []
    assert graph_after["edges"] == []

    # 3. Kiểm thử DELETE /courses/{id}/curriculum khi đã xóa hết file PDF nhưng còn khái niệm
    async with AsyncSessionLocal() as session:
        session.add(Concept(id="c-casc-orphan", course_id=cid, name="Khái niệm mồ côi", slug="mo-coi", description="Mô tả"))
        await session.commit()

    clear_res = await admin.delete(f"/api/v1/courses/{cid}/curriculum")
    assert clear_res.status_code == 200, clear_res.text
    assert clear_res.json()["deleted_concepts"] == 1
    assert (await admin.get(f"/api/v1/courses/{cid}/graph")).json()["nodes"] == []

