"""Mori (frog), Coral (axolotl), Momo (sheep), Haru (painter) and Dot (television robot) from every side.

These five have no older drawing. View 'Q' is the front with the head turned a little to the viewer's left,
the way the first fifteen stand in their sprites.
"""
from animals import both, dashes
from bodies import arm, legs, torso
from pixel import Sheet, ellipse, mirror, mix
from people import FACE, SIDE

EYE = ['.ii.', 'iwwi', 'iwwi', 'iiii', 'iiii', 'iibi', '.ii.']


def moved(points, dx, dy=0):
    return [(p[0] + dx, p[1] + dy) + tuple(p[2:]) for p in points]


def eyes(s, xs, y, ink, glow, rows=EYE):
    for x in xs:
        s.dots(rows, x, y, {'i': ink, 'w': '#ffffff', 'b': glow})


def split(view):
    """(view of the body, sideways move of the face)."""
    return ('F', -2.6) if view == 'Q' else (view, 0)


# ------------------------------------------------------------------ Mori
def mori(view, right=False):
    s = Sheet('#1d2a1c')
    skin, deep, cream, coat, boot, pink = '#86c06a', '#5f9a50', '#f3eec2', '#4f8fc4', '#f2b53c', '#ee9a86'
    body, d = split(view)
    legs(s, body, skin, boot, shoe_top=60, wide=.2)
    m = torso(s, body, coat, 59, 9.6, 1.8)
    line = mix(coat, s.ink, .55)
    if body == 'F':
        s.stroke([(20, 42), (20, 59)], line, 1, m)
        for y in (46, 51):
            s.box(17, y, 7, 2, '#fbe3a6'), s.box(20, y, 1, 2, line)
        both(s, [(23, 53, 0), (28.6, 53, 0), (28.6, 57, 0), (23, 57, 0)], coat, rim=0, smooth=False, line=line)
    elif body == 'L':
        s.box(12, 46, 2, 2, '#fbe3a6'), s.box(12, 51, 2, 2, '#fbe3a6')
    else:
        s.stroke([(20, 50), (20, 59)], line, 1, m)
    s.stroke([(8, 57), (33, 57)], mix(coat, '#ffffff', .35), 1, m)
    for side in ('far', 'near'):
        arm(s, body, side, coat, skin, cuff=mix(coat, '#ffffff', .35))
    # the hood lies on the shoulders
    hood = [(9, 38), (31, 38), (32, 42), (27, 45), (20, 46), (13, 45), (8, 42)] if body != 'L' else [(13, 37), (28, 37), (30, 42), (27, 45.6), (19, 44), (12.6, 42)]
    if body in ('B', 'BL'):
        hood = [(9, 37), (31, 37), (32, 43), (26, 48.6), (20, 50), (14, 48.6), (8, 43)]
    s.shape(hood, coat)
    if view in ('F', 'Q', 'B', 'BL'):
        for x in (9.4, 30.6):
            s.shape(ellipse(x + d * .6 + (1 if view == 'BL' else 0), 10, 7.2, 7.4), skin, deep, rim=2 if view not in ('B', 'BL') else 3)
        head = s.shape(ellipse(20, 24, 19.4, 13.8, 2.3), skin, deep, rim=3)
        for x in (9.4, 30.6):
            s.shape(ellipse(x + d * .6 + (1 if view == 'BL' else 0), 12, 5.6, 5.2), skin, rim=0, line=False)
        if view in ('F', 'Q'):
            s.shape([(0, 29), (10 + d, 28.4), (20 + d, 29.6), (30 + d, 28.4), (40, 29), (36, 40), (4, 40)], cream, rim=0, line=False, inside=s.mask(ellipse(20, 24, 18.4, 12.8, 2.3)))
            for x in (9.4 + d * .9, 30.6 + d * .9):
                s.shape(ellipse(x, 11, 4.8, 5.2), '#fffbe8', rim=0, line=deep)
            eyes(s, (8 + d, 29 + d), 8, s.ink, '#7a9c5e')
            s.dots(['i..............i', '.ii..........ii.', '...iiiiiiiiii...'], 12 + d, 26, {'i': s.ink})
            s.box(18 + d, 22, 1, 1, deep), s.box(21 + d, 22, 1, 1, deep)
            s.box(5 + d, 26, 4, 2, pink), s.box(31 + d, 26, 4, 2, pink)
        else:
            c = 20 if view == 'B' else 17
            for y in (14, 19, 24):
                s.shape(ellipse(c + (3 if y == 19 else -2), y, 1.8, 1.4), deep, rim=0, line=False)
            if view == 'BL':
                s.shape([(0, 29), (5, 29), (8, 36), (0, 36)], cream, rim=0, line=False, inside=s.mask(ellipse(20, 24, 18.4, 12.8, 2.3)))
    else:
        s.shape(ellipse(13, 9, 5, 6), deep, rim=0)
        s.shape([(2.4, 24), (4, 16), (11, 11.6), (22, 10.6), (32, 13.6), (37, 21), (36.6, 29), (31, 35.4), (20, 38), (9, 37), (3.4, 32)], skin, deep, rim=3)
        s.shape([(0, 28), (8, 28.4), (18, 30), (26, 33), (28, 40), (0, 40)], cream, rim=0, line=False, inside=s.mask([(3.4, 24), (12, 13), (30, 14), (35, 28), (30, 34.4), (20, 37), (9, 36), (4.4, 31.4)]))
        s.shape(ellipse(17, 10, 6.8, 7.2), skin, deep, rim=2)
        s.shape(ellipse(14.6, 10.6, 4.2, 5), '#fffbe8', rim=0, line=deep)
        eyes(s, (12,), 7, s.ink, '#7a9c5e')
        s.dots(['..........i', '........ii.', 'iiiiiiii...'], 3, 26, {'i': s.ink})
        s.box(4, 22, 1, 1, deep), s.box(14, 26, 4, 2, pink)
    return s.done(right)


