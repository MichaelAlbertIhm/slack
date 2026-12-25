"""Hair traced from the original drawings.

Every drawing shows the head turned a little to the viewer's left. A lock is given by
points in the drawing's own pixels and laid on the head from that same side, so the
outline and the fringe of the drawing come back when the model is seen from there.
"""
import pathlib

import numpy as np
from PIL import Image

from forms import grid, spline, strand, unit
from hair import Scalp
from model import HAIR

PIXEL = .014


class Trace:
    """middle is the column of the head's axis and chin the row of the chin in the drawing."""

    def __init__(self, scalp, middle=20, chin=38.5, yaw=22, pixel=PIXEL, chin_height=.578):
        a = np.radians(yaw)
        self.scalp, self.middle, self.chin, self.pixel, self.chin_height = scalp, middle, chin, pixel, chin_height
        self.right, self.near = np.array([np.cos(a), 0, -np.sin(a)]), np.array([np.sin(a), 0, np.cos(a)])

    def points(self, line, lift, back=0.0):
        """Drawing pixels to the outside of the hair, on the side that faces the viewer."""
        line = np.asarray(line, float)
        x = (line[:, 0] - self.middle) * self.pixel
        y = self.chin_height + (self.chin - line[:, 1]) * self.pixel - self.scalp.center[1]
        size = self.scalp.radii + np.asarray(lift, float)[:, None]
        # Below its widest place hair hangs down instead of following the skull.
        high = np.where(y < 0, y * .55, y) / size[:, 1]
        depth = size[:, 2] * np.sqrt(np.maximum(1 - (x / size[:, 0]) ** 2 - high ** 2, 0)) - back
        return self.scalp.center + x[:, None] * self.right + depth[:, None] * self.near + y[:, None] * [0, 1, 0]

    def lock(self, line, width, thick=1.9, lift=(.004, .030, .012), root=.5, belly=.4, back=0.0, point=2.0, count=13, soft=.30, face=.7):
        """One lock along a line of pixels, root first. width and thick are in pixels too;
        lift holds the height above the scalp at the root, in the middle and at the tip."""
        t = np.linspace(0, 1, 11)
        path = self.points(spline(np.asarray(line, float), at=t), spline(lift, at=t), back)
        shape = np.where(t < belly, root + (1 - root) * np.sin(t / belly * np.pi / 2), 1 - np.maximum((t - belly) / (1 - belly), 0) ** point)
        shape[0] = .05
        half, deep = width * self.pixel / 2, thick * self.pixel

        def outward(p):
            # At the rim a lock turns its broad side to the viewer, as a drawn one does.
            return unit(p - self.scalp.center) + face * self.near
        return strand(path, half * shape, deep * np.minimum(shape * 1.1, 1), outward, count, soften=(self.scalp.center, soft))


