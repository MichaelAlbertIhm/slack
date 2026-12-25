"""What characters do in a break: music, plants, sport, a cat, repairs, stars, books, talks, dancing, a snack.

Where the things stand is in docs/ACTION-CLIPS.md. TEMPER says how each character goes about it,
and everybody dances in an own way.
"""

from __future__ import annotations

import math
from dataclasses import dataclass

from .actions import WALK, clip, gesture, on_sofa, trot
from .motion import BODIES, SIDES, add, breathe, curve, drift, hop, layer, lean, mul, nudge, stand, wave
from .signatures import raised

NAMES = ("music", "water", "workout", "pet", "repair", "observe", "read", "present", "stretch", "dance", "yawn", "phone", "snack", "pingpong", "exercise", "rps", "photo", "huddle")
BOLT = (-0.05, 0.45, 0.34)  # the one to turn, on the robot


@dataclass(frozen=True)
class Temper:
    """energy scales how far the body goes along, tilt is the side the head likes, spring how bouncy the knees are."""

    energy: float = 1.0
    tilt: float = 1.0
    spring: float = 1.0


EVEN = Temper()
TEMPER = {
    "sora": Temper(1.0, 1, 0.8), "ari": Temper(0.75, -1, 0.7), "noah": Temper(0.75, 1, 0.6), "rin": Temper(1.1, -1, 1.1),
    "yuna": Temper(0.85, 1, 0.9), "kai": Temper(1.1, 1, 1.0), "echo": Temper(0.9, -1, 0.8), "index": Temper(0.95, -1, 1.2),
    "min": Temper(0.75, 1, 0.6), "orbit": Temper(1.0, -1, 1.1), "jin": Temper(0.65, 1, 0.5), "muse": Temper(1.15, -1, 1.0),
    "bolt": Temper(0.9, 1, 0.7), "patch": Temper(1.1, 1, 1.2), "pip": Temper(1.15, -1, 1.3),
    "mori": Temper(0.8, -1, 1.2), "coral": Temper(1.05, 1, 1.0), "momo": Temper(0.7, 1, 0.9), "haru": Temper(0.95, -1, 0.9),
    "dot": Temper(1.0, 1, 0.8),
}


def on(t, start, end, period, ease=0.4):
    """1 from start + ease to end - ease, wrapping with the loop."""
    return curve(t, [(start, 0), (start + ease, 1), (end - ease, 1), (end, 0)], period)


def put(p, side, spot, amount=1.0, fingers=None, faces=(0, -1, 0)):
    """The wrist goes to a place in the room, and the hand may point somewhere."""
    p[f"spot.{side}"], p[f"reach.{side}"] = spot, amount
    p[f"elbow.{side}"] = (1, -0.6, -0.4)
    if fingers:
        p[f"aim.{side}"], p[f"fingers.{side}"], p[f"faces.{side}"] = amount, fingers, faces


def bob(p, t, beat, depth):
    """Knees give on every beat."""
    nudge(p, "move", (0, -depth * (0.5 + 0.5 * math.cos(2 * math.pi * t / beat)), 0))


# ------------------------------------------------------------ at furniture


def music(t, who):
    """Plays the keyboard: both hands run over the keys, the body rocks, one arm flies up after the last chord."""
    period, beat = 9.6, 0.6
    e = who.energy
    p = stand()
    breathe(p, t, 4.8, 0.5)
    flourish = curve(t, [(7.6, 0), (7.95, 1), (8.7, 1), (9.2, 0)], period)
    rock = wave(t, 4 * beat) * (1 - 0.6 * flourish)
    p["move"] = (0.11 * e * rock, -0.05, 0)
    bob(p, t, beat, 0.035 * who.spring)
    nudge(p, "hips", (5, 0, 3.5 * e * rock))
    nudge(p, "chest", (9 - 12 * flourish, 0, -7 * e * rock))
    look = curve(t, [(2.2, 0), (2.7, 1), (4.2, 1), (4.7, 0)], period)
    nod = math.cos(2 * math.pi * t / beat)
    nudge(p, "head", (-9 + 3 * e * nod - 9 * flourish, -9 * rock - 16 * look, -6 * e * rock + 7 * who.tilt * flourish))
    # Runs over the keys: the left hand keeps chords, the right hand has the tune.
    tune = curve(t, [(0, 0), (0.6, 0.6), (1.2, 0.1), (1.8, 0.8), (2.4, 1), (3.0, 0.5), (3.6, 0.9), (4.2, 0.2), (4.8, 0), (5.4, 0.7), (6.0, 0.3), (6.6, 1), (7.2, 0.6), (9.2, 0)], period)
    chord = curve(t, [(0, 0.3), (2.1, 0.3), (2.4, 0.9), (4.5, 0.9), (4.8, 0.1), (6.9, 0.1), (7.2, 0.5), (9.3, 0.4)], period)
    tap = lambda every, late: max(0.0, wave(t, every, late))
    down = {"left": tap(beat, 0.0), "right": tap(beat / 2, 0.2) * (1 - flourish)}
    for side, s in SIDES:
        x = 0.10 + 0.15 * chord if side == "left" else -0.07 - 0.18 * tune
        put(p, side, (x, 0.545 - 0.035 * down[side], 0.245), 1.0, (-0.15 * s, -0.35, 1), (0, -1, -0.35))
    k = flourish
    p["hand.right"] = (0.90, 0.40, 0.52)
    p["reach.right"], p["aim.right"], p["palm.right"] = 1 - k, 1 - k, -60.0
    p["pitch.right"] = -9 * tap(beat, 0.25)
    p["foot.left"] = (0.09, 0, -0.06)
    return p


def water(t, who):
    """Waters the plants from one end to the other, lets the last drops fall and is pleased with them."""
    period, e = 8.0, who.energy
    p = stand()
    breathe(p, t, 4.0)
    pour = max(on(t, 0.5, 3.3, period, 0.45), on(t, 4.0, 6.0, period, 0.45))
    sweep = curve(t, [(0.3, -1), (0.9, -1), (3.0, 1), (4.2, 1), (5.7, -0.1), (6.4, 0.0), (7.5, -1)], period)
    glad = on(t, 6.2, 7.9, period, 0.35)
    shake = wave(t, 0.22) * on(t, 5.4, 6.1, period, 0.2)
    lean(p, 0.7 * sweep)
    nudge(p, "hips", (6 * pour, 7 * sweep, 0))
    nudge(p, "chest", (5 + 6 * pour - 9 * glad, 9 * sweep, 0))
    nudge(p, "head", (-6 - 3 * pour - 5 * glad + 6 * math.sin(3 * math.pi * glad) * glad, 9 * sweep + 6, (5 + 8 * glad) * who.tilt))
    nudge(p, "move", (0, -0.05 * pour + 0.05 * e * glad * abs(wave(t, 0.8)), 0))
    angle = math.radians(-6 + 32 * pour - 6 * glad)
    spot = (-0.09 + 0.08 * sweep - 0.04 * glad, 0.52 + 0.045 * pour + 0.03 * glad + 0.02 * shake, 0.225)
    put(p, "right", spot, 1.0, (0.12 * sweep, -math.sin(angle), math.cos(angle)), (1, 0, 0))
    p["elbow.right"] = (1, -0.5, -0.5)
    raised(p, "left", (0.20, -0.66, 0.24), 1.0, palm=30.0, elbow=(1, 0, -0.35), lift=0)
    raised(p, "left", (0.88, 0.02, 0.56), glad * min(1.0, e), palm=-80.0, elbow=(1, -0.7, -0.3), lift=0.08)
    return p


