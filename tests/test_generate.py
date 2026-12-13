import os
import unittest
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient

from server.python.generate import app


class GenerateEndpointTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_requires_hugging_face_token(self):
        with patch.dict(os.environ, {"HF_TOKEN": ""}):
            response = self.client.post("/api/generate", json={"prompt": "warm piano", "duration": 6})
        self.assertEqual(response.status_code, 503)
        self.assertIn("HF_TOKEN", response.json()["detail"])

    def test_rejects_empty_prompt_and_out_of_range_duration(self):
        blank_prompt = self.client.post("/api/generate", json={"prompt": "   ", "duration": 6})
        long_duration = self.client.post("/api/generate", json={"prompt": "warm piano", "duration": 45})
        self.assertEqual(blank_prompt.status_code, 422)
        self.assertEqual(long_duration.status_code, 422)

    def test_returns_audio_as_a_json_data_uri(self):
        response = httpx.Response(
            200,
            headers={"content-type": "audio/wav"},
            content=b"wave-bytes",
            request=httpx.Request("POST", "https://router.huggingface.co/test"),
        )
        with patch.dict(os.environ, {"HF_TOKEN": "test-token"}):
            with patch("server.python.generate.httpx.AsyncClient", return_value=FakeAsyncClient(response)):
                result = self.client.post("/api/generate", json={"prompt": "warm piano", "duration": 6})
        self.assertEqual(result.status_code, 200)
        payload = result.json()
        self.assertEqual(payload["audio_data"], "data:audio/wav;base64,d2F2ZS1ieXRlcw==")
        self.assertEqual(payload["format"], "audio/wav")
        self.assertEqual(payload["duration"], 6)

    def test_reports_hugging_face_model_cold_start(self):
        response = httpx.Response(
            503,
            json={"error": "Model is currently loading", "estimated_time": 18},
            request=httpx.Request("POST", "https://router.huggingface.co/test"),
        )
        with patch.dict(os.environ, {"HF_TOKEN": "test-token"}):
            with patch("server.python.generate.httpx.AsyncClient", return_value=FakeAsyncClient(response)):
                result = self.client.post("/api/generate", json={"prompt": "warm piano", "duration": 6})
        self.assertEqual(result.status_code, 503)
        self.assertIn("waking up", result.json()["detail"])
        self.assertIn("18 seconds", result.json()["detail"])


class FakeAsyncClient:
    def __init__(self, response):
        self.response = response

    async def __aenter__(self):
        return self

    async def __aexit__(self, exc_type, exc_value, traceback):
        return False

    async def post(self, *args, **kwargs):
        return self.response


if __name__ == "__main__":
    unittest.main()
