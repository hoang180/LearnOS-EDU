import pytest
from app.core.database import AsyncSessionLocal
from app.models import Course, Concept, User
from sqlalchemy import select
from app.engines.quiz_generator_engine import QuizGeneratorEngine


@pytest.mark.asyncio
async def test_admin_change_password_flow(clients):
    client = clients[0]
    # 1. Đổi mật khẩu admin
    change_resp = await client.post("/api/v1/auth/change-password", json={
        "email": "admin@learnos.edu.vn",
        "old_password": "admin123456",
        "new_password": "adminNewPassword99"
    })
    assert change_resp.status_code == 200
    assert "Đổi mật khẩu thành công" in change_resp.json()["message"]

    # 2. Đăng nhập bằng mật khẩu cũ phải thất bại
    fail_login = await client.post("/api/v1/auth/login", json={
        "email": "admin@learnos.edu.vn",
        "password": "admin123456"
    })
    assert fail_login.status_code == 401

    # 3. Đăng nhập bằng mật khẩu mới phải thành công
    success_login = await client.post("/api/v1/auth/login", json={
        "email": "admin@learnos.edu.vn",
        "password": "adminNewPassword99"
    })
    assert success_login.status_code == 200
    assert success_login.json()["user"]["role"] == "admin"

    client.headers["Authorization"] = "Bearer " + success_login.json()["access_token"]
    # 4. Trả lại mật khẩu ban đầu
    revert_resp = await client.post("/api/v1/auth/change-password", json={
        "email": "admin@learnos.edu.vn",
        "old_password": "adminNewPassword99",
        "new_password": "admin123456"
    })
    assert revert_resp.status_code == 200


@pytest.mark.asyncio
async def test_admin_student_management_and_dossier(clients):
    import uuid
    rand_id = uuid.uuid4().hex[:6]
    test_email = f"quynh_{rand_id}@learnos.edu.vn"

    client = clients[0]
    # 1. Tạo học viên mới
    create_resp = await client.post("/api/v1/admin/students", json={
        "email": test_email,
        "password": "password123",
        "full_name": "Phạm Như Quỳnh"
    })
    assert create_resp.status_code == 201
    student_data = create_resp.json()
    student_id = student_data["id"]
    assert student_data["full_name"] == "Phạm Như Quỳnh"

    # 2. Lấy danh sách học viên
    list_resp = await client.get("/api/v1/admin/students")
    assert list_resp.status_code == 200
    students = list_resp.json()
    assert any(s["email"] == test_email for s in students)

    # 3. Xem chi tiết hồ sơ (Dossier)
    detail_resp = await client.get(f"/api/v1/admin/students/{student_id}/detail")
    assert detail_resp.status_code == 200
    dossier = detail_resp.json()
    assert dossier["student"]["id"] == student_id
    assert "learner_states" in dossier
    assert "recent_evidences" in dossier

    # 4. Xóa học viên
    del_resp = await client.delete(f"/api/v1/admin/students/{student_id}")
    assert del_resp.status_code == 200
    assert del_resp.json()["deleted_id"] == student_id


@pytest.mark.asyncio
async def test_document_listing_and_deletion(clients):
    client = clients[0]
    # Lấy khóa học đầu tiên
    courses_resp = await client.get("/api/v1/courses/")
    assert courses_resp.status_code == 200
    course_id = courses_resp.json()[0]["id"]

    # Nếu chưa có tài liệu, tạo 1 tài liệu test
    from app.models.document import Document
    from app.core.database import AsyncSessionLocal
    async with AsyncSessionLocal() as session:
        test_doc = Document(
            id="test-doc-fixture-1",
            course_id=course_id,
            filename="giao_trinh_co_ban.pdf",
            file_path="./uploads/test_fixture.pdf",
            extracted_text="Tài liệu mẫu phục vụ kiểm thử tính năng bóc tách đồ thị tri thức.",
            status="completed"
        )
        session.add(test_doc)
        await session.commit()

    # Lấy danh sách tài liệu
    docs_resp = await client.get(f"/api/v1/courses/{course_id}/documents")
    assert docs_resp.status_code == 200
    docs = docs_resp.json()
    assert len(docs) >= 1
    assert any(d["id"] == "test-doc-fixture-1" for d in docs)

    # Xóa tài liệu test
    del_resp = await client.delete(f"/api/v1/courses/{course_id}/documents/test-doc-fixture-1")
    assert del_resp.status_code == 200


@pytest.mark.asyncio
async def test_ai_quiz_generator_and_management(clients):
    # 1. Kiểm tra engine trực tiếp
    questions = await QuizGeneratorEngine.generate_questions(
        concept_name="Hồi quy Logistic",
        concept_description="Mô hình phân loại nhị phân sử dụng hàm sigmoid.",
        course_title="Machine Learning",
        count=3
    )
    assert len(questions) >= 2
    for q in questions:
        assert len(q["options"]) == 4
        assert q["correct_answer"] in q["options"]
        assert "explanation" in q
        assert 0.0 <= q["difficulty"] <= 1.0

    # 2. Kiểm tra API tích hợp sinh câu hỏi cho concept
    client = clients[0]
    courses_resp = await client.get("/api/v1/courses/")
    course_id = courses_resp.json()[0]["id"]

    graph_resp = await client.get(f"/api/v1/courses/{course_id}/graph")
    nodes = graph_resp.json()["nodes"]
    if nodes:
        concept_id = nodes[0]["id"]
    else:
        # Tạo concept fixture nếu database trống
        from app.models.concept import Concept
        from app.core.database import AsyncSessionLocal
        concept_id = "test-concept-logistic"
        async with AsyncSessionLocal() as session:
            c = Concept(
                id=concept_id,
                course_id=course_id,
                name="Hồi quy Logistic",
                slug="hoi-quy-logistic",
                description="Mô hình phân loại nhị phân sử dụng hàm sigmoid."
            )
            session.add(c)
            await session.commit()

    gen_resp = await client.post(f"/api/v1/courses/{course_id}/concepts/{concept_id}/generate-questions?count=2")
    assert gen_resp.status_code == 200
    gen_data = gen_resp.json()
    assert gen_data["generated_count"] >= 1
    created_q_id = gen_data["questions"][0]["id"]

    # Giảng viên quản lý câu hỏi
    manage_resp = await client.get(f"/api/v1/courses/{course_id}/concepts/{concept_id}/questions-manage")
    assert manage_resp.status_code == 200
    all_q = manage_resp.json()
    assert any(q["id"] == created_q_id for q in all_q)

    # Xóa câu hỏi
    del_q_resp = await client.delete(f"/api/v1/courses/{course_id}/questions/{created_q_id}")
    assert del_q_resp.status_code == 200
