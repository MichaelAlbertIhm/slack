"""Bodies and clothes shared by the cast. Everything follows the joints in rig.py."""
import numpy as np

import rig
from forms import Body, ball, blend, both, capsule, circle, grid, join, loop, plate, rotation, spline, tube, unit, wrap
from model import CLOTH, SKIN
from paint import bands, color

SHOULDER, WRIST = .49, .305
FOLD = 'cloth_noline'

# Half width and depth of the trunk, from the hips to the base of the neck.
TRUNK = Body([(.215, .100, .078, 0), (.27, .116, .090, 0), (.34, .112, .088, 0), (.41, .106, .084, 0),
              (.465, .094, .076, 0), (.500, .066, .062, 0), (.520, .046, .048, 0)])


def slim_arm(radii):
    """Arms are thin at the shoulder and fill out towards the hand, as on the 8-direction sheets."""
    return np.asarray(radii, float) * np.linspace(.74, .90, len(radii))


LEG = .79       # the sheets draw slender legs with a gap between them


def neck(c, skin, material=SKIN):
    c.add(tube([(0, .47, -.004), (0, .54, -.002), (0, .61, 0)], [.042, .038, .040], 16, 5), skin, 'neck', material)


def top(c, paint, low=.262, high=.512, grow=.004, weights=rig.garment, body=TRUNK, material=CLOTH, borders=()):
    """A shirt, vest or fur chest: the closed trunk."""
    return c.add(body.solid(low, high, 32, 10, borders, grow), paint, weights, material)


def sleeve(c, paint, start=.060, end=.285, radii=(.044, .050, .050, .047, .046), borders=(), material=CLOTH,
           cuff=None, cuff_radius=.055, cuff_length=.030, drop=0.0):
    """A sleeve or bare arm along the T-pose, with an optional turned cuff."""
    radii = slim_arm(radii)
    path = [(start, SHOULDER - .014, 0), (start + .05, SHOULDER - .002, 0), ((start + end) / 2, SHOULDER, 0),
            (end, SHOULDER - drop, 0)]
    c.add(both(tube(path, radii, 18, 15, borders, up=(0, 0, 1))), paint, rig.arm, material)
    if cuff:
        x = end - cuff_length * .55
        c.add(both(tube([(x, SHOULDER, 0), (x + cuff_length, SHOULDER, 0)], [cuff_radius, cuff_radius], 18, 4,
                        up=(0, 0, 1))), cuff, rig.arm, material)


def forearm(c, paint, start=.12, end=.312, radii=(.036, .034, .030), material=SKIN):
    radii = np.asarray(radii) * .94
    c.add(both(tube([(start, SHOULDER, 0), (end, SHOULDER, 0)], radii, 14, 9, up=(0, 0, 1))), paint, rig.arm, material)


def hands(c, paint, size=1.0, material=SKIN):
    """Relaxed hands: a soft palm, three full curled fingers and a thumb, palms down."""
    o = np.array([WRIST, SHOULDER, 0])

    def at(x, y, z):
        return o + np.array([x, y, z]) * size
    palm = blend(ball(at(.032, -.001, .000), np.array([.036, .025, .035]) * size, 2.3),
                 (capsule(at(-.012, 0, 0), at(.012, 0, 0), .028 * size, .026 * size), .012))
    pieces = [wrap(palm, at(.028, 0, 0), 16, 10, .1, axis=2)]
    for z, long, thick in ((-.0225, .034, .0142), (.0015, .043, .0152), (.0250, .038, .0145)):
        pieces.append(tube([at(.040, .003, z * .92), at(.056 + long * .30, .003, z), at(.060 + long * .72, -.009, z * .98),
                            at(.060 + long * .80, -.024, z * .95)], np.array([1, 1.02, .98, .82]) * thick * size, 8, 5,
                           caps=(False, True), up=(0, 0, 1)))
    pieces.append(tube([at(.006, -.002, .022), at(.028, -.006, .040), at(.048, -.013, .043)],
                       np.array([.0140, .0135, .0105]) * size, 8, 5, caps=(False, True), up=(0, 1, 0)))
    c.add(both(join(*pieces)), paint, rig.hand, material)


