import uuid
from datetime import datetime, timezone
from typing import List, Optional
from sqlalchemy import String, Text, Float, DateTime, ForeignKey, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


class Concept(Base):
    __tablename__ = "concepts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    course_id: Mapped[str] = mapped_column(String(36), ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    slug: Mapped[str] = mapped_column(String(255), nullable=False, index=True)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    importance_weight: Mapped[float] = mapped_column(Float, default=1.0)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=lambda: datetime.now(timezone.utc))

    __table_args__ = (
        UniqueConstraint("course_id", "slug", name="uq_course_concept_slug"),
    )

    # Relationships
    course: Mapped["Course"] = relationship("Course", back_populates="concepts")
    questions: Mapped[List["Question"]] = relationship("Question", back_populates="concept", cascade="all, delete-orphan")
    learner_states: Mapped[List["LearnerState"]] = relationship("LearnerState", back_populates="concept", cascade="all, delete-orphan")
    evidences: Mapped[List["Evidence"]] = relationship("Evidence", back_populates="concept", cascade="all, delete-orphan")
    recommendations: Mapped[List["Recommendation"]] = relationship("Recommendation", back_populates="concept", cascade="all, delete-orphan")

    # Prerequisites: incoming (this concept requires X) and outgoing (X requires this concept)
    prerequisites: Mapped[List["ConceptPrerequisite"]] = relationship(
        "ConceptPrerequisite",
        foreign_keys="ConceptPrerequisite.target_id",
        back_populates="target_concept",
        cascade="all, delete-orphan"
    )
    dependents: Mapped[List["ConceptPrerequisite"]] = relationship(
        "ConceptPrerequisite",
        foreign_keys="ConceptPrerequisite.prerequisite_id",
        back_populates="prerequisite_concept",
        cascade="all, delete-orphan"
    )


class ConceptPrerequisite(Base):
    __tablename__ = "concept_prerequisites"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    prerequisite_id: Mapped[str] = mapped_column(String(36), ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    target_id: Mapped[str] = mapped_column(String(36), ForeignKey("concepts.id", ondelete="CASCADE"), nullable=False, index=True)
    relationship_type: Mapped[str] = mapped_column(String(50), default="DIRECT_PREREQUISITE")
    confidence_score: Mapped[float] = mapped_column(Float, default=1.0)

    __table_args__ = (
        UniqueConstraint("prerequisite_id", "target_id", name="uq_prerequisite_target"),
    )

    prerequisite_concept: Mapped["Concept"] = relationship("Concept", foreign_keys=[prerequisite_id], back_populates="dependents")
    target_concept: Mapped["Concept"] = relationship("Concept", foreign_keys=[target_id], back_populates="prerequisites")