def workout(t, who):
    """Runs on the treadmill. Wipes the brow once and keeps going."""
    seconds, e = 12 * WALK, who.energy
    p = trot(t, bounce=0.06 + 0.03 * who.spring, lift=0.30, hunch=1, bend=4, head=-12, roll=4 * e, yaw=10, counter=17 * e,
             front=(0.24, -0.34, 0.76), back=(0.62, -0.62, -0.40), elbow=(1, -0.2, -0.7))
    wipe = on(t, 1.8, 3.4, seconds, 0.35)
    rub = wave(t, 0.5)
    raised(p, "right", (-0.10 + 0.22 * rub, 0.66, 0.92), wipe, palm=-20.0, elbow=(1, 0.2, 0.2), lift=0.1)
    tired = on(t, 0.9, 3.4, seconds, 0.7)
    nudge(p, "head", (5 * tired - 11 * wipe, 0, 9 * wipe * who.tilt))
    nudge(p, "chest", (4 * tired, 0, 0))
    proud = on(t, 3.5, 4.7, seconds, 0.3)
    nudge(p, "head", (-6 * proud, 0, 0))
    return p


def pet(t, who):
    """Crouches down and strokes the cat from head to back, then scratches its chin."""
    period, e = 8.0, who.energy
    p = stand()
    breathe(p, t, 4.0)
    drift(p, t, 8.0, 0.7)
    scratch = on(t, 4.7, 7.0, period, 0.35)
    stroke = curve(t, [(0.2, 0), (1.2, 1), (1.55, 0), (2.55, 1), (2.9, 0), (3.9, 1), (4.4, 0), (7.9, 0)], period)
    lift = sum(hop(t, a, b, 1.0) for a, b in ((1.15, 1.6), (2.5, 2.95), (3.85, 4.45)))
    fond = wave(t, 2.0) * e
    p["move"] = (0, p["move"][1] - 0.46 + 0.03 * scratch * abs(wave(t, 1.15)), -0.06)
    nudge(p, "hips", (20, 0, 0))
    nudge(p, "spine", (6, 0, 0))
    nudge(p, "chest", (10 + 3 * stroke, 4 * stroke, 2 * fond))
    nudge(p, "head", (-37 - 3 * scratch, -3, (9 + 4 * scratch) * who.tilt + 3 * fond))
    for side, s in SIDES:
        p[f"foot.{side}"] = (0.16, 0, 0.05 if side == "left" else -0.10)
        p[f"pitch.{side}"] = 12.0 if side == "left" else 24.0
        p[f"knee.{side}"] = (1, 0, -0.5)
    wiggle = 0.012 * wave(t, 0.28) * scratch
    spot = (-0.03 + wiggle, 0.345 - 0.015 * stroke + 0.035 * lift, 0.245 + 0.07 * stroke)
    spot = add(spot, mul((-0.03, -0.075, -0.015), scratch))
    put(p, "right", spot, 1.0, (0.1, -0.35 + 0.5 * scratch, 1), (0, -1, -0.35) if scratch < 0.01 else (0.6 * scratch, -1 + 0.6 * scratch, -0.35))
    # The left hand comes along for the chin, and the whole body sways with delight.
    p["hand.left"] = (0.10, -0.62, 0.62)
    p["elbow.left"] = (1, -0.2, -0.4)
    put(p, "left", (0.07 - wiggle, 0.27, 0.23), scratch, (-0.1, 0.15, 1), (-0.6, -0.4, -0.35))
    happy = scratch * wave(t, 1.15) * min(e, 1.0)
    nudge(p, "spine", (0, 0, 5 * happy))
    nudge(p, "chest", (-3 * scratch, 0, 4 * happy))
    nudge(p, "head", (0, 0, 7 * happy))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, 9 * scratch))
    return p


def repair(t, who):
    """Turns the bolt, looks whether it holds, knocks on it twice and nods."""
    period, e = 8.0, who.energy
    p = stand()
    breathe(p, t, 4.0, 0.7)
    turned = curve(t, [(0.1, 0), (0.6, 1), (0.95, 0), (1.45, 1), (1.8, 0), (2.4, 1), (3.0, 1), (3.5, 0), (7.9, 0)], period)
    push = curve(t, [(0.1, 0), (0.45, 1), (0.7, 0), (0.95, 0), (1.3, 1), (1.55, 0), (1.8, 0), (2.3, 1.4), (2.9, 1), (3.1, 0)], period)
    back = curve(t, [(3.0, 0), (3.5, 1), (4.6, 1), (5.0, 0)], period)
    knock = sum(hop(t, a, a + 0.32, 1.0) for a in (5.15, 5.5))
    done = curve(t, [(5.9, 0), (6.3, 1), (7.2, 1), (7.8, 0)], period)
    away = max(back, done)
    p["move"] = (0, -0.12 - 0.04 * push + 0.09 * away, 0)
    nudge(p, "hips", (8 - 6 * away, 0, 2 * push))
    nudge(p, "chest", (11 - 14 * away, 6 * push, 3 * push))
    look = wave(t, 1.1) * back
    nod = curve(t, [(6.4, 0), (6.55, 1), (6.75, 0), (6.95, 1), (7.15, 0)], period)
    nudge(p, "head", (-10 + 5 * back - 6 * done + 9 * nod * e, -4 * push, (11 * look + 6 * done) * who.tilt))
    swing = math.radians(-22 + 62 * turned)
    thumb = (math.cos(swing), math.sin(swing), 0)
    faces = (math.sin(swing), -math.cos(swing), 0)
    grip = add(BOLT, mul(thumb, -0.12))
    spot = add(grip, (-0.05 * faces[0], -0.05 * faces[1] + 0.05 * knock, -0.075 - 0.05 * knock))
    put(p, "right", spot, 1 - away, (0, 0, 1), faces)
    p["aim.right"] = 1 - 0.6 * away
    p["hand.right"] = (0.84, -0.10 + 0.14 * done, 0.52)
    p["palm.right"] = -40.0
    put(p, "left", (0.12, 0.47, 0.235), 1 - done, (-0.5, -0.1, 1), (-0.7, -0.7, 0))
    p["hand.left"] = (0.20, -0.66, 0.24)
    p["foot.left"], p["foot.right"] = (0.10, 0, 0.12), (0.12, 0, -0.08)
    return p