def mitts(c, paint, size=1.0, material=SKIN):
    """Paws and gloves: a round mitten with a thumb."""
    o = np.array([WRIST, SHOULDER, 0])
    paw = blend(ball(o + np.array([.036, -.004, 0]) * size, np.array([.047, .034, .040]) * size, 2.2),
                (capsule(o - [.012, 0, 0], o + [.012, 0, 0], .029 * size, .028 * size), .014),
                (capsule(o + np.array([.012, -.004, .026]) * size, o + np.array([.036, -.010, .046]) * size,
                         .015 * size, .013 * size), .010))
    c.add(both(wrap(paw, o + np.array([.026, -.003, .004]) * size, 24, 16, .12, axis=2)), paint, rig.hand, material)


def trousers(c, paint, low=.060, waist=.335, radii=(.066, .063, .058, .056), grow=.006, cuff=None, material=CLOTH,
             borders=()):
    radii = np.asarray(radii) * LEG
    c.add(TRUNK.solid(.226, waist, 32, 7, (), grow), paint if not callable(paint) else paint, rig.pelvis, material)
    # Even steps down the leg: bunched points would fold the cloth over itself.
    y = np.linspace(.268, low, 4)
    path = np.c_[np.interp(y, [.03, .12, .20, .268], [.075, .073, .068, .055]), y, np.zeros(4)]
    c.add(both(tube(path, radii, 20, 12,
                    borders, caps=(False, True), dome=.12 if low > .1 else .55)), paint, rig.leg, material)
    if cuff:
        c.add(both(tube([(.075, low - .004, 0), (.075, low + .022, 0)], [radii[-1] + .007] * 2, 20, 4, dome=.2)), cuff,
              rig.leg, material)


def bare_legs(c, paint, low=.03, radii=(.050, .046, .040, .038), material=SKIN, high=.262):
    """high ends the leg just inside shorts, so that no skin shows through when the knee bends."""
    radii = np.asarray(radii) * (LEG + .03)
    path = [(.060, .262, 0), (.069, .190, 0), (.074, .110, .001), (.076, low, -.002)]
    start = np.interp(-high, [-.262, -.190], [0, 1 / 3])
    at = np.linspace(start, 1, 4)
    c.add(both(tube(spline(path, at=at), spline(radii, at=at), 16, 12, caps=(high < .262, True), dome=.2 if high < .262 else .55)), paint, rig.leg, material)


