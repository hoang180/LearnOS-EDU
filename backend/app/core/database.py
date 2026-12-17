from typing import AsyncGenerator
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from app.core.config import settings


def build_async_engine_config(database_url: str) -> tuple[str, dict]:
    """Build URL and engine options compatible with both SQLite and cloud PostgreSQL."""
    if database_url.startswith("sqlite"):
        return database_url, {"connect_args": {"check_same_thread": False}}

    url = make_url(database_url)
    query = dict(url.query)
    connect_args: dict = {}

    # asyncpg rejects libpq-specific URL query params such as sslmode and channel_binding.
    sslmode = query.pop("sslmode", None)
    query.pop("channel_binding", None)
    ssl_param = query.pop("ssl", None)

    if ssl_param is not None:
        connect_args["ssl"] = ssl_param
    elif sslmode is not None:
        connect_args["ssl"] = False if sslmode == "disable" else sslmode
    elif url.host and any(
        suffix in url.host for suffix in (".render.com", ".neon.tech", ".supabase.co", ".supabase.com")
    ):
        connect_args["ssl"] = "require"

    if url.host and ("-pooler" in url.host or url.port == 6543):
        connect_args.setdefault("statement_cache_size", 0)

    clean_url = url.set(query=query).render_as_string(hide_password=False)
    return clean_url, {
        "connect_args": connect_args,
        "pool_pre_ping": True,
        "pool_recycle": 300,
        "pool_size": 5,
        "max_overflow": 10,
    }


_engine_url, _engine_kwargs = build_async_engine_config(settings.DATABASE_URL)

engine = create_async_engine(
    _engine_url,
    echo=False,
    future=True,
    **_engine_kwargs,
)

AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
    class_=AsyncSession
)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
