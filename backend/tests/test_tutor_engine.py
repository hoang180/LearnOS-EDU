import pytest

from app.engines.tutor_engine import PedagogicalTutorEngine, FeynmanTeachBackGrader


def test_tutor_strategy_adaptation():
    """Kiểm thử tính thích ứng sư phạm của Tutor dựa trên điểm Mastery."""
    # Mastery thấp -> Cần trực giác & ẩn dụ
    assert PedagogicalTutorEngine.determine_strategy(0.15) == "INTUITION_ANALOGY"
    assert PedagogicalTutorEngine.determine_strategy(0.39) == "INTUITION_ANALOGY"

    # Mastery trung bình -> Cần vấn đáp dẫn dắt Socrates
    assert PedagogicalTutorEngine.determine_strategy(0.40) == "SOCRATIC_GUIDED"
    assert PedagogicalTutorEngine.determine_strategy(0.70) == "SOCRATIC_GUIDED"

    # Mastery cao -> Thử thách tư duy phản biện & ca biên
    assert PedagogicalTutorEngine.determine_strategy(0.75) == "CRITICAL_CHALLENGE"
    assert PedagogicalTutorEngine.determine_strategy(0.95) == "CRITICAL_CHALLENGE"


@pytest.mark.asyncio
async def test_feynman_teach_back_good_explanation_passes():
    """
    Kiểm thử bài giải thích tốt theo kỹ thuật Feynman:
    Có ẩn dụ trực quan, giải thích đúng cơ chế và ứng dụng -> Phải đạt điểm cao (>= 70) và nhận Mastery Boost.
    """
    good_explanation = (
        "Hãy tưởng tượng Gradient Descent giống như một người đang đứng trên đỉnh núi đầy sương mù "
        "và muốn đi xuống thung lũng sâu nhất. Vì không nhìn thấy toàn cảnh, người đó dùng chân cảm nhận độ dốc "
        "dưới chân và luôn bước theo hướng dốc nhất đi xuống. Trong toán học, độ dốc chính là vector đạo hàm (gradient). "
        "Mỗi bước chân dài hay ngắn phụ thuộc vào hệ số học learning rate. Ta áp dụng phương pháp này để tối ưu "
        "hàm mất mát trong hồi quy tuyến tính và mạng nơ-ron."
    )

    result = await FeynmanTeachBackGrader.grade_explanation(
        concept_name="Giải thuật Gradient Descent",
        concept_description="Thuật toán tối ưu hóa lặp tìm cực tiểu hàm mất mát.",
        user_explanation=good_explanation,
        current_mastery=0.45
    )

    assert result.overall_score >= 70.0
    assert result.passed is True
    assert result.rubric.intuition_and_analogy >= 20.0
    assert result.delta_boost >= 0.10
    assert result.new_mastery > result.previous_mastery
    assert len(result.strengths) > 0


@pytest.mark.asyncio
async def test_feynman_teach_back_poor_explanation_fails():
    """Kiểm thử bài giải thích hời hợt hoặc quá ngắn -> Không đạt (score < 70)."""
    poor_explanation = "Tôi không biết gì về cái này cả, chắc là ăn cơm uống nước thôi."

    result = await FeynmanTeachBackGrader.grade_explanation(
        concept_name="Giải thuật Gradient Descent",
        concept_description="Thuật toán tối ưu hóa lặp.",
        user_explanation=poor_explanation,
        current_mastery=0.45
    )

    assert result.overall_score < 70.0
    assert result.passed is False
    assert len(result.areas_for_improvement) > 0