# ------------------------------------------------------------------ Coral
def coral(view, right=False):
    s = Sheet('#3a1c26')
    skin, deep, gill, coat, shade, teal, trouser, shoe = '#f7bcc4', '#dc8f9d', '#e4607a', '#f8f1e8', '#cfc5c6', '#3f9a9c', '#59627f', '#e4607a'
    body, d = split(view)
    if body == 'L':
        s.shape([(24, 53), (30, 55), (37, 52), (43, 54), (42, 59), (35, 63.4), (27, 62)], skin, deep, rim=2)
        s.shape([(30, 54.6), (37, 50.4), (43.6, 52), (40, 55), (34, 57)], gill, rim=0)
    legs(s, body, trouser, shoe, shoe_top=65)
    m = torso(s, body, coat, 60, 9.4, 1.6, rim=2)
    if body == 'F':
        s.shape([(16, 37, 0), (24, 37, 0), (22.4, 47, 0), (20, 50, 0), (17.6, 47, 0)], teal, rim=0, smooth=False)
        s.stroke([(16, 38), (20, 50)], None, 1, m), s.stroke([(24, 38), (20, 50)], None, 1, m), s.stroke([(20, 50), (20, 60)], None, 1, m)
        s.shape([(23, 53, 0), (28.6, 53, 0), (28.6, 58, 0), (23, 58, 0)], coat, rim=1, smooth=False, line=mix(coat, s.ink, .5))
        s.shape([(11.4, 53, 0), (17, 53, 0), (17, 58, 0), (11.4, 58, 0)], coat, rim=1, smooth=False, line=mix(coat, s.ink, .5))
        s.box(25, 50, 1, 4, teal), s.box(27, 50, 1, 4, '#f0b040')
    elif body == 'L':
        s.stroke([(14, 38), (12, 60)], None, 1, m)
        s.shape([(19, 54, 0), (25, 54, 0), (25, 58, 0), (19, 58, 0)], coat, rim=1, smooth=False, line=mix(coat, s.ink, .5))
    else:
        s.stroke([(20, 52), (20, 60)], None, 1, m), s.stroke([(15, 50), (25, 50)], mix(coat, s.ink, .5), 1, m)
    for side in ('far', 'near'):
        arm(s, body, side, coat, skin, cuff=shade)
    if body in ('B', 'BL'):
        x = 0 if body == 'B' else 4
        s.shape([(17 + x, 55), (23 + x, 55), (26 + x, 60), (24 + x, 66), (20 + x, 67.6), (16 + x, 65), (15 + x, 60)], skin, deep, rim=2)
        s.shape([(19 + x, 56), (21.4 + x, 56), (22 + x, 63), (20 + x, 66), (18.6 + x, 63)], gill, rim=0, line=False)

    def frond(points, a=1.0):
        s.shape(points, mix(gill, s.ink, 0 if a == 1 else .18), rim=1)
    plumes = [[(33, 17), (37, 9), (42, 4), (45, 6), (43, 12), (37, 20)], [(35, 21), (41, 17), (46.6, 16), (47, 20), (42, 23.6), (36, 25)], [(34, 26), (40, 26.6), (45, 29.6), (44, 33), (38, 32.6), (33, 30)]]
    if view != 'L':
        x = {'F': 0, 'Q': 0, 'B': 0, 'BL': 1}[view]
        for p in plumes:
            frond(moved(p, x - 1)), frond(moved(mirror(p), x + 1))
        s.shape(ellipse(20, 23.4, 18.6, 15, 2.35), skin, deep, rim=3)
        if view in ('F', 'Q'):
            eyes(s, (8 + d, 28 + d), 21, s.ink, '#a86a80', EYE[1:])
            s.dots(['i....i', '.iiii.'], 17 + d, 29, {'i': s.ink})
            s.box(6 + d, 28, 4, 2, '#ee8b96'), s.box(30 + d, 28, 4, 2, '#ee8b96')
            for x0, y0 in ((13, 34), (16, 35), (26, 34)):
                s.box(x0 + d, y0, 1, 1, deep)
        else:
            c = 20 if view == 'B' else 17
            s.shape([(c - 2, 9), (c + 2, 9), (c + 3, 20), (c, 28), (c - 3, 20)], gill, rim=0, line=False)
        # goggles on the brow, their strap round the back
        band = s.mask(ellipse(20, 23.4, 17.6, 14, 2.35))
        s.stroke([(0, 15), (10, 13), (30, 13), (40, 15)] if view in ('F', 'Q') else [(0, 14), (40, 14)], '#5b4a5c', 3, band)
        if view in ('F', 'Q'):
            for x0 in (14 + d, 26 + d):
                s.shape(ellipse(x0, 13, 5, 4.2), '#5b4a5c', rim=0)
                s.shape(ellipse(x0, 13, 3.6, 2.9), '#6fd0cc', rim=0, line=False)
                s.box(x0 - 2, 11, 2, 1, '#ffffff')
    else:
        s.shape([(2.4, 27), (4, 18), (10, 10.6), (20, 8.4), (30, 10.6), (36, 17), (37, 25), (33.6, 33), (26, 37.6), (14, 38.2), (7, 36.4), (3, 32)], skin, deep, rim=3)
        for p in ([(25, 15), (28, 7), (34, 2.4), (37, 5), (35, 12), (30, 19)], [(27, 21), (33, 16.4), (40, 15), (41.4, 18.6), (36, 23), (29, 25)], [(26, 27), (32, 27), (38.6, 30), (38, 33.6), (31, 33.4), (25, 31)]):
            frond(p)
        s.stroke([(6, 14), (14, 13), (36, 15)], '#5b4a5c', 3, s.mask([(4, 26), (5, 18), (11, 11.6), (20, 9.4), (29, 11.6), (35, 18), (36, 25)]))
        s.shape(ellipse(8.6, 13.4, 4, 4.4), '#5b4a5c', rim=0), s.shape(ellipse(7.8, 13.4, 2.4, 3), '#6fd0cc', rim=0, line=False)
        eyes(s, (11,), 21, s.ink, '#a86a80', EYE[1:])
        s.dots(['...i', 'iii.'], 3, 29, {'i': s.ink}), s.box(14, 28, 4, 2, '#ee8b96')
    return s.done(right)


