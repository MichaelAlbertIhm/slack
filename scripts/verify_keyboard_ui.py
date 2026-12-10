"""Verify app-owned key dispatch and isolated message persistence, not OS input."""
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
manifest = json.loads((args.package / 'manifest.json').read_text(encoding='utf-8'))
for name, expected in manifest.items():
    assert hashlib.sha256((args.package / name).read_bytes()).hexdigest() == expected, name
for name, size in [('wide-final', (1360, 900)), ('small-final', (1024, 768)), ('packaged-small', (1024, 768))]:
    folder = root / name
    data = json.loads((folder / 'result.json').read_text(encoding='utf-8'))
    assert data['smoke_stage'] == 132, (name, data['smoke_stage'])
    assert data['online'] and data['authenticated']
    assert not (folder / 'stderr.log').read_text(encoding='utf-8').strip()
    events = {r['event']: r for r in data['trace']}
    assert events['keyboard_menu_connection_escape']['returned'] is True
    assert events['keyboard_modal_tab_cycle']['inside'] is True
    assert events['keyboard_multiline_undo_redo']['passed'] is True
    assert events['keyboard_ctrl_enter_sent']['fixture'] is True
    for stage in [120, 121, 122, 123, 124, 125, 126, 127, 128, 129, 130, 132]:
        with Image.open(folder / f'native-stage-{stage}.png') as image:
            assert image.size == size, (name, stage, image.size)
    db = folder / 'workroom-fixture-data/cowork.sqlite3'
    with sqlite3.connect(f'{db.as_uri()}?mode=ro', uri=True) as connection:
        assert connection.execute('SELECT count(*) FROM messages WHERE body=?', ('alpha\nb',)).fetchone()[0] == 1
    launch = json.loads((folder / 'launch.json').read_text(encoding='utf-8-sig'))
    assert launch['binary_sha256'].lower() == manifest['cowork-desktop.exe']
result = {'passed': True, 'cases': 3, 'stage': 132, 'key_path': 'GPUI keydown/text-input/keyup',
          'physical_input_tested': False, 'live_provider_tested': False, 'goal_complete': False,
          'package_files': len(manifest), 'binary_sha256': manifest['cowork-desktop.exe']}
(root / 'keyboard-verified.json').write_text(json.dumps(result, indent=2), encoding='utf-8')
print(json.dumps(result))
