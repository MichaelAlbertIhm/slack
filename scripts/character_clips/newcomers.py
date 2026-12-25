"""The own ways of Mori the frog, Coral the axolotl, Momo the sheep, Haru the painter and Dot the television.

What is missing here they take from others, see TAKES_AFTER in actions.py.
"""

from __future__ import annotations

from . import breaks, moments, quiet, social  # noqa: F401  what is registered here replaces the borrowed ways
from .motion import SIDES, curve, hop, nudge, wave
from .quiet import listens
from .signatures import (
    OPEN,
    WIDE,
    arms,
    beats,
    chats,
    cheers,
    desks,
    held,
    hooray,
    idles,
    jump,
    leap,
    raised,
    span,
    spin,
    tada,
    walks,
    wide,
)
from .social import asks, calls, during, greets, pulse, queues, waves


def face_front(p, k):
    """Drop the shared look to the side, so that the face stays in view."""
    x, y, z = p["head"]
    p["head"] = (x, y * (1 - k), z * (1 - k))


# ---------------------------------------------------------- mori: a calm frog

walks("mori", leap=0.26, gap=0.12, bounce=0.02, low=0.13, roll=2, yaw=4, counter=5, sway=0, bend=8, hunch=3, head=-13, nod=1, lift=0.36, front=(0.84, -0.08, 0.44), back=(0.66, -0.64, -0.04), elbow=(1, -0.3, -0.5), palm=-20.0)


@idles("mori")
def mori(p, t):
    """Follows a fly with the eyes and claps it between the hands; then two croaks."""
    k = span(t, 4.3, 7.5)
    face_front(p, k)
    fly = curve(t, [(4.3, 0), (4.8, -26), (5.3, 22), (5.8, -8), (6.2, 0)], 12.0)
    snap = beats(t, 6.25, rise=0.13, fall=0.7) + 0.5 * beats(t, 6.55, rise=0.3, fall=0.5)
    arms(p, k, (0.66 - 0.9 * min(snap, 1.0), -0.06, 0.70 + 0.14 * snap), (1, -0.6, -0.4), palm=-75.0)
    nudge(p, "head", (-8 * k + 8 * snap, fly * k, 0.3 * fly * k))
    nudge(p, "move", (0, -0.06 * snap, 0))
    croak = beats(t, 9.0, 9.9, rise=0.22, fall=0.32)
    crouch = span(t, 8.4, 11.0)
    nudge(p, "move", (0, -0.12 * crouch + 0.07 * croak, 0))
    nudge(p, "chest", (4 * crouch - 11 * croak, 0, 0))
    nudge(p, "head", (-6 * crouch - 5 * croak, 0, 0))
    arms(p, crouch, (0.62, -0.62, 0.34), (1, 0, -0.5), palm=0.0)


@greets("mori")
def mori_greet(p, t, k):
    """A hop, and a wide webbed hand."""
    jump(p, t, 0.10, 0.36, 0.26)
    waves(p, t, k, hand=(0.92, 0.16, 0.44), reach=0.06, period=0.55)
    nudge(p, "head", (-5 * k, 0, -7 * k))


@cheers("mori", 3.2)
def mori_cheer(p, t):
    """Two small hops and then one that only frogs can do."""
    ready = curve(t, [(0, 0), (0.12, 1), (0.95, 1), (1.15, 0)])
    for side, _ in SIDES:
        raised(p, side, (0.60, -0.56, 0.36), ready, palm=0.0, elbow=(1, 0, -0.5), lift=0)
    jump(p, t, 0.18, 0.44, 0.20)
    jump(p, t, 0.56, 0.84, 0.32)
    leap(p, t, 1.10, 1.78, 1.05, tuck=0.16)
    hooray(p, t, 1.10, 2.30, wave_by=0.08)


@desks("mori", lift=3)
def mori_desk(p, t):
    """Puffs up and croaks with a hand on the belly, then a slow, wide stretch."""
    k = span(t, 4.7, 6.9, 0.45)
    croak = beats(t, 5.5, 6.2, rise=0.2, fall=0.3)
    raised(p, "right", (-0.30, -0.42 - 0.04 * croak, 0.56 + 0.14 * croak), k, palm=0.0, elbow=(1, -0.3, -0.4), lift=0.05)
    nudge(p, "chest", (-5 * k - 8 * croak, 0, 0))
    nudge(p, "head", (-4 * croak, 8 * k, -7 * k))
    nudge(p, "move", (0, 0.05 * croak, 0))
    wide(p, t, 7.0, 9.3, hand=(0.98, 0.34, 0.40), ease=0.6)


