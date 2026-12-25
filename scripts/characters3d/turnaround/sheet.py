"""Draw the 8-direction sheets: python sheet.py [ids] -> sheets/<id>/<direction>.png and an overview."""
import importlib
import pathlib
import sys

from PIL import Image, ImageDraw

from pixel import HEIGHT, LEFT, TOP, WIDTH, original

OUT = pathlib.Path(__file__).resolve().parent / 'sheets'
CAST = {'animals': ['ari', 'patch', 'noah', 'muse', 'index', 'pip'], 'people': ['yuna', 'kai', 'min', 'jin', 'rin', 'sora'], 'robots': ['echo', 'orbit', 'bolt'],
        'newcomers': ['mori', 'coral', 'momo', 'haru', 'dot']}
NAMES = {'min': 'min_'}
# heads that differ from side to side cannot be mirrored: they are drawn turned to the other side
TURNED = ('yuna', 'kai', 'min', 'jin', 'rin', 'orbit')
# order of the sheet, turning step by step: front, then the figure's own left side, back, right side
ORDER = ['front', 'front-left', 'left', 'back-left', 'back', 'back-right', 'right', 'front-right']


def framed(sprite):
    page = Image.new('RGBA', (WIDTH, HEIGHT))
    page.paste(sprite, (LEFT + (40 - sprite.width) // 2, TOP + 70 - sprite.height))
    return page


def body_of(name, head):
    """The resting body, which stands square to the viewer, under a head seen from another side."""
    first, neck = framed(original(name)), TOP + 38
    page = first.copy()
    page.paste((0, 0, 0, 0), (0, 0, WIDTH, neck))
    head = head.crop((0, 0, WIDTH, neck))
    page.paste(head, (0, 0), head)
    return page


def views(module, name):
    draw = getattr(module, NAMES.get(name, name))
    if module.__name__ == 'newcomers':
        sides = (('F',), ('Q',), ('L',), ('BL',), ('B',), ('BL', True), ('L', True), ('Q', True))
        drawn = [draw(*v) for v in sides]
        # pockets and scarves stay on their side: only the head is mirrored
        neck, head = TOP + 39, drawn[7]
        drawn[7] = drawn[0].copy()
        drawn[7].paste(head.crop((0, 0, WIDTH, neck)), (0, 0))
        return dict(zip(ORDER, drawn))
    if name == 'sora':
        # her resting sprite is the front; the talking one is turned to the viewer's right
        front, right = framed(original(name)), framed(original(name, 'talk-0'))
        sides = [draw(*v) for v in (('L',), ('BL',), ('B',), ('BL', True), ('L', True))]
        return dict(zip(ORDER, [front, right.transpose(Image.FLIP_LEFT_RIGHT), *sides, right]))
    first = framed(original(name))
    # bags and badges stay on their side: only the head turns to the other one
    front = importlib.import_module('fronts').front(name) or body_of(name, draw('F'))
    turned = importlib.import_module('fronts').front(name, 1) or body_of(name, draw('FR') if name in TURNED else first.transpose(Image.FLIP_LEFT_RIGHT))
    return dict(zip(ORDER, [front, first, draw('L'), draw('BL'), draw('B'), draw('BL', True), draw('L', True), turned]))


def overview(sheets, scale=5):
    page = Image.new('RGB', (WIDTH * 8 * scale, HEIGHT * len(sheets) * scale), '#979ba6')
    for row, sheet in enumerate(sheets.values()):
        for column, name in enumerate(ORDER):
            big = sheet[name].resize((WIDTH * scale, HEIGHT * scale), Image.NEAREST)
            page.paste(big, (column * WIDTH * scale, row * HEIGHT * scale), big)
    return page


if __name__ == '__main__':
    wanted, sheets = sys.argv[1:], {}
    for module, names in CAST.items():
        for name in names:
            if not wanted or name in wanted:
                sheets[name] = views(importlib.import_module(module), name)
                (OUT / name).mkdir(parents=True, exist_ok=True)
                for direction, image in sheets[name].items():
                    image.save(OUT / name / f'{direction}.png')
    overview(sheets, 4 if wanted else 3).save('/tmp/turnaround.png' if wanted else OUT / 'overview.png')