class Tones:
    """The light and dark patches of the drawn hair, for the locks traced from it.

    Every point of a lock looks up its own pixel in the drawing. Only the class of that pixel
    counts (light, plain or dark), so the paint stays in the three colours given here."""

    def __init__(self, trace, name, base, light, dark, view='front-left', step=.07, whole=False):
        from paint import color
        # whole gives each lock one tone, for hair whose patches run along its strands.
        self.whole = whole
        self.trace, self.colors = trace, [color(c) for c in (base, light, dark)]
        image = Image.open(pathlib.Path(__file__).parent / 'turnaround' / 'sheets' / name / f'{view}.png').convert('RGBA')
        a = np.asarray(image.crop(image.getbbox())).astype(float) / 255
        want = np.array([int(base[i:i + 2], 16) for i in (1, 3, 5)]) / 255
        tone = a[..., :3].mean(-1) - want.mean()
        # Skin, clips and outlines are not hair: compare the hue without the brightness.
        hue = np.abs((a[..., :3] - a[..., :3].mean(-1, keepdims=True)) - (want - want.mean())).max(-1)
        hair = (a[..., 3] > .5) & (hue < .075) & (np.abs(tone) < .26)
        level = np.where(hair, np.clip(tone / step, -1, 1), 0)
        # Patches count, single pixels do not.
        rows, columns = level.shape
        pad = lambda m: np.pad(m, 1)
        total = sum(pad(level)[1 + i:1 + i + rows, 1 + j:1 + j + columns] for i in (-1, 0, 1) for j in (-1, 0, 1))
        count = sum(pad(hair * 1.0)[1 + i:1 + i + rows, 1 + j:1 + j + columns] for i in (-1, 0, 1) for j in (-1, 0, 1))
        self.level = total / np.maximum(count, 1)

    def __call__(self, form):
        d = self.trace
        p = form.v - d.scalp.center
        column = d.middle + (p @ d.right) / d.pixel
        row = d.chin - (form.v[:, 1] - d.chin_height) / d.pixel
        i, j = np.round(row).astype(int), np.round(column).astype(int)
        inside = (i >= 0) & (i < self.level.shape[0]) & (j >= 0) & (j < self.level.shape[1])
        level = np.zeros(len(form.v))
        level[inside] = self.level[i[inside], j[inside]]
        # Only what the drawing shows: the side that faces its viewer.
        level *= np.clip((p @ d.near) / .06, 0, 1)
        if self.whole:
            level = np.full(len(level), np.clip(level.mean() * 2.2, -.65, .65))
        up, down = np.clip(level * 2.6 - .7, 0, 1)[:, None], np.clip(-level * 2.6 - .7, 0, 1)[:, None]
        base, light, dark = self.colors
        return base + (light - base) * up + (dark - base) * down


def shingles(scalp, rows, width=.066, thick=.030, flick=.05, puff=.030, swirl=.10, seed=1, span=(70, 300)):
    """Layers of short locks for the sides and the back, which no drawing shows.
    rows holds (start elevation, end elevation, count, lift) from the top down."""
    rng, out = np.random.default_rng(seed), []
    for i, (top, low, count, lift) in enumerate(rows):
        for k in range(count):
            a = span[0] + (span[1] - span[0]) * (k + .5 + .25 * (i % 2)) / count + rng.uniform(-4, 4)
            side = 1 if (k + i) % 2 else -1
            size = rng.uniform(.85, 1.15)
            out.append(scalp.lock(a + side * 5, low + rng.uniform(-5, 5), width * size, thick, lift=lift, puff=puff, flick=flick * rng.uniform(.6, 1.3),
                                  start=(a - side * 7, top), swirl=swirl * side, count=11))
    return out


def add_locks(c, groups, drawn=(), weights='head'):
    """Both are lists of (colour or paint, locks). drawn holds creases and lights, which get no outline."""
    from forms import join
    for paint, locks in groups:
        for part in locks if getattr(paint, 'whole', False) else [join(*locks)]:
            c.add(part, paint, weights, HAIR)
    for paint, locks in drawn:
        c.add(join(*locks), paint, weights, 'cloth_noline')


