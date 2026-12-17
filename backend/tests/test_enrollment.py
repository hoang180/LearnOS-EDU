import pytest
import uuid


@pytest.mark.asyncio
async def test_course_enrollment_flow(clients):
    """Kiểm thử toàn bộ luồng ghi danh học viên vào lớp học phần."""
    ac = clients[0]
    # 1. Tạo một khóa học thử nghiệm
    code = f"TEST-ENR-{uuid.uuid4().hex[:6].upper()}"
    c_res = await ac.post("/api/v1/courses/", data={
        "title": "Môn Học Thử Nghiệm Ghi Danh",
        "code": code,
        "description": "Khoa hoc kiem thu enrollment"
    })
    assert c_res.status_code == 201
    course_id = c_res.json()["id"]

    # 2. Tạo một sinh viên mới
    email = f"student_{uuid.uuid4().hex[:6]}@learnos.edu.vn"
    u_res = await ac.post("/api/v1/admin/students", json={
        "email": email,
        "password": "testpassword123",
        "full_name": "Sinh Viên Thử Nghiệm"
    })
    assert u_res.status_code == 201
    student_id = u_res.json()["id"]

    try:
        # 3. Kiểm tra danh sách available students (sinh viên này phải có trong danh sách)
        avail_res = await ac.get(f"/api/v1/courses/{course_id}/available-students")
        assert avail_res.status_code == 200
        avail_ids = [s["id"] for s in avail_res.json()]
        assert student_id in avail_ids

        # 4. Ghi danh sinh viên vào lớp
        enr_res = await ac.post(f"/api/v1/courses/{course_id}/enroll", json={
            "user_id": student_id
        })
        assert enr_res.status_code == 200
        assert enr_res.json()["success"] is True

        # 5. Kiểm tra danh sách sinh viên của lớp
        course_students_res = await ac.get(f"/api/v1/courses/{course_id}/students")
        assert course_students_res.status_code == 200
        course_students = course_students_res.json()
        assert any(s["id"] == student_id for s in course_students)

        # 6. Kiểm tra lại danh sách available students (sinh viên này không còn ở đây nữa)
        avail_res_after = await ac.get(f"/api/v1/courses/{course_id}/available-students")
        assert avail_res_after.status_code == 200
        assert student_id not in [s["id"] for s in avail_res_after.json()]

        # 7. Kiểm tra lọc khóa học theo sinh viên: GET /api/v1/courses/?user_id={student_id}
        enrolled_courses_res = await ac.get(f"/api/v1/courses/?user_id={student_id}")
        assert enrolled_courses_res.status_code == 200
        enrolled_c_ids = [c["id"] for c in enrolled_courses_res.json()]
        assert course_id in enrolled_c_ids

        # 8. Rút học viên khỏi lớp (Unenroll)
        unenroll_res = await ac.delete(f"/api/v1/courses/{course_id}/students/{student_id}")
        assert unenroll_res.status_code == 200
        assert unenroll_res.json()["success"] is True

        # 9. Kiểm tra lại danh sách sinh viên của lớp (sinh viên không còn trong lớp)
        after_unenroll_res = await ac.get(f"/api/v1/courses/{course_id}/students")
        assert after_unenroll_res.status_code == 200
        assert not any(s["id"] == student_id for s in after_unenroll_res.json())

    finally:
        # Dọn dẹp: Xóa sinh viên test và xóa khóa học test
        await ac.delete(f"/api/v1/admin/students/{student_id}")
        await ac.delete(f"/api/v1/courses/{course_id}")

