"""Run with the local FastAPI server running: python examples/compile_demo.py"""
import json
import os
import httpx

BASE = os.environ.get("BRIEFREADY_DEMO_URL", "http://127.0.0.1:8000")
raw = "Users must upload files.\nUsers must not upload files.\nThe search experience must be fast."
with httpx.Client(base_url=BASE, timeout=60, trust_env=False,headers={"Authorization":"Bearer "+os.environ["BRIEFREADY_DEMO_ACCESS_TOKEN"]} if os.environ.get("BRIEFREADY_DEMO_ACCESS_TOKEN") else {}) as client:
    r = client.post("/api/v1/compile", json={"raw_brief": raw})
    r.raise_for_status()
    report = r.json()
    print("Initial diagnostics:")
    for d in report["diagnostics"]:
        print(f"{d['severity'].upper()} {d['code']}: {d['title']}")
    conflict = next((d for d in report["diagnostics"] if d["code"] == "BR301"), None)
    if conflict is None:
        raise RuntimeError("Expected a contradiction diagnostic.")
    span_index = next(i for i, span in enumerate(conflict["evidence"]) if "must not" in span["text"])
    r = client.post("/api/v1/compile/fix", json={"raw_brief": raw, "source_hash": report["source_hash"],
        "diagnostic_id": conflict["id"], "operation": "replace", "span_index": span_index,
        "replacement": "Users may upload files."})
    r.raise_for_status()
    preview = r.json()
    print("\nRecompile result:", preview["target_status"])
    print(json.dumps(preview["report"]["summary"], indent=2))
