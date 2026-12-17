import uuid
from datetime import datetime, timezone
from typing import Optional
from sqlalchemy import String, Float, Integer, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


class LearnerState(Base):
    __tablename__ = "learner_states"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    concept_id: Mapped[str] = mapped_column(String(36), ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    
    mastery_score: Mapped[float] = mapped_column(Float, default=0.0)      # P(L_t) [0.0 - 1.0]
    stability: Mapped[float] = mapped_column(Float, default=1.0)          # Memory stability in days
    repetition_count: Mapped[int] = mapped_column(Integer, default=0)
    
    last_studied_at: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc), onupdate=lambda: datetime.now(timezone.utc))

    __table_args__ = (
        UniqueConstraint("user_id", "concept_id", name="uq_user_concept_state"),
    )

    # Relationships
    user: Mapped["User"] = relationship("User", back_populates="learner_states")
    concept: Mapped["Concept"] = relationship("Concept", back_populates="learner_states")