def observe(t, who):
    """Bends down to the telescope, turns the knob, finds something and points to the sky."""
    period, e = 10.0, who.energy
    p = stand()
    breathe(p, t, 5.0, 0.8)
    peek = curve(t, [(0.1, 0), (0.9, 1), (5.4, 1), (6.0, 0)], period)
    wow = curve(t, [(5.6, 0), (6.1, 1), (8.6, 1), (9.2, 0)], period)
    knob = wave(t, 1.3) * peek
    p["eye"] = peek
    nudge(p, "hips", (9 * peek, 0, 0))
    nudge(p, "chest", (8 * peek - 9 * wow, 0, 0))
    glance = curve(t, [(6.0, 0), (6.4, -1), (7.2, -1), (7.7, 1), (8.6, 1), (9.2, 0)], period)
    nudge(p, "head", (-13 * peek - 14 * wow, 16 * glance, (6 * wow - 2 * peek) * who.tilt))
    nudge(p, "move", (0, 0.06 * e * abs(wave(t, 0.7)) * on(t, 6.0, 7.4, period, 0.3), 0))
    p["hand.left"] = (0.12, -0.62, -0.22)  # behind the back, like a scholar
    p["elbow.left"] = (1, 0, 0.1)
    put(p, "right", (-0.21, 0.60 + 0.012 * knob, 0.215), peek, (0.2, 0.1, 1), (0.9, -0.4 + 0.5 * knob, -0.2))
    raised(p, "right", (0.80, 0.62 + 0.04 * wave(t, 0.6), 0.46), wow, palm=-30.0, elbow=(1, -0.6, -0.1), lift=0.12)
    p["foot.left"] = (0.09, 0, 0.12)
    return p


def read(t, who):
    """Reads line by line, turns a page, is surprised by the story and laughs."""
    period, e = 10.0, who.energy
    p = stand()
    breathe(p, t, 5.0)
    drift(p, t, period, 0.8)
    lean(p, curve(t, [(0, 0.7), (4.4, 0.8), (5.2, -0.8), (9.2, -0.8), (9.8, 0.6)], period))
    line = curve(t, [(0, 9), (1.1, -9), (1.4, 9), (2.5, -9), (3.0, 0), (3.9, 9), (5.0, -9), (5.4, 0), (9.0, 0), (9.6, 9)], period)
    gasp = curve(t, [(5.3, 0), (5.6, 1), (6.4, 1), (6.9, 0)], period)
    laugh = on(t, 6.8, 8.9, period, 0.3)
    shake = wave(t, 0.3) * laugh * e
    nudge(p, "chest", (3 - 9 * gasp + 1.5 * shake, 0.3 * line, 0))
    nudge(p, "head", (2 - 11 * gasp - 5 * laugh + 2.5 * shake, line, (4 + 7 * laugh) * who.tilt))
    nudge(p, "move", (0, 0.04 * gasp + 0.012 * shake, 0))
    p["hand.left"] = (-0.12, -0.52 + 0.12 * gasp, 0.76)
    p["elbow.left"], p["palm.left"], p["wrist.left"] = (0.9, -0.8, -0.3), -96.0, (0, 0, 40)
    flip = curve(t, [(2.6, 0), (2.95, 1), (3.35, 0)], period)
    p["hand.right"] = (-0.02 - 0.16 * flip, -0.44 + 0.22 * flip, 0.74)  # at the other edge of the book
    p["elbow.right"], p["palm.right"] = (1, -0.4, -0.3), 40.0
    raised(p, "right", (0.62, 0.00, 0.70), gasp, palm=-70.0, elbow=(1, -0.6, -0.3), lift=0.05)
    raised(p, "right", (-0.16, 0.16, 0.86), laugh, palm=-20.0, elbow=(0.8, -1, -0.1), lift=0.05)
    return p


def present(t, who):
    """Points out something on the board to the left, then explains it to the others."""
    period, e = 10.0, who.energy
    p = stand()
    breathe(p, t, 5.0)
    point = max(on(t, 0.1, 3.4, period, 0.45), on(t, 6.0, 8.2, period, 0.45))
    beat = wave(t, 0.7)
    to_board = curve(t, [(0.0, 0.2), (0.5, 1), (1.7, 1), (2.2, 0.1), (5.9, 0), (6.3, 1), (7.2, 1), (7.7, 0), (9.6, 0)], period)
    talk = on(t, 3.2, 6.1, period, 0.4)
    ask = on(t, 8.0, 9.9, period, 0.4)
    lean(p, 0.8 * point - 0.5 * talk)
    nudge(p, "hips", (0, 8 * point, 0))
    nudge(p, "chest", (-4, 13 * to_board, 0))
    nudge(p, "head", (-7 + 2.5 * beat * e * (talk + ask) - 3 * ask, 34 * to_board - 8 * point * (1 - to_board), (4 * talk + 8 * ask) * who.tilt))
    bob(p, t, 0.7, 0.03 * who.spring * talk)
    tap = max(0.0, beat) * point
    raised(p, "left", (0.98 + 0.03 * tap, 0.22 + 0.10 * curve(t, [(0.5, 0), (1.5, 1), (2.6, 0), (6.4, 0), (7.4, 1), (8.2, 0)], period), 0.20), point, palm=-30.0, elbow=(0.6, -1, -0.3), lift=0.1)
    raised(p, "right", (0.18, -0.64, 0.26), 1 - max(talk, ask), palm=30.0, elbow=(1, 0, -0.35), lift=0)
    for side, s in SIDES:
        raised(p, side, (0.72 + 0.08 * s * beat * e, -0.10 + 0.09 * e * s * beat, 0.66), talk, palm=-75.0, elbow=(1, -0.6, -0.4), lift=0.05)
        raised(p, side, (0.94, -0.02, 0.50), ask, palm=-95.0, elbow=(1, -0.8, -0.3), lift=0.05)
        nudge(p, f"shoulder.{side}", (0, 0, -8 * ask))
    return p


# ---------------------------------------------------------------- anywhere


def stretch(t, who):
    """Reaches for the ceiling on tiptoe, bends to both sides and shakes it off."""
    period = 6.0
    p = stand()
    breathe(p, t, 3.0)
    wind = curve(t, [(0.1, 0), (0.5, 1), (0.95, 0)], period)
    up = curve(t, [(0.5, 0), (1.2, 1), (4.0, 1), (4.5, 0)], period)
    toes = curve(t, [(0.8, 0), (1.25, 1), (1.8, 1), (2.1, 0)], period)
    side_bend = curve(t, [(1.8, 0), (2.3, 1), (2.8, 1), (3.35, -1), (3.85, -1), (4.3, 0)], period) * who.tilt
    drop = curve(t, [(4.2, 0), (4.6, 1), (5.2, 0)], period)
    shake = wave(t, 0.26) * on(t, 4.5, 5.6, period, 0.25)
    nudge(p, "move", (0.10 * side_bend, -0.09 * wind + 0.09 * toes - 0.10 * drop, 0))
    nudge(p, "hips", (0, 0, 4 * side_bend))
    nudge(p, "spine", (0, 0, -8 * side_bend))
    nudge(p, "chest", (8 * wind - 12 * toes - 2 * up + 7 * drop, 5 * shake, -13 * side_bend))
    nudge(p, "head", (6 * wind - 14 * toes - 5 * up + 4 * drop - 4, 0, -5 * side_bend + 6 * shake))
    for side, s in SIDES:
        raised(p, side, (0.80 + 0.12 * s * side_bend, 0.60 - 0.12 * s * side_bend, 0.22), up, palm=-50.0, elbow=(1, -0.3, -0.4), lift=0.25)
        nudge(p, f"shoulder.{side}", (0, 0, -14 * toes + 6 * drop))
        nudge(p, f"hand.{side}", (0.10 * abs(shake), 0.08 * shake * s, 0.04 * shake))
        p[f"pitch.{side}"] += 26 * toes
    return p


