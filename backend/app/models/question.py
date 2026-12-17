import uuid
import json
from datetime import datetime, timezone
from typing import List, Optional, Any
from sqlalchemy import String, Text, Float, DateTime, ForeignKey, JSON
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    concept_id: Mapped[str] = mapped_column(String(36), ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    question_text: Mapped[str] = mapped_column(Text, nullable=False)
    question_type: Mapped[str] = mapped_column(String(50), default="MULTIPLE_CHOICE")  # 'MULTIPLE_CHOICE', 'TEACH_BACK'
    options: Mapped[Optional[Any]] = mapped_column(JSON, nullable=True)  # List of options for multiple choice
    correct_answer: Mapped[str] = mapped_column(Text, nullable=False)
    explanation: Mapped[str] = mapped_column(Text, nullable=False)
    difficulty: Mapped[float] = mapped_column(Float, default=0.5)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    # Relationships
    concept: Mapped["Concept"] = relationship("Concept", back_populates="questions")
    evidences: Mapped[List["Evidence"]] = relationship("Evidence", back_populates="question")