# ------------------------------------------------------------------ Momo
def cloud(s, bumps, colour, shade):
    """Wool: all bumps first with their line, then their fill, so that only the outer line stays."""
    for x, y, r in bumps:
        s.shape(ellipse(x, y, r), colour, shade, rim=2)
    for x, y, r in bumps:
        s.shape(ellipse(x, y, r - 1), colour, rim=0, line=False)


def curls(s, spots, colour):
    for x, y in spots:
        s.dots(['.ii', 'i..', 'i.i', '.i.'], x, y, {'i': colour})


def momo(view, right=False):
    s = Sheet('#33211f')
    wool, shade, face, dark, knit, zig, skirt, shoe, horn = '#fdf0dc', '#dcc4ae', '#8a675c', '#6b4c46', '#b9474f', '#fbe3c6', '#5f6b52', '#6d4636', '#e3b566'
    body, d = split(view)
    legs(s, body, skirt, shoe, shoe_top=64, wide=.1)
    m = torso(s, body, knit, 57, 9.8, .6)
    for x in range(14, 26, 4) if body == 'L' else range(8, 34, 4):
        s.dots(['z...', '.z.z', '..z.'], x, 48, {'z': zig})
    s.stroke([(8, 55), (33, 55)], mix(knit, s.ink, .35), 2, m)
    for side in ('far', 'near'):
        arm(s, body, side, knit, dark, cuff=zig)
    neck = [(11, 37), (29, 37), (29.6, 41.6), (25, 43.6), (15, 43.6), (10.4, 41.6)] if body != 'L' else [(13, 37), (27, 37), (27.6, 41.4), (24, 43.4), (15, 43.4), (12.4, 41.4)]
    s.shape(neck, '#7f9468')
    if body == 'F':
        s.shape([(23, 42, 0), (28, 42, 0), (28.6, 51, 0), (23.4, 51, 0)], '#7f9468', smooth=False)
        s.stroke([(24, 49), (28, 49)], zig)
    if body in ('B', 'BL'):
        s.shape(ellipse(20 if body == 'B' else 22, 58, 3.6), wool, shade)
    if body == 'L':
        s.shape(ellipse(30, 57, 3.6), wool, shade)
    if view != 'L':
        ear = [(32, 20), (38, 18), (44, 20.6), (44.6, 24), (39, 26), (33, 25)]
        for p, x in ((ear, -.6), (mirror(ear), .6)):
            s.shape(moved(p, x), face if view in ('F', 'Q') else dark, dark, rim=1)
        if view in ('F', 'Q'):
            s.shape([(8 + d / 2, 18), (32 + d / 2, 18), (34, 26), (31 + d / 2, 34), (25 + d / 2, 38), (15 + d / 2, 38), (9 + d / 2, 34), (6, 26)], face, dark, rim=2)
            cloud(s, [(8, 22, 5.4), (32, 22, 5.4), (5.6, 15.6, 5.6), (34.4, 15.6, 5.6), (9.6, 9.6, 6.4), (30.4, 9.6, 6.4), (20, 7.4, 7.6), (14 + d, 14, 6), (26 + d, 14, 6), (20 + d, 15, 6)], wool, shade)
            s.shape(ellipse(20, 12, 15, 6), wool, rim=0, line=False)
            curls(s, ((8, 8), (18, 5), (29, 8), (24 + d, 13), (13 + d, 13), (4, 15)), shade)
            eyes(s, (12 + d, 24 + d), 23, s.ink, '#a87a62', EYE[1:])
            s.dots(['.pp.', 'i..i', '.ii.'], 18 + d, 30, {'i': s.ink, 'p': '#e99a8c'})
            s.box(9 + d, 30, 3, 2, '#c9796b'), s.box(28 + d, 30, 3, 2, '#c9796b')
        else:
            cloud(s, [(9, 30, 6), (31, 30, 6), (20, 31, 7.4), (14.6, 32, 6), (25.4, 32, 6), (4.6, 23, 6), (35.4, 23, 6), (5.6, 15, 6), (34.4, 15, 6), (10, 9.4, 6.4), (30, 9.4, 6.4), (20, 7.4, 7.6), (20, 20, 13)], wool, shade)
            curls(s, ((8, 9), (18, 6), (29, 9), (12, 17), (23, 16), (32, 19), (5, 22), (17, 25), (27, 26), (11, 29)), shade)
        horns = [(26, 9), (28.6, 4), (33, 2.6), (36, 5.6), (34.6, 9.4), (31.6, 8.4), (31, 11)]
        for p in (horns, mirror(horns)):
            s.shape(moved(p, d * .4), horn, rim=1)
    else:
        s.shape([(4, 18), (16, 17), (20, 26), (16, 35), (10, 37.6), (4, 36), (1, 31), (2, 25)], face, dark, rim=1)
        cloud(s, [(9, 14, 5.6), (13, 9.4, 6.2), (22, 7.4, 7), (30, 11, 6.4), (34.4, 18, 6), (34.6, 25.4, 5.6), (30, 31, 6), (22.6, 32.6, 5.6), (18, 27.6, 5), (24, 20, 10)], wool, shade)
        curls(s, ((11, 9), (21, 5), (30, 10), (26, 17), (33, 21), (25, 26), (19, 15), (30, 30)), shade)
        s.shape([(17, 20), (22, 19.4), (27, 22.4), (27, 26), (22, 26.6), (17.4, 24.6)], face, dark, rim=1)
        s.shape([(14, 11), (15, 5.4), (19.6, 3), (23.6, 6), (22.4, 10.6), (19, 10.4), (18.6, 13)], horn, rim=1)
        eyes(s, (8,), 22, s.ink, '#a87a62', EYE[1:])
        s.box(1, 28, 2, 2, '#e99a8c'), s.dots(['...i', 'iii.'], 2, 31, {'i': s.ink}), s.box(11, 30, 3, 2, '#c9796b')
    return s.done(right)


