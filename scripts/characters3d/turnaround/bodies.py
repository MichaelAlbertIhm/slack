"""Bodies shared by the 8-direction sheets. Every view faces the viewer's left; numbers are sprite pixels."""
from pixel import ellipse, mirror, mix

# view -> (left leg, right leg): x of the leg's sides at the top and the ankle; the first one is drawn first
LEGS = {'F': ((21, 28.6), (11.4, 19)), 'L': ((19.4, 26), (14, 21.6)), 'BL': ((22, 29.2), (12.6, 20)), 'B': ((21, 28.6), (11.4, 19))}


def legs(s, view, cloth, shoe, cut=63, shoe_top=63, low=None, sole=None, wide=0.0, sock=None, sock_top=60, toe=2.0):
    """Two legs and shoes. cut: where the trouser ends; low: the colour under it (skin, fur); sole: a light edge."""
    for i, (a, b) in enumerate(LEGS[view]):
        a, b = a - wide, b + wide
        s.shape([(a, 54, 0), (b, 54, 0), (b, 68, 0), (a, 68, 0)], low or cloth, smooth=False)
        if sock:
            s.shape([(a, sock_top, 0), (b, sock_top, 0), (b, 68, 0), (a, 68, 0)], sock, smooth=False)
        if low or sock:
            s.shape([(a, 53), (b, 53), (b, cut), (a, cut)], cloth, smooth=False)
        front, back = {'F': ((1.8, .4) if i else (.4, 1.8)), 'L': (toe + 1.4, .2), 'BL': (1.6, .5), 'B': ((1, .3) if i else (.3, 1))}[view]
        t = shoe_top
        s.shape([(a - .2, t, 0), (b + .2, t, 0), (b + back, t + 3), (b + back, 70, 0), (a - front, 70, 0), (a - front, t + 4), (a - front * .5, t + 2)], shoe)
        if sole:
            s.box(round(a - front) + 1, 68, round(b + back) - round(a - front) - 2, 1, sole)


def torso(s, view, cloth, hem=56, wide=9.4, flare=0.0, shoulder=7.0, rim=2):
    """The trunk; returns its mask, so that details can be kept inside."""
    if view == 'L':
        x0, x1 = 20 - wide * .72, 20 + wide * .8
        return s.shape([(15.6, 38, 0), (24.6, 38, 0), (x1, 46), (x1 + flare, hem, 0), (x0 - flare, hem, 0), (x0, 47)], cloth, rim=rim)
    off = .8 if view == 'BL' else 0
    return s.shape([(20 - shoulder + off, 38, 0), (20 + shoulder + off, 38, 0), (20 + wide - .5 + off, 45), (20 + wide + flare + off, hem, 0), (20 - wide - flare + off, hem, 0), (20 - wide + .5 + off, 45)], cloth, rim=rim)


SLEEVE = [(26, 39), (29.5, 39.4), (33, 42.6), (35.6, 47), (36.6, 51), (35, 52), (30, 51.6), (28.4, 47)]
HAND = [(29.6, 50), (36.4, 50), (37.4, 53), (36, 55.8), (33, 57), (30.4, 56), (29, 53)]
NEAR = [(18.4, 39.6), (22, 39.4), (24.2, 43), (24.8, 48), (24.4, 52), (18, 52), (17.4, 47), (17.6, 43)]
NEAR_HAND = [(17.8, 50.4), (24.6, 50.4), (25, 53), (24, 56), (21, 57.2), (18.2, 56.4), (17, 54)]


def _move(points, dx, dy=0):
    return [(p[0] + dx, p[1] + dy) for p in points]


def arm(s, view, side, sleeve, hand, cuff=None, short=None, bend=0.0):
    """One arm. side 'near' is on the viewer's right in F, in the middle in L, on the left in BL and B.
    short: y where the sleeve ends and the skin begins."""
    if view == 'L':
        if side == 'far':
            return
        upper, low = NEAR, NEAR_HAND
    elif view == 'BL':
        upper, low = (_move(mirror(SLEEVE), 4), _move(mirror(HAND), 4)) if side == 'near' else (_move(SLEEVE, -.6), _move(HAND, -.6))
    else:
        right = (side == 'near') == (view == 'F')
        upper, low = (SLEEVE, HAND) if right else (mirror(SLEEVE), mirror(HAND))
    s.shape(low, hand)
    if short:
        s.shape(upper, hand)
        mask = s.mask(upper)
        s.shape([(0, 30), (40, 30), (40, short), (0, short)], sleeve, smooth=False, inside=mask)
    else:
        s.shape(upper, sleeve)
    if cuff:
        mask = s.mask(upper)
        s.shape([(0, 48.6), (40, 48.6), (40, 53), (0, 53)], cuff, smooth=False, inside=mask)


def strap(s, view, colour, mask, to_right_hip=True):
    """A strap from one shoulder to the other hip. to_right_hip: the bag hangs on the figure's own right hip."""
    if view == 'F':
        line = [(27, 38), (11, 53)] if to_right_hip else [(13, 38), (29, 53)]
    elif view in ('B', 'BL'):
        line = [(12, 38), (29, 53)] if to_right_hip else [(28, 38), (12, 53)]
    else:
        line = [(19, 38), (13, 46)] if to_right_hip else [(18, 38), (24, 54)]
    ink = s.ink
    s.stroke([(x, y - 2) for x, y in line], ink, 2, mask)
    s.stroke([(x, y + 2) for x, y in line], ink, 2, mask)
    s.stroke(line, colour, 3, mask)


def bag(s, x, y, w, h, colour, clasp=None, flap=.45):
    s.shape([(x, y + 1), (x + 1, y), (x + w - 1, y), (x + w, y + 1), (x + w, y + h - 1), (x + w - 1, y + h), (x + 1, y + h), (x, y + h - 1)], colour, smooth=False)
    s.stroke([(x + 1, y + h * flap), (x + w - 2, y + h * flap)], mix(colour, s.ink, .6))
    if clasp:
        s.box(x + w / 2 - 1, y + h * flap, 2, 2, clasp)
