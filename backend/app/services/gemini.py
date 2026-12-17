import asyncio

from app.core.config import settings


async def generate_content(*, model, contents, config=None, api_key=None):
    """Keep external generation off the API event loop and bound its wait."""
    from google import genai

    async with asyncio.timeout(35), genai.Client(api_key=api_key or settings.GEMINI_API_KEY).aio as client:
        return await client.models.generate_content(model=model, contents=contents, config=config)


async def generate_content_stream(*, model, contents, config=None, api_key=None):
    """Async stream chunks from Gemini off the blocking path with bounded total wait."""
    from google import genai

    async with asyncio.timeout(45), genai.Client(api_key=api_key or settings.GEMINI_API_KEY).aio as client:
        stream = await client.models.generate_content_stream(model=model, contents=contents, config=config)
        async for chunk in stream:
            if chunk.text:
                yield chunk.text
