import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.database import get_db
from app.models import Concept, CourseEnrollment, CourseInstructor, LoginSession, User

bearer = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    key = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1)
    return f"scrypt${salt}${key.hex()}"


def verify_password(password: str, stored: str) -> bool:
    if stored.startswith("scrypt$"):
        parts = stored.split("$")
        if len(parts) != 3:
            return False
        _, salt, key = parts
        candidate = hashlib.scrypt(password.encode(), salt=salt.encode(), n=16384, r=8, p=1)
        return hmac.compare_digest(candidate.hex(), key)
    legacy = hashlib.sha256(f"{password}_learnos_secure_salt_2026".encode()).hexdigest()
    return hmac.compare_digest(legacy, stored)


async def issue_session(user: User, db: AsyncSession) -> str:
    token = secrets.token_urlsafe(32)
    expires = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    db.add(LoginSession(digest=hashlib.sha256(token.encode()).hexdigest(), user_id=user.id, expires_at=expires))
    await db.commit()
    return token


async def current_user(credentials: HTTPAuthorizationCredentials = Depends(bearer), db: AsyncSession = Depends(get_db)) -> User:
    if credentials:
        digest = hashlib.sha256(credentials.credentials.encode()).hexdigest()
        stmt = select(User).join(LoginSession, LoginSession.user_id == User.id).where(
            LoginSession.digest == digest, LoginSession.expires_at > datetime.now(timezone.utc)
        )
        user = await db.scalar(stmt)
        if user:
            return user
    raise HTTPException(401, "Vui lòng đăng nhập lại.")


async def educator(user: User = Depends(current_user)) -> User:
    if user.role not in {"admin", "teacher"}:
        raise HTTPException(403, "Chỉ dành cho giảng viên.")
    return user


async def administrator(user: User = Depends(educator)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Chỉ dành cho quản trị viên.")
    return user


def own_id(user: User, requested: str | None) -> str:
    if requested and requested != user.id:
        raise HTTPException(403, "Hồ sơ này thuộc một tài khoản khác.")
    return user.id


async def check_course(db: AsyncSession, user: User, course_id: str):
    if user.role == "teacher" and not await db.get(CourseInstructor, (course_id, user.id)):
        raise HTTPException(403, "Lớp này chưa được phân công cho bạn.")
    if user.role == "student":
        enrolled = await db.scalar(select(CourseEnrollment.id).where(
            CourseEnrollment.user_id == user.id, CourseEnrollment.course_id == course_id,
            CourseEnrollment.status == "active"
        ))
        if not enrolled:
            raise HTTPException(403, "Bạn cần được ghi danh vào lớp học này.")


async def check_concept(db: AsyncSession, user: User, concept_id: str):
    course_id = await db.scalar(select(Concept.course_id).where(Concept.id == concept_id))
    if not course_id:
        raise HTTPException(404, "Không tìm thấy khái niệm.")
    await check_course(db, user, course_id)


async def course_educator(course_id: str, user: User = Depends(educator), db: AsyncSession = Depends(get_db)):
    await check_course(db, user, course_id)
    return user
