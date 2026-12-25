"""Ari (fox), Patch (cat), Noah (bear), Muse (raccoon), Index (rabbit) and Pip (penguin) from every side."""
from bodies import arm, bag, legs, strap, torso
from pixel import Sheet, ellipse, mirror, mix, original

DARK = '#3a1a0e'


def both(s, points, *a, **k):
    s.shape(points, *a, **k)
    s.shape(mirror(points), *a, **k)


def ears(s, view, points, *a, **k):
    """Both ears; from the back left the near one stands closer to the middle."""
    s.shape(points if view != 'BL' else [(p[0] - .4,) + tuple(p[1:]) for p in points], *a, **k)
    s.shape(mirror(points) if view != 'BL' else [(p[0] + 4.6,) + tuple(p[1:]) for p in mirror(points)], *a, **k)


def dashes(s, points, colour):
    for a, b in points:
        s.box(a, b, 1, 2, colour)


# ------------------------------------------------------------------ Ari
def ari(view, right=False):
    s, art = Sheet('#46180a'), original('ari')
    fur, deep, cream, teal, red, brown, gold = '#fd8b3b', '#dc6c26', '#fdd6ac', '#4c6b69', '#f2674b', '#884a30', '#f7a637'
    # tail
    tail = {'F': [(24, 52), (30, 54), (36, 51), (39, 55), (37, 62), (31, 65), (25, 62)],
            'L': [(24, 52), (30, 53), (36, 50), (42, 53), (42, 60), (36, 65), (29, 63), (24, 59)]}
    tip = {'F': [(33, 50), (41, 50), (41, 66), (32, 66), (34, 58)], 'L': [(37, 48), (45, 48), (45, 68), (36, 68), (37.6, 58)]}
    if view in tail:
        m = s.shape(tail[view], fur, deep)
        s.shape(tip[view], cream, line=False, inside=m)
        s.shape(tail[view], fur, rim=0, inside=s.mask([(0, 0), (1, 0), (0, 1)]))
    legs(s, view, fur, brown, shoe_top=64, wide=-.6)
    m = torso(s, view, teal, 57, 8.8, .6)
    s.stroke([(8, 55), (32, 55)], '#d9b36f', 1, m)
    if view == 'F':
        for x in (13, 24):
            s.stroke([(x, 51), (x + 4, 51)], None, 1, m)
        s.stroke([(20, 44), (20, 56)], mix(teal, s.ink, .5), 1, m)
        s.shape(ellipse(25, 46, 2.7, 2.6), gold, rim=1)
    if view in ('B', 'BL'):
        s.stroke([(20, 46), (20, 56)], mix(teal, s.ink, .4), 1, m)
    if view == 'L' and not right:
        s.shape(ellipse(14.6, 46, 1.8, 2.6), gold, rim=1, inside=m)
    strap(s, view, '#99583a', m, to_right_hip=False)
    for side in ('far', 'near'):
        arm(s, view, side, fur, brown, cuff=brown)
    if view == 'F':
        bag(s, 24, 51, 8, 8, '#99583a', gold)
    if view == 'L' and not right:
        bag(s, 21, 52, 9, 9, '#99583a', gold)
    if view == 'B':
        bag(s, 8, 51, 7, 8, '#99583a')
    if view == 'BL' and not right:
        bag(s, 9, 51, 8, 9, '#99583a')
    if view in ('B', 'BL'):
        x = 0 if view == 'B' else 3
        m = s.shape([(18 + x, 50), (22 + x, 50), (28 + x, 54), (29 + x, 60), (24 + x, 66), (19 + x, 65), (17 + x, 58)], fur, deep)
        s.shape([(14 + x, 62), (20 + x, 60.5), (24 + x, 62), (31 + x, 60), (32 + x, 70), (12 + x, 70)], cream, line=False, inside=m)
    # scarf
    s.shape([(10.5, 37), (29.5, 37), (30, 41), (26, 43.6), (14, 43.6), (10, 41)] if view != 'L' else [(12.5, 37), (27, 37), (27.4, 41), (24, 43.6), (15, 43.6), (12, 41)], red)
    if view == 'F':
        s.shape([(13, 42, 0), (18.6, 42, 0), (18.4, 50, 0), (13.4, 50, 0)], red, smooth=False)
    # head
    if view in ('F', 'B', 'BL'):
        ear = [(24, 12), (26, 7), (31, 1.6), (35, .4), (38.6, 5), (39.4, 12), (38, 19), (33, 21)]
        inner = [(27.6, 12), (30, 7.4), (34, 3.6), (36.4, 8), (36.4, 15), (34.6, 19), (31, 16)]
        if view == 'F':
            both(s, ear, deep, rim=1)
            both(s, inner, cream, rim=1)
            s.shape(ellipse(20, 24, 17.4, 14.6, 2.2), fur)
            both(s, [(4, 24, 0), (1.6, 26.4), (-.6, 30, 0), (2, 31), (1.6, 33.6, 0), (6, 34), (9, 28, 0)], fur, rim=0, line=False)
            s.shape([(0, 30.6), (9, 30.6), (14, 29.4), (17, 27.4), (20, 26.8), (23, 27.4), (26, 29.4), (31, 30.6), (40, 30.6), (40, 40), (0, 40)], cream, rim=0, line=False, inside=s.mask([(4, 24, 0), (0, 30, 0), (3, 31), (3, 33, 0), (9, 37), (20, 38), (31, 37), (37, 33, 0), (37, 31), (40, 30, 0), (36, 24, 0)]))
            eye = (18, 22, 27, 31)
            s.stamp(art, eye, 25, 21, keep=lambda p: p[0] < 200 or p[2] > 200 or p[0] - p[2] > 60 and p[0] < 210)
            s.stamp(art, eye, 6, 21, flip=True, keep=lambda p: p[0] < 200 or p[2] > 200 or p[0] - p[2] > 60 and p[0] < 210)
            s.box(18, 28, 4, 1, s.ink), s.box(19, 29, 2, 1, s.ink), s.box(17, 33, 6, 1, s.ink)
            dashes(s, [(20, 11), (19, 14), (20, 17), (19, 20), (20, 23)], '#ffd9a4')
        else:
            x = 0 if view == 'B' else -1
            ears(s, view, ear, deep, rim=1)
            s.shape(ellipse(20, 24, 17.4, 14.6, 2.2), fur, rim=3)
            both(s, [(5, 24, 0), (1.6, 26.4), (-.6, 30, 0), (2, 31), (1.6, 33.6, 0), (5, 33)], fur, rim=0, line=False)
            if view == 'BL':
                s.shape([(-1, 29.6), (4, 29), (7, 32), (9, 36), (1.6, 33.6)], cream, rim=0, line=False)
            dashes(s, [(20 + 4 * x, y) for y in (11, 14, 17, 20)], '#ffd9a4')
    else:
        s.shape([(15, 13), (14.6, 6), (17, 1.4), (20, .6), (22, 6), (23, 13)], mix(deep, s.ink, .15), rim=1)
        s.shape([(3, 28), (4, 19), (9, 12.4), (19, 9.6), (29, 11.4), (36, 18), (37.4, 26), (34, 34), (26, 38.4), (14, 38.6), (7, 36.4), (2.4, 33), (.6, 30)], fur)
        s.shape([(0, 30.6), (8, 30), (16, 31), (26, 32.4), (31, 35), (30, 40), (0, 40)], cream, rim=0, line=False, inside=s.mask([(4, 28), (5, 24), (20, 24), (36, 26), (33, 33), (26, 37.4), (14, 37.6), (7, 35.4), (3.4, 32.4), (1.6, 30)]))
        s.shape([(24, 27), (30, 29), (35, 30, 0), (31, 33.6), (26, 33)], cream, rim=0, line=False)
        ear = [(20, 15), (21, 8), (24, 2.4), (27.6, .4), (31.6, 6), (33.4, 13), (32, 19), (26, 20)]
        s.shape(ear, deep, rim=1)
        s.shape([(22.4, 14), (23.4, 8.4), (26, 5), (28, 9), (28.4, 15), (26, 18)], cream, rim=1)
        s.stamp(art, (18, 22, 27, 31), 8, 21, flip=False, keep=lambda p: p[0] < 200 or p[2] > 200 or p[0] - p[2] > 60 and p[0] < 210)
        s.box(1, 28, 3, 2, s.ink), s.box(4, 33, 5, 1, s.ink)
        dashes(s, [(5, 18), (7, 15), (10, 12)], '#ffd9a4')
    return s.done(right)


