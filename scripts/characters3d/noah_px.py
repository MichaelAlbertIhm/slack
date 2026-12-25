"""Noah: a bear gardener in olive overalls with leather pouches."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import ball, both, join, spline, strand, tube, wrap
from model import FUR_BODY, Character

FUR, FUR_DEEP, CREAM, INK = '#b9724f', '#8a4f3a', '#f6d3b0', '#35201a'
OLIVE, OLIVE_DEEP, SHIRT, LEATHER, LEATHER_DEEP, GOLD, LEAF, BOOT = '#7f7843', '#565029', '#f3dfc6', '#96683c', '#64422a', '#e9a03a', '#d9c040', '#7a5144'


def build():
    c = Character('noah-px', animals.ear_joints(.150, .950))
    c.build = rig.Build(head=1.04, width=1.04, depth=.96, torso=1.01, sleeve=1.10, arm=1.02, hand=1.30, leg=0.77, thigh=1.12, foot=0.83, stance=0.015)
    canvas = animals.head(c, FUR, (.246, .222, .214), (.214, .112, .176), cheek=((.176, .690, .050), (.084, .070, .080), .06), muzzle=((0, .692, .186), (.084, .070, .070), .05))
    # Tufts of fur on the cheeks and the crown.
    c.add(both(join(strand([(.180, .735, .030), (.232, .728, .030), (.284, .742, .012)], [.044, .036, 0], [.026, .020, 0], (0, .74, 0), 8),
                    strand([(.180, .690, .040), (.230, .672, .036), (.276, .668, .018)], [.044, .034, 0], [.026, .020, 0], (0, .72, 0), 8))), FUR, 'head', FUR_BODY)
    c.add(join(*[animals.tuft([(x, .985, .03), (x + .010, 1.030, .034), (tx, 1.048 + dy, .036)], .034, .018, (0, .9, 0)) for x, tx, dy in ((0, .034, .014), (-.034, -.052, 0))]), FUR, 'head', FUR_BODY)
    animals.patch(c, canvas, faces.oval((0, .692), (.098, .088), 40, 2.3), CREAM, .0036)
    faces.dot_eyes(canvas, (.110, .802), (.033, .055), rgb=INK)
    animals.nose(c, canvas, .764, (.034, .021, .016), INK)
    faces.animal_mouth(canvas, .708, .036, stem=.040, line=INK)
    canvas.stroke(spline([(-.050, .985), (-.030, .955), (-.052, .930), (-.030, .912)], 9), [.004, .009, .009, .004], FUR_DEEP, .002)
    # Round ears.
    at = np.array([.166, .960, -.010])
    c.add(both(wrap(ball(at, (.100, .102, .066)), at, 26, 16, .3)), FUR, lambda p: {'spring_ear_left': (p[:, 0] > 0) * 1.0, 'spring_ear_right': (p[:, 0] <= 0) * 1.0}, FUR_BODY)
    inner = at + [.010, -.004, .048]
    c.add(both(wrap(ball(inner, (.060, .062, .024)), inner, 22, 12, .2)), CREAM, lambda p: {'spring_ear_left': (p[:, 0] > 0) * 1.0, 'spring_ear_right': (p[:, 0] <= 0) * 1.0}, 'fur_patch_noline')
    c.lower_head(.045)

    w.neck(c, FUR, FUR_BODY)
    w.top(c, SHIRT, grow=.004)
    w.sleeve(c, SHIRT, end=.225, radii=(.048, .060, .064, .062, .060), cuff='#d9bd9c', cuff_radius=.062, cuff_length=.022)
    w.forearm(c, FUR, start=.17, radii=(.042, .042, .040), material=FUR_BODY)
    w.mitts(c, FUR, 1.05, FUR_BODY)
    overall = w.Body([(.230, .138, .114, 0), (.30, .134, .110, 0), (.355, .128, .104, 0), (.41, .122, .099, 0)])
    w.top(c, OLIVE, .236, .376, 0, body=overall)
    chest, front = w.front_of(w.TRUNK, .006), w.front_of(overall, 0)
    w.badge(c, w.rectangle(0, .412, .084, .066, .25), OLIVE, chest, .012, rings=3)
    # The straps cross on the back.
    for side in (1, -1):
        path = np.c_[side * np.array([.064, .068, .058, .034, -.058]), [.452, .494, .516, .490, .372], [.098, .068, .010, -.062, -.098]]
        c.add(tube(path, [.0145, .0145], 8, 14, squash=.6), OLIVE_DEEP, 'chest')
    w.badge(c, faces.oval((-.062, .452), (.018, .018), 14), GOLD, chest, .026)
    w.badge(c, w.rectangle(0, .318, .060, .042, .3), OLIVE_DEEP, front, .008)
    w.badge(c, w.rectangle(0, .350, .062, .010, .4), '#98904f', front, .012)
    back = w.back_of(overall, 0)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .058, .322, .034, .030, .3), OLIVE_DEEP, back, .006, side=-1)
    # Two yellow leaves are pinned to the bib.
    for turn, shift in ((.75, (.016, .402)), (.25, (.040, .436))):
        u = np.linspace(0, 2 * np.pi, 20, endpoint=False)
        leaf = np.c_[.044 * np.cos(u), .022 * np.sin(u) * (1 - .35 * np.cos(u))] @ np.array([[np.cos(turn), np.sin(turn)], [-np.sin(turn), np.cos(turn)]]) + shift
        w.badge(c, leaf, LEAF, chest, .026)
    # A tool belt with a pouch on either hip.
    w.ring(c, overall, .285, LEATHER_DEEP, .012, .006)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .096, .262, .036, .044, .35), LEATHER, front, .032)
        w.badge(c, w.rectangle(side * .096, .290, .038, .016, .4), '#ab7a48', front, .038)
    w.trousers(c, OLIVE, low=.070, waist=.30, radii=(.070, .068, .066, .066), grow=.010, cuff=OLIVE_DEEP)
    # A stub of a tail.
    c.add(wrap(ball((0, .262, -.128), (.034, .032, .030)), (0, .262, -.128), 16, 10, .2), FUR, 'hips', FUR_BODY)
    w.shoes(c, BOOT, '#4a2d26', shaft=.014, shaft_radius=.056, width=.060)
    return c
