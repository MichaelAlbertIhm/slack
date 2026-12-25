"""Adds a character that has a 3D model to the desktop catalog, with 2D frames drawn from the model.

    python3 scripts/add_character.py ID NAME KIND [DRAWING]

`assets/characters3d/ID.glb` and its clips come first. Running it again draws the frames anew.
DRAWING is a transparent picture of the front in the size of the painted cast; it stands for the idle frames.
"""
import json
import re
import subprocess
import sys
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
ASSETS = ROOT / 'apps/cowork-desktop/assets'
HOST = ROOT / 'apps/cowork-desktop/host/app.py'
CLIPS = ('idle', 'walk', 'work', 'talk', 'inspect', 'success', 'blocked')


def stand(drawing, path):
    figure = Image.open(drawing).convert('RGBA')
    figure = figure.crop(figure.getchannel('A').getbbox())
    canvas = Image.new('RGBA', (96, 112))
    canvas.paste(figure, ((96 - figure.width) // 2, 104 - figure.height))
    canvas.save(path)


def add(name, label, kind, drawing=None):
    if not re.fullmatch('[a-z][a-z0-9-]{1,23}', name) or kind not in ('사람', '동물', '로봇'):
        raise SystemExit(__doc__)
    folder = ASSETS / 'characters' / name
    path = ASSETS / 'characters.json'
    catalog = json.loads(path.read_text(encoding='utf-8'))
    present = [c for c in catalog['characters'] if c['id'] == name]
    if any(c['source'] != '3d-model' for c in present):
        raise SystemExit(f'{name} has painted frames')
    for old in folder.glob('*.png'):
        old.unlink()
    subprocess.run(['cargo', 'run', '--release', '--locked', '-q', '-p', 'dorka-stage3d', '--example', 'sprites',
                    '--', name, str(folder)], cwd=ROOT, check=True)
    if drawing:
        for old in folder.glob('idle-*.png'):
            old.unlink()
        stand(drawing, folder / 'idle-0.png')
    clips = {}
    for clip in CLIPS:
        count = len(list(folder.glob(f'{clip}-*.png')))
        clips[clip] = [f'characters/{name}/{clip}-{n}.png' for n in range(count)]
    entry = {'id': name, 'name': label, 'kind': kind, 'clips': clips, 'source': '3d-model'}
    if present:
        present[0].update(entry)
    else:
        catalog['characters'].append(entry)
    path.write_text(json.dumps(catalog, ensure_ascii=False, indent=2), encoding='utf-8')
    host = HOST.read_text(encoding='utf-8')
    known = re.search(r'CharacterId = Literal\[([^\]]*)\]', host)
    if f"'{name}'" not in known[1]:
        host = host[:known.end(1)] + f",\n                      '{name}'" + host[known.end(1):]
        HOST.write_text(host, encoding='utf-8')
    print(f'{name}: {sum(map(len, clips.values()))} frames')


if __name__ == '__main__':
    if len(sys.argv) not in (4, 5):
        raise SystemExit(__doc__)
    add(*sys.argv[1:])
