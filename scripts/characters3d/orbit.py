"""Orbit: a star-eyed astronaut robot with a planet ring."""
import numpy as np

import faces
import rig
import robots
import wardrobe as w
from forms import ball, circle, loop, rotation, tube, wrap
from model import CLOTH, Character

SHELL, NAVY, NAVY_LIGHT, GLASS, MINT, GOLD = '#f6dfcf', '#4b466a', '#665d86', '#262338', '#b0e6c6', '#eba842'


def star_eyes(canvas, center=(.084, .778), lift=.013):
    cx, cy = center
    a = np.linspace(0, 2 * np.pi, 32, endpoint=False)
    r = np.abs(np.cos(a)) ** 1.0 + np.abs(np.sin(a)) ** 1.0
    r = .058 / r ** 2.05
    for side in (1, -1):
        shape = np.c_[side * cx + r * np.cos(a) * .82, cy + r * np.sin(a) * 1.15]
        canvas.blob(shape, MINT, lift, 3, blink=lambda q: np.c_[q[:, 0], cy + (q[:, 1] - cy) * .16],
                    smile=lambda q: q + [0, .004], frown=lambda q: np.c_[q[:, 0], cy + (q[:, 1] - cy) * .7 - .006])


def build():
    c = Character('orbit')
    c.build = rig.Build(head=1.11, width=.96, depth=.88, torso=.95, sleeve=1.07, arm=1.02, hand=1.28, leg=.90, thigh=1.02, foot=0.77)
    canvas = robots.helmet(c, SHELL, (.200, .214, .214), (0, .785, 0))
    outline = faces.oval((0, .757), (.150, .152), 40, 2.3)
    robots.rim(c, canvas, faces.oval((0, .757), (.161, .163), 44, 2.3), '#d9bda9', .012)
    faces.screen(canvas, outline, GLASS, '#4a4f86', rim=.010)
    star_eyes(canvas)
    robots.led_mouth(canvas, MINT, .690, .014, width=.026)
    robots.ear_cups(c, .752, .122, '#d9bda9', SHELL, x=.182, bulge=.028)
    # A navy crown tipped to one side, ringed like a planet.
    tilt = rotation((0, 0, 1), 21) @ rotation((1, 0, 0), -7)
    middle = np.array([0, .800, -.004])
    crown = wrap(ball(middle, (.210, .268, .226)), middle, 40, 16, low=20)
    c.add(crown.turned(tilt, middle), NAVY_LIGHT, 'head')
    # The same cloth runs down the back of the helmet, behind the ear cups.
    hood = wrap(ball((0, .785, 0), (.211, .226, .226), 2.2), (0, .785, 0), 40, 28)
    hood.keep(np.all(((hood.v[:, 2] < .075) & (hood.v[:, 1] > .690))[hood.f], axis=1))
    c.add(hood, NAVY_LIGHT, 'head')
    ring = loop(circle((0, .905, -.004), .258, .248, 44, axis=1), .0275, 10, squash=1.0, up=(0, 1, 0))
    c.add(ring.turned(tilt, middle), GOLD, 'head')

    w.neck(c, SHELL, CLOTH)
    suit = w.Body([(.225, .122, .100, 0), (.29, .126, .102, 0), (.37, .121, .098, 0), (.450, .108, .090, 0), (.500, .080, .072, 0), (.520, .056, .056, 0)])
    w.top(c, SHELL, .240, .505, 0, body=suit)
    vest = w.Body([(.240, .140, .116, 0), (.30, .139, .114, 0), (.38, .130, .106, 0), (.455, .114, .095, 0), (.500, .084, .076, 0), (.520, .062, .062, 0)])
    c.add(vest.coat(.252, .500, .044, .014), NAVY_LIGHT, rig.garment)
    front = w.front_of(suit, .002)
    w.badge(c, w.rectangle(.010, .416, .092, .054, .45), NAVY, w.front_of(vest, .012), .010)
    w.badge(c, faces.oval((.006, .416), (.036, .034), 20), GOLD, w.front_of(vest, .012), .018)
    u = np.linspace(0, 2 * np.pi, 24, endpoint=False)
    ellipse = np.c_[.074 * np.cos(u), .0140 * np.sin(u)] @ np.array([[.94, .34], [-.34, .94]]) + [.006, .416]
    w.badge(c, ellipse, '#ffd98a', w.front_of(vest, .012), .015)
    w.badge(c, w.rectangle(0, .302, .048, .044, .3), '#d9c8c0', front, .022)
    w.badge(c, faces.oval((0, .302), (.024, .024), 20), '#8f8893', front, .029)
    w.badge(c, faces.oval((0, .302), (.010, .010), 14), MINT, front, .033)
    outer = w.front_of(vest, .007)
    w.folds(c, '#40395c', w.front_of(vest, .009), [[(s * .112, .440), (s * .096, .410), (s * .098, .350)] for s in (1, -1)] + [[(s * .118, .338), (s * .092, .334), (s * .062, .338)] for s in (1, -1)])
    w.worn_sleeve(c, '#c9ad9b', (.043, .051, .056, .060, .058))
    w.limb_folds(c, '#c9ad9b', (.070, .068, .066, .058), [(.225, -55, 20, .012), (.165, -10, 65, .012), (.150, -65, -5, -.008)], start=.268, end=.030, leg=True)
    # The planet again, large on the back of the vest.
    back = w.back_of(vest, .012)
    w.badge(c, faces.oval((0, .390), (.040, .038), 22), GOLD, back, .008, side=-1)
    w.badge(c, np.c_[.086 * np.cos(u), .0130 * np.sin(u)] @ np.array([[.90, -.43], [.43, .90]]) + [0, .390], '#ffd98a', back, .012, side=-1)
    for side in (1, -1):
        w.badge(c, w.rectangle(side * .092, .300, .034, .046, .3), NAVY, outer, .012)
        w.badge(c, w.rectangle(side * .092, .334, .036, .010, .4), NAVY_LIGHT, outer, .017)
    w.ring(c, vest, .256, NAVY_LIGHT, .008, .010)
    w.sleeve(c, w.bands(SHELL, (.52, NAVY_LIGHT), (.58, SHELL)), radii=(.043, .051, .056, .060, .058), borders=(.52, .58), cuff='#ead4c2', cuff_radius=.060)
    w.mitts(c, '#f0c0a0', material=CLOTH)
    w.trousers(c, w.bands(SHELL, (.50, NAVY), (.64, SHELL)), low=.030, waist=.30, radii=(.062, .060, .058, .050), grow=.008, borders=(.50, .64))
    w.shoes(c, '#565079', '#37324f', shaft=.0, shaft_radius=.058)
    c.lower_head(.045)
    return c
