from io import BytesIO

import pytest
from pypdf import PdfWriter
from pypdf.generic import DecodedStreamObject, DictionaryObject, NameObject


def lesson_pdf():
    writer = PdfWriter()
    writer.add_blank_page(width=400, height=250)
    page = writer.add_blank_page(width=400, height=250)
    font = DictionaryObject({NameObject("/Type"): NameObject("/Font"), NameObject("/Subtype"): NameObject("/Type1"),
                             NameObject("/BaseFont"): NameObject("/Helvetica")})
    page[NameObject("/Resources")] = DictionaryObject({
        NameObject("/Font"): DictionaryObject({NameObject("/F1"): writer._add_object(font)})
    })
    stream = DecodedStreamObject()
    stream.set_data(b"BT /F1 12 Tf 20 150 Td (Chain Rule multiplies the local derivatives.) Tj ET")
    page[NameObject("/Contents")] = writer._add_object(stream)
    output = BytesIO()
    writer.write(output)
    return output.getvalue()


@pytest.mark.parametrize("diagnostic_correct", [False, True])
async def test_guided_review_from_teacher_material(clients, diagnostic_correct):
    admin, student = clients
    course = (await admin.post("/api/v1/courses/", data={"title": "Calculus", "code": "CALC"})).json()
    url = f"/api/v1/courses/{course['id']}"
    me = (await student.get("/api/v1/auth/me")).json()
    assert (await admin.post(f"{url}/enroll", json={"user_id": me["id"]})).is_success
    pages = lesson_pdf()
    upload = await admin.post(f"{url}/upload-document", files={"file": ("lesson.pdf", pages, "application/pdf")})
    assert upload.is_success
    ids = []
    for name in ("Chain Rule", "Backpropagation"):
        c = await admin.post(f"{url}/concepts", json={"name": name, "description": f"Definition of {name}"})
        ids.append(c.json()["id"])
    base, target = ids
    edge = await admin.post(f"{url}/prerequisites", json={"source_id": base, "target_id": target})
    assert edge.is_success
    cycle = await admin.post(f"{url}/prerequisites", json={"source_id": target, "target_id": base})
    assert cycle.status_code == 409 and "Chain Rule" in cycle.json()["detail"]

    question_ids = []
    for concept, text in [(target, "How is Chain Rule used here?"), (base, "How do local derivatives combine?"),
                          (target, "How does the gradient pass through a second layer?")]:
        q = await admin.post(f"{url}/concepts/{concept}/questions", json={
            "question_text": text, "options": ["Add", "Multiply"], "correct_answer": "Multiply",
            "explanation": "Multiply local derivatives."})
        question_ids.append(q.json()["id"])
    async def submit(concept, qid, index):
        response = await student.post("/api/v1/quizzes/submit", json={
            "concept_id": concept, "question_id": qid, "user_answer": ["Add", "Multiply"][index], "selected_index": index})
        assert response.is_success, response.text
        return response.json()

    wrong = await submit(target, question_ids[0], 0)
    assert wrong["error_type"] == "PREREQUISITE_GAP"
    next_url = "/api/v1/quizzes/adaptive-next"
    probe = (await student.post(next_url, json={"concept_id": target, "last_question_id": question_ids[0],
                 "was_correct": False, "error_type": wrong["error_type"], "suspected_prerequisite": wrong["suspected_prerequisite"]})).json()
    assert probe["is_prerequisite_remediation"] and probe["question"]["concept_id"] == base
    answer = await submit(base, probe["question"]["id"], int(diagnostic_correct))
    assert answer["is_correct"] == diagnostic_correct
    if not diagnostic_correct:
        lecture = (await student.get(f"/api/v1/tutor/lecture/{base}")).json()
        assert lecture["source"]["page"] == 2
        assert "local derivatives" in lecture["source"]["excerpt"]
        doc = lecture["source"]["document_id"]
        assert (await student.get(f"{url}/documents/{doc}/pdf")).content == pages
        cp = lecture["quick_checkpoint"]
        assert "correct_index" not in cp
        payload = {"attempt_id": cp["attempt_id"], "concept_id": base,
                   "selected_option_index": cp["options"].index("Definition of Chain Rule")}
        result = await student.post("/api/v1/tutor/checkpoint-submit", json=payload)
        assert result.json()["is_correct"]
        assert (await student.post("/api/v1/tutor/checkpoint-submit", json=payload)).json() == result.json()
    retry = (await student.post(next_url, json={"concept_id": target, "last_question_id": question_ids[1],
                     "answered_question_ids": question_ids[:2], "was_correct": diagnostic_correct})).json()
    assert retry["question"]["id"] == question_ids[2]
    await submit(target, question_ids[2], 1)
    logs = (await student.get(f"/api/v1/quizzes/learner-state/{me['id']}/evidences?course_id={course['id']}")).json()
    assert len(logs) == (3 if diagnostic_correct else 4)
    assert logs[0]["mastery_after"] > logs[0]["mastery_before"]
    assert logs[0]["question_text"] == retry["question"]["question_text"]


async def test_session_roles_and_enrollment(clients):
    admin, student = clients
    assert (await student.get("/api/v1/admin/students")).status_code == 403
    weak = await student.post("/api/v1/auth/register", json={
        "email": "weak@example.org", "password": "example-pass", "full_name": "Weak pass", "role": "student"})
    assert weak.status_code == 400
    session = await student.post("/api/v1/auth/register", json={
        "email": "new@example.org", "password": "ExamplePass1", "full_name": "New learner", "role": "admin"})
    assert session.status_code == 201
    assert session.json()["user"]["role"] == "student"
    student.headers["Authorization"] = "Bearer " + session.json()["access_token"]
    assert (await student.get("/api/v1/courses/")).json() == []
    course = (await admin.get("/api/v1/courses/")).json()[0]
    assert (await student.get(f"/api/v1/courses/{course['id']}/graph")).status_code == 403
    assert (await student.post("/api/v1/auth/logout")).is_success
    assert (await student.get("/api/v1/auth/me")).status_code == 401


async def test_teacher_only_manages_assigned_courses(clients):
    admin, teacher = clients
    auth = await teacher.post("/api/v1/auth/login", json={"email": "teacher@learnos.edu.vn", "password": "teacher123"})
    teacher.headers["Authorization"] = "Bearer " + auth.json()["access_token"]
    assert auth.json()["user"]["role"] == "teacher"
    courses = (await teacher.get("/api/v1/courses/")).json()
    assert len(courses) == 1
    other = (await admin.post("/api/v1/courses/", data={"title": "Other class", "code": "OTHER"})).json()
    assert (await teacher.get(f"/api/v1/courses/{other['id']}/students")).status_code == 403
    created = await teacher.post("/api/v1/courses/", data={"title": "New class", "code": "MATH"})
    assert created.is_success
    assert (await teacher.get(f"/api/v1/courses/{created.json()['id']}/students")).is_success


async def test_initialization_preserves_existing_data(clients):
    from seed_data import init_db, seed_data
    admin, _ = clients
    before = (await admin.get("/api/v1/courses/")).json()
    await init_db()
    await seed_data()
    assert (await admin.get("/api/v1/courses/")).json() == before


def test_old_document_paths_resolve_on_current_platform():
    from app.services.document_storage import pdf_path
    assert pdf_path(r".\uploads\old.pdf") == pdf_path("./uploads/old.pdf") == pdf_path("old.pdf")
