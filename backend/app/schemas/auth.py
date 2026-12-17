from typing import Optional, List, Any
from datetime import datetime
from pydantic import BaseModel, Field


class UserRegisterRequest(BaseModel):
    email: str
    password: str = Field(min_length=6, max_length=256)
    full_name: str
    role: Optional[str] = "student"  # 'student' or 'teacher' or 'admin'


class UserLoginRequest(BaseModel):
    email: str
    password: str


class ChangePasswordRequest(BaseModel):
    email: str
    old_password: str
    new_password: str


class AdminCreateStudentRequest(BaseModel):
    email: str
    password: str = Field(min_length=6, max_length=256)
    full_name: str
    course_id: Optional[str] = None  # Tự động ghi danh vào lớp học phần cụ thể nếu truyền


class EnrollStudentRequest(BaseModel):
    user_id: Optional[str] = None
    email: Optional[str] = None
    user_ids: Optional[List[str]] = None


class CourseStudentResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    enrolled_at: Optional[str] = None
    status: str = "active"
    concepts_practiced: int = 0
    avg_mastery: float = 0.0
    decay_warning_count: int = 0


class UserResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    created_at: Optional[str] = None


class AuthTokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class StudentSummaryResponse(BaseModel):
    id: str
    email: str
    full_name: str
    role: str
    created_at: Optional[str] = None
    concepts_practiced: int = 0
    avg_mastery: float = 0.0
    decay_warning_count: int = 0
    enrolled_courses: Optional[List[dict]] = None


class StudentDetailResponse(BaseModel):
    student: UserResponse
    enrolled_courses: Optional[List[dict]] = None
    learner_states: List[dict]
    recent_evidences: List[dict]