@chats("mori", lift=3, chatter=0.6)
def mori_chat(p, t):
    """Weighs it slowly: on the one hand, on the other hand. Then a small shrug."""
    for side, at in (("right", 1.2), ("left", 4.3)):
        k = span(t, at - 0.6, at + 2.4, 0.45)
        weigh = wave(t, 1.2) * k
        raised(p, side, (0.86, -0.12 + 0.08 * weigh, 0.50), k, **OPEN)
        nudge(p, "head", (0, 0, (7 if side == "left" else -7) * k))
    done = span(t, 7.8, 10.6, 0.4)
    for side, _ in SIDES:
        raised(p, side, (0.80, 0.04, 0.44), done, lift=0.05, **OPEN)
        nudge(p, f"shoulder.{side}", (0, 0, -16 * done))
    nudge(p, "head", (-7 * done, 0, 8 * done))


@listens("mori", lift=4, swing=0.5, nods=(2.0, 6.6, 9.4))
def mori_listen(p, t):
    """Hands on the belly, a slow nod; now and then the feet paddle in the air."""
    arms(p, 1.0, (-0.42, -0.44, 0.56), (1, -0.3, -0.4), palm=0.0)
    k = span(t, 4.2, 6.4)
    raised(p, "right", (0.84, 0.10, 0.50), k, **OPEN)
    nudge(p, "head", (-4 * k, 0, -9 * k))


@asks("mori")
def mori_blocked(p, t, ask, low):
    """Hops on the spot with one arm up, then puffs the cheeks and waits, squatting."""
    calls(p, t, ask, hand=(0.94, 0.34, 0.42), reach=0.10, period=0.5)
    jump(p, t, 1.10, 1.34, 0.22)
    jump(p, t, 1.95, 2.19, 0.22)
    for side, _ in SIDES:
        raised(p, side, (0.56, -0.60, 0.40), low, palm=0.0, elbow=(1, 0, -0.5), lift=0.0)
    nudge(p, "move", (0, -0.13 * low, 0))
    nudge(p, "chest", (5 * low, 0, -4 * ask))
    nudge(p, "head", (-5 * ask - 7 * low, 9 * wave(t, 1.4) * low, 7 * ask))


@queues("mori")
def mori_wait(p, t):
    """Listens for rain: a hand held out, a look at the sky."""
    k = during(t, 1.4, 4.2)
    raised(p, "left", (0.88, -0.06, 0.52), k, **OPEN)
    nudge(p, "head", (-15 * k, 12 * k, 6 * k))
    paws = during(t, 4.8, 7.4)
    for side, s in SIDES:
        raised(p, side, (-0.42 + 0.02 * s, -0.44, 0.58), paws, palm=0.0, elbow=(1, -0.3, -0.4), lift=0.05)
    nudge(p, "move", (0, -0.05 * paws * max(0.0, wave(t, 0.65)), 0))


# ------------------------------------------------------ coral: a curious mind

walks("coral", roll=4, yaw=15, counter=21, bounce=0.08, bend=8, hunch=4, head=-15, toe=0, front=(0.30, -0.30, 0.78), back=(0.60, -0.58, -0.44), elbow=(1, -0.1, -0.8))


@idles("coral")
def coral(p, t):
    """Strokes the chin, has an idea and holds up a finger; later polishes the goggles."""
    face_front(p, span(t, 4.2, 7.9))
    think = span(t, 4.2, 6.1)
    raised(p, "right", (-0.16, 0.06, 0.88), think, palm=-20.0, elbow=(0.9, -1, -0.1), lift=0.05)
    raised(p, "left", (-0.24, -0.46, 0.62), think, palm=0.0, elbow=(1, -0.3, -0.4), lift=0.05)
    nudge(p, "head", (3 * think, -10 * think, 9 * think + 2 * wave(t, 0.7) * think))
    idea = span(t, 5.9, 7.9, 0.3)
    raised(p, "right", (0.88, 0.60, 0.44), idea, palm=-40.0, elbow=(1, -0.6, -0.2), lift=0.12)
    nudge(p, "head", (-12 * idea, 6 * idea, -5 * idea))
    nudge(p, "move", (0, hop(t, 6.0, 6.24, 0.20), 0))
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0, hop(t, 6.0, 6.24, 0.20), 0))
    rub = span(t, 9.0, 11.2)
    circle = wave(t, 0.4) * rub
    raised(p, "left", (0.04, -0.20, 0.84), rub, palm=-60.0, elbow=(1, -0.5, -0.3), lift=0.05)
    raised(p, "right", (-0.04 + 0.12 * circle, -0.10, 0.88), rub, palm=-20.0, elbow=(1, -0.5, -0.3), lift=0.05)
    nudge(p, "head", (4 * rub, 0, -6 * rub))


