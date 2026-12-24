"""Sora: burgundy twin tails, amber eyes and a coral crew jacket."""
import numpy as np

import faces
import humanoid
import rig
from model import Character, FaceCanvas, color, mix
from sculpt import Sculpt, band, bezier, box, ellipsoid, loft, shape, spline, tube

HAIR, HAIR_DEEP, HAIR_LIGHT = map(color, ('#8a4760', '#5a2c44', '#c97a90'))
CORAL, CORAL_DEEP, CREAM = '#ee6f5e', '#c94f4a', '#fff0dc'
CROWN, CROWN_RADII = np.array([0, .815, -.010]), np.array([.260, .262, .250])
TIE = np.array([.252, .628, -.070])


def on_head(azimuth, elevation, lift=0.0):
    """A point on the hair surface; azimuth 0 is the front, +90 her left."""
    a, e = np.radians(azimuth), np.radians(elevation)
    d = np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])
    return CROWN + d * (CROWN_RADII + lift)


def lock(start, end, widths, sway=0.0, lift=.006, flatten=.42):
    """A flat strand combed over the head from one (azimuth, elevation) to another."""
    t = np.linspace(0, 1, 10)
    azimuth = start[0] + (end[0] - start[0]) * t ** .75 + sway * np.sin(np.pi * t)
    elevation = start[1] + (end[1] - start[1]) * t
    points = [on_head(a, e, -.012 + (lift + .012) * min(1, u * 2.5) + lift * u) for a, e, u in zip(azimuth, elevation, t)]
    return tube(points, widths, flatten, CROWN)


def hair():
    s = Sculpt((-.40, .52, -.32), (.40, 1.12, .32), .004)
    s.add(ellipsoid(CROWN, CROWN_RADII - .008))
    # Open the face, then drop the fringe back over the forehead.
    s.cut(ellipsoid((0, .695, .235), (.190, .185, .210)), .010)
    s.cut(box((0, .50, .06), (.40, .115, .24)), .02)
    body = [.010, .062, .058, .036, .004]
    for azimuth, tip, low, sway in ((-4, -2, -9, 3), (-20, -23, 0, -3), (17, 20, -1, 3),
                                    (-36, -46, -8, -4), (34, 44, -9, 4)):
        s.add(lock((azimuth * .7, 62), (tip, low), body, sway, .012), .010)
    # Long strands framing the cheeks.
    for side in (1, -1):
        s.add(lock((side * 48, 55), (side * 60, -46), [.045, .062, .056, .040, .004], side * 6, .010), .010)
        s.add(lock((side * 75, 50), (side * 80, -52), [.045, .070, .066, .046, .005], side * 3, .008), .010)
    # The back falls in overlapping layers, alternately raised so they read apart.
    for i, azimuth in enumerate((100, 123, 146, 169, 191, 214, 237, 260)):
        outward = np.sign(180 - azimuth)
        s.add(lock((azimuth, 66), (azimuth - 4 * outward, -56 if i % 2 else -49), [.004, .058, .068, .052, .004],
                   5 * outward, .004 + .015 * (i % 2)), .005)
    # Wing tufts that flick away from the head.
    s.both(tube(spline([(.185, .965, -.02), (.285, .925, -.03), (.342, .850, -.03), (.322, .778, -.02)], 12),
                [.030, .046, .040, .004], .6, (0, .84, 0)), .014)
    s.both(tube(spline([(.225, .860, -.05), (.300, .815, -.06), (.332, .745, -.06), (.352, .715, -.05)], 10),
                [.040, .042, .026, .003], .6, (0, .80, 0)), .014)
    # Hair drawn down into each tie.
    s.both(tube([(.205, .760, -.09), TIE + [-.012, .016, 0]], [.060, .034]), .02)
    return s


def tails():
    s = Sculpt((-.44, .38, -.20), (.44, .66, .06), .0036)
    x, y, z = TIE
    for tip, bow, wide in (((.045, -.215, .010), (.085, -.060, .015), .050), ((-.015, -.200, .030), (-.040, -.080, .040), .046),
                           ((.085, -.165, -.015), (.105, -.030, -.010), .040), ((.020, -.205, -.045), (.030, -.070, -.060), .046)):
        mid = TIE + np.array(bow)
        s.both(tube(bezier([TIE, mid, TIE + (np.array(bow) + tip) / 2 + [.008, 0, 0], TIE + tip], 10),
                    [.024, wide, wide * 1.05, wide * .62, .003]), .010)
    return s