def yawn(t, who):
    """A big yawn behind the hand, one arm up, then a rub of the eye."""
    period = 5.0
    p = stand()
    breathe(p, t, 5.0, 1.4)
    big = curve(t, [(0.2, 0), (1.1, 1), (2.1, 1), (2.7, 0)], period)
    rub = on(t, 2.6, 4.4, period, 0.35)
    circle = wave(t, 0.36) * rub
    nudge(p, "chest", (-10 * big + 6 * rub, 0, 4 * big * who.tilt))
    nudge(p, "head", (-15 * big + 7 * rub - 4, 0, (7 * big + 9 * rub) * who.tilt + 2 * circle))
    nudge(p, "move", (0, 0.05 * big - 0.07 * rub, 0))
    raised(p, "right", (-0.22, 0.24, 0.98), big, palm=-10.0, elbow=(1, -0.5, -0.1), lift=0.1)
    raised(p, "left", (0.92, 0.58, 0.20), big, palm=-40.0, elbow=(1, -0.4, -0.4), lift=0.25)
    raised(p, "right", (0.08 + 0.05 * circle, 0.46, 0.96), rub, palm=10.0, elbow=(1, -0.3, 0), lift=0.05)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -12 * big + 5 * rub))
        p[f"pitch.{side}"] += 14 * big
    return p


# ------------------------------------------------------------ table tennis

STROKE = 1.2  # seconds from one hit to the next of the same player; the other one hits halfway
LEG = 0.222  # metres, about right for everybody
# For every stroke of the loop: forehand or backhand, where the player stands (x), and how high the ball is hit.
RALLY = (("fore", -0.05, 0.50), ("back", 0.0, 0.49), ("fore", -0.10, 0.52), ("fore", -0.10, 0.49), ("back", 0.09, 0.50), ("back", 0.09, 0.52), ("fore", 0.0, 0.60), ("back", 0.0, 0.49))
SWING = {
    # wrist before, at and after the hit from the middle of the body; where the fingers and the palm point at the hit
    "fore": ((-0.30, -0.07, -0.02), (-0.235, 0.0, 0.17), (-0.08, 0.05, 0.225), (-0.72, 0.15, 0.62), (0.62, 0.05, 0.78)),
    "back": ((0.08, -0.05, 0.13), (-0.03, 0.0, 0.215), (-0.20, 0.07, 0.17), (0.55, 0.25, 0.75), (0.80, 0.0, -0.60)),
}
READY = (-0.13, 0.47, 0.19)


def bat_at(stroke):
    """The middle of the bat at a hit, in metres from the spot where the player belongs."""
    kind, x, height = RALLY[stroke]
    _, hit, _, fingers, palm = SWING[kind]
    return add(add((x + hit[0], height, hit[2]), mul(fingers, 0.17 / math.hypot(*fingers))), mul(palm, 0.05 / math.hypot(*palm)))


def pingpong(t, who):
    """A rally: small steps to the ball, forehand and backhand, and a hop for the high one."""
    period, e = STROKE * len(RALLY), who.energy
    p = stand()
    breathe(p, t, 4.8, 0.5)
    wrist, fingers, palm, place, twist = [], [], [], [], []
    for i, (kind, x, height) in enumerate(RALLY):
        at, s = STROKE * i, 1 if kind == "fore" else -1
        before, hit, after, point, face = SWING[kind]
        base = (0, height, 0)
        if height > 0.55:
            after = (after[0], -0.05, after[2])  # downwards, and clear of the chin
        wrist += [(at - 0.24, add(base, before)), (at, add(base, hit)), (at + 0.17, add(base, after)), (at + 0.56, READY)]
        fingers += [(at - 0.24, point), (at + 0.08, point), (at + 0.56, (-0.1, 0.35, 1))]
        palm += [(at - 0.24, face), (at + 0.08, face), (at + 0.56, (1, 0, 0.1))]
        place += [(at - 0.57, x), (at + 0.36, x)]
        twist += [(at - 0.24, -22.0 * s), (at + 0.17, 17.0 * s), (at + 0.56, 0.0)]
        smash = 1.6 if height > 0.55 else 0.0
        step = hop(t, at + 0.34, at + 0.62, 1.0)  # both feet leave the floor for the next ball
        leap = hop(t, at - 0.16, at + 0.20, 1.0) * smash
        nudge(p, "move", (0, 0.11 * step * who.spring + 0.22 * leap, 0))
        for side, sign in SIDES:
            nudge(p, f"foot.{side}", (0, 0.13 * step * who.spring + 0.22 * leap, 0))
            p[f"pitch.{side}"] += 12 * step + 14 * leap
    x, turn = curve(t, place, period), curve(t, twist, period)
    stance = 0.17
    p["go"] = (x / LEG, 0, 0)
    nudge(p, "move", (0, -0.24, -0.05))
    for side, s in SIDES:
        nudge(p, f"foot.{side}", (stance, 0, 0.05 * s))
    other = 0.5 + 0.5 * math.cos(2 * math.pi * t / STROKE)  # 1 at the own hit, 0 at that of the other player
    nudge(p, "hips", (8, 0.35 * turn, 0))
    nudge(p, "chest", (7, 0.65 * turn * (0.7 + 0.3 * e), 0.15 * turn))
    nudge(p, "head", (-24 - 3 * (1 - other), -0.75 * turn, (4 * who.tilt) * (1 - other) - 0.12 * turn))
    put(p, "right", curve(t, wrist, period), 1.0, curve(t, fingers, period), curve(t, palm, period))
    p["hand.left"] = (0.62 + 0.010 * turn, -0.22 - 0.006 * turn, 0.50)
    p["elbow.left"], p["palm.left"] = (1, -0.5, -0.5), -20.0
    return p


ROUND = 4.8  # one game of rock, paper, scissors; the second player starts one round later


