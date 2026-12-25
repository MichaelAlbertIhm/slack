"""Build the 3D characters.

    pip install -r scripts/characters3d/requirements.txt
    python scripts/characters3d/build.py [id ...]
"""
import importlib
import os
import pathlib
import sys

OUT = pathlib.Path(os.environ.get('DORKA_MODELS') or pathlib.Path(__file__).resolve().parents[2] / 'apps/cowork-desktop/assets/characters3d')
# Sora, Ari, Noah and Rin come in two designs: the "gal" ones that the 2D app shows, and the first pixel drawings (-px).
CHARACTERS = ['sora', 'patch', 'ari', 'kai', 'echo', 'yuna', 'index', 'min', 'orbit', 'jin', 'muse', 'bolt', 'noah', 'rin', 'pip',
              'sora-px', 'ari-px', 'noah-px', 'rin-px', 'mori', 'coral', 'momo', 'haru', 'dot']
MODULES = {name: name + '_gal' for name in ('sora', 'ari', 'noah', 'rin')}

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or CHARACTERS:
        path = OUT / f'{name}.glb'
        triangles, coarse = importlib.import_module(MODULES.get(name, name).replace('-', '_')).build().write(path)
        print(f'{path.name}: {triangles} triangles, {coarse} coarse, {path.stat().st_size // 1024} KB')
