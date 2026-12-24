"""Drawn anime eyes, brows and mouths with their blink and expression morphs."""
import numpy as np

from model import color, mix
from sculpt import spline


def oval(center, half, count=24, power=2.0):
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    return np.c_[center[0] + half[0] * np.sign(c) * np.abs(c) ** (2 / power),
                 center[1] + half[1] * np.sign(s) * np.abs(s) ** (2 / power)]


def human_eyes(face, iris, lash, center=(.095, .708), half=(.047, .057)):
    """iris holds three colours from top to bottom."""
    cx, cy = center
    top, middle, bottom = map(color, iris)
    for side in (1, -1):
        def flip(points, side=side):
            return np.asarray(points, float) * [side, 1]

        def lid(x, side=side):
            u = (x * side - cx) / half[0]
            return cy - .016 - .011 * (1 - np.clip(u * u, 0, 1.6))

        lash_line = spline([(cx - .050, cy + .022), (cx - .031, cy + .051), (cx, cy + .063),
                            (cx + .033, cy + .051), (cx + .053, cy + .021), (cx + .064, cy + .026)], 16)

        def shut(q):
            return np.c_[q[:, 0], lid(q[:, 0])]

        def lash_shut(q, side=side):
            x = q[:, 0] * side
            order = np.argsort(lash_line[:, 0])
            line = np.interp(x, lash_line[order, 0], lash_line[order, 1])
            return np.c_[q[:, 0], lid(q[:, 0]) + (q[:, 1] - line) * .8]

        def squint(q):
            floor = cy - .030 + .010 * (1 - ((np.abs(q[:, 0]) - cx) / half[0]) ** 2)
            return np.c_[q[:, 0], np.maximum(q[:, 1], floor)]

        def gradient(q):
            t = (q[:, 1] - (cy - .049)) / .098
            return np.where((t > .5)[:, None], mix(middle, top, np.clip(t * 2 - 1, 0, 1)),
                            mix(bottom, middle, np.clip(t * 2, 0, 1)))

        eye = dict(blink=shut, smile=squint)
        white = oval(center, half, 20, 2.3)
        face.blob(flip(white), lambda q: mix(color('#fffaf5'), color('#d9c3cf'),
                                             np.clip((q[:, 1] - cy - .012) / .03, 0, 1)), .0012, **eye)
        face.blob(flip(oval((cx - .003, cy - .001), (.035, .051), 20)), gradient, .0024, **eye)
        face.blob(flip(oval((cx - .003, cy + .002), (.014, .023), 12)), '#2a0c12', .0034, 2, **eye)
        # Lights stay on the same side of both eyes.
        face.blob(oval((side * (cx - .003) - .013, cy + .024), (.0125, .0145), 12), '#ffffff', .0044, 1, **eye)
        face.blob(oval((side * (cx - .003) + .014, cy - .023), (.0065, .0075), 8), '#fff1d8', .0044, 1, **eye)
        face.stroke(flip(lash_line), [.004, .012, .015, .015, .012, .002], lash, .0052, blink=lash_shut)
        face.stroke(flip(spline([(cx + .014, cy - .058), (cx + .035, cy - .049), (cx + .047, cy - .032)], 6)),
                    [.001, .0035, .002], lash, .0036, blink=shut, smile=squint)


def brows(face, rgb, center=(.094, .802), width=.030, thickness=.008):
    cx, cy = center
    for side in (1, -1):
        line = spline([(cx - width, cy - .004), (cx, cy + .005), (cx + width, cy - .006)], 8) * [side, 1]

        def worry(q):
            return q + np.c_[np.zeros(len(q)), .016 * (cx - np.abs(q[:, 0])) / width - .004]

        def lift(q):
            return q + [0, .008]
        face.stroke(line, [thickness * .7, thickness, .002], rgb, .0030, frown=worry, smile=lift)


def human_mouth(face, line='#a5453f', inside='#8c2a33', tongue='#ee8579', y=.631, width=.020):
    def bend(amount, grow=1.0):
        return lambda q: np.c_[q[:, 0] * grow, q[:, 1] + amount * ((q[:, 0] / width) ** 2 - .35)]

    smile, frown = bend(.009, 1.35), bend(-.009, 1.05)
    lip = np.c_[np.linspace(-width, width, 11), y + .003 * np.linspace(-1, 1, 11) ** 2]

    def opened(q):
        return np.c_[q[:, 0] * 1.15, q[:, 1] + .008]

    def closed(q):
        return np.c_[q[:, 0] * .9, y + .003 * (q[:, 0] / width) ** 2]

    a = np.linspace(0, np.pi, 11)
    hole = np.vstack([np.c_[width * 1.12 * np.cos(a), y + .008 - .030 * np.sin(a) ** .8],
                      np.c_[np.linspace(-width, width, 7)[1:-1], np.full(5, y + .009)]])
    lick = oval((0, y - .013), (width * .62, .0085), 14)
    for points, rgb, height in ((hole, inside, .0014), (lick, tongue, .0022)):
        face.blob(points, rgb, height, 2, rest=closed, mouthOpen=lambda q: q,
                  smile=lambda q: smile(closed(q)), frown=lambda q: frown(closed(q)))
    face.stroke(lip, [.0015, .0045, .0045, .0015], line, .0030, mouthOpen=opened, smile=smile, frown=frown)
