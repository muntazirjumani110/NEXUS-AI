import io, json, os, re, threading, asyncio
from functools import lru_cache
from importlib import import_module
from typing import Literal
import httpx
from fastapi.responses import StreamingResponse

from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field

app = FastAPI()
model = os.getenv("NEXUS_MODEL", "qwen3:4b-instruct")
lock = threading.Lock()


@app.middleware("http")
async def local(request: Request, call_next):
    h = request.headers
    if (h.get("x-nexus-studio") != "1"
            or h.get("sec-fetch-site", "same-origin") != "same-origin"):
        return Response(status_code=403)
    return await call_next(request)


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)


class Question(BaseModel):
    language: Literal["Auto","English","Roman Urdu","Urdu"] = "Auto"
    stream: bool = False
    answer_mode: Literal["Short", "Detailed"] = "Short"
    audience: Literal["admin", "teacher", "parent", "student"]
    history: list[Turn] = Field(min_length=1, max_length=9)
    summary: str = Field(default="", max_length=800)


class Picture(BaseModel):
    prompt: str = Field(min_length=1, max_length=1500)


# Quick replies only for exact greetings.
GREETINGS = {
    "hello": "Hello! I'm NEXUS AI. How can I help you today?",
    "hi": "Hi! How can I help you?",
    "hey": "Hey! What would you like to learn today?",
    "how are you": "I'm doing well, thanks! How are you?",
    "kese ho": "Main theek hoon, shukriya! Aap kaise hain?",
    "kaise ho": "Main theek hoon, shukriya! Aap kaise hain?",
    "salam": "Wa alaikum assalam! Aap kaise hain?",
}


def language(text):
    t = text.casefold()
    if re.search(r"\b(in english|english (mein|me|mi|please))\b", t):
        return "English"
    if "roman urdu" in t:
        return "Roman Urdu"
    if re.search(r"[\u0600-\u06ff]|\bin urdu\b", t):
        return "Urdu"
    if re.search(r"\b(kya|kia|kaise|kese|hai|hain|mujhe|muje|batao|"
                 r"samjhao|samjhaen|mera|meri|aap|kyun|kahan|karo|"
                 r"chahiye|hota|hoti|nahi|likho|bataen|bataiye)\b", t):
        return "Roman Urdu"
    return "English"


@app.post("/studio/chat")
async def chat(q: Question):
    last = q.history[-1]
    text = last.content.strip()
    if last.role != "user" or not text:
        raise HTTPException(422, "Please enter a question.")

    verified_profile = profile_answer(text)

    if verified_profile:
        return {"text": verified_profile}

    greeting = text.casefold().strip(" .!?")
    if greeting in GREETINGS and greeting in {"hello", "hi", "hey", "how are you"}:
        return {"text": GREETINGS[greeting]}

    rule = (
        "Always answer in clear, natural English. "
        "Never repeat the user's question unnecessarily. "
        "Use correct grammar and complete sentences. "
        "Provide complete, runnable code when requested. "
        "Use fenced Markdown code blocks with language names."
    )

    system = (
        f"You are NEXUS AI, a school tutor for a {q.audience}. "
        "Give accurate, natural, age-appropriate answers. "
        "Never invent facts. Admit uncertainty when needed. "
        "Use correct Markdown formatting and valid code blocks. "
        "Avoid repetition and unnecessary introductions. "
        + ("Keep answers brief and direct. " if q.answer_mode == "Short"
           else "Explain clearly with useful examples and steps. ") +
        "Do not claim access to private records or live web. "
        "Use only supplied dashboard data for school statistics. "
        "Start with the answer. Use a simple everyday example when helpful. Put code inside fenced code blocks. Answer the text question directly. Complete all requested points. Avoid unrelated discussion."
        "Ignore the language of earlier replies. " + rule
    )
    messages = [{"role": "system", "content": system}]
    messages.extend(m.model_dump() for m in q.history[:-1][-4:])
    latest = text
    if q.summary:
        latest = f"Dashboard data:\n{q.summary}\n\nQuestion:\n{text}"
    messages.append({"role": "user", "content": latest + "\n\n" + rule})

    body = {
        "model": model,
        "messages": messages,
        "stream": q.stream,
        "keep_alive": "30m",
        "options": {"temperature": 0.2, "num_predict": 1100 if re.search(r"\b(code|program|calculator|script|function)\b", text, re.I) else (160 if q.answer_mode == "Short" else 700), "num_ctx": 4096},
    }
    if q.stream:
        return StreamingResponse(
            generate(body), media_type="application/x-ndjson",
            headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"},
        )
    # Older clients still expect a single JSON reply.
    async for line in generate(body):
        part = json.loads(line)
        if part.get("error"):
            raise HTTPException(503, part["error"])
        if part.get("text"):
            return {"text": part["text"]}
    raise HTTPException(502, "No answer received.")