def cowlick():
    s = Sculpt((-.18, 1.02, -.08), (.10, 1.24, .08), .0032)
    s.add(tube(spline([(.028, 1.050, -.02), (.052, 1.115, -.012), (.020, 1.172, 0), (-.050, 1.188, .008),
                       (-.112, 1.158, .012), (-.140, 1.105, .012)], 20), [.017, .021, .025, .024, .017, .003]))
    return s


def paint_hair(p, n):
    """Deep roots and tips with a jagged band of light around the crown."""
    rgb = mix(HAIR, HAIR_DEEP, np.clip((.74 - p[:, 1]) / .22, 0, .75))
    around = np.arctan2(p[:, 0], p[:, 2])
    line = .935 + .012 * np.sin(around * 11) + .007 * np.sin(around * 23 + 1)
    band = np.exp(-((p[:, 1] - line) / .020) ** 2) * np.clip(np.hypot(p[:, 0], p[:, 2]) * 8 - .6, 0, 1)
    rgb = mix(rgb, HAIR_LIGHT, .80 * band)
    return mix(rgb, HAIR_LIGHT, .30 * np.clip(n[:, 1], 0, 1))


def paint_tail(p, n):
    rgb = mix(HAIR, HAIR_DEEP, np.clip((.50 - p[:, 1]) / .10, 0, .8))
    return mix(rgb, HAIR_LIGHT, .55 * np.exp(-((p[:, 1] - .555) / .016) ** 2))


def paint_skin(p, n):
    rgb = np.tile(color('#ffdcc6'), (len(p), 1))
    for side in (1, -1):
        d = ((p[:, 0] - side * .138) / .034) ** 2 + ((p[:, 1] - .655) / .020) ** 2
        rgb = mix(rgb, color('#ff9d8c'), .60 * np.exp(-d) * (p[:, 2] > 0))
    return rgb


SHELL = loft([(.255, .150, .120, 0), (.31, .152, .122, 0), (.40, .137, .110, 0), (.47, .116, .096, 0), (.520, .078, .074, 0)])
LINING = loft([(.20, .136, .106, 0), (.31, .138, .108, 0), (.40, .123, .096, 0), (.47, .100, .082, 0), (.60, .062, .060, 0)])
OPENING = box((0, .38, .12), (.036, .20, .12))


def jacket():
    s = Sculpt((-.33, .23, -.15), (.33, .57, .16), .0036)
    s.add(SHELL)
    s.both(tube([(.070, .478, 0), (.110, .488, 0), (.190, .490, 0), (.262, .490, 0)], [.050, .052, .053, .052]), .035)
    s.cut(LINING)
    s.cut(OPENING, .008)
    s.cut(ellipsoid((0, .545, .02), (.066, .045, .075)), .006)
    # Leave gaps under the stripe and cuff, or the sleeve pokes through them when it bends.
    s.both_cut(band((.172, .490, 0), 0, .09, .008))
    s.both_cut(band((.288, .490, 0), 0, .09, .010))
    return s


def jacket_bands():
    s = Sculpt((-.33, .23, -.15), (.33, .57, .16), .0036)
    s.add(loft([(.246, .152, .122, 0), (.254, .160, .130, 0), (.278, .160, .130, 0), (.286, .156, .126, 0)]))
    s.cut(LINING)
    s.cut(OPENING, .006)
    s.both(band((.288, .490, 0), 0, .057, .016, .008))
    return s


def on_jacket(outline, thickness=.006):
    """Raise a flat (x, y) outline from the front of the jacket."""
    surface = SHELL[0]
    return shape(lambda p: np.maximum(np.maximum(outline(p[..., 0], p[..., 1]), np.abs(surface(p)) - thickness),
                                      -p[..., 2]), (-.14, .33, .02), (.14, .49, .16))


def rectangle(cx, cy, w, h):
    return lambda x, y: np.maximum(np.abs(x - cx) - w, np.abs(y - cy) - h)


def star(cx, cy, size):
    def distance(x, y):
        a = np.arctan2(x - cx, y - cy)
        r = np.hypot(x - cx, y - cy)
        return r - size * (.78 + .22 * np.cos(5 * a))
    return distance