# ------------------------------------------------------------------ Haru
def haru(view, right=False):
    s = Sheet('#2a1b1f')
    skin, deep, hair, shade, light, red, dress, shirt, tights, shoe = '#fdd3b4', '#e3a486', '#4a4255', '#332c3d', '#6d6480', '#d24a45', '#5676ad', '#fff0dc', '#4b4150', '#a8573c'
    body, d = split(view)
    if view in ('F', 'Q'):
        s.shape([(4, 16), (36, 16), (37.4, 28), (37, 37), (32, 38.4), (8, 38.4), (3, 37), (2.6, 28)], shade, rim=0)
    legs(s, body, dress, shoe, cut=60, shoe_top=65, low=tights, wide=-.4)
    m = torso(s, body, shirt, 50, 8.6)
    # a smock dress with a bib and paint on the pocket
    if body == 'F':
        s.shape([(13.6, 42, 0), (26.4, 42, 0), (28, 49), (31.6, 60, 0), (8.4, 60, 0), (12, 49)], dress, smooth=False)
        both(s, [(24, 37, 0), (26.6, 37, 0), (26.6, 43, 0), (24, 43, 0)], dress, rim=0, smooth=False)
        s.shape([(15.6, 51, 0), (24.6, 51, 0), (24.6, 57, 0), (15.6, 57, 0)], dress, rim=1, smooth=False, line=mix(dress, s.ink, .5))
        s.box(17, 53, 2, 2, '#f0b040'), s.box(20, 54, 2, 2, '#e8705f'), s.box(26, 56, 2, 2, '#f7ead0'), s.box(13, 47, 2, 1, '#7fc0a0')
        s.box(19, 47, 1, 4, '#e0b27c'), s.box(19, 45, 1, 2, '#e8705f'), s.box(22, 48, 1, 3, '#e0b27c'), s.box(22, 46, 1, 2, '#f0b040')
    elif body == 'L':
        s.shape([(13, 42, 0), (18, 42, 0), (21, 48, 0), (27.6, 49, 0), (30.4, 60, 0), (10.6, 60, 0), (12, 49)], dress, smooth=False)
        s.box(12, 55, 2, 2, '#e8705f')
    else:
        s.shape([(12, 48, 0), (28.6, 48, 0), (31.8, 60, 0), (8.6, 60, 0)], dress, smooth=False)
        s.stroke([(13, 38), (24, 49)], dress, 3, m), s.stroke([(27, 38), (16, 49)], dress, 3, m)
        s.shape([(17, 47), (20, 49), (23, 47), (23.6, 52), (20, 50.4), (16.4, 52)], dress, rim=0, smooth=False)
    for side in ('far', 'near'):
        arm(s, body, side, shirt, skin)
    if view in ('F', 'Q'):
        s.shape(moved(FACE, d * .3), skin, deep)
        glow = dict(i=s.ink, w='#ffffff', b='#8a5a3c', g='#5e3a2c')
        for x in (9 + d, 25 + d):
            s.dots(['.iiiii', 'iwgggi', '.wgggw', '.gggbw', '.gbbbw', '..bb..'] if x > 20 else ['iiiii.', 'igwggi', 'wgwgg.', 'wgggb.', 'wbbbg.', '..bb..'], x, 24, glow)
        s.box(8 + d, 31, 4, 1, '#f3a08c'), s.box(28 + d, 31, 4, 1, '#f3a08c')
        s.dots(['i..i', '.ii.'], 18 + d, 33, {'i': '#a34a42'})
        # a bob with a blunt fringe
        s.shape([(3.4, 14), (9, 9), (31, 9), (36.6, 14), (37, 21, 0), (32.6 + d, 22.6, 0), (27 + d, 21.4), (25.6 + d, 23.4, 0), (20 + d, 22), (15 + d, 23.4, 0), (12 + d, 21.6), (7.4 + d, 22.6, 0), (3, 21, 0)], hair, shade, rim=1)
        for p in ([(31.6 + d * .4, 15), (36, 15), (38, 26), (37.6, 37, 0), (33.4, 38, 0), (32.6 + d * .4, 28)], mirror([(31.6 - d * .4, 15), (36, 15), (38, 26), (37.6, 37, 0), (33.4, 38, 0), (32.6 - d * .4, 28)])):
            s.shape(p, hair, shade, rim=1)
        s.stroke([(9 + d, 15), (16 + d, 14)], light), s.stroke([(10 + d, 16), (15 + d, 15)], light), s.stroke([(24 + d, 14), (30 + d, 15)], light)
    elif view == 'L':
        s.shape(SIDE, skin, deep)
        s.dots(['iiiii.', '.gwggi', 'wgwgg.', 'wgggb.', 'wbbbg.', '..bb..'], 7, 24, dict(i=s.ink, w='#ffffff', b='#8a5a3c', g='#5e3a2c'))
        s.box(12, 31, 4, 1, '#f3a08c'), s.dots(['..i', 'ii.'], 6, 33, {'i': '#a34a42'})
        s.shape([(4.6, 20), (6, 12), (14, 7), (26, 7), (35, 14), (37.6, 25), (37.4, 37, 0), (30, 39, 0), (20.6, 37.6, 0), (19, 29), (17.4, 22, 0), (12, 21.6), (8.6, 23, 0), (4.2, 22, 0)], hair, shade, rim=2)
        s.stroke([(9, 15), (15, 13)], light), s.stroke([(23, 13), (31, 17)], light), s.stroke([(24, 15), (30, 18)], light)
    else:
        s.shape([(4, 14), (11, 8), (29, 8), (36, 14), (38, 26), (37.6, 37, 0), (30, 39.4), (20, 39.8), (10, 39.4), (2.4, 37, 0), (2, 26)], hair, shade, rim=3)
        for x in (10, 16, 24, 30):
            s.stroke([(x, 25), (x, 37)], shade)
        s.stroke([(9, 17), (15, 15)], light), s.stroke([(10, 18), (14, 17)], light), s.stroke([(23, 15), (29, 17)], light)
        if view == 'BL':
            s.shape([(1, 24), (4, 23), (5, 34), (3, 35)], skin, rim=0, line=False)
    # the beret, pulled to the figure's own left
    if view in ('F', 'Q', 'B', 'BL'):
        cap = [(6, 12.6), (7, 7), (14, 2.4), (24, .8), (33, 3), (39, 8.6), (38, 13.4), (31, 14.6), (20, 12.6), (12, 13)]
        stalk = [(20, 1), (21, -2.4), (24, -2.4), (24, 1)]
        # it stays on that side when the drawing is mirrored
        flip = (view in ('B', 'BL')) != right
        s.shape(mirror(stalk) if flip else stalk, red, rim=0, smooth=False), s.shape(mirror(cap) if flip else cap, red, rim=2, light='#ec7a6c')
    else:
        s.shape([(19, 1), (20, -2.4), (23, -2.4), (23, 1)], red, rim=0, smooth=False)
        s.shape([(5, 12.6), (8, 6), (16, 2), (26, 1), (35, 5), (38.4, 11), (36, 15), (28, 14), (18, 11.6), (10, 13)], red, rim=2, light='#ec7a6c')
    return s.done(right)


