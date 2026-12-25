"""A small pixel-art drawing kit for the 8-direction character sheets.

Shapes are given in the original sprite's own pixels: the figure is 40 wide, 70 high, feet on y = 70, body axis on
x = 20. A figure is always drawn facing the viewer's left; `Sheet.flip` mirrors it for the other side.
"""
import pathlib

from PIL import Image, ImageChops, ImageDraw

ART = pathlib.Path(__file__).resolve().parents[3] / 'apps/cowork-desktop/assets/characters'
WIDTH, HEIGHT, LEFT, TOP, FINE = 56, 76, 8, 5, 8


def original(name, pose='idle-0'):
    """The original sprite, cut to its figure."""
    sprite = Image.open(ART / name / f'{pose}.png').convert('RGBA')
    return sprite.crop(sprite.getbbox())


def rgb(colour):
    if isinstance(colour, str):
        colour = colour.lstrip('#')
        return tuple(int(colour[i:i + 2], 16) for i in (0, 2, 4))
    return tuple(colour[:3])


def mix(a, b, share):
    return tuple(round(x + (y - x) * share) for x, y in zip(rgb(a), rgb(b)))


def curve(points, steps=6):
    """A closed Catmull-Rom curve through the points; a point with a third value stays a sharp corner."""
    out, count = [], len(points)
    for i in range(count):
        p0, p1, p2, p3 = (points[(i + k) % count] for k in (-1, 0, 1, 2))
        sharp1, sharp2 = len(p1) > 2, len(p2) > 2
        t1 = (0, 0) if sharp1 else ((p2[0] - p0[0]) / 2, (p2[1] - p0[1]) / 2)
        t2 = (0, 0) if sharp2 else ((p3[0] - p1[0]) / 2, (p3[1] - p1[1]) / 2)
        for s in range(steps):
            t = s / steps
            a, b, c, d = 2 * t**3 - 3 * t**2 + 1, t**3 - 2 * t**2 + t, 3 * t**2 - 2 * t**3, t**3 - t**2
            out.append(tuple(a * p1[k] + b * t1[k] + c * p2[k] + d * t2[k] for k in (0, 1)))
    return out


def ellipse(cx, cy, rx, ry=None, power=2.0, steps=40):
    import math
    ry = rx if ry is None else ry
    out = []
    for i in range(steps):
        c, s = math.cos(2 * math.pi * i / steps), math.sin(2 * math.pi * i / steps)
        out.append((cx + rx * math.copysign(abs(c) ** (2 / power), c), cy + ry * math.copysign(abs(s) ** (2 / power), s)))
    return out


def shift(mask, dx, dy):
    out = Image.new('L', mask.size)
    out.paste(mask, (dx, dy))
    return out


class Sheet:
    """One drawing. Later shapes cover earlier ones; every shape has its own dark line and a shaded lower right rim."""

    def __init__(self, ink):
        self.image = Image.new('RGBA', (WIDTH, HEIGHT))
        self.ink = rgb(ink)

    def mask(self, points):
        big = Image.new('L', (WIDTH * FINE, HEIGHT * FINE))
        ImageDraw.Draw(big).polygon([((x + LEFT) * FINE, (y + TOP) * FINE) for x, y, *_ in points], fill=255)
        return big.resize((WIDTH, HEIGHT), Image.BOX).point(lambda v: 255 if v > 120 else 0)

    def shape(self, points, colour, shade=None, rim=2, line=True, smooth=True, inside=None, light=None):
        """Fill a shape. rim: width of the shade at the lower right; inside: a mask it is kept in; light: top left rim."""
        mask = self.mask(curve(points) if smooth else points)
        if inside is not None:
            mask = ImageChops.multiply(mask, inside)
        base = rgb(colour)
        shade = mix(base, self.ink, .28) if shade is None else rgb(shade)
        self.image.paste(base + (255,), (0, 0), mask)
        if rim:
            self.image.paste(shade + (255,), (0, 0), ImageChops.subtract(mask, shift(mask, -rim, -rim)))
        if light:
            self.image.paste(rgb(light) + (255,), (0, 0), ImageChops.subtract(mask, shift(mask, 2, 2)))
        if line:
            core = mask
            for step in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                core = ImageChops.multiply(core, shift(mask, *step))
            edge = self.ink if line is True else rgb(line)
            self.image.paste(edge + (255,), (0, 0), ImageChops.subtract(mask, core))
        return mask

    def stroke(self, points, colour=None, width=1, inside=None):
        """A line, one pixel wide unless told otherwise."""
        mask = Image.new('L', (WIDTH, HEIGHT))
        ImageDraw.Draw(mask).line([(int(x + LEFT), int(y + TOP)) for x, y in points], fill=255, width=width)
        if inside is not None:
            mask = ImageChops.multiply(mask, inside)
        self.image.paste(rgb(self.ink if colour is None else colour) + (255,), (0, 0), mask)

    def dots(self, rows, x, y, colours, flip=False):
        """Pixels typed as text: every letter is a colour of `colours`, a space or a full stop stays empty."""
        for j, row in enumerate(rows):
            for i, letter in enumerate(row[::-1] if flip else row):
                if letter in colours:
                    self.image.putpixel((int(x) + i + LEFT, int(y) + j + TOP), rgb(colours[letter]) + (255,))

    def box(self, x, y, w, h, colour):
        self.image.paste(rgb(colour) + (255,), (int(x) + LEFT, int(y) + TOP, int(x + w) + LEFT, int(y + h) + TOP))

    def stamp(self, sprite, box, x, y, flip=False, keep=None):
        """Copy pixels of the original: box (x0, y0, x1, y1) to (x, y). keep(colour) chooses which."""
        part = sprite.crop(box)
        if flip:
            part = part.transpose(Image.FLIP_LEFT_RIGHT)
        for j in range(part.height):
            for i in range(part.width):
                p = part.getpixel((i, j))
                if p[3] > 128 and (keep is None or keep(p)):
                    self.image.putpixel((int(x) + i + LEFT, int(y) + j + TOP), p[:3] + (255,))

    def done(self, flip=False):
        """Close the outer line: every figure pixel next to nothing becomes line colour."""
        alpha = self.image.getchannel('A')
        core = alpha
        for step in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            core = ImageChops.multiply(core, shift(alpha, *step))
        self.image.paste(self.ink + (255,), (0, 0), ImageChops.subtract(alpha, core))
        return self.image.transpose(Image.FLIP_LEFT_RIGHT) if flip else self.image


def mirror(points):
    return [(40 - p[0],) + tuple(p[1:]) for p in points][::-1]