# ------------------------------------------------------------------ Patch
def patch(view, right=False):
    s, art = Sheet('#3c1a10'), original('patch')
    fur, deep, pink, teal, brown, gold, dash = '#fdd5b0', '#dda97a', '#fa9172', '#56706c', '#a8603a', '#f0a930', '#bd8450'
    if view != 'F':
        x = {'L': 25, 'BL': 22, 'B': 20}[view]
    legs(s, view, fur, brown, shoe_top=64, wide=-.4)
    m = torso(s, view, teal, 57, 8.6, .4)
    if view == 'F':
        s.stroke([(20, 40), (20, 57)], mix(teal, s.ink, .6), 1, m)
        s.shape([(22, 50, 0), (28, 50, 0), (28, 56, 0), (22, 56, 0)], teal, smooth=False, inside=m)
        s.shape(ellipse(25, 44.6, 2.8, 2.9), gold, rim=1)
    if view == 'L' and not right:
        s.shape(ellipse(14.6, 45, 1.7, 2.8), gold, rim=1, inside=m)
    if view in ('B', 'BL'):
        s.stroke([(10, 52), (31, 52)], mix(teal, s.ink, .5), 1, m)
    strap(s, view, brown, m, to_right_hip=True)
    for side in ('far', 'near'):
        arm(s, view, side, fur, fur)
    if view == 'F':
        bag(s, 7, 49, 9, 9, brown, gold)
    if view == 'L' and right:
        bag(s, 16, 50, 9, 9, brown, gold)
    if view == 'B' or view == 'BL' and right is False:
        bag(s, 25, 50, 7, 8, brown)
    if view == 'BL' and right:
        bag(s, 9, 50, 8, 9, brown)
    ear = [(24, 9), (27, 5), (32, 1), (36, .4), (38.8, 5), (39.4, 13), (37, 18), (30, 16)]
    inner = [(28.4, 9.6), (31, 6), (35, 4.6), (36, 9), (35.6, 15), (32, 13)]
    if view == 'F':
        both(s, ear, fur, deep, rim=1)
        both(s, inner, pink, rim=0, line=deep)
        s.shape(ellipse(20, 22.4, 18.6, 16.2, 2.35), fur, deep, rim=3)
        both(s, [(26, 11), (30, 7), (33, 14), (30, 15)], fur, line=False, rim=0)
        both(s, inner, pink, rim=0, line='#a0432c')
        s.stamp(art, (19, 20, 23, 27), 26, 20, keep=lambda p: p[0] < 150 or p[2] > 200)
        s.stamp(art, (19, 20, 23, 27), 10, 20, keep=lambda p: p[0] < 150 or p[2] > 200)
        s.box(19, 24, 3, 2, '#a34c33')
        s.dots(['...i..i...', 'i..i..i..i', '.ii....ii.'], 15, 27, {'i': s.ink})
        for a in ((2, 25, 4), (3, 28, 3), (34, 25, 4), (34, 28, 3)):
            s.box(a[0], a[1], a[2], 1, s.ink)
        dashes(s, [(20, 7), (19, 10), (20, 13), (19, 16)], dash)
    elif view in ('B', 'BL'):
        ears(s, view, ear, fur, deep, rim=1)
        s.shape(ellipse(20, 22.4, 18.6, 16.2, 2.35), fur, deep, rim=4)
        ears(s, view, [(26, 11), (30, 7), (33, 14), (30, 15)], fur, line=False, rim=0)
        c = 20 if view == 'B' else 17
        dashes(s, [(c, 7), (c - 1, 10), (c, 13), (c - 1, 16), (c, 19), (c - 1, 22)], dash)
        if view == 'BL':
            s.box(2, 26, 3, 1, s.ink), s.box(3, 29, 3, 1, s.ink)
    else:
        s.shape([(13, 9), (14, 4), (17, .8), (20, 3), (22, 9)], mix(fur, s.ink, .14), rim=1)
        s.shape([(3, 25), (4, 15), (10, 8), (20, 5.8), (30, 8), (36.6, 15), (37.6, 24), (34, 33), (27, 38), (14, 38.4), (7, 36), (3, 31), (1.8, 28)], fur, deep, rim=3)
        s.shape([(18, 13), (19.6, 6), (23, 1), (26.6, .6), (30, 5), (32.4, 11), (30, 15.6), (23, 16.4)], fur, deep, rim=1)
        s.shape([(21, 12.6), (22.4, 7), (25, 4), (27.4, 8), (28, 13), (24, 14)], pink, rim=0, line='#a0432c')
        s.stamp(art, (19, 20, 23, 27), 9, 20, keep=lambda p: p[0] < 150 or p[2] > 200)
        s.box(2, 25, 2, 2, '#a34c33'), s.dots(['i....i', '.iiii.'], 2, 28, {'i': s.ink})
        s.box(17, 25, 6, 1, s.ink), s.box(17, 29, 4, 1, s.ink), s.box(21, 30, 3, 1, s.ink)
        dashes(s, [(8, 10), (6, 13)], dash)
    if view != 'F':
        t = {'L': [(26, 55), (30, 57), (33, 54), (35.6, 48), (38.6, 48), (38, 55), (34, 61), (27, 61)],
             'BL': [(22, 53), (26, 57), (32, 58), (36, 53), (39, 53), (38, 59), (32, 62.6), (24, 61), (20, 56)],
             'B': [(18, 53), (22, 53), (24, 58), (30, 60), (35, 56), (38, 57), (35, 62), (28, 64), (20, 61)]}[view]
        s.shape(t, fur, deep, rim=1)
    return s.done(right)


