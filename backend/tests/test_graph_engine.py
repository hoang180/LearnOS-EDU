import io
import pytest
from pypdf import PdfWriter

from app.services.pdf_parser import PDFParserService
from app.schemas.graph import (
    ConceptExtractionItem,
    PrerequisiteExtractionItem,
    KnowledgeGraphExtractionResult
)
from app.engines.graph_validator import GraphValidatorEngine
from app.engines.graph_engine import KnowledgeGraphEngine


def create_dummy_pdf_bytes() -> bytes:
    """Tạo một file PDF 2 trang giả lập trong RAM để test parser."""
    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    writer.add_blank_page(width=200, height=200)
    buf = io.BytesIO()
    writer.write(buf)
    return buf.getvalue()


def test_pdf_parser_service():
    """Kiểm thử PDFParserService đọc đúng số trang."""
    pdf_bytes = create_dummy_pdf_bytes()
    res = PDFParserService.extract_text_from_bytes(pdf_bytes)
    assert res["total_pages"] == 2
    assert len(res["pages"]) == 2


def test_graph_validator_cycle_breaking():
    """
    Kiểm thử thuật toán bẻ chu trình (Cycle Breaking):
    Tạo chu trình A -> B -> C -> A.
    Edge C -> A có confidence thấp nhất (0.4).
    Thuật toán phải phát hiện chu trình, bẻ gãy cạnh C -> A, và trả về DAG hợp lệ.
    """
    c_a = ConceptExtractionItem(name="Concept A", slug="a", description="Desc A")
    c_b = ConceptExtractionItem(name="Concept B", slug="b", description="Desc B")
    c_c = ConceptExtractionItem(name="Concept C", slug="c", description="Desc C")

    edges = [
        PrerequisiteExtractionItem(source_slug="a", target_slug="b", confidence_score=0.9),
        PrerequisiteExtractionItem(source_slug="b", target_slug="c", confidence_score=0.8),
        PrerequisiteExtractionItem(source_slug="c", target_slug="a", confidence_score=0.4), # Cạnh yếu nhất tạo chu trình
        PrerequisiteExtractionItem(source_slug="a", target_slug="a", confidence_score=1.0), # Self-loop
    ]

    raw_result = KnowledgeGraphExtractionResult(
        concepts=[c_a, c_b, c_c],
        prerequisites=edges
    )

    valid_c, valid_e, topo = GraphValidatorEngine.validate_and_sanitize_graph(raw_result)

    # 1. Self-loop phải bị loại
    assert not any(e.source_slug == e.target_slug for e in valid_e)

    # 2. Cạnh C -> A phải bị loại bỏ để triệt tiêu chu trình
    assert not any(e.source_slug == "c" and e.target_slug == "a" for e in valid_e)

    # 3. Còn lại đúng 2 cạnh A -> B và B -> C
    assert len(valid_e) == 2

    # 4. Thứ tự học phải đúng thứ tự DAG: ['a', 'b', 'c']
    assert topo == ["a", "b", "c"]


@pytest.mark.asyncio
async def test_knowledge_graph_engine_extraction():
    """Kiểm thử trích xuất kiến thức qua KnowledgeGraphEngine."""
    sample_text = "Học máy cơ bản gồm Gradient Descent, Hồi quy và Lan truyền ngược."
    concepts, prereqs, topo = await KnowledgeGraphEngine.extract_from_text(sample_text, "Machine Learning")
    
    assert len(concepts) >= 3
    assert len(prereqs) >= 1
    assert "gradient-descent" in [c.slug for c in concepts]
    assert len(topo) == len(concepts)


@pytest.mark.asyncio
async def test_course_and_graph_api(clients):
    """Kiểm thử API Endpoint tạo khóa học và lấy Graph."""
    import uuid
    random_code = f"DL-{uuid.uuid4().hex[:6].upper()}"
    ac = clients[0]
    # 1. Tạo course mới
    res = await ac.post("/api/v1/courses/", data={
        "title": "Deep Learning Chuyên Sâu",
        "code": random_code,
        "description": "Khoa hoc chuyen sau ve Deep Learning"
    })
    assert res.status_code == 201
    course_data = res.json()
    course_id = course_data["id"]

    # 2. Upload dummy PDF
    pdf_bytes = create_dummy_pdf_bytes()
    files = {"file": ("lecture1.pdf", pdf_bytes, "application/pdf")}
    upload_res = await ac.post(f"/api/v1/courses/{course_id}/upload-document", files=files)
    assert upload_res.status_code == 200

    # 3. Kích hoạt trích xuất Graph
    extract_res = await ac.post(f"/api/v1/courses/{course_id}/extract-graph")
    assert extract_res.status_code == 200
    data = extract_res.json()
    assert data["total_concepts"] > 0

    # 4. Lấy Graph phục vụ Frontend
    graph_res = await ac.get(f"/api/v1/courses/{course_id}/graph")
    assert graph_res.status_code == 200
    graph_data = graph_res.json()
    assert len(graph_data["nodes"]) > 0
    assert len(graph_data["edges"]) > 0
    assert len(graph_data["topological_order"]) > 0

    # 5. Dọn dẹp khóa học sau khi test xong (tránh sinh rác CSDL)
    del_res = await ac.delete(f"/api/v1/courses/{course_id}")
    assert del_res.status_code == 200


@pytest.mark.asyncio
async def test_heuristic_extracts_english_chapter_headings(monkeypatch):
    """Kiểm thử chế độ heuristic vẫn tách được tiêu đề Chapter/Section từ PDF tiếng Anh."""
    from app.core.config import settings

    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)
    english_text = (
        "--- Trang 1 ---\n"
        "Chapter 1: Linear Regression Fundamentals\n"
        "Linear models predict continuous outputs from weighted input features.\n"
        "Chapter 2: Gradient Descent Optimization\n"
        "Iterative updates move parameters along the negative gradient direction.\n"
        "Chapter 3: Regularization and Bias Variance\n"
        "Penalties prevent overfitting when model capacity exceeds sample size.\n"
    )
    concepts, prereqs, topo = await KnowledgeGraphEngine.extract_from_text(english_text, "Machine Learning")
    slugs = [c.slug for c in concepts]
    assert len(concepts) >= 3
    assert "linear-regression-fundamentals" in slugs
    assert "gradient-descent-optimization" in slugs
    assert len(prereqs) >= 2
    assert len(topo) == len(concepts)