def shoes(c, paint, sole='#3a2a30', length=.080, width=.055, height=.040, toe=1.0, shaft=0.0, shaft_radius=.055,
          trim=None, toe_cap=None, welt=True, splay=16, apart=0.0, reach=.024):
    """Chunky shoes; shaft raises them into boots, trim adds a rolled top.
    splay turns the toes out by that many degrees, apart sets the feet further apart,
    reach stretches the toes forward, which only the side views show."""
    length, middle = length + reach / 2, .040 + reach / 2
    def splayed(shape):
        return shape.turned(rotation((0, 1, 0), splay), (.078, 0, 0)).moved((apart, 0, 0))

    x, y = .078, .010
    form = blend(ball((x + .003, y, middle), (width, height, length * .93), 2.25),
                 (ball((x + .003, y - .004, .072 + reach), (width * 1.02 * toe, height * .84 * toe, length * .55), 2.2), .03),
                 (capsule((x, .02, -.004), (x, .045 + shaft, -.002), width * .90, shaft_radius), .035))

    def cut(p):
        return np.maximum(form(p), -.0165 - p[..., 1])
    shoe = wrap(cut, (x, .012, .022), 26, 15, .25)

    def paint_shoe(f):
        rgb = np.tile(color(paint), (len(f.v), 1))
        if toe_cap:
            rgb[(f.v[:, 2] > .086 + reach) & (f.v[:, 1] < .040)] = color(toe_cap)
        return rgb
    c.add(both(splayed(shoe)), paint_shoe, rig.foot)
    # The sole is its own rim, so its edge stays crisp. 
    angle = np.linspace(0, 2 * np.pi, 26, endpoint=False)
    w, d = width + .005, length + .005
    outline = np.c_[x + .003 + w * np.sign(np.sin(angle)) * np.abs(np.sin(angle)) ** .85,
                    middle + d * np.sign(np.cos(angle)) * np.abs(np.cos(angle)) ** .85]
    center = outline.mean(0)
    rows = [np.c_[(center + (outline - center) * k)[:, 0], np.full(26, h), (center + (outline - center) * k)[:, 1]]
            for k, h in ((.90, -.0285), (1, -.0285), (1, -.0140), (.96, -.0100), (0, -.0100))]
    rim = grid(np.array(rows))
    # The outline follows the normals. Level ones at the lower edge draw it on the floor around the sole, not below the floor.
    out = np.c_[outline - center, np.zeros(26)][:, [0, 2, 1]]
    rim.n[:26] = rim.n[26:52] = out / np.linalg.norm(out, axis=1, keepdims=True)
    under = grid(np.array([np.c_[(center + (outline - center) * k)[:, 0], np.full(26, -.0280), (center + (outline - center) * k)[:, 1]] for k in (0, .985)]))
    c.add(both(splayed(join(rim, under))), sole, rig.foot)
    if trim:
        h = .050 + shaft
        c.add(both(tube([(x, h - .012, -.002), (x, h + .012, -.002)], [shaft_radius + .010] * 2, 22, 4)), trim, rig.leg)
    elif welt:
        # A thin welt gives the opening a clean edge where the leg goes in.
        c.add(both(loop(circle((.0765, .072 + shaft, -.001), shaft_radius - .003, count=20, axis=1), .0065, 6, up=(0, 1, 0))),
              mixdown(paint, .72), rig.leg)


def pumps(c, paint, skin, sole='#3a2a30', splay=0):
    """Low-cut shoes with a pointed toe and a small heel; the instep stays bare."""
    x = .078
    bare = blend(capsule((x, .075, -.006), (x, .022, -.004), .037, .036), (capsule((x, .020, .000), (x + .002, -.002, .066), .036, .026), .030))
    shape = blend(capsule((x, .014, -.010), (x + .002, .000, .058), .040, .036), (capsule((x + .002, .000, .058), (x + .003, -.010, .112), .034, .012), .030))

    def low(p):
        # The opening dips towards the toe and the sole arches up to the heel.
        top = .030 - .30 * np.clip(p[..., 2] + .010, 0, .075)
        under = -.024 + .20 * np.clip(.030 - p[..., 2], 0, .08)
        return np.maximum(np.maximum(shape(p), p[..., 1] - top), under - p[..., 1])
    def splayed(form):
        return form.turned(rotation((0, 1, 0), splay), (x, 0, 0))
    c.add(both(splayed(wrap(bare, (x, .020, .010), 18, 14, .15))), skin, rig.foot, SKIN)
    c.add(both(splayed(wrap(low, (x, -.004, .022), 28, 18, .12))), paint, rig.foot)
    c.add(both(splayed(tube([(x, .006, -.036), (x, -.012, -.040), (x, -.0225, -.040)], [.020, .014, .012], 14, 5))), sole, rig.foot)


def ring(c, body, y, paint, height=.012, grow=.010, weights=rig.garment, tube_=False):
    """A belt, hem or waistband around the trunk."""
    return c.add(body.solid(y - height, y + height, 36, 4, (), grow, .004), paint, weights)


