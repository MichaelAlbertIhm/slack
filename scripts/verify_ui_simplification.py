"""Verify isolated native render/handler evidence; not a physical input test."""
import argparse
import hashlib
import json
from pathlib import Path

from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument("evidence", type=Path)
parser.add_argument("--width", type=int, required=True)
parser.add_argument("--package", type=Path, required=True)
args = parser.parse_args()
report = json.loads((args.evidence / "result.json").read_text(encoding="utf-8"))
assert report["online"] is True and report["authenticated"] is True
assert report["smoke_stage"] == 78, report["smoke_stage"]
required = {41, 44, 49, 52, 60, 62, 70, 71, 72, 73, 74, 75, 76, 77, 78}
assert required <= set(report["captured_stages"])
for stage in required:
    with Image.open(args.evidence / f"native-stage-{stage}.png") as image:
        assert image.size == (args.width, 900), (stage, image.size)
events = {event["event"]: event for event in report["trace"]}
assert events["import_draft_is_task"]["mode"] is True
assert events["history_import_open_and_context_draft"]["no_provider_send"] is True
assert events["conversation_multiline_request_saved"]["draft_cleared"] is True
assert "worker_skill_toggle_persisted" in events
assert "local_api_settings_saved_key_hidden" in events
assert "progressive_disclosure_rendered" in events
errors = (args.evidence / "stderr.log").read_text(encoding="utf-8")
assert not errors.strip(), errors
manifest = json.loads((args.package / "manifest.json").read_text(encoding="utf-8"))
for name, digest in manifest.items():
    assert hashlib.sha256((args.package / name).read_bytes()).hexdigest() == digest, name
verified = {
    "passed": True,
    "viewport": [args.width, 900],
    "captured_stages": sorted(report["captured_stages"]),
    "scenario": "app-owned GPUI rendering and handlers with synthetic provider responses",
    "import_opens_task_draft": True,
    "live_provider_execution_tested": False,
    "physical_mouse_keyboard_ime_tested": False,
    "package_files_verified": len(manifest),
    "binary_sha256": manifest["cowork-desktop.exe"],
}
(args.evidence / "verified.json").write_text(
    json.dumps(verified, ensure_ascii=False, indent=2), encoding="utf-8"
)
print(json.dumps(verified, ensure_ascii=False))
