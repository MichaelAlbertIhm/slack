"""Export the existing v10/v11 artwork for Dorka; never imports or replaces host code.

The modular renderer follows v10/modular-sprites.js (shared anatomical anchors).
Source artwork stays untouched. Run with Pillow and the local art lab available.
"""
import hashlib
import json
from pathlib import Path
import shutil
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / 'blender-pixel-lab/v11/output'
DEST = ROOT / 'apps/cowork-desktop/assets'
NAMES = [('Sora', '소라', '사람'), ('Patch', '패치', '동물'), ('Ari', '아리', '동물'),
         ('Kai', '카이', '사람'), ('Echo', '에코', '로봇'), ('Yuna', '유나', '사람'),
         ('Index', '인덱스', '동물'), ('Min', '민', '사람'), ('Orbit', '오빗', '로봇'),
         ('Jin', '진', '사람'), ('Muse', '뮤즈', '동물'), ('Bolt', '볼트', '로봇'),
         ('Noah', '노아', '동물'), ('Rin', '린', '사람'), ('Pip', '핍', '동물')]


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def draw(canvas, image, box, xy, size):
    part = image.crop(tuple(round(n) for n in box))
    part = part.resize(tuple(max(1, round(n)) for n in size), Image.Resampling.NEAREST)
    canvas.alpha_composite(part, tuple(round(n) for n in xy))


def modular(image, meta, character, head_index, body_index):
    head, body, idle = (meta['cells'][i] for i in (head_index, body_index, 4))
    out = Image.new('RGBA', (96, 112))
    seated = body_index in (8, 9, 15)
    body_y = 104 - (26 if seated else 34)
    width = 36 * body['w'] / idle['w']
    x, y, w, h = (body[k] for k in ('x', 'y', 'w', 'h'))
    if seated:
        draw(out, image, (x, y + h * .08, x + w, y + h),
             (48 - width * body['neckX'], body_y), (width, 26))
    else:
        hip, neck = round(h * body['hip']), round(h * .08)
        draw(out, image, (x, y + neck, x + w, y + hip),
             (48 - width * body['neckX'], body_y), (width, 20))
        lx, ly, rx, ry = body['lowerBounds']
        leg_width = 29 if body_index in (5, 6, 13, 14) else 26
        draw(out, image, (x + lx, y + hip + ly, x + rx, y + hip + ry),
             (48 - leg_width / 2, body_y + 20), (leg_width, 14))
    chin = {'Sora': .82, 'Yuna': .88, 'Index': .91, 'Min': .97, 'Rin': .97}.get(character, 1)
    draw(out, image, (head['x'], head['y'], head['x'] + head['w'], head['y'] + head['h']),
         (28, body_y - 36), (40, 40 / chin))
    out.putalpha(out.getchannel('A').point(lambda a: 0 if a < 205 else 255))
    return out


def build():
    meta = read(SOURCE / 'sprites/metadata.json')
    sora = read(SOURCE / 'sora/manifest.json')
    catalog = []
    sources = {SOURCE / 'sprites/metadata.json', SOURCE / 'sora/manifest.json', SOURCE / 'crew.json'}
    for name, label, kind in NAMES:
        folder = DEST / 'characters' / name.lower()
        folder.mkdir(parents=True, exist_ok=True)
        clips = {}
        if name == 'Sora':
            for action, clip_id in {'idle': 'idle/S', 'walk': 'walk/SE', 'work': 'work/SE', 'talk': 'talk/SE', 'inspect': 'inspect/SE',
                                    'success': 'success/S', 'blocked': 'blocked/S'}.items():
                clip = sora['clips'][clip_id]
                sheet = sora['sheets'][clip['sheet']]
                path = SOURCE / 'sora' / sheet['source']
                sources.add(path)
                image = Image.open(path).convert('RGBA')
                frames = []
                for number in clip['frames']:
                    f = sheet['frames'][number]
                    scale = sheet['scale']
                    canvas = Image.new('RGBA', (96, 112))
                    draw(canvas, image, (f['x'], f['y'], f['x']+f['w'], f['y']+f['h']),
                         (48+(f['x']-f['rootX'])*scale, 104+(f['y']-f['rootY'])*scale),
                         (f['w']*scale, f['h']*scale))
                    frames.append(canvas)
                clips[action] = frames
        else:
            path = SOURCE / 'sprites' / meta[name].get('source', name + '.png')
            sources.add(path)
            image = Image.open(path).convert('RGBA')
            # Reactions use existing expressions, not newly invented directional animations.
            poses = {'idle': [(0, 4), (3, 4)], 'walk': [(0, 5), (0, 6)],
                     'work': [(0, 8), (0, 9)], 'talk': [(2, 7), (0, 7)], 'inspect': [(0, 10)],
                     'success': [(2, 7)], 'blocked': [(0, 10)]}
            clips = {action: [modular(image, meta[name], name, h, b) for h, b in pairs]
                     for action, pairs in poses.items()}
        files = {}
        for action, frames in clips.items():
            files[action] = []
            for index, frame in enumerate(frames):
                if not frame.getchannel('A').getbbox():
                    raise ValueError(f'Empty sprite: {name}/{action}/{index}')
                path = folder / f'{action}-{index}.png'
                frame.save(path)
                files[action].append(path.relative_to(DEST).as_posix())
        catalog.append({'id': name.lower(), 'name': label, 'kind': kind,
                        'clips': files, 'source': 'v11-full-body' if name == 'Sora' else 'v10-modular'})
    # Saved profiles show the gal pictures under these four ids, so the pixel originals have ids of their own.
    gals = {'sora': '쿠파gal', 'ari': '굼바gal', 'noah': '샤이gal', 'rin': 'ppgal'}
    originals = {c['id']: dict(c) for c in catalog}
    for c in catalog:
        c['name'] = gals.get(c['id'], c['name'])
    catalog += [{**originals[i], 'id': f'{i}-px'} for i in gals]
    room = ROOT / 'blender-pixel-lab/v3/output/room-native.png'
    sources.add(room)
    shutil.copy2(room, DEST / 'room.png')
    crew = sorted(read(SOURCE / 'crew.json'), key=lambda c: c['screen_px'][1])
    catalog_data = {'version': 1, 'canvas': [96, 112], 'anchor': [48, 104],
                    'room_size': [1152, 832], 'slots': [c['screen_px'] for c in crew],
                    'characters': catalog}
    (DEST / 'characters.json').write_text(json.dumps(catalog_data, ensure_ascii=False, indent=2), encoding='utf-8')
    provenance = {'source': 'Existing Dorka art lab, imagegen artwork and procedural Blender background',
                  'characters': 'v11 Sora and v10 modular crew; 2D prototype artwork',
                  'room': 'v3 20-seat spacecraft, pre-rendered 2D background',
                  'renderer': 'scripts/build_workroom_assets.py; modular anatomy from v10/modular-sprites.js',
                  'source_sha256': {p.relative_to(ROOT).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                                    for p in sorted(sources)}}
    (DEST / 'provenance.json').write_text(json.dumps(provenance, ensure_ascii=False, indent=2), encoding='utf-8')
    print(f'Exported {len(catalog)} characters, {sum(len(v) for c in catalog for v in c["clips"].values())} frames')


if __name__ == '__main__':
    build()