# ------------------------------------------------------------------ Noah
def noah(view, right=False):
    s, art = Sheet('#33190f'), original('noah')
    fur, deep, cream, green, brown, shirt, boot = '#bf7850', '#91583e', '#fbd9b0', '#847a44', '#9c6c42', '#fde2bf', '#835846'
    legs(s, view, green, boot, shoe_top=62, wide=.6)
    m = torso(s, view, shirt, 56, 9.8, .4, 7.6)
    line = mix(green, s.ink, .55)
    if view == 'F':
        s.shape([(13, 41, 0), (27, 41, 0), (28, 49), (30, 51), (30.6, 60), (9.4, 60), (10, 51), (12, 49)], green, smooth=False)
        s.shape([(15, 51, 0), (25, 51, 0), (25, 56, 0), (15, 56, 0)], green, rim=1, smooth=False)
        both(s, [(24.6, 37, 0), (27.6, 37, 0), (27.6, 43, 0), (24.6, 43, 0)], green, smooth=False)
        both(s, ellipse(26.2, 42, 1.8), '#f0a53a', rim=0)
        s.stroke([(20, 57), (20, 63)])
    elif view == 'L':
        s.shape([(13, 41, 0), (17, 41, 0), (18, 49, 0), (27, 50, 0), (28, 60, 0), (12.4, 60, 0)], green, smooth=False)
        s.stroke([(17, 41), (22, 38)], green, 3, m)
    else:
        s.shape([(9.6, 50, 0), (31, 50, 0), (31, 61, 0), (9.6, 61, 0)], green, smooth=False)
        s.stroke([(13, 38), (24, 50)], green, 3, m), s.stroke([(27, 38), (16, 50)], green, 3, m)
        s.shape([(18, 53, 0), (24, 53, 0), (24, 58, 0), (18, 58, 0)] if view == 'BL' else [(12.4, 53, 0), (18, 53, 0), (18, 58, 0), (12.4, 58, 0)], green, rim=1, smooth=False)
        if view == 'B':
            s.shape([(22, 53, 0), (27.6, 53, 0), (27.6, 58, 0), (22, 58, 0)], green, rim=1, smooth=False)
        s.shape(ellipse(21 if view == 'BL' else 20, 61, 2.6), fur, deep, rim=1)
    for side in ('far', 'near'):
        arm(s, view, side, shirt, fur)
        if side == 'far' and view == 'F':
            both(s, [(26, 53), (32, 53), (32, 59), (30, 61), (26.6, 60)], brown, smooth=False)
    if view == 'L':
        s.shape([(17, 56), (25, 56), (25, 61), (23, 63), (18, 62)], brown, smooth=False)
    if view in ('F', 'L'):
        leaf = [(22, 48), (23, 44.4), (27, 42.4), (29, 43), (28, 47), (25, 49.6)] if view == 'F' else [(12.4, 47), (13, 43.6), (15.4, 42.6), (16.4, 45), (15, 48.6)]
        if not right:
            s.shape(leaf, '#d6c23e', rim=1)
    ear = [(25, 9), (27, 3), (32, .6), (37, 3), (39.4, 8.6), (37.6, 14.4), (33, 16)]
    inner = [(28.6, 9), (30, 6), (33, 5.6), (35.6, 9), (35, 13), (32, 14)]
    tuft = [(15, 8), (15.4, 5), (18, 5.6), (19.6, 3), (22, 5.4), (25.4, 5.6), (25, 9)]
    if view in ('F', 'B', 'BL'):
        ears(s, view, ear, fur, deep, rim=1)
        if view == 'F':
            both(s, inner, cream, rim=0)
        cheek = [(5, 24), (1.4, 24.6, 0), (2.6, 27), (1, 29, 0), (3, 31), (2, 33, 0), (8, 35)]
        s.shape(tuft, fur, rim=0)
        s.shape(ellipse(20, 22.6, 17, 16.2, 2.35), fur, deep, rim=3)
        both(s, cheek, fur, rim=0, line=False)
        s.shape([(16, 9.4), (17, 6.4), (20, 6), (24, 7.4), (24, 10)], fur, rim=0, line=False)
        if view == 'F':
            s.shape(ellipse(20, 29.4, 7.4, 6.8, 2.4), cream, rim=0, line=False)
            for x in (10, 26):
                s.stamp(art, (21, 18, 25, 25), x, 18, keep=lambda p: p[0] < 150 or p[2] > 120)
            s.dots(['.iiii.', '..ii..', '...i..', '...i..', 'i..i..i', '.ii.ii.'], 17, 24, {'i': s.ink})
        s.dots(['..i', '.i.', '.i.', 'i..', 'iii'], 16, 7, {'i': deep})
        if view == 'BL':
            s.box(5, 26, 1, 3, deep)
        s.box(33, 26, 2, 1, deep), s.box(34, 28, 1, 2, deep)
    else:
        s.shape([(14, 11), (13.4, 5), (17, 2), (21, 4), (22, 10)], deep, rim=1)
        s.shape(tuft, fur, rim=0)
        s.shape([(4, 24), (4.6, 15), (10, 8.6), (20, 6.4), (30, 8.6), (36.4, 15), (37.6, 24), (34, 33), (27, 38), (15, 38.6), (8, 37), (4.6, 32)], fur, deep, rim=3)
        s.shape([(9, 23.6), (4.4, 23.4), (1.2, 25.4), (1.4, 31), (4.4, 35.6), (10, 36.4), (13, 31)], cream, rim=0)
        s.shape([(9, 24), (12.4, 25), (12, 34), (9, 35.4)], cream, rim=0, line=False)
        s.shape([(19.6, 12), (20, 5), (25, 1.6), (30.6, 4), (32.4, 10), (29, 15), (23, 15.6)], fur, deep, rim=1)
        s.shape([(22.6, 11), (23.4, 7), (26, 6), (28.4, 9), (27.4, 13), (24.6, 13.6)], cream, rim=0)
        s.stamp(art, (21, 18, 25, 25), 9, 17, keep=lambda p: p[0] < 150 or p[2] > 120)
        s.box(1, 25, 4, 3, s.ink), s.dots(['i...i', '.iii.'], 3, 30, {'i': s.ink})
        s.box(26, 26, 2, 1, deep), s.box(27, 28, 1, 2, deep)
    return s.done(right)