def event(**fields):
    return json.dumps(fields, ensure_ascii=False) + "\n"


async def generate(body):
    """Forward actual Ollama chunks. Closing the stream releases the upstream request."""
    try:
        async with httpx.AsyncClient(timeout=240, trust_env=False) as client:
            async with client.stream("POST", "http://127.0.0.1:11434/api/chat",
                                     json=body) as response:
                response.raise_for_status()
                received = False
                async for line in response.aiter_lines():
                    if not line.strip():
                        continue
                    data = json.loads(line)
                    if data.get("error"):
                        yield event(error="Ollama could not generate a reply. Check available memory.")
                        return
                    text = data.get("message", {}).get("content", "")
                    if text:
                        received |= bool(text.strip())
                        yield event(text=text)
                    if data.get("done"):
                        if received:
                            yield event(done=True, limited=data.get("done_reason") == "length")
                        else:
                            yield event(error="Empty reply. Try again.")
                        return
                yield event(error="Reply interrupted. Try again.")
    except asyncio.CancelledError:
        raise
    except httpx.HTTPStatusError as exc:
        yield event(error=f"Check ollama list for {model}." if exc.response.status_code == 404
                    else f"Ollama returned HTTP {exc.response.status_code}.")
    except httpx.TimeoutException:
        yield event(error="Ollama timed out. Try a shorter prompt.")
    except httpx.HTTPError:
        yield event(error="Check that Ollama is running on port 11434.")
    except (ValueError, TypeError, AttributeError):
        yield event(error="Unexpected Ollama response.")



# =========================================================
# NEXUS AI - Online Image Generation
# Cloudflare Workers AI / FLUX.1 Schnell
# =========================================================

@app.post("/studio/image")
def image(q: Picture):

    import base64
    from PIL import Image

    account = os.getenv("CF_ACCOUNT_ID", "").strip()
    token = os.getenv("CF_API_TOKEN", "").strip()

    if not account or not token:
        raise HTTPException(
            503,
            "Cloudflare image generation is not configured."
        )

    if not re.fullmatch(r"[a-fA-F0-9]{32}", account):
        raise HTTPException(503, "Invalid Cloudflare account ID.")

    if not q.prompt.strip():
        raise HTTPException(422, "Please enter an image prompt.")

    if not lock.acquire(False):
        raise HTTPException(
            429,
            "Image generation is busy. Please try again."
        )

    try:
        url = (
            f"https://api.cloudflare.com/client/v4/accounts/"
            f"{account}/ai/run/@cf/black-forest-labs/flux-1-schnell"
        )

        headers = {
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json"
        }

        body = {
            "prompt": (
                "Create a high-quality, school-appropriate image. "
                "Use clear details and professional composition. "
                "Any visible text must be in English only. "
                + q.prompt.strip()
            ),
            "steps": 4
        }

        with httpx.Client(timeout=120, trust_env=False) as client:
            response = client.post(
                url,
                headers=headers,
                json=body
            )

        if response.status_code in (401, 403):
            raise HTTPException(
                503,
                "Cloudflare authentication failed."
            )

        if response.status_code in (402, 429):
            raise HTTPException(
                429,
                "Cloudflare usage limit reached or service busy."
            )

        if response.status_code >= 400:
            raise HTTPException(
                502,
                "Cloudflare could not generate the image."
            )

        data = response.json()

        if not data.get("success"):
            raise HTTPException(
                502,
                "Cloudflare image generation failed."
            )

        encoded = data.get("result", {}).get("image")

        if not isinstance(encoded, str) or not encoded:
            raise HTTPException(
                502,
                "No image received from Cloudflare."
            )

        if len(encoded) > 24 * 1024 * 1024:
            raise HTTPException(502, "Image response is too large.")

        raw = base64.b64decode(encoded, validate=True)

        # Convert the generated image to PNG for the existing frontend.

        with Image.open(io.BytesIO(raw)) as picture:

            if picture.width > 4096 or picture.height > 4096:
                raise HTTPException(502, "Image dimensions are too large.")

            output = io.BytesIO()
            picture.convert("RGB").save(output, format="PNG")

        return Response(
            content=output.getvalue(),
            media_type="image/png",
            headers={"Cache-Control": "no-store"}
        )

    except HTTPException:
        raise

    except httpx.TimeoutException:
        raise HTTPException(
            504,
            "Image generation timed out. Please try again."
        )

    except httpx.HTTPError:
        raise HTTPException(
            503,
            "Cannot connect to Cloudflare. Check your internet."
        )

    except Exception:
        raise HTTPException(
            502,
            "Unable to process the generated image."
        )

    finally:
        lock.release()

# Step 19: Separate knowledge assistant routes.
from knowledge import make_router, profile_answer
app.include_router(make_router(model, generate, event))
