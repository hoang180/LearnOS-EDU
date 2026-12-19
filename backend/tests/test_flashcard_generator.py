import pytest
from app.engines.flashcard_generator_engine import FlashcardGeneratorEngine


@pytest.mark.asyncio
async def test_flashcard_generator_engine_heuristic():
    """Kiểm thử bộ sinh Flashcards đa tầng sư phạm (Định nghĩa, Trực giác, Bẫy sai, Công thức)."""
    cards = await FlashcardGeneratorEngine.generate_flashcards(
        concept_name="Thuật toán KMeans Clustering",
        concept_description="Thuật toán phân cụm không giám sát dựa trên khoảng cách Euclidean tới centroid.",
        course_title="Khai phá Dữ liệu",
        count=4
    )

    assert len(cards) >= 3
    valid_categories = {"DEFINITION", "FORMULA", "INTUITION", "PITFALL", "APPLICATION"}
    categories = [c["category"] for c in cards]
    assert all(cat in valid_categories for cat in categories)
    assert len(set(categories)) >= 3  # Đảm bảo phân tầng đa dạng các khía cạnh sư phạm

    for c in cards:
        assert c["front_title"]
        assert c["back_definition"]
        assert c["analogy"]
        assert c["pitfall"]
        assert 1 <= c["importance"] <= 5


@pytest.mark.asyncio
async def test_english_pdf_heuristic_flashcards_stay_clean_vietnamese():
    """Bộ sinh dự phòng trên giáo trình tiếng Anh không được dán đoạn tiếng Anh thô lên mặt thẻ tiếng Việt."""
    from types import SimpleNamespace
    from app.services.tutor_sources import find_concept_passages

    docs = [
        SimpleNamespace(
            id="doc-dsa",
            filename="Cấu trúc dữ liệu.pdf",
            status="completed",
            extracted_text=(
                "--- Trang 16 ---\n"
                "§1.1 Introduction over 8.5 billion web pages on the Internet. Phone emergency services (9-1-1).\n"
                "--- Trang 39 ---\n"
                "List of Data Structures §1.7\n1. Introduction\n2. Array-based lists\n3. Linked lists\n5. Hash tables\n"
                "--- Trang 86 ---\n"
                "§3.3 Linked Lists consist of nodes connected by next pointers supporting fast insertion."
            ),
        )
    ]
    passages = find_concept_passages(
        "Danh sách liên kết (Linked List)",
        "Cấu trúc dữ liệu tuyến tính nối các nút bằng con trỏ.",
        docs,
        limit=3,
    )
    assert passages[0].page == 86

    cards = await FlashcardGeneratorEngine.generate_flashcards(
        concept_name="Danh sách liên kết (Linked List)",
        concept_description="Cấu trúc dữ liệu tuyến tính nối các nút bằng con trỏ.",
        course_title="Cấu trúc dữ liệu và Giải thuật",
        count=4,
        passages=passages,
    )
    assert len(cards) == 4
    for card in cards:
        assert " & " not in card["front_title"]
        assert "8.5 billion web pages" not in card["back_definition"]
        assert "Phone emergency services" not in card["back_definition"]
        assert "Nội dung mở rộng tại" not in card["analogy"]
        assert "Trích trực tiếp giáo trình" not in card["analogy"]
        assert card["source_page"] != 39
    assert cards[0]["source_page"] == 86


@pytest.mark.asyncio
async def test_flashcards_db_persistence_pdf_grounding_and_srs(clients):
    """Kiểm thử sinh thẻ bám sát trang PDF cụ thể (không cắt [:2500]), lưu DB và ôn tập SRS SM-2."""
    from app.core.database import AsyncSessionLocal
    from app.models import Document

    admin, student = clients
    course = (await student.get("/api/v1/courses/")).json()[0]
    concepts = (await student.get(f"/api/v1/courses/{course['id']}/graph")).json()["nodes"]
    assert concepts
    target_concept = concepts[0]

    # Tạo tài liệu có phần đầu dài > 3500 ký tự không liên quan, còn trang 12 chứa đúng nội dung concept
    filler = ("Nội dung giới thiệu tổng quát về lịch sử môn học và quy định thi. " * 90)
    doc_text = (
        f"--- Trang 1 ---\n{filler}\n"
        f"--- Trang 12 ---\n{target_concept['name']} có tính chất cốt lõi là chuẩn hóa kích thước và kiểm soát bước nhảy trong xử lý dữ liệu."
    )
    async with AsyncSessionLocal() as session:
        doc = Document(
            course_id=course["id"],
            filename="giao_trinh_chuyen_sau.pdf",
            file_path="giao_trinh_chuyen_sau.pdf",
            extracted_text=doc_text,
            status="completed",
        )
        session.add(doc)
        await session.commit()
        doc_id = doc.id

    # 1. AI sinh thẻ cho riêng target_concept -> phải tìm đúng Trang 12 và lưu DB
    gen_res = await student.post(f"/api/v1/courses/{course['id']}/flashcards/generate-ai", json={
        "concept_id": target_concept["id"],
        "count_per_concept": 2
    })
    assert gen_res.status_code == 200
    generated = gen_res.json()["flashcards"]
    assert len(generated) == 2
    assert any(c["source_document_id"] == doc_id and c["source_page"] == 12 for c in generated)
    assert any(c.get("source_excerpt") and target_concept["name"] in c["source_excerpt"] for c in generated)

    # 2. Tải danh sách thẻ từ DB (GET /flashcards)
    list_res = await student.get(f"/api/v1/courses/{course['id']}/flashcards")
    assert list_res.status_code == 200
    all_cards = list_res.json()
    card_id = generated[0]["id"]
    assert any(c["id"] == card_id for c in all_cards)

    # 3. Đánh giá thẻ (SM-2 Review) -> cập nhật interval_days & mastery
    rev_res = await student.post(f"/api/v1/courses/{course['id']}/flashcards/{card_id}/review", json={"rating": "easy"})
    assert rev_res.status_code == 200
    rev_data = rev_res.json()
    assert rev_data["interval_days"] == 7
    assert rev_data["new_mastery"] > 0

    after_list = (await student.get(f"/api/v1/courses/{course['id']}/flashcards")).json()
    reviewed_card = next(c for c in after_list if c["id"] == card_id)
    assert reviewed_card["interval_days"] == 7
    assert reviewed_card["due_now"] is False

    # 4. Tạo thẻ thủ công & xóa thẻ
    manual_res = await student.post(f"/api/v1/courses/{course['id']}/flashcards", json={
        "concept_id": target_concept["id"],
        "category": "DEFINITION",
        "front_title": "Thẻ tự tạo kiểm thử?",
        "back_definition": "Đáp án lưu trong SQLite.",
    })
    assert manual_res.status_code == 201
    manual_id = manual_res.json()["id"]

    del_res = await student.delete(f"/api/v1/courses/{course['id']}/flashcards/{manual_id}")
    assert del_res.status_code == 200
    after_del = (await student.get(f"/api/v1/courses/{course['id']}/flashcards")).json()
    assert not any(c["id"] == manual_id for c in after_del)


