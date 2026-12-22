import hashlib
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, delete

from app.core.database import get_db
from app.models import User, LoginSession
from app.core.security import current_user, administrator, bearer, hash_password, verify_password, issue_session
from app.schemas.auth import UserRegisterRequest, UserLoginRequest, UserResponse, AuthTokenResponse, ChangePasswordRequest

router = APIRouter()


@router.post("/register", response_model=AuthTokenResponse, status_code=status.HTTP_201_CREATED)
async def register(
    req: UserRegisterRequest,
    db: AsyncSession = Depends(get_db)
):
    """Đăng ký tài khoản mới cho học viên."""
    password = req.password
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Mật khẩu cần ít nhất 8 ký tự.")
    if not any(ch.isupper() for ch in password):
        raise HTTPException(status_code=400, detail="Mật khẩu cần có ít nhất 1 chữ in hoa (A-Z).")
    if not any(ch.islower() for ch in password):
        raise HTTPException(status_code=400, detail="Mật khẩu cần có ít nhất 1 chữ thường (a-z).")
    if not any(ch.isdigit() for ch in password):
        raise HTTPException(status_code=400, detail="Mật khẩu cần có ít nhất 1 chữ số (0-9).")

    # Kiểm tra email tồn tại
    existing = await db.execute(select(User).where(User.email == req.email.strip().lower()))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Email này đã được đăng ký.")

    new_user = User(
        email=req.email.strip().lower(),
        hashed_password=hash_password(password),
        full_name=req.full_name.strip(),
        role="student"
    )
    db.add(new_user)
    await db.flush()

    token = await issue_session(new_user, db)
    return AuthTokenResponse(
        access_token=token,
        user=UserResponse(
            id=new_user.id,
            email=new_user.email,
            full_name=new_user.full_name,
            role=new_user.role
        )
    )


@router.post("/login", response_model=AuthTokenResponse)
async def login(
    req: UserLoginRequest,
    db: AsyncSession = Depends(get_db)
):
    """Đăng nhập bằng Email và Password."""
    email_clean = req.email.strip().lower()
    res = await db.execute(select(User).where(User.email == email_clean))
    user = res.scalar_one_or_none()

    if not user:
        raise HTTPException(status_code=401, detail="Email hoặc mật khẩu không chính xác.")

    if not verify_password(req.password, user.hashed_password):
        raise HTTPException(401, "Email hoặc mật khẩu không chính xác.")
    if not user.hashed_password.startswith("scrypt$"):
        user.hashed_password = hash_password(req.password)
    token = await issue_session(user, db)
    return AuthTokenResponse(
        access_token=token,
        user=UserResponse(
            id=user.id,
            email=user.email,
            full_name=user.full_name,
            role=user.role,
            created_at=user.created_at.isoformat() if user.created_at else None
        )
    )


@router.post("/change-password", response_model=dict)
async def change_password(
    req: ChangePasswordRequest,
    actor: User = Depends(current_user),
    db: AsyncSession = Depends(get_db)
):
    """Đổi mật khẩu người dùng (đặc biệt hỗ trợ Admin chuyển giao quản trị)."""
    email_clean = req.email.strip().lower()
    res = await db.execute(select(User).where(User.email == email_clean))
    user = res.scalar_one_or_none()

    if not user:
        raise HTTPException(status_code=404, detail="Tài khoản không tồn tại.")

    # Kiểm tra mật khẩu cũ
    if actor.id != user.id or not verify_password(req.old_password, user.hashed_password):
        raise HTTPException(400, "Mật khẩu cũ không chính xác.")

    if len(req.new_password.strip()) < 6:
        raise HTTPException(status_code=400, detail="Mật khẩu mới phải có ít nhất 6 ký tự.")

    user.hashed_password = hash_password(req.new_password)
    await db.execute(delete(LoginSession).where(LoginSession.user_id == user.id))
    await db.commit()

    return {"message": "Đổi mật khẩu thành công. Vui lòng đăng nhập lại với mật khẩu mới.", "email": user.email}


@router.get("/users", dependencies=[Depends(administrator)], response_model=List[UserResponse])
async def list_users(db: AsyncSession = Depends(get_db)):
    """Lấy danh sách các tài khoản người dùng trong hệ thống (dành cho Quick Persona Switcher)."""
    res = await db.execute(select(User))
    users = res.scalars().all()
    return [
        UserResponse(
            id=u.id,
            email=u.email,
            full_name=u.full_name,
            role=u.role,
            created_at=u.created_at.isoformat() if u.created_at else None
        )
        for u in users
    ]


@router.get("/me", response_model=UserResponse)
async def me(user: User = Depends(current_user)):
    return UserResponse(id=user.id, email=user.email, full_name=user.full_name, role=user.role)


@router.post("/logout")
async def logout(credentials=Depends(bearer), user: User = Depends(current_user), db: AsyncSession = Depends(get_db)):
    digest = hashlib.sha256(credentials.credentials.encode()).hexdigest()
    await db.execute(delete(LoginSession).where(LoginSession.digest == digest))
    await db.commit()
    return {"success": True}