@greets("coral")
def coral_greet(p, t, k):
    """Both hands at once, and the gills shake along."""
    for side, phase in (("left", 0.0), ("right", 0.5)):
        swing = wave(t, 0.34, phase) * k
        raised(p, side, (0.90 + 0.08 * swing, 0.18 + 0.05 * swing, 0.48), k, palm=-80.0, elbow=(1, -0.6, -0.3))
    nudge(p, "head", (-6 * k, 0, 7 * wave(t, 0.68) * k))


@cheers("coral", 3.2)
def coral_cheer(p, t):
    """Eureka! A leap, then a dance on the spot with both fists."""
    leap(p, t, 0.32, 0.86, 0.80)
    hooray(p, t, 0.32, 1.05)
    k = held(t, 1.35, 2.45, 0.25)
    for side, s in SIDES:
        pump = 0.5 + 0.5 * s * wave(t, 0.36)
        raised(p, side, (0.74, -0.16 + 0.40 * pump, 0.62), k, palm=-30.0, elbow=(1, -0.7, -0.3), lift=0.05)
    nudge(p, "hips", (0, 9 * wave(t, 0.36) * k, 0))
    nudge(p, "head", (-8 * k, 0, 6 * wave(t, 0.72) * k))


@desks("coral", lift=2)
def coral_desk(p, t):
    """Rubs the chin over a riddle, and then it all makes sense."""
    k = span(t, 4.7, 7.0, 0.4)
    raised(p, "right", (-0.16, 0.10, 0.86), k, palm=-20.0, elbow=(0.9, -1, -0.1), lift=0.05)
    nudge(p, "head", (3 * k, -10 * k + 4 * wave(t, 1.0) * k, 11 * k))
    out = wide(p, t, 6.9, 9.2, hand=(0.86, 0.52, 0.42), ease=0.3)
    nudge(p, "head", (0, 0, 5 * out * wave(t, 0.5)))


@chats("coral", lift=2, chatter=1.2)
def coral_chat(p, t):
    """Explains it with both hands: turns the idea around in the air, and then: boom!"""
    k = span(t, 0.3, 5.3, 0.4)
    for side, s in SIDES:
        turn = s * wave(t, 1.2) * k
        raised(p, side, (0.26 + 0.10 * turn, -0.06 + 0.26 * turn, 0.84), k, palm=0.0, elbow=(1, -0.5, -0.3), lift=0.05)
    nudge(p, "head", (0, 0, 7 * wave(t, 1.2) * k))
    boom = curve(t, [(5.4, 0), (5.7, 1.05), (5.85, 1), (7.0, 1), (7.5, 0)], 12.0)
    for side, _ in SIDES:
        raised(p, side, (0.94, 0.40, 0.44), boom, **WIDE)
    nudge(p, "chest", (-9 * boom, 0, 0))
    nudge(p, "head", (-7 * boom, 0, 0))
    point = span(t, 8.2, 11.2, 0.35)
    raised(p, "right", (0.88, 0.30 + 0.16 * beats(t, 9.0, 9.6, 10.2), 0.54), point, palm=-40.0)
    nudge(p, "head", (5 * beats(t, 9.0, 9.6, 10.2), 0, -5 * point))


@asks("coral")
def coral_blocked(p, t, ask, low):
    """Both arms go up: it did not work! Then the head sinks into the hands."""
    for side, phase in (("left", 0.0), ("right", 0.5)):
        swing = wave(t, 0.5, phase) * ask
        raised(p, side, (0.88 + 0.08 * swing, 0.40 + 0.10 * swing, 0.48), ask, palm=-80.0, elbow=(1, -0.5, -0.3))
        raised(p, side, (0.08, 0.10, 0.88), low, palm=-20.0, elbow=(1, -0.7, -0.2), lift=0.05)
    nudge(p, "head", (-8 * ask + 2 * low, 13 * wave(t, 1.0) * low, 0))
    nudge(p, "chest", (-5 * ask + 6 * low, 0, 0))


