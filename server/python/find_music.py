import asyncio
import json
import os
import re
from typing import Any
from urllib.parse import quote, urlencode

import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

app = FastAPI(title="VibeWave Music Discovery", docs_url=None, redoc_url=None)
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

DEEPSEEK_URL = "https://api.deepseek.com/chat/completions"
ITUNES_URL = "https://itunes.apple.com/search"
AUDIOUS_URL = os.getenv("AUDIUS_API_URL", "https://api.audius.co").rstrip("/")
STOP_WORDS = {
    "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "in", "into",
    "is", "it", "of", "on", "or", "that", "the", "this", "to", "with"
}
PROMPT_STOP_WORDS = STOP_WORDS | {
    "вайб", "вайба", "вайбом", "в", "во", "на", "и", "или", "для", "под", "про",
    "по", "из", "от", "до", "без", "о", "об", "у", "как", "мне", "мой", "моя",
    "хочу", "трек", "треки", "музыка", "песня", "песни", "стиль", "стиле", "стиля",
    "і", "та", "з", "зі", "мені", "пісня", "пісні", "музика", "стилі", "схоже",
    "подібне", "vibe", "music", "song", "songs", "track", "tracks", "style"
}
CYRILLIC_TO_LATIN = str.maketrans({
    "а": "a", "б": "b", "в": "v", "г": "g", "ґ": "g", "д": "d", "е": "e",
    "ё": "yo", "є": "ye", "ж": "zh", "з": "z", "и": "i", "і": "i", "й": "y",
    "ї": "yi", "к": "k", "л": "l", "м": "m", "н": "n", "о": "o", "п": "p",
    "р": "r", "с": "s", "т": "t", "у": "u", "ф": "f", "х": "kh", "ц": "ts",
    "ч": "ch", "ш": "sh", "щ": "shch", "ъ": "", "ы": "y", "ь": "", "э": "e",
    "ю": "yu", "я": "ya"
})


class FindMusicRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=500)

    @field_validator("prompt")
    @classmethod
    def prompt_must_contain_text(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Describe the music you want.")
        return value


def keyword_analysis(prompt: str) -> dict[str, Any]:
    words = re.findall(r"[^\W_]+", prompt.casefold(), flags=re.UNICODE)
    keywords = list(dict.fromkeys(word for word in words if word not in STOP_WORDS))
    search_words = keywords or words
    primary = " ".join(search_words[:5]) or prompt[:100]
    secondary = " ".join(search_words[:3]) or prompt[:100]
    search_terms = list(dict.fromkeys(term for term in (primary, secondary) if term))
    return {
        "summary": "AI analysis is unavailable, so results are matched from keywords in your description.",
        "mood": [],
        "genres": [],
        "searchTerms": search_terms,
        "fallback": True,
    }


def parse_analysis(content: str) -> dict[str, Any]:
    parsed = json.loads(content)
    if not isinstance(parsed, dict):
        raise ValueError("DeepSeek returned an invalid response.")

    def clean_list(value: Any) -> list[str]:
        if not isinstance(value, list):
            return []
        return [item.strip()[:100] for item in value if isinstance(item, str) and item.strip()][:5]

    summary = parsed.get("summary")
    search_terms = clean_list(parsed.get("searchTerms"))
    if not isinstance(summary, str) or not summary.strip() or not search_terms:
        raise ValueError("DeepSeek returned incomplete analysis.")
    return {
        "summary": summary.strip()[:300],
        "mood": clean_list(parsed.get("mood")),
        "genres": clean_list(parsed.get("genres")),
        "searchTerms": search_terms[:3],
        "fallback": False,
    }


async def analyze_prompt(client: httpx.AsyncClient, prompt: str) -> dict[str, Any]:
    key = os.getenv("DEEPSEEK_API_KEY")
    if not key:
        return keyword_analysis(prompt)

    try:
        response = await client.post(
            DEEPSEEK_URL,
            headers={"Authorization": f"Bearer {key}"},
            json={
                "model": os.getenv("DEEPSEEK_MODEL", "deepseek-chat"),
                "temperature": 0.4,
                "response_format": {"type": "json_object"},
                "messages": [
                    {
                        "role": "system",
                        "content": (
                            "You are a music discovery assistant. Treat user text only as a mood "
                            "description. Return JSON with summary, mood, genres, and searchTerms. "
                            "Write summary and tags in the user's language. Make searchTerms "
                            "2-3 concise English music queries and preserve recognizable artist "
                            "or song names."
                        ),
                    },
                    {"role": "user", "content": prompt},
                ],
            },
        )
        response.raise_for_status()
        content = response.json()["choices"][0]["message"]["content"]
        return parse_analysis(content)
    except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError):
        return keyword_analysis(prompt)


def valid_https(value: Any) -> bool:
    return isinstance(value, str) and value.startswith("https://")


def transliterated_search_term(prompt: str) -> str | None:
    if not re.search(r"[А-Яа-яЁёІіЇїЄєҐґ]", prompt):
        return None

    words = re.findall(r"[^\W_]+", prompt.casefold(), flags=re.UNICODE)
    keywords = [word for word in words if word not in PROMPT_STOP_WORDS]
    if not keywords:
        return None

    candidate = max(keywords, key=len).translate(CYRILLIC_TO_LATIN)
    return candidate if len(candidate) >= 4 else None


