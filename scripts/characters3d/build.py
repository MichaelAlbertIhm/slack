"""Build the 3D characters.

    pip install -r scripts/characters3d/requirements.txt
    python scripts/characters3d/build.py [id ...]
"""
import importlib
import pathlib
import sys

OUT = pathlib.Path(__file__).resolve().parents[2] / 'apps/cowork-desktop/assets/characters3d'
# Four ids show the "gal" designs, as the 2D app does; the module name says which.
DESIGNS = {'sora': 'sora_gal', 'ari': 'ari_gal', 'noah': 'noah_gal', 'rin': 'rin_gal'}
CHARACTERS = ['sora', 'patch', 'ari', 'kai', 'echo', 'yuna', 'index', 'min', 'orbit', 'jin', 'muse', 'bolt', 'noah', 'rin', 'pip']

if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in sys.argv[1:] or CHARACTERS:
        path = OUT / f'{name}.glb'
        triangles, coarse = importlib.import_module(DESIGNS.get(name, name)).build().write(path)
        print(f'{path.name}: {triangles} triangles, {coarse} coarse, {path.stat().st_size // 1024} KB')
