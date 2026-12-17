import uuid
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import String, Text, Boolean, Integer, DateTime, ForeignKey
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


class Evidence(Base):
    __tablename__ = "evidences"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id: Mapped[str] = mapped_column(String(36), ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id: Mapped[Optional[str]] = mapped_column(String(36), ForeignKey("questions.id", ondelete="SET NULL"), nullable=True, index=True)
    
    is_correct: Mapped[bool] = mapped_column(Boolean, nullable=False)
    user_response: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    response_time_seconds: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    error_type: Mapped[Optional[str]] = mapped_column(String(50), default="NONE")  # 'NONE', 'PREREQUISITE_GAP', 'MISCONCEPTION', 'CARELESS'
    ai_feedback: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), index=True)

    observation: Mapped[Optional["MasteryObservation"]] = relationship(cascade="all, delete-orphan", single_parent=True)

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="evidences")
    concept: Mapped["Concept"] = relationship("Concept", back_populates="evidences")
    question: Mapped[Optional["Question"]] = relationship("Question", back_populates="evidences")


class MasteryObservation(Base):
    __tablename__ = "mastery_observations"

    evidence_id: Mapped[str] = mapped_column(ForeignKey("evidences.id", ondelete="CASCADE"), primary_key=True)
    before: Mapped[float] = mapped_column()
    after: Mapped[float] = mapped_column()
    activity: Mapped[str] = mapped_column(String(30))