class Mantle:
    """The back of a head of hair, after the 8-direction sheets: one smooth mass that ends in broad points.

    Numbers are pixels of the sheets. top: the row of the crown; wide: (row, half width, reach to the front, reach to
    the back) where the hair is widest; low: (row, share of that width left there). clumps: (azimuth, row of its tip),
    azimuths run from 0 in front over 90 at the figure's own left and 180 behind to 270."""

    def __init__(self, clumps, top=4, wide=(20, 16, 14.5, 16), low=(35, .90), front=13, side=22, notch=4.5, groove=.055, flick=.012,
                 power=2.15, curls=None):
        self.clumps, self.wide, self.power, self.flick = sorted(clumps), [v * PIXEL for v in wide[1:]], power, flick
        self.y = lambda row: .578 + (38.5 - np.asarray(row, float)) * PIXEL
        self.top, self.middle, self.low, self.share = self.y(top), self.y(wide[0]), self.y(low[0]), low[1]
        self.front, self.side, self.notch, self.groove = front, side, notch, groove

    def radius(self, angle, y):
        a = np.radians(angle)
        s, c = np.abs(np.sin(a)) / self.wide[0], np.cos(a)
        c = np.where(c > 0, c / self.wide[1], -c / self.wide[2])
        flat = (s ** self.power + c ** self.power) ** (-1 / self.power)
        up = np.clip((y - self.middle) / (self.top - self.middle), 0, 1)
        down = np.clip((self.middle - y) / (self.middle - self.low), 0, 1.4)
        return flat * np.where(y > self.middle, np.sqrt(np.maximum(1 - up ** 2, 0)), 1 - (1 - self.share) * down ** 2)

    def at(self, angle, y, lift=0.0):
        a, r = np.radians(angle), self.radius(angle, y) + lift
        return np.stack([r * np.sin(a), np.broadcast_to(y, np.shape(r)), r * np.cos(a) - .008], -1)

    def build(self):
        """Return (the mass, the partings between its locks)."""
        spots = [c[0] for c in self.clumps]
        edges = [spots[0] - (spots[1] - spots[0]) / 2] + [(a + b) / 2 for a, b in zip(spots, spots[1:])] + [spots[-1] + (spots[-1] - spots[-2]) / 2]
        columns = []
        for (spot, tip), a, b in zip(self.clumps, edges, edges[1:]):
            for u in (-.98, -.72, -.36, 0, .36, .72, .98):
                angle = spot + u * (b - spot if u > 0 else spot - a)
                columns.append((angle, tip - self.notch * abs(u) ** 1.5, self.groove * abs(u) ** 3))
        # The open front: a hairline that comes down to the temples.
        for u in np.linspace(0, 1, 11)[1:-1]:
            angle = edges[-1] + u * (edges[0] + 360 - edges[-1])
            columns.append((angle, self.side + (self.front - self.side) * np.sin(np.pi * u) ** .6, 0))
        angle, tip, dip = np.array(columns).T
        hem, rows = self.y(tip), []
        for t in np.linspace(.02, 1, 17):
            y = self.top - (self.top - hem) * (1 - np.cos(t * np.pi / 2))
            rows.append(self.at(angle, y, -dip * self.radius(angle, y) * np.clip(t * 1.5 - .45, 0, 1) + self.flick * np.clip(t * 4 - 3, 0, 1) ** 2))
        # Folded back inside, so that no light falls through.
        for lift, up in ((-.018, .006), (-.050, .05)):
            rows.append(self.at(angle, hem + up, lift))
        form = grid(np.array(rows)[:, ::-1])
        if np.sum(form.n * (form.v - [0, .8, 0])) < 0:
            form.n, form.f = -form.n, form.f[:, ::-1]
        form.n = unit(form.n * .7 + unit(form.v - [0, .78, 0]) * .3)
        partings = []
        for i, edge in enumerate(edges[1:-1]):
            foot = self.y(min(self.clumps[i][1], self.clumps[i + 1][1]) - self.notch)
            head = foot + (self.top - foot) * (.62 if i % 2 else .42)
            y = np.linspace(head, foot, 9)
            bend = 5 * np.sin(np.linspace(0, np.pi, 9)) * (1 if edge < 180 else -1)
            partings.append((edge + bend, y))
        return form, partings


def add_mantle(c, mantle, paint, line, weights='head', width=.0075):
    from wardrobe import _crease
    form, partings = mantle.build()
    c.add(form, paint, weights, HAIR)
    for angle, y in partings:
        path = mantle.at(angle, y, .001)
        out = unit((path - [0, .8, 0]) * [1, .3, 1])
        c.add(_crease(path, out, width), line, weights, 'cloth_noline')