# --------------------------------------------------- momo: warm and sleepy

walks("momo", roll=6, yaw=7, counter=8, bounce=0.05, bend=3, hunch=2, head=-12, nod=2, lift=0.18, toe=0, front=(0.10, -0.50, 0.66), back=(0.34, -0.62, 0.20), elbow=(1, -0.2, -0.5), palm=20.0)


@idles("momo")
def momo(p, t):
    """Snuggles into the scarf; later nods off on the feet and wakes with a start."""
    face_front(p, span(t, 4.3, 7.2, 0.5))
    k = span(t, 4.3, 7.2, 0.5)
    sway = wave(t, 1.45) * k
    arms(p, k, (-0.18, -0.12, 0.72), (1, -0.4, -0.3), palm=-20.0)
    nudge(p, "chest", (3 * k, 0, 4 * sway))
    nudge(p, "head", (6 * k, 0, 7 * sway))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -8 * k))
    doze = curve(t, [(8.0, 0), (8.9, 0.7), (9.1, 0.5), (9.95, 1), (10.05, 1), (10.18, -0.4), (10.7, 0)], 12.0)
    start = beats(t, 10.2, rise=0.1, fall=0.5)
    nudge(p, "head", (15 * doze, 0, 9 * doze))
    nudge(p, "chest", (6 * doze - 5 * start, 0, 0))
    nudge(p, "move", (0, -0.05 * doze, 0))
    arms(p, start, (0.80, -0.30, 0.50), (1, -0.5, -0.4), palm=-60.0)


@greets("momo")
def momo_greet(p, t, k):
    """A small wave with one hand, the other holds the scarf."""
    raised(p, "left", (-0.16, -0.16, 0.70), k, palm=-20.0, elbow=(1, -0.4, -0.3), lift=0.05)
    waves(p, t, k, hand=(0.76, 0.02, 0.62), reach=0.08, period=0.46)
    nudge(p, "head", (-3 * k, 0, 11 * k))


@cheers("momo", 3.2)
def momo_cheer(p, t):
    """Cannot believe it, hands at the cheeks; then a woolly jump and little claps."""
    shy = curve(t, [(0.05, 0), (0.30, 1), (0.78, 1), (1.0, 0)])
    for side, _ in SIDES:
        raised(p, side, (0.10, 0.02, 0.86), shy, palm=-20.0, elbow=(1, -0.8, -0.2), lift=0.05)
    nudge(p, "head", (-5 * shy, 14 * wave(t, 0.36) * shy, 0))
    leap(p, t, 1.02, 1.54, 0.66)
    hooray(p, t, 1.00, 1.70)
    k = held(t, 1.90, 2.50, 0.22)
    clap = max(0.0, wave(t, 0.28)) * k
    for side, _ in SIDES:
        raised(p, side, (-0.26 + 0.46 * clap, -0.08, 0.86), k, palm=-10.0, elbow=(1, -0.5, -0.2), lift=0.05)


@chats("momo", lift=4, chatter=0.7)
def momo_chat(p, t):
    """Tells it softly with a hand on the heart, then opens both arms for a hug."""
    k = span(t, 0.4, 5.6, 0.5)
    raised(p, "left", (-0.38, -0.12, 0.68), k, palm=0.0, elbow=(1, -0.4, -0.3), lift=0.05)
    raised(p, "right", (0.78, -0.06 + 0.10 * wave(t, 1.3), 0.58), k, **OPEN)
    nudge(p, "head", (0, 0, 6 * k + 4 * wave(t, 2.6) * k))
    hug = span(t, 6.8, 10.4, 0.6)
    close = curve(t, [(8.5, 0), (9.0, 1), (9.7, 1), (10.3, 0)], 12.0)
    for side, _ in SIDES:
        raised(p, side, (0.92 - 1.20 * close, 0.02 - 0.12 * close, 0.50 + 0.22 * close), hug, palm=-40.0, elbow=(1, -0.5, -0.4), lift=0.1)
    nudge(p, "chest", (-6 * hug + 8 * close, 0, 0))
    nudge(p, "head", (-4 * hug, 0, 9 * close))


