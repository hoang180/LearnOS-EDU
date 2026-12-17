import pytest
from httpx import AsyncClient, ASGITransport
from app.main import app


@pytest.mark.asyncio
async def test_health_check():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as ac:
        response = await ac.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["project"] == "LearnOS"


@pytest.mark.asyncio
async def test_clean_startup_creates_only_admin_when_demo_seed_disabled(tmp_path, monkeypatch):
    from sqlalchemy import select
    from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
    from app.core.config import settings
    from app.core.database import Base
    from app.models import Course, User
    from app import main as main_mod

    db_url = "sqlite+aiosqlite:///" + str(tmp_path / "clean_boot.db")
    clean_engine = create_async_engine(db_url, connect_args={"check_same_thread": False})
    CleanSession = async_sessionmaker(bind=clean_engine, expire_on_commit=False, class_=AsyncSession)

    monkeypatch.setattr(main_mod, "engine", clean_engine)
    monkeypatch.setattr(main_mod, "AsyncSessionLocal", CleanSession)
    monkeypatch.setattr(settings, "AUTO_SEED_DEMO", False)
    monkeypatch.setattr(settings, "UPLOAD_DIR", str(tmp_path / "uploads"))

    try:
        async with main_mod.lifespan(main_mod.app):
            async with CleanSession() as session:
                users = list((await session.scalars(select(User))).all())
                courses = list((await session.scalars(select(Course))).all())
        assert len(users) == 1
        assert users[0].role == "admin"
        assert users[0].email == settings.INITIAL_ADMIN_EMAIL
        assert courses == []
    finally:
        async with clean_engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
        await clean_engine.dispose()


def test_postgresql_url_normalization_and_ddl_compilation():
    from sqlalchemy import DateTime, create_mock_engine
    from sqlalchemy.dialects import postgresql
    from app.core.config import Settings
    from app.core.database import Base, build_async_engine_config

    neon_settings = Settings(
        DATABASE_URL="postgresql://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
    )
    assert neon_settings.DATABASE_URL.startswith("postgresql+asyncpg://")
    clean_url, kwargs = build_async_engine_config(neon_settings.DATABASE_URL)
    assert "sslmode" not in clean_url
    assert "channel_binding" not in clean_url
    assert kwargs["connect_args"]["ssl"] == "require"
    assert kwargs["connect_args"]["statement_cache_size"] == 0
    assert kwargs["pool_pre_ping"] is True

    render_ext_settings = Settings(
        DATABASE_URL="postgres://u:p@dpg-abc-a.oregon-postgres.render.com/learnos"
    )
    assert render_ext_settings.DATABASE_URL.startswith("postgresql+asyncpg://")
    _, render_ext_kwargs = build_async_engine_config(render_ext_settings.DATABASE_URL)
    assert render_ext_kwargs["connect_args"]["ssl"] == "require"

    render_int_settings = Settings(DATABASE_URL="postgresql://u:p@dpg-abc-a/learnos")
    _, render_int_kwargs = build_async_engine_config(render_int_settings.DATABASE_URL)
    assert "ssl" not in render_int_kwargs["connect_args"]

    # Every DateTime column must be timezone-aware for asyncpg compatibility.
    for table in Base.metadata.tables.values():
        for col in table.columns:
            if isinstance(col.type, DateTime):
                assert col.type.timezone is True, f"{table.name}.{col.name} must use DateTime(timezone=True)"

    # Verify full schema compiles under PostgreSQL dialect.
    ddl_statements = []
    mock_pg = create_mock_engine("postgresql+asyncpg://", lambda sql, *a, **kw: ddl_statements.append(str(sql.compile(dialect=postgresql.dialect()))))
    Base.metadata.create_all(mock_pg, checkfirst=False)
    combined_ddl = "\n".join(ddl_statements)
    assert "BYTEA" in combined_ddl
    assert "TIMESTAMP WITH TIME ZONE" in combined_ddl


@pytest.mark.asyncio
async def test_document_pdf_falls_back_to_database_blob_when_disk_wiped(clients):
    from io import BytesIO
    from pypdf import PdfWriter
    from app.services.document_storage import pdf_path

    admin, _ = clients
    course_id = (await admin.get("/api/v1/courses/")).json()[0]["id"]

    writer = PdfWriter()
    writer.add_blank_page(width=200, height=200)
    buf = BytesIO()
    writer.write(buf)
    pdf_bytes = buf.getvalue()

    upload = await admin.post(
        f"/api/v1/courses/{course_id}/upload-document",
        files={"file": ("bai_giang.pdf", pdf_bytes, "application/pdf")},
    )
    assert upload.status_code == 200, upload.text
    doc_id = upload.json()["document_id"]

    docs = (await admin.get(f"/api/v1/courses/{course_id}/documents")).json()
    uploaded_doc = next(d for d in docs if d["id"] == doc_id)
    assert uploaded_doc["file_size"] == len(pdf_bytes)

    # Simulate ephemeral container disk wipe on cloud restart.
    pdf_path(uploaded_doc["file_path"]).unlink(missing_ok=True)
    assert not pdf_path(uploaded_doc["file_path"]).exists()

    fetched = await admin.get(f"/api/v1/courses/{course_id}/documents/{doc_id}/pdf")
    assert fetched.status_code == 200
    assert fetched.headers["content-type"].startswith("application/pdf")
    assert fetched.content == pdf_bytes
