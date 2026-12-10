"""Import the Cowork host and normalize existing v11 sprite frames for GPUI."""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
from PIL import Image

parser = argparse.ArgumentParser()
parser.add_argument('--source', type=Path, required=True)
parser.add_argument('--sprites', type=Path, required=True)
parser.add_argument('--room', type=Path, required=True)
args = parser.parse_args()
app = Path(__file__).resolve().parents[1] / 'apps/cowork-desktop'
host = app / 'host'
host.mkdir(parents=True, exist_ok=True)
for name in ('app.py', 'orca_bridge.py', 'desktop_host.py', 'requirements.txt'):
    shutil.copy2(args.source / name, host / name)
shutil.copytree(args.source / 'static', host / 'static', dirs_exist_ok=True)
shutil.copytree(args.source / 'tests', host / 'tests', dirs_exist_ok=True,
                ignore=shutil.ignore_patterns('__pycache__', '*.pyc'))
assets = app / 'assets'
(assets / 'sora').mkdir(parents=True, exist_ok=True)
shutil.copy2(args.room, assets / 'room.png')
manifest = json.loads((args.sprites / 'manifest.json').read_text(encoding='utf-8'))
clips = {'idle': 'idle/S', 'walk': 'walk/SE', 'work': 'work/SE',
         'success': 'success/S', 'blocked': 'blocked/S'}
for name, source in clips.items():
    clip = manifest['clips'][source]
    sheet = manifest['sheets'][clip['sheet']]
    image = Image.open(args.sprites / sheet['source']).convert('RGBA')
    for i, number in enumerate(clip['frames']):
        f = sheet['frames'][number]
        scale = sheet['scale']
        frame = image.crop((f['x'], f['y'], f['x']+f['w'], f['y']+f['h']))
        frame = frame.resize((round(f['w']*scale), round(f['h']*scale)), Image.Resampling.NEAREST)
        canvas = Image.new('RGBA', tuple(manifest['canvas']))
        xy = (round(manifest['anchor'][0]+(f['x']-f['rootX'])*scale),
              round(manifest['anchor'][1]+(f['y']-f['rootY'])*scale))
        canvas.alpha_composite(frame, xy)
        canvas.save(assets / 'sora' / f'{name}-{i}.png')
provenance = {'source': 'Cowork MVP / sibling slack workspace',
              'sprites': 'blender-pixel-lab/v11/output/sora; provisional, not final character art',
              'room': 'blender-pixel-lab/v3/output/room-2x.png; empty spacecraft scene',
              'source_files': {p.name: hashlib.sha256(p.read_bytes()).hexdigest() for p in host.glob('*.py')},
              'sprite_manifest_sha256': hashlib.sha256((args.sprites / 'manifest.json').read_bytes()).hexdigest(),
              'canvas': manifest['canvas'], 'anchor': manifest['anchor'], 'clips': clips}
(assets / 'provenance.json').write_text(json.dumps(provenance, ensure_ascii=False, indent=2), encoding='utf-8')
print('Imported host and normalized frames:', sum(1 for _ in (assets / 'sora').glob('*.png')))
