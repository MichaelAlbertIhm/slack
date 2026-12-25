"""Echo, Orbit and Bolt from every side."""
from animals import both
from bodies import arm, bag, legs, torso
from people import moved
from pixel import Sheet, ellipse, mirror, mix, original


# ------------------------------------------------------------------ Echo
def echo(view, right=False):
    s = Sheet('#241c1c')
    shell, deep, screen, glow, amber, dark, sage, skin = '#fde4cb', '#cfa892', '#2a4146', '#b2f0d2', '#eea334', '#4a444b', '#7f8a7b', '#fde0c3'
    front = view in ('F', 'FR')
    body = 'F' if front else view
    legs(s, body, dark, dark, shoe_top=65)
    for a, b in ((11, 18), (22, 29)) if view != 'L' else ((11, 22),):
        s.box(a + (1 if view == 'BL' else 0), 68, b - a, 1, shell)
    m = torso(s, body, sage, 57, 9.6, .4, 8)
    seam = mix(sage, s.ink, .6)
    if front:
        s.stroke([(20, 40), (20, 57)], seam, 1, m)
        for x in (12, 23):
            s.shape([(x, 49, 0), (x + 5.6, 49, 0), (x + 5.6, 55, 0), (x, 55, 0)], sage, rim=1, smooth=False, line=seam), s.box(x + 1, 51, 4, 1, seam)
        s.shape([(23, 41, 0), (28, 41, 0), (28, 45, 0), (25.6, 47, 0), (23, 45, 0)], amber, rim=0, smooth=False, line=shell)
    elif view == 'L':
        s.stroke([(13, 50), (28, 50)], seam, 1, m), s.stroke([(13, 54), (28, 54)], mix(sage, '#ffffff', .4), 1, m)
        if not right:
            s.box(13, 42, 2, 4, amber)
    else:
        s.stroke([(10, 45), (31, 45)], seam, 1, m), s.stroke([(10, 52), (31, 52)], seam, 1, m)
    for side in ('far', 'near'):
        arm(s, body, side, skin, dark, short=None)
    cap = [(26, 39), (29.5, 39.4), (33, 42.6), (35, 46.6), (29, 48), (27, 44)]
    for points in ([[(18, 39.6), (22, 39.4), (24.2, 43), (24.8, 47.6), (17.4, 47.6), (17.2, 43)]] if view == 'L' else [moved(mirror(cap), 4 if view == 'BL' else 0), moved(cap, -.6 if view == 'BL' else 0)]):
        s.shape(points, dark, rim=1)
    x = {'F': 21, 'FR': 22, 'L': 20, 'BL': 19, 'B': 19}[view]
    s.shape([(x - 1.5, 7, 0), (x + 1.5, 7, 0), (x + 1.5, 13, 0), (x - 1.5, 13, 0)], dark, rim=0, smooth=False)
    s.shape(ellipse(x, 3.8, 3.9, 3.8), amber, rim=1), s.box(x - 2, 2, 2, 1, '#ffe7b0')
    cup = lambda cx, rx: (s.shape(ellipse(cx, 26, rx, 6.4, 2.6), amber, rim=1), s.box(cx - 1, 22, 1, 3, '#ffe0a0'))
    helmet = ellipse(20, 24.6, 16.6, 14, 2.3)
    if view == 'L':
        s.shape(ellipse(20, 24.6, 16, 14, 2.3), shell, deep, rim=3)
        s.shape([(4, 18), (9, 17.4), (13, 20), (14, 26), (13, 31), (9, 34), (4.4, 32.4)], screen, rim=0, inside=s.mask(ellipse(20, 24.6, 15.6, 13.6, 2.3)))
        s.dots(['ggg', '..g'], 8, 25, {'g': glow}), s.box(5, 29, 2, 1, glow)
        s.stroke([(20, 11), (20, 17)], deep)
        s.shape(ellipse(23, 26, 5.6, 7.6, 2.6), dark, rim=0), cup(23, 4)
    else:
        side = 3 if view == 'BL' else 0
        both(s, ellipse(36.4, 26, 3, 6.4, 2.6), amber, rim=1) if view != 'BL' else s.shape(ellipse(36, 26, 2.6, 6, 2.6), amber, rim=1)
        s.shape(helmet, shell, deep, rim=3)
        s.stroke([(x, 11), (x, 15)], deep)
        if front:
            d = 1 if view == 'FR' else 0
            s.shape(ellipse(20 + d, 25.6, 12.4, 9.2, 3), screen, rim=0)
            for q in (11, 23):
                s.dots(['.gggg.', 'gg..gg', 'g....g'], q + d, 25, {'g': glow})
            s.box(18 + d, 29, 4, 1, glow), s.stroke([(10 + d, 21), (13 + d, 19)], '#a5dcc3', 1)
        else:
            s.shape(ellipse(20 - side, 25, 6.6, 5.4, 3), mix(shell, deep, .4), rim=1, line=deep)
            for y in (23, 25, 27):
                s.box(17 - side, y, 6, 1, mix(deep, s.ink, .3))
        if view == 'BL':
            s.shape(ellipse(7.4, 26, 5, 7.6, 2.6), dark, rim=0), cup(6.6, 3.8)
        else:
            both(s, [(33, 19.6), (35.4, 20), (35.6, 32), (33, 32.4)], dark, rim=0)
    return s.done(right)