def collar(c, paint, spread=.078, drop=.462, stand=.532, thick=.020, weights='chest', back=.076):
    """A soft fold of cloth around the neck, open at the front."""
    half = [(.036, drop, .094), (.060, (drop + stand) / 2, .080), (spread, stand - .010, .030),
            (spread * .86, stand, -.034), (0, stand + .002, -back)]
    path = half + [(-x, y, z) for x, y, z in half[-2::-1]]
    c.add(tube(path, [.007, thick * .9, thick, thick, thick * 1.05, thick, thick, thick * .9, .007], 12, 30,
               squash=1.0), paint, weights)


def front_of(body=TRUNK, grow=.004):
    grown = Body([(y, w + grow, d + grow, z) for y, w, d, z in body.sections], body.power)
    return grown.front


def back_of(body=TRUNK, grow=.004):
    """The same surface seen from behind; use it with badge(..., side=-1)."""
    grown = Body([(y, w + grow, d + grow, z) for y, w, d, z in body.sections], body.power)
    return lambda xy: grown.front(xy, -1)


def rectangle(cx, cy, w, h, corner=.25, count=20):
    a = np.linspace(0, 2 * np.pi, count, endpoint=False) + .001
    k = 2 / (2 + 6 * (1 - corner))
    return np.c_[cx + w * np.sign(np.cos(a)) * np.abs(np.cos(a)) ** k, cy + h * np.sign(np.sin(a)) * np.abs(np.sin(a)) ** k]


def star(cx, cy, size, points=5, inner=.52, turn=0.0):
    a = np.linspace(0, 2 * np.pi, points * 4, endpoint=False) + turn
    r = size * np.tile([1, (1 + inner) / 2 * .93, inner, (1 + inner) / 2 * .93], points)
    return np.c_[cx + r * np.sin(a), cy + r * np.cos(a)]


def badge(c, outline, paint, surface, thick=.007, weights=rig.garment, seam=.0055, **kw):
    """A pocket, pin or patch on the chest; it moves with the cloth under it.
    Larger pieces get a dark seam around them, as in the drawings."""
    outline = np.asarray(outline)
    middle = outline.mean(0)
    size = np.ptp(outline, axis=0)
    if seam and size.min() > .030 and isinstance(paint, str):
        rim = middle + (outline - middle) * (1 + 2 * seam / size)
        badge(c, rim, color(paint) * .22 + color('#2a1712') * .5, surface, thick * .55, weights, 0, **kw)
    form = plate(outline, surface, thick, **kw)
    point = (middle[0], middle[1], .1 * kw.get('side', 1))
    return c.add(form, paint, rig.stuck_to(point, weights))


def _crease(path, out, width):
    """A flat ribbon that thins out at both ends and lies on cloth whose normals are out."""
    along = np.gradient(path, axis=0)
    side = unit(np.cross(out, along)) * (width * np.sin(np.linspace(.2, np.pi - .1, len(path))))[:, None]
    form = grid(np.stack([path - side, path + out * .0008, path + side], 1), around=False)
    if np.sum(form.n * np.repeat(out, 3, axis=0)) < 0:
        form.n, form.f = -form.n, form.f[:, ::-1]
    return form


def folds(c, paint, surface, lines, width=.0042):
    """Creases and seams on the front of a garment: each line is a few (x, y) points."""
    for line in lines:
        q = spline(np.asarray(line, float), 8)
        step = .004
        slope = np.c_[surface(q - [step, 0]) - surface(q + [step, 0]), surface(q - [0, step]) - surface(q + [0, step]), np.full(len(q), 2 * step)]
        out = unit(slope)
        c.add(_crease(np.c_[q, surface(q)] + out * .0025, out, width), paint, rig.garment, FOLD)