# ------------------------------------------------------------------ Muse
def muse(view, right=False):
    s, art = Sheet('#33211b'), original('muse')
    fur, deep, dark, cream, apron, shirt, amber = '#b59a92', '#8d746e', '#574a49', '#ecd8c9', '#c46534', '#fbdcba', '#eb9536'

    def tail(points, bands):
        m = s.shape(points, '#cdaa94', rim=1)
        for band in bands:
            s.shape(band, dark, rim=0, line=False, inside=m)
        s.shape(points, dark, rim=0, inside=s.mask([(0, 0), (1, 0), (0, 1)]))
    if view == 'F':
        tail([(25, 56), (31, 54), (35, 50), (38, 53), (36, 60), (31, 65.6), (26, 64)], [[(28, 52), (32, 54), (31, 66), (27, 66)], [(34.4, 50), (37, 54), (34, 62), (32.6, 58)]])
    if view == 'L':
        tail([(24, 55), (30, 56), (35, 52), (40, 51), (43, 55), (40, 62), (33, 66), (26, 64)], [[(28, 54), (31, 55), (31, 67), (27, 67)], [(34, 51), (37, 51), (38, 65), (34, 66)], [(40, 49), (45, 49), (45, 62), (41, 62)]])
    legs(s, view, dark, '#5f4c47', shoe_top=62, wide=0)
    m = torso(s, view, shirt, 56, 8.6)
    if view == 'F':
        a = s.shape([(12.6, 38), (27.4, 38), (28, 46), (31, 57), (26, 58.6), (14, 58.6), (9, 57), (12, 46)], apron, smooth=False)
        s.stroke([(20, 53), (20, 58)], mix(apron, s.ink, .4))
        s.shape([(20.4, 46, 0), (28, 46, 0), (28, 53, 0), (20.4, 53, 0)], shirt, rim=1, smooth=False)
        for x, c in ((21, amber), (24, '#8d9db0'), (26, '#e8c04c')):
            s.box(x, 42, 2, 4, s.ink), s.box(x, 42, 1, 4, c)
        s.box(12, 52, 3, 2, '#d9b13f'), s.box(14, 50, 2, 2, '#7fa08b'), s.box(11, 50, 2, 2, '#e08b68'), s.stroke([(12, 47), (17, 47), (17, 53)], '#5d8480')
    elif view == 'L':
        s.shape([(13.6, 38), (18, 38), (19, 46), (22, 48), (25, 58), (12, 58.6), (11.4, 54)], apron, smooth=False)
        s.stroke([(18, 47), (27, 46)], apron, 2, m)
        s.box(13, 51, 2, 2, '#d9b13f')
    else:
        s.stroke([(13, 38), (20, 47)], apron, 2, m), s.stroke([(27, 38), (20, 47)], apron, 2, m), s.stroke([(10, 48), (31, 48)], apron, 2, m)
        s.shape([(10.4, 55), (29.6, 55), (29.6, 60), (10.4, 60)], dark, rim=0, line=False)
        s.shape([(9, 48, 0), (13, 48, 0), (12, 58, 0), (8.6, 57, 0)], apron, smooth=False), s.shape([(27.6, 48, 0), (31, 48, 0), (31.4, 57, 0), (28, 58, 0)], apron, smooth=False)
        s.shape([(17, 47), (20, 48), (23, 47), (23, 51), (20, 49), (17, 51)], apron, rim=0, smooth=False)
    for side in ('far', 'near'):
        arm(s, view, side, shirt, '#665552', cuff='#665552')
    if view in ('B', 'BL'):
        x = 0 if view == 'B' else 3
        t = [(18 + x, 52), (22 + x, 52), (27 + x, 56), (27.6 + x, 62), (23 + x, 66.6), (18 + x, 65), (16 + x, 58)]
        tail(t, [[(12 + x, 55), (30 + x, 54), (30 + x, 57.4), (12 + x, 58)], [(12 + x, 61), (30 + x, 60), (30 + x, 63.4), (12 + x, 64)]])
    ear = [(25, 9), (28, 4), (33, .8), (37, 1.6), (38.8, 7), (38.4, 14), (36, 19), (30, 16)]
    inner = [(28.6, 11), (31, 7), (35, 5), (36.6, 10), (35.6, 17), (32, 16)]
    tuft = [(14, 9), (15, 6), (18, 6.6), (20, 2.4, 0), (22.4, 6), (25, 9)]
    if view in ('F', 'B', 'BL'):
        ears(s, view, ear, '#7c6a66', rim=0)
        if view == 'F':
            both(s, inner, cream, rim=0)
        side = cream if view == 'F' else fur
        s.shape(tuft, fur, rim=0)
        s.shape(ellipse(20, 23, 17, 15.2, 2.2), fur, deep, rim=3)
        both(s, [(6, 22), (1.6, 22.6, 0), (3, 25), (.4, 27.4, 0), (3, 29.6), (2, 32, 0), (8, 34)], side, rim=0, line=False)
        s.shape([(16, 10.4), (17, 7.6), (20, 6.4), (23, 7.6), (24, 10.4)], fur, rim=0, line=False)
        s.dots(['ii..i', '..ii.', '.i...', '..i..'], 16, 8, {'i': deep})
        if view == 'F':
            g = s.mask(ellipse(20, 23, 16, 14.2, 2.2))
            s.shape([(0, 24), (4, 18), (9, 15.6), (14, 16), (17.6, 20), (20, 24), (22.4, 20), (26, 16), (31, 15.6), (36, 18), (40, 24), (40, 40), (0, 40)], cream, rim=0, line=False, inside=g)
            both(s, [(21, 22), (24, 19), (28, 18.6), (32, 21), (35.6, 25), (34, 28), (29, 30.4), (25, 29), (22, 26)], dark, rim=0, line=False)
            s.shape([(17.6, 15), (22.4, 15), (22, 22), (18, 22)], dark, rim=0, line=False)
            for x in (9, 26):
                s.stamp(art, (20, 21, 24, 28), x + 1, 21)
            s.box(18, 25, 4, 2, s.ink), s.box(17, 29, 6, 1, s.ink)
            s.shape([(17, 29, 0), (23, 29, 0), (22, 34, 0), (18, 34, 0)], '#f58670', rim=0, smooth=False)
        elif view == 'BL':
            s.shape([(0, 24), (4, 22), (5.6, 28), (9, 34), (9, 40), (0, 40)], cream, rim=0, line=False, inside=s.mask(ellipse(20, 23, 16, 14.2, 2.2)))
    else:
        s.shape([(13, 11), (13.6, 5), (17, 1.4), (20.6, 5), (22, 11)], mix('#7c6a66', s.ink, .3), rim=0)
        s.shape(tuft, fur, rim=0)
        s.shape([(3, 26), (4.6, 17), (10, 10.6), (20, 7.8), (30, 10), (36, 17), (37, 25), (33.6, 33), (26, 38), (14, 38.4), (7, 36.4), (3, 33), (.8, 29.4)], fur, deep, rim=3)
        g = s.mask([(4, 26), (6, 17), (14, 12), (26, 14), (35, 24), (32.6, 32), (26, 37), (14, 37.4), (7, 35.4), (4, 32.4), (1.8, 29.4)])
        s.shape([(0, 26), (6, 17.6), (10, 16), (16, 17), (20, 22), (25, 27), (27, 40), (0, 40)], cream, rim=0, line=False, inside=g)
        s.shape([(6, 23), (10, 19.4), (15, 20), (19, 25), (19, 28.6), (13, 30), (8, 28)], dark, rim=0, line=False)
        s.shape([(4, 25), (5, 17), (8, 17), (8, 24)], dark, rim=0, line=False, inside=g)
        s.shape([(23, 27), (26, 25), (31, 26, 0), (28.6, 29), (31, 31, 0), (24, 34)], cream, rim=0, line=False)
        s.shape([(19, 13), (20.4, 6), (24, 1.6), (28, 1.4), (31.6, 7), (32.6, 13), (30, 18), (23, 17)], '#7c6a66', rim=0)
        s.shape([(21.6, 13), (23, 8), (26, 5), (28.6, 9), (29, 15), (25, 16)], cream, rim=0)
        s.stamp(art, (20, 21, 24, 28), 9, 21)
        s.box(1, 28, 3, 2, s.ink)
        s.shape([(4, 32, 0), (9, 32, 0), (8, 36, 0), (5, 36, 0)], '#f58670', rim=0, smooth=False)
        s.dots(['ii..i', '..ii.', '.i...', '..i..'], 13, 9, {'i': deep})
    return s.done(right)


