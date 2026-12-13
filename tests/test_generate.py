import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.generate import app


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


if __name__ == "__main__":
    unittest.main()