def limb_folds(c, paint, radii, spots, start=.060, end=.285, width=.0042, leg=False):
    """Creases round a sleeve, or round a trouser leg. radii are those of the cloth; a spot is
    (place along it, first angle, last angle, slant), with 0 degrees at the front and 90 on top (outside on a leg)."""
    radii = np.asarray(radii) * LEG if leg else slim_arm(radii)
    for at, first, last, slant in spots:
        t = np.linspace(0, 1, 7)
        a, x = np.radians(first + (last - first) * t), at + slant * t
        r = np.interp(x, np.linspace(*sorted((start, end)), len(radii)), radii if start < end else radii[::-1]) + .0025
        if leg:
            middle = np.c_[np.interp(x, [.03, .12, .20, .268], [.075, .073, .068, .055]), x, np.zeros(7)]
            out = np.c_[np.sin(a), np.zeros(7), np.cos(a)]
        else:
            middle = np.c_[x, np.full(7, SHOULDER), np.zeros(7)]
            out = np.c_[np.zeros(7), np.sin(a), np.cos(a)]
        c.add(both(_crease(middle + out * r[:, None], out, width)), paint, rig.leg if leg else rig.arm, FOLD)


def worn_sleeve(c, paint, radii, end=.285):
    """The usual creases of a loose sleeve: at the shoulder, in the elbow and above the cuff."""
    span = end - .060
    limb_folds(c, paint, radii, [(.060 + span * at, first, last, slant * span) for at, first, last, slant in
                                 ((.16, 10, 80, .09), (.34, -20, 75, .11), (.54, -65, 15, -.09), (.72, 15, 85, .07))], end=end)


def worn_legs(c, paint, radii, low):
    """Creases below the hip and round the knee of long trousers."""
    span = .268 - low
    limb_folds(c, paint, radii, [(.268 - span * at, first, last, slant) for at, first, last, slant in
                                 ((.26, -60, 20, .014), (.60, -20, 60, .012), (.72, -65, 0, -.010), (.86, 10, 75, .010))], start=.268, end=low, leg=True)


def satchel(c, strap, bag, clasp='#ffc93c', body=TRUNK, grow=.016, side=-1, shoulder=1, height=.272, size=1.0,
            shape=(.046, .038, .024), power=4.0, flap=True, out=.098):
    """A strap across the chest and a bag on the opposite hip. shape and power give the bag its form: 4 is boxy, 2 is a ball."""
    angles = np.linspace(0, 2 * np.pi, 41)[:-1]
    # A tilted loop: highest over one shoulder, lowest at the bag.
    rows = []
    for a in angles:
        lean = np.sin(a) * shoulder
        y = .395 + .118 * lean if lean > 0 else .395 + .105 * lean
        rows.append(body.points(np.array([y]), np.array([a]), grow)[0])
    path = np.array(rows)
    wide = .011
    tangent = unit(np.roll(path, -1, 0) - np.roll(path, 1, 0))
    outward = unit(path * [1, 0, 1])
    across = np.cross(tangent, outward)
    section = [(-wide, -.003), (-wide, .003), (0, .0045), (wide, .003), (wide, -.003)]
    points = np.stack([path + across * a + outward * b for a, b in section], 1)
    c.add(grid(points, around=True, along=True), strap, rig.torso)
    x = side * out
    center = np.array([x, height, float(body.front(np.array([[x, height]]))[0]) + .022])
    box = ball(center, np.array(shape) * size, power)
    form = wrap(box, center, 28, 16, .12)
    c.add(form, bag, rig.stuck_to((x, .30, 0), rig.torso))
    if flap:
        lid = np.array(shape) * [1.065, .684, 1.0]
        fold = ball(center + np.array([0, shape[1] * .37, .004]) * size, lid * size, power)
        c.add(wrap(fold, center + np.array([0, shape[1] * .37, .004]) * size, 28, 14, .12), mixdown(bag, .82), rig.stuck_to((x, .30, 0), rig.torso))
    if clasp:
        c.add(wrap(ball(center + [0, -.006, .029 * size], (.010, .010, .006)), center + [0, -.006, .029 * size], 12, 8, .05),
              clasp, rig.stuck_to((x, .30, 0), rig.torso))


def mixdown(value, amount):
    return color(value) * amount
