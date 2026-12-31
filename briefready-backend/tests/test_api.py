import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import httpx
from fastapi.testclient import TestClient
from app.config import Settings
from app.main import create_app
from app.engine import Draft, DraftDependency, DraftRequirement, materialize
from app.models import RequirementKind

BASE = "/api/v1/projects"
SAMPLE = """Build an online store.
Users must browse products.
Users must add products to the cart.
Users must checkout.
Payment should be secure.
The site must be fast."""


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app(Settings(auth_mode="dev", db_path=str(Path(self.temp.name) / "test.db"), llm_api_key=None, llm_model=None))
        self.context = TestClient(self.app)
        self.client = self.context.__enter__()

    def tearDown(self):
        self.context.__exit__(None, None, None)
        self.temp.cleanup()

    def create(self, brief=SAMPLE):
        response = self.client.post(BASE, json={"title": "Store prototype", "raw_brief": brief})
        self.assertEqual(response.status_code, 201, response.text)
        return response.json()

    def test_lifecycle(self):
        self.assertEqual(self.client.get("/health").json()["status"], "ok")
        project = self.create()
        path = BASE + "/" + project["id"]
        self.assertEqual(project["revision"], 1)
        self.assertGreaterEqual(len(project["analysis"]["requirements"]), 5)
        self.assertFalse(project["analysis"]["ready"])
        self.assertEqual(project["analysis"]["engine"], "rules")
        self.assertTrue(all(r["source_text"] in SAMPLE for r in project["analysis"]["requirements"]))
        self.assertEqual(self.client.get(BASE).json()[0]["id"], project["id"])
        self.assertEqual(self.client.get(path).json(), project)
        graph = self.client.get(path + "/graph").json()
        node_ids = {n["id"] for n in graph["nodes"]}
        self.assertTrue(graph["edges"])
        self.assertTrue(any(e["type"] == "dependency" for e in graph["edges"]))
        self.assertTrue(all(e["source"] in node_ids and e["target"] in node_ids for e in graph["edges"]))
        q = self.client.get(path + "/questions").json()[0]
        result = self.client.post(path + "/resolve", json={"question_id": q["id"], "answer": "Prototype uses a mock checkout and manual verification.", "expected_revision": 1})
        self.assertEqual(result.status_code, 200, result.text)
        updated = result.json()
        self.assertEqual(updated["revision"], 2)
        self.assertEqual(len(updated["analysis"]["decisions"]), 1)
        self.assertGreaterEqual(updated["analysis"]["readiness_score"], project["analysis"]["readiness_score"])
        self.assertNotIn(q["id"], [item["id"] for item in self.client.get(path + "/questions").json()])
        self.assertEqual(self.client.post(path + "/resolve", json={"question_id": q["id"], "answer": "Old version", "expected_revision": 1}).status_code, 409)
        self.assertEqual(self.client.post(path + "/resolve", json={"question_id": q["id"], "answer": "New answer", "expected_revision": 2}).status_code, 422)
        self.assertIn("Recorded decisions", self.client.get(path + "/brief.md").text)
        brief = self.client.get(path + "/brief").json()
        self.assertEqual(brief["revision"], 2)
        self.assertEqual(len(brief["decisions"]), 1)
        self.assertEqual([x["revision"] for x in self.client.get(path + "/history").json()], [2, 1])
        self.assertEqual(self.client.get(path + "/history/1").json(), project)
        unchanged = self.client.post(path + "/compile", json={"expected_revision": 2}).json()
        self.assertEqual(unchanged["revision"], 3)
        self.assertEqual(len(unchanged["analysis"]["decisions"]), 1)
        changed = self.client.post(path + "/compile", json={"raw_brief": "Users must view their order history.", "expected_revision": 3}).json()
        self.assertEqual(changed["revision"], 4)
        self.assertEqual(changed["analysis"]["decisions"], [])
        self.assertTrue(changed["analysis"]["ready"])
        self.assertEqual(self.client.get(path + "/history/2").json(), updated)

    def test_conflict_remains_blocked(self):
        project = self.create("Users must upload files. Users must not upload files.")
        path = BASE + "/" + project["id"]
        conflicts = [i for i in project["analysis"]["issues"] if i["kind"] == "conflict"]
        self.assertEqual(len(conflicts), 1)
        response = self.client.post(path + "/resolve", json={"question_id": conflicts[0]["question_id"], "answer": "Allow uploads.", "expected_revision": 1})
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.json()["analysis"]["ready"])
        recompile = self.client.post(path + "/compile", json={"expected_revision": 2}).json()
        self.assertFalse(recompile["analysis"]["ready"])
        fixed = self.client.post(path + "/compile", json={"raw_brief": "Users must upload files.", "expected_revision": 3}).json()
        self.assertTrue(fixed["analysis"]["ready"])

    def test_validation_and_not_found(self):
        self.assertEqual(self.client.post(BASE, json={"title": " ", "raw_brief": "abc"}).status_code, 422)
        self.assertEqual(self.client.get(BASE + "/missing").status_code, 404)
        self.assertEqual(self.client.get(BASE + "/missing/history/1").status_code, 404)
        p = self.create()
        self.assertEqual(self.client.post(BASE + "/" + p["id"] + "/resolve", json={"question_id": "missing", "answer": "Yes", "expected_revision": 1}).status_code, 404)

    def test_persistence_across_restart(self):
        p = self.create()
        other = create_app(Settings(auth_mode="dev", db_path=self.app.state.repository.db_path, llm_api_key=None, llm_model=None))
        with TestClient(other) as client:
            self.assertEqual(client.get(BASE + "/" + p["id"]).json(), p)

    def test_llm_failure_fallback(self):
        app = create_app(Settings(auth_mode="dev", db_path=str(Path(self.temp.name) / "llm.db"), analysis_mode="hybrid", llm_api_key="test-only", llm_model="test-model"))
        with patch("app.engine.llm_draft", side_effect=httpx.ConnectError("offline")):
            with TestClient(app) as client:
                result = client.post(BASE, json={"title": "Fallback", "raw_brief": SAMPLE}).json()
        self.assertEqual(result["analysis"]["engine"], "rules")
        self.assertIn("fallback", result["analysis"]["notice"])

    def test_explicit_cycle(self):
        draft = Draft(requirements=[DraftRequirement(title=x, description=x, source_text=x, kind=RequirementKind.FUNCTIONAL) for x in ["Feature A", "Feature B"]],
                      issues=[], dependencies=[DraftDependency(prerequisite_index=0, dependent_index=1, reason="A first", confidence="explicit"),
                                              DraftDependency(prerequisite_index=1, dependent_index=0, reason="B first", confidence="explicit")])
        analysis = materialize(draft, "rules", [])
        self.assertFalse(analysis.ready)
        self.assertTrue(any(i.kind == "dependency" for i in analysis.issues))


if __name__ == "__main__":
    unittest.main()