@pytest.mark.asyncio
async def test_tutor_api_endpoints(clients):
    """Kiểm thử End-to-End API Chat với Tutor và Nộp bài Feynman Teach-Back."""
    ac = clients[1]
    # 1. Lấy course và concept
    courses_res = await ac.get("/api/v1/courses/")
    assert courses_res.status_code == 200
    course_id = courses_res.json()[0]["id"]

    graph_res = await ac.get(f"/api/v1/courses/{course_id}/graph")
    assert graph_res.status_code == 200
    nodes = graph_res.json()["nodes"]
    if nodes:
        concept = nodes[0]
    else:
        from app.models.concept import Concept
        from app.core.database import AsyncSessionLocal
        async with AsyncSessionLocal() as session:
            c = Concept(
                id="test-tutor-concept",
                course_id=course_id,
                name="Hồi quy Tuyến tính",
                slug="hoi-quy-tuyen-tinh",
                description="Mô hình dự đoán đầu ra liên tục dựa trên các biến đầu vào."
            )
            session.add(c)
            await session.commit()
        concept = {"id": "test-tutor-concept", "name": "Hồi quy Tuyến tính"}
    concept_id = concept["id"]

    # 2. Chat với AI Tutor
    chat_res = await ac.post("/api/v1/tutor/chat", json={
        "concept_id": concept_id,
        "user_message": "Giải thích cho tôi bản chất của khái niệm này được không?",
        "chat_history": []
    })
    assert chat_res.status_code == 200
    chat_data = chat_res.json()
    assert len(chat_data["tutor_reply"]) > 20
    assert chat_data["pedagogical_strategy"] in ["INTUITION_ANALOGY", "SOCRATIC_GUIDED", "CRITICAL_CHALLENGE"]
    assert len(chat_data["suggested_followups"]) > 0
    assert chat_data.get("new_mastery") is not None
    assert chat_data["delta_boost"] == 0
    assert chat_data["new_mastery"] == chat_data["current_mastery"]

    # 3. Nộp bài Feynman Teach-Back qua API
    teach_res = await ac.post("/api/v1/tutor/teach-back", json={
        "concept_id": concept_id,
        "explanation_text": (
            f"Khái niệm {concept['name']} có thể hình dung giống như một bản đồ chỉ dẫn trong thực tế. "
            "Nó giúp chúng ta áp dụng vào việc xây dựng mô hình dự đoán chính xác hơn khi có dữ liệu mới."
        )
    })
    assert teach_res.status_code == 200
    teach_data = teach_res.json()
    assert teach_data["overall_score"] > 0
    assert "rubric" in teach_data
    assert teach_data["new_mastery"] >= teach_data["previous_mastery"]

    # 4. Kiểm thử AI Micro-Lecture trích xuất từ tài liệu
    lec_res = await ac.get(f"/api/v1/tutor/lecture/{concept_id}")
    assert lec_res.status_code == 200
    lec_data = lec_res.json()
    assert len(lec_data["slides"]) >= 4
    assert len(lec_data["voice_script"]) > 50
    assert lec_data["quick_checkpoint"] is not None

    # 5. Kiểm thử nộp bài Checkpoint sau bài giảng
    cp_res = await ac.post("/api/v1/tutor/checkpoint-submit", json={
        "concept_id": concept_id,
        "selected_option_index": 0,
        "attempt_id": lec_data["quick_checkpoint"]["attempt_id"]
    })
    assert cp_res.status_code == 200
    cp_data = cp_res.json()
    assert cp_data["success"] is True
    assert cp_data["new_mastery"] > 0



@pytest.mark.asyncio
async def test_tutor_numeric_explanation_and_followup_without_gemini():
    from app.schemas.tutor import ChatMessage

    args = {
        "concept_name": "Padding and Stride",
        "concept_description": "Hai siêu tham số của phép tích chập CNN.",
        "prerequisite_names": ["CNN"],
        "current_mastery": 0.1,
    }
    first = "Tôi vẫn chưa hiểu padding và stride là gì, hãy giảng lại dễ hiểu"
    introductory = await PedagogicalTutorEngine.generate_response(**args, user_message=first)
    formal = await PedagogicalTutorEngine.generate_response(
        **args, user_message="hãy toán học hơn đi",
        chat_history=[
            ChatMessage(role="user", content=first),
            ChatMessage(role="assistant", content=introductory.tutor_reply),
        ],
    )
    assert introductory.answer_source == formal.answer_source == "reference"
    assert "ô đệm" in introductory.tutor_reply
    assert r"\lfloor" in formal.tutor_reply
    assert "$jS+K" in formal.tutor_reply
    assert "| Kích thước |" in formal.tutor_reply
    assert introductory.tutor_reply != formal.tutor_reply