@asks("momo")
def momo_blocked(p, t, ask, low):
    """A careful hand goes up; the other holds the scarf. Then it hides the nose in it."""
    raised(p, "right", (-0.16, -0.14, 0.70), ask, palm=-20.0, elbow=(1, -0.4, -0.3), lift=0.05)
    calls(p, t, ask, hand=(0.84, 0.20, 0.54), reach=0.08, period=0.6)
    for side, _ in SIDES:
        raised(p, side, (-0.14, 0.02, 0.78), low, palm=-20.0, elbow=(1, -0.5, -0.2), lift=0.05)
        nudge(p, f"shoulder.{side}", (0, 0, -10 * low))
    nudge(p, "chest", (5 * low, 0, 4 * wave(t, 1.6) * low))
    nudge(p, "head", (4 * low - 4 * ask, 0, 7 * ask + 6 * wave(t, 1.6) * low))


# ------------------------------------------------------ haru: sees pictures

walks("haru", roll=7, yaw=12, counter=15, bounce=0.10, bend=3, hunch=0, head=-14, lift=0.30, toe=0, front=(0.50, -0.56, 0.56), back=(0.80, -0.50, -0.26), elbow=(1, -0.2, -0.6))


@idles("haru")
def haru(p, t):
    """Frames the view with both hands; later paints it into the air with big strokes."""
    face_front(p, span(t, 4.2, 6.9))
    k = span(t, 4.2, 6.9)
    turn = curve(t, [(4.6, 0), (5.1, 15), (5.7, 15), (6.2, -13), (6.8, -13), (7.2, 0)], 12.0)
    for side, s in SIDES:
        raised(p, side, (0.10, 0.02 + 0.10 * s, 0.96), k, palm=-70.0, elbow=(1, -0.6, -0.2), lift=0.05)
    nudge(p, "chest", (-3 * k, turn, 0))
    nudge(p, "head", (-3 * k, 0.3 * turn, 9 * k))
    paint = span(t, 8.0, 11.3, 0.4)
    across, up = wave(t, 1.3), wave(t, 0.65, 0.2)
    raised(p, "right", (0.44 + 0.46 * across, 0.10 + 0.22 * up, 0.74), paint, palm=-30.0, elbow=(1, -0.6, -0.3), lift=0.05)
    nudge(p, "wrist.right", (0, 0, -22 * across * paint))
    raised(p, "left", (0.16, -0.66, 0.24), paint, palm=30.0, elbow=(1, 0, -0.35), lift=0)
    nudge(p, "chest", (-3 * paint, -7 * across * paint, 0))
    nudge(p, "head", (-4 * paint, -9 * across * paint, 5 * paint))


@greets("haru")
def haru_greet(p, t, k):
    """A hand at the beret, then swept out wide."""
    sweep = curve(t, [(0.62, 0), (0.92, 1), (1.6, 1), (1.9, 0)])
    raised(p, "right", (0.62 + 0.36 * sweep, 0.62 - 0.42 * sweep, 0.56 - 0.06 * sweep), k, palm=-50.0 - 30 * sweep, elbow=(1, -0.5, -0.1))
    nudge(p, "chest", (4 * sweep, 0, -4 * sweep))
    nudge(p, "head", (6 * pulse(t, 0.95, rise=0.3, fall=0.5) - 4 * k, 0, 9 * k))


@cheers("haru", 3.2)
def haru_cheer(p, t):
    """One brush stroke across the whole sky, a jump, and there it is."""
    stroke = curve(t, [(0.10, 0), (0.30, -1), (0.85, 1), (1.0, 1), (1.2, 0)])
    k = held(t, 0.05, 0.95, 0.22)
    raised(p, "right", (0.50 - 0.42 * stroke, 0.34 + 0.20 * (1 - stroke * stroke), 0.74), k, palm=-40.0, elbow=(1, -0.5, -0.2), lift=0.05)
    nudge(p, "chest", (0, 14 * stroke, 0))
    nudge(p, "move", (0.06 * stroke, 0, 0))
    leap(p, t, 1.05, 1.58, 0.76)
    hooray(p, t, 1.05, 1.75)
    tada(p, t, 1.95, 2.60)


