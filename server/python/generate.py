import base64
import os
import re

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

app = FastAPI(title="VibeWave Music Generation", docs_url=None, redoc_url=None)
allowed_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


class GenerationRequest(BaseModel):
    prompt: str = Field(min_length=3, max_length=500)
    duration: int = Field(default=10, ge=4, le=30)

    @field_validator("prompt")
    @classmethod
    def prompt_must_contain_text(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 3:
            raise ValueError("Describe the music you want in at least 3 characters.")
        return value


@app.post("/")
@app.post("/api/generate")
@app.post("/api/generate.py")
async def generate_music(body: GenerationRequest):
    token = os.getenv("HF_TOKEN")
    if not token:
        raise HTTPException(
            status_code=503,
            detail="Music generation is unavailable until HF_TOKEN is configured.",
        )

    model = os.getenv("MUSICGEN_MODEL", "facebook/musicgen-small").strip()
    if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", model):
        raise HTTPException(status_code=503, detail="MUSICGEN_MODEL is not a valid Hugging Face model id.")
    endpoint = f"https://router.huggingface.co/hf-inference/models/{model}"
    headers = {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}
    payload = {
        "inputs": body.prompt.strip(),
        "parameters": {"max_new_tokens": body.duration * 50},
    }

    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(55.0, connect=10.0)) as client:
            upstream = await client.post(endpoint, headers=headers, json=payload)
    except httpx.TimeoutException as error:
        raise HTTPException(status_code=504, detail="Music generation took too long. Please try again.") from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Could not reach the music generation provider.") from error

    if not upstream.is_success:
        message = "Music generation provider could not complete the request."
        is_loading = False
        estimated_time = None
        try:
            error_body = upstream.json()
            provider_message = error_body.get("error") if isinstance(error_body, dict) else None
            if isinstance(provider_message, str):
                is_loading = "loading" in provider_message.lower()
                if not is_loading:
                    message = provider_message[:300]
            estimated_time = error_body.get("estimated_time") if isinstance(error_body, dict) else None
        except ValueError:
            pass
        if upstream.status_code == 503 and is_loading:
            wait = f" Try again in about {max(1, round(estimated_time))} seconds." if isinstance(estimated_time, (int, float)) else " Please retry shortly."
            raise HTTPException(status_code=503, detail=f"MusicGen is waking up after inactivity.{wait}")
        if upstream.status_code == 503 and isinstance(estimated_time, (int, float)):
            wait = f" Try again in about {max(1, round(estimated_time))} seconds."
            raise HTTPException(status_code=503, detail=f"MusicGen is starting up.{wait}")
        status = 503 if upstream.status_code in (429, 503) else 502
        raise HTTPException(status_code=status, detail=message)

    content_type = upstream.headers.get("content-type", "")
    if not content_type.startswith("audio/"):
        raise HTTPException(status_code=502, detail="The provider returned an unsupported audio format.")
    audio_data = base64.b64encode(upstream.content).decode("ascii")
    return {
        "audio_data": f"data:{content_type};base64,{audio_data}",
        "duration": body.duration,
        "format": content_type,
    }