@pytest.mark.asyncio
async def test_tutor_greeting_does_not_call_gemini(monkeypatch):
    from app.core.config import settings

    async def unexpected_call(*args):
        pytest.fail("Greeting should not use the provider")

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(PedagogicalTutorEngine, "_generate_with_gemini", unexpected_call)
    result = await PedagogicalTutorEngine.generate_response("CNN", "Phép tích chập", [], 0.2, "Xin chào!")
    assert result.answer_source == "casual"
    assert result.tutor_reply.startswith("Chào bạn!")
    assert result.suggested_followups == result.citations == []


@pytest.mark.asyncio
async def test_tutor_retrieves_course_passages_and_validates_citations(clients, monkeypatch):
    from app.core.config import settings
    from app.core.database import AsyncSessionLocal
    from app.engines.tutor_engine import GeminiTutorAnswer
    from app.models import Course, Document

    admin, student = clients
    course = (await student.get("/api/v1/courses/")).json()[0]
    concepts = (await student.get(f"/api/v1/courses/{course['id']}/graph")).json()["nodes"]
    async with AsyncSessionLocal() as session:
        other = Course(code="OTHER", title="Khóa khác", description="")
        session.add(other)
        await session.flush()
        session.add_all([
            Document(course_id=course["id"], filename="cnn.pdf", file_path="cnn.pdf", status="completed",
                     extracted_text="--- Trang 7 ---\nPadding stride kernel: tăng stride làm đầu ra nhỏ hơn."),
            Document(course_id=other.id, filename="other.pdf", file_path="other.pdf", status="completed",
                     extracted_text="--- Trang 99 ---\nPadding stride kernel: ví dụ thuộc khóa khác."),
        ])
        await session.commit()

    async def fake_provider(topic, definition, prerequisites, strategy, question, history, passages):
        assert question == "Hãy toán học hơn đi"
        assert len(history) == 1
        assert passages[0].filename == "cnn.pdf"
        assert all(p.filename != "other.pdf" for p in passages)
        return GeminiTutorAnswer(reply="Stride thay đổi bước lấy mẫu [1].", followups=[], source_ids=[1, 1, 99])

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(PedagogicalTutorEngine, "_generate_with_gemini", staticmethod(fake_provider))
    response = await student.post("/api/v1/tutor/chat", json={
        "concept_id": concepts[0]["id"],
        "user_message": "Hãy toán học hơn đi",
        "chat_history": [
            {"role": "user", "content": "Padding stride kernel là gì?"},
            {"role": "user", "content": "Hãy toán học hơn đi"},
        ],
    })
    assert response.status_code == 200
    data = response.json()
    assert data["answer_source"] == "gemini"
    assert [(c["number"], c["filename"], c["page"]) for c in data["citations"]] == [(1, "cnn.pdf", 7)]


@pytest.mark.asyncio
async def test_slow_lecture_generation_keeps_api_responsive(clients, monkeypatch):
    import asyncio
    from types import SimpleNamespace

    from google import genai

    from app.core.config import settings

    _, student = clients
    course = (await student.get("/api/v1/courses/")).json()[0]
    concept = (await student.get(f"/api/v1/courses/{course['id']}/graph")).json()["nodes"][0]
    generation_started = asyncio.Event()
    release_generation = asyncio.Event()

    class SlowClient:
        def __init__(self, **kwargs):
            self.aio = self
            self.models = SimpleNamespace(generate_content=self.generate_content)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def generate_content(self, **kwargs):
            generation_started.set()
            await release_generation.wait()
            return SimpleNamespace(text='{"title":"Bài giảng thử","voice_script":"Nội dung thử."}')

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(genai, "Client", SlowClient)
    lecture = asyncio.create_task(student.get(f"/api/v1/tutor/lecture/{concept['id']}"))
    try:
        await asyncio.wait_for(generation_started.wait(), 2)
        health = await asyncio.wait_for(student.get("/health"), 1)
        assert health.status_code == 200
        assert not lecture.done()
    finally:
        release_generation.set()
        result = await asyncio.wait_for(lecture, 2)
    assert result.json()["title"] == "Bài giảng thử"


