"""Build the 3D characters.

    pip install -r scripts/characters3d/requirements.txt
    python scripts/characters3d/build.py [id ...]
"""
import importlib
import pathlib
import sys

import props

OUT = pathlib.Path(__file__).resolve().parents[2] / 'apps/cowork-desktop/assets/characters3d'
CHARACTERS = ['sora']

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or CHARACTERS:
        path = OUT / f'{name}.glb'
        counts = importlib.import_module(name).build().write(path, props.all_props())
        print(f'{path.name}: {sum(counts.values())} triangles {counts}, {path.stat().st_size // 1024} KB')
