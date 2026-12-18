from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import inspect, select, text
from app.core.config import settings
from app.core.database import engine, Base, AsyncSessionLocal
from app.core.runtime_logs import install_runtime_log_handler
import app.models  # Đảm bảo tất cả ORM models được load
from app.models import User, Course
from app.api.v1.api import api_router

install_runtime_log_handler()


def _apply_safe_column_migrations(sync_conn) -> None:
    """Safely add new nullable columns to existing SQLite or PostgreSQL databases."""
    inspector = inspect(sync_conn)
    tables = set(inspector.get_table_names())
    binary_type = "BYTEA" if sync_conn.dialect.name == "postgresql" else "BLOB"

    if "flashcards" in tables:
        fc_cols = {c["name"] for c in inspector.get_columns("flashcards")}
        if "source_excerpt" not in fc_cols:
            sync_conn.execute(text("ALTER TABLE flashcards ADD COLUMN source_excerpt TEXT"))

    if "documents" in tables:
        doc_cols = {c["name"] for c in inspector.get_columns("documents")}
        if "file_size" not in doc_cols:
            sync_conn.execute(text("ALTER TABLE documents ADD COLUMN file_size INTEGER"))
        if "file_data" not in doc_cols:
            sync_conn.execute(text(f"ALTER TABLE documents ADD COLUMN file_data {binary_type}"))


@asynccontextmanager
async def lifespan(app: FastAPI):
    install_runtime_log_handler()
    Path(settings.UPLOAD_DIR).mkdir(parents=True, exist_ok=True)
    # Tự động đồng bộ cấu trúc bảng khi khởi động
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_apply_safe_column_migrations)

    # Khởi tạo sạch: chỉ tạo tài khoản Admin mặc định nếu CSDL hoàn toàn trống (không nạp dữ liệu giả)
    async with AsyncSessionLocal() as session:
        has_user = await session.scalar(select(User.id).limit(1))
        has_course = await session.scalar(select(Course.id).limit(1))
        if not has_user and not has_course:
            if settings.AUTO_SEED_DEMO:
                from seed_data import seed_data
                await seed_data()
            else:
                from app.core.security import hash_password
                session.add(
                    User(
                        email=settings.INITIAL_ADMIN_EMAIL.strip().lower(),
                        hashed_password=hash_password(settings.INITIAL_ADMIN_PASSWORD),
                        full_name=settings.INITIAL_ADMIN_NAME.strip(),
                        role="admin",
                    )
                )
                await session.commit()
    yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    description="LearnOS — AI Learning Operating System API",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
    lifespan=lifespan
)

# CORS middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Đăng ký API v1
app.include_router(api_router, prefix=settings.API_V1_STR)


@app.get("/health", tags=["Health"])
async def health_check():
    return {
        "status": "healthy",
        "project": settings.PROJECT_NAME,
        "version": "1.0.0",
        "database": "sqlite" if settings.DATABASE_URL.startswith("sqlite") else "postgresql",
    }


# Production Single-Server SPA Hosting (phục vụ frontend/dist nếu đã build)
_dist_dir = Path(settings.FRONTEND_DIST_DIR).resolve()
_dist_index = _dist_dir / "index.html"
if _dist_index.is_file():
    _assets_dir = _dist_dir / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="frontend_assets")

    @app.get("/", include_in_schema=False)
    async def serve_spa_root():
        return FileResponse(str(_dist_index))

    @app.get("/{full_path:path}", include_in_schema=False)
    async def serve_spa_fallback(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(status_code=404, detail="API endpoint not found")
        candidate = (_dist_dir / full_path).resolve()
        if candidate.is_file() and candidate.is_relative_to(_dist_dir):
            return FileResponse(str(candidate))
        return FileResponse(str(_dist_index))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