@pytest.mark.asyncio
async def test_tutor_chat_stream_sse(clients, monkeypatch):
    """Kiểm thử endpoint SSE streaming /tutor/chat/stream với mock Gemini stream."""
    import json
    from types import SimpleNamespace
    from google import genai
    from app.core.config import settings
    from app.core.database import AsyncSessionLocal
    from app.models import Document

    _, student = clients
    course = (await student.get("/api/v1/courses/")).json()[0]
    concept = (await student.get(f"/api/v1/courses/{course['id']}/graph")).json()["nodes"][0]

    async with AsyncSessionLocal() as session:
        session.add(Document(
            course_id=course["id"],
            filename="stream_notes.pdf",
            file_path="stream_notes.pdf",
            status="completed",
            extracted_text=f"--- Trang 5 ---\n{concept['name']} padding stride kernel minh họa phép biến đổi ma trận.",
        ))
        await session.commit()

    async def fake_async_chunks():
        for part in [
            "Đây là phần giải thích ",
            "bám sát tài liệu [1].\n",
            '<<<FOLLOWUPS>>>["Cho ví dụ minh họa?"]<<<END>>>'
        ]:
            yield SimpleNamespace(text=part)

    class StreamClient:
        def __init__(self, **kwargs):
            self.aio = self
            self.models = SimpleNamespace(generate_content_stream=self.generate_content_stream)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def generate_content_stream(self, **kwargs):
            return fake_async_chunks()

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(genai, "Client", StreamClient)

    res = await student.post("/api/v1/tutor/chat/stream", json={
        "concept_id": concept["id"],
        "user_message": f"Giải thích {concept['name']} theo padding stride kernel",
        "chat_history": []
    })
    assert res.status_code == 200
    events = []
    for line in res.text.splitlines():
        if line.startswith("data:"):
            events.append(json.loads(line[5:].strip()))

    types_seen = [e["type"] for e in events]
    assert "status" in types_seen
    assert "delta" in types_seen
    assert types_seen[-1] == "done"

    streamed_text = "".join(e["text"] for e in events if e["type"] == "delta")
    assert "Đây là phần giải thích bám sát tài liệu [1]." in streamed_text
    assert "<<<FOLLOWUPS>>>" not in streamed_text

    done_evt = events[-1]
    assert done_evt["answer_source"] == "gemini"
    assert done_evt["suggested_followups"] == ["Cho ví dụ minh họa?"]
    assert [(c["number"], c["filename"], c["page"]) for c in done_evt["citations"]] == [(1, "stream_notes.pdf", 5)]



def test_english_pdf_morphological_matching_without_api():
    """Kiểm thử khớp hình thái tiếng Anh (số nhiều/quá khứ) không cần gọi Gemini."""
    from types import SimpleNamespace
    from app.services.tutor_sources import find_tutor_passages

    docs = [
        SimpleNamespace(
            id="doc-morph",
            filename="ml_notes.pdf",
            status="completed",
            extracted_text=(
                "--- Trang 4 ---\n"
                "When training linear models, gradients update weights while regularized loss prevents noise."
            ),
        )
    ]
    passages = find_tutor_passages(
        concept_name="Gradient Update",
        question="How does a gradient update weight when loss is regularize?",
        previous_question="",
        documents=docs,
    )
    assert len(passages) == 1
    assert passages[0].page == 4


