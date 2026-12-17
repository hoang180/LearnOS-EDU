from fastapi import APIRouter
from app.api.v1.endpoints import courses, quizzes, recommendations, tutor, auth, admin

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["Authentication & User Management"])
api_router.include_router(admin.router, prefix="/admin", tags=["Admin Portal & Student Management"])
api_router.include_router(courses.router, prefix="/courses", tags=["Courses & Knowledge Graph"])
api_router.include_router(quizzes.router, prefix="/quizzes", tags=["Quizzes, Knowledge Tracing & Evidences"])
api_router.include_router(recommendations.router, prefix="/recommendations", tags=["Next Learning Action Recommendations"])
api_router.include_router(tutor.router, prefix="/tutor", tags=["Pedagogical AI Tutor & Teach-Back"])

