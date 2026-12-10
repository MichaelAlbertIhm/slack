"""Check native fixture evidence and packaged files without real account data."""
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
root = args.evidence.resolve()
for case, dimensions in [('final-wide', (1360, 900)), ('packaged-small', (1024, 768))]:
    folder = root / case
    result = json.loads((folder / 'result.json').read_text(encoding='utf-8'))
    assert result['smoke_stage'] == 145 and result['authenticated'] and result['online']
    assert not (folder / 'stderr.log').read_text(encoding='utf-8').strip()
    trace = {row['event']: row for row in result['trace']}
    assert trace['task_history_second_page']['count'] == 40
    assert trace['task_history_old_result_found']['recoverable'] is True
    assert trace['task_history_receipt_recovered']['synthetic'] is True
    assert trace['task-recover']['result']['resent'] is False
    for stage in (140, 141, 143, 145):
        with Image.open(folder / f'native-stage-{stage}.png') as screenshot:
            assert screenshot.size == dimensions
    db = folder / 'workroom-fixture-history/cowork.sqlite3'
    with sqlite3.connect(f'{db.as_uri()}?mode=ro', uri=True) as c:
        assert c.execute('SELECT count(*) FROM tasks').fetchone()[0] == 126
        state, payload = c.execute("SELECT state,result FROM tasks WHERE client_id='fixture-old-task'").fetchone()
        assert state == 'completed'
        assert json.loads(payload)['recovery_count'] == 1
        assert c.execute("SELECT count(*) FROM audit WHERE action='task.recovery_requested'").fetchone()[0] == 1
manifest = json.loads((args.package / 'manifest.json').read_text(encoding='utf-8'))
assert any(name.replace('\\', '/') == 'host/task_control.py' for name in manifest)
for name, digest in manifest.items():
    assert hashlib.sha256((args.package / name).read_bytes()).hexdigest() == digest, name
report = {'passed': True, 'native_cases': 2, 'tasks_per_case': 126, 'physical_input_tested': False,
          'provider': 'synthetic receipt only', 'package_files': len(manifest),
          'binary_sha256': manifest['cowork-desktop.exe']}
(root / 'verified.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report))
