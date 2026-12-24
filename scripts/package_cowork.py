"""Assemble a local desktop package without databases, sessions or test evidence."""
import re
import argparse
import hashlib
import json
from pathlib import Path
import shutil

parser = argparse.ArgumentParser()
parser.add_argument('--exe', type=Path, required=True)
parser.add_argument('--output', type=Path, default=Path('dist/cowork-desktop'))
parser.add_argument('--web-dir', type=Path, help='Include built production web assets (no fixture or account data)')
args = parser.parse_args()
app = Path(__file__).resolve().parents[1] / 'apps/cowork-desktop'
output = args.output.resolve()
output.mkdir(parents=True, exist_ok=True)
executable = output / 'cowork-desktop.exe'
if not executable.exists() or hashlib.sha256(executable.read_bytes()).digest() != hashlib.sha256(args.exe.read_bytes()).digest():
    shutil.copy2(args.exe, executable)
for folder in ('host', 'assets'):
    shutil.copytree(app / folder, output / folder, dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns('__pycache__', '.pytest_cache', '*.pyc', '*.db', '*.sqlite*',
                                                 '*.local.json', 'client_secret*.json', '.env*', 'data', 'tests'))
for name in ('README.md', 'DESIGN.md', 'Run-Cowork.cmd'):
    shutil.copy2(app / name, output / name)
docs = app.parents[1] / 'docs'
shutil.copy2(docs / 'ORCA-RECOVERY-AND-REVIEW.md', output / 'ORCA-RECOVERY-AND-REVIEW.md')
shutil.copy2(docs / 'THIRD-PARTY-INPUT.md', output / 'THIRD-PARTY-INPUT.md')
for name in ('DORKA-DESIGN-GUIDE.md', 'DORKA-T3-UI-REFERENCE.md', 'DORKA-UI-COMPARISON.md', 'DORKA-UI-REMEDIATION.md', 'DORKA-SESSION-GOAL.md', 'ORCA-GAP-IMPLEMENTATION.md', 'VALIDATION.md'):
    shutil.copy2(docs / name, output / name)
shutil.copytree(docs / 'licenses', output / 'licenses', dirs_exist_ok=True)
if args.web_dir:
    web = output / 'web'
    web.mkdir(exist_ok=True)
    for name in ('dorka.js', 'dorka-3d.js', 'dorka-web-design.css'):
        shutil.copy2(args.web_dir / name, web / name)
    for subdir,pattern in (('assets','*'),('font-licenses','*.txt')):
        if (args.web_dir / subdir).is_dir():
            (web / subdir).mkdir(exist_ok=True)
            for item in (args.web_dir / subdir).glob(pattern):
                if subdir=='assets' and not re.fullmatch(r'[a-f0-9]{64}\.(?:png|woff2|glb)', item.name):
                    raise ValueError('Unexpected static resource')
                if not item.is_file() or item.is_symlink():
                    raise ValueError('Invalid static resource')
                shutil.copy2(item, web / subdir / item.name)
    (web / 'index.html').write_text('<!doctype html><html lang="ko"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1,interactive-widget=resizes-content"><title>Dorka</title>'
        '<link rel="stylesheet" href="/dorka-web-design.css"></head><body><div id="root"></div>'
        '<script type="module" src="/dorka.js"></script></body></html>', encoding='utf-8')
    shutil.copy2(app.parent / 'dorka-web' / 'README.md', output / 'WEB-README.md')
manifest = {str(p.relative_to(output)): hashlib.sha256(p.read_bytes()).hexdigest()
            for p in output.rglob('*') if p.is_file() and p.name != 'manifest.json'
            and '__pycache__' not in p.parts and p.suffix != '.pyc'}
(output / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8')
print(f'Packaged {len(manifest)} files at {output}')
