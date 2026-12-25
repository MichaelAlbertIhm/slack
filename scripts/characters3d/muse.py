"""Muse: a raccoon maker in a paint-splashed work apron."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import both, join, spline, strand, tube
from model import FUR_BODY, Character
from paint import bands, color

FUR, FUR_DEEP, CREAM, MASK = '#ad958c', '#695853', '#f0dccb', '#42363a'
RUST, RUST_DEEP, TEAL, AMBER = '#c75f2c', '#9c431d', '#417d78', '#e8982c'
TAIL = [(0, .285, -.075), (.050, .230, -.130), (.100, .182, -.185), (.142, .172, -.240), (.170, .205, -.285), (.180, .262, -.300)]


def build():
    c = Character('muse', animals.ear_joints(.160, .940) + animals.tail_joints(TAIL))
    c.build = rig.Build(head=1.02, width=1.0, depth=.90, torso=0.98, sleeve=1.10, arm=1.02, hand=1.29, leg=0.77, thigh=1.12, foot=0.78)
    def coat(form):
        # Cream from the cheeks down, as far round as the side views show it.
        x, y, z = form.v.T
        return np.where(((y < .735) & (np.abs(np.arctan2(x, z)) < np.radians(90)))[:, None], color(CREAM), color(FUR))
    canvas = animals.head(c, coat, (.226, .214, .208), border=.735, seam=90, jaw=(.204, .108, .172), cheek=((.176, .735, .040), (.098, .080, .084), .05),
                          muzzle=((0, .696, .185), (.062, .046, .050), .05))
    # Fluffy cheek points.
    c.add(both(join(strand([(.150, .800, .070), (.226, .796, .070), (.278, .814, .050)], [.066, .054, 0], [.034, .026, 0], (0, .74, 0), 8),
                    strand([(.160, .755, .080), (.236, .742, .078), (.292, .744, .058)], [.070, .056, 0], [.032, .024, 0], (0, .72, 0), 8),
                    strand([(.140, .710, .085), (.208, .684, .080), (.254, .666, .058)], [.070, .054, 0], [.030, .022, 0], (0, .72, 0), 8))),
          CREAM, 'head', FUR_BODY)
    for side in (1, -1):
        animals.patch(c, canvas, faces.oval((side * .104, .792), (.112, .098), 34), CREAM, .0030)
    animals.patch(c, canvas, faces.oval((0, .802), (.046, .050), 20), FUR_DEEP, .0048)
    for side in (1, -1):
        mask = spline([(.022, .752), (.052, .800), (.108, .812), (.170, .778), (.226, .706), (.172, .668), (.100, .680), (.046, .708), (.022, .752)], 33)[:-1]
        animals.patch(c, canvas, mask * [side * .96, 1] + [0, .030], MASK, .0062)
    # Three dark streaks run down the forehead.
    for x, top, low, wide in ((0, .975, .850, .017), (.052, .960, .880, .012), (-.052, .960, .880, .012)):
        canvas.stroke(spline([(x, top), (x * .92, (top + low) / 2), (x * .70, low)], 9), [wide * .5, wide, .002], FUR_DEEP, .0026)
    # They go on behind the ears, and fade out above the nape.
    for turn, end, wide in ((0, 200, .013), (13, 178, .009), (-13, 178, .009)):
        animals.back_stroke(c, canvas, (108, end), [.002, wide, wide * .8, .001], FUR_DEEP, turn)
    faces.dot_eyes(canvas, (.106, .774), (.032, .056), rgb='#241615', iris=AMBER, pupil=False)
    animals.nose(c, canvas, .738, (.025, .018, .014), '#2f2427')
    faces.animal_mouth(canvas, .706, .034, always_open=.95, stem=.016, height=1.25, line='#3a2018')
    animals.add_ears(c, *animals.pointed_ear((.142, .885, -.005), (.198, 1.100, -.012), .128, inner=.66, point=1.7), FUR_DEEP, CREAM)
    # Dark fluff inside the ears.
    c.add(both(strand([(.128, .930, .022), (.142, .985, .022), (.150, 1.020, .014)], [.034, .028, 0], [.010, .008, 0], (0, .95, -1), 7)), FUR_DEEP, lambda p: {'spring_ear_left': (p[:, 0] > 0) * 1.0, 'spring_ear_right': (p[:, 0] <= 0) * 1.0}, FUR_BODY)
    tufts = [animals.tuft([(x + .010, .985, .02), (x * 1.2 + .016, 1.035, .025), (x * 1.6 + .034, 1.075 + dy, .030)], .032, .018, (0, .9, 0)) for x, dy in ((0, .02), (.028, 0), (-.028, 0))]
    c.add(join(*tufts), FUR, 'head', FUR_BODY)

    w.neck(c, FUR, FUR_BODY)
    w.top(c, CREAM, grow=.004)
    w.sleeve(c, CREAM, end=.205, radii=(.040, .050, .058, .062, .061), cuff='#ead0b4', cuff_radius=.063, cuff_length=.018)
    w.forearm(c, FUR_DEEP, start=.15, radii=(.038, .036, .034), material=FUR_BODY)
    w.mitts(c, FUR_DEEP, material=FUR_BODY)
    w.trousers(c, FUR_DEEP, low=.03, waist=.31, radii=(.056, .052, .046, .045), grow=-.002, material=FUR_BODY)
    w.shoes(c, '#5d4a48', '#3a2d2d', shaft=.012, shaft_radius=.052)
    apron = w.Body([(.215, .162, .134, 0), (.27, .146, .118, 0), (.335, .128, .102, 0), (.40, .122, .098, 0), (.460, .108, .090, 0), (.500, .080, .074, 0)])
    c.add(apron.coat(.220, .352, .030, .012, back=True), RUST, rig.garment)
    front = w.front_of(apron, .006)
    w.folds(c, RUST_DEEP, w.front_of(apron, .012), [[(-.028, .250), (-.024, .290), (-.026, .322)], [(.020, .232), (.016, .250), (.018, .262)], [(-.112, .236), (-.104, .262), (-.104, .300)], [(.120, .236), (.112, .262), (.112, .300)]])
    w.limb_folds(c, '#c9ab8c', (.040, .050, .058, .062, .061), [(.085, 10, 80, .015), (.120, -20, 75, .016), (.150, -65, 15, -.014)], end=.190)
    w.badge(c, w.rectangle(-.008, .408, .080, .066, .3), RUST, w.front_of(w.TRUNK, .008), .010, rings=3)
    w.ring(c, apron, .345, RUST_DEEP, .008, .010)
    for side in (1, -1):
        x = side * np.array([.054, .058, .050, .030])
        path = np.c_[x, [.455, .492, .515, .518], [.092, .066, .020, -.050]]
        c.add(tube(path, [.0085, .0085], 8, 10), RUST_DEEP, 'chest')
    w.badge(c, w.rectangle(.058, .306, .054, .040, .2), CREAM, front, .010)
    w.badge(c, w.rectangle(.058, .338, .056, .009, .4), '#fff3e2', front, .015)
    w.badge(c, w.rectangle(-.070, .296, .044, .036, .3), '#b06a58', front, .008)
    # A teal rag hangs from the belt, over the paint pouch.
    w.badge(c, w.rectangle(-.074, .338, .050, .013, .4), TEAL, front, .014)
    w.badge(c, w.rectangle(-.030, .308, .012, .040, .4), TEAL, front, .014)
    # The apron is tied at the back: two loops, two ends and a knot.
    behind = w.back_of(apron, .012)
    for side in (1, -1):
        loop_ = spline([(0, .345), (.030, .372), (.066, .370), (.062, .338), (.030, .330), (0, .345)], 21)[:-1]
        end = np.array([(.002, .340), (.014, .336), (.044, .276), (.024, .270)])
        for shape, lift in ((end, .006), (loop_, .011)):
            w.badge(c, shape * [side, 1], RUST_DEEP, behind, lift, side=-1)
    w.badge(c, w.rectangle(0, .346, .013, .014, .4), RUST, behind, .016, side=-1)
    # Brushes in the chest loop and paint on the cloth.
    chest = w.front_of(w.TRUNK, .018)
    for x, top, tip in ((.030, .468, '#f5a52e'), (.046, .458, '#e2574c')):
        z = float(chest(np.array([[x, .420]]))[0]) + .006
        c.add(tube([(x, .398, z), (x, top, z)], [.0055, .0055], 8, 5), '#e8c9a0', 'chest')
        c.add(tube([(x, top, z), (x, top + .018, z)], [.0085, .0050], 8, 4), tip, 'chest')
    for x, y, r, paint in ((-.078, .262, .021, '#f3c14a'), (-.052, .290, .011, '#5fae9f'), (-.092, .296, .012, '#e8907e'), (-.050, .240, .009, '#e2574c'), (.024, .250, .010, '#8fd0c4')):
        w.badge(c, faces.oval((x, y), (r, r * .85), 14), paint, front, .004)
    animals.tail(c, TAIL, [.032, .054, .068, .070, .058, .020], bands(FUR_DEEP, (.18, CREAM), (.34, FUR_DEEP), (.50, CREAM), (.66, FUR_DEEP), (.82, CREAM)),
                 (.18, .34, .50, .66, .82), count=20)
    c.lower_head(.045)
    return c