# ------------------------------------------------------------------ Orbit
def orbit(view, right=False):
    s = Sheet('#33211c')
    shell, deep, screen, glow, violet, dusk, gold = '#fde4d2', '#d5b0a2', '#2c2a40', '#b5e6c8', '#645878', '#463c5a', '#f4b250'
    skin = '#fccba4'
    front = view in ('F', 'FR')
    body = 'F' if front else view
    legs(s, body, shell, violet, shoe_top=65)
    for a, b in {'L': ((14, 26),), 'BL': ((13, 19), (23, 29))}.get(view, ((12, 18), (22, 28))):
        s.box(a, 61, b - a, 2, violet)
    m = torso(s, body, shell, 57, 9)
    if front:
        for side in (lambda p: p, mirror):
            s.shape(side([(23, 38, 0), (28, 38, 0), (30, 57, 0), (23, 57, 0)]), violet, rim=1, smooth=False)
        s.box(18, 50, 4, 4, deep), s.box(19, 51, 2, 2, '#8d7a80')
        s.shape(ellipse(25.4, 45, 2, 2), gold, rim=0, line=False), s.stroke([(22, 47), (29, 43)], gold)
    elif view == 'L':
        s.shape([(15, 38), (26, 38), (28, 57), (15.6, 57)], violet, rim=1, smooth=False)
    else:
        s.shape([(11.6, 38), (29, 38), (30, 57), (11, 57)], violet, rim=2, smooth=False)
        s.shape(ellipse(20.4, 47, 2.8, 2.8), gold, rim=1), s.stroke([(15, 50), (26, 44)], gold)
    for side in ('far', 'near'):
        arm(s, body, side, shell, skin)
    puff = '#ecd2c6'
    if view == 'L':
        s.shape(ellipse(20, 24, 15.6, 14.6), shell, deep, rim=3)
        s.shape([(5, 17), (9, 15), (13, 18), (14.4, 25), (13, 32), (9, 35), (5, 32)], screen, rim=0, inside=s.mask(ellipse(20, 24, 15.6, 14.6)))
        s.dots(['..g..', '..g..', '.ggg.', 'ggggg', '.ggg.', '..g..', '..g..'], 7, 21, {'g': glow}), s.box(6, 30, 3, 1, glow)
        s.shape([(26, 17), (34, 17), (35, 23), (28, 26)], violet, dusk, rim=0, line=False)
        s.shape(ellipse(23, 26, 6, 7.6, 2.4), puff, deep, rim=2), s.shape(ellipse(23, 26, 3, 4.6), puff, deep, rim=1, line=deep)
    elif front:
        d = 1 if view == 'FR' else 0
        both(s, ellipse(35, 26, 4.4, 7.4, 2.4), puff, deep, rim=2)
        s.shape(ellipse(20, 24, 15, 14.6), shell, deep, rim=3)
        s.shape(ellipse(20 + d, 24.6, 11.4, 11), screen, rim=0)
        for q in (12, 24):
            s.dots(['..g..', '..g..', '.ggg.', 'ggggg', '.ggg.', '..g..', '..g..'], q + d, 21, {'g': glow})
        s.dots(['g...g', '.ggg.'], 18 + d, 29, {'g': glow})
    else:
        s.shape(ellipse(35.4, 26, 4, 7.4, 2.4), puff, deep, rim=2)
        s.shape(ellipse(20, 24, 15, 14.6), shell, deep, rim=3)
        s.shape([(4, 16), (36, 16), (35, 24), (28, 28), (12, 28), (5, 24)], violet, dusk, rim=2, inside=s.mask(ellipse(20, 24, 15, 14.6)))
        s.shape(ellipse(5 if view == 'B' else 9, 26, 4 if view == 'B' else 5.6, 7.4, 2.4), puff, deep, rim=2)
        if view == 'BL':
            s.shape(ellipse(9, 26, 2.8, 4.6), puff, deep, rim=1, line=deep)
    # planet cap with its ring, tipped: high on the figure's own left
    tilt = {'F': 1, 'FR': 1, 'L': .15, 'BL': -.8, 'B': -1}[view] * (-1 if right and view in ('BL',) else 1)
    slope = lambda x: 11.4 - (x - 20) * .24 * tilt
    s.shape([(6.6, slope(6.6)), (8, 7), (13, 2.6), (20, .6), (27, 2.2), (32, 6.6), (33.6, slope(33.6)), (20, 14.6)], violet, dusk, rim=2)
    s.box(17, 3, 3, 2, '#82709a')
    ring = [(-1, slope(-1) + .4), (3, slope(3) - 3), (6.4, slope(6.4) - 1.6), (20, slope(20) + 1), (33.6, slope(33.6) - 1.6), (37, slope(37) - 3), (41, slope(41) + .4), (38, slope(38) + 3), (20, slope(20) + 5.2), (2, slope(2) + 3)]
    s.shape(ring, gold, '#d1873a', rim=1)
    s.stroke([(4, slope(4) + 1), (12, slope(12) + 2)], '#ffd894')
    return s.done(right)


