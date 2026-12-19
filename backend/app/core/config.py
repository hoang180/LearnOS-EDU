import os
from pydantic_settings import BaseSettings, SettingsConfigDict
from pydantic import field_validator, model_validator
from typing import Optional

BASE_DIR = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
ROOT_DIR = os.path.dirname(BASE_DIR)
DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
DEFAULT_DB_FILE = os.path.join(BASE_DIR, "learnos.db")
ENV_FILES = (
    os.path.join(ROOT_DIR, ".env"),
    os.path.join(BASE_DIR, ".env"),
    ".env"
)


class Settings(BaseSettings):
    PROJECT_NAME: str = "LearnOS"
    API_V1_STR: str = "/api/v1"
    
    UPLOAD_DIR: str = os.path.join(BASE_DIR, "uploads")

    # Database
    DATABASE_URL: str = f"sqlite+aiosqlite:///{DEFAULT_DB_FILE}"
    
    # AI API Keys
    GEMINI_API_KEY: Optional[str] = None
    GEMINI_MODEL: str = DEFAULT_GEMINI_MODEL
    MAX_EXTRACT_CHARS: int = 100000
    AUTO_SEED_DEMO: bool = False
    INITIAL_ADMIN_EMAIL: str = "admin@learnos.edu.vn"
    INITIAL_ADMIN_PASSWORD: str = "admin123456"
    INITIAL_ADMIN_NAME: str = "Quản Trị Viên Hệ Thống"
    FRONTEND_DIST_DIR: str = os.path.join(ROOT_DIR, "frontend", "dist")
    
    CORS_ORIGINS: list[str] = ["http://127.0.0.1:5173", "http://localhost:5173", "http://127.0.0.1:4173", "http://localhost:4173"]

    # Auth
    SECRET_KEY: str = "learnos_secret_key_for_jwt_tokens_capstone_project"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 1440

    model_config = SettingsConfigDict(env_file=ENV_FILES, extra="ignore")

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def parse_cors_origins(cls, value):
        if isinstance(value, str):
            raw = value.strip()
            if not raw:
                return []
            if raw.startswith("["):
                import json
                return json.loads(raw)
            return [item.strip() for item in raw.split(",") if item.strip()]
        return value

    @field_validator("GEMINI_MODEL")
    @classmethod
    def migrate_retired_gemini_model(cls, value: str) -> str:
        model = value.strip()
        if model.removeprefix("models/") in {"", "gemini-2.0-flash", "gemini-2.0-flash-001", "gemini-1.5-flash", "gemini-2.5-flash-lite"}:
            return DEFAULT_GEMINI_MODEL
        return model

    @model_validator(mode="after")
    def resolve_sqlite_path(self):
        self.DATABASE_URL = self.DATABASE_URL.strip()
        if self.DATABASE_URL.startswith("sqlite+aiosqlite:///.") or self.DATABASE_URL.startswith("sqlite+aiosqlite:///learnos.db"):
            self.DATABASE_URL = f"sqlite+aiosqlite:///{DEFAULT_DB_FILE}"
        elif self.DATABASE_URL.startswith("postgres://"):
            self.DATABASE_URL = "postgresql+asyncpg://" + self.DATABASE_URL[len("postgres://"):]
        elif self.DATABASE_URL.startswith("postgresql://") and "+asyncpg" not in self.DATABASE_URL:
            self.DATABASE_URL = "postgresql+asyncpg://" + self.DATABASE_URL[len("postgresql://"):]
        return self


settings = Settings()
