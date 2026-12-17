import re
from collections import Counter
from dataclasses import dataclass

from app.services.lecture_sources import normalized


@dataclass(frozen=True)
class TutorPassage:
    document_id: str
    filename: str
    page: int | None
    excerpt: str


_STOP_WORDS = set("""
ai ban toi minh em anh chi mot nhung cac cua cho co la gi the nao nhu ve
trong khi thi va voi hay di hon ma den tu lai dung khong duoc se nay do
vi sao giai thich giang noi cho biet chi tiet de hieu toan hoc them qua
bao nhieu xin vi du cong thuc cach the nao what why how a an the is of
to and in for with explain example formula please
""".split())
_PAGE_MARKER = re.compile(r"(?m)^--- Trang (\d+) ---[ \t]*\r?\n?")


def _terms(text: str) -> set[str]:
    return {word for word in normalized(text).split() if len(word) > 1} - _STOP_WORDS


def find_tutor_passages(concept_name, question, previous_question, documents) -> list[TutorPassage]:
    """Return up to three short, distinct excerpts from the authorized course."""
    query = _terms(question)
    previous = _terms(previous_question)
    topic = _terms(concept_name)
    needles = query | previous | topic
    if not needles:
        return []

    chunks = []
    frequencies = Counter()
    for doc in documents:
        if doc.status != "completed":
            continue
        text = doc.extracted_text or ""
        sections = _PAGE_MARKER.split(text)
        pages = zip(sections[1::2], sections[2::2]) if len(sections) > 1 else [(None, text)]
        for page, body in pages:
            words = body.split()
            for offset in range(0, len(words), 115):
                excerpt = " ".join(words[offset:offset + 135])[:1500]
                matches = needles & _terms(excerpt)
                if matches:
                    frequencies.update(matches)
                    chunks.append((matches, TutorPassage(doc.id, doc.filename, int(page) if page else None, excerpt)))

    scores = []
    for matches, passage in chunks:
        query_hits = matches & query
        topic_hits = matches & topic
        history_hits = matches & previous
        if (
            len(query_hits) < min(2, len(query) or 1)
            and len(topic_hits) < min(2, len(topic) or 1)
            and len(history_hits) < min(2, len(previous) or 1)
        ):
            continue
        score = sum(
            (4 * (term in query) + 2 * (term in previous) + (term in topic)) / frequencies[term] ** 0.5
            for term in matches
        )
        scores.append((score, passage))
    scores.sort(key=lambda item: -item[0])

    passages = []
    seen = set()
    for _, passage in scores:
        key = passage.document_id, passage.page
        if key in seen:
            continue
        seen.add(key)
        passages.append(passage)
        if len(passages) == 3:
            break
    return passages


def find_concept_passages(concept_name: str, concept_description: str, documents, limit: int = 3) -> list[TutorPassage]:
    """Retrieve the most relevant PDF page excerpts for a specific concept."""
    if not documents:
        return []

    topic = _terms(concept_name)
    desc = _terms(concept_description or "")
    needles = topic | desc

    chunks = []
    frequencies = Counter()
    fallback_chunks = []

    for doc in documents:
        status = getattr(doc, "status", "completed")
        if status != "completed":
            continue
        text = getattr(doc, "extracted_text", None) or ""
        if not text.strip():
            continue
        doc_id = getattr(doc, "id", "")
        filename = getattr(doc, "filename", "Tai_lieu.pdf")
        sections = _PAGE_MARKER.split(text)
        pages = list(zip(sections[1::2], sections[2::2])) if len(sections) > 1 else [(None, text)]
        for page, body in pages:
            words = body.split()
            if not words:
                continue
            page_num = int(page) if page else None
            for offset in range(0, len(words), 160):
                excerpt = " ".join(words[offset:offset + 220])[:1800]
                if not fallback_chunks and len(excerpt) > 40:
                    fallback_chunks.append(TutorPassage(doc_id, filename, page_num, excerpt))
                matches = needles & _terms(excerpt)
                if matches:
                    frequencies.update(matches)
                    chunks.append((matches, TutorPassage(doc_id, filename, page_num, excerpt)))

    if not chunks:
        return fallback_chunks[:limit]

    scores = []
    for matches, passage in chunks:
        score = sum(
            (4 * (term in topic) + 1.5 * (term in desc)) / (frequencies[term] ** 0.5)
            for term in matches
        )
        scores.append((score, passage))
    scores.sort(key=lambda item: -item[0])

    passages = []
    seen = set()
    for _, passage in scores:
        key = (passage.document_id, passage.page)
        if key in seen:
            continue
        seen.add(key)
        passages.append(passage)
        if len(passages) >= limit:
            break
    return passages