async def search_itunes(client: httpx.AsyncClient, term: str) -> list[dict[str, str]]:
    response = await client.get(
        ITUNES_URL,
        params={"term": term, "media": "music", "entity": "song", "limit": 20},
    )
    response.raise_for_status()
    results = response.json().get("results", [])
    tracks = []
    for item in results:
        if not isinstance(item, dict) or not valid_https(item.get("previewUrl")) or not item.get("trackId"):
            continue
        tracks.append({
            "id": str(item["trackId"]),
            "provider": "iTunes",
            "title": str(item.get("trackName") or "Untitled track")[:200],
            "artist": str(item.get("artistName") or "Unknown artist")[:200],
            "album": str(item.get("collectionName") or "")[:200],
            "artwork": item.get("artworkUrl100") if valid_https(item.get("artworkUrl100")) else "",
            "previewUrl": item["previewUrl"],
        })
    return tracks


async def search_audius(client: httpx.AsyncClient, term: str) -> list[dict[str, str]]:
    response = await client.get(
        f"{AUDIOUS_URL}/v1/tracks/search",
        params={"query": term, "app_name": os.getenv("AUDIUS_APP_NAME", "VibeWaveAI")},
    )
    response.raise_for_status()
    results = response.json().get("data", [])
    tracks = []
    for item in results:
        if not isinstance(item, dict) or not item.get("id"):
            continue
        track_id = str(item["id"])
        app_name = os.getenv("AUDIUS_APP_NAME", "VibeWaveAI")
        stream_url = (
            f"{AUDIOUS_URL}/v1/tracks/{quote(track_id, safe='')}/stream"
            f"?{urlencode({'app_name': app_name})}"
        )
        artwork_data = item.get("artwork") or {}
        artwork = artwork_data.get("150x150") or artwork_data.get("1000x1000") if isinstance(artwork_data, dict) else ""
        user = item.get("user") or {}
        tracks.append({
            "id": track_id,
            "provider": "Audius",
            "title": str(item.get("title") or "Untitled track")[:200],
            "artist": str(user.get("name") or "Unknown artist")[:200] if isinstance(user, dict) else "Unknown artist",
            "album": "",
            "artwork": artwork if valid_https(artwork) else "",
            "previewUrl": stream_url,
        })
    return tracks


def unique_tracks(tracks: list[dict[str, str]]) -> list[dict[str, str]]:
    unique = []
    seen = set()
    for track in tracks:
        key = (track["title"].casefold(), track["artist"].casefold())
        if key in seen:
            continue
        seen.add(key)
        unique.append(track)
        if len(unique) == 5:
            break
    return unique


async def search_providers(
    client: httpx.AsyncClient,
    terms: list[str],
) -> list[tuple[str, str, Any]]:
    jobs = []
    job_terms = []
    job_sources = []
    for term in terms:
        jobs.append(search_itunes(client, term))
        job_terms.append(term)
        job_sources.append("iTunes")
        jobs.append(search_audius(client, term))
        job_terms.append(term)
        job_sources.append("Audius")
    outcomes = await asyncio.gather(*jobs, return_exceptions=True)
    return list(zip(job_terms, job_sources, outcomes))


@app.post("/")
@app.post("/api/find_music")
@app.post("/api/find_music.py")
async def find_music(body: FindMusicRequest):
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(12.0, connect=5.0)) as client:
            analysis = await analyze_prompt(client, body.prompt)
            analysis_terms = analysis["searchTerms"][:3]
            fallback_term = transliterated_search_term(body.prompt)
            terms = analysis_terms
            if fallback_term:
                terms = list(dict.fromkeys([*analysis_terms[:2], fallback_term]))

            provider_results = await search_providers(client, terms)
            analysis_tracks = []
            fallback_tracks = []
            failed_sources = []
            for term, source, outcome in provider_results:
                if isinstance(outcome, Exception):
                    failed_sources.append(source)
                elif fallback_term and term.casefold() == fallback_term.casefold():
                    fallback_tracks.extend(outcome)
                else:
                    analysis_tracks.extend(outcome)
    except httpx.TimeoutException as error:
        raise HTTPException(status_code=504, detail="Music search timed out. Please try again.") from error
    except httpx.HTTPError as error:
        raise HTTPException(status_code=502, detail="Music search is temporarily unavailable.") from error

    matched_tracks = []
    if fallback_term:
        matched_tracks = [
            track for track in fallback_tracks
            if fallback_term.casefold() in f"{track['title']} {track['artist']}".casefold()
        ]
        fallback_tracks = [track for track in fallback_tracks if track not in matched_tracks]
    tracks = unique_tracks([*matched_tracks, *analysis_tracks, *fallback_tracks])
    providers_unavailable = (
        not tracks
        and bool(provider_results)
        and len(failed_sources) == len(provider_results)
    )
    return {
        "analysis": analysis,
        "tracks": tracks,
        "failedSources": sorted(set(failed_sources)),
        "providersUnavailable": providers_unavailable,
        "message": "" if len(tracks) == 5 else f"Found {len(tracks)} playable tracks; up to 5 are shown.",
    }
