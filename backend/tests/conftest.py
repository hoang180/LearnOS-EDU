import os
from pathlib import Path
from tempfile import TemporaryDirectory

import pytest
from httpx import ASGITransport, AsyncClient

# Configure the application before its engine is imported during test collection.
_workspace = TemporaryDirectory(prefix="learnos-tests-")
os.environ["DATABASE_URL"] = "sqlite+aiosqlite:///" + str(Path(_workspace.name) / "tests.db")
os.environ["GEMINI_API_KEY"] = ""
os.environ["UPLOAD_DIR"] = str(Path(_workspace.name) / "uploads")

from app.core.database import Base, engine
from app.main import app
from seed_data import seed_data


@pytest.fixture
async def clients(tmp_path, monkeypatch):
    monkeypatch.chdir(tmp_path)
    (tmp_path / "uploads").mkdir()
    await seed_data()
    try:
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as admin, AsyncClient(
            transport=ASGITransport(app=app), base_url="http://test"
        ) as student:
            for client, email, password in ((admin, "admin@learnos.edu.vn", "admin123456"),
                                            (student, "student@learnos.edu.vn", "student123")):
                session = await client.post("/api/v1/auth/login", json={"email": email, "password": password})
                assert session.status_code == 200, session.text
                client.headers["Authorization"] = "Bearer " + session.json()["access_token"]
            yield admin, student
    finally:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.drop_all)
        await engine.dispose()