def rps(t, who):
    """Rock, paper, scissors: wins the first round and loses the second.

    Three swings of the fist and the throw. The other player runs the same clip one
    round later, so that one cheers while the other droops.
    """
    e = who.energy
    won, now = t < ROUND, t % ROUND
    p = stand()
    breathe(p, t, 2.4, 0.6)
    ready = curve(now, [(0.0, 0), (0.35, 1), (2.9, 1), (3.25, 0)])
    throw = curve(now, [(1.92, 0), (2.06, 1), (2.85, 1), (3.2, 0)])
    fist = sum(curve(now, [(a, 0), (a + 0.26, 1), (a + 0.46, 0)]) for a in (0.42, 0.92, 1.42))
    cock = curve(now, [(1.72, 0), (1.92, 1), (2.06, 0)])
    tense = curve(now, [(2.1, 0), (2.25, 1), (2.75, 1), (2.95, 0)])
    nudge(p, "move", (0, -0.09 * ready + 0.10 * fist - 0.07 * throw, 0.05 * throw))
    nudge(p, "hips", (5 * ready, 0, 0))
    nudge(p, "chest", (5 * throw - 5 * cock, 9 * ready * (1 - throw) - 12 * cock + 15 * throw, 0))
    nudge(p, "head", (-11 - 5 * tense - 3 * fist, -7 * throw, 4 * who.tilt * tense))
    # The fist swings beside the body in front, then shoots to the other player.
    raised(p, "right", (0.62, -0.42 + 0.92 * fist + 0.80 * cock, 0.56), ready * (1 - throw), palm=0.0, elbow=(1, -0.4, -0.5), lift=0)
    raised(p, "right", (0.20, 0.20, 0.96), throw, palm=-40.0, elbow=(1, -0.3, -0.2), lift=0)
    raised(p, "left", (0.16, -0.66, 0.24), ready, palm=30.0, elbow=(1, 0, -0.35), lift=0)
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 9 * fist

    if won:
        k = curve(now, [(2.85, 0), (3.15, 1), (4.35, 1), (4.75, 0)])
        air = hop(now, 3.02, 3.42, 1.0) + hop(now, 3.48, 3.88, 0.8)
        pump = 0.5 + 0.5 * wave(now - 3.0, 0.46)
        raised(p, "right", (0.66, 0.50 + 0.18 * pump, 0.44), k, palm=-50.0, elbow=(1, -0.5, -0.2), lift=0.1)
        raised(p, "left", (0.80, 0.10 + 0.30 * pump * e, 0.44), k, palm=-50.0, elbow=(1, -0.6, -0.3), lift=0)
        nudge(p, "move", (0, 0.40 * air * who.spring, 0))
        nudge(p, "chest", (-6 * k, 0, 0))
        nudge(p, "head", (-4 * k, 0, 9 * k * who.tilt))
        for side, _ in SIDES:
            nudge(p, f"foot.{side}", (0.05 * k, 0.36 * air * who.spring, 0))
            p[f"pitch.{side}"] += 22 * air
    else:
        k = curve(now, [(2.8, 0), (3.15, 1), (4.2, 1), (4.75, 0)])
        shake = wave(now - 3.2, 0.62) * k
        nudge(p, "move", (0, -0.24 * k, -0.06 * k))
        nudge(p, "hips", (10 * k, 0, 0))
        nudge(p, "spine", (12 * k, 0, 2 * shake))
        nudge(p, "chest", (12 * k, 0, 0))
        nudge(p, "head", (-13 * k, 11 * shake, 11 * k * who.tilt))
        for side, s in SIDES:
            # The arms dangle, and swing a little with the head.
            raised(p, side, (0.30 + 0.08 * s * shake, -0.66, 0.62), k, palm=0.0, elbow=(1, -0.2, -0.6), lift=0)
            nudge(p, f"shoulder.{side}", (0, 0, -12 * k))
            nudge(p, f"foot.{side}", (0.03 * k, 0, 0))
    return p


# -------------------------------------------------------- everybody together


def exercise(t, who):
    """Morning gymnastics in four parts of 4 s, the same for everybody, so that a row moves as one."""
    beat = 0.5
    p = stand()
    part = lambda n: curve(t, [(4 * n, 0), (4 * n + 0.25, 1), (4 * n + 3.75, 1), (4 * n + 4, 0)])
    reach, bends, squats, jacks = (part(n) for n in range(4))
    nudge(p, "move", (0, -0.04, 0))
    nudge(p, "head", (-8, 0, 0))

    # Arms forward, up, out and down, twice; the heels leave the floor when the arms are up.
    ring = curve(t % 2.0, [(0, (0.10, -0.80, 0.30)), (0.45, (0.30, -0.02, 0.88)), (0.95, (0.62, 0.72, 0.30)), (1.45, (0.98, 0.02, 0.18)), (2.0, (0.10, -0.80, 0.30))])
    up = pulse_at(t % 2.0, 0.95, 0.45)
    # Side bends: one hand on the hip, the other arm over the head, twice to each side.
    side_of = curve(t, [(4.0, 0), (4.4, 1), (5.7, 1), (6.3, -1), (7.6, -1), (8.0, 0)])
    dip = (0.75 + 0.25 * math.cos(2 * math.pi * t / (2 * beat))) * side_of * bends
    # Knees bend on every second beat with the arms stretched to the front.
    down = (0.5 - 0.5 * math.cos(2 * math.pi * t / (2 * beat))) * squats
    # Jumping jacks: feet and arms out, feet and arms in, a hop for each.
    out = (0.5 - 0.5 * math.cos(2 * math.pi * t / (2 * beat))) * jacks
    hopping = sum(hop(t, 12.0 + beat * n + 0.06, 12.0 + beat * n + 0.44, 1.0) for n in range(8))

    for side, s in SIDES:
        raised(p, side, ring, reach, palm=-50.0, elbow=(1, -0.5, -0.3), lift=0)
        over = max(0.0, -s * dip)  # the arm on the far side of the bend goes over
        rest = max(0.0, s * dip)
        raised(p, side, (0.72, 0.66, 0.34), over, palm=-30.0, elbow=(1, -0.3, -0.2), lift=0.2)
        raised(p, side, (0.18, -0.62, 0.22), rest, palm=30.0, elbow=(1, 0, -0.35), lift=0)
        raised(p, side, (0.24 + 0.10 * down, -0.52 + 0.52 * down, 0.50 + 0.38 * down), squats, palm=-10.0, elbow=(1, -0.3, -0.3), lift=0)
        raised(p, side, (0.56 + 0.30 * out, -0.66 + 1.24 * out, 0.26 + 0.10 * out), jacks, palm=-50.0, elbow=(1, -0.4, -0.3), lift=0)
        nudge(p, f"foot.{side}", (0.10 * (bends + squats) + 0.34 * out, 0.16 * hopping, 0))
        p[f"pitch.{side}"] += 20 * up * reach + 12 * hopping
        nudge(p, f"shoulder.{side}", (0, 0, -8 * up * reach - 10 * over - 6 * out))
    nudge(p, "move", (0.10 * dip, 0.06 * up * reach - 0.30 * down - 0.05 * out + (0.16 + 0.05 * who.spring) * hopping, -0.06 * down))
    nudge(p, "hips", (10 * down, 0, -5 * dip))
    nudge(p, "spine", (0, 0, 7 * dip))
    nudge(p, "chest", (-7 * up * reach + 4 * down, 0, 12 * dip))
    nudge(p, "head", (-6 * up * reach - 9 * down - 3 * out, 0, 5 * dip + 2 * who.tilt * out))
    return p


def pulse_at(t, at, width):
    return curve(t, [(at - width, 0), (at, 1), (at + width, 0)])


# --------------------------------------------------------------- on the sofa


