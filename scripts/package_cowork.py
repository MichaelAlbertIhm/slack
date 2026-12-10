"""Assemble a local desktop package without databases, sessions or test evidence."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil

parser = argparse.ArgumentParser()
parser.add_argument('--exe', type=Path, required=True)
parser.add_argument('--output', type=Path, default=Path('dist/cowork-desktop'))
args = parser.parse_args()
app = Path(__file__).resolve().parents[1] / 'apps/cowork-desktop'
output = args.output.resolve()
output.mkdir(parents=True, exist_ok=True)
executable = output / 'cowork-desktop.exe'
if not executable.exists() or hashlib.sha256(executable.read_bytes()).digest() != hashlib.sha256(args.exe.read_bytes()).digest():
    shutil.copy2(args.exe, executable)
for folder in ('host', 'assets'):
    shutil.copytree(app / folder, output / folder, dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns('__pycache__', '*.pyc', '*.db', '*.sqlite*',
                                                 '*.local.json', 'client_secret*.json', '.env*', 'data', 'tests'))
for name in ('README.md', 'DESIGN.md', 'Run-Cowork.cmd'):
    shutil.copy2(app / name, output / name)
manifest = {str(p.relative_to(output)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in output.rglob('*') if p.is_file() and p.name != 'manifest.json'
            and '__pycache__' not in p.parts and p.suffix != '.pyc'}
(output / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
print(f'Packaged {len(manifest)} files at {output}')
