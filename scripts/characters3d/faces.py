"""Drawn anime eyes, brows and mouths with their blink and expression morphs."""
import numpy as np

from forms import ball, blend, both, rotation, spline, wrap
from model import FACE, FaceCanvas
from paint import color, mix


def oval(center, half, count=24, power=2.0):
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)
    c, s = np.cos(a), np.sin(a)
    return np.c_[center[0] + half[0] * np.sign(c) * np.abs(c) ** (2 / power),
                 center[1] + half[1] * np.sign(s) * np.abs(s) ** (2 / power)]


def human_eyes(face, iris, lash, center=(.095, .708), half=(.047, .057), sides=(1, -1), lid_drop=0.0, lash_weight=1.0, flick=1.0,
               white=('#fffaf5', '#d9c3cf'), iris_half=(.035, .051), look=-.003, pupil='#2a0c12', shine=1.0):
    """iris holds three colours from top to bottom. The drawing is made for the
    default size and scales with half; lid_drop lowers the upper lid for a cool look.
    look moves the iris away from the nose, and white=None leaves only the iris."""
    cx, cy = center
    top, middle, bottom = map(color, iris)
    kx, ky = half[0] / .047, half[1] / .057
    ceiling = cy + half[1] * (1.05 - 2 * lid_drop)
    for side in sides:
        def flip(points, side=side):
            p = np.asarray(points, float)
            p = np.c_[cx + (p[:, 0] - cx) * kx, np.minimum(cy + (p[:, 1] - cy) * ky, ceiling)]
            return p * [side, 1]

        def lid(x, side=side):
            u = (x * side - cx) / half[0]
            return cy - .016 - .011 * (1 - np.clip(u * u, 0, 1.6))

        lash_line = flip(spline([(cx - .050, cy + .022), (cx - .031, cy + .051), (cx, cy + .063),
                            (cx + .033, cy + .051), (cx + .053, cy + .021), (cx + .053 + .011 * flick, cy + .021 + .005 * flick)], 16)) * [side, 1]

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
            t = (q[:, 1] - (cy - .049 * ky)) / (.098 * ky)
            return np.where((t > .5)[:, None], mix(middle, top, np.clip(t * 2 - 1, 0, 1)),
                            mix(bottom, middle, np.clip(t * 2, 0, 1)))

        eye = dict(blink=shut, smile=squint)
        ball_ = oval(center, (.047, .057), 26, 2.3)
        if white:
            face.blob(flip(ball_), lambda q: mix(color(white[0]), color(white[1]),
                                                 np.clip((q[:, 1] - cy - .012) / .03, 0, 1)), .0012, **eye)
        face.blob(flip(oval((cx + look, cy - .001), iris_half, 24)), gradient, .0024, **eye)
        if pupil:
            face.blob(flip(oval((cx + look, cy + .002), (iris_half[0] * .4, iris_half[1] * .45), 12)), pupil, .0034, 2, **eye)
        # Lights stay on the same side of both eyes.
        face.blob(oval((side * (cx + look) - .37 * iris_half[0] * kx, min(cy + .024 * ky, ceiling - .012)), (.36 * iris_half[0] * kx * shine, .28 * iris_half[1] * ky * shine), 14), '#ffffff', .0044, 1, **eye)
        face.blob(oval((side * (cx + look) + .4 * iris_half[0] * kx, cy - .45 * iris_half[1] * ky), (.18 * iris_half[0] * kx * shine, .15 * iris_half[1] * ky * shine), 10), '#fff1d8', .0044, 1, **eye)
        face.stroke(lash_line * [side, 1], np.array([.004, .012, .015, .015, .012, .002]) * kx * lash_weight, lash, .0052, blink=lash_shut)
        if white:
            face.stroke(flip(spline([(cx + .014, cy - .058), (cx + .035, cy - .049), (cx + .047, cy - .032)], 6)),
                        np.array([.001, .0035, .002]) * lash_weight, lash, .0036, blink=shut, smile=squint)