@pytest.mark.asyncio
async def test_cross_lingual_english_pdf_with_vietnamese_query_and_cache(monkeypatch):
    """Kiểm thử PDF tiếng Anh + câu hỏi thuần tiếng Việt kích hoạt mở rộng từ khóa có cache."""
    from types import SimpleNamespace
    from google import genai
    from app.core.config import settings
    from app.services.tutor_sources import (
        clear_expansion_cache,
        find_concept_passages_async,
        find_tutor_passages_async,
    )

    clear_expansion_cache()
    docs = [
        SimpleNamespace(
            id="doc-en",
            filename="cs229_notes.pdf",
            status="completed",
            extracted_text=(
                "--- Trang 1 ---\n"
                "CS229 Machine Learning Lecture Notes and Course Syllabus Overview.\n"
                "--- Trang 18 ---\n"
                "Overfitting happens when a model memorizes training noise on a small dataset. "
                "Regularization penalties reduce generalization error and variance."
            ),
        )
    ]

    calls = 0

    class ExpansionClient:
        def __init__(self, **kwargs):
            self.aio = self
            self.models = SimpleNamespace(generate_content=self.generate_content)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def generate_content(self, **kwargs):
            nonlocal calls
            calls += 1
            return SimpleNamespace(
                text='{"terms": ["overfitting", "regularization", "generalization error", "small dataset"]}'
            )

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(genai, "Client", ExpansionClient)

    tutor_hits = await find_tutor_passages_async(
        concept_name="Tổng quát hóa",
        question="Làm sao tránh học vẹt khi tập dữ liệu nhỏ?",
        previous_question="",
        documents=docs,
    )
    assert len(tutor_hits) == 1
    assert tutor_hits[0].page == 18
    assert calls == 1

    # Gọi lại cùng truy vấn -> dùng cache, không gọi Gemini thêm lần nào
    cached_hits = await find_tutor_passages_async(
        concept_name="Tổng quát hóa",
        question="Làm sao tránh học vẹt khi tập dữ liệu nhỏ?",
        previous_question="",
        documents=docs,
    )
    assert len(cached_hits) == 1 and cached_hits[0].page == 18
    assert calls == 1

    # Khái niệm thuần Việt trên giáo trình tiếng Anh phải tìm đúng Trang 18 thay vì rớt về Trang 1
    concept_hits = await find_concept_passages_async(
        concept_name="Quá khớp và Điều chuẩn",
        concept_description="Hiện tượng mô hình học vẹt nhiễu trên tập huấn luyện.",
        documents=docs,
        limit=2,
    )
    assert concept_hits[0].page == 18
    assert calls == 2


@pytest.mark.asyncio
async def test_cross_lingual_vietnamese_pdf_with_english_query_and_fail_open(monkeypatch):
    """Kiểm thử chiều ngược PDF tiếng Việt + câu hỏi tiếng Anh, và an toàn khi Gemini lỗi."""
    from types import SimpleNamespace
    from google import genai
    from app.core.config import settings
    from app.services.tutor_sources import clear_expansion_cache, find_tutor_passages_async

    clear_expansion_cache()
    docs = [
        SimpleNamespace(
            id="doc-vi",
            filename="giao_trinh_ai.pdf",
            status="completed",
            extracted_text=(
                "--- Trang 6 ---\n"
                "Hồi quy tuyến tính tìm tham số tối ưu hàm mất mát bình phương tối thiểu trên dữ liệu huấn luyện."
            ),
        )
    ]

    class ViExpansionClient:
        def __init__(self, **kwargs):
            self.aio = self
            self.models = SimpleNamespace(generate_content=self.generate_content)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def generate_content(self, **kwargs):
            return SimpleNamespace(
                text='{"terms": ["hồi quy tuyến tính", "hàm mất mát", "tham số"]}'
            )

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(genai, "Client", ViExpansionClient)

    hits = await find_tutor_passages_async(
        concept_name="Linear Regression",
        question="How are parameters optimized with least squares loss?",
        previous_question="",
        documents=docs,
    )
    assert len(hits) == 1
    assert hits[0].page == 6

    # Kiểm tra fail-open khi API gặp lỗi mạng
    clear_expansion_cache()

    class BrokenClient:
        def __init__(self, **kwargs):
            self.aio = self
            self.models = SimpleNamespace(generate_content=self.generate_content)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def generate_content(self, **kwargs):
            raise RuntimeError("network down")

    monkeypatch.setattr(genai, "Client", BrokenClient)
    safe_hits = await find_tutor_passages_async(
        concept_name="Linear Regression",
        question="How are parameters optimized with least squares loss?",
        previous_question="",
        documents=docs,
    )
    assert safe_hits == []