# ------------------------------------------------------------------ Index
def index(view, right=False):
    s, art = Sheet('#38241c'), original('index')
    fur, deep, pink, vest, shirt, gold, brown, trouser, boot, skin = '#fde4c8', '#dfbd9f', '#e58c78', '#4b4b66', '#fdebd3', '#edb552', '#a86741', '#61524d', '#4e4f73', '#fccda4'
    legs(s, view, trouser, boot, shoe_top=64)
    m = torso(s, view, vest, 57, 8.6)
    if view == 'F':
        s.shape([(17, 38, 0), (23, 38, 0), (20, 43, 0)], shirt, rim=0, smooth=False)
        s.stroke([(20, 43), (20, 57)], None, 1, m)
        for y in (45, 50):
            s.box(16, y, 8, 2, gold)
    if view == 'L':
        s.box(14, 45, 2, 2, gold), s.box(13, 50, 2, 2, gold)
    if view in ('B', 'BL'):
        s.stroke([(20, 44), (20, 57)], mix(vest, s.ink, .5), 1, m), s.stroke([(15, 51), (25, 51)], mix(vest, s.ink, .5), 1, m)
    strap(s, view, brown, m, to_right_hip=True)
    for side in ('far', 'near'):
        arm(s, view, side, shirt, skin)
    if view == 'F':
        bag(s, 9, 53, 7, 9, brown), s.box(12, 57, 2, 4, shirt)
    if view == 'L' and right:
        bag(s, 17, 53, 8, 9, brown), s.box(20, 57, 2, 4, shirt)
    if view == 'B' or view == 'BL' and not right:
        bag(s, 25, 53, 6, 8, brown)
    if view == 'BL' and right:
        bag(s, 11, 53, 7, 9, brown)
    # the figure's own left ear hangs, the right one is folded forward over the brow
    hang = [(28, 9), (33, 10.6), (37, 18), (39.6, 28), (39.8, 36), (37, 41.6), (33, 41), (30, 36), (28.6, 26), (27, 16)]
    if view == 'F':
        s.shape([(10, 17), (5.4, 16), (2, 24), (.4, 33), (1.4, 39), (5, 42), (9, 38), (10, 28)], fur, deep, rim=1)
        s.shape([(6, 25), (7.6, 27), (7.4, 38), (4.6, 39), (3.8, 33)], pink, rim=0, line=False)
        s.shape(ellipse(19.6, 23.4, 14, 15.4, 2.3), fur, deep, rim=2)
        s.shape(hang, fur, deep, rim=2)
        s.shape([(22, 9.6), (23, 4), (20, 1), (14, .8), (8, 4), (3, 9.4), (2, 14), (5, 17.4), (11, 16.6), (16, 12)], fur, deep, rim=2)
        for x in (11, 24):
            s.stamp(art, (19, 22, 23, 29), x, 21, keep=lambda p: p[0] < 150 or p[2] > 230)
        s.box(18, 27, 3, 2, pink)
        s.dots(['i....i', '.iiii.', '.ipri.', '.ippi.', '..ii..'], 17, 31, {'i': s.ink, 'p': pink, 'r': '#b9584a'})
    elif view in ('B', 'BL'):
        d = 3 if view == 'BL' else 0
        s.shape(ellipse(20, 23.4, 15 + d / 2, 15.4, 2.3), fur, deep, rim=4)
        flop, fold = (hang, True) if view == 'BL' and right else (mirror(hang), False)
        if view == 'B':
            s.shape([(p[0] + 1,) + tuple(p[1:]) for p in mirror(hang)], fur, deep, rim=2)
            s.shape([(24, 9), (25, 3), (29, 1), (34, 4), (38, 10), (38.4, 15), (35, 17.4), (30, 15)], fur, deep, rim=2)
            s.shape([(30, 16), (35, 16), (39, 26), (39.4, 36), (36, 41), (32, 38), (31, 26)], fur, deep, rim=2)
        elif not right:
            s.shape([(p[0] + 6,) + tuple(p[1:]) for p in mirror(hang)], fur, deep, rim=2)
            s.shape([(25, 10), (26, 5), (22, 1.4), (15, 1), (9, 3.4), (7, 7.6), (12, 10.4), (18, 10)], fur, deep, rim=1)
        else:
            s.shape([(12, 10), (9, 16), (5.6, 27), (6, 38), (9.4, 42), (13.6, 39), (15, 28), (16, 16)], fur, deep, rim=2)
            s.shape([(19, 9), (18, 3), (13, .8), (7, 4), (2.4, 10), (2.4, 15), (6, 17.4), (12, 15)], fur, deep, rim=2)
            s.shape(hang, fur, deep, rim=2)
        s.shape(ellipse(21 if view == 'BL' else 20, 58, 3), fur, deep, rim=1)
    else:
        s.shape([(3.4, 26), (5, 16), (11, 9.4), (20, 8), (29, 10), (35, 17), (36, 25), (33, 33), (26, 38), (14, 38.6), (7, 36.4), (3, 31.6), (2, 28.6)], fur, deep, rim=3)
        if right:
            s.shape([(17, 14), (24, 12), (28, 18), (30, 28), (29, 38), (25, 42), (20.6, 39), (18.4, 30)], fur, deep, rim=2)
            s.shape([(21, 24), (24, 26), (25, 36), (23.4, 39), (21.6, 34)], pink, rim=0, line=False)
            s.shape([(25, 9), (24, 3), (18, .8), (11, 3), (5, 9), (4, 14), (8, 17), (15, 15.6), (21, 14)], fur, deep, rim=2)
        else:
            s.shape([(16, 9), (15, 3), (11, .8), (5, 4), (2, 9), (2.6, 13), (7, 14), (12, 11)], fur, deep, rim=1)
            s.shape([(18, 9.4), (24, 9), (30, 16), (32.6, 27), (32, 37), (27.6, 42), (22.6, 40), (20, 31), (18.6, 20)], fur, deep, rim=2)
        s.stamp(art, (19, 22, 23, 29), 9, 21, keep=lambda p: p[0] < 150 or p[2] > 230)
        s.box(2, 27, 2, 2, pink), s.dots(['i....i', '.iiii.', '.ppi..', '.ii...'], 3, 31, {'i': s.ink, 'p': pink})
        s.shape(ellipse(29.6, 57.4, 2.8), fur, deep, rim=1)
    return s.done(right)