def brows(face, rgb, center=(.094, .802), width=.030, thickness=.008):
    cx, cy = center
    for side in (1, -1):
        line = spline([(cx - width, cy - .004), (cx, cy + .005), (cx + width, cy - .006)], 8) * [side, 1]

        def worry(q):
            return q + np.c_[np.zeros(len(q)), .016 * (cx - np.abs(q[:, 0])) / width - .004]

        def lift(q):
            return q + [0, .008]
        face.stroke(line, [thickness * .7, thickness, .002], rgb, .0030, frown=worry, smile=lift)


def human_mouth(face, line='#a5453f', inside='#8c2a33', tongue='#ee8579', y=.631, width=.020, always_open=0.0, drop=.030, curve=.007, thick=.0045):
    """curve is how far the closed lips turn up, thick how heavy their line is. always_open shows part of the laugh at rest; drop is how deep the open mouth hangs."""
    def bend(amount, grow=1.0):
        return lambda q: np.c_[q[:, 0] * grow, q[:, 1] + amount * ((q[:, 0] / width) ** 2 - .35)]

    smile, frown = bend(.009, 1.35), bend(-.014 - 1.5 * (curve - .007), 1.25)
    lip = np.c_[np.linspace(-width, width, 11), y - .002 + curve * np.linspace(-1, 1, 11) ** 2]

    def opened(q):
        return np.c_[q[:, 0] * 1.15, q[:, 1] + .008]

    def closed(q):
        return np.c_[q[:, 0] * .9, y + .003 * (q[:, 0] / width) ** 2]

    def resting(q):
        return closed(q) + (q - closed(q)) * always_open

    a = np.linspace(0, np.pi, 11)
    hole = np.vstack([np.c_[width * 1.12 * np.cos(a), y + .008 - drop * np.sin(a) ** .8],
                      np.c_[np.linspace(-width, width, 7)[1:-1], np.full(5, y + .009)]])
    lick = oval((width * .10, y + .008 - drop * .70), (width * .62, drop * .28), 14)
    for points, rgb, height in ((hole, inside, .0014), (lick, tongue, .0022 + .025 * max(width - .05, 0))):
        face.blob(points, rgb, height, 2, rest=resting, mouthOpen=lambda q: np.c_[q[:, 0], y + .008 + (q[:, 1] - y - .008) * (1 + .30 * always_open)],
                  smile=lambda q: smile(resting(q)), frown=lambda q: frown(closed(q)))
    face.stroke(lip, [thick / 3, thick, thick, thick / 3], line, .0030, mouthOpen=opened, smile=smile, frown=frown)


def human_head(c, skin, blush='#ff9d8c', ears=False, width=1.0, crown=.965):
    """A round anime head with soft cheeks and a small chin. width narrows the face;
    above crown the skull is left out, because hair covers it. ears='left' leaves out the right one."""
    lump = blend(ball((0, .800, 0), (.228, .236, .218)), (ball((0, .690, .026), (.186, .112, .170)), .06),
                 (ball((0, .628, .080), (.080, .052, .082)), .07), (ball((.100, .672, .100), (.074, .062, .070)), .05),
                 (ball((-.100, .672, .100), (.074, .062, .070)), .05))
    round_lump = lump

    def lump(p):
        return round_lump(p / [width, 1, 1])

    def paint(form):
        rgb = np.tile(color(skin), (len(form.v), 1))
        if blush:
            x, y, z = form.v.T
            d = ((np.abs(x) / width - .140) / .036) ** 2 + ((y - .655) / .022) ** 2
            rgb = mix(rgb, blush, .5 * np.exp(-d) * (z > 0))
        # A touch of occlusion under the chin.
        return rgb * (1 - .16 * np.clip((.610 - form.v[:, 1]) / .05, 0, 1))[:, None]
    skull = wrap(lump, (0, .76, 0), 40, 28)
    # Every human wears hair or a hood, so the crown and the back of the skull are never seen.
    x, y, z = skull.v.T
    hidden = (y > crown) | ((z < -.06) & (y > .785))
    skull.keep(~np.all(hidden[skull.f], axis=1))
    c.add(skull, paint, 'head', FACE)
    if ears:
        pair = both if ears is True else (lambda form: form)
        # Big ears that stand out and open to the front, as in the drawings.
        at = np.array([.214 * width + (.012 if ears is True else .030), .690, .046 if ears is True else .070])
        turn = rotation((0, 1, 0), 48)
        for ahead, radii, tint in ((0, (.050, .062, .024), 1), (.017, (.025, .036, .012), np.array([.84, .62, .54]))):
            c.add(pair(wrap(ball((0, 0, ahead), radii), (0, 0, ahead), 18, 12, .1, axis=2).turned(turn).moved(at)), color(skin) * tint, 'head', FACE)
        # The front rim lies against the cheek, where no outline can form, so its line is drawn.
        from wardrobe import _crease
        a = np.radians(np.linspace(78, 262, 13))
        rim = np.c_[.046 * np.cos(a), .057 * np.sin(a), np.full(13, .0125)]
        c.add(pair(_crease(rim, np.tile([0, 0, 1.0], (13, 1)), .0055).turned(turn).moved(at)), color(skin) * np.array([.42, .24, .20]), 'head', 'cloth_noline')
    return FaceCanvas(c, lump)


