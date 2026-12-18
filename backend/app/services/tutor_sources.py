import asyncio
from collections import Counter, OrderedDict
from dataclasses import dataclass
import json
import logging
import re
from typing import Iterable, Sequence

from pydantic import BaseModel, Field

from app.core.config import settings
from app.services.lecture_sources import normalized

logger = logging.getLogger(__name__)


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
bao nhieu xin vi du cong thuc cach
what why how a an the is are was were be been being have has had do does did
will would can could should may might this that these those from by on at as
or but not which when where who into about than then such also only more most
very of to and in for with explain example formula please use used using
""".split())

_PAGE_MARKER = re.compile(r"(?m)^--- Trang (\d+) ---[ \t]*\r?\n?")
_VI_DIACRITIC_RE = re.compile(
    r"[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]",
    re.IGNORECASE,
)

_EXPANSION_CACHE_MAX = 512
_EXPANSION_CACHE: OrderedDict[tuple[str, str], list[str]] = OrderedDict()


class _CrossLingualTerms(BaseModel):
    terms: list[str] = Field(max_length=12)


def clear_expansion_cache() -> None:
    """Xóa bộ nhớ đệm từ khóa đa ngôn ngữ (chủ yếu dùng trong kiểm thử)."""
    _EXPANSION_CACHE.clear()


def _expand_token_variants(word: str) -> set[str]:
    """Chuẩn hóa nhẹ hậu tố tiếng Anh phổ biến mà không làm biến dạng âm tiết tiếng Việt."""
    variants = {word}
    if len(word) < 5 or not word.isascii():
        return variants
    if word.endswith("ies") and len(word) >= 6:
        variants.add(word[:-3] + "y")
    elif word.endswith(("ches", "shes", "sses", "xes", "zes")) and len(word) >= 6:
        variants.add(word[:-2])
    elif word.endswith("s") and not word.endswith(("ss", "is", "us")):
        variants.add(word[:-1])
    if word.endswith("ed") and len(word) >= 6:
        variants.add(word[:-2])
        variants.add(word[:-1])
    return variants


def _terms(text: str) -> set[str]:
    base = {word for word in normalized(text).split() if len(word) > 1} - _STOP_WORDS
    expanded: set[str] = set()
    for word in base:
        expanded.update(_expand_token_variants(word))
    return expanded - _STOP_WORDS


def _extract_extra_terms_and_phrases(extra_terms: Sequence[str] | None) -> tuple[set[str], list[str]]:
    if not extra_terms:
        return set(), []
    joined = " ".join(item for item in extra_terms if item)
    term_set = _terms(joined)
    phrases = []
    seen = set()
    for item in extra_terms:
        phrase = normalized(item)
        if len(phrase.split()) >= 2 and phrase not in seen:
            seen.add(phrase)
            phrases.append(phrase)
    return term_set, phrases


def _iter_course_chunks(
    documents: Iterable,
    *,
    step: int,
    window: int,
    max_chars: int,
):
    """Tách văn bản từng trang của các tài liệu đã hoàn tất thành các đoạn trượt."""
    for doc in documents:
        if getattr(doc, "status", "completed") != "completed":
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
            for offset in range(0, len(words), step):
                excerpt = " ".join(words[offset:offset + window])[:max_chars]
                norm_text = normalized(excerpt)
                yield TutorPassage(doc_id, filename, page_num, excerpt), _terms(excerpt), norm_text


def _dedupe_ranked(scored_passages: list[tuple[float, TutorPassage]], limit: int) -> list[TutorPassage]:
    scored_passages.sort(key=lambda item: -item[0])
    passages: list[TutorPassage] = []
    seen = set()
    for _, passage in scored_passages:
        key = (passage.document_id, passage.page)
        if key in seen:
            continue
        seen.add(key)
        passages.append(passage)
        if len(passages) >= limit:
            break
    return passages


def _detect_expansion_direction(texts: Sequence[str], documents: Iterable) -> str | None:
    """Phát hiện lệch ngôn ngữ giữa câu hỏi/khái niệm và giáo trình PDF."""
    sample_parts = []
    total_len = 0
    for doc in documents:
        if getattr(doc, "status", "completed") != "completed":
            continue
        body = _PAGE_MARKER.sub(" ", getattr(doc, "extracted_text", None) or "")[:2000]
        if body.strip():
            sample_parts.append(body)
            total_len += len(body)
        if total_len >= 5000:
            break

    doc_sample = "\n".join(sample_parts)
    doc_letters = sum(1 for ch in doc_sample if ch.isalpha())
    if doc_letters < 30:
        return None
    doc_vi_chars = len(_VI_DIACRITIC_RE.findall(doc_sample))
    docs_vi_ratio = doc_vi_chars / doc_letters

    query_text = " ".join(t for t in texts if t and t.strip())
    if not query_text:
        return None
    query_has_vi = bool(_VI_DIACRITIC_RE.search(query_text))

    if docs_vi_ratio < 0.008:
        return "English"
    if docs_vi_ratio >= 0.02 and not query_has_vi:
        return "Vietnamese"
    return None


async def expand_cross_lingual_terms(texts: Sequence[str], target_lang: str) -> list[str]:
    """Sinh thêm từ khóa học thuật song ngữ ngắn gọn khi truy vấn và PDF lệch ngôn ngữ."""
    if not settings.GEMINI_API_KEY:
        return []
    clean_texts = [t.strip()[:400] for t in texts if t and t.strip()]
    if not clean_texts:
        return []

    cache_key = (target_lang, normalized(" | ".join(clean_texts))[:300])
    if not cache_key[1]:
        return []
    if cache_key in _EXPANSION_CACHE:
        _EXPANSION_CACHE.move_to_end(cache_key)
        return list(_EXPANSION_CACHE[cache_key])

    from google import genai
    from google.genai import errors, types

    prompt = (
        f"Extract 6 to 10 concise {target_lang} academic search keywords and short technical phrases "
        "most likely to appear verbatim in textbook or lecture slides for this learning query/topic. "
        "Include canonical singular/base forms and standard abbreviations if widely used.\n"
        "Input:\n" + "\n".join(f"- {item}" for item in clean_texts)
    )
    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=_CrossLingualTerms,
        max_output_tokens=256,
        temperature=0.0,
    )
    fallback_model = "gemini-3.5-flash-lite"
    try:
        async with asyncio.timeout(8), genai.Client(api_key=settings.GEMINI_API_KEY).aio as client:
            try:
                response = await client.models.generate_content(
                    model=settings.GEMINI_MODEL, contents=prompt, config=config
                )
            except errors.APIError as exc:
                if exc.code not in {429, 500, 502, 503, 504} or settings.GEMINI_MODEL.removeprefix("models/") == fallback_model:
                    raise
                response = await client.models.generate_content(
                    model=fallback_model, contents=prompt, config=config
                )
        parsed = _CrossLingualTerms.model_validate_json(response.text or "")
        terms = [t.strip()[:80] for t in parsed.terms if t and t.strip()][:12]
    except Exception as exc:
        logger.warning("Cross-lingual term expansion unavailable (%s)", type(exc).__name__)
        return []

    if terms:
        _EXPANSION_CACHE[cache_key] = terms
        if len(_EXPANSION_CACHE) > _EXPANSION_CACHE_MAX:
            _EXPANSION_CACHE.popitem(last=False)
    return terms


def _find_tutor_passages_internal(
    concept_name: str,
    question: str,
    previous_question: str,
    documents: Iterable,
    extra_terms: Sequence[str] | None = None,
) -> list[TutorPassage]:
    query = _terms(question)
    previous = _terms(previous_question)
    topic = _terms(concept_name)
    extra_set, extra_phrases = _extract_extra_terms_and_phrases(extra_terms)
    needles = query | previous | topic | extra_set
    if not needles and not extra_phrases:
        return []

    chunks = []
    frequencies: Counter[str] = Counter()
    for passage, excerpt_terms, excerpt_norm in _iter_course_chunks(
        documents, step=115, window=135, max_chars=1500
    ):
        matches = needles & excerpt_terms
        phrase_hits = sum(1 for ph in extra_phrases if f" {ph} " in f" {excerpt_norm} ")
        if matches or phrase_hits:
            frequencies.update(matches)
            chunks.append((matches, phrase_hits, passage))

    scores = []
    for matches, phrase_hits, passage in chunks:
        query_hits = matches & query
        topic_hits = matches & topic
        history_hits = matches & previous
        expanded_hits = matches & extra_set
        strong_expanded = (
            phrase_hits > 0
            or len(expanded_hits) >= 2
            or any(len(term) >= 5 for term in expanded_hits)
        )
        if (
            len(query_hits) < min(2, len(query) or 1)
            and len(topic_hits) < min(2, len(topic) or 1)
            and len(history_hits) < min(2, len(previous) or 1)
            and not strong_expanded
        ):
            continue
        score = sum(
            (
                4 * (term in query)
                + 2 * (term in previous)
                + (term in topic)
                + 3 * (term in extra_set)
            ) / (frequencies[term] ** 0.5)
            for term in matches
        ) + (4.5 * phrase_hits)
        scores.append((score, passage))

    return _dedupe_ranked(scores, 3)


def find_tutor_passages(
    concept_name,
    question,
    previous_question,
    documents,
    extra_terms: Sequence[str] | None = None,
) -> list[TutorPassage]:
    """Return up to three short, distinct excerpts from the authorized course."""
    return _find_tutor_passages_internal(
        concept_name, question, previous_question, documents, extra_terms=extra_terms
    )


async def find_tutor_passages_async(
    concept_name: str,
    question: str,
    previous_question: str,
    documents: Sequence,
) -> list[TutorPassage]:
    """Tra cứu trích đoạn cho Gia sư, tự mở rộng từ khóa song ngữ khi tài liệu lệch ngôn ngữ."""
    docs = list(documents or [])
    direct = await asyncio.to_thread(
        _find_tutor_passages_internal, concept_name, question, previous_question, docs
    )
    texts = [question, previous_question, concept_name]
    direction = _detect_expansion_direction(texts, docs)
    query_has_vi = bool(_VI_DIACRITIC_RE.search(f"{question} {concept_name}"))
    should_expand = (
        direction is not None
        and settings.GEMINI_API_KEY
        and (len(direct) == 0 or (len(direct) < 2 and query_has_vi and direction == "English"))
    )
    if not should_expand:
        return direct

    expanded = await expand_cross_lingual_terms(texts, direction)
    if not expanded:
        return direct
    return await asyncio.to_thread(
        _find_tutor_passages_internal,
        concept_name,
        question,
        previous_question,
        docs,
        expanded,
    )


def _find_concept_passages_with_stats(
    concept_name: str,
    concept_description: str,
    documents: Iterable,
    limit: int = 3,
    extra_terms: Sequence[str] | None = None,
) -> tuple[list[TutorPassage], int]:
    docs = list(documents or [])
    if not docs:
        return [], 0

    topic = _terms(concept_name)
    desc = _terms(concept_description or "")
    extra_set, extra_phrases = _extract_extra_terms_and_phrases(extra_terms)
    needles = topic | desc | extra_set

    chunks = []
    frequencies: Counter[str] = Counter()
    fallback_chunks: list[TutorPassage] = []

    for passage, excerpt_terms, excerpt_norm in _iter_course_chunks(
        docs, step=160, window=220, max_chars=1800
    ):
        if not fallback_chunks and len(passage.excerpt) > 40:
            fallback_chunks.append(passage)
        matches = needles & excerpt_terms
        phrase_hits = sum(1 for ph in extra_phrases if f" {ph} " in f" {excerpt_norm} ")
        if matches or phrase_hits:
            frequencies.update(matches)
            chunks.append((matches, phrase_hits, passage))

    if not chunks:
        return fallback_chunks[:limit], 0

    scores = []
    for matches, phrase_hits, passage in chunks:
        score = sum(
            (4 * (term in topic) + 1.5 * (term in desc) + 3.5 * (term in extra_set))
            / (frequencies[term] ** 0.5)
            for term in matches
        ) + (4.5 * phrase_hits)
        scores.append((score, passage))

    return _dedupe_ranked(scores, limit), len(chunks)


def find_concept_passages(
    concept_name: str,
    concept_description: str,
    documents,
    limit: int = 3,
    extra_terms: Sequence[str] | None = None,
) -> list[TutorPassage]:
    """Retrieve the most relevant PDF page excerpts for a specific concept."""
    passages, _ = _find_concept_passages_with_stats(
        concept_name, concept_description, documents, limit=limit, extra_terms=extra_terms
    )
    return passages


async def find_concept_passages_async(
    concept_name: str,
    concept_description: str,
    documents: Sequence,
    limit: int = 3,
) -> list[TutorPassage]:
    """Tra cứu trích đoạn cho một khái niệm, tự mở rộng từ khóa song ngữ khi PDF lệch ngôn ngữ."""
    docs = list(documents or [])
    if not docs:
        return []
    passages, matched_chunks = await asyncio.to_thread(
        _find_concept_passages_with_stats, concept_name, concept_description, docs, limit
    )
    texts = [concept_name, concept_description or ""]
    direction = _detect_expansion_direction(texts, docs)
    should_expand = (
        direction is not None
        and settings.GEMINI_API_KEY
        and matched_chunks == 0
    )
    if not should_expand:
        return passages

    expanded = await expand_cross_lingual_terms(texts, direction)
    if not expanded:
        return passages
    expanded_passages, _ = await asyncio.to_thread(
        _find_concept_passages_with_stats,
        concept_name,
        concept_description,
        docs,
        limit,
        expanded,
    )
    return expanded_passages
