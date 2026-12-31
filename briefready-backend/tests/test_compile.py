import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient
from app.config import Settings
from app.main import create_app
from app.engine import Draft, DraftRequirement
from app.models import RequirementKind

COMPILE = "/api/v1/compile"
FIX = COMPILE + "/fix"


class CompileModeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.app = create_app(Settings(auth_mode="dev", db_path=str(Path(self.temp.name) / "compiler.db"), llm_api_key=None, llm_model=None))
        self.client = TestClient(self.app)
        self.client.__enter__()

    def tearDown(self):
        self.client.__exit__(None, None, None)
        self.temp.cleanup()

    def compile(self, raw):
        result = self.client.post(COMPILE, json={"raw_brief": raw})
        self.assertEqual(result.status_code, 200, result.text)
        return result.json()

    def fix(self, raw, report, diagnostic, operation, replacement, span_index=None):
        return self.client.post(FIX, json={"raw_brief": raw, "source_hash": report["source_hash"],
            "diagnostic_id": diagnostic["id"], "operation": operation, "span_index": span_index, "replacement": replacement})

    def test_source_offsets_and_summary(self):
        raw = "  📋 Build an online store.\n- Users must browse products.\n- Users must upload files.\n- Users must not upload files.\n- Search must be fast.\n"
        report = self.compile(raw)
        self.assertEqual(report["summary"]["errors"], 1)
        self.assertEqual(report["summary"]["warnings"], 1)
        self.assertEqual(report["offset_encoding"], "unicode_codepoint")
        conflict = next(d for d in report["diagnostics"] if d["code"] == "BR301")
        self.assertEqual(len(conflict["evidence"]), 2)
        self.assertEqual({s["start_line"] for s in conflict["evidence"]}, {3, 4})
        for row in report["requirements"]:
            for s in row["evidence"]:
                self.assertEqual(raw[s["start_offset"]:s["end_offset"]], s["text"])
                self.assertEqual(s["start_line"], raw.count("\n", 0, s["start_offset"]) + 1)
        self.assertEqual(self.client.get("/api/v1/projects").json(), [])  # stateless

    def test_fix_conflict_then_vague_requirement(self):
        raw = "Users must upload files.\nUsers must not upload files.\nSearch must be fast."
        report = self.compile(raw)
        conflict = next(d for d in report["diagnostics"] if d["code"] == "BR301")
        response = self.fix(raw, report, conflict, "replace", "Users may upload files.", 1)
        self.assertEqual(response.status_code, 200, response.text)
        fixed = response.json()
        self.assertEqual(fixed["target_status"], "not_detected_after_recompile")
        self.assertEqual(fixed["report"]["summary"]["errors"], 0)
        self.assertIn(conflict["id"], fixed["removed_diagnostic_ids"])
        warning = next(d for d in fixed["report"]["diagnostics"] if d["code"] == "BR101")
        second = self.fix(fixed["raw_brief"], fixed["report"], warning, "replace", "Search must return results in under 2 seconds.", 0)
        self.assertEqual(second.status_code, 200, second.text)
        self.assertTrue(second.json()["report"]["ready"])
        self.assertEqual(second.json()["report"]["readiness_score"], 100)

    def test_reworded_ambiguity_is_still_detected(self):
        raw = "Users must browse products.\nSearch must be fast."
        report = self.compile(raw)
        warning = next(d for d in report["diagnostics"] if d["code"] == "BR101")
        response = self.fix(raw, report, warning, "replace", "Search must be quick.", 0)
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["target_status"], "still_detected")

    def test_append_missing_decision(self):
        raw = "Users must browse products.\nUsers must checkout."
        report = self.compile(raw)
        payment = next(d for d in report["diagnostics"] if d["code"] == "BR202")
        response = self.fix(raw, report, payment, "append", "Payments must use mock payments for the prototype.")
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["report"]["summary"]["missing_decisions"], 0)
        self.assertEqual(response.json()["target_status"], "not_detected_after_recompile")

    def test_reject_stale_source_and_bad_edit(self):
        raw = "Users must browse products.\nSearch must be fast."
        report = self.compile(raw)
        warning = next(d for d in report["diagnostics"] if d["code"] == "BR101")
        self.assertEqual(self.fix(raw+"!",report,warning,"replace","Search must return in 2 seconds.",0).status_code,409)
        self.assertEqual(self.fix(raw,report,warning,"replace","Search must return in 2 seconds.",999).status_code,422)
        self.assertEqual(self.fix(raw,report,warning,"append","Search must return in 2 seconds.").status_code,422)
        self.assertEqual(self.fix(raw,report,warning,"replace",warning["evidence"][0]["text"],0).status_code,422)
        self.assertEqual(self.client.post(COMPILE,json={"raw_brief":"     "}).status_code,422)

    def test_measured_criteria_and_separate_roles(self):
        raw = "Admins must upload files.\nGuests must not upload files.\nSearch must be fast and return in 2 seconds.\nAll traffic must be secure over HTTPS."
        data = self.compile(raw)
        self.assertFalse(any(d["code"] in {"BR101", "BR301"} for d in data["diagnostics"]))
        self.assertTrue(data["ready"])

    def test_incompatible_numeric_bounds(self):
        data = self.compile("Users must browse products.\nResponse time must be at least 5 seconds.\nResponse time must be at most 2 seconds.")
        conflict = next(d for d in data["diagnostics"] if d["code"] == "BR302")
        self.assertEqual(conflict["severity"], "error")
        self.assertEqual(len(conflict["evidence"]), 2)

    def test_duplicate_variation_and_delete(self):
        raw = "Users must upload files.\nusers must upload files!"
        data = self.compile(raw)
        d = next(d for d in data["diagnostics"] if d["code"] == "BR401")
        self.assertEqual(len(d["evidence"]), 2)
        response = self.fix(raw,data,d,"replace","",1)
        self.assertEqual(response.status_code,200,response.text)
        self.assertFalse(any(d["code"]=="BR401" for d in response.json()["report"]["diagnostics"]))

    def test_coverage_limit_and_oversized_statement(self):
        data = self.compile("\n".join(f"Users must view item {i}." for i in range(81)))
        self.assertFalse(data["ready"])
        self.assertTrue(any(d["code"] == "BR204" for d in data["diagnostics"]))
        oversized = self.compile("Users must upload " + "a" * 3000)
        self.assertFalse(oversized["ready"])
        self.assertTrue(any(d["code"] == "BR205" for d in oversized["diagnostics"]))

    def test_semantic_model_cannot_hide_mechanical_conflict(self):
        raw = "Users must upload files. Users must not upload files."
        draft = Draft(requirements=[DraftRequirement(title="Allow uploads", description="Users can upload files.",
            source_text="Users must upload files.", kind=RequirementKind.FUNCTIONAL)], issues=[], dependencies=[])
        app = create_app(Settings(auth_mode="dev", db_path=str(Path(self.temp.name) / "semantic.db"), analysis_mode="hybrid", llm_api_key="test-only", llm_model="test-model"))
        with patch("app.engine.llm_draft", return_value=draft):
            with TestClient(app) as client:
                result = client.post(COMPILE, json={"raw_brief": raw}).json()
        self.assertEqual(result["engine"], "llm")
        self.assertFalse(result["ready"])
        self.assertTrue(any(d["code"] == "BR301" for d in result["diagnostics"]))

    def test_persisted_project_report(self):
        raw = "Users must upload files.\nSearch must be fast."
        project = self.client.post("/api/v1/projects", json={"title": "Demo", "raw_brief": raw}).json()
        report = self.client.get(f"/api/v1/projects/{project['id']}/diagnostics").json()
        self.assertEqual(report["readiness_score"], project["analysis"]["readiness_score"])
        self.assertEqual(report["summary"]["warnings"], 1)
        self.assertEqual(self.client.get("/api/v1/projects/missing/diagnostics").status_code, 404)


if __name__ == "__main__":
    unittest.main()
