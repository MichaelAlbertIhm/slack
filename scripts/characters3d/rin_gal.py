"""Piranha gal, shown for id rin: a spotted cap with teeth and wild green curls."""
import numpy as np

import faces
import gals
import rig
import wardrobe as w
from forms import ball, both, circle, grid, loop, plate, rotation, strand, tube, unit, wrap
from hair import Scalp, add_hair
from model import CLOTH, SKIN, Character
from paint import mix

SKINTONE, RED, WHITE, GREEN, GREEN_DEEP, LENS = '#ffcfae', '#f5101a', '#fbf9ff', '#1b7406', '#104600', '#fff2c4'


# The drawing: head axis at column 118, chin at row 160.
D = gals.Drawing(118, 160)


def build():
    c = Character('rin', [('spring_hair_left', 'head', (.200, .790, -.04)), ('spring_hair_right', 'head', (-.200, .790, -.04))])
    c.ink, c.look = gals.INK, gals.LOOK
    c.build = rig.Build(head=1.0, width=1.01, torso=.98, sleeve=.98, arm=.96, hand=1.08, leg=.78, thigh=1.10, foot=1.16)
    canvas = faces.human_head(c, SKINTONE)
    # Two great cream teeth hang from the cap where her eyes would be, and do the work of eyes.
    for corners in ([(76, 104), (112, 82), (113, 128), (80, 142)], [(117, 80), (149, 62), (151, 112), (118, 127)]):
        shape = D.flat(np.vstack([np.linspace(a, b, 6)[:-1] for a, b in zip(corners, np.roll(corners, -1, 0))])) * [1, 1] + [.034, 0]
        middle = shape.mean(0)
        slope = .46

        def level(q, middle=middle):
            return middle[1] - .050 + slope * (q[:, 0] - middle[0])

        def lid(q):
            return np.c_[q[:, 0], level(q) + (q[:, 1] - level(q)) * .14]

        def happy(q, rim=0.0, middle=middle):
            return np.c_[q[:, 0], np.maximum(q[:, 1], level(q) - rim + .012 - 9 * (q[:, 0] - middle[0]) ** 2)]

        def sad(q, rim=0.0):
            return np.c_[q[:, 0], np.minimum(q[:, 1], level(q) + rim + .062)]
        canvas.blob(middle + (shape - middle) * 1.10, '#120c12', .0040, 3, blink=lid, smile=lambda q: happy(q, .006), frown=lambda q: sad(q, .007))
        canvas.blob(shape, lambda q: mix(LENS, '#e9dcae', np.clip((q[:, 1] - level(q) - .055) / .06, 0, 1)), .0052, 3, blink=lid, smile=happy, frown=sad)
    # A wide laughing mouth with a lilac tongue.
    hole = faces.spline([(-.030, .650), (.004, .646), (.040, .656), (.034, .622), (.012, .596), (-.012, .618), (-.030, .650)], 25)[:-1]
    tongue = faces.spline([(-.006, .618), (.012, .624), (.026, .616), (.012, .599), (-.006, .618)], 17)[:-1]
    hole, tongue = (np.array([.005, .650]) + (p - [.005, .650]) * [1.5, 1.3] for p in (hole, tongue))
    for shape, rgb, lift in ((hole + (hole - hole.mean(0)) * .16, '#2a1a22', .0014), (hole, '#5a1735', .0024), (tongue, '#c78be0', .0034)):
        canvas.blob(shape, rgb, lift, 2, mouthOpen=lambda q: np.c_[q[:, 0], .652 + (q[:, 1] - .652) * 1.25], smile=lambda q: np.c_[.005 + (q[:, 0] - .005) * 1.2, q[:, 1]],
                    frown=lambda q: np.c_[q[:, 0], .636 + (q[:, 1] - .636) * .25 - .006 * ((q[:, 0] - .005) / .035) ** 2])

    # Her curls: fat S-shaped locks with hooked ends.
    s = Scalp(center=(0, .805, -.012), radii=(.248, .240, .244))
    paint = lambda f: mix(GREEN, GREEN_DEEP, np.clip((f.s - .4) / .6, 0, 1) * .8)
    cap = s.cap(front=30, side=-8, back=-44)
    curls = []

    def curl(azimuth, profile, width, depth, sway, count):
        """A lock drawn as (distance from the axis, height), then turned around the head."""
        r, y = np.array(profile).T
        turn = np.radians(azimuth) + np.radians(sway) * np.sin(np.linspace(0, 2 * np.pi, len(r)))
        path = np.c_[r * np.sin(turn), y, r * np.cos(turn) - .012]
        swell = np.array([.62, .92, 1.05, .96, 1, .82, .52, 0])
        across = np.array([np.cos(np.radians(azimuth)), 0, -np.sin(np.radians(azimuth))])

        def outside(p):
            # Turning with the path keeps the hooks round.
            return np.cross(np.gradient(p, axis=0), across)
        return strand(path, width * swell, depth * swell, outside, count, soften=((0, .74, 0), .25))
    # The back is covered by long waves that no drawing shows.
    long = np.array([(.215, .790), (.300, .728), (.278, .645), (.330, .560), (.290, .458), (.320, .366), (.390, .356), (.400, .420)])
    for azimuth, reach, width, sway in ((112, .90, .100, 6), (146, .60, .110, -5)):
        for side in (1, -1):
            curls.append(curl(side * azimuth, long * [.84, reach] + [0, .790 * (1 - reach)], width, .066, side * sway, 18))
    curls.append(curl(180, long * [.82, .5] + [0, .790 * .5], .120, .062, 5, 18))
    # Bold S-curls with hooked ends, as drawn on either side of the face.
    front = [gals.Drawing(118, 153, .0036, yaw=0).lock(line, width, (.0, -.07, -.11), .042, root=.8, count=26) for line, width in (
        ([(150, 90), (180, 118), (212, 122), (230, 104), (221, 84)], 31), ([(156, 112), (176, 150), (204, 176), (228, 184), (226, 164), (210, 160)], 33),
        ([(150, 130), (168, 176), (188, 214), (214, 232), (222, 214), (208, 208)], 33), ([(146, 150), (156, 200), (166, 238), (190, 250), (200, 236)], 27),
        ([(74, 84), (46, 64), (20, 70), (12, 92), (26, 106)], 29), ([(70, 104), (50, 128), (26, 138), (6, 128), (2, 114)], 27),
        ([(84, 130), (62, 164), (38, 190), (16, 194), (14, 174), (30, 168)], 33), ([(88, 150), (70, 198), (50, 232), (28, 238), (24, 220), (38, 216)], 31),
        ([(94, 160), (86, 210), (74, 246), (54, 252), (50, 240)], 25))]

    def swing(p):
        free = rig.ramp(-p[:, 1], -.76, -.62) * np.clip(np.abs(p[:, 0]) / .12, 0, 1)
        left = p[:, 0] > 0
        return {'head': 1 - free, 'spring_hair_left': free * left, 'spring_hair_right': free * ~left}
    # A curl in front of the cheek covers the edge of her face.
    front.append(gals.Drawing(118, 160, .0038).lock([(172, 62), (162, 92), (160, 122), (174, 142), (192, 134), (190, 116)], 34, (.08, .150, .150, .120, .110), .044, root=.8, count=24))
    add_hair(c, front, paint, swing)
    add_hair(c, [cap, *curls], GREEN_DEEP, swing)

    # The cap: a red dome, a fat white lip lined with lilac, and fangs. It sits far to one side.
    tilt = rotation((0, 1, 0), 10) @ rotation((0, 0, 1), 25) @ rotation((1, 0, 0), -14)
    middle = np.array([0, .850, -.004])
    size3 = np.array([.310, .300, .300])
    dome = ball(middle, size3)
    c.add(wrap(dome, middle, 44, 14, low=2).turned(tilt, middle), RED, 'head', CLOTH)
    lip = loop(circle((0, .840, -.004), .318, .310, 44, axis=1), .046, 12, up=(0, 1, 0))
    c.add(loop(circle((0, .806, -.004), .296, .288, 44, axis=1), .034, 10, up=(0, 1, 0)).turned(tilt, middle), '#b3a4f0', 'head', CLOTH)
    c.add(lip.turned(tilt, middle), WHITE, 'head', CLOTH)
    for azimuth, elevation, size in ((4, 58, .072), (-52, 38, .062), (58, 36, .064), (112, 44, .070), (-112, 42, .068), (180, 46, .078)):
        d = np.array([np.sin(np.radians(azimuth)) * np.cos(np.radians(elevation)), np.sin(np.radians(elevation)), np.cos(np.radians(azimuth)) * np.cos(np.radians(elevation))])
        across = unit(np.cross([0, 1, 0], d))
        upward = np.cross(d, across)
        rows = []
        for k in (1.0, .97, .66, .33, 0):
            t = np.linspace(0, 2 * np.pi, 20, endpoint=False)
            q = unit(d + (np.cos(t)[:, None] * across + np.sin(t)[:, None] * upward) * size / .290 * k)
            rows.append(middle + q * (size3 + (-.004 if k == 1.0 else .005)))
        spot = grid(np.array(rows))
        if np.sum(spot.n[-1] * d) < 0:
            spot.n, spot.f = -spot.n, spot.f[:, ::-1]
        c.add(spot.turned(tilt, middle), WHITE, 'head', 'cloth_noline')
    for azimuth in (-62, 52):
        a = np.radians(azimuth)
        base = np.array([.284 * np.sin(a), .800, .276 * np.cos(a)])
        tooth = strand([base, base + [0, -.034, .002], base + [0, -.112, -.012]], [.050, .040, 0], [.013, .012, 0], (0, .80, 0), 8)
        c.add(tooth.turned(tilt, middle), WHITE, 'head', CLOTH)

    w.neck(c, SKINTONE)
    w.top(c, SKINTONE, .40, .512, .0, material=SKIN)
    dress = w.Body([(.195, .160, .130, 0), (.25, .144, .116, 0), (.33, .092, .080, 0), (.40, .112, .098, 0), (.462, .104, .086, 0)])
    w.top(c, RED, .204, .456, 0, body=dress)
    w.ring(c, dress, .206, WHITE, .009, .004)
    w.ring(c, dress, .335, '#b30a10', .009, .004)
    front = w.front_of(dress, .004)
    for x, y, r in ((-.082, .262, .040), (.086, .250, .042), (.0, .300, .016)):
        w.badge(c, faces.oval((x, y), (r, r * .92), 16), WHITE, front, .003)
        w.badge(c, faces.oval((-x, y + .004), (r, r * .92), 16), WHITE, lambda q: dress.front(q, -1), .003, side=-1)
    # A white sweetheart neckline.
    line = faces.spline([(-.066, .456), (-.056, .428), (-.030, .418), (0, .432), (.030, .418), (.056, .428), (.066, .456), (0, .458), (-.066, .456)], 33)[:-1] * [1.35, 1.25] - [0, .1215]
    w.badge(c, line, WHITE, front, .005)
    for side in (1, -1):
        c.add(tube([(side * .058, .450, .078), (side * .066, .500, .044), (side * .060, .510, -.012), (side * .054, .450, -.074)], [.0125, .0125], 9, 10, squash=.6), RED, 'chest')
    w.sleeve(c, SKINTONE, radii=(.038, .040, .037, .034, .030), end=.312, material=SKIN)
    w.mitts(c, SKINTONE, .9)
    w.trousers(c, '#b30a10', low=.228, waist=.27, radii=(.053, .053, .053, .053), grow=-.010)
    w.bare_legs(c, SKINTONE, radii=(.047, .042, .035, .032))
    w.pumps(c, RED, SKINTONE, '#8f0f18', splay=34)
    c.lower_head(.010)
    return c
