"""Ari: a fox scout with a coral scarf, a slate vest and a hip pouch."""
import numpy as np

import animals
import faces
import rig
import wardrobe as w
from forms import both, circle, join, loop, spline, strand
from model import FUR_BODY, Character
from paint import bands, color

FUR, FUR_DEEP, CREAM, INK = '#f98c3e', '#d86c2a', '#fcdcb6', '#3a1a12'
SCARF, SCARF_DEEP, VEST, VEST_DEEP, TRIM, BROWN, BROWN_DEEP, GOLD = '#e8674f', '#b9443a', '#4e6a68', '#33484a', '#d9b56a', '#80492f', '#552d1e', '#efa63a'
TAIL = [(0, .290, -.075), (.050, .228, -.130), (.100, .188, -.185), (.142, .185, -.245), (.166, .220, -.290), (.172, .270, -.315)]


def build():
    c = Character('ari-px', animals.ear_joints(.150, .930) + animals.tail_joints(TAIL))
    c.build = rig.Build(head=1.03, width=.98, depth=.90, torso=.90, sleeve=1.08, arm=1.02, hand=1.26, leg=.68, thigh=1.10, foot=0.78)

    def coat(form):
        # The chin is cream all the way round; the drawn patch gives it a clean upper edge in front.
        x, y, z = form.v.T
        return np.where(((y < .690) & (np.abs(np.arctan2(x, z)) < np.radians(118)))[:, None], color(CREAM), color(FUR))
    canvas = animals.head(c, coat, border=.690, seam=118, radii= (.244, .212, .212), jaw=(.208, .106, .172), cheek=((.186, .712, .050), (.078, .062, .078), .06), muzzle=((0, .690, .168), (.080, .050, .070), .07))
    # Pointed cheeks.
    c.add(both(strand([(.170, .735, .040), (.232, .722, .038), (.300, .738, .016)], [.060, .050, 0], [.034, .026, 0], (0, .74, 0), 8)), FUR, 'head', FUR_BODY)
    animals.patch(c, canvas, faces.oval((0, .655), (.200, .064), 48, 2.8), CREAM, .0034)
    animals.patch(c, canvas, faces.oval((0, .706), (.060, .036), 30, 2.2), CREAM, .0036)
    faces.human_eyes(canvas, ('#3f1a12', '#6b3019', '#a85a2c'), INK, center=(.104, .756), half=(.050, .050), iris_half=(.034, .054), look=-.014,
                     pupil='#2f120c', lash_weight=1.25, flick=0, white=('#ffffff', '#f0e2da'))
    animals.nose(c, canvas, .706, (.020, .013, .011), INK)
    faces.human_mouth(canvas, line=INK, y=.668, width=.030)
    # A stitched line of pale fur from the crown to the nose.
    for i in range(7):
        y = .985 - i * .034
        canvas.stroke(spline([(.012 - .002 * i, y), (.010 - .002 * i, y - .018)], 4), [.010, .010], '#ffd9a4', .002)
    animals.add_ears(c, *animals.pointed_ear((.128, .905, -.005), (.204, 1.150, -.012), .172, point=1.72, inner=.68, turn=48), FUR_DEEP, CREAM)
    # The seam runs on over the crown.
    for a in range(92, 142, 10):
        animals.back_stroke(c, canvas, (a, a + 5.5), [.008, .008], '#ffd9a4')
    c.lower_head(.040)

    w.neck(c, FUR, FUR_BODY)
    w.sleeve(c, FUR, radii=(.044, .052, .054, .050, .046), end=.300, material=FUR_BODY)
    vest = w.Body([(.225, .140, .112, 0), (.30, .134, .106, 0), (.38, .124, .098, 0), (.450, .110, .090, 0), (.500, .080, .070, 0), (.520, .054, .052, 0)])
    w.top(c, VEST, .232, .505, 0, body=vest)
    w.ring(c, vest, .240, TRIM, .010, .005)
    front = w.front_of(vest, 0)
    w.badge(c, w.rectangle(-.070, .330, .040, .036, .3), VEST_DEEP, front, .007)
    w.badge(c, w.rectangle(-.070, .358, .042, .009, .5), '#6c8a86', front, .011)
    w.badge(c, faces.oval((.070, .425), (.032, .030), 20), GOLD, front, .010)
    w.badge(c, w.rectangle(0, .360, .0045, .125, .1, 12), VEST_DEEP, front, .004)
    w.satchel(c, BROWN, '#96562f', body=vest, clasp=GOLD, side=1, shoulder=-1, size=1.15)
    # The scarf: two soft turns and one end over the chest.
    a = np.linspace(0, 2 * np.pi, 36, endpoint=False)
    c.add(join(*[loop(np.c_[rx * np.sin(a), y + .006 * np.sin(a + .5), rz * np.cos(a) + .010], r, 12, up=(0, 1, 0)) for y, rx, rz, r in ((.498, .104, .094, .041), (.546, .096, .090, .036))]), SCARF, 'chest')
    w.badge(c, np.array([(-.088, .500), (-.030, .500), (-.026, .392), (-.056, .374), (-.092, .392)]), SCARF, front, .024)
    w.badge(c, np.array([(-.090, .412), (-.028, .412), (-.027, .396), (-.091, .396)]), SCARF_DEEP, front, .029)
    w.mitts(c, BROWN, 1.05)
    w.trousers(c, FUR, low=.03, waist=.30, radii=(.062, .058, .052, .050), grow=-.002, material=FUR_BODY)
    w.shoes(c, BROWN, BROWN_DEEP, shaft=.018, shaft_radius=.054)
    animals.tail(c, TAIL, [.030, .058, .082, .090, .070, .012], bands(FUR, (.66, CREAM)), (.66,), count=20)
    return c
