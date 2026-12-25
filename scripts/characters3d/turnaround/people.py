"""Yuna, Kai, Min, Jin, Rin and Sora from every side. View 'FR' is the front with the face turned to the viewer's right."""
from animals import both
from bodies import arm, legs, torso
from pixel import Sheet, curve, ellipse, mirror, mix, original

FACE = [(9, 10), (7.4, 18), (6.8, 28), (8.6, 33.4), (13, 37.4), (20, 39), (27, 37.4), (31.4, 33.4), (33.2, 28), (32.6, 18), (31, 10)]
SIDE = [(9, 10), (6.4, 17), (5.4, 24), (4, 28.6), (5.4, 31), (5.8, 35), (9.6, 38.4), (17, 39), (24, 36.4), (28, 30), (28, 10)]


def moved(points, dx, dy=0):
    return [(p[0] + dx, p[1] + dy) + tuple(p[2:]) for p in points]


def head(s, view, skin, deep, ears=True):
    """Bare head and ears."""
    if view == 'L':
        s.shape(SIDE, skin, deep)
    elif view in ('F', 'FR'):
        if ears:
            far = 'left' if view == 'FR' else None
            for points in (ellipse(6.6, 30, 3, 4), ellipse(33.4, 30, 3, 4)):
                s.shape(points, skin, deep, rim=1)
        s.shape(moved(FACE, .6 if view == 'FR' else 0), skin, deep)
    else:
        s.shape(ellipse(20, 26, 13, 12), skin, deep)


def ear(s, view, skin, deep, x=25):
    if view == 'L':
        s.shape(ellipse(x, 30, 3, 4), skin, deep, rim=1)
        s.box(x - 1, 29, 1, 3, deep)


def profile(s, view, skin, deep):
    """From the back left: a slice of cheek and the near ear."""
    if view == 'BL':
        s.shape([(4.6, 24), (3.4, 28), (4.4, 32), (8, 36.4), (14, 38), (14, 24)], skin, deep, rim=0)


