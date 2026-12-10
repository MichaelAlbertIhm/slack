"""Validate sustained-session evidence; distinguish native handlers from real input."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3

from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('evidence', type=Path)
parser.add_argument('--package', type=Path, required=True)
args = parser.parse_args()


def report(case, stage, frames, dimensions):
    folder = args.evidence / case
    data = json.loads((folder / 'result.json').read_text(encoding='utf-8'))
    assert data['smoke_stage'] == stage, (case, data['smoke_stage'])
    assert data['authenticated'] and data['online']
    assert set(frames) <= set(data['captured_stages']), case
    assert not (folder / 'stderr.log').read_text(encoding='utf-8').strip(), case
    for frame in frames:
        with Image.open(folder / f'native-stage-{frame}.png') as image:
            assert image.size == dimensions, (case, frame, image.size)
    return data, {r['event']: r for r in data['trace']}


for case, dimensions in [('wide', (1360, 900)), ('narrow', (1024, 900)), ('packaged-small', (1024, 768))]:
    _, events = report(case, 84, [41, 62, 70, 71, 76, 80, 84], dimensions)
    assert all(events['multiline_editor_model']['result'].values())
    assert events['draft_sqlite_saved']['revision'] > 0
    assert events['import_draft_is_task']['mode'] is True
_, events = report('restart', 86, [86], (1024, 900))
assert events['draft_process_restart_restored']['passed'] is True
_, events = report('connections', 99, [90, 91, 92, 94, 95, 96, 97, 99], (1024, 900))
assert events['connection_pagination']['targets'] == 2
assert events['connection_pagination']['cursor_empty']
assert events['connection_first_request_completed']['synthetic'] is True
live, events = report('live-codex-fixed', 99, [95, 96, 97, 99], (1024, 900))
assert events['connection_first_request_completed']['synthetic'] is False
assert len(live['tasks']) == 1
assert live['tasks'][0]['state'] == 'completed'
assert live['tasks'][0]['result']['text'] == 'DORKA_LIVE_CONNECTION_OK'
database = args.evidence / 'live-codex-fixed/workroom-fixture-live-data/cowork.sqlite3'
with sqlite3.connect(f'{database.as_uri()}?mode=ro', uri=True) as connection:
    kinds = [r[0] for r in connection.execute('SELECT kind FROM provider_events')]
assert kinds.count('dispatch.sending') == 1
assert kinds.count('turn.accepted') == 1
assert kinds.count('turn.completed') == 1
manifest = json.loads((args.package / 'manifest.json').read_text(encoding='utf-8'))
for name, digest in manifest.items():
    assert hashlib.sha256((args.package / name).read_bytes()).hexdigest() == digest, name
assert 'licenses\\GPUI-APACHE-2.0.txt' in manifest or 'licenses/GPUI-APACHE-2.0.txt' in manifest
result = {'passed': True, 'native_viewports': [[1360,900],[1024,900],[1024,768]],
    'draft_restart_restored': True, 'live_codex_requests': 1,
    'live_codex_reply': 'DORKA_LIVE_CONNECTION_OK', 'google_login_tested': False,
    'physical_input_ime_accessibility_tested': False, 'goal_complete': False,
    'package_files': len(manifest), 'binary_sha256': manifest['cowork-desktop.exe']}
(args.evidence / 'verified.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
print(json.dumps(result))
