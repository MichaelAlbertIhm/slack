"""Check persisted smoke results, rather than treating command acceptance as success."""
import argparse
import hashlib
import json
from pathlib import Path
import sqlite3

parser = argparse.ArgumentParser()
parser.add_argument('evidence', type=Path)
parser.add_argument('--package', type=Path, default=Path('dist/cowork-desktop'))
parser.add_argument('--signed-out', action='store_true')
args = parser.parse_args()
root = args.evidence.resolve()
report = json.loads((root / 'result.json').read_text(encoding='utf-8'))
if args.signed_out:
    assert report['smoke_stage'] == 0 and report['online'] is True
    assert report['authenticated'] is False
    assert report['rooms'] == 0 and report['agents'] == 0 and report['tasks'] == []
    assert report['captured_stages'] == [0]
    assert (root / 'native-stage-0.png').stat().st_size > 10000
    with sqlite3.connect((root / 'data/cowork.sqlite3').as_uri() + '?mode=ro', uri=True) as db:
        assert db.execute('SELECT count(*) FROM users').fetchone()[0] == 0
        assert db.execute('SELECT count(*) FROM sessions').fetchone()[0] == 0
    print(json.dumps({'passed': True, 'scenario': 'signed-out', 'implicit_users': 0,
                      'native_captures': [0], 'live_google_sign_in': False}))
    raise SystemExit(0)
assert report['smoke_stage'] == 13 and report['online'] is True
assert set(report['captured_stages']) == {5, 9, 10, 11, 13}
assert report['orca_sessions'] > 0
assert {t['state'] for t in report['tasks']} == {'completed', 'stopped'}
events = [t['event'] for t in report['trace']]
assert 'binding_persisted_without_sending' in events
with sqlite3.connect((root / 'data/cowork.sqlite3').as_uri() + '?mode=ro', uri=True) as db:
    tasks = db.execute('SELECT state,body,snapshot FROM tasks').fetchall()
    assert len(tasks) == 2
    complete = next(t for t in tasks if t[0] == 'completed')
    assert complete[1].endswith('첫 번째 문단\n\n두 번째 문단 · 줄바꿈 보존')
    assert all(json.loads(json.loads(t[2])['binding']).get('provider') != 'orca' for t in tasks)
    binding = json.loads(db.execute('SELECT binding FROM agents').fetchone()[0])
    assert binding['provider'] == 'orca' and binding['orca_session_id']
    messages = db.execute('SELECT count(*) FROM messages').fetchone()[0]
    assert messages >= 1
for stage in report['captured_stages']:
    assert (root / f'native-stage-{stage}.png').stat().st_size > 10000
manifest = json.loads((args.package / 'manifest.json').read_text(encoding='utf-8'))
for name, digest in manifest.items():
    assert hashlib.sha256((args.package / name).read_bytes()).hexdigest() == digest, name
verified = {'passed': True, 'smoke_stage': report['smoke_stage'], 'task_states': [t[0] for t in tasks],
            'multiline_preserved': True, 'orca_sessions_listed': report['orca_sessions'],
            'orca_binding_persisted': True, 'orca_task_sends': 0, 'native_captures': report['captured_stages'],
            'package_hashes_verified': len(manifest), 'binary_sha256': manifest['cowork-desktop.exe'],
            'input_method': 'app-owned handlers; no external pointer, keyboard or IME verification'}
(root / 'verified.json').write_text(json.dumps(verified, ensure_ascii=False, indent=2), encoding='utf-8')
print(json.dumps(verified, ensure_ascii=False, indent=2))
