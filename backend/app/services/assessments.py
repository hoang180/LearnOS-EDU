import uuid

from fastapi import HTTPException
from sqlalchemy import select, update

from app.models import AssessmentAttempt


def new_attempt(db, user, kind, scope_id, items):
    attempt = AssessmentAttempt(id=str(uuid.uuid4()), user_id=user.id, kind=kind, scope_id=scope_id, items=items)
    db.add(attempt)
    return attempt


async def claim_attempt(db, user, attempt_id, kind, scope_id):
    # Serialize submissions, including retries after a response was lost.
    filters = (AssessmentAttempt.id == attempt_id, AssessmentAttempt.user_id == user.id,
               AssessmentAttempt.kind == kind, AssessmentAttempt.scope_id == scope_id)
    await db.execute(update(AssessmentAttempt).where(*filters).values(scope_id=scope_id))
    attempt = await db.scalar(select(AssessmentAttempt).where(*filters))
    if not attempt:
        raise HTTPException(404, "Không tìm thấy lượt làm bài.")
    return attempt