@desks("haru", lift=5)
def haru_desk(p, t):
    """Leans back, measures the picture with a thumb at arm's length, and dabs at the air."""
    k = span(t, 4.7, 7.1, 0.4)
    near = beats(t, 5.7, 6.4, rise=0.25, fall=0.3)
    raised(p, "right", (0.40, 0.22, 0.94 - 0.24 * near), k, palm=-70.0, elbow=(1, -0.6, -0.2), lift=0.1)
    nudge(p, "chest", (-7 * k, 0, 5 * k))
    nudge(p, "head", (-2 * k, 0, 9 * k))
    dab = span(t, 7.2, 9.3, 0.35)
    touch = beats(t, 7.8, 8.2, 8.6, rise=0.12, fall=0.2)
    raised(p, "right", (0.84, 0.16 + 0.16 * wave(t, 1.6), 0.56 + 0.14 * touch), dab, palm=-30.0)
    nudge(p, "head", (0, -8 * dab, -6 * dab))


@listens("haru", lift=6)
def haru_listen(p, t):
    """Sketches the speaker into the open hand, looks up, sketches on."""
    k = span(t, 0.8, 7.4)
    scribble = wave(t, 0.36) * k * (1 - span(t, 3.4, 5.0, 0.3))
    raised(p, "left", (-0.34, -0.34, 0.66), k, **OPEN)
    raised(p, "right", (-0.30 + 0.10 * scribble, -0.16 + 0.05 * scribble, 0.72), k, palm=0.0, elbow=(1, -0.4, -0.2), lift=0.1)
    down = k * (1 - span(t, 3.4, 5.0, 0.3))
    nudge(p, "head", (5 * down, 0, 7 * k))
    show = span(t, 8.4, 11.2, 0.4)
    raised(p, "left", (0.80, 0.22, 0.60), show, palm=-60.0)
    nudge(p, "head", (-4 * show, 0, -9 * show))


@asks("haru")
def haru_blocked(p, t, ask, low):
    """Waves the brush hand in big strokes; then an empty head, and a hand at the beret."""
    sweep = wave(t, 0.8) * ask
    raised(p, "right", (0.80 + 0.16 * sweep, 0.40 - 0.10 * abs(sweep), 0.50), ask, palm=-70.0, elbow=(1, -0.5, -0.3), lift=0.3)
    nudge(p, "wrist.right", (0, 0, 20 * sweep))
    raised(p, "left", (0.16, -0.66, 0.24), ask, palm=30.0, elbow=(1, 0, -0.35), lift=0.0)
    raised(p, "right", (0.60, 0.58, 0.56), low, palm=-50.0, elbow=(1, -0.5, -0.1))
    raised(p, "left", (-0.50, -0.30, 0.62), low, palm=0.0, elbow=(1, -0.4, -0.3), lift=0.05)
    nudge(p, "chest", (-5 * ask, 0, 6 * sweep))
    nudge(p, "head", (-6 * ask - 2 * low, 0, 5 * ask + 11 * low))


# --------------------------------------------- dot: sometimes bad reception

walks("dot", roll=3, yaw=9, counter=13, bounce=0.10, bend=2, hunch=0, head=-12, nod=5, steady=0.4, lift=0.32, toe=0, front=(0.56, -0.44, 0.62), back=(0.62, -0.66, -0.26), elbow=(1, -0.1, -0.6))


@idles("dot")
def dot(p, t):
    """The picture flickers until a knock on the side of the case helps; later looks for a better signal."""
    face_front(p, span(t, 4.2, 6.8))
    flicker = span(t, 4.2, 5.7, 0.15)
    jitter = (1 if int(t * 7.5) % 2 else -1) * flicker
    ease = curve((t * 7.5) % 1, [(0, 0), (0.45, 1), (0.6, 1), (1.0, 0)])
    nudge(p, "head", (2 * jitter * ease, 6 * jitter * ease, 8 * flicker))
    knock = beats(t, 5.75, 6.15, rise=0.14, fall=0.18)
    k = span(t, 5.2, 6.8, 0.35)
    raised(p, "right", (0.98 - 0.22 * knock, 0.46, 0.30), k, palm=-20.0, elbow=(1, -0.3, -0.3), lift=0.1)
    nudge(p, "head", (0, 0, -11 * knock))
    seek = span(t, 8.0, 11.0)
    turn = curve(t, [(8.2, 0), (8.7, -24), (9.4, -24), (9.9, 22), (10.6, 22), (11.1, 0)], 12.0)
    for side, _ in SIDES:
        raised(p, side, (0.84, 0.54, 0.30), seek, palm=-40.0, elbow=(1, -0.4, -0.3), lift=0.15)
        p[f"pitch.{side}"] += 12 * seek
    nudge(p, "head", (-8 * seek, turn, 0.3 * turn))
    nudge(p, "chest", (-3 * seek, 0.3 * turn, 0))


