"""Piranha gal, shown for id rin: a spotted cap with teeth and wild green curls."""
import numpy as np

import faces
import rig
import wardrobe as w
from forms import ball, both, circle, grid, loop, plate, rotation, strand, tube, unit, wrap
from hair import Scalp, add_hair
from model import CLOTH, SKIN, Character
from paint import mix

SKINTONE, RED, WHITE, GREEN, GREEN_DEEP, LENS = '#ffcfae', '#ea2229', '#fbf9ff', '#1f8a35', '#0f5c28', '#fff2c4'


def build():
    c = Character('rin', [('spring_hair_left', 'head', (.200, .790, -.04)), ('spring_hair_right', 'head', (-.200, .790, -.04))])
    c.build = rig.Build(head=1.06, width=1.09, torso=.96, sleeve=1.17, arm=.94, hand=1.18, leg=.74, thigh=1.04, foot=.88)
    canvas = faces.human_head(c, SKINTONE)
    # Wide pale shades sit where the cap shadows her eyes.
    lens = np.array([(.012, .796), (.166, .800), (.174, .712), (.118, .678), (.052, .682), (.014, .726)])
    lens = np.vstack([np.linspace(a, b, 5)[:-1] for a, b in zip(lens, np.roll(lens, -1, 0))])
    for side in (1, -1):
        shape = lens * [side, 1]
        middle = shape.mean(0)

        def lid(q):
            return np.c_[q[:, 0], .700 + (q[:, 1] - .716) * .14]

        def happy(q, rim=0.0):
            return np.c_[q[:, 0], np.maximum(q[:, 1], .708 - rim + .5 * np.maximum(.03 - np.abs(np.abs(q[:, 0]) - .094), 0))]

        def sad(q, rim=0.0):
            return np.c_[q[:, 0], np.minimum(q[:, 1], .776 + rim - .28 * np.maximum(np.abs(q[:, 0]) - .03, 0))]
        canvas.blob(middle + (shape - middle) * 1.09, '#2a1a22', .0040, 3, blink=lid, smile=lambda q: happy(q, .006), frown=lambda q: sad(q, .007))
        canvas.blob(shape, lambda q: mix(LENS, '#fbdf9a', np.clip((q[:, 1] - .690) / .11, 0, 1)), .0052, 3, blink=lid, smile=happy, frown=sad)
        # Two slanted glints say glass, not closed lids.
        for x, half in ((.052, .010), (.080, .005)):
            glint = np.array([(x - half - .010, .700), (x + half - .010, .700), (x + half + .016, .782), (x - half + .016, .782)]) + [side * .040 if side < 0 else 0, 0]
            glint = glint if side > 0 else glint * [-1, 1] - [.030, 0]
            glint = np.vstack([np.linspace(p, q, 4)[:-1] for p, q in zip(glint, np.roll(glint, -1, 0))])
            canvas.blob(glint, '#ffffff', .0062, 2, blink=lid, smile=happy, frown=sad)
    # A wide laughing mouth with a lilac tongue.
    hole = faces.spline([(-.030, .650), (.004, .646), (.040, .656), (.034, .622), (.012, .596), (-.012, .618), (-.030, .650)], 25)[:-1]
    tongue = faces.spline([(-.006, .618), (.012, .624), (.026, .616), (.012, .599), (-.006, .618)], 17)[:-1]
    hole, tongue = (np.array([.005, .650]) + (p - [.005, .650]) * [1.32, 1.18] for p in (hole, tongue))
    for shape, rgb, lift in ((hole + (hole - hole.mean(0)) * .16, '#2a1a22', .0014), (hole, '#5a1735', .0024), (tongue, '#c78be0', .0034)):
        canvas.blob(shape, rgb, lift, 2, mouthOpen=lambda q: np.c_[q[:, 0], .652 + (q[:, 1] - .652) * 1.25], smile=lambda q: np.c_[.005 + (q[:, 0] - .005) * 1.2, q[:, 1]],
                    frown=lambda q: np.c_[q[:, 0], .636 + (q[:, 1] - .636) * .25 - .006 * ((q[:, 0] - .005) / .035) ** 2])

    # Her curls: fat S-shaped locks with hooked ends.
    s = Scalp(center=(0, .805, -.012), radii=(.248, .240, .244))
    paint = lambda f: mix(GREEN, GREEN_DEEP, np.clip((f.s - .4) / .6, 0, 1) * .8)
    curls = [s.cap(front=30, side=-8, back=-44)]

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
    # Long waves all around, each ending in a hook that turns outwards and up.
    long = np.array([(.215, .790), (.300, .728), (.278, .645), (.350, .560), (.300, .458), (.350, .366), (.428, .356), (.446, .420)])
    for azimuth, reach, width, sway in ((66, .60, .070, 5), (94, .92, .088, -6), (118, .98, .092, 6), (150, .40, .092, -5)):
        for side in (1, -1):
            # The locks beside the face stop at the shoulder, and so do those at the nape: the dress and the legs show from the side and from behind.
            curls.append(curl(side * azimuth, long * [1 if azimuth < 140 else .84, reach] + [0, .790 * (1 - reach)], width, .066, side * sway, 20))
    curls.append(curl(180, long * [.82, .34] + [0, .790 * .66], .100, .062, 5, 20))
    # Slim locks lie over the gaps and hook outwards at different heights.
    slim = np.array([(.240, .770), (.316, .712), (.318, .640), (.352, .572), (.366, .512), (.410, .490), (.446, .514), (.440, .558)])
    for azimuth, drop, sway in ((54, .070, 4), (81, .030, -5), (110, .030, 5), (132, .060, -5)):
        for side in (1, -1):
            curls.append(curl(side * azimuth, slim + np.outer(np.r_[0, np.linspace(.4, 1, 7)], [0, drop]), .044, .040, side * sway, 16))
    # Short curls that flip up under the brim.
    short = np.array([(.225, .790), (.300, .770), (.344, .736), (.388, .736), (.420, .774), (.418, .824), (.388, .852), (.358, .846)])
    for azimuth, lift in ((78, 0.0), (112, -.050)):
        for side in (1, -1):
            curls.append(curl(side * azimuth, short + [0, lift - .02], .072, .052, 0, 16))

    def swing(p):
        free = rig.ramp(-p[:, 1], -.76, -.62) * np.clip(np.abs(p[:, 0]) / .12, 0, 1)
        left = p[:, 0] > 0
        return {'head': 1 - free, 'spring_hair_left': free * left, 'spring_hair_right': free * ~left}
    add_hair(c, curls, paint, swing)

    # The cap: a red dome, a fat white lip and four teeth.
    tilt = rotation((0, 0, 1), 9) @ rotation((1, 0, 0), -4)
    middle = np.array([0, .822, -.004])
    size3 = np.array([.284, .284, .280])
    dome = ball(middle, size3)
    c.add(wrap(dome, middle, 44, 14, low=6).turned(tilt, middle), RED, 'head', CLOTH)
    lip = loop(circle((0, .832, -.004), .286, .282, 44, axis=1), .036, 12, up=(0, 1, 0))
    c.add(lip.turned(tilt, middle), WHITE, 'head', CLOTH)
    for azimuth, elevation, size in ((4, 58, .072), (-52, 38, .062), (58, 36, .064), (112, 44, .070), (-112, 42, .068), (180, 46, .078)):
        d = np.array([np.sin(np.radians(azimuth)) * np.cos(np.radians(elevation)), np.sin(np.radians(elevation)), np.cos(np.radians(azimuth)) * np.cos(np.radians(elevation))])
        across = unit(np.cross([0, 1, 0], d))
        upward = np.cross(d, across)
        rows = []
        for k in (1.0, .97, .66, .33, 0):
            t = np.linspace(0, 2 * np.pi, 20, endpoint=False)
            q = unit(d + (np.cos(t)[:, None] * across + np.sin(t)[:, None] * upward) * size / .270 * k)
            rows.append(middle + q * (size3 + (-.004 if k == 1.0 else .005)))
        spot = grid(np.array(rows))
        if np.sum(spot.n[-1] * d) < 0:
            spot.n, spot.f = -spot.n, spot.f[:, ::-1]
        c.add(spot.turned(tilt, middle), WHITE, 'head', 'cloth_noline')
    for azimuth in (-58, -20, 20, 58):
        a = np.radians(azimuth)
        base = np.array([.276 * np.sin(a), .822, .276 * np.cos(a)])
        tooth = strand([base, base + [0, -.022, .004], base + [0, -.066, -.004]], [.036, .030, 0], [.013, .012, 0], (0, .80, 0), 8)
        c.add(tooth.turned(tilt, middle), WHITE, 'head', CLOTH)

    w.neck(c, SKINTONE)
    w.top(c, SKINTONE, .40, .512, .0, material=SKIN)
    dress = w.Body([(.195, .160, .130, 0), (.25, .144, .116, 0), (.33, .108, .090, 0), (.40, .117, .098, 0), (.462, .104, .086, 0)])
    w.top(c, RED, .204, .456, 0, body=dress)
    w.ring(c, dress, .206, WHITE, .009, .004)
    w.ring(c, dress, .335, '#b9141f', .009, .004)
    front = w.front_of(dress, 0)
    for x, y, r in ((-.090, .280, .024), (.004, .262, .026), (.092, .290, .022), (-.044, .228, .015), (.058, .230, .015)):
        w.badge(c, faces.oval((x, y), (r, r * .92), 16), WHITE, front, .003)
        w.badge(c, faces.oval((-x, y + .004), (r, r * .92), 16), WHITE, lambda q: dress.front(q, -1), .003, side=-1)
    # A white sweetheart neckline.
    line = faces.spline([(-.066, .456), (-.056, .428), (-.030, .418), (0, .432), (.030, .418), (.056, .428), (.066, .456), (0, .458), (-.066, .456)], 33)[:-1] * [1.35, 1.25] - [0, .1215]
    w.badge(c, line, WHITE, front, .005)
    for side in (1, -1):
        c.add(tube([(side * .058, .450, .078), (side * .066, .500, .044), (side * .060, .510, -.012), (side * .054, .450, -.074)], [.0125, .0125], 9, 10, squash=.6), RED, 'chest')
    w.sleeve(c, SKINTONE, radii=(.038, .040, .037, .034, .030), end=.312, material=SKIN)
    w.hands(c, SKINTONE)
    w.trousers(c, '#b9141f', low=.228, waist=.27, radii=(.053, .053, .053, .053), grow=-.010)
    w.bare_legs(c, SKINTONE)
    w.pumps(c, RED, SKINTONE, '#8f0f18')
    c.lower_head(.010)
    return c