def phone(t, who):
    """Scrolls with the thumb of the other hand, laughs at something and kicks the legs."""
    period, e = 10.0, who.energy
    laugh = on(t, 4.2, 7.0, period, 0.35)
    p = on_sofa(t, 0.8 * laugh * e)
    drift(p, t, period, 0.6)
    look = on(t, 7.6, 9.4, period, 0.35)
    shake = wave(t, 0.3) * laugh * e
    nudge(p, "chest", (4 - 7 * laugh + 1.5 * shake, 0, 0))
    nudge(p, "head", (5 - 13 * laugh - 7 * look + 3 * shake, 18 * look * who.tilt, (4 + 8 * laugh) * who.tilt))
    p["hand.right"] = (-0.12, -0.22 + 0.05 * laugh - 0.10 * look, 0.86)
    p["elbow.right"] = (1, -0.6, -0.4)
    p["aim.right"], p["fingers.right"], p["faces.right"] = 1.0, (0.15, 1, 0.45), (0.1, 0.45, -1)
    swipe = sum(curve(t, [(at - 0.18, 0), (at, 1), (at + 0.3, 0)], period) for at in (0.6, 1.3, 2.0, 2.9, 3.6, 9.6))
    p["hand.left"] = (-0.10 + 0.10 * swipe, -0.20 + 0.16 * swipe, 0.84)
    p["elbow.left"], p["palm.left"] = (1, -0.6, -0.3), 10.0
    raised(p, "left", (0.62, -0.12, 0.66), laugh, palm=-60.0, elbow=(1, -0.6, -0.3), lift=0.05)
    raised(p, "left", (0.16, -0.78, 0.40), look, palm=0.0, elbow=(1, 0, -0.8), lift=0)
    return p


def snack(t, who):
    """Takes two bites, chews with full cheeks and wiggles because it is so good."""
    period, e = 10.0, who.energy
    joy = max(on(t, 2.4, 4.6, period, 0.4), on(t, 6.8, 9.4, period, 0.4))
    p = on_sofa(t, joy * e)
    bite = sum(curve(t, [(at - 0.6, 0), (at, 1), (at + 0.35, 1), (at + 0.9, 0)], period) for at in (1.4, 5.8))
    chew = wave(t, 0.34) * joy
    wiggle = wave(t, 0.68) * joy * e
    p["cup"], p["tip"] = 1.0, 14 * bite
    p["hand.right"] = gesture((0.02, -0.34, 0.80), (-0.16, 0.36, 1.02), bite, 0.0)
    p["elbow.right"] = (1, -0.7, -0.2)
    nudge(p, "chest", (3 * bite - 3 * joy, 0, 4 * wiggle))
    nudge(p, "head", (6 * bite - 8 * joy + 2.2 * chew, 0, 6 * wiggle + 3 * who.tilt))
    raised(p, "left", (0.10, 0.12, 0.92), joy * (0.5 + 0.5 * (who.tilt > 0)), palm=-20.0, elbow=(1, -0.6, -0.1), lift=0.1)
    return p


# ---------------------------------------------------------------- all hands in

HUDDLE = 0.52  # metres from the feet to the middle of the ring


def huddle(t, who):
    """A ring of people, all right hands in the middle: one, two, three, and up in the air."""
    e = who.energy
    p = stand()
    breathe(p, t, 2.4, 0.6)
    k = curve(t, [(0.05, 0), (0.55, 1), (2.45, 1), (2.75, 0)])
    dip = sum(curve(t, [(a, 0), (a + 0.24, 1), (a + 0.48, 0)]) for a in (0.75, 1.25, 1.75))
    deep = curve(t, [(2.2, 0), (2.5, 1), (2.7, 0)])
    air = hop(t, 2.62, 3.16, 1.0)
    up = curve(t, [(2.5, 0), (2.8, 1), (4.1, 1), (4.7, 0)])
    land = pulse_at(t, 3.24, 0.14)
    shake = wave(t - 3.2, 0.36) * curve(t, [(3.2, 0), (3.4, 1), (3.9, 1), (4.2, 0)])
    nudge(p, "move", (0, -0.05 * k - 0.10 * dip - 0.20 * deep - 0.12 * land + 0.74 * air * who.spring, 0.04 * k))
    nudge(p, "hips", (7 * k + 4 * deep, 0, 0))
    nudge(p, "chest", (9 * k + 3 * dip - 8 * up, 13 * k, 3 * shake * e))
    nudge(p, "head", (-20 * k - 4 * dip - 7 * up, -8 * k, 4 * who.tilt * k + 4 * shake))
    # The hands lie on each other in the middle, 0.50 to 0.58 high for every body. Afterwards one
    # arm points up over the middle and the other out of the ring: beside the big heads nobody sees them.
    put(p, "right", (-0.01, 0.55 - 0.07 * dip - 0.05 * deep, HUDDLE - 0.17), k, (0.25, 0.1, 1), (0, -1, 0.1))
    raised(p, "left", (0.20, -0.62, 0.20), k, palm=30.0, elbow=(1, 0, -0.35), lift=0)
    raised(p, "right", (0.46, 0.44 + 0.14 * shake, 0.90), up, palm=-50.0, elbow=(1, -0.5, -0.2), lift=0.1)
    raised(p, "left", (0.98, 0.34 + 0.16 * shake * e, 0.12), up, palm=-50.0, elbow=(1, -0.6, -0.3), lift=0)
    for side, s in SIDES:
        nudge(p, f"foot.{side}", (0.05 * k, 0.66 * air * who.spring, -0.14 * air if s > 0 else 0))
        p[f"pitch.{side}"] += 26 * air
    return p


# ------------------------------------------------------------- a group photo

# (right hand, left hand, chest pitch/yaw/roll, head pitch/yaw/roll) of each pose. Hands are
# relative to the shoulders like in raised(); all of them stay clear of the face.
POSES = {
    "peace": ((0.80, 0.40, 0.52), (0.16, -0.66, 0.24), (-3, 8, 5), (-8, -4, 12)),
    "cheeks": ((0.42, 0.22, 0.72), (0.42, 0.22, 0.72), (0, 0, 0), (-10, 0, 13)),
    "wide": ((0.95, 0.42, 0.26), (0.95, 0.42, 0.26), (-7, 0, 0), (-10, 0, 6)),
    "flex": ((0.84, 0.30, 0.10), (0.84, 0.30, 0.10), (-6, 0, 4), (-9, 8, -5)),
    "salute": ((0.66, 0.52, 0.52), (0.40, -0.82, 0.05), (-4, 0, 0), (-9, 0, -6)),
    "heart": ((0.42, 0.88, 0.30), (0.42, 0.88, 0.30), (-4, 0, 0), (-10, 0, 9)),
    "cool": ((-0.30, -0.26, 0.74), (-0.30, -0.34, 0.66), (-6, 14, 0), (-8, -10, 9)),
    "point": ((0.40, 0.10, 0.95), (0.16, -0.66, 0.24), (2, 14, -4), (-9, -10, 9)),
    "tada": ((0.92, 0.30, 0.42), (0.22, -0.60, 0.34), (-5, -10, 7), (-9, 8, 11)),
    "shy": ((-0.20, -0.52, 0.72), (-0.20, -0.52, 0.72), (3, 8, 0), (-12, -8, 14)),
}
# The first picture, and the second one, which is taken in the air.
PICTURES = {
    "sora": ("peace", "wide"), "ari": ("cool", "heart"), "noah": ("shy", "cheeks"), "rin": ("point", "flex"), "yuna": ("cheeks", "heart"),
    "kai": ("flex", "wide"), "echo": ("salute", "tada"), "index": ("cheeks", "wide"), "min": ("peace", "heart"), "orbit": ("salute", "wide"),
    "jin": ("tada", "peace"), "muse": ("tada", "heart"), "bolt": ("flex", "point"), "patch": ("cool", "flex"), "pip": ("wide", "peace"),
    "mori": ("peace", "wide"), "coral": ("cheeks", "peace"), "momo": ("shy", "heart"), "haru": ("point", "cheeks"), "dot": ("salute", "wide"),
}
FLASHES = (2.4, 6.0)  # the camera goes off at these seconds


