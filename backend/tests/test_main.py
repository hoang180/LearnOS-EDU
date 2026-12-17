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