# ------------------------------------------------------------------ Bolt
def bolt(view, right=False):
    s = Sheet('#30190f')
    yellow, deep, brown, grey, lens, red, shirt, glove, boot = '#eba23b', '#c07a2f', '#544039', '#857b76', '#48a09d', '#e0614d', '#fcdcb8', '#5d4742', '#6b6a68'
    front = view in ('F', 'FR')
    body = 'F' if front else view
    legs(s, body, yellow, boot, shoe_top=64, wide=.2)
    m = torso(s, body, shirt, 57, 9.2, .2)
    if front:
        s.shape([(13, 41, 0), (27, 41, 0), (28, 50), (29.6, 52), (30, 58), (10, 58), (10.4, 52), (12, 50)], yellow, deep, smooth=False)
        both(s, [(25, 37, 0), (28, 37, 0), (27.6, 43, 0), (24.6, 43, 0)], yellow, rim=0, smooth=False)
        s.stroke([(12, 52), (28, 52)]), s.stroke([(20, 53), (20, 58)])
        s.shape([(13, 52, 0), (19, 52, 0), (19, 58, 0), (13, 58, 0)], '#82604f', rim=1, smooth=False), s.box(15, 53, 2, 2, '#c09a62')
        s.dots(['g..g', 'g..g', 'gggg', '.gg.', '.gg.', '.gg.', '.gg.', '.gg.'], 23, 43, {'g': '#cbbdb4'})
    elif view == 'L':
        s.shape([(12.6, 41, 0), (17, 41, 0), (18, 50, 0), (28, 51, 0), (28, 58, 0), (12.6, 58, 0)], yellow, deep, smooth=False)
        s.stroke([(16, 41), (22, 37)], yellow, 3, m)
        if right:
            s.shape([(18, 53, 0), (24, 53, 0), (24, 59, 0), (18, 59, 0)], '#82604f', rim=1, smooth=False)
    else:
        s.shape([(10, 51, 0), (31, 51, 0), (31, 58, 0), (10, 58, 0)], yellow, deep, smooth=False)
        s.stroke([(13, 38), (24, 51)], yellow, 3, m), s.stroke([(28, 38), (17, 51)], yellow, 3, m)
        s.stroke([(20, 52), (20, 58)], mix(yellow, s.ink, .5))
    for side in ('far', 'near'):
        arm(s, body, side, shirt, glove, cuff=glove)
    x = 21
    s.shape([(15, 34, 0), (25, 34, 0), (26, 39.6, 0), (14, 39.6, 0)], grey, rim=0, smooth=False)
    s.shape([(x - 4, 7), (x - 4, 2), (x - 1, .2), (x + 2, .4), (x + 4, 2.4), (x + 4, 7)], red, rim=1), s.box(x - 2, 2, 1, 2, '#ffffff')
    s.shape([(x - 7, 6, 0), (x + 7, 6, 0), (x + 8, 10, 0), (x - 8, 10, 0)], yellow, deep, rim=1, smooth=False)

    def port(cx, cy, k):
        s.shape(ellipse(cx, cy, 10.6 * k, 10.6), brown, rim=1)
        s.shape(ellipse(cx, cy, 6.4 * k, 6.4), grey, rim=0, line=grey)
        s.shape(ellipse(cx, cy, 5 * k, 5), lens, '#357f80', rim=1, line=False)
        s.box(cx - 3 * k, cy - 3, max(1, 3 * k), 3, '#ffffff')
    ball = ellipse(20, 22.6, 16, 14.6)
    if view == 'L':
        s.shape(ball, yellow, deep, rim=3)
        s.stroke([(17, 9), (15, 16), (15, 28), (17, 36)], mix(deep, s.ink, .4))
        s.shape([(7, 12.6), (3, 12.4), (1.4, 17), (1.2, 28), (3, 32.4), (7, 32.4), (9, 28), (9, 17)], brown, rim=0)
        s.shape([(2, 17), (.4, 19), (.2, 26), (2, 28), (4, 26), (4, 19)], lens, '#357f80', rim=1), s.box(2, 19, 1, 3, '#ffffff')
        s.shape(ellipse(24, 22.6, 5, 5.4), grey, rim=1), s.shape(ellipse(24, 22.6, 2, 2.2), '#a59b95', rim=1, line=mix(grey, s.ink, .5))
    elif front:
        both(s, ellipse(36.4, 22.6, 3.4, 5, 2.4), grey, rim=1)
        s.shape(ball, yellow, deep, rim=3), port(20 + (1 if view == 'FR' else 0), 22.6, 1)
        for q, y in ((9, 12), (31, 12), (9, 33), (31, 33)):
            s.box(q - 1, y, 2, 2, deep)
    else:
        s.shape(ellipse(36.4, 22.6, 3.2, 5, 2.4), grey, rim=1)
        if view == 'BL':
            s.shape(ellipse(6, 22.6, 5, 10.6), brown, rim=0)
        s.shape(ball, yellow, deep, rim=3)
        c = 20 if view == 'B' else 16
        s.stroke([(c, 10), (c, 36)], mix(deep, s.ink, .4)), s.stroke([(6, 23), (34, 23)], mix(deep, s.ink, .4))
        for q, y in ((c - 7, 15), (c + 7, 15), (c - 7, 30), (c + 7, 30)):
            s.box(q - 1, y, 2, 2, mix(deep, s.ink, .5))
        s.shape(ellipse(3.6 if view == 'B' else 7, 22.6, 3.2 if view == 'B' else 4.6, 5.2, 2.4), grey, rim=1)
    return s.done(right)