def photo(t, who, pictures=("peace", "wide")):
    """Poses for a group photo, shuffles about, and jumps for the second one."""
    e = who.energy
    p = stand()
    breathe(p, t, 4.0, 0.7)
    holds = (curve(t, [(1.35, 0), (1.75, 1), (3.0, 1), (3.5, 0)], 8.0), curve(t, [(5.5, 0), (5.85, 1), (6.9, 1), (7.4, 0)], 8.0))
    fuss = curve(t, [(0.1, 0), (0.5, 1), (1.1, 1), (1.5, 0)], 8.0)  # is the hair all right?
    look = curve(t, [(3.4, 0), (3.8, 1), (4.5, 1), (4.9, 0)], 8.0)  # how was it?
    shuffle = wave(t, 0.5) * max(fuss, look)
    crouch = pulse_at(t, 5.5, 0.32) + pulse_at(t, 6.5, 0.22)
    air = hop(t, 5.66, 6.34, 1.0)
    laugh = wave(t, 0.3) * curve(t, [(6.5, 0), (6.7, 1), (7.1, 1), (7.4, 0)], 8.0)
    lean(p, who.tilt * (0.5 * fuss - 0.7 * look))
    nudge(p, "move", (0, -0.05 - 0.15 * crouch + 0.40 * air * who.spring, 0))
    nudge(p, "head", (-8 - 4 * look, 16 * who.tilt * look, 3 * shuffle))
    nudge(p, "chest", (1.5 * laugh, 0, 1.5 * shuffle * e))
    raised(p, "right", (0.62, 0.52, 0.52), fuss, palm=-40.0, elbow=(1, -0.5, -0.1), lift=0.1)
    for picture, k in zip(pictures, holds):
        right, left, chest, head = POSES[picture]
        nudge(p, "chest", mul(chest, k))
        nudge(p, "head", mul(head, k * 0.9))
        for side, hand in (("right", right), ("left", left)):
            raised(p, side, hand, k, palm=30.0 if hand[1] < -0.55 else -45.0, elbow=(1, -0.5, -0.25), lift=0.1)
    for side, s in SIDES:
        nudge(p, f"foot.{side}", (0.07 * holds[0], 0.36 * air * who.spring, (0.10 * s - 0.12) * air))
        p[f"pitch.{side}"] += 24 * air + 7 * max(0.0, s * shuffle)
    return p


# -------------------------------------------------------------- the dances

DANCE = 8.0
BEAT = 0.5


def groove(t, who, depth=0.06, side=0.10):
    """What all dances share: knees on the beat, hips from side to side, chin up."""
    p = stand()
    sway = wave(t, 4 * BEAT)
    bob(p, t, BEAT, depth * who.spring)
    nudge(p, "move", (side * sway, -0.05, 0))
    nudge(p, "hips", (0, 0, 5 * who.energy * sway))
    nudge(p, "chest", (-4, 0, -6 * who.energy * sway))
    nudge(p, "head", (-8 + 3 * math.cos(2 * math.pi * t / BEAT), 0, 5 * wave(t, 4 * BEAT, 0.06)))
    for name, s in SIDES:
        p[f"pitch.{name}"] += 16 * max(0.0, -s * sway)
    return p, sway


def disco(t, who):
    """One arm points to the sky, then across; the other hand is on the hip."""
    p, sway = groove(t, who)
    second = curve(t, [(3.8, 0), (4.1, 1), (7.8, 1), (8.0, 0)], DANCE)
    high = 0.5 + 0.5 * wave(t, 2 * BEAT, 0.25)
    for side, k in (("right", 1 - second), ("left", second)):
        raised(p, side, (0.86 - 0.80 * (1 - high), 0.62 - 1.05 * (1 - high), 0.46 + 0.22 * (1 - high)), k, palm=-30.0, elbow=(1, -0.5, -0.2), lift=0.1)
        raised(p, side, (0.16, -0.66, 0.24), 1 - k, palm=30.0, elbow=(1, 0, -0.35), lift=0)
    nudge(p, "chest", (0, 10 * (2 * second - 1) * high, 0))
    return p


def bouncy(t, who):
    """Fists up beside the head, a jump on every fourth beat."""
    p, sway = groove(t, who, 0.07)
    jump = sum(hop(t, a, a + 0.36, 1.0) for a in (1.55, 3.55, 5.55, 7.55))
    for side, s in SIDES:
        pump = max(0.0, s * wave(t, 2 * BEAT))
        raised(p, side, (0.84, 0.02 + 0.40 * pump + 0.30 * jump, 0.52), 1.0, palm=-60.0, elbow=(1, -0.7, -0.2), lift=0)
        nudge(p, f"foot.{side}", (0.05, 0.42 * jump, -0.12 * jump))
        p[f"pitch.{side}"] += 22 * jump
    nudge(p, "move", (0, 0.42 * jump, 0))
    return p


def waves(t, who):
    """Both arms float from side to side like seaweed."""
    p, sway = groove(t, who, 0.04, 0.13)
    for side, s in SIDES:
        late = wave(t, 4 * BEAT, 0.08 if s > 0 else 0.16)
        raised(p, side, (0.74 + 0.22 * s * late, 0.22 + 0.26 * s * late, 0.48), 1.0, palm=-50.0 + 30 * late, elbow=(1, -0.8, -0.3), lift=0)
        p[f"wrist.{side}"] = (0, 0, 26 * wave(t, 4 * BEAT, 0.28))
    nudge(p, "chest", (0, 9 * sway, 0))
    nudge(p, "head", (0, -7 * sway, 4 * sway))
    return p


def robot(t, who):
    """Arms bent at right angles, everything moves in short steps that stop."""
    p, _ = groove(t, who, 0.03, 0.0)
    tick = lambda late: curve(t + late, [(0, -1), (0.85, -1), (1.0, 1), (1.85, 1)], 4 * BEAT)
    a, b = tick(0.0), tick(0.5)
    for side, s in SIDES:
        up = s * a
        raised(p, side, (0.66, -0.10 + 0.46 * up, 0.58), 1.0, palm=-20.0 - 40 * up, elbow=(1, -0.2 - 0.8 * max(0, up), -0.4), lift=0)
    nudge(p, "chest", (0, 13 * b, 0))
    nudge(p, "head", (0, -20 * b, 0))
    nudge(p, "hips", (0, 0, 3 * b))
    return p


