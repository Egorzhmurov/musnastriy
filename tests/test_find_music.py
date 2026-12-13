import json
import os
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from server.python.find_music import app, transliterated_search_term


class FakeAsyncClient:
    def __init__(self, get_results, post_response=None, get_error=False, results_by_term=None):
        self.get_results = get_results
        self.post_response = post_response
        self.get_error = get_error
        self.results_by_term = results_by_term or {}
        self.requests = []

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        return False

    async def post(self, url, **kwargs):
        self.requests.append(("POST", str(url)))
        return self.post_response

    async def get(self, url, params=None, **kwargs):
        self.requests.append(("GET", str(url), params))
        if self.get_error:
            request = httpx.Request("GET", str(url))
            raise httpx.ConnectError("provider unavailable", request=request)
        if "itunes.apple.com" in str(url):
            term = (params or {}).get("term")
            return httpx.Response(
                200,
                json={"results": self.results_by_term.get(
                    ("itunes", term),
                    self.get_results["itunes"],
                )},
                request=httpx.Request("GET", str(url)),
            )
        term = (params or {}).get("query")
        return httpx.Response(
            200,
            json={"data": self.results_by_term.get(
                ("audius", term),
                self.get_results["audius"],
            )},
            request=httpx.Request("GET", str(url)),
        )


def itunes_track(track_id, title, preview_url="https://audio.example.test/preview.mp3"):
    return {
        "trackId": track_id,
        "trackName": title,
        "artistName": f"Artist {track_id}",
        "collectionName": "Test album",
        "previewUrl": preview_url,
        "artworkUrl100": "https://images.example.test/art.jpg",
    }


def audius_track(track_id, title, artist=None):
    return {
        "id": track_id,
        "title": title,
        "user": {"name": artist or f"Artist {track_id}"},
        "artwork": {"150x150": "https://images.example.test/art.jpg"},
    }


class FindMusicEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        endpoint_patcher = patch("server.python.find_music.AUDIOUS_URL", "https://api.audius.test")
        endpoint_patcher.start()
        self.addCleanup(endpoint_patcher.stop)
        patcher = patch.dict(os.environ, {
            "AUDIUS_APP_NAME": "VibeWaveTest",
        })
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_returns_five_unique_playable_tracks_without_deepseek_key(self):
        fake = FakeAsyncClient({
            "itunes": [
                itunes_track("1", "Shared Song"),
                itunes_track("2", "Second Song"),
                itunes_track("3", "Third Song"),
            ],
            "audius": [
                audius_track("a", "Shared Song", "Artist 1"),
                audius_track("b", "Fourth Song"),
                audius_track("c", "Fifth Song"),
                audius_track("d", "Sixth Song"),
            ],
        })
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}):
            with patch("server.python.find_music.httpx.AsyncClient", return_value=fake):
                response = self.client.post("/api/find_music", json={"prompt": "rainy afternoon jazz"})

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertTrue(payload["analysis"]["fallback"])
        self.assertEqual(len(payload["tracks"]), 5)
        identities = {(track["title"].casefold(), track["artist"].casefold()) for track in payload["tracks"]}
        self.assertEqual(len(identities), 5)
        self.assertTrue(all(track["previewUrl"].startswith("https://") for track in payload["tracks"]))
        self.assertTrue(any("itunes.apple.com" in request[1] for request in fake.requests))
        self.assertTrue(any("api.audius.test" in request[1] for request in fake.requests))

    def test_deepseek_failure_falls_back_and_music_provider_failures_are_reported(self):
        request = httpx.Request("POST", "https://api.deepseek.com/chat/completions")
        fake = FakeAsyncClient(
            {"itunes": [], "audius": []},
            post_response=httpx.Response(503, json={"error": "unavailable"}, request=request),
            get_error=True,
        )
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "test-key"}):
            with patch("server.python.find_music.httpx.AsyncClient", return_value=fake):
                response = self.client.post("/api/find_music", json={"prompt": "dreamy electronic music"})

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertTrue(payload["analysis"]["fallback"])
        self.assertTrue(payload["providersUnavailable"])
        self.assertEqual(payload["failedSources"], ["Audius", "iTunes"])
        self.assertEqual(payload["tracks"], [])

    def test_filters_non_https_previews_and_reports_insufficient_results(self):
        fake = FakeAsyncClient({
            "itunes": [
                itunes_track("1", "Playable", "https://audio.example.test/preview.mp3"),
                itunes_track("2", "Not secure", "http://audio.example.test/preview.mp3"),
            ],
            "audius": [],
        })
        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": ""}):
            with patch("server.python.find_music.httpx.AsyncClient", return_value=fake):
                response = self.client.post("/", json={"prompt": "ambient piano"})

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()["tracks"]), 1)
        self.assertIn("Found 1 playable tracks", response.json()["message"])

    def test_prioritizes_transliterated_artist_match_for_cyrillic_prompts(self):
        analysis = {
            "summary": "Energetic Russian trap.",
            "mood": ["энергичный"],
            "genres": ["рэп"],
            "searchTerms": ["дерзкий русский трэп", "ироничный поп-рэп", "энергичный клауд-рэп"],
        }
        request = httpx.Request("POST", "https://api.deepseek.com/chat/completions")
        deepseek_response = httpx.Response(
            200,
            json={"choices": [{"message": {"content": json.dumps(analysis, ensure_ascii=False)}}]},
            request=request,
        )
        generic_tracks = [
            itunes_track(f"generic-{index}", f"Generic Song {index}")
            for index in range(5)
        ]
        artist_track = itunes_track("artist-1", "Artist track")
        artist_track["artistName"] = "Morgenshtern"
        fake = FakeAsyncClient(
            {"itunes": generic_tracks, "audius": []},
            post_response=deepseek_response,
            results_by_term={
                ("itunes", "morgenshtern"): [artist_track],
            },
        )

        with patch.dict(os.environ, {"DEEPSEEK_API_KEY": "test-key"}):
            with patch("server.python.find_music.httpx.AsyncClient", return_value=fake):
                response = self.client.post("/api/find_music", json={"prompt": "Моргенштерн вайб"})

        self.assertEqual(transliterated_search_term("Моргенштерн вайб"), "morgenshtern")
        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertEqual(payload["tracks"][0]["id"], "artist-1")
        self.assertEqual(len(payload["tracks"]), 5)
        self.assertTrue(any(
            request[0] == "GET"
            and request[2].get("term") == "morgenshtern"
            for request in fake.requests
        ))


if __name__ == "__main__":
    unittest.main()