def dot_eyes(face, center=(.095, .715), half=(.022, .034), rgb='#2b1a1c', shine='#ffffff', iris=None, pupil=True):
    """Simple glossy eyes for animals; iris adds a coloured ring around the pupil."""
    cx, cy = center
    for side in (1, -1):
        def shut(q):
            u = (np.abs(q[:, 0]) - cx) / half[0]
            return np.c_[q[:, 0], cy - .006 + .010 * (1 - u * u) + (q[:, 1] - cy) * .17]

        def happy(q):
            # Raised cheeks cover the lower part of the eye.
            u = (np.abs(q[:, 0]) - cx) / half[0]
            return np.c_[q[:, 0], np.maximum(q[:, 1], cy - half[1] * (.30 + .45 * u * u)) + .003]

        def sad(q):
            # The upper lid hangs towards the outer corner.
            u = (np.abs(q[:, 0]) - cx) / half[0]
            return np.c_[q[:, 0], np.minimum(q[:, 1], cy + half[1] * (.58 - .46 * u))]
        def inside(q):
            # Iris and shines vanish within the line of the closed lid.
            return shut(np.c_[np.sign(q[:, 0]) * (cx + (np.abs(q[:, 0]) - cx) * .3), np.full(len(q), cy)])
        eye = dict(blink=shut, smile=happy, frown=sad)
        within = dict(eye, blink=inside)
        middle = (side * cx, cy)
        face.blob(oval(middle, half, 24), rgb, .0030, 3, **eye)
        if iris:
            face.blob(oval((side * cx, cy), (half[0] * .74, half[1] * .84), 22), iris, .0038, 3, **within)
            if pupil:
                face.blob(oval((side * cx, cy + .002), (half[0] * .34, half[1] * .56), 14), rgb, .0046, 2, **within)
        face.blob(oval((side * cx - half[0] * .30, cy + half[1] * .42), (half[0] * .36, half[1] * .28), 12), shine, .0054, 1, **within)
        face.blob(oval((side * cx + half[0] * .34, cy - half[1] * .46), (half[0] * .17, half[1] * .13), 8), shine, .0054, 1, **within)


