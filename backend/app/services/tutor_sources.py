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
_TOC_DOTS_RE = re.compile(r"(?:\.\s*){4,}\d+")
_VI_DIACRITIC_RE = re.compile(
    r"[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]",
    re.IGNORECASE,
)

def _is_toc_or_boilerplate_chunk(excerpt: str) -> bool:
    """Nhận diện trang mục lục, danh mục chương hoặc trang thông tin xuất bản để tránh trích dẫn nhầm."""
    if len(_TOC_DOTS_RE.findall(excerpt)) >= 2:
        return True
    low = excerpt.lower()
    if any(
        m in low
        for m in (
            "library of congress",
            "cataloging-in-publication",
            "all rights reserved",
            "list of data structures",
            "list of figures",
            "table of contents",
        )
    ):
        return True
    if low.startswith("mục lục") or "mục lục trang" in low[:80]:
        return True
    if len(re.findall(r"(?:^|\s)\d+(?:\.\d+){0,2}\.\s+[A-ZÀ-Ỹ]", excerpt)) >= 4:
        return True
    return False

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

    if docs_vi_ratio < 0.008 and query_has_vi:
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

    from google.genai import types
    from app.services.gemini import generate_content

    prompt = (
        f"Extract 6 to 10 specific {target_lang} academic concepts, named entities, and 2-3 word technical "
        "phrases most likely to appear verbatim in textbook or lecture slides for this exact query. "
        "Avoid generic standalone filler words (such as 'system', 'method', 'process', 'mechanism', 'approach', 'policy'). "
        "Include canonical singular/base forms and standard abbreviations if widely used.\n"
        "Input:\n" + "\n".join(f"- {item}" for item in clean_texts)
    )
    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=_CrossLingualTerms,
        max_output_tokens=256,
        temperature=0.0,
    )
    try:
        # Ưu tiên model nhẹ để mở rộng từ khóa song ngữ nhanh (<1.5s), tự fallback khi gặp 503/timeout
        response = await generate_content(
            model="gemini-3.5-flash-lite",
            contents=prompt,
            config=config,
            timeout_seconds=10.0,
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
    total_chunks = 0
    for passage, excerpt_terms, excerpt_norm in _iter_course_chunks(
        documents, step=115, window=135, max_chars=1500
    ):
        total_chunks += 1
        matches = needles & excerpt_terms
        phrase_hits = sum(1 for ph in extra_phrases if f" {ph} " in f" {excerpt_norm} ")
        if matches or phrase_hits:
            frequencies.update(matches)
            chunks.append((matches, phrase_hits, _is_toc_or_boilerplate_chunk(passage.excerpt), passage))

    from app.services.tutor_groundwork import is_tutor_followup

    import math

    q_norm = normalized(question)
    is_meta_or_followup = is_tutor_followup(question) or "khai niem nay" in q_norm or len(query) <= 1

    q_has_vi = bool(_VI_DIACRITIC_RE.search(question))
    q_ex_words = [
        t
        for t in re.findall(r"[^\W\d_]{2,}|\d+", question.lower())
        if normalized(t) not in _STOP_WORDS
    ]
    q_ex_set = set(q_ex_words)
    q_bi = {(q_ex_words[i], q_ex_words[i + 1]) for i in range(len(q_ex_words) - 1)}
    q_norm_words = [normalized(t) for t in q_ex_words]
    q_bi_norm = {(q_norm_words[i], q_norm_words[i + 1]) for i in range(len(q_norm_words) - 1)}
    q_idf_sum = max(
        1e-6,
        sum(math.log((total_chunks + 1) / (frequencies.get(h, 0) + 0.5)) for h in query),
    ) if total_chunks >= 8 and query else 1.0
    extra_idf_sum = max(
        1e-6,
        sum(math.log((total_chunks + 1) / (frequencies.get(h, 0) + 0.5)) for h in extra_set),
    ) if total_chunks >= 8 and extra_set else 1.0

    scores = []
    for matches, phrase_hits, is_toc, passage in chunks:
        query_hits = matches & query
        topic_hits = matches & topic
        history_hits = matches & previous
        expanded_hits = matches & extra_set
        if total_chunks < 8:
            strong_expanded = (
                phrase_hits > 0
                or len(expanded_hits) >= 2
                or any(len(term) >= 5 for term in expanded_hits)
            )
        else:
            expanded_idf_cov = (
                sum(math.log((total_chunks + 1) / (frequencies.get(h, 0) + 0.5)) for h in expanded_hits)
                / extra_idf_sum
            ) if expanded_hits else 0.0
            has_rare_expanded = any(
                len(term) >= 5 and frequencies.get(term, 0) <= max(6, int(0.15 * total_chunks))
                for term in expanded_hits
            )
            strong_expanded = (
                phrase_hits > 0
                or (len(expanded_hits) >= 2 and (expanded_idf_cov >= 0.25 or has_rare_expanded))
            )
        # Chỉ dùng history/topic khi câu hỏi là lượt nối tiếp ngắn hoặc hỏi chung "khái niệm này";
        # câu hỏi ngoài phạm vi tài liệu (0 từ khóa trùng query & expanded) phải bị lọc để tránh trích dẫn bừa.
        if is_meta_or_followup:
            passes = (
                len(query_hits) >= min(2, len(query) or 1)
                or len(history_hits) >= min(2, len(previous) or 1)
                or len(topic_hits) >= min(2, len(topic) or 1)
                or strong_expanded
            )
        else:
            passes = (
                len(query_hits) >= min(2, len(query) or 1)
                or strong_expanded
            )
            if passes and not strong_expanded and total_chunks >= 8 and len(query) >= 5:
                c_ex_words = [
                    t
                    for t in re.findall(r"[^\W\d_]{2,}|\d+", passage.excerpt.lower())
                    if normalized(t) not in _STOP_WORDS
                ]
                c_ex_set = set(c_ex_words)
                c_has_vi = bool(_VI_DIACRITIC_RE.search(passage.excerpt))
                c_bi = {(c_ex_words[i], c_ex_words[i + 1]) for i in range(len(c_ex_words) - 1)}
                bi_ex = len(q_bi & c_bi)
                idf_cov = sum(math.log((total_chunks + 1) / (frequencies.get(h, 0) + 0.5)) for h in query_hits) / q_idf_sum
                if q_has_vi and c_has_vi:
                    ex_hits = q_ex_set & c_ex_set
                    passes = (idf_cov >= 0.38) and (
                        (bi_ex >= 1) or (len(ex_hits) >= max(3, (len(q_ex_set) + 1) // 2))
                    )
                else:
                    c_norm_words = [normalized(t) for t in c_ex_words]
                    c_bi_norm = {(c_norm_words[i], c_norm_words[i + 1]) for i in range(len(c_norm_words) - 1)}
                    ex_hits = q_ex_set & c_ex_set
                    rare_anchor = any(
                        len(h) >= 6 and frequencies.get(normalized(h), 0) <= max(3, int(0.08 * total_chunks))
                        for h in ex_hits
                    )
                    passes = (bi_ex >= 1) or bool(q_bi_norm & c_bi_norm) or (idf_cov >= 0.42) or rare_anchor
        if not passes:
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
        if is_toc:
            score *= 0.12
        scores.append((score, passage))

    return _dedupe_ranked(scores, 4)


def find_tutor_passages(
    concept_name,
    question,
    previous_question,
    documents,
    extra_terms: Sequence[str] | None = None,
) -> list[TutorPassage]:
    """Return up to four short, distinct excerpts from the authorized course."""
    return _find_tutor_passages_internal(
        concept_name, question, previous_question, documents, extra_terms=extra_terms
    )


async def find_tutor_passages_async(
    concept_name: str,
    question: str,
    previous_question: str,
    documents: Sequence,
) -> list[TutorPassage]:
    """Tra cứu trích đoạn cho Gia sư, tự mở rộng từ khóa song ngữ hoặc đồng nghĩa khi cần."""
    from app.services.tutor_groundwork import is_tutor_followup

    docs = list(documents or [])
    direct = await asyncio.to_thread(
        _find_tutor_passages_internal, concept_name, question, previous_question, docs
    )
    q_norm = normalized(question)
    q_terms = _terms(question)
    topic_terms = _terms(concept_name)
    is_followup = is_tutor_followup(question) or "khai niem nay" in q_norm or len(q_terms) <= 1
    expand_texts = (
        [question, previous_question, concept_name]
        if is_followup
        else [question]
    )
    direction = _detect_expansion_direction(expand_texts, docs)
    query_has_vi = bool(_VI_DIACRITIC_RE.search(" ".join(t for t in expand_texts if t)))
    # Mở rộng từ khóa khi lệch ngôn ngữ HOẶC khi cùng ngôn ngữ nhưng truy vấn liên quan chủ đề mà khớp trực tiếp ít (< 2 đoạn)
    same_lang_on_topic = (
        direction is None
        and len(direct) < 2
        and (is_followup or bool(q_terms & topic_terms))
    )
    target_lang = direction or ("Vietnamese" if query_has_vi else "English")
    should_expand = (
        settings.GEMINI_API_KEY
        and (
            (direction is not None and (len(direct) == 0 or (len(direct) < 2 and query_has_vi and direction == "English")))
            or same_lang_on_topic
        )
    )
    if not should_expand:
        return direct

    expanded = await expand_cross_lingual_terms(expand_texts, target_lang)
    if not expanded:
        return direct
    expanded_passages = await asyncio.to_thread(
        _find_tutor_passages_internal,
        concept_name,
        question,
        previous_question,
        docs,
        expanded,
    )
    if not expanded_passages:
        return direct
    # Gộp giữ các đoạn khớp trực tiếp có thứ hạng cao nếu kết quả mở rộng còn thiếu
    merged = list(expanded_passages)
    seen = {(p.document_id, p.page) for p in merged}
    for p in direct:
        if (p.document_id, p.page) not in seen and len(merged) < 4:
            seen.add((p.document_id, p.page))
            merged.append(p)
    return merged[:4]


def _extract_concept_phrases(concept_name: str) -> list[str]:
    """Tách các cụm thuật ngữ nhiều từ từ tên khái niệm (cả phần chính lẫn phần tiếng Anh trong ngoặc)."""
    parts = [concept_name] + re.findall(r"\(([^)]+)\)", concept_name or "")
    prefix = re.split(r"\s*\(", concept_name or "", maxsplit=1)[0]
    if prefix:
        parts.append(prefix)
    phrases: list[str] = []
    seen: set[str] = set()
    for part in parts:
        ph = normalized(part)
        if len(ph.split()) >= 2 and ph not in seen:
            seen.add(ph)
            phrases.append(ph)
    return phrases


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
    topic_phrases = _extract_concept_phrases(concept_name)
    extra_set, extra_phrases = _extract_extra_terms_and_phrases(extra_terms)
    all_phrases = list(dict.fromkeys([*topic_phrases, *extra_phrases]))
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
        topic_phrase_hits = sum(1 for ph in topic_phrases if f" {ph} " in f" {excerpt_norm} ")
        extra_phrase_hits = sum(1 for ph in extra_phrases if f" {ph} " in f" {excerpt_norm} ")
        if matches or topic_phrase_hits or extra_phrase_hits:
            frequencies.update(matches)
            chunks.append((matches, topic_phrase_hits, extra_phrase_hits, passage))

    if not chunks:
        return fallback_chunks[:limit], 0

    intro_asked = bool({"introduction", "preface", "mo", "dau"} & topic)
    scores = []
    for matches, topic_phrase_hits, extra_phrase_hits, passage in chunks:
        score = sum(
            (4 * (term in topic) + 1.5 * (term in desc) + 3.5 * (term in extra_set))
            / (frequencies[term] ** 0.5)
            for term in matches
        ) + (6.5 * topic_phrase_hits) + (4.5 * extra_phrase_hits)
        if _is_toc_or_boilerplate_chunk(passage.excerpt):
            score *= 0.12
        elif (
            not intro_asked
            and topic_phrase_hits == 0
            and extra_phrase_hits == 0
            and any(m in passage.excerpt.lower()[:120] for m in ("1.1 introduction", "§1.1", "preface"))
        ):
            score *= 0.35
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
