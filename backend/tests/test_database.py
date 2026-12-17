import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy import select
from app.core.database import Base
from app.models import Course, Concept, ConceptPrerequisite, User, LearnerState, Question, Evidence, Recommendation

TEST_DB_URL = "sqlite+aiosqlite:///:memory:"


@pytest_asyncio.fixture
async def async_session():
    test_engine = create_async_engine(TEST_DB_URL, echo=False)
    async_session_maker = async_sessionmaker(test_engine, expire_on_commit=False, class_=AsyncSession)
    
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        
    async with async_session_maker() as session:
        yield session
        
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
        
    await test_engine.dispose()


@pytest.mark.asyncio
async def test_create_course_and_concepts(async_session: AsyncSession):
    # 1. Tạo khóa học
    course = Course(title="Machine Learning", code="CS101", description="Test Course")
    async_session.add(course)
    await async_session.commit()

    # 2. Truy vấn lại khóa học
    res = await async_session.execute(select(Course).where(Course.code == "CS101"))
    saved_course = res.scalar_one_or_none()
    assert saved_course is not None
    assert saved_course.title == "Machine Learning"

    # 3. Tạo 2 khái niệm có quan hệ tiên quyết
    c1 = Concept(course_id=saved_course.id, name="Chain Rule", slug="chain-rule", description="Calculus concept")
    c2 = Concept(course_id=saved_course.id, name="Backprop", slug="backpropagation", description="NN training")
    async_session.add_all([c1, c2])
    await async_session.commit()

    # 4. Tạo quan hệ tiên quyết c1 -> c2
    edge = ConceptPrerequisite(prerequisite_id=c1.id, target_id=c2.id)
    async_session.add(edge)
    await async_session.commit()

    # 5. Kiểm tra quan hệ
    res = await async_session.execute(
        select(ConceptPrerequisite).where(ConceptPrerequisite.prerequisite_id == c1.id)
    )
    saved_edge = res.scalar_one_or_none()
    assert saved_edge is not None
    assert saved_edge.target_id == c2.id


@pytest.mark.asyncio
async def test_user_and_learner_state(async_session: AsyncSession):
    course = Course(title="Data Science", code="DS101")
    async_session.add(course)
    await async_session.flush()

    concept = Concept(course_id=course.id, name="Bayes Theorem", slug="bayes", description="Probability")
    user = User(email="test@learnos.edu.vn", hashed_password="pw", full_name="Nguyen Test")
    async_session.add_all([concept, user])
    await async_session.flush()

    # Tạo LearnerState
    state = LearnerState(
        user_id=user.id,
        concept_id=concept.id,
        mastery_score=0.38,
        stability=1.0,
        repetition_count=1
    )
    async_session.add(state)
    await async_session.commit()

    # Kiểm tra
    res = await async_session.execute(select(LearnerState).where(LearnerState.user_id == user.id))
    saved_state = res.scalar_one_or_none()
    assert saved_state is not None
    assert saved_state.mastery_score == 0.38
    assert saved_state.concept_id == concept.id


@pytest.mark.asyncio
async def test_question_and_evidence(async_session: AsyncSession):
    course = Course(title="AI", code="AI101")
    user = User(email="ai@learnos.edu.vn", hashed_password="pw", full_name="AI Student")
    async_session.add_all([course, user])
    await async_session.flush()

    concept = Concept(course_id=course.id, name="Loss Function", slug="loss", description="Optimization")
    async_session.add(concept)
    await async_session.flush()

    q = Question(
        concept_id=concept.id,
        question_text="MSE stands for?",
        options=["Mean Squared Error", "Maximum Square", "Minimum Size"],
        correct_answer="Mean Squared Error",
        explanation="Mean Squared Error",
        difficulty=0.2
    )
    async_session.add(q)
    await async_session.flush()

    # Ghi nhận Evidence
    ev = Evidence(
        user_id=user.id,
        concept_id=concept.id,
        question_id=q.id,
        is_correct=False,
        user_response="Maximum Square",
        error_type="MISCONCEPTION",
        ai_feedback="Ban can chu y lai dinh nghia MSE"
    )
    async_session.add(ev)
    await async_session.commit()

    # Kiểm tra
    res = await async_session.execute(select(Evidence).where(Evidence.user_id == user.id))
    saved_ev = res.scalar_one_or_none()
    assert saved_ev is not None
    assert saved_ev.is_correct is False
    assert saved_ev.error_type == "MISCONCEPTION"