def strands(s, colour, *lines, inside=None):
    """Partings between locks: soft bends that begin below the crown."""
    for line in lines:
        if len(line) > 2:
            path = curve([line[0] + (0,), *line[1:-1], line[-1] + (0,)], 8)[:8 * (len(line) - 1)]
            line = path[len(path) // 3:]
        s.stroke(line, colour, 1, inside)


def dark(p):
    return p[0] < 165 or p[2] > 200


# ------------------------------------------------------------------ Yuna
def yuna(view, right=False):
    s, art = Sheet('#38241b'), original('yuna')
    skin, deep, hair, shade = '#fdcba0', '#e2a47c', '#f1e3da', '#c3aaa5'
    jacket, shirt, pants, tight, shoe = '#ab8cb4', '#fde8d0', '#52484a', '#785a50', '#b093ba'
    front = view in ('F', 'FR')
    body = 'F' if front else view
    if front:
        s.shape([(6, 14), (2.6, 24), (1.4, 28, 0), (3, 30), (2.4, 36), (5, 40, 0), (7, 43), (33, 43), (35, 40, 0), (37.6, 36), (37, 30), (38.6, 28, 0), (37.4, 24), (34, 14)], shade, rim=0)
    legs(s, body, pants, shoe, cut=60, low=tight, shoe_top=64)
    m = torso(s, body, pants, 58, 8.4, .6)
    if front:
        c = s.shape([(12, 38), (28, 38), (29, 50.6), (11, 50.6)], jacket, smooth=False)
        s.shape([(17, 38, 0), (23, 38, 0), (22.4, 50, 0), (17.6, 50, 0)], shirt, rim=1, smooth=False)
        for x in (12, 24):
            s.stroke([(x, 46), (x + 4, 46)], mix(jacket, s.ink, .5), 1, c)
        s.box(19, 52, 2, 1, '#b08a58')
    elif view == 'L':
        c = s.shape([(14, 38), (26, 38), (27.6, 50.6), (13, 50.6)], jacket, smooth=False)
        s.shape([(12, 38), (15, 38), (14.6, 50), (12, 50)], shirt, rim=0, smooth=False, inside=m)
    else:
        d = .8 if view == 'BL' else 0
        s.shape([(12 + d, 38), (28 + d, 38), (30 + d, 50.6), (10 + d, 50.6)], jacket, smooth=False)
        s.stroke([(12, 47), (29, 47)], mix(jacket, s.ink, .4))
    for side in ('far', 'near'):
        arm(s, body, side, jacket, skin)
    star = ['...i...', '..iwi..', 'iiwwwii', 'iwwwwwi', '.iwwwi.', '.iwiwi.', '.ii.ii.']
    pal = {'i': '#363850', 'w': '#fff6ea'}
    head(s, view, skin, deep)
    if front:
        d = 1 if view == 'FR' else 0
        s.stamp(art, (18, 23, 25, 32), 24 + d, 22, keep=dark), s.stamp(art, (18, 23, 25, 32), 9 + d, 22, flip=True, keep=dark)
        s.box(18 + d, 33, 5, 1, '#6a3527'), s.box(19 + d, 34, 3, 2, '#ee846c'), s.box(19 + d, 36, 3, 1, '#a24d40')
        s.box(10, 32, 2, 1, '#f3a584'), s.box(28, 32, 2, 1, '#f3a584'), s.box(25 + d, 19, 4, 1, '#a88b82')
        # sweep over the figure's own right brow, long locks at both sides
        s.shape([(21, 12), (17, 17), (13, 22), (8, 27, 0), (9, 31), (6.4, 37), (7.6, 41, 0), (3.6, 37), (3.4, 30, 0), (1, 28, 0), (3, 23), (2, 20, 0), (4, 13), (10, 5), (20, .8), (30, 4), (36, 12), (37.6, 22), (39, 27, 0), (36.6, 29), (37, 36), (33, 41, 0), (32, 33), (31.6, 26), (28, 19), (24, 13.6)], hair, shade, rim=2)
        strands(s, shade, [(20, 2), (15, 9), (12, 17)], [(16, 5), (10, 12), (8, 20)], [(22, 3), (27, 9), (31, 17), (33, 25)], [(6, 20), (5, 27)])
        s.dots(star, 28, 9, pal)
    elif view == 'L':
        s.stamp(art, (18, 23, 25, 32), 8, 22, keep=dark)
        s.box(3, 33, 4, 1, '#6a3527'), s.box(4, 34, 2, 2, '#ee846c'), s.box(12, 32, 2, 1, '#f3a584')
        ear(s, view, skin, deep, 22)
        s.shape([(4, 20, 0), (4, 13), (9, 5), (19, 1), (30, 4), (37, 13), (38, 24), (40, 30, 0), (37.6, 31), (37, 38), (39, 41, 0), (31, 43), (25, 41, 0), (26, 34), (22, 26), (18, 20), (15, 26), (12.6, 21), (9, 19)] if not right else
                [(3, 24, 0), (4, 13), (9, 5), (19, 1), (30, 4), (37, 13), (38, 24), (40, 30, 0), (37.6, 31), (37, 38), (39, 41, 0), (31, 43), (25, 41, 0), (24, 36), (19, 40, 0), (17, 32), (13, 26), (8, 22, 0), (6, 26, 0)], hair, shade, rim=2)
        strands(s, shade, [(18, 3), (12, 9), (8, 17)], [(21, 3), (27, 12), (30, 22), (30, 32), (29, 40)], [(24, 4), (32, 13), (34, 26)], [(18, 8), (19, 17)])
        if not right:
            s.dots(star, 15, 10, pal)
    else:
        profile(s, view, skin, deep)
        s.shape([(4, 14), (10, 5), (20, 1), (30, 5), (36.4, 14), (37.6, 24), (39.4, 29, 0), (37, 31), (37.4, 37), (39, 41, 0), (33, 42), (28, 44, 0), (24, 42.6), (19, 45, 0), (15, 42.6), (10, 44, 0), (8, 42), (2 if view == 'B' else 6, 41, 0), (3.4 if view == 'B' else 8, 36), (3 if view == 'B' else 7, 30), (.8 if view == 'B' else 4, 28, 0), (3, 22)], hair, shade, rim=3)
        c = 20 if view == 'B' else 17
        strands(s, shade, [(c, 2), (c, 10)], [(c - 2, 6), (c - 8, 15), (c - 10, 28), (c - 8, 38)], [(c + 2, 6), (c + 9, 15), (c + 13, 28), (c + 11, 38)], [(c - 1, 12), (c - 4, 24), (c - 3, 40)], [(c + 1, 12), (c + 5, 24), (c + 5, 40)])
        if view == 'BL' and not right:
            s.box(6, 13, 2, 5, '#363850')
    return s.done(right)


# ------------------------------------------------------------------ Kai
def kai(view, right=False):
    s, art = Sheet('#2c1a1c'), original('kai')
    skin, deep, hair, shade, light = '#fdceae', '#dc9a7c', '#784856', '#4e2c36', '#96596a'
    coat, trim, shirt, navy, shoe = '#dc9a35', '#35384c', '#fbe9d9', '#434559', '#4a4146'
    front = view in ('F', 'FR')
    body = 'F' if front else view
    legs(s, body, navy, shoe, shoe_top=66, sole='#8f7c78')
    m = torso(s, body, coat, 54, 8.8, .5)
    seam = mix(coat, s.ink, .55)
    if front:
        s.shape([(17, 38, 0), (23, 38, 0), (22.4, 54, 0), (17.6, 54, 0)], shirt, rim=1, smooth=False)
        for x in (12, 24):
            s.stroke([(x, 47), (x + 4, 47)], seam, 1, m), s.stroke([(x, 51), (x + 4, 51)], seam, 1, m)
        s.box(24, 42, 5, 3, '#fbe0a4'), s.box(25, 43, 3, 1, coat), s.box(12, 42, 2, 4, trim)
        both(s, [(22, 38), (27, 38), (29, 41), (25, 42)], trim, rim=0)
    elif view == 'L':
        s.shape([(12, 38), (15, 38), (14.4, 54), (12, 54)], shirt, rim=0, smooth=False, inside=m)
        s.stroke([(15, 50), (26, 50)], seam, 1, m)
        s.shape([(14, 37), (27, 37), (27.6, 41), (22, 42), (14, 41)], trim, rim=0)
    else:
        s.stroke([(10, 46), (31, 46)], seam, 1, m), s.stroke([(10, 51), (31, 51)], seam, 1, m)
        s.shape([(13, 37), (28, 37), (28, 41), (20.4, 43), (13, 41)], trim, rim=0)
    for side in ('far', 'near'):
        arm(s, body, side, coat, skin, cuff=trim)
    head(s, view, skin, deep)
    crown = [(22, 5), (24, 2.4), (20, 1, 0), (14, 1.6, 0), (20, -.4), (26, 1.4), (27.4, 6)]
    if view == 'L':
        crown = [(18, 6), (17, 2.6), (12, 2.6, 0), (15, -.2), (21, 1), (23, 6)]
    if front:
        d = 1 if view == 'FR' else 0
        eye = (19, 24, 25, 31)
        keep = lambda p: dark(p) and not (p[0] > 245 and p[2] < 215)
        s.stamp(art, eye, 24 + d, 24, keep=keep), s.stamp(art, eye, 11 + d, 24, flip=True, keep=keep)
        s.box(18 + d, 35, 4, 1, '#8c4a42'), s.box(17 + d, 34, 1, 1, '#8c4a42'), s.box(22 + d, 34, 1, 1, '#8c4a42')
        s.shape(crown, hair, rim=0)
        s.shape([(6, 28, 0), (4, 32, 0), (4, 27), (.6, 29, 0), (3, 23), (0, 20.6, 0), (3.6, 18), (1, 14.6, 0), (6, 13), (5, 8, 0), (12, 5.6), (20, 4), (28, 6), (32, 10), (38, 9.4, 0), (36, 14), (40, 16, 0), (37, 20), (40, 24, 0), (37, 26), (38.6, 30, 0), (35.6, 29), (35.6, 33, 0), (33, 28), (31, 22), (29, 27, 0), (26.6, 22), (24, 25, 0), (22.4, 18), (19.6, 25), (15.6, 29, 0), (15, 23), (11.6, 26, 0), (10.6, 22)], hair, shade, rim=1)
        strands(s, shade, [(23, 6), (23, 17)], [(21, 7), (16, 13), (15, 22)], [(17, 8), (10, 14), (8, 22)], [(26, 8), (30, 14), (31, 21)])
        strands(s, light, [(10, 10), (12, 11), (11, 13)], [(16, 14), (17, 16)], [(27, 15), (28, 17)], [(33, 13), (34, 15)])
    elif view == 'L':
        s.stamp(art, (19, 24, 25, 31), 8, 24, keep=lambda p: dark(p) and not (p[0] > 245 and p[2] < 215))
        s.box(5, 35, 4, 1, '#8c4a42')
        ear(s, view, skin, deep, 24)
        s.shape(crown, hair, rim=0)
        s.shape([(4.6, 26, 0), (3, 22), (.6, 20, 0), (4, 15), (4, 9.6, 0), (11, 6), (20, 4), (30, 6.6), (35, 12), (40, 13, 0), (37, 18), (40.6, 23, 0), (37, 24.6), (39, 30, 0), (35, 30), (34, 36, 0), (30, 34), (28, 28), (23, 25), (20.6, 30, 0), (18.6, 23), (15, 28, 0), (13.6, 21), (9, 27, 0), (8.6, 21)], hair, shade, rim=1)
        strands(s, shade, [(19, 6), (17, 14), (18, 21)], [(16, 7), (11, 13), (9, 20)], [(23, 7), (29, 14), (31, 24)])
        strands(s, light, [(12, 10), (14, 11)], [(24, 12), (26, 14)], [(31, 17), (32, 20)])
    else:
        profile(s, view, skin, deep)
        s.shape(crown if view == 'B' else moved(crown, -3), hair, rim=0)
        a = 0 if view == 'B' else 3
        s.shape([(6 + a, 30), (3 + a, 32, 0), (4 + a, 27), (.6 + a, 27, 0), (3, 21), (0, 18, 0), (4, 14), (3, 9, 0), (11, 6), (20, 4), (29, 6), (34, 11), (39, 11, 0), (36.6, 16), (40, 19, 0), (37, 23), (39.4, 28, 0), (36, 29), (36, 33.6, 0), (32, 32), (31, 37.6, 0), (27, 34.6), (24, 39, 0), (20.6, 35.6), (16, 39, 0), (13.6, 34.6), (9 + a, 37.6, 0), (8.6 + a, 32)], hair, shade, rim=2)
        c = 20 if view == 'B' else 17
        strands(s, shade, [(c, 6), (c, 14)], [(c - 2, 8), (c - 8, 16), (c - 9, 26)], [(c + 2, 8), (c + 9, 16), (c + 11, 26)], [(c - 2, 16), (c - 4, 30)], [(c + 2, 16), (c + 5, 30)])
        strands(s, light, [(c - 9, 13), (c - 7, 12)], [(c + 6, 11), (c + 8, 13)], [(c - 2, 19), (c, 20), (c + 2, 19)])
    return s.done(right)


# ------------------------------------------------------------------ Min
def curls(s, colour, shade, rows, ink=None):
    for x, y, r in rows:
        s.shape(ellipse(x, y, r), colour, rim=0)


def min_(view, right=False):
    s = Sheet('#33211a')
    skin, deep, hair, shade, light, teal = '#c98760', '#9d5c41', '#5c4037', '#3f2a24', '#6f4d40', '#4d8a8b'
    coat, white, gold, pants, shoe = '#4e777a', '#fde8d0', '#eda63e', '#58494b', '#5c5666'
    front = view in ('F', 'FR')
    body = 'F' if front else view
    legs(s, body, pants, shoe, shoe_top=65)
    # white trainers
    for a, b in ((11, 18), (22, 29)) if view != 'L' else ((11, 22),):
        s.box(a + (1 if view == 'BL' else 0), 67, b - a, 2, '#f3d6c2')
    m = torso(s, body, coat, 55, 9, .3)
    seam = mix(coat, s.ink, .55)
    if front:
        s.shape([(18, 38, 0), (22, 38, 0), (22, 55, 0), (18, 55, 0)], white, rim=0, smooth=False)
        for x in (12, 24):
            s.shape([(x, 47, 0), (x + 4.6, 47, 0), (x + 4.6, 52, 0), (x, 52, 0)], '#6a8d80', rim=1, smooth=False, line=seam)
        s.dots(['g..g..g', '.ggggg.', '..ggg..'], 23, 42, {'g': gold})
    elif view == 'L':
        s.shape([(12, 38), (14.6, 38), (14, 55), (12, 55)], white, rim=0, smooth=False, inside=m)
        s.stroke([(14, 52), (27, 52)], seam, 1, m)
        if not right:
            s.dots(['g.g', '.gg'], 15, 43, {'g': gold})
    else:
        s.stroke([(10, 52), (31, 52)], seam, 1, m), s.stroke([(12, 43), (29, 43)], seam, 1, m)
    for side in ('far', 'near'):
        arm(s, body, side, coat, skin)
    patch = {'F': [(29, 40), (32, 42), (34, 45), (30.6, 45.6), (28.6, 43)], 'L': [(18.6, 41), (22, 41), (23.6, 45), (18, 45)]}
    if view == 'L':
        s.shape(patch['L'], white, rim=0)
    elif view == 'BL':
        s.shape(moved(mirror(patch['F']), 4), white, rim=0), s.shape(moved(patch['F'], -.6), white, rim=0)
    else:
        both(s, patch['F'], white, rim=0)
    head(s, view, skin, deep)

    def lens(x, y, w, h):
        s.shape([(x, y, 0), (x + w, y, 0), (x + w, y + h - 1, 0), (x + w - 1, y + h, 0), (x + 1, y + h, 0), (x, y + h - 1, 0)], mix(skin, '#ffffff', .1), rim=0, smooth=False, line=teal)
    if front:
        d = 1 if view == 'FR' else 0
        for x in (9, 23):
            lens(x + d, 24, 9, 9)
        s.box(18 + d, 27, 5, 1, teal), s.box(6 + d, 27, 3, 1, teal), s.box(32 + d, 27, 2, 1, teal)
        for x in (12, 26):
            s.box(x + d, 25, 3, 6, '#2f1c17')
            s.box(x + d, 26, 1, 1, '#c9a083')
        s.box(11 + d, 21, 5, 2, shade), s.box(25 + d, 21, 5, 2, shade)
        s.box(19 + d, 31, 3, 1, deep)
        s.box(17 + d, 33, 7, 1, '#47261f'), s.box(18 + d, 34, 5, 2, '#dc6c66'), s.box(19 + d, 36, 3, 1, '#8c3c38')
        curls(s, hair, shade, [(6, 10, 4.4), (3.6, 17, 4), (5, 23.6, 3.6), (34, 10, 4.6), (36.6, 17, 4), (35.6, 23.6, 3.8), (11, 6, 5), (19, 4.4, 5.4), (28, 5.6, 5.4)])
        s.shape([(5, 25), (4, 14), (11, 6), (20, 3.4), (30, 6), (36, 14), (35.6, 25, 0), (32.6, 23), (31.4, 19.4), (27, 20), (23, 15.4), (20, 19.6), (15, 18.4), (12, 21), (8.6, 20), (7.6, 24)], hair, shade, rim=0, line=False)
        for x, y in ((8, 13), (14, 9), (22, 8), (29, 11), (33, 17), (6, 19), (17, 15), (26, 16), (11, 17)):
            s.dots(['.ss.', 's..s', '...s'], x - 2, y - 1, {'s': shade}), s.box(x - 1, y - 2, 2, 1, light)
    elif view == 'L':
        lens(7, 24, 8, 9), s.box(15, 27, 9, 1, teal), s.box(5, 27, 2, 1, teal)
        s.box(9, 25, 3, 6, '#2f1c17'), s.box(8, 21, 5, 2, shade)
        s.box(4, 33, 6, 1, '#47261f'), s.box(5, 34, 4, 2, '#dc6c66')
        ear(s, view, skin, deep, 24)
        curls(s, hair, shade, [(5.4, 13, 4), (7, 7, 4.4), (14, 4.6, 5), (22, 4, 5), (30, 7, 5), (35, 13, 4.6), (36.6, 20, 4), (35, 27, 4.4), (31, 33, 4)])
        s.shape([(4.6, 16), (8, 8), (16, 4), (26, 5), (34, 12), (36, 22), (33, 33), (28, 36), (28, 28), (24, 24.6), (20.6, 28), (18.6, 21), (13, 18.6), (7, 19)], hair, shade, rim=0, line=False)
        for x, y in ((9, 13), (15, 9), (23, 8), (30, 12), (33, 19), (32, 27), (17, 16), (25, 18)):
            s.dots(['.ss.', 's..s', '...s'], x - 2, y - 1, {'s': shade}), s.box(x - 1, y - 2, 2, 1, light)
    else:
        profile(s, view, skin, deep)
        a = 0 if view == 'B' else 2.4
        curls(s, hair, shade, [(6, 10, 4.4), (3.8, 17, 4), (4.6 + a, 24, 4), (7.4 + a, 30.6, 4), (34, 10, 4.6), (36.4, 17, 4), (35.8, 24, 4), (33, 31, 4), (11, 6, 5), (19, 4.4, 5.4), (28, 5.6, 5.4), (13 + a, 35, 4), (20, 36, 4), (27, 35, 4)])
        s.shape([(4, 18), (9, 8), (20, 3.6), (31, 8), (36.6, 18), (34, 30), (27, 35), (13, 35), (6 + a, 30)], hair, shade, rim=0, line=False)
        for x, y in ((8, 13), (14, 9), (22, 8), (29, 11), (33, 17), (7, 20), (16, 16), (25, 17), (11, 26), (20, 24), (29, 25), (16, 32), (25, 32)):
            s.dots(['.ss.', 's..s', '...s'], x - 2, y - 1, {'s': shade}), s.box(x - 1, y - 2, 2, 1, light)
    return s.done(right)


# ------------------------------------------------------------------ Jin
def jin(view, right=False):
    s = Sheet('#33211b')
    skin, deep, hair, shade = '#fdcba0', '#dc9c76', '#e5cec5', '#a8918f'
    vest, shirt, gold, pants, shoe = '#6d4250', '#fde4cb', '#dca845', '#564848', '#6b4150'
    front = view in ('F', 'FR')
    body = 'F' if front else view
    legs(s, body, pants, shoe, shoe_top=64)
    m = torso(s, body, vest, 57, 8.8)
    seam = mix(vest, s.ink, .6)
    if front:
        s.shape([(15, 38, 0), (25, 38, 0), (20, 45, 0)], shirt, rim=0, smooth=False)
        s.shape([(18, 39, 0), (22, 39, 0), (21, 44, 0), (19, 44, 0)], vest, rim=0, smooth=False)
        s.stroke([(20, 45), (20, 57)], seam, 1, m), s.stroke([(24, 51), (28, 51)], seam, 1, m)
        for x, y in ((21, 49), (21, 51), (22, 53), (23, 55), (25, 56), (27, 55), (28, 53)):
            s.box(x, y, 2, 1, gold)
    elif view == 'L':
        s.shape([(13, 38), (17, 38), (14, 43), (12.6, 43)], shirt, rim=0, smooth=False, inside=m)
        if not right:
            for x, y in ((14, 51), (15, 53), (16, 54)):
                s.box(x, y, 2, 1, gold)
    else:
        s.stroke([(20, 42), (20, 57)], seam, 1, m), s.stroke([(15, 51), (25, 51)], seam, 1, m), s.box(19, 51, 3, 1, gold)
    for side in ('far', 'near'):
        arm(s, body, side, shirt, skin)
    head(s, view, skin, deep)
    frame = '#4a332b'
    if front:
        d = 1 if view == 'FR' else 0
        for x in (13.4, 27):
            s.shape(ellipse(x + d, 27, 4.6, 4.6, 2.4), mix(skin, '#ffffff', .2), rim=0, line=frame)
            s.box(round(x + d) - 1, 24, 3, 6, '#33211b')
        s.box(18 + d, 26, 4, 1, frame), s.box(6 + d, 26, 3, 1, frame), s.box(31 + d, 26, 3, 1, frame)
        s.box(11 + d, 19, 5, 2, '#6d5a58'), s.box(25 + d, 19, 5, 2, '#6d5a58')
        s.shape([(20 + d, 32), (24 + d, 31.4), (29 + d, 35, 0), (25 + d, 36), (20 + d, 35), (15 + d, 36), (11 + d, 35, 0), (16 + d, 31.4)], hair, shade, rim=1)
        s.box(19 + d, 30, 3, 1, deep)
        s.shape([(6, 27, 0), (3.6, 25), (.6, 22, 0), (3, 17), (2, 11), (7, 5.4), (13, 4), (17, 1.2), (24, 1), (29, 4), (34, 8), (36, 13), (39.4, 16, 0), (37.6, 20), (39, 24, 0), (36, 27), (34, 27, 0), (33, 21), (30, 16.6), (25, 14.6), (19, 14), (14, 16), (9, 20), (8, 25)], hair, shade, rim=2)
        strands(s, shade, [(18, 3), (20, 8), (20, 13)], [(8, 9), (13, 8), (17, 10), (18, 14)], [(5, 14), (10, 12), (14, 14)], [(25, 3), (25, 8), (27, 13)], [(28, 10), (34, 13)], [(28, 14), (34, 19)])
    elif view == 'L':
        s.shape(ellipse(10.4, 27, 4.4, 4.6, 2.4), mix(skin, '#ffffff', .2), rim=0, line=frame)
        s.box(9, 24, 3, 6, frame), s.box(15, 26, 8, 1, frame), s.box(8, 19, 5, 2, '#6d5a58')
        s.shape([(3, 32), (8, 31.4), (13, 35, 0), (8, 36), (3.4, 35)], hair, shade, rim=1)
        ear(s, view, skin, deep, 24)
        s.shape([(5, 17), (3, 13), (6, 6), (13, 4), (17, 1), (25, 1.6), (32, 6), (36.6, 13), (38, 21), (40, 25, 0), (36.4, 27), (35.6, 34), (30, 37), (28, 30), (25.6, 25), (21, 25), (20, 20), (16, 15), (10, 14)], hair, shade, rim=2)
        strands(s, shade, [(16, 3), (12, 8), (12, 13)], [(22, 3), (18, 9), (18, 15)], [(27, 5), (24, 12), (25, 20)], [(32, 9), (30, 18), (31, 28)])
    else:
        profile(s, view, skin, deep)
        a = 0 if view == 'B' else 2.6
        s.shape([(3 + a, 30), (.8 + a, 25, 0), (3, 20), (2, 12), (8, 5), (15, 2), (24, 1), (31, 5), (36.4, 12), (37.6, 20), (39.6, 25, 0), (36.8, 29), (33, 34), (27, 37.6), (20, 38.4), (12 + a, 37.4), (6 + a, 34)], hair, shade, rim=3)
        c = 20 if view == 'B' else 17
        strands(s, shade, [(c, 2), (c - 1, 9), (c - 3, 16)], [(c - 6, 5), (c - 11, 12), (c - 12, 22)], [(c + 5, 4), (c + 10, 10), (c + 13, 20)], [(c - 6, 14), (c - 7, 25), (c - 4, 35)], [(c + 3, 12), (c + 6, 24), (c + 4, 35)])
    return s.done(right)


# ------------------------------------------------------------------ Rin
def rin(view, right=False):
    s, art = Sheet('#2f1c16'), original('rin')
    skin, deep, hair, shade, light, coral = '#f6b27c', '#d3875c', '#93ad8c', '#5e7a68', '#b6cfa0', '#ec765c'
    cream, tee, tight = '#fde2bd', '#4c4654', '#544441'
    front = view in ('F', 'FR')
    body = 'F' if front else view
    legs(s, body, tight, coral, shoe_top=63)
    for a, b in ((11, 18), (22, 29)) if view != 'L' else ((11, 22),):
        s.box(a + (1 if view == 'BL' else 0), 67, b - a, 2, '#fbe3c4')
    m = torso(s, body, tee, 58, 8.6, 1)
    # both hands stay in the jacket's pockets, elbows out
    elbow = [(26, 38.6), (30, 39.4), (34, 42), (38, 46.6), (36.6, 50), (33, 51.4), (29, 49), (27, 45)]
    if front:
        both(s, elbow, coral)
        for side in (lambda p: p, mirror):
            s.shape(side([(23, 38, 0), (28, 38, 0), (30, 46), (30, 54, 0), (22, 54, 0)]), cream, smooth=False)
            s.stroke(side([(24, 50), (29, 46)]), mix(cream, s.ink, .6)), s.stroke(side([(23, 52), (29, 52)]), mix(cream, s.ink, .35))
        s.box(18, 47, 4, 1, '#775f58')
    elif view == 'L':
        s.shape([(15, 38), (26, 38), (28, 54), (15.6, 54)], cream, smooth=False)
        s.stroke([(16, 52), (28, 52)], mix(cream, s.ink, .35))
        s.shape([(18, 39), (23, 39), (28, 44), (29.6, 48), (25, 51), (17, 51.6), (17, 48.6), (21, 46.6)], coral)
    else:
        d = .8 if view == 'BL' else 0
        s.shape(moved(mirror(elbow), d * 4), coral), s.shape(moved(elbow, -d), coral)
        s.shape([(12 + d, 38), (28 + d, 38), (30 + d, 54), (10 + d, 54)], cream, smooth=False)
        s.stroke([(11, 52), (29, 52)], mix(cream, s.ink, .35)), s.stroke([(14, 42), (27, 42)], mix(cream, s.ink, .25))
    head(s, view, skin, deep)
    hoop = '#f6d58d'
    if front:
        d = 1 if view == 'FR' else 0
        for x in (5, 33):
            s.box(x, 34, 3, 3, s.ink), s.box(x + 1, 34, 1, 2, hoop)
        s.stamp(art, (19, 22, 26, 30), 24 + d, 22, keep=dark), s.stamp(art, (19, 22, 26, 30), 9 + d, 22, flip=True, keep=dark)
        s.box(18 + d, 32, 5, 1, '#713a2c'), s.box(19 + d, 33, 3, 2, '#ee735e'), s.box(19 + d, 35, 3, 1, '#a24d40')
        s.box(10, 31, 3, 1, '#ee9a6c'), s.box(28, 31, 3, 1, '#ee9a6c'), s.box(24 + d, 18, 5, 1, shade)
        s.shape([(6, 26, 0), (4.6, 31, 0), (3, 26), (1, 24, 0), (2, 18), (0, 15, 0), (4.4, 12), (2.6, 7.6, 0), (9, 7), (8.6, 2.6, 0), (14, 4), (19, 1), (26, 2), (32, 6), (36, 12), (39.6, 15.4, 0), (37.6, 19), (38.6, 24, 0), (36, 25), (35, 31, 0), (32.6, 26), (31, 20), (26, 14), (22, 13), (18, 18), (12, 22, 0), (12, 19), (8, 23)], hair, shade, rim=1, light=light)
        strands(s, shade, [(24, 4), (23, 9), (19, 14), (15, 18)], [(16, 6), (10, 13), (8, 20)], [(26, 6), (31, 12), (34, 19)])
        s.shape([(26.6, 19), (27, 16), (32, 13), (34, 14.6), (32.6, 18), (28.6, 20.4)], coral, rim=1)
    elif view == 'L':
        s.stamp(art, (19, 22, 26, 30), 8, 22, keep=dark)
        s.box(3, 32, 5, 1, '#713a2c'), s.box(4, 33, 3, 2, '#ee735e'), s.box(12, 31, 3, 1, '#ee9a6c')
        ear(s, view, skin, deep, 24), s.box(24, 34, 3, 3, s.ink), s.box(25, 34, 1, 2, hoop)
        s.shape([(4.6, 22, 0), (2, 18, 0), (4, 13), (1, 9, 0), (8, 6.6), (9, 2, 0), (15, 3.4), (21, 1), (29, 3.6), (35, 10), (40, 13, 0), (37.4, 18), (40, 23, 0), (36.6, 25), (37.6, 31, 0), (33, 31), (30, 36, 0), (28, 30), (26, 25), (22.6, 25), (20.6, 30, 0), (18, 21), (14, 17), (9, 21, 0), (8.4, 17)], hair, shade, rim=1, light=light)
        strands(s, shade, [(19, 4), (14, 9), (11, 15)], [(24, 5), (23, 13), (23, 22)], [(28, 7), (31, 16), (31, 27)])
        if not right:
            s.shape([(13, 18), (15, 15), (20, 13), (21.6, 15), (19.6, 17.6), (15.4, 20)], coral, rim=1)
    else:
        profile(s, view, skin, deep)
        a = 0 if view == 'B' else 3
        s.shape([(5 + a, 31), (2 + a, 33, 0), (3 + a, 27), (.4 + a, 24, 0), (3, 18), (0, 15, 0), (4, 11), (3, 7, 0), (10, 6), (13, 2.4, 0), (20, 1.4), (28, 3), (34, 9), (39.4, 12, 0), (36.8, 17), (40, 22, 0), (37, 25), (38, 31, 0), (34, 31), (32, 36, 0), (28, 33.6), (24.6, 38, 0), (20.6, 35), (16, 38.4, 0), (13, 34), (8 + a, 36.4, 0)], hair, shade, rim=2, light=light)
        c = 20 if view == 'B' else 17
        strands(s, shade, [(c, 4), (c + 1, 11), (c - 3, 17)], [(c - 6, 8), (c - 11, 16), (c - 10, 26)], [(c + 6, 7), (c + 12, 16), (c + 12, 26)], [(c - 3, 20), (c - 4, 31)], [(c + 4, 17), (c + 5, 31)])
        if view == 'B':
            s.box(6, 35, 2, 2, hoop), s.box(33, 35, 2, 2, hoop)
    return s.done(right)


# ------------------------------------------------------------------ Sora
def sora(view, right=False):
    s, art = Sheet('#2d1622'), original('sora')
    skin, deep, hair, shade, light = '#fddac6', '#e6a98f', '#85455f', '#5c2e46', '#b05c7a'
    coat, cream, navy, boot, red, gold = '#e0705f', '#fbe3d3', '#413e59', '#533c52', '#e8604f', '#edb84e'
    body = view

    def tail(x, y=42, k=1.0, flipped=False):
        p = [(1, -6), (5 * k, -4), (7 * k, 1), (5 * k, 6), (0, 9), (-4, 5), (-5, 0), (-3, -5)]
        s.shape([(x + (-a if flipped else a), y + b) for a, b in p], hair, shade, rim=2)
        s.stroke([(x - 1, y - 2), (x + 1, y - 3)], light)
    if view == 'L':
        tail(30)
    legs(s, body, navy, boot, cut=61, low=boot, shoe_top=64)
    m = torso(s, body, coat, 55, 8.8)
    seam = mix(coat, s.ink, .5)
    if view == 'L':
        s.shape([(12, 38), (15, 38), (14.4, 55), (12, 55)], cream, rim=0, smooth=False, inside=m)
        s.shape([(14, 37.6), (26, 37.6), (26, 40.6), (16, 42)], cream, rim=1)
    else:
        d = .8 if view == 'BL' else 0
        s.stroke([(10, 52), (31, 52)], seam, 1, m), s.stroke([(13, 45), (28, 45)], cream, 2, m)
        s.shape([(13 + d, 37.6), (27 + d, 37.6), (27 + d, 41), (20 + d, 42.6), (13 + d, 41)], cream, rim=1)
    for side in ('far', 'near'):
        arm(s, body, side, coat, skin, cuff=seam)
    if view == 'L':
        s.stroke([(18, 46), (24, 44)], cream)
    head(s, view, skin, deep)
    if view == 'L':
        crown = [(20, 9), (22, 4), (17, 2), (10, 6, 0), (12, .6), (20, -1), (26, 3), (24, 9)]
        s.stamp(art, (25, 24, 30, 33), 8, 23, keep=dark)
        s.box(5, 35, 3, 1, '#c06a5e')
        s.shape(crown, hair, shade, rim=0)
        s.shape([(4.4, 26), (3, 20), (6, 13), (12, 9), (20, 7.4), (29, 9), (36, 14), (40, 21), (41, 27), (37, 25.4), (37.4, 32), (33, 37), (27, 38), (24, 33), (22, 38, 0), (19, 31), (18, 24), (14, 27, 0), (12.6, 21), (9, 28, 0), (8, 22)], hair, shade, rim=2)
        strands(s, shade, [(20, 9), (14, 14), (12, 21)], [(23, 9), (21, 18), (22, 30)], [(27, 11), (31, 20), (30, 34)])
        strands(s, light, [(11, 14), (13, 13)], [(17, 15), (19, 16)], [(26, 15), (28, 17)])
        s.box(28, 36, 4, 3, red)
    else:
        crown = [(24, 9), (24, 5), (19, 3), (12, 8, 0), (13, 2.6), (20, -.6), (27, 1), (28.6, 9)]
        crown = crown if view == 'BL' else mirror(crown)
        profile(s, view, skin, deep)
        for x, flipped in ((35, False), (8.6 if view == 'BL' else 5, True)):
            tail(x, flipped=flipped)
            s.box(x + (-1 if flipped else -3), 35, 4, 3, red)
        s.shape(crown, hair, shade, rim=0)
        a = 0 if view == 'B' else 1.6
        s.shape([(5 + a, 33), (4 + a, 26), (0 + a, 27), (1, 21), (6, 14), (12, 9), (20, 7.4), (29, 9), (35, 14), (39.6, 21), (40, 27), (36, 26), (35, 33), (31, 37), (26, 36), (20, 38.6), (14, 36), (9 + a, 37)], hair, shade, rim=2)
        c = 20 if view == 'B' else 17
        strands(s, shade, [(c, 8), (c, 37)], [(c - 3, 10), (c - 9, 18), (c - 10, 32)], [(c + 3, 10), (c + 10, 18), (c + 12, 32)], [(c - 2, 18), (c - 5, 34)], [(c + 2, 18), (c + 6, 34)])
        strands(s, light, [(c - 8, 15), (c - 6, 14), (c - 4, 15)], [(c + 4, 15), (c + 7, 14), (c + 9, 16)])
    return s.done(right)
