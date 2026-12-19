import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone
from typing import List, Optional, Literal
from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, update, delete
import networkx as nx
from app.services.document_storage import pdf_path
from app.services.tutor_sources import find_concept_passages_async
from fastapi.responses import FileResponse, Response
from app.core.security import current_user, educator, course_educator, own_id, check_course

from app.core.database import get_db
from app.models import (
    Course, Document, Concept, ConceptPrerequisite, LearnerState, User, Question,
    CourseEnrollment, CourseInstructor, Flashcard, FlashcardProgress, Evidence, MasteryObservation, Recommendation
)
from app.schemas.graph import GraphResponse, ConceptResponse, EdgeResponse
from app.schemas.auth import CourseStudentResponse, EnrollStudentRequest
from app.services.pdf_parser import PDFParserService
from app.engines.graph_engine import KnowledgeGraphEngine
from app.engines.quiz_generator_engine import QuizGeneratorEngine
from app.engines.flashcard_generator_engine import FlashcardGeneratorEngine
from app.engines.bkt_engine import BKTEngine
from app.engines.pedagogical_agents_engine import ClassroomSimulationEngine, TwoAgentFeedbackEngine
from app.schemas.pedagogical_agents import (
    ClassroomSimulationRequest,
    ClassroomSimulationResponse,
    TwoAgentFeedbackRequest,
    TwoAgentFeedbackResponse,
)
from pydantic import BaseModel


router = APIRouter()