@greets("dot")
def dot_greet(p, t, k):
    """A wave in clear steps, like an old film."""
    step = curve(t % 0.4, [(0.0, -1), (0.08, -1), (0.20, 1), (0.28, 1), (0.40, -1)]) * curve(t, [(0.3, 0), (0.5, 1), (1.4, 1), (1.65, 0)])
    raised(p, "right", (0.90, 0.24, 0.46), k, palm=-80.0, elbow=(1, -0.5, -0.3))
    nudge(p, "wrist.right", (0, 0, 24 * step))
    nudge(p, "head", (-4 * k, 0, 8 * step))


@cheers("dot", 3.2)
def dot_cheer(p, t):
    """Once around like a station ident, and on air."""
    k = held(t, 0.15, 1.25, 0.25)
    for side, _ in SIDES:
        raised(p, side, (0.92, -0.08, 0.40), k, palm=-20.0, elbow=(1, -0.3, -0.4), lift=0.05)
    spin(p, t, 0.36, 1.06)
    leap(p, t, 0.36, 1.06, 0.60, tuck=0.04)
    hooray(p, t, 1.35, 2.35, wave_by=0.10)
    nudge(p, "head", (0, 0, 8 * wave(t, 0.6) * held(t, 1.5, 2.3)))


@desks("dot", lift=2)
def dot_desk(p, t):
    """The picture hangs; a knock on the case, and the show goes on."""
    k = span(t, 4.7, 6.9, 0.35)
    knock = beats(t, 5.6, 6.1, rise=0.14, fall=0.18)
    raised(p, "right", (0.96 - 0.20 * knock, 0.44, 0.34), k, palm=-20.0, elbow=(1, -0.3, -0.3), lift=0.1)
    nudge(p, "head", (0, 0, 9 * k - 13 * knock))
    out = wide(p, t, 6.9, 9.2, hand=(0.90, 0.46, 0.40), ease=0.35)
    nudge(p, "head", (0, 0, 7 * out * wave(t, 0.6)))


@chats("dot", lift=2)
def dot_chat(p, t):
    """The evening news: hands folded, and over to the weather map with one long arm."""
    news = span(t, 0.2, 5.2, 0.4)
    beat = beats(t, 1.2, 2.1, 3.3, 4.2)
    arms(p, news, (-0.34 + 0.24 * beat, -0.24, 0.70), (1, -0.4, -0.3), palm=0.0)
    nudge(p, "head", (5 * beat, 0, 6 * wave(t, 2.5) * news))
    chart = span(t, 5.8, 10.8, 0.5)
    down = curve(t, [(6.4, 0), (7.6, 1), (8.4, 1), (9.4, 0.1), (10.2, 0.1)], 12.0)
    raised(p, "left", (0.94, 0.40 - 0.50 * down, 0.42), chart, **WIDE)
    raised(p, "right", (-0.36, -0.34, 0.62), chart, palm=0.0, elbow=(1, -0.4, -0.3), lift=0.05)
    nudge(p, "chest", (0, 6 * chart, 5 * chart))
    nudge(p, "head", (-3 * chart + 5 * down * chart, 9 * chart, -4 * chart))


@asks("dot")
def dot_blocked(p, t, ask, low):
    """Signal lost: both arms up as aerials, turning; then the head droops and twitches."""
    for side, _ in SIDES:
        raised(p, side, (0.84, 0.52, 0.32), ask, palm=-40.0, elbow=(1, -0.4, -0.3), lift=0.15)
    nudge(p, "chest", (0, 7 * wave(t, 1.6) * ask, 0))
    nudge(p, "head", (-5 * ask, 2 * wave(t, 1.6) * ask, 7 * wave(t, 0.8) * ask))
    twitch = pulse(t, 5.4, 5.9, 6.6, rise=0.08, fall=0.14)
    nudge(p, "chest", (8 * low, 0, 0))
    nudge(p, "head", (4 * low - 5 * twitch, 0, 14 * low - 12 * twitch))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, 7 * low))
