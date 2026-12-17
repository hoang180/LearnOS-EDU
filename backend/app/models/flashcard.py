import uuid
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import String, Text, Integer, Float, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


class Flashcard(Base):
    """Thẻ ghi nhớ lưu bền vững trong CSDL, gắn trực tiếp với Concept và nguồn trang PDF."""
    __tablename__ = "flashcards"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    course_id: Mapped[str] = mapped_column(String(36), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id: Mapped[str] = mapped_column(String(36), ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)

    source_type: Mapped[str] = mapped_column(String(20), default="ai")  # 'ai', 'manual', 'seed'
    category: Mapped[str] = mapped_column(String(30), default="DEFINITION")
    front_title: Mapped[str] = mapped_column(Text, nullable=False)
    back_definition: Mapped[str] = mapped_column(Text, nullable=False)
    analogy: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    pitfall: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    importance: Mapped[int] = mapped_column(Integer, default=4)

    source_document_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("documents.id", ondelete="SET NULL"), nullable=True)
    source_filename: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    source_page: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    source_excerpt: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    progress_records: Mapped[list["FlashcardProgress"]] = relationship(
        "FlashcardProgress", back_populates="flashcard", cascade="all, delete-orphan"
    )


class FlashcardProgress(Base):
    """Lịch sử & trạng thái lặp lại ngắt quãng SM-2 cho từng thẻ của từng học viên."""
    __tablename__ = "flashcard_progress"
    __table_args__ = (
        UniqueConstraint("flashcard_id", "user_id", name="uq_flashcard_user_progress"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    flashcard_id: Mapped[str] = mapped_column(String(36), ForeignKey("flashcards.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)

    ease_factor: Mapped[float] = mapped_column(Float, default=2.5)
    interval_days: Mapped[int] = mapped_column(Integer, default=0)
    repetitions: Mapped[int] = mapped_column(Integer, default=0)
    last_rating: Mapped[Optional[str]] = mapped_column(String(20), nullable=True)
    last_reviewed_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    next_review_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)

    flashcard: Mapped["Flashcard"] = relationship("Flashcard", back_populates="progress_records")
