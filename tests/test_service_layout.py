import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from api.find_music import app as find_entry
from api.generate import app as generate_entry
from server.python.find_music import app as find_implementation
from server.python.generate import app as generate_implementation
from server.python_service import app as local_service


class ServiceLayoutTests(unittest.TestCase):
    def test_vercel_entries_import_the_server_implementations(self):
        self.assertIs(find_entry, find_implementation)
        self.assertIs(generate_entry, generate_implementation)

    def test_local_service_mounts_find_and_generate_routes(self):
        client = TestClient(local_service)
        invalid_find = client.post("/api/find_music", json={"prompt": " "})
        with patch.dict(os.environ, {"HF_TOKEN": ""}):
            unavailable_generation = client.post(
                "/api/generate",
                json={"prompt": "warm piano", "duration": 6},
            )

        self.assertEqual(invalid_find.status_code, 422)
        self.assertEqual(unavailable_generation.status_code, 503)
        self.assertIn("HF_TOKEN", unavailable_generation.json()["detail"])


if __name__ == "__main__":
    unittest.main()