# ------------------------------------------------------------------ Pip
def pip(view, right=False):
    s, art = Sheet('#38201a'), original('pip')
    navy, deep, cream, yellow, red, orange, dark = '#565466', '#403c4c', '#fde8d0', '#f7a93d', '#dc6050', '#f79f3f', '#4c4146'
    legs(s, view, dark, orange, shoe_top=64)
    if view == 'F':
        for x in (14, 24.4):
            s.stroke([(x, 67), (x, 69)], mix(orange, s.ink, .5))
    s.shape([(12, 50), (28, 50), (29.6, 56), (27, 61), (13, 61), (10.4, 56)] if view != 'L' else [(14, 50), (27, 50), (30.6, 58, 0), (27, 61), (15, 61), (12.4, 56)], cream if view == 'F' else navy, rim=1)
    if view == 'L':
        s.shape([(12, 50), (17, 50), (18, 60), (14, 60)], cream, rim=0, line=False)
    if view in ('B', 'BL'):
        s.shape([(16, 57), (24, 57), (22, 63), (18, 63)], navy, rim=0)
    m = torso(s, view, yellow, 56, 9, .3)
    if view == 'F':
        s.shape([(17, 38, 0), (23, 38, 0), (20, 44, 0)], cream, rim=0, smooth=False)
        s.stroke([(20, 43), (20, 56)], None, 1, m)
        s.shape([(23, 48, 0), (28, 48, 0), (28, 53, 0), (23, 53, 0)], yellow, rim=1, smooth=False, line=mix(yellow, s.ink, .6))
    s.stroke([(10, 53 if view != 'F' else 54), (31, 53 if view != 'F' else 54)], mix(yellow, s.ink, .5), 1, m)
    strap(s, view, red, m, to_right_hip=True)
    wing = [(25.6, 39.6), (29, 39), (33, 42), (37, 47.6), (37.8, 52), (34, 52.6), (30, 50), (27.6, 46)]
    pouch = lambda x: s.shape(ellipse(x, 53, 4.2, 4.4, 2.6), red, rim=1)
    if view == 'F':
        both(s, wing, navy, deep, rim=1), pouch(11.6)
    elif view == 'L':
        s.shape([(18.4, 40), (22, 39.6), (25.4, 44), (26.6, 50), (24.6, 54), (20.6, 53), (18, 48)], navy, deep, rim=1)
        if right:
            pouch(20)
    else:
        if view == 'B':
            pouch(29)
        s.shape(mirror(wing) if view == 'B' else [(p[0] + 4,) + tuple(p[1:]) for p in mirror(wing)], navy, deep, rim=1), s.shape(wing, navy, deep, rim=1)
        if view == 'BL':
            pouch(14 if right else 30) if right else None
    tuft = [(16, 9), (17, 5), (19.6, 4.6), (22, .2, 0), (23, 3.6), (27, 3.4, 0), (25, 6), (26, 9)]
    if view == 'L':
        s.shape(tuft, navy, rim=0)
        s.shape([(3.6, 24), (5, 16), (11, 9), (20, 6.8), (30, 9.4), (36.4, 17), (37.6, 26), (34, 34), (27, 38.4), (14, 38.6), (7, 36), (4, 31)], navy, deep, rim=3)
        s.shape([(4.6, 23), (7, 17), (12, 14.4), (17, 17), (19.6, 24), (24, 29), (28.6, 29.6, 0), (25, 34), (20, 37.4), (13, 37.6), (7, 35), (4.8, 30)], cream, rim=0, line=False)
        s.shape([(8, 24, 0), (4, 23.8), (-1.6, 27.4, 0), (2, 29), (-.4, 31, 0), (4, 32.4), (8, 30, 0)], orange, rim=1)
        s.box(0, 29, 6, 1, s.ink), s.box(2, 30, 3, 1, '#f2785f')
        s.stamp(art, (20, 20, 25, 28), 10, 19, keep=lambda p: p[0] < 150 or p[2] > 225)
    else:
        s.shape(tuft, navy, rim=0)
        s.shape(ellipse(20, 22.6, 18, 16.2, 2.2), navy, deep, rim=3)
        s.shape([(17, 9), (19, 5.6), (24, 5.4), (25, 9)], navy, rim=0, line=False)
        if view == 'F':
            face = [(20, 26), (21.4, 19), (25, 14.8), (29.4, 14.6), (33, 19), (34.6, 25), (37, 28, 0), (35, 32), (29, 36.6), (20, 37.6)]
            both(s, face, cream, rim=0, line=False)
            s.box(18, 27, 4, 10, cream)
            for x in (10, 26):
                s.stamp(art, (20, 20, 25, 28), x, 20, keep=lambda p: p[0] < 150 or p[2] > 225)
            s.shape([(17, 28, 0), (23, 28, 0), (22, 32.6, 0), (20, 33.4, 0), (18, 32.6, 0)], '#f2785f', rim=0, smooth=False)
            s.shape([(16, 26.6), (18, 23.8), (22, 23.8), (24, 26.6), (22, 29), (18, 29)], orange, rim=1)
        elif view == 'BL':
            s.shape([(1.6, 24), (4, 22), (5, 27), (9, 30, 0), (6.6, 34), (3, 31)], cream, rim=0, line=False)
    return s.done(right)
