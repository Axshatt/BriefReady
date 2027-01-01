import json
import os
import unittest
from unittest.mock import patch
import httpx

from app.config import Settings
from app.engine import RequirementEngine, llm_draft


class OpenRouterConfigurationTests(unittest.IsolatedAsyncioTestCase):
    async def test_auth_rejection_retries_other_configured_key(self):
        raw = "Users must upload files."
        settings = Settings(analysis_mode="hybrid", llm_api_key="second-key", llm_model="openai/gpt-oss-20b:free",
                            llm_base_url="https://openrouter.ai/api/v1")
        used_keys = []

        class Response:
            def __init__(self, status_code):
                self.status_code = status_code

            def raise_for_status(self):
                if self.status_code != 200:
                    raise httpx.HTTPStatusError("rejected", request=httpx.Request("POST", "https://openrouter.ai/api/v1/chat/completions"), response=httpx.Response(self.status_code))

            def json(self):
                return {"choices": [{"message": {"content": json.dumps({"requirements": [{"title": "Upload", "description": raw, "source_text": raw, "kind": "functional"}], "issues": [], "dependencies": []})}}]}

        class Client:
            async def __aenter__(self): return self
            async def __aexit__(self, *_): pass
            async def post(self, url, *, headers, json):
                used_keys.append(headers["Authorization"])
                return Response(401 if len(used_keys) == 1 else 200)

        with patch.dict(os.environ, {"OPENROUTER_API_KEY": "first-key"}):
            with patch("app.engine.httpx.AsyncClient", return_value=Client()):
                draft = await llm_draft(raw, settings)
        self.assertEqual(len(draft.requirements), 1)
        self.assertEqual(used_keys, ["Bearer first-key", "Bearer second-key"])

    async def test_openrouter_key_takes_priority_for_openrouter_endpoint(self):
        with patch.dict(os.environ, {"OPENROUTER_API_KEY": "fresh-key"}):
            settings = Settings(llm_api_key="stale-key", llm_base_url="https://openrouter.ai/api/v1")
            self.assertEqual(settings.effective_llm_api_key, "fresh-key")
            self.assertEqual(settings.llm_api_keys, ["fresh-key", "stale-key"])

    async def test_protocol_failure_reports_safe_fallback_reason(self):
        settings = Settings(analysis_mode="hybrid", llm_api_key="test-key", llm_model="openai/gpt-oss-20b:free")
        with patch("app.engine.llm_draft", side_effect=httpx.LocalProtocolError("sensitive request details")):
            result = await RequirementEngine(settings).compile("Users can upload files.")
        self.assertEqual(result.engine, "rules")
        self.assertIn("configuration is invalid", result.notice)
        self.assertNotIn("sensitive", result.notice)

    async def test_vault_environment_key_is_used_for_reasoning_request(self):
        raw = "Users must upload files."
        settings = Settings(
            analysis_mode="hybrid",
            llm_api_key=None,
            llm_model="nvidia/nemotron-3.5-lightning:free",
            llm_base_url="https://openrouter.ai/api/v1",
        )
        response_body = {
            "requirements": [{"title": "Upload files", "description": raw, "source_text": raw, "kind": "functional"}],
            "issues": [],
            "dependencies": [],
        }
        calls = []

        class Response:
            def raise_for_status(self):
                pass

            def json(self):
                return {"choices": [{"message": {"content": json.dumps(response_body)}}]}

        class Client:
            async def __aenter__(self):
                return self

            async def __aexit__(self, *_):
                pass

            async def post(self, url, *, headers, json):
                calls.append((url, headers, json))
                return Response()

        with patch.dict(os.environ, {"OPENROUTER_API_KEY": "  test-only-\n vault-key\n"}):
            self.assertTrue(settings.llm_enabled)
            with patch("app.engine.httpx.AsyncClient", return_value=Client()):
                draft = await llm_draft(raw, settings)

        self.assertEqual(draft.requirements[0].source_text, raw)
        self.assertEqual(calls[0][0], "https://openrouter.ai/api/v1/chat/completions")
        self.assertEqual(calls[0][1]["Authorization"], "Bearer test-only-vault-key")
        self.assertEqual(calls[0][2]["reasoning"], {"enabled": True})
        self.assertEqual(calls[0][2]["model"], "nvidia/nemotron-3.5-lightning:free")