def animal_mouth(face, y=.655, width=.026, line='#5a3230', inside='#8c2a33', tongue='#f08a80', always_open=0.0, stem=.016, height=1.0):
    """The soft double curve under a nose. It opens into a small laugh.
    Drawn large, because the whole figure is often less than a hundred pixels tall."""
    width *= 1.4
    def curve(side, count=9):
        u = np.linspace(0, 1, count)
        return np.c_[side * width * u, y - .014 * np.sin(np.pi * u) + .007 * u]

    def grin(q):
        u = np.clip(np.abs(q[:, 0]) / width, 0, 1)
        return np.c_[q[:, 0] * 1.16, q[:, 1] + .011 * u ** 1.5]

    def arch(q):
        """How far a point moves when the double curve turns into one that hangs down."""
        u = np.clip(np.abs(q[:, 0]) / width, 0, 1)
        return .005 - .024 * u * u + .014 * np.sin(np.pi * u) - .007 * u
    a = np.linspace(np.pi, 2 * np.pi, 13)
    drop = .040 * height
    hole = np.vstack([np.c_[width * .74 * np.cos(a), y - .002 + drop * np.sin(a)],
                      np.c_[np.linspace(width * .74, -width * .74, 7)[1:-1], np.full(5, y - .003)]])

    def closed(q):
        return np.c_[q[:, 0], y - .004 + (q[:, 1] - y + .004) * max(always_open, .02)]

    def wide(q):
        # A mouth that is open at rest opens further, or it would not move in speech.
        return np.c_[q[:, 0], y - .004 + (q[:, 1] - y + .004) * (1 + .40 * always_open)]

    def shut(q):
        return np.c_[q[:, 0] * .8, y - .004 + (q[:, 1] - y + .004) * .02 + arch(q * [.8, 1]) - .010 * np.sin(np.pi * np.clip(np.abs(q[:, 0]) * .8 / width, 0, 1))]
    for points, rgb, lift in ((hole, inside, .0014), (oval((0, y - .028 * height), (width * .50, .0135 * height), 14), tongue, .0024)):
        face.blob(points, rgb, lift, 2, rest=closed, mouthOpen=wide, smile=lambda q: grin(closed(q)), frown=shut)
    for side in (1, -1):
        face.stroke(curve(side), [.0065, .0075, .0045], line, .0036, smile=grin,
                    # Without a stem there is a beak, and the shut mouth hides behind it.
                    frown=lambda q: q * [1 if stem else .6, 1] + np.c_[np.zeros(len(q)), arch(q)])
    if stem:
        face.stroke(np.c_[np.zeros(4), np.linspace(y + stem, y, 4)], [.004, .005], line, .0036)


def cheeks(face, rgb='#ffb3a0', center=(.150, .665), half=(.024, .014)):
    for side in (1, -1):
        face.blob(oval((side * center[0], center[1]), half, 18), rgb, .0012, 2)


def screen(face, outline, glass, shine, rim=.0016):
    """A dark visor with a soft reflection."""
    face.blob(outline, glass, rim, 6)
    if shine is not None:
        middle = outline.mean(0)
        reach = np.ptp(outline, axis=0) / 2
        for dx, long, thick in ((-.62, .30, .020), (-.44, .20, .010)):
            x = middle[0] + reach[0] * dx
            face.stroke(spline([(x - reach[0] * .10, middle[1] + reach[1] * (.62 - long)), (x + reach[0] * .10, middle[1] + reach[1] * .66)], 5),
                        [thick * .7, thick, thick * .7], shine, rim + .0010)


def glasses(c, surface, paint, center=(.094, .706), half=(.054, .050), wire=.0055, power=2.0, gap=.016, tilt=0.0):
    """Frames that float just in front of the face, with arms back to the ears."""
    from forms import join, loop, tube
    cx, cy = center
    parts, arms = [], []
    front = float(surface(np.array([[cx * .6, cy]]))[0]) + gap
    for side in (1, -1):
        rim = oval((side * cx, cy), half, 28, power)
        z = np.maximum(surface(rim) + gap * .7, front - .85 * np.maximum(np.abs(rim[:, 0]) - cx * .6, 0) ** 1.35)
        parts.append(loop(np.c_[rim, z], wire))
        x = side * (cx + half[0])
        edge = float(surface(np.array([[x * .97, cy]]))[0]) + gap * .7
        arms.append(tube([(x, cy + .006, edge), (side * .216, cy + .010, .085), (side * .232, cy + .008, .0)], [wire] * 3, 7, 6))
    inner = cx - half[0]
    z = float(surface(np.array([[inner, cy]]))[0]) + gap
    parts.append(tube([(-inner, cy + .008, z), (0, cy + .016, z + .010), (inner, cy + .008, z)], [wire] * 3, 7, 6))
    # Thin wire would drown in its own outline.
    c.add(join(*parts, *arms), paint, 'head', 'cloth_noline')