def test_out_of_scope_syllable_collision_and_single_token_rejected():
    """Không gán nhầm trích dẫn khi chỉ trùng âm tiết đơn khác dấu hoặc trùng đúng 1 từ khóa."""
    from types import SimpleNamespace
    from app.services.tutor_sources import find_tutor_passages

    history_pages = "\n".join(
        f"--- Trang {i} ---\n"
        "Đảng lãnh đạo phong trào đấu tranh tại các hầm mỏ, đồn điền Phú Riềng; "
        "xây dựng lực lượng cách mạng mang tính quần chúng rộng rãi và nghệ thuật chỉ đạo linh hoạt."
        for i in range(1, 12)
    )
    docs = [
        SimpleNamespace(
            id="doc-lsd",
            filename="lich_su.pdf",
            status="completed",
            extracted_text=history_pages,
        )
    ]

    assert (
        find_tutor_passages(
            concept_name="Lịch sử Đảng",
            question="Cách tính đạo hàm riêng trong mạng nơ-ron tích chập CNN?",
            previous_question="",
            documents=docs,
        )
        == []
    )

    ml_pages = "\n".join(
        f"--- Trang {i} ---\n"
        "LLM inference optimizes KV cache memory bandwidth across transformer attention layers and GPU kernels."
        for i in range(1, 12)
    )
    ml_docs = [
        SimpleNamespace(
            id="doc-llm",
            filename="llm_inference.pdf",
            status="completed",
            extracted_text=ml_pages,
        )
    ]
    assert (
        find_tutor_passages(
            concept_name="LLM Inference",
            question="Hiệp định Giơnevơ năm 1954 quy định giới tuyến quân sự và attention?",
            previous_question="",
            documents=ml_docs,
        )
        == []
    )


@pytest.mark.asyncio
async def test_english_oos_query_with_vi_concept_skips_expansion_and_single_word_leak(monkeypatch):
    """Câu hỏi thuần Anh ngoài luồng trên PDF Anh không kích hoạt mở rộng theo tên chủ đề Việt, và không rò vì 1 từ chung."""
    from types import SimpleNamespace
    from google import genai
    from app.core.config import settings
    from app.services.tutor_sources import clear_expansion_cache, find_tutor_passages_async

    clear_expansion_cache()
    en_book = "\n".join(
        f"--- Trang {i} ---\n"
        "Balanced binary search trees maintain logarithmic height and support dynamic light weight balancing."
        for i in range(1, 12)
    )
    docs = [SimpleNamespace(id="doc-dsa", filename="dsa.pdf", status="completed", extracted_text=en_book)]

    called = 0

    class TrapClient:
        def __init__(self, **kwargs):
            self.aio = self
            self.models = SimpleNamespace(generate_content=self.generate_content)

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_):
            return False

        async def generate_content(self, **kwargs):
            nonlocal called
            called += 1
            if called >= 1:
                return SimpleNamespace(text='{"terms": ["photosynthesis", "chloroplast", "light", "thylakoid"]}')
            return SimpleNamespace(text='{"terms": []}')

    monkeypatch.setattr(settings, "GEMINI_API_KEY", "test-key")
    monkeypatch.setattr(genai, "Client", TrapClient)

    en_oos = await find_tutor_passages_async(
        concept_name="Cấu trúc dữ liệu",
        question="Explain Kubernetes pod autoscaling HPA thresholds in production.",
        previous_question="",
        documents=docs,
    )
    assert en_oos == []
    assert called == 0

    vi_oos_single_word_hit = await find_tutor_passages_async(
        concept_name="Cấu trúc dữ liệu",
        question="Cơ chế quang hợp pha sáng trong lục lạp diễn ra thế nào?",
        previous_question="",
        documents=docs,
    )
    assert vi_oos_single_word_hit == []


