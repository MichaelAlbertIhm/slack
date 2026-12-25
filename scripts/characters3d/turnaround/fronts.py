"""Front views of the people, made from the original sprite itself: its hair stays, the face is moved to the middle."""
from PIL import Image

from pixel import LEFT, TOP, HEIGHT, WIDTH, original, rgb

# hair test; near eye with lash (box in the sprite); eye row; brow box; mouth box; face window; middle of the face
PEOPLE = {
    'yuna': (lambda p: p[0] - p[2] < 34 and p[0] > 120, (18, 23, 25, 33), None, (14, 34, 19, 39), (8, 12, 28, 40), 19),
    'kai': (lambda p: p[0] < 175 and p[0] - p[1] > 24 and p[2] > 40 or p[0] < 60 and p[1] < 40, (18, 24, 25, 31), None, (13, 34, 19, 35), (10, 17, 26, 38), 19),
    'min': (lambda p: p[0] < 125 and p[0] - p[2] > 14 and p[1] < 85, (16, 24, 25, 33), (17, 18, 24, 22), (12, 33, 18, 38), (7, 14, 27, 39), 19),
    'jin': (lambda p: abs(p[0] - p[2]) < 40 and p[0] > 80, (15, 21, 25, 32), (17, 18, 24, 21), (8, 31, 21, 36), (8, 13, 27, 39), 18.5),
    'rin': (lambda p: p[1] > p[0] - 4, (18, 22, 26, 30), (20, 18, 24, 20), (13, 32, 18, 36), (8, 12, 28, 39), 19),
}
SKIN = {'yuna': '#fdcba0', 'kai': '#fdceae', 'min': '#c98760', 'jin': '#fdcba0', 'rin': '#f6b27c'}


def front(name, turn=0):
    if name not in PEOPLE:
        return None
    hair, eye, brow, mouth, window, middle = PEOPLE[name]
    art = original(name)
    page, skin = art.copy(), rgb(SKIN[name])
    x0, y0, x1, y1 = window
    near = lambda p: sum(abs(a - b) for a, b in zip(p, skin)) < 75

    # flood the face: from its middle over everything that is not hair or outline of the hair
    seen, todo = set(), [(int(middle), 30), (int(middle), 24)]
    inside = lambda x, y: x0 <= x < x1 and y0 <= y < y1
    while todo:
        x, y = todo.pop()
        if (x, y) in seen or not inside(x, y):
            continue
        p = art.getpixel((x, y))
        if y < 23 and not near(p) and not (brow and brow[0] - 1 <= x <= brow[2] and brow[1] - 1 <= y <= brow[3]) and not (eye[0] <= x < eye[2] and y >= eye[1]):
            continue
        if y >= 36 and not near(p) and not (mouth[0] <= x < mouth[2] and y < mouth[3]):
            continue
        if x <= x0 + 1 and not near(p) and sum(p[:3]) < 260 and not 22 <= y <= 32:
            continue
        if y >= 22 and hair(p) and not (eye[0] <= x < eye[2]) and x > eye[2]:
            continue
        seen.add((x, y))
        todo += [(x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)]
    for spot in seen:
        page.putpixel(spot, skin + (255,))

    def stamp(box, x, flip=False):
        part = art.crop(box)
        if flip:
            part = part.transpose(Image.FLIP_LEFT_RIGHT)
        for j in range(part.height):
            for i in range(part.width):
                at = (x + i, box[1] + j)
                p = part.getpixel((i, j))
                if at in seen and not near(p):
                    page.putpixel(at, p)
    wide = eye[2] - eye[0]
    right = round(middle + turn + (2.4 if name not in ('min', 'jin') else .6))
    left = round(2 * (middle + turn)) - right - wide
    for box in (eye, brow):
        if box:
            shift = box[0] - eye[0]
            stamp(box, right + shift)
            stamp(box, left + wide - shift - (box[2] - box[0]), flip=True)
    if name in ('min', 'jin'):
        bridge = {'min': '#4d8a8b', 'jin': '#4a332b'}[name]
        for x in range(left + wide, right):
            page.putpixel((x, 27), rgb(bridge) + (255,))
    stamp(mouth, round(middle + turn - (mouth[2] - mouth[0]) / 2))
    out = Image.new('RGBA', (WIDTH, HEIGHT))
    out.paste(page, (LEFT, TOP))
    return out
