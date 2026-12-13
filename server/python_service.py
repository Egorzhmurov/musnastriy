import os

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from server.python.find_music import app as find_music_app
from server.python.generate import app as generate_app

app = FastAPI(title="VibeWave Local Python API", docs_url=None, redoc_url=None)
allowed_origins = [
    origin.strip()
    for origin in os.getenv("ALLOWED_ORIGINS", "http://localhost:3000").split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

app.mount("/api/find_music", find_music_app)
app.mount("/api/generate", generate_app)