def test_citation_parser_and_grounding_fallback():
    """Đảm bảo bắt đủ [1, 2], tự gắn nguồn trùng nội dung và chặn 100% khi AI từ chối ngoài phạm vi."""
    from app.engines.tutor_engine import _extract_cited_numbers, _infer_grounded_citations
    from app.services.tutor_sources import TutorPassage

    assert _extract_cited_numbers("Theo tài liệu [1, 3] và [Nguồn 2] kèm [4].", 4) == [1, 2, 3, 4]
    assert _extract_cited_numbers("Chỉ có [1] và [9].", 3) == [1]

    passages = [
        TutorPassage("d1", "algo.pdf", 12, "Bảng băm dùng hàm băm để ánh xạ khóa vào các ngăn mảng với độ phức tạp trung bình O(1)."),
        TutorPassage("d1", "algo.pdf", 15, "Khi đụng độ xảy ra trong bảng băm, kỹ thuật nối kết riêng lưu danh sách phần tử tại cùng một ngăn."),
    ]
    in_scope_reply = (
        "Bảng băm sử dụng hàm băm ánh xạ khóa vào ngăn mảng đạt tốc độ trung bình O(1). "
        "Khi đụng độ xảy ra, kỹ thuật nối kết riêng dùng danh sách tại cùng ngăn để lưu phần tử."
    )
    # Dù AI chỉ gắn [1] (quên [2]), cơ chế đối chiếu vẫn phát hiện và gắn đủ cả [1, 2]
    assert _infer_grounded_citations(in_scope_reply, passages, [1]) == [1, 2]

    # Nếu AI từ chối vì câu hỏi ngoài phạm vi -> tuyệt đối trả về mảng rỗng
    refusal = "Câu hỏi này nằm ngoài phạm vi tài liệu môn học hiện tại. Bạn hãy quay lại nội dung khóa học."
    assert _infer_grounded_citations(refusal, passages, [1]) == []


@pytest.mark.asyncio
async def test_feynman_prompt_and_dialogue_probe_rotation(monkeypatch):
    """Kiểm thử đổi đề bài Giải thích lại và đổi câu hỏi Vấn đáp sinh ra câu khác nhau."""
    from app.core.config import settings
    from app.engines.pedagogical_agents_engine import MultiAgentDialogueKTEngine
    from app.engines.tutor_engine import FeynmanTeachBackGrader

    monkeypatch.setattr(settings, "GEMINI_API_KEY", None)

    p0 = await FeynmanTeachBackGrader.generate_prompt("c1", "Bảng băm", "Ánh xạ khóa", ["Mảng"], variant_index=0)
    p1 = await FeynmanTeachBackGrader.generate_prompt("c1", "Bảng băm", "Ánh xạ khóa", ["Mảng"], variant_index=1)
    assert p0["prompt_text"] != p1["prompt_text"]
    assert p0["angle_label"] != p1["angle_label"]

    q0 = await MultiAgentDialogueKTEngine.generate_probe("c1", "Bảng băm", "Ánh xạ khóa", ["Mảng"], 0.60, variant=0)
    q1 = await MultiAgentDialogueKTEngine.generate_probe(
        "c1", "Bảng băm", "Ánh xạ khóa", ["Mảng"], 0.60, exclude_question=q0.probe_question, variant=1
    )
    assert q0.probe_question != q1.probe_question
    assert "nhân quả" not in q0.probe_question.lower()
    assert "nhân quả" not in q1.probe_question.lower()