# ------------------------------------------------------------------ Dot
def dot(view, right=False):
    s = Sheet('#2a2030')
    case, shade, glass, mint, hood, metal, trouser, shoe, orange = '#ecd9b6', '#c3a986', '#2b3a4c', '#a9f0c4', '#8068b4', '#8d8794', '#4c4a62', '#dc5f52', '#ef9f3c'
    body, d = split(view)
    legs(s, body, trouser, shoe, shoe_top=65, sole='#fff0dc')
    m = torso(s, body, hood, 57, 9.8, .4)
    s.stroke([(8, 55), (33, 55)], mix(hood, s.ink, .35), 2, m)
    if body == 'F':
        s.shape([(12.6, 48, 0), (27.4, 48, 0), (29, 54.6, 0), (11, 54.6, 0)], hood, rim=1, smooth=False, line=mix(hood, s.ink, .5))
        s.stroke([(17, 41), (17, 47)], '#fff0dc'), s.stroke([(23, 41), (23, 46)], '#fff0dc')
    for side in ('far', 'near'):
        arm(s, body, side, hood, metal, cuff=mix(hood, s.ink, .3))
    if body in ('B', 'BL'):
        s.shape([(9, 37), (31, 37), (32, 43), (26, 49), (20, 50.4), (14, 49), (8, 43)], hood)
    else:
        s.shape([(9.4, 37), (30.6, 37), (31, 41), (25, 43.6), (15, 43.6), (9, 41)] if body == 'F' else [(13, 37), (28, 37), (31, 42), (27, 46), (19, 43.6), (12.6, 41)], hood)
    # rabbit-ear aerials
    for x, y in (((9, -3), (31, -3)) if view != 'L' else ((14, -3), (27, -3))):
        s.stroke([(20, 9), (x, y)], s.ink, 3), s.stroke([(20, 9), (x, y)], metal, 1)
        s.shape(ellipse(x, y, 2.3), orange, rim=1)
    s.shape(ellipse(20, 8.6, 5, 3.4), metal, rim=1)
    if view in ('F', 'Q'):
        s.shape(ellipse(20, 23, 18.8, 15, 5), case, shade, rim=3, light='#fbeed4')
        # the knobs stay on the figure's own left when the drawing is mirrored
        x, knob = (23 + d * .4, 5.6) if right else (17 + d * .4, 34.4)
        s.shape(ellipse(x, 23, 13, 11.6, 4), '#9b8468', rim=0)
        s.shape(ellipse(x, 23, 11.8, 10.4, 4), glass, rim=0, line=False)
        s.stroke([(x - 9, 17), (x - 6, 14)], '#5a7288'), s.stroke([(x - 9, 19), (x - 4, 14)], '#5a7288')
        for e in (x - 6 + d * .3, x + 4 + d * .3):
            s.dots(['mmm', 'mmm', 'mmm', 'mmm'], e, 19, {'m': mint})
        s.dots(['m....m', '.mmmm.'], x - 3 + d * .3, 26, {'m': mint})
        for y, c in ((17, orange), (23, metal)):
            s.shape(ellipse(knob, y, 2.3), c, rim=0)
        for y in (28, 30, 32):
            s.box(knob - 1.4, y, 3, 1, '#9b8468')
    elif view == 'L':
        s.shape([(4, 9, 0), (11, 8, 0), (11, 38, 0), (4, 37, 0), (2.6, 30), (2.6, 16)], case, shade, rim=1, smooth=False)
        s.shape([(11, 8, 0), (25, 8, 0), (35, 13, 0), (35, 33, 0), (25, 38, 0), (11, 38, 0)], case, shade, rim=3, smooth=False)
        s.shape([(3, 13, 0), (6, 13, 0), (6, 33, 0), (3, 33, 0)], glass, rim=0, smooth=False, line=False)
        for y in (17, 21, 25, 29):
            s.stroke([(17, y), (24, y)], '#9b8468')
    else:
        s.shape(ellipse(20, 23, 18.8, 15, 5), case, shade, rim=3)
        c = 20 if view == 'B' else 22
        s.shape(ellipse(c, 23, 12, 10, 4), shade, rim=2, line='#9b8468')
        for y in (18, 21, 24):
            s.stroke([(c - 6, y), (c + 5, y)], '#8a7258')
        s.shape(ellipse(c, 29, 1.8), orange, rim=0)
    return s.done(right)