def cream_trim():
    s = Sculpt((-.20, .33, -.14), (.20, .58, .16), .0032)
    collar = [(.046, .458, .102), (.076, .500, .072), (.092, .527, .010), (.066, .533, -.055), (0, .530, -.080)]
    collar += [(-x, y, z) for x, y, z in collar[-2::-1]]
    s.add(tube(spline(collar, 28), [.010, .021, .023, .023, .022, .023, .023, .021, .010]))
    s.add(on_jacket(rectangle(-.084, .418, .024, .011)))
    s.both(band((.172, .490, 0), 0, .0585, .013))
    return s


def shirt():
    s = Sculpt((-.14, .25, -.12), (.14, .56, .13), .0045)
    s.add(loft([(.268, .118, .092, 0), (.33, .122, .096, 0), (.42, .108, .086, 0), (.50, .080, .066, 0), (.525, .052, .048, 0)]))
    return s


def neck():
    s = Sculpt((-.08, .47, -.08), (.08, .62, .08), .005)
    s.add(tube([(0, .49, -.004), (0, .60, 0)], [.043, .043]))
    return s


def ties():
    s = Sculpt((-.34, .56, -.14), (.34, .70, 0), .0036)
    s.both(ellipsoid(TIE + [0, .004, 0], (.040, .022, .040)))
    return s


def build():
    sora = Character('sora', [
        ('spring_hair_left', 'head', tuple(TIE)),
        ('spring_hair_right', 'head', tuple(TIE * [-1, 1, 1])),
        ('spring_hair_top', 'head', (.028, 1.060, -.02)),
        ('spring_hair_top_tip', 'spring_hair_top', (-.020, 1.186, .004)),
    ])
    head = rig.rigid('head')

    def tail_skin(p):
        return {'spring_hair_left': (p[:, 0] > 0) * 1.0, 'spring_hair_right': (p[:, 0] <= 0) * 1.0}

    def cowlick_skin(p):
        t = rig.ramp(-p[:, 0], -.03, .06) * rig.ramp(p[:, 1], 1.08, 1.12)
        base = rig.ramp(p[:, 1], 1.055, 1.085)
        return {'head': 1 - base, 'spring_hair_top': base * (1 - t), 'spring_hair_top_tip': base * t}

    skull = humanoid.head()
    surface = humanoid.head_distance(skull)
    canvas = FaceCanvas(sora, surface)
    faces.human_eyes(canvas, ('#4a1420', '#b04a1e', '#ffbe45'), '#3b1424')
    faces.brows(canvas, '#6e2c4c')
    faces.human_mouth(canvas)
    visible = Sculpt(skull.low, skull.low + (skull.size - 1) * skull.voxel, skull.voxel)
    visible.field = skull.field.copy()
    visible.cut(box((0, .90, -.20), (.3, .32, .20)), 0)   # hidden under the hair

    sora.part('head', visible, paint_skin, head, 1150)
    sora.part('hair', hair(), paint_hair, head, 3300)
    sora.part('tails', tails(), paint_tail, tail_skin, 860)
    sora.part('cowlick', cowlick(), paint_hair, cowlick_skin, 220)
    sora.part('ties', ties(), CORAL, head, 180)
    sora.part('neck', neck(), '#f7c3ab', lambda p: {'neck': np.ones(len(p))}, 60)
    sora.part('shirt', shirt(), CREAM, rig.torso, 240)
    sora.part('jacket', jacket(), CORAL, rig.torso_and_arms, 940, rig.ELBOWS)
    sora.part('bands', jacket_bands(), CORAL_DEEP, rig.torso_and_arms, 460)
    sora.part('trim', cream_trim(), CREAM, rig.torso_and_arms, 560)
    badge = Sculpt((.03, .36, .03), (.14, .48, .15), .0022).add(on_jacket(star(.086, .418, .0205), .009))
    sora.part('badge', badge, '#ffc93c', rig.stuck_to((.086, .418, .1), rig.torso_and_arms), 120)
    sora.part('hands', humanoid.hands(), '#ffdcc6', rig.arm, 660)
    sora.part('trousers', humanoid.trousers(), '#434866', rig.legs, 380, rig.KNEES)
    sora.part('boots', humanoid.boots(), '#5e3d50', rig.legs, 560)
    sora.part('soles', humanoid.soles(), '#38202f', rig.legs, 160)
    return sora
