import asyncio
import logging
import time

from app.core.config import settings

logger = logging.getLogger(__name__)
FALLBACK_GEMINI_MODELS = ("gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-3.6-flash")
_RETRYABLE_STATUS_CODES = {404, 429, 500, 502, 503, 504}
_COOLDOWN_SECONDS = 90.0
_MODEL_COOLDOWN_UNTIL: dict[str, float] = {}


def mark_model_cooldown(model_name: str, seconds: float = _COOLDOWN_SECONDS) -> None:
    clean = (model_name or "").strip().removeprefix("models/")
    if clean:
        _MODEL_COOLDOWN_UNTIL[clean] = time.monotonic() + seconds


def clear_model_cooldowns() -> None:
    _MODEL_COOLDOWN_UNTIL.clear()


def _fast_retry_http_options():
    from google.genai import types

    return types.HttpOptions(retry_options=types.HttpRetryOptions(attempts=1))


def build_model_candidates(primary_model: str, honor_cooldown: bool = False) -> list[str]:
    candidates: list[str] = []
    for raw in (primary_model, *FALLBACK_GEMINI_MODELS):
        clean = (raw or "").strip().removeprefix("models/")
        if clean and clean not in candidates:
            candidates.append(clean)

    if not honor_cooldown or not _MODEL_COOLDOWN_UNTIL:
        return candidates

    now = time.monotonic()
    warm = [m for m in candidates if _MODEL_COOLDOWN_UNTIL.get(m, 0.0) <= now]
    if warm:
        return warm + [m for m in candidates if m not in warm]
    # Khi tất cả model vừa mới lỗi đồng loạt, chỉ thăm dò nhanh model đầu tiên để tránh treo dài
    return candidates[:1]


async def generate_content_with_meta(
    *,
    model: str,
    contents,
    config=None,
    api_key=None,
    timeout_seconds: float = 20.0,
):
    """Call Gemini API with fast single-attempt HTTP, cooldown circuit-breaker, and Flash fallbacks."""
    from google import genai
    from google.genai import errors

    candidates = build_model_candidates(model, honor_cooldown=True)
    http_opts = _fast_retry_http_options()
    last_exc: Exception | None = None

    for idx, candidate in enumerate(candidates):
        has_next = idx + 1 < len(candidates)
        attempt_timeout = min(timeout_seconds, 14.0) if has_next else max(timeout_seconds, 20.0)
        try:
            async with asyncio.timeout(attempt_timeout), genai.Client(
                api_key=api_key or settings.GEMINI_API_KEY,
                http_options=http_opts,
            ).aio as client:
                response = await client.models.generate_content(
                    model=candidate, contents=contents, config=config
                )
                _MODEL_COOLDOWN_UNTIL.pop(candidate, None)
                return response, candidate
        except errors.APIError as exc:
            last_exc = exc
            if getattr(exc, "code", None) in _RETRYABLE_STATUS_CODES:
                mark_model_cooldown(candidate)
                if has_next:
                    logger.warning(
                        "Gemini model '%s' failed (status=%s: %s); retrying with '%s'",
                        candidate,
                        getattr(exc, "code", None),
                        str(exc)[:180],
                        candidates[idx + 1],
                    )
                    continue
            raise
        except asyncio.TimeoutError as exc:
            last_exc = exc
            mark_model_cooldown(candidate)
            if has_next:
                logger.warning(
                    "Gemini model '%s' timed out after %.0fs; retrying with '%s'",
                    candidate,
                    attempt_timeout,
                    candidates[idx + 1],
                )
                continue
            raise

    assert last_exc is not None
    raise last_exc


async def generate_content(*, model, contents, config=None, api_key=None, timeout_seconds: float = 20.0):
    """Keep external generation off the API event loop and bound its wait."""
    response, _ = await generate_content_with_meta(
        model=model,
        contents=contents,
        config=config,
        api_key=api_key,
        timeout_seconds=timeout_seconds,
    )
    return response


async def generate_content_stream(*, model, contents, config=None, api_key=None):
    """Async stream chunks from Gemini off the blocking path with bounded total wait."""
    from google import genai

    async with asyncio.timeout(45), genai.Client(
        api_key=api_key or settings.GEMINI_API_KEY,
        http_options=_fast_retry_http_options(),
    ).aio as client:
        stream = await client.models.generate_content_stream(model=model, contents=contents, config=config)
        async for chunk in stream:
            if chunk.text:
                yield chunk.text