@router.get("/", response_model=List[dict])
async def list_courses(
    user_id: Optional[str] = None,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Liệt kê lớp được ghi danh, được phân công, hoặc toàn bộ lớp cho quản trị viên."""
    query = select(Course)
    if actor.role == "teacher":
        query = query.join(CourseInstructor).where(CourseInstructor.user_id == actor.id)
    if actor.role == "student" or user_id:
        uid = own_id(actor, user_id) if actor.role == "student" else user_id
        query = query.join(CourseEnrollment).where(CourseEnrollment.user_id == uid, CourseEnrollment.status == "active")
    courses = (await db.scalars(query)).all()

    return [
        {
            "id": c.id,
            "title": c.title,
            "code": c.code,
            "description": c.description,
            "created_at": c.created_at.isoformat() if c.created_at else None
        }
        for c in courses
    ]


@router.post("/", dependencies=[Depends(educator)], response_model=dict, status_code=status.HTTP_201_CREATED)
async def create_course(
    actor: User = Depends(educator),
    title: str = Form(...),
    code: str = Form(...),
    description: Optional[str] = Form(None),
    db: AsyncSession = Depends(get_db)
):
    """Tạo một khóa học mới."""
    existing = await db.execute(select(Course).where(Course.code == code))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Mã khóa học (code) đã tồn tại.")

    course = Course(title=title, code=code, description=description)
    db.add(course)
    if actor.role == "teacher":
        await db.flush()
        db.add(CourseInstructor(course_id=course.id, user_id=actor.id))
    await db.commit()
    await db.refresh(course)
    return {
        "id": course.id,
        "title": course.title,
        "code": course.code,
        "description": course.description
    }


@router.delete("/{course_id}", dependencies=[Depends(course_educator)], response_model=dict)
async def delete_course(
    course_id: str,
    db: AsyncSession = Depends(get_db)
):
    """Xóa một khóa học và toàn bộ tài liệu, khái niệm liên quan."""
    res = await db.execute(select(Course).where(Course.id == course_id))
    course = res.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    paths = [pdf_path(path) for path in (await db.scalars(select(Document.file_path).where(Document.course_id == course_id))).all()]
    await db.execute(delete(CourseInstructor).where(CourseInstructor.course_id == course_id))
    await db.delete(course)
    await db.commit()
    for path in set(paths):
        path.unlink(missing_ok=True)
    return {"message": "Đã xóa khóa học thành công.", "deleted_id": course_id}


logger = logging.getLogger(__name__)
MAX_PDF_UPLOAD_BYTES = 20 * 1024 * 1024


def _write_pdf_bytes_sync(path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


@router.post("/{course_id}/upload-document", dependencies=[Depends(course_educator)], response_model=dict)
async def upload_document(
    course_id: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db)
):
    """Upload tài liệu PDF / Slide bài giảng cho môn học."""
    # Kiểm tra khóa học tồn tại
    course_res = await db.execute(select(Course).where(Course.id == course_id))
    course = course_res.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    file_bytes = await file.read()
    if not file_bytes:
        raise HTTPException(422, "Tệp tải lên đang bị rỗng.")
    if len(file_bytes) > MAX_PDF_UPLOAD_BYTES:
        raise HTTPException(
            413,
            f"Tệp PDF quá lớn ({len(file_bytes) // (1024 * 1024)} MB). Vui lòng tải tệp dưới 20 MB hoặc tách theo chương.",
        )

    safe_filename = (file.filename or "tai_lieu.pdf").replace("\x00", "").strip()[:255] or "tai_lieu.pdf"
    try:
        # Bắt buộc đẩy pypdf sang thread riêng để không làm nghẽn event loop & /health trên Render
        parsed_result = await asyncio.to_thread(PDFParserService.extract_text_from_bytes, file_bytes)
    except Exception as exc:
        logger.warning("PDF parse failed for %s: %s", safe_filename, exc)
        raise HTTPException(422, "Không đọc được PDF. Hãy kiểm tra định dạng hoặc mật khẩu tệp.") from exc

    file_path = f"{uuid.uuid4()}.pdf"
    path = pdf_path(file_path)
    try:
        await asyncio.to_thread(_write_pdf_bytes_sync, path, file_bytes)
    except OSError as exc:
        logger.warning("Could not cache uploaded PDF to disk (%s): %s", path, exc)

    safe_full_text = (parsed_result.get("full_text") or "").replace("\x00", "")
    doc = Document(
        course_id=course_id,
        filename=safe_filename,
        file_path=file_path,
        file_size=len(file_bytes),
        file_data=file_bytes,
        extracted_text=safe_full_text,
        status="completed"
    )
    db.add(doc)
    try:
        await db.commit()
    except Exception as exc:
        await db.rollback()
        path.unlink(missing_ok=True)
        logger.exception("Failed saving uploaded PDF %s to DB: %s", safe_filename, exc)
        raise HTTPException(
            status_code=500,
            detail=f"Lỗi lưu tài liệu vào cơ sở dữ liệu ({type(exc).__name__}).",
        ) from exc
    await db.refresh(doc)
    logger.info(
        "Uploaded PDF '%s' (%d bytes, %d pages, %d chars) to course %s",
        safe_filename,
        len(file_bytes),
        parsed_result["total_pages"],
        len(safe_full_text),
        course_id,
    )

    return {
        "document_id": doc.id,
        "filename": doc.filename,
        "total_pages": parsed_result["total_pages"],
        "status": doc.status,
        "extracted_length": len(safe_full_text)
    }


@router.get("/{course_id}/documents", dependencies=[Depends(course_educator)], response_model=List[dict])
async def list_course_documents(
    course_id: str,
    db: AsyncSession = Depends(get_db)
):
    """Lấy danh sách các tài liệu đã upload của khóa học kèm kích thước và trích xuất."""
    res = await db.execute(
        select(Document).where(Document.course_id == course_id).order_by(Document.created_at.desc())
    )
    docs = res.scalars().all()
    results = []
    for d in docs:
        char_count = len(d.extracted_text) if d.extracted_text else 0
        file_size = d.file_size or 0
        if not file_size and d.file_path and pdf_path(d.file_path).is_file():
            file_size = pdf_path(d.file_path).stat().st_size
        results.append({
            "id": d.id,
            "filename": d.filename,
            "file_path": d.file_path,
            "file_size": file_size,
            "status": d.status,
            "extracted_length": char_count,
            "preview": (d.extracted_text[:180] + "...") if d.extracted_text and len(d.extracted_text) > 180 else (d.extracted_text or ""),
            "created_at": d.created_at.isoformat() if d.created_at else None
        })
    return results


async def _clear_course_curriculum(db: AsyncSession, course_id: str) -> int:
    """Xóa toàn bộ khái niệm, cạnh tiên quyết, câu hỏi, thẻ nhớ và tiến độ học cũ của một môn học."""
    concept_ids = list((await db.scalars(
        select(Concept.id).where(Concept.course_id == course_id)
    )).all())

    flashcard_ids = list((await db.scalars(
        select(Flashcard.id).where(Flashcard.course_id == course_id)
    )).all())
    if flashcard_ids:
        await db.execute(delete(FlashcardProgress).where(FlashcardProgress.flashcard_id.in_(flashcard_ids)))
    await db.execute(delete(Flashcard).where(Flashcard.course_id == course_id))
    await db.execute(delete(Recommendation).where(Recommendation.course_id == course_id))

    if concept_ids:
        ev_ids = list((await db.scalars(
            select(Evidence.id).where(Evidence.concept_id.in_(concept_ids))
        )).all())
        if ev_ids:
            await db.execute(delete(MasteryObservation).where(MasteryObservation.evidence_id.in_(ev_ids)))
        await db.execute(delete(Evidence).where(Evidence.concept_id.in_(concept_ids)))
        await db.execute(delete(LearnerState).where(LearnerState.concept_id.in_(concept_ids)))
        await db.execute(delete(Question).where(Question.concept_id.in_(concept_ids)))
        await db.execute(
            delete(ConceptPrerequisite).where(
                (ConceptPrerequisite.prerequisite_id.in_(concept_ids))
                | (ConceptPrerequisite.target_id.in_(concept_ids))
            )
        )
        await db.execute(delete(Concept).where(Concept.id.in_(concept_ids)))

    return len(concept_ids)


@router.delete("/{course_id}/curriculum", dependencies=[Depends(course_educator)], response_model=dict)
async def clear_course_curriculum(
    course_id: str,
    db: AsyncSession = Depends(get_db)
):
    """Dọn sạch toàn bộ khái niệm, câu hỏi, thẻ nhớ và lịch sử học cũ của riêng khóa học này."""
    course = await db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    deleted_concepts = await _clear_course_curriculum(db, course_id)
    await db.commit()
    return {
        "success": True,
        "course_id": course_id,
        "deleted_concepts": deleted_concepts,
        "message": f"Đã xóa sạch {deleted_concepts} khái niệm cùng toàn bộ câu hỏi, thẻ nhớ và tiến độ học cũ của lớp '{course.title}'.",
    }


@router.delete("/{course_id}/documents/{doc_id}", dependencies=[Depends(course_educator)], response_model=dict)
async def delete_course_document(
    course_id: str,
    doc_id: str,
    delete_concepts: bool = False,
    db: AsyncSession = Depends(get_db)
):
    """Xóa một tài liệu đã upload của khóa học; tùy chọn xóa luôn khái niệm & dữ liệu học cũ của môn."""
    res = await db.execute(
        select(Document).where(Document.id == doc_id, Document.course_id == course_id)
    )
    doc = res.scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Tài liệu không tồn tại.")

    path = pdf_path(doc.file_path)
    await db.delete(doc)

    deleted_concepts = 0
    if delete_concepts:
        deleted_concepts = await _clear_course_curriculum(db, course_id)

    await db.commit()
    # Two old uploads with the same filename could share one physical file.
    siblings = await db.scalars(select(Document.file_path).where(Document.course_id == course_id))
    if all(pdf_path(other) != path for other in siblings):
        path.unlink(missing_ok=True)
    return {
        "message": (
            f"Đã xóa tài liệu và {deleted_concepts} khái niệm cũ của môn học."
            if delete_concepts
            else "Đã xóa tài liệu thành công."
        ),
        "deleted_id": doc_id,
        "deleted_concepts": deleted_concepts,
    }


async def validate_course_graph(db, course_id):
    await db.flush()
    nodes = dict((await db.execute(select(Concept.id, Concept.name).where(Concept.course_id == course_id))).all())
    edges = (await db.execute(select(ConceptPrerequisite.prerequisite_id, ConceptPrerequisite.target_id)
                              .where(ConceptPrerequisite.prerequisite_id.in_(nodes)))).all()
    graph = nx.DiGraph()
    graph.add_edges_from(edges)
    if any(target not in nodes for _, target in edges):
        raise HTTPException(409, "Đồ thị đang có liên kết sang môn khác.")
    if not nx.is_directed_acyclic_graph(graph):
        cycle = nx.find_cycle(graph)
        names = [nodes.get(a, a) for a, _ in cycle] + [nodes[cycle[0][0]]]
        raise HTTPException(409, "Vòng lặp tiên quyết: " + " → ".join(names))


async def lock_course_graph(db, course_id):
    await db.execute(update(Course).where(Course.id == course_id).values(title=Course.title))


@router.post("/{course_id}/extract-graph", dependencies=[Depends(course_educator)], response_model=dict)
async def extract_knowledge_graph(
    course_id: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Kích hoạt AI Engine trích xuất Concepts và Prerequisites từ toàn bộ tài liệu của khóa học.
    """
    course_res = await db.execute(select(Course).where(Course.id == course_id))
    course = course_res.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    # Lấy tài liệu của khóa học
    docs_res = await db.execute(select(Document).where(Document.course_id == course_id))
    docs = docs_res.scalars().all()
    if not docs:
        raise HTTPException(status_code=400, detail="Chưa có tài liệu nào được upload cho môn học này.")

    combined_text = "\n\n".join([d.extracted_text for d in docs if d.extracted_text])
    if not combined_text:
        combined_text = f"Course: {course.title}. Description: {course.description}"

    # Trích xuất bằng KnowledgeGraphEngine
    concepts_extracted, prereqs_extracted, topo_order, extract_meta = await KnowledgeGraphEngine.extract_from_text_with_meta(
        combined_text, course_title=course.title
    )

    # Dọn dẹp các khái niệm cũ/thừa không còn trong kết quả trích xuất mới (nếu chưa có dữ liệu học tập liên quan)
    await lock_course_graph(db, course_id)
    new_slugs = {c_item.slug for c_item in concepts_extracted}
    old_concepts_res = await db.execute(select(Concept).where(Concept.course_id == course_id))
    old_concepts = old_concepts_res.scalars().all()
    for old_c in old_concepts:
        if old_c.slug not in new_slugs:
            has_q = (await db.execute(select(Question.id).where(Question.concept_id == old_c.id).limit(1))).scalar_one_or_none()
            has_ls = (await db.execute(select(LearnerState.id).where(LearnerState.concept_id == old_c.id).limit(1))).scalar_one_or_none()
            if not has_q and not has_ls:
                await db.execute(
                    delete(ConceptPrerequisite).where(
                        (ConceptPrerequisite.prerequisite_id == old_c.id) |
                        (ConceptPrerequisite.target_id == old_c.id)
                    )
                )
                await db.delete(old_c)
    await db.flush()

    # Lưu concepts vào DB (nếu chưa có)
    concept_record_map = {}
    for c_item in concepts_extracted:
        # Check if exists
        c_res = await db.execute(
            select(Concept).where(Concept.course_id == course_id, Concept.slug == c_item.slug)
        )
        existing_c = c_res.scalar_one_or_none()
        if existing_c:
            existing_c.name = c_item.name
            existing_c.description = c_item.description
            existing_c.importance_weight = c_item.importance_weight
            concept_record_map[c_item.slug] = existing_c
        else:
            new_c = Concept(
                course_id=course_id,
                name=c_item.name,
                slug=c_item.slug,
                description=c_item.description,
                importance_weight=c_item.importance_weight
            )
            db.add(new_c)
            await db.flush()
            concept_record_map[c_item.slug] = new_c

    # Lưu quan hệ prerequisite
    for p_item in prereqs_extracted:
        src = concept_record_map.get(p_item.source_slug)
        tgt = concept_record_map.get(p_item.target_slug)
        if src and tgt:
            # Check if edge exists
            edge_res = await db.execute(
                select(ConceptPrerequisite).where(
                    ConceptPrerequisite.prerequisite_id == src.id,
                    ConceptPrerequisite.target_id == tgt.id
                )
            )
            if not edge_res.scalar_one_or_none():
                new_edge = ConceptPrerequisite(
                    prerequisite_id=src.id,
                    target_id=tgt.id,
                    relationship_type="DIRECT_PREREQUISITE",
                    confidence_score=p_item.confidence_score
                )
                db.add(new_edge)

    await validate_course_graph(db, course_id)
    await db.commit()

    return {
        "message": "Trích xuất đồ thị tri thức thành công.",
        "course_id": course_id,
        "total_concepts": len(concepts_extracted),
        "total_prerequisites": len(prereqs_extracted),
        "topological_order": topo_order,
        "extraction_source": extract_meta["source"],
        "extraction_model": extract_meta["model"],
        "fallback_reason": extract_meta.get("fallback_reason"),
    }


@router.get("/{course_id}/graph", response_model=GraphResponse)
async def get_knowledge_graph(
    course_id: str,
    user_id: Optional[str] = None,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    Lấy toàn bộ đồ thị tri thức (Nodes & Edges) kèm trạng thái Mastery của người học.
    Phục vụ trực quan hóa trên Frontend (React Flow).
    """
    course_res = await db.execute(select(Course).where(Course.id == course_id))
    course = course_res.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    # Lấy toàn bộ concepts
    concepts_res = await db.execute(select(Concept).where(Concept.course_id == course_id))
    concepts = concepts_res.scalars().all()
    concept_ids = [c.id for c in concepts]

    # Lấy learner states nếu có user_id (hoặc lấy user mẫu đầu tiên)
    mastery_map = {}
    await check_course(db, actor, course_id)
    user_id = own_id(actor, user_id)
    if user_id:
        states_res = await db.execute(
            select(LearnerState).where(LearnerState.user_id == user_id, LearnerState.concept_id.in_(concept_ids))
        )
        for s in states_res.scalars().all():
            mastery_map[s.concept_id] = s.mastery_score

    # Lấy toàn bộ prerequisite edges
    edges_res = await db.execute(
        select(ConceptPrerequisite).where(ConceptPrerequisite.prerequisite_id.in_(concept_ids))
    )
    edges = edges_res.scalars().all()

    # Xây dựng node responses
    nodes: List[ConceptResponse] = []
    for c in concepts:
        m_score = mastery_map.get(c.id, 0.0)
        status_label = "NOT_STARTED"
        if m_score >= 0.8:
            status_label = "MASTERED"
        elif m_score >= 0.5:
            status_label = "LEARNING"
        elif m_score > 0.0:
            status_label = "WEAK"

        nodes.append(ConceptResponse(
            id=c.id,
            name=c.name,
            slug=c.slug,
            description=c.description,
            importance_weight=c.importance_weight,
            mastery_score=m_score,
            status=status_label
        ))

    # Xây dựng edge responses
    edge_responses = [
        EdgeResponse(
            id=e.id,
            source=e.prerequisite_id,
            target=e.target_id,
            relationship_type=e.relationship_type,
            confidence_score=e.confidence_score
        )
        for e in edges
    ]

    # Topological order
    id_to_slug = {c.id: c.slug for c in concepts}
    slug_edges = [(id_to_slug[e.prerequisite_id], id_to_slug[e.target_id]) for e in edges if e.prerequisite_id in id_to_slug and e.target_id in id_to_slug]
    
    G = nx.DiGraph()
    G.add_nodes_from([c.slug for c in concepts])
    G.add_edges_from(slug_edges)
    try:
        topo_order = list(nx.topological_sort(G))
    except nx.NetworkXUnfeasible:
        topo_order = []  # Existing cyclic data stays visible for the educator to repair.

    return GraphResponse(
        course_id=course.id,
        course_title=course.title,
        nodes=nodes,
        edges=edge_responses,
        topological_order=topo_order
    )


# ---------------------------------------------------------------------------
# GRAPH STUDIO & HUMAN-IN-THE-LOOP ENDPOINTS (GIẢNG VIÊN / ADMIN)
# ---------------------------------------------------------------------------

from pydantic import BaseModel

class ConceptCreateUpdate(BaseModel):
    name: str
    description: Optional[str] = ""
    importance_weight: Optional[float] = 1.0


class PrerequisiteCreate(BaseModel):
    source_id: str
    target_id: str
    relationship_type: Optional[str] = "DIRECT_PREREQUISITE"
    confidence_score: Optional[float] = 1.0


@router.post("/{course_id}/concepts", dependencies=[Depends(course_educator)], response_model=dict, status_code=status.HTTP_201_CREATED)
async def add_concept(
    course_id: str,
    body: ConceptCreateUpdate,
    db: AsyncSession = Depends(get_db)
):
    """Giảng viên tự thêm thủ công một Concept mới vào đồ thị."""
    import re
    # Tạo slug tự động
    slug = re.sub(r'[^a-zA-Z0-9]+', '-', body.name.lower()).strip('-')
    if not slug:
        slug = f"concept-{uuid.uuid4().hex[:6]}"

    # Check unique slug in course
    existing = await db.execute(
        select(Concept).where(Concept.course_id == course_id, Concept.slug == slug)
    )
    if existing.scalar_one_or_none():
        slug = f"{slug}-{uuid.uuid4().hex[:4]}"

    new_c = Concept(
        course_id=course_id,
        name=body.name.strip(),
        slug=slug,
        description=body.description or "",
        importance_weight=body.importance_weight or 1.0
    )
    db.add(new_c)
    await db.commit()
    await db.refresh(new_c)
    return {
        "id": new_c.id,
        "name": new_c.name,
        "slug": new_c.slug,
        "description": new_c.description,
        "importance_weight": new_c.importance_weight
    }


@router.put("/{course_id}/concepts/{concept_id}", dependencies=[Depends(course_educator)], response_model=dict)
async def update_concept(
    course_id: str,
    concept_id: str,
    body: ConceptCreateUpdate,
    db: AsyncSession = Depends(get_db)
):
    """Giảng viên chỉnh sửa tên, mô tả hoặc trọng số của một Concept."""
    res = await db.execute(
        select(Concept).where(Concept.id == concept_id, Concept.course_id == course_id)
    )
    concept = res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    concept.name = body.name.strip()
    if body.description is not None:
        concept.description = body.description
    if body.importance_weight is not None:
        concept.importance_weight = body.importance_weight

    await db.commit()
    await db.refresh(concept)
    return {
        "id": concept.id,
        "name": concept.name,
        "slug": concept.slug,
        "description": concept.description,
        "importance_weight": concept.importance_weight
    }


@router.delete("/{course_id}/concepts/{concept_id}", dependencies=[Depends(course_educator)], response_model=dict)
async def delete_concept(
    course_id: str,
    concept_id: str,
    db: AsyncSession = Depends(get_db)
):
    """Giảng viên xóa một Concept khỏi đồ thị môn học."""
    res = await db.execute(
        select(Concept).where(Concept.id == concept_id, Concept.course_id == course_id)
    )
    concept = res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    await db.delete(concept)
    await db.commit()
    return {"message": "Đã xóa khái niệm thành công.", "deleted_id": concept_id}


@router.post("/{course_id}/prerequisites", dependencies=[Depends(course_educator)], response_model=dict, status_code=status.HTTP_201_CREATED)
async def add_prerequisite(
    course_id: str,
    body: PrerequisiteCreate,
    db: AsyncSession = Depends(get_db)
):
    """Giảng viên nối quan hệ tiên quyết mới (Source -> Target)."""
    await lock_course_graph(db, course_id)
    endpoints = (await db.scalars(select(Concept.id).where(Concept.course_id == course_id,
                                  Concept.id.in_([body.source_id, body.target_id])))).all()
    if set(endpoints) != {body.source_id, body.target_id}:
        raise HTTPException(400, "Hai khái niệm phải thuộc môn học này.")
    if body.source_id == body.target_id:
        raise HTTPException(status_code=400, detail="Không thể nối cạnh tiên quyết vào chính nó (tự chu trình).")

    # Check existing
    res = await db.execute(
        select(ConceptPrerequisite).where(
            ConceptPrerequisite.prerequisite_id == body.source_id,
            ConceptPrerequisite.target_id == body.target_id
        )
    )
    if res.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Quan hệ tiên quyết này đã tồn tại.")

    new_edge = ConceptPrerequisite(
        prerequisite_id=body.source_id,
        target_id=body.target_id,
        relationship_type=body.relationship_type or "DIRECT_PREREQUISITE",
        confidence_score=body.confidence_score or 1.0
    )
    db.add(new_edge)
    await validate_course_graph(db, course_id)
    await db.commit()
    await db.refresh(new_edge)
    return {
        "id": new_edge.id,
        "source": new_edge.prerequisite_id,
        "target": new_edge.target_id,
        "relationship_type": new_edge.relationship_type,
        "confidence_score": new_edge.confidence_score
    }


@router.delete("/{course_id}/prerequisites/{edge_id}", dependencies=[Depends(course_educator)], response_model=dict)
async def delete_prerequisite(
    course_id: str,
    edge_id: str,
    db: AsyncSession = Depends(get_db)
):
    """Giảng viên xóa một cạnh quan hệ tiên quyết."""
    res = await db.execute(
        select(ConceptPrerequisite).join(Concept, Concept.id == ConceptPrerequisite.prerequisite_id).where(ConceptPrerequisite.id == edge_id, Concept.course_id == course_id)
    )
    edge = res.scalar_one_or_none()
    if not edge:
        raise HTTPException(status_code=404, detail="Quan hệ tiên quyết không tồn tại.")

    await db.delete(edge)
    await db.commit()
    return {"message": "Đã xóa quan hệ tiên quyết.", "deleted_id": edge_id}


@router.get("/{course_id}/classroom-radar", dependencies=[Depends(course_educator)], response_model=dict)
async def get_classroom_radar(
    course_id: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Phân tích toàn diện lớp học (Classroom Knowledge Radar Heatmap):
    - Thống kê tỷ lệ học sinh hổng kiến thức tiên quyết (Gap)
    - Thống kê tỷ lệ học sinh suy giảm trí nhớ (Decay Risk)
    - Danh sách học viên và điểm trung bình
    """
    from app.engines.decay_engine import KnowledgeDecayEngine

    # Lấy concepts của khóa học
    c_res = await db.execute(select(Concept).where(Concept.course_id == course_id))
    concepts = c_res.scalars().all()
    concept_ids = [c.id for c in concepts]

    # Lấy sinh viên (role == 'student') thực tế đã ghi danh vào môn học này
    u_res = await db.execute(
        select(User)
        .join(CourseEnrollment, CourseEnrollment.user_id == User.id)
        .where(
            CourseEnrollment.course_id == course_id,
            CourseEnrollment.status == "active",
            User.role == "student"
        )
    )
    students = u_res.scalars().all()
    student_ids = [s.id for s in students]

    # Lấy learner states
    states_res = await db.execute(
        select(LearnerState).where(
            LearnerState.user_id.in_(student_ids),
            LearnerState.concept_id.in_(concept_ids)
        )
    ) if student_ids and concept_ids else None
    all_states = states_res.scalars().all() if states_res else []
    state_map = {}
    for st in all_states:
        state_map.setdefault(st.concept_id, {})[st.user_id] = st

    # Tổng hợp theo từng Concept
    concept_heatmaps = []
    for c in concepts:
        c_states = state_map.get(c.id, {})
        mastered_count = 0
        decay_count = 0
        gap_count = 0
        total_m = 0.0

        for s in students:
            st = c_states.get(s.id)
            if st:
                eff_m, ret, is_decay = KnowledgeDecayEngine.calculate_effective_mastery(
                    last_mastery=st.mastery_score,
                    last_studied_at=st.last_studied_at,
                    repetition_count=st.repetition_count
                )
                total_m += eff_m
                if is_decay:
                    decay_count += 1
                elif eff_m >= 0.70:
                    mastered_count += 1
                elif eff_m < 0.40:
                    gap_count += 1
            else:
                gap_count += 1

        avg_m = total_m / max(1, len(students))
        concept_heatmaps.append({
            "concept_id": c.id,
            "concept_name": c.name,
            "slug": c.slug,
            "avg_mastery": round(avg_m, 2),
            "mastered_students": mastered_count,
            "decay_risk_students": decay_count,
            "gap_students": gap_count,
            "need_review_rate": round((decay_count + gap_count) / max(1, len(students)), 2)
        })

    # Danh sách sinh viên
    student_profiles = []
    for s in students:
        s_states = [st for st in all_states if st.user_id == s.id]
        avg_score = sum(st.mastery_score for st in s_states) / max(1, len(s_states)) if s_states else 0.0
        student_profiles.append({
            "id": s.id,
            "full_name": s.full_name,
            "email": s.email,
            "concepts_practiced": len(s_states),
            "avg_mastery": round(avg_score, 2)
        })

    return {
        "course_id": course_id,
        "total_students": len(students),
        "total_concepts": len(concepts),
        "concept_heatmaps": concept_heatmaps,
        "students": student_profiles
    }


# =====================================================================
# COURSE STUDENT ENROLLMENT & ROSTER MANAGEMENT ENDPOINTS
# =====================================================================

@router.get("/{course_id}/students", dependencies=[Depends(course_educator)], response_model=List[CourseStudentResponse])
async def list_course_students(
    course_id: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Lấy danh sách các học viên thực tế đã ghi danh trong lớp học phần (Course Roster),
    kèm chỉ số phân tích tiến độ riêng cho môn học này.
    """
    c_res = await db.execute(select(Course).where(Course.id == course_id))
    if not c_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    enr_res = await db.execute(
        select(User, CourseEnrollment)
        .join(CourseEnrollment, CourseEnrollment.user_id == User.id)
        .where(CourseEnrollment.course_id == course_id, CourseEnrollment.status == "active")
        .order_by(CourseEnrollment.enrolled_at.desc())
    )
    enrolled_pairs = enr_res.all()
    if not enrolled_pairs:
        return []

    student_ids = [u.id for u, _ in enrolled_pairs]

    # Lấy concepts của khóa học này
    concepts_res = await db.execute(select(Concept.id).where(Concept.course_id == course_id))
    concept_ids = [cid for cid, in concepts_res.all()]

    # Lấy learner states của các sinh viên này đối với môn này
    user_state_map = {}
    if student_ids and concept_ids:
        states_res = await db.execute(
            select(LearnerState).where(
                LearnerState.user_id.in_(student_ids),
                LearnerState.concept_id.in_(concept_ids)
            )
        )
        for st in states_res.scalars().all():
            user_state_map.setdefault(st.user_id, []).append(st)

    from app.engines.decay_engine import KnowledgeDecayEngine
    results = []
    for u, enr in enrolled_pairs:
        states = user_state_map.get(u.id, [])
        practiced = len(states)
        avg_m = sum(st.mastery_score for st in states) / max(1, practiced) if practiced > 0 else 0.0

        decay_count = 0
        for st in states:
            _, _, is_decay = KnowledgeDecayEngine.calculate_effective_mastery(
                last_mastery=st.mastery_score,
                last_studied_at=st.last_studied_at,
                repetition_count=st.repetition_count
            )
            if is_decay:
                decay_count += 1

        results.append(
            CourseStudentResponse(
                id=u.id,
                email=u.email,
                full_name=u.full_name,
                role=u.role,
                enrolled_at=enr.enrolled_at.isoformat() if enr.enrolled_at else None,
                status=enr.status,
                concepts_practiced=practiced,
                avg_mastery=round(avg_m, 2),
                decay_warning_count=decay_count
            )
        )
    return results


@router.get("/{course_id}/available-students", dependencies=[Depends(course_educator)], response_model=List[dict])
async def list_available_students_for_course(
    course_id: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Lấy danh sách các học viên trong hệ thống chưa được ghi danh vào môn học này,
    phục vụ giao diện giảng viên chọn học viên đưa vào lớp.
    """
    c_res = await db.execute(select(Course).where(Course.id == course_id))
    if not c_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    enr_res = await db.execute(
        select(CourseEnrollment.user_id).where(
            CourseEnrollment.course_id == course_id,
            CourseEnrollment.status == "active"
        )
    )
    enrolled_ids = [uid for uid, in enr_res.all()]

    query = select(User).where(User.role == "student")
    if enrolled_ids:
        query = query.where(User.id.not_in(enrolled_ids))

    available_students = (await db.execute(query)).scalars().all()
    return [
        {
            "id": s.id,
            "email": s.email,
            "full_name": s.full_name,
            "created_at": s.created_at.isoformat() if s.created_at else None
        }
        for s in available_students
    ]


@router.post("/{course_id}/enroll", dependencies=[Depends(course_educator)], response_model=dict)
async def enroll_students_in_course(
    course_id: str,
    payload: EnrollStudentRequest,
    db: AsyncSession = Depends(get_db)
):
    """
    Ghi danh một hoặc nhiều học viên vào lớp học phần cụ thể.
    """
    c_res = await db.execute(select(Course).where(Course.id == course_id))
    course = c_res.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    user_ids_to_enroll = []
    if payload.user_ids:
        user_ids_to_enroll.extend(payload.user_ids)
    elif payload.user_id:
        user_ids_to_enroll.append(payload.user_id)
    elif payload.email:
        u_res = await db.execute(select(User).where(User.email == payload.email.strip()))
        u = u_res.scalar_one_or_none()
        if not u:
            raise HTTPException(status_code=404, detail=f"Không tìm thấy học viên với email {payload.email}")
        user_ids_to_enroll.append(u.id)

    if not user_ids_to_enroll:
        raise HTTPException(status_code=400, detail="Vui lòng cung cấp ít nhất một user_id hoặc email để ghi danh.")

    user_ids_to_enroll = set(user_ids_to_enroll)
    students = set(await db.scalars(select(User.id).where(User.id.in_(user_ids_to_enroll), User.role == "student")))
    if students != user_ids_to_enroll:
        raise HTTPException(400, "Danh sách ghi danh chỉ nhận tài khoản học viên.")
    enrolled_count = 0
    for uid in user_ids_to_enroll:
        existing = await db.execute(
            select(CourseEnrollment).where(
                CourseEnrollment.course_id == course_id,
                CourseEnrollment.user_id == uid
            )
        )
        enr = existing.scalar_one_or_none()
        if enr:
            if enr.status != "active":
                enr.status = "active"
                enrolled_count += 1
        else:
            new_enr = CourseEnrollment(
                course_id=course_id,
                user_id=uid,
                status="active"
            )
            db.add(new_enr)
            enrolled_count += 1

    await db.commit()
    return {
        "success": True,
        "enrolled_count": enrolled_count,
        "message": f"Đã ghi danh thành công {enrolled_count} học viên vào lớp '{course.title}'."
    }


@router.delete("/{course_id}/students/{user_id}", dependencies=[Depends(course_educator)], response_model=dict)
async def unenroll_student_from_course(
    course_id: str,
    user_id: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Rút học viên khỏi lớp học phần (Unenroll).
    Tài khoản học viên vẫn được giữ nguyên vẹn trong hệ thống.
    """
    c_res = await db.execute(select(Course).where(Course.id == course_id))
    course = c_res.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    u_res = await db.execute(select(User).where(User.id == user_id))
    user = u_res.scalar_one_or_none()

    # Xóa bản ghi ghi danh một cách an toàn và idempotent
    delete_stmt = delete(CourseEnrollment).where(
        CourseEnrollment.course_id == course_id,
        CourseEnrollment.user_id == user_id
    )
    await db.execute(delete_stmt)
    await db.commit()
    name = user.full_name if user else user_id
    return {
        "success": True,
        "message": f"Đã rút học viên '{name}' khỏi lớp '{course.title}'."
    }


# =====================================================================
# QUESTION MANAGEMENT & AI QUIZ GENERATOR ENDPOINTS
# =====================================================================

class QuestionCreateRequest(BaseModel):
    question_text: str
    options: List[str]
    correct_answer: str
    explanation: str
    difficulty: Optional[float] = 0.5


@router.get("/{course_id}/concepts/{concept_id}/questions-manage", dependencies=[Depends(course_educator)], response_model=List[dict])
async def list_concept_questions_manage(
    course_id: str,
    concept_id: str,
    db: AsyncSession = Depends(get_db)
):
    """
    Lấy danh sách câu hỏi đầy đủ (gồm options, đáp án đúng và lời giải sư phạm)
    của một Concept để Giảng viên/Admin quản lý và biên tập.
    """
    res = await db.execute(
        select(Question).join(Concept).where(Question.concept_id == concept_id, Concept.course_id == course_id).order_by(Question.created_at.desc())
    )
    questions = res.scalars().all()
    return [
        {
            "id": q.id,
            "concept_id": q.concept_id,
            "question_text": q.question_text,
            "question_type": q.question_type,
            "options": q.options,
            "correct_answer": q.correct_answer,
            "explanation": q.explanation,
            "difficulty": q.difficulty,
            "created_at": q.created_at.isoformat() if q.created_at else None
        }
        for q in questions
    ]


@router.post("/{course_id}/concepts/{concept_id}/questions", dependencies=[Depends(course_educator)], response_model=dict, status_code=status.HTTP_201_CREATED)
async def create_concept_question(
    course_id: str,
    concept_id: str,
    body: QuestionCreateRequest,
    db: AsyncSession = Depends(get_db)
):
    """Giảng viên tự tạo một câu hỏi trắc nghiệm thủ công cho một Concept."""
    c_res = await db.execute(
        select(Concept).where(Concept.id == concept_id, Concept.course_id == course_id)
    )
    if not c_res.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    if not body.options or len(body.options) < 2:
        raise HTTPException(status_code=400, detail="Câu hỏi phải có ít nhất 2 phương án lựa chọn.")

    q = Question(
        concept_id=concept_id,
        question_text=body.question_text.strip(),
        question_type="MULTIPLE_CHOICE",
        options=body.options,
        correct_answer=body.correct_answer.strip(),
        explanation=body.explanation.strip(),
        difficulty=body.difficulty if body.difficulty is not None else 0.5
    )
    db.add(q)
    await db.commit()
    await db.refresh(q)
    return {
        "id": q.id,
        "concept_id": q.concept_id,
        "question_text": q.question_text,
        "options": q.options,
        "correct_answer": q.correct_answer,
        "explanation": q.explanation,
        "difficulty": q.difficulty
    }


@router.delete("/{course_id}/questions/{question_id}", dependencies=[Depends(course_educator)], response_model=dict)
async def delete_question(
    course_id: str,
    question_id: str,
    db: AsyncSession = Depends(get_db)
):
    """Giảng viên xóa một câu hỏi khỏi ngân hàng câu hỏi môn học."""
    res = await db.execute(select(Question).join(Concept).where(Question.id == question_id, Concept.course_id == course_id))
    q = res.scalar_one_or_none()
    if not q:
        raise HTTPException(status_code=404, detail="Câu hỏi không tồn tại.")

    await db.delete(q)
    await db.commit()
    return {"message": "Đã xóa câu hỏi thành công.", "deleted_id": question_id}


@router.post("/{course_id}/concepts/{concept_id}/generate-questions", dependencies=[Depends(course_educator)], response_model=dict)
async def generate_ai_questions_for_concept(
    course_id: str,
    concept_id: str,
    count: Optional[int] = 3,
    db: AsyncSession = Depends(get_db)
):
    """
    AI Quiz Generator: Tự động trích xuất kiến thức từ Khái niệm và Tài liệu bài giảng
    để sinh 3-5 câu hỏi trắc nghiệm chất lượng cao, kèm phương án nhiễu mô phỏng ngộ nhận.
    """
    c_res = await db.execute(
        select(Concept).where(Concept.id == concept_id, Concept.course_id == course_id)
    )
    concept = c_res.scalar_one_or_none()
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không tồn tại.")

    course_res = await db.execute(select(Course).where(Course.id == course_id))
    course = course_res.scalar_one_or_none()
    course_title = course.title if course else "Khóa học"

    # Lấy trích đoạn PDF liên quan nhất đến từng trang của khái niệm thay vì cắt đầu tệp
    doc_res = await db.execute(
        select(Document).where(Document.course_id == course_id, Document.status == "completed")
    )
    docs = doc_res.scalars().all()
    passages = await find_concept_passages_async(concept.name, concept.description or "", docs, limit=3)
    combined_docs = "\n\n".join([p.excerpt for p in passages]) if passages else "\n\n".join(
        [d.extracted_text for d in docs if d.extracted_text]
    )

    # Kích hoạt QuizGeneratorEngine
    generated_raw = await QuizGeneratorEngine.generate_questions(
        concept_name=concept.name,
        concept_description=concept.description or "",
        course_title=course_title,
        document_context=combined_docs,
        count=count or 3,
        passages=passages,
    )

    created_questions = []
    for gq in generated_raw:
        new_q = Question(
            concept_id=concept_id,
            question_text=gq["question_text"],
            question_type="MULTIPLE_CHOICE",
            options=gq["options"],
            correct_answer=gq["correct_answer"],
            explanation=gq["explanation"],
            difficulty=gq["difficulty"]
        )
        db.add(new_q)
        await db.flush()
        created_questions.append({
            "id": new_q.id,
            "question_text": new_q.question_text,
            "options": new_q.options,
            "correct_answer": new_q.correct_answer,
            "explanation": new_q.explanation,
            "difficulty": new_q.difficulty
        })

    await db.commit()

    return {
        "message": f"AI đã sinh thành công {len(created_questions)} câu hỏi trắc nghiệm mới cho '{concept.name}'.",
        "concept_id": concept_id,
        "concept_name": concept.name,
        "generated_count": len(created_questions),
        "questions": created_questions
    }


class FlashcardGenerateRequest(BaseModel):
    concept_id: Optional[str] = None
    count_per_concept: Optional[int] = 3
    replace_seeds: bool = False


class FlashcardCreateRequest(BaseModel):
    concept_id: str
    category: Optional[str] = "DEFINITION"
    front_title: str
    back_definition: str
    analogy: Optional[str] = None
    pitfall: Optional[str] = None
    importance: Optional[int] = 4


class FlashcardReviewRequest(BaseModel):
    rating: Literal["hard", "good", "easy"]


def _serialize_flashcard(
    card: Flashcard,
    concept_map: dict,
    progress_map: dict,
    state_map: dict,
    now: datetime,
) -> dict:
    c_obj = concept_map.get(card.concept_id)
    prog = progress_map.get(card.id)
    st = state_map.get(card.concept_id)
    next_rev = prog.next_review_at if prog else None
    if next_rev and next_rev.tzinfo is None:
        next_rev = next_rev.replace(tzinfo=timezone.utc)
    due_now = True if next_rev is None else (next_rev <= now)
    return {
        "id": card.id,
        "course_id": card.course_id,
        "concept_id": card.concept_id,
        "concept_name": c_obj.name if c_obj else "Khái niệm",
        "concept_code": f"C-{list(concept_map.keys()).index(card.concept_id) + 1}" if card.concept_id in concept_map else "C",
        "source_type": card.source_type,
        "category": card.category,
        "front_title": card.front_title,
        "back_definition": card.back_definition,
        "analogy": card.analogy,
        "pitfall": card.pitfall,
        "importance": card.importance,
        "source_document_id": card.source_document_id,
        "source_filename": card.source_filename,
        "source_page": card.source_page,
        "source_excerpt": card.source_excerpt,
        "mastery": round(st.mastery_score, 3) if st else 0.1,
        "interval_days": prog.interval_days if prog else 0,
        "repetitions": prog.repetitions if prog else 0,
        "ease_factor": round(prog.ease_factor, 2) if prog else 2.5,
        "last_rating": prog.last_rating if prog else None,
        "next_review_at": next_rev.isoformat() if next_rev else None,
        "due_now": due_now,
        "isCustom": card.source_type in ("manual", "ai"),
    }


@router.get("/{course_id}/flashcards", response_model=List[dict])
async def list_course_flashcards(
    course_id: str,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Lấy toàn bộ thẻ ghi nhớ đã lưu trong CSDL của học phần, kèm tiến độ SRS SM-2 của học viên."""
    await check_course(db, actor, course_id)
    course = await db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    concepts = (await db.scalars(
        select(Concept).where(Concept.course_id == course_id).order_by(Concept.created_at, Concept.name)
    )).all()
    concept_map = {c.id: c for c in concepts}

    cards = (await db.scalars(
        select(Flashcard).where(Flashcard.course_id == course_id).order_by(Flashcard.created_at.desc())
    )).all()

    # Nếu khóa học mới có concept nhưng chưa có thẻ nào, hoặc chỉ còn thẻ seed tiếng Anh cũ chưa ôn,
    # tự động tạo/làm sạch sang bộ thẻ tiếng Việt dùng Gemini (hoặc heuristic sạch khi offline).
    should_seed = not cards and bool(concepts)
    stale_seed_ids = [
        fc.id for fc in cards if FlashcardGeneratorEngine.needs_vietnamese_cleanup(fc)
    ]
    if should_seed or stale_seed_ids:
        docs = (await db.scalars(
            select(Document).where(Document.course_id == course_id, Document.status == "completed")
        )).all()
        if should_seed:
            target_concepts = list(concepts[:10])
            sem = asyncio.Semaphore(3)

            async def _build_starter(c_obj):
                async with sem:
                    passages = await find_concept_passages_async(c_obj.name, c_obj.description or "", docs, limit=3)
                    combined = "\n\n".join(p.excerpt for p in passages) if passages else None
                    if settings.GEMINI_API_KEY:
                        generated = await FlashcardGeneratorEngine.generate_flashcards(
                            concept_name=c_obj.name,
                            concept_description=c_obj.description or "",
                            course_title=course.title,
                            document_context=combined,
                            count=2,
                            passages=passages,
                        )
                    else:
                        generated = FlashcardGeneratorEngine._generate_with_heuristic(
                            concept_name=c_obj.name,
                            concept_description=c_obj.description or "",
                            course_title=course.title,
                            count=2,
                            passages=passages,
                        )
                    return c_obj.id, generated

            built_batches = await asyncio.gather(*(_build_starter(c) for c in target_concepts))
            created_cards = []
            for c_id, starter in built_batches:
                for item in starter:
                    fc = Flashcard(
                        course_id=course_id,
                        concept_id=c_id,
                        created_by=None,
                        source_type="seed",
                        category=item["category"],
                        front_title=item["front_title"],
                        back_definition=item["back_definition"],
                        analogy=item.get("analogy"),
                        pitfall=item.get("pitfall"),
                        importance=item.get("importance", 4),
                        source_document_id=item.get("source_document_id"),
                        source_filename=item.get("source_filename"),
                        source_page=item.get("source_page"),
                        source_excerpt=item.get("source_excerpt"),
                    )
                    db.add(fc)
                    created_cards.append(fc)
            await db.commit()
            for fc in created_cards:
                await db.refresh(fc)
            cards = created_cards
        elif stale_seed_ids:
            # Chỉ tự dọn các thẻ seed cũ chưa từng có tiến độ ôn tập của học viên để tránh mất lịch SM-2
            studied_ids = set(
                (await db.scalars(
                    select(FlashcardProgress.flashcard_id).where(FlashcardProgress.flashcard_id.in_(stale_seed_ids))
                )).all()
            )
            removable = [fc for fc in cards if fc.id in stale_seed_ids and fc.id not in studied_ids]
            if removable:
                affected_cids = list(dict.fromkeys(fc.concept_id for fc in removable if fc.concept_id in concept_map))
                for old_fc in removable:
                    await db.delete(old_fc)
                sem = asyncio.Semaphore(3)

                async def _rebuild_seed(c_obj):
                    async with sem:
                        passages = await find_concept_passages_async(c_obj.name, c_obj.description or "", docs, limit=3)
                        combined = "\n\n".join(p.excerpt for p in passages) if passages else None
                        generated = await FlashcardGeneratorEngine.generate_flashcards(
                            concept_name=c_obj.name,
                            concept_description=c_obj.description or "",
                            course_title=course.title,
                            document_context=combined,
                            count=2,
                            passages=passages,
                        )
                        return c_obj.id, generated

                rebuilt = await asyncio.gather(*(_rebuild_seed(concept_map[cid]) for cid in affected_cids[:10]))
                new_fcs = []
                for cid, items in rebuilt:
                    for item in items:
                        nfc = Flashcard(
                            course_id=course_id,
                            concept_id=cid,
                            created_by=None,
                            source_type="seed",
                            category=item["category"],
                            front_title=item["front_title"],
                            back_definition=item["back_definition"],
                            analogy=item.get("analogy"),
                            pitfall=item.get("pitfall"),
                            importance=item.get("importance", 4),
                            source_document_id=item.get("source_document_id"),
                            source_filename=item.get("source_filename"),
                            source_page=item.get("source_page"),
                            source_excerpt=item.get("source_excerpt"),
                        )
                        db.add(nfc)
                        new_fcs.append(nfc)
                await db.commit()
                cards = [fc for fc in cards if fc not in removable] + new_fcs
                for nfc in new_fcs:
                    await db.refresh(nfc)
    elif cards and concepts and any(not c.source_excerpt for c in cards):
        docs = (await db.scalars(
            select(Document).where(Document.course_id == course_id, Document.status == "completed")
        )).all()
        if docs:
            passages_by_concept = {}
            dirty = False
            for fc in cards:
                if fc.source_excerpt or fc.concept_id not in concept_map:
                    continue
                if fc.concept_id not in passages_by_concept:
                    c_obj = concept_map[fc.concept_id]
                    passages_by_concept[fc.concept_id] = await find_concept_passages_async(
                        c_obj.name, c_obj.description or "", docs, limit=2
                    )
                passages = passages_by_concept[fc.concept_id]
                if passages:
                    matched_p = passages[0]
                    fc.source_excerpt = FlashcardGeneratorEngine._clip_excerpt(matched_p.excerpt, 650)
                    if not fc.source_document_id:
                        fc.source_document_id = matched_p.document_id
                        fc.source_filename = matched_p.filename
                        fc.source_page = matched_p.page
                    dirty = True
            if dirty:
                await db.commit()

    card_ids = [fc.id for fc in cards]
    progress_map = {}
    if card_ids:
        progs = (await db.scalars(
            select(FlashcardProgress).where(
                FlashcardProgress.user_id == actor.id,
                FlashcardProgress.flashcard_id.in_(card_ids)
            )
        )).all()
        progress_map = {p.flashcard_id: p for p in progs}

    concept_ids = list(concept_map.keys())
    state_map = {}
    if concept_ids:
        states = (await db.scalars(
            select(LearnerState).where(
                LearnerState.user_id == actor.id,
                LearnerState.concept_id.in_(concept_ids)
            )
        )).all()
        state_map = {s.concept_id: s for s in states}

    now = datetime.now(timezone.utc)
    return [_serialize_flashcard(fc, concept_map, progress_map, state_map, now) for fc in cards]


@router.post("/{course_id}/flashcards", response_model=dict, status_code=status.HTTP_201_CREATED)
async def create_flashcard(
    course_id: str,
    payload: FlashcardCreateRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Tạo một thẻ flashcard thủ công và lưu bền vững vào cơ sở dữ liệu."""
    await check_course(db, actor, course_id)
    concept = await db.scalar(
        select(Concept).where(Concept.id == payload.concept_id, Concept.course_id == course_id)
    )
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không thuộc khóa học này.")

    fc = Flashcard(
        course_id=course_id,
        concept_id=concept.id,
        created_by=actor.id,
        source_type="manual",
        category=(payload.category or "DEFINITION").upper(),
        front_title=payload.front_title.strip(),
        back_definition=payload.back_definition.strip(),
        analogy=payload.analogy.strip() if payload.analogy else None,
        pitfall=payload.pitfall.strip() if payload.pitfall else None,
        importance=max(1, min(5, int(payload.importance or 4))),
    )
    db.add(fc)
    await db.commit()
    await db.refresh(fc)

    concepts = (await db.scalars(
        select(Concept).where(Concept.course_id == course_id).order_by(Concept.created_at, Concept.name)
    )).all()
    concept_map = {c.id: c for c in concepts}
    return _serialize_flashcard(fc, concept_map, {}, {}, datetime.now(timezone.utc))


@router.delete("/{course_id}/flashcards/{card_id}", response_model=dict)
async def delete_flashcard(
    course_id: str,
    card_id: str,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Xóa một thẻ flashcard khỏi cơ sở dữ liệu."""
    await check_course(db, actor, course_id)
    fc = await db.scalar(
        select(Flashcard).where(Flashcard.id == card_id, Flashcard.course_id == course_id)
    )
    if not fc:
        raise HTTPException(status_code=404, detail="Không tìm thấy thẻ flashcard.")
    await db.delete(fc)
    await db.commit()
    return {"success": True, "deleted_id": card_id}


@router.post("/{course_id}/flashcards/{card_id}/review", response_model=dict)
async def review_flashcard(
    course_id: str,
    card_id: str,
    payload: FlashcardReviewRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Ghi nhận đánh giá SM-2 cho từng thẻ flashcard và đồng bộ BKT Mastery."""
    await check_course(db, actor, course_id)
    fc = await db.scalar(
        select(Flashcard).where(Flashcard.id == card_id, Flashcard.course_id == course_id)
    )
    if not fc:
        raise HTTPException(status_code=404, detail="Không tìm thấy thẻ flashcard.")

    now = datetime.now(timezone.utc)
    prog = await db.scalar(
        select(FlashcardProgress).where(
            FlashcardProgress.flashcard_id == card_id,
            FlashcardProgress.user_id == actor.id
        )
    )
    if not prog:
        prog = FlashcardProgress(
            flashcard_id=card_id,
            user_id=actor.id,
            ease_factor=2.5,
            interval_days=0,
            repetitions=0,
        )
        db.add(prog)

    rating = payload.rating
    if rating == "hard":
        prog.repetitions = 0
        prog.interval_days = 1
        prog.ease_factor = max(1.3, prog.ease_factor - 0.2)
    elif rating == "good":
        prog.repetitions += 1
        prog.interval_days = 3 if prog.repetitions == 1 else max(3, round(prog.interval_days * prog.ease_factor))
    else:  # easy
        prog.repetitions += 1
        prog.ease_factor = min(3.0, prog.ease_factor + 0.15)
        prog.interval_days = 7 if prog.repetitions == 1 else max(7, round(prog.interval_days * prog.ease_factor * 1.3))

    prog.last_rating = rating
    prog.last_reviewed_at = now
    prog.next_review_at = now + timedelta(days=prog.interval_days)

    # Cập nhật BKT Mastery & ghi nhận Evidence
    is_correct = rating != "hard"
    learner_state = await db.scalar(
        select(LearnerState).where(
            LearnerState.user_id == actor.id,
            LearnerState.concept_id == fc.concept_id
        )
    )
    prior_mastery = learner_state.mastery_score if learner_state else 0.1
    new_mastery, delta = BKTEngine.update_mastery(prior_mastery, is_correct)
    if not learner_state:
        learner_state = LearnerState(
            user_id=actor.id,
            concept_id=fc.concept_id,
            mastery_score=new_mastery,
            stability=float(prog.interval_days),
            repetition_count=1,
            last_studied_at=now,
        )
        db.add(learner_state)
    else:
        learner_state.mastery_score = new_mastery
        learner_state.repetition_count += 1
        learner_state.last_studied_at = now
        learner_state.stability = round(max(learner_state.stability, float(prog.interval_days)), 2)

    ev = Evidence(
        user_id=actor.id,
        concept_id=fc.concept_id,
        is_correct=is_correct,
        user_response=f"Ôn thẻ ghi nhớ ({rating}): {fc.front_title[:120]}",
        response_time_seconds=None,
        error_type="NONE" if is_correct else "RECALL_GAP",
        ai_feedback=f"Lịch ôn lại tiếp theo sau {prog.interval_days} ngày.",
    )
    ev.observation = MasteryObservation(before=prior_mastery, after=new_mastery, activity="Thẻ ghi nhớ")
    db.add(ev)
    await db.commit()

    return {
        "success": True,
        "flashcard_id": card_id,
        "rating": rating,
        "interval_days": prog.interval_days,
        "repetitions": prog.repetitions,
        "next_review_at": prog.next_review_at.isoformat(),
        "new_mastery": new_mastery,
        "delta_boost": delta,
    }


@router.post("/{course_id}/flashcards/generate-ai", response_model=dict)
async def generate_ai_flashcards(
    course_id: str,
    payload: Optional[FlashcardGenerateRequest] = None,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """
    AI Flashcard Generator:
    Trích xuất từng trang tài liệu PDF liên quan đến từng khái niệm, sinh thẻ Flashcards bám sát giáo trình
    và lưu bền vững vào cơ sở dữ liệu kèm trích dẫn trang gốc.
    """
    await check_course(db, actor, course_id)
    course_res = await db.execute(select(Course).where(Course.id == course_id))
    course = course_res.scalar_one_or_none()
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    # Lấy tài liệu bài giảng hoàn chỉnh để truy xuất từng trang theo khái niệm
    doc_res = await db.execute(
        select(Document).where(Document.course_id == course_id, Document.status == "completed")
    )
    docs = doc_res.scalars().all()

    req_concept_id = payload.concept_id if payload else None
    count_per_concept = payload.count_per_concept if payload and payload.count_per_concept else 3
    replace_seeds = bool(payload.replace_seeds) if payload else False

    all_concepts = (await db.scalars(
        select(Concept).where(Concept.course_id == course_id).order_by(Concept.created_at, Concept.name)
    )).all()
    concept_map = {c.id: c for c in all_concepts}

    if req_concept_id:
        target = concept_map.get(req_concept_id)
        if not target:
            raise HTTPException(status_code=404, detail="Khái niệm được yêu cầu không tồn tại.")
        concepts = [target]
    else:
        concepts = all_concepts

    sem = asyncio.Semaphore(3)

    async def _gen_for_concept(c_obj):
        async with sem:
            passages = await find_concept_passages_async(c_obj.name, c_obj.description or "", docs, limit=3)
            combined_docs = "\n\n".join([p.excerpt for p in passages]) if passages else ""
            cards = await FlashcardGeneratorEngine.generate_flashcards(
                concept_name=c_obj.name,
                concept_description=c_obj.description or "",
                course_title=course.title,
                document_context=combined_docs,
                count=count_per_concept,
                passages=passages,
            )
            return c_obj.id, cards

    generated_batches = await asyncio.gather(*(_gen_for_concept(c) for c in concepts))
    created_records = []
    for cid, cards in generated_batches:
        for card in cards:
            fc = Flashcard(
                course_id=course_id,
                concept_id=cid,
                created_by=actor.id,
                source_type="ai",
                category=card.get("category", "DEFINITION"),
                front_title=card["front_title"],
                back_definition=card["back_definition"],
                analogy=card.get("analogy"),
                pitfall=card.get("pitfall"),
                importance=card.get("importance", 4),
                source_document_id=card.get("source_document_id"),
                source_filename=card.get("source_filename"),
                source_page=card.get("source_page"),
                source_excerpt=card.get("source_excerpt"),
            )
            db.add(fc)
            created_records.append(fc)

    if replace_seeds and created_records:
        target_ids = [c.id for c in concepts]
        old_seeds = (await db.scalars(
            select(Flashcard).where(
                Flashcard.course_id == course_id,
                Flashcard.concept_id.in_(target_ids),
                Flashcard.source_type == "seed",
            )
        )).all()
        for old_fc in old_seeds:
            await db.delete(old_fc)

    await db.commit()
    for fc in created_records:
        await db.refresh(fc)

    now = datetime.now(timezone.utc)
    serialized = [_serialize_flashcard(fc, concept_map, {}, {}, now) for fc in created_records]

    return {
        "message": f"Đã trích xuất và lưu {len(serialized)} thẻ Flashcards mới bám sát tài liệu.",
        "course_id": course_id,
        "total_generated": len(serialized),
        "flashcards": serialized
    }




@router.get("/{course_id}/documents/{doc_id}/pdf")
async def document_pdf(course_id: str, doc_id: str, actor: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    await check_course(db, actor, course_id)
    doc = await db.get(Document, doc_id)
    if not doc or doc.course_id != course_id:
        raise HTTPException(404, "Không tìm thấy tài liệu.")
    path = pdf_path(doc.file_path)
    if path.is_file():
        return FileResponse(path, media_type="application/pdf")
    pdf_bytes = await db.scalar(select(Document.file_data).where(Document.id == doc_id))
    if pdf_bytes:
        return Response(content=bytes(pdf_bytes), media_type="application/pdf")
    raise HTTPException(404, "Tệp PDF gốc chưa có trên máy chủ.")


# =====================================================================
# ARXIV:2503.11733 TEACHING ASSISTANCE AGENTS & ARCHITECTURE TELEMETRY
# =====================================================================

@router.post(
    "/{course_id}/classroom-simulation",
    dependencies=[Depends(course_educator)],
    response_model=ClassroomSimulationResponse,
)
async def simulate_classroom_for_concept(
    course_id: str,
    payload: ClassroomSimulationRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    § 3.1.1 Classroom Simulation (CGMI / Classroom Simulacra):
    Giảng viên chạy thử bài giảng/kịch bản dạy trước 3 persona nhận thức học sinh và 1 Giám sát viên Sư phạm,
    đồng bộ với thống kê năng lực thực của lớp và trích đoạn PDF môn học.
    """
    from app.engines.decay_engine import KnowledgeDecayEngine

    course = await db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    concept = await db.scalar(
        select(Concept).where(Concept.id == payload.concept_id, Concept.course_id == course_id)
    )
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không thuộc khóa học này.")

    p_ids = list((await db.scalars(
        select(ConceptPrerequisite.prerequisite_id).where(ConceptPrerequisite.target_id == concept.id)
    )).all())
    prereq_names = []
    if p_ids:
        prereq_names = list((await db.scalars(
            select(Concept.name).where(Concept.id.in_(p_ids), Concept.course_id == course_id)
        )).all())

    docs = list((await db.scalars(
        select(Document).where(Document.course_id == course_id, Document.status == "completed")
    )).all())
    passages = await find_concept_passages_async(concept.name, concept.description or "", docs, limit=3)

    # Thống kê thực tế của lớp cho concept này
    enrolled_student_ids = list((await db.scalars(
        select(User.id)
        .join(CourseEnrollment, CourseEnrollment.user_id == User.id)
        .where(
            CourseEnrollment.course_id == course_id,
            CourseEnrollment.status == "active",
            User.role == "student",
        )
    )).all())

    mastered_cnt = 0
    decay_cnt = 0
    gap_cnt = 0
    if enrolled_student_ids:
        states = list((await db.scalars(
            select(LearnerState).where(
                LearnerState.concept_id == concept.id,
                LearnerState.user_id.in_(enrolled_student_ids),
            )
        )).all())
        state_by_uid = {s.user_id: s for s in states}
        for uid in enrolled_student_ids:
            st = state_by_uid.get(uid)
            if not st:
                gap_cnt += 1
                continue
            eff_m, _, is_decay = KnowledgeDecayEngine.calculate_effective_mastery(
                st.mastery_score, st.last_studied_at, st.repetition_count
            )
            if is_decay:
                decay_cnt += 1
            elif eff_m >= 0.70:
                mastered_cnt += 1
            elif eff_m < 0.45:
                gap_cnt += 1

    telemetry = {
        "total_students": len(enrolled_student_ids),
        "mastered_students": mastered_cnt,
        "decay_risk_students": decay_cnt,
        "gap_students": gap_cnt,
    }

    return await ClassroomSimulationEngine.run_simulation(
        course_id=course.id,
        course_title=course.title,
        concept_id=concept.id,
        concept_name=concept.name,
        concept_description=concept.description or "",
        prerequisite_names=prereq_names,
        lesson_draft=payload.lesson_draft or "",
        teaching_goal=payload.teaching_goal or "",
        passages=passages,
        class_telemetry=telemetry,
    )


@router.post(
    "/{course_id}/agent-feedback",
    dependencies=[Depends(course_educator)],
    response_model=TwoAgentFeedbackResponse,
)
async def generate_two_agent_formative_feedback(
    course_id: str,
    payload: TwoAgentFeedbackRequest,
    db: AsyncSession = Depends(get_db),
):
    """
    § 3.1.2 & § 5.2 Two-Agent Feedback Comment Generation (Generator + Critic/Verifier):
    Hỗ trợ giảng viên chấm & viết nhận xét định hình cho bài tự luận/giải thích của học viên,
    chống khen sáo rỗng (over-praise) và neo dẫn chứng trực tiếp vào tài liệu PDF gốc.
    """
    course = await db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    concept = await db.scalar(
        select(Concept).where(Concept.id == payload.concept_id, Concept.course_id == course_id)
    )
    if not concept:
        raise HTTPException(status_code=404, detail="Khái niệm không thuộc khóa học này.")

    p_ids = list((await db.scalars(
        select(ConceptPrerequisite.prerequisite_id).where(ConceptPrerequisite.target_id == concept.id)
    )).all())
    prereq_names = []
    if p_ids:
        prereq_names = list((await db.scalars(
            select(Concept.name).where(Concept.id.in_(p_ids), Concept.course_id == course_id)
        )).all())

    docs = list((await db.scalars(
        select(Document).where(Document.course_id == course_id, Document.status == "completed")
    )).all())
    passages = await find_concept_passages_async(concept.name, concept.description or "", docs, limit=3)

    return await TwoAgentFeedbackEngine.generate_assignment_feedback(
        course_id=course.id,
        course_title=course.title,
        concept_id=concept.id,
        concept_name=concept.name,
        concept_description=concept.description or "",
        prerequisite_names=prereq_names,
        assignment_prompt=payload.assignment_prompt,
        student_submission=payload.student_submission,
        rubric_focus=payload.rubric_focus or "",
        passages=passages,
    )


@router.get("/{course_id}/agent-architecture", response_model=dict)
async def get_course_agent_architecture_telemetry(
    course_id: str,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db),
):
    """
    Bản đồ đối chiếu trực tiếp kiến trúc vận hành thực tế của khóa học với khung nghiên cứu
    'LLM Agents for Education: Advances and Applications' (Chu et al., arXiv:2503.11733, Findings of EMNLP).
    """
    import re as _re
    from sqlalchemy import func
    from app.core.config import settings

    await check_course(db, actor, course_id)
    course = await db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="Khóa học không tồn tại.")

    docs = list((await db.scalars(
        select(Document).where(Document.course_id == course_id, Document.status == "completed")
    )).all())
    indexed_pages = 0
    for d in docs:
        pages_found = _re.findall(r"(?m)^--- Trang (\d+) ---", d.extracted_text or "")
        indexed_pages += max(1, len(pages_found)) if (d.extracted_text or "").strip() else 0

    concept_ids = list((await db.scalars(
        select(Concept.id).where(Concept.course_id == course_id)
    )).all())
    concepts_cnt = len(concept_ids)

    edges_cnt = 0
    questions_cnt = 0
    evidences_cnt = 0
    learner_states_cnt = 0
    if concept_ids:
        edges_cnt = int((await db.scalar(
            select(func.count(ConceptPrerequisite.id)).where(ConceptPrerequisite.target_id.in_(concept_ids))
        )) or 0)
        questions_cnt = int((await db.scalar(
            select(func.count(Question.id)).where(Question.concept_id.in_(concept_ids))
        )) or 0)
        evidences_cnt = int((await db.scalar(
            select(func.count(Evidence.id)).where(Evidence.concept_id.in_(concept_ids))
        )) or 0)
        learner_states_cnt = int((await db.scalar(
            select(func.count(LearnerState.id)).where(LearnerState.concept_id.in_(concept_ids))
        )) or 0)

    flashcards_cnt = int((await db.scalar(
        select(func.count(Flashcard.id)).where(Flashcard.course_id == course_id)
    )) or 0)

    students_cnt = int((await db.scalar(
        select(func.count(CourseEnrollment.id)).where(
            CourseEnrollment.course_id == course_id,
            CourseEnrollment.status == "active",
        )
    )) or 0)

    return {
        "course_id": course.id,
        "course_title": course.title,
        "course_code": course.code,
        "paper_reference": {
            "arxiv_id": "2503.11733",
            "title": "LLM Agents for Education: Advances and Applications",
            "venue": "Findings of EMNLP",
            "authors": "Zhendong Chu, Shen Wang, Jian Xie, Philip S. Yu, Qingsong Wen et al.",
            "url": "https://arxiv.org/abs/2503.11733",
        },
        "live_telemetry": {
            "documents_count": len(docs),
            "indexed_pages_count": indexed_pages,
            "concepts_count": concepts_cnt,
            "prerequisite_edges_count": edges_cnt,
            "questions_count": questions_cnt,
            "flashcards_count": flashcards_cnt,
            "enrolled_students_count": students_cnt,
            "learner_states_count": learner_states_cnt,
            "evidence_logs_count": evidences_cnt,
            "llm_online": bool(settings.GEMINI_API_KEY),
            "model_name": settings.GEMINI_MODEL,
        },
        "core_agent_modules": [
            {
                "section": "§ 2 · Memory Module",
                "title": "Trí nhớ Ngắn hạn & Dài hạn Có Cấu trúc",
                "implementation": "Lưu ngữ cảnh hội thoại theo chủ đề (Short-term) kết hợp hồ sơ năng lực BKT, độ bền trí nhớ Ebbinghaus, lịch ôn SM-2 và chuỗi bằng chứng Evidence (Long-term).",
                "live_metric": f"{learner_states_cnt} hồ sơ trạng thái · {evidences_cnt} bằng chứng tương tác",
            },
            {
                "section": "§ 2 & § 4.3.2 · Tool-Use Module",
                "title": "Tích hợp Công cụ Truy xuất, Toán học & Sandbox Thực thi",
                "implementation": "Truy xuất đoạn trích PDF tới từng trang, kiểm định DAG không chu trình bằng NetworkX, mô hình xác suất BKT/Decay và môi trường chạy Python WebAssembly (Pyodide).",
                "live_metric": f"{len(docs)} giáo trình ({indexed_pages} trang) · {concepts_cnt} đỉnh DAG",
            },
            {
                "section": "§ 2 & § 3.1.3 · Planning Module",
                "title": "Hoạch định Lộ trình Đa mục tiêu & Thích ứng Chiến lược",
                "implementation": "Tối ưu hóa hành động tiếp theo theo quỹ thời gian (15–60 phút), cân bằng 4 mục tiêu: vá lỗ hổng tiên quyết, chống quên Ebbinghaus, luyện vận dụng và mở bài mới kèm giải thích tường minh.",
                "live_metric": f"{edges_cnt} quan hệ tiên quyết dẫn đường",
            },
        ],
        "pedagogical_agents": {
            "teaching_assistance": [
                {
                    "section": "§ 3.1.1 · Classroom Simulation (CS)",
                    "name": "Mô phỏng Lớp học Đa Persona & Giám sát Sư phạm",
                    "mechanism": "Mô phỏng 3 nhóm nhận thức (Hổng tiên quyết, Học bề mặt/Ngộ nhận, Phản biện) kết hợp Supervisor Agent dự báo điểm nghẽn và gợi ý chỉnh giáo án trước giờ dạy.",
                },
                {
                    "section": "§ 3.1.2 · Feedback Comment Generation (FCG)",
                    "name": "Chấm & Phản biện Nhận xét 2 Tác tử (Generator + Critic)",
                    "mechanism": "Agent 1 chấm theo rubric 4 tiêu chí; Agent 2 kiểm chứng đối chiếu PDF gốc, cắt bỏ khen sáo rỗng (over-praise) và tạo câu hỏi gợi mở Socratic.",
                },
                {
                    "section": "§ 3.1.3 & § 5.3 · Graph-Grounded Resource & Assessment Studio",
                    "name": "Trích xuất Knowledge Graph (FOKE-style) & Teacher-in-the-loop",
                    "mechanism": "Tự động xây dựng DAG khái niệm, câu hỏi ngộ nhận và thẻ nhớ từ PDF; giảng viên trực tiếp biên tập đồ thị và theo dõi Classroom Radar Heatmap.",
                },
            ],
            "student_support": [
                {
                    "section": "§ 3.2.1 · Adaptive Learning (AL) & LBT",
                    "name": "CAT Thích ứng Độ khó, Gia sư 3 Chiến lược & Feynman Teach-Back",
                    "mechanism": "Tự động nâng/hạ độ khó câu hỏi, đổi phong cách giảng (Ẩn dụ -> Socratic -> Phản biện biên) và học qua giảng lại (Learning-by-Teaching).",
                },
                {
                    "section": "§ 3.2.2 · Multi-Agent Knowledge Tracing (KT)",
                    "name": "BKT Thích ứng + Vấn đáp Chẩn đoán 3 Tác tử (Admin · Judger · Critic)",
                    "mechanism": "Kết hợp BKT định lượng, suy giảm trí nhớ Ebbinghaus và vấn đáp ngôn ngữ tự nhiên có Critic chống đoán mò từ khóa.",
                },
                {
                    "section": "§ 3.2.3 · Error Correction & Detection (ECD)",
                    "name": "Chẩn đoán Ngộ nhận & Rẽ nhánh Cứu trợ Tiên quyết",
                    "mechanism": "Phân tách lỗi PREREQUISITE_GAP, MISCONCEPTION và CARELESS; tự động lùi về kiểm tra khái niệm tiên quyết gốc trước khi quay lại bài chính.",
                },
            ],
        },
        "ecosystem_safeguards": [
            "Chống ảo giác (§ 5.2): Mọi câu trả lời Gia sư, Bài giảng và Flashcard đều gắn trích dẫn trang PDF gốc có thể mở đối chiếu ngay.",
            "Chống lệ thuộc AI (§ 5.2): Phản hồi theo phương pháp Socratic và kiểm định 2 tác tử, hướng dẫn tự sửa thay vì làm bài hộ.",
            "Kiểm soát của Giảng viên (§ 5.2 & § 5.3): Teacher-in-the-loop trên toàn bộ Đồ thị tri thức, Ngân hàng đề và Radar năng lực lớp học.",
        ],
    }