def twist(t, who):
    """Knees low, hips left and right, the elbows go the other way."""
    p, _ = groove(t, who, 0.03, 0.0)
    low = 0.5 - 0.5 * math.cos(2 * math.pi * t / DANCE)
    turn = wave(t, 2 * BEAT)
    nudge(p, "move", (0, -0.16 * low, 0))
    nudge(p, "hips", (0, 15 * turn, 0))
    nudge(p, "chest", (4 * low, -27 * turn, 0))
    nudge(p, "head", (-3 * low, 10 * turn, 6 * turn))
    for side, s in SIDES:
        raised(p, side, (0.56, -0.30 + 0.10 * s * turn, 0.62 - 0.18 * s * turn), 1.0, palm=-20.0, elbow=(1, -0.1, -0.7), lift=0)
        p[f"toe.{side}"] += 10 * s * turn
        p[f"pitch.{side}"] = 10.0
    return p


def waltz(t, who):
    """An invisible partner in the arms and a soft turn of the shoulders."""
    p, sway = groove(t, who, 0.03, 0.14)
    k = curve(t, [(5.4, 0), (5.9, 1), (7.2, 1), (7.8, 0)], DANCE)
    raised(p, "left", (0.92, 0.10 + 0.05 * sway, 0.44), 1.0, palm=-50.0, elbow=(1, -0.6, -0.3), lift=0)
    raised(p, "right", (0.24, -0.12, 0.84), 1 - k, palm=-10.0, elbow=(1, 0.1, -0.2), lift=0)
    raised(p, "right", (0.94, 0.30, 0.44), k, palm=-60.0, elbow=(1, -0.6, -0.3), lift=0)
    nudge(p, "chest", (-3, 14 * sway, 0))
    nudge(p, "head", (-2, 10 * sway, 5 * sway))
    return p


def clapping(t, who):
    """Claps on two and four, first left of the head, then right."""
    p, sway = groove(t, who, 0.06, 0.12)
    apart = 0.5 + 0.5 * math.cos(2 * math.pi * t / (2 * BEAT))
    for side, s in SIDES:
        raised(p, side, (-0.36 + 0.80 * apart + 0.30 * s * sway, 0.00 + 0.10 * abs(sway), 0.84), 1.0, palm=-75.0, elbow=(1, -0.7, -0.3), lift=0)
    nudge(p, "chest", (0, 13 * sway, 0))
    nudge(p, "head", (0, 5 * sway, 5 * sway))
    return p


def wings(t, who):
    """Arms out, flapping from the shoulders, stepping from one foot to the other."""
    p, sway = groove(t, who, 0.05, 0.13)
    for side, s in SIDES:
        beat = wave(t, BEAT, 0.0 if s > 0 else 0.12)
        raised(p, side, (0.94, -0.06 + 0.32 * beat, 0.18), 1.0, palm=-20.0, elbow=(0.3, -0.6, -1), lift=0)
        nudge(p, f"foot.{side}", (0.04, 0.24 * max(0.0, -s * sway) ** 2, 0))
    nudge(p, "hips", (0, 6 * sway, 3 * sway))
    return p


def finale(p, t):
    """The end of every dance, together: down, a spin on the spot, both arms up."""
    down = pulse_at(t, 5.75, 0.3) + pulse_at(t, 7.02, 0.2)
    spin = curve(t, [(5.7, 0), (6.9, 1)])
    out = curve(t, [(5.5, 0), (5.9, 1), (6.75, 1), (7.05, 0)])
    up = curve(t, [(6.85, 0), (7.15, 1), (7.6, 1), (7.98, 0)])
    air = hop(t, 5.85, 6.75, 1.0)
    for side, s in SIDES:
        raised(p, side, (0.96, -0.06, 0.20), out, palm=-20.0, elbow=(1, -0.5, -0.4), lift=0)
        raised(p, side, (0.72, 0.68, 0.40), up, palm=-50.0, elbow=(1, -0.5, -0.2), lift=0.1)
        p[f"wrist.{side}"] = mul(p[f"wrist.{side}"], 1 - max(out, up))
        nudge(p, f"foot.{side}", (-0.05 * out, 0.34 * air, 0))
        p[f"pitch.{side}"] += 24 * air
    nudge(p, "move", (0, 0.34 * air - 0.13 * down, 0))
    nudge(p, "head", (-7 * up, 0, 0))
    p["face"] = 360.0 * spin if spin < 1 else 0.0
    return p


DANCES = {
    "sora": disco, "ari": waves, "noah": waltz, "rin": disco, "yuna": waves, "kai": bouncy, "echo": robot, "index": bouncy,
    "min": clapping, "orbit": waves, "jin": waltz, "muse": twist, "bolt": robot, "patch": twist, "pip": wings,
    "mori": bouncy, "coral": waves, "momo": clapping, "haru": disco, "dot": robot,
}

SECONDS = {
    "music": 9.6, "water": 8.0, "workout": 12 * WALK, "pet": 8.0, "repair": 8.0, "observe": 10.0, "read": 10.0, "present": 10.0,
    "stretch": 6.0, "dance": DANCE, "yawn": 5.0, "phone": 10.0, "snack": 10.0, "pingpong": STROKE * len(RALLY), "exercise": 16.0, "rps": 2 * ROUND, "photo": 8.0, "huddle": 4.8,
}
NOTES = {
    "water": {"props": ["can"]}, "repair": {"props": ["wrench"]}, "read": {"props": ["book"]}, "workout": {"speed": True},
    "phone": {"props": ["phone"], "enter": "rest_in", "exit": "rest_out"},
    "snack": {"props": ["snack"], "enter": "rest_in", "exit": "rest_out"},
    "pingpong": {"props": ["bat"]},
}
SHARED = {
    "music": music, "water": water, "workout": workout, "pet": pet, "repair": repair, "observe": observe, "read": read,
    "present": present, "stretch": stretch, "dance": lambda t, who: finale(disco(t, who), t), "yawn": yawn, "phone": phone, "snack": snack, "pingpong": pingpong, "exercise": exercise, "rps": rps, "photo": photo, "huddle": huddle,
}


def pastimes(character, who, dance, pictures):
    """Register all pastimes of one character."""
    for name, way in (SHARED | {"dance": lambda t, who: finale(dance(t, who), t), "photo": lambda t, who: photo(t, who, pictures)}).items():
        clip(f"{name}_{character}", SECONDS[name], loose=0.0, **NOTES.get(name, {}))(lambda t, at=way: at(t, who))


for _name, _way in SHARED.items():
    clip(_name, SECONDS[_name], loose=0.0, **NOTES.get(_name, {}))(lambda t, at=_way: at(t, EVEN))
for _who, _temper in TEMPER.items():
    for _name in (_who, f"{_who}-px"):
        if _name in BODIES:
            pastimes(_name, _temper, DANCES[_who], PICTURES[_who])
