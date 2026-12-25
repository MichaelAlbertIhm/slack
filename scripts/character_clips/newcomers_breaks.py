"""How the newcomers sit, sleep, drink, play, wait, applaud, check and hand over. See newcomers.py for the rest."""

from __future__ import annotations

from . import newcomers  # noqa: F401  their idles have to be there first
from .actions import IDLE
from .breaks import both_hands, drinks, left, on_hip, wins
from .motion import SIDES, curve, hop, nudge, wave
from .quiet import jerk, listens, naps, ticks, verdict, verdicts
from .signatures import LAP, OPEN, arms, beats, kicks, look_around, raised, rests, span
from .social import carry, claps, during, gives, pulse, queues

BELLY = {"hand": (-0.42, -0.44, 0.56), "elbow": (1, -0.3, -0.4)}


# ---------------------------------------------------------- mori: a calm frog


@rests("mori", lift=5)
def mori_rest(p, t):
    """Sits like on a lily pad, hands on the belly; a croak, a paddle of the feet."""
    arms(p, 1.0, **BELLY, palm=0.0)
    look_around(p, t, 16.0)
    croak = beats(t, 6.4, 7.1, rise=0.2, fall=0.32)
    nudge(p, "chest", (-10 * croak, 0, 0))
    nudge(p, "head", (-4 * croak, 0, 0))
    paddle = span(t, 7.8, 11.4)
    kicks(p, t, 1.3 * paddle, 0.9)
    for side, _ in SIDES:
        raised(p, side, (0.66, -0.44, 0.20), paddle, palm=0.0, elbow=(1, 0, -0.5), lift=0.05)
    nudge(p, "head", (-4 * paddle, 0, 7 * wave(t, 1.8) * paddle))


@naps("mori")
def mori_nap(p, t):
    """Hands on the belly, which goes up and down with every breath."""
    arms(p, 1.0, **BELLY, palm=0.0)
    breath = wave(t, 4.0)
    nudge(p, "chest", (4 * breath, 0, 0))
    p["head"] = (5 - 3 * breath, 0, 8)


@drinks("mori", looks=0.6)
def mori_drink(p, t, a, b):
    """Blows on it with patience, both hands around the mug."""
    both_hands(p, 1 - b)
    blow = pulse(t, 4.4, 5.4, 6.4, rise=0.25, fall=0.4)
    nudge(p, "chest", (5 * blow - 3 * a, 0, 0))
    nudge(p, "head", (4 * blow - 4 * a, 0, 6 * a))
    left(p, (0.66, -0.50, 0.30), b)


@wins("mori", sway=0.6)
def mori_win(p, t, k):
    """One enormous hop with the arms wide."""
    up = hop(t, 6.5, 7.05, 0.75)
    arms(p, k, (0.94, 0.34, 0.40), (1, -0.4, -0.3), palm=-60.0)
    nudge(p, "move", (0, up, 0))
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0.10 * up, 0.85 * up, 0))
    nudge(p, "head", (-7 * k, 0, 0))


@claps("mori", period=0.44, wide=0.85, tilt=3.0, bounce=0.05)
def mori_clap(p, t, k):
    """Big slow claps, down in the knees."""
    nudge(p, "move", (0, -0.08 * k, 0))


@gives("mori")
def mori_deliver(p, t, give, bow):
    """Down in the knees first, and up it comes."""
    nudge(p, "move", (0, -0.15 * curve(t, [(0.3, 0), (0.7, 1), (1.2, 0)]), 0))
    carry(p, y=0.10 * give)
    nudge(p, "chest", (-5 * bow, 0, 0))
    nudge(p, "head", (-9 * bow, 0, 7 * give))


@verdicts("mori", tilt=0.6)
def mori_inspect(p, t, k):
    """Looks at it from far, from near, and a croak of approval."""
    near = curve(t, [(5.9, 0), (6.3, -1), (6.7, -1), (7.1, 1), (7.5, 0.4)], 10.0) * k
    nudge(p, "chest", (5 * near, 0, 0))
    nudge(p, "head", (4 * near, 0, 6 * k))
    verdict(p, t, (0.90, 0.02, 0.54), 7.2, palm=-100.0)


# ------------------------------------------------------ coral: a curious mind


@rests("coral", lift=2)
def coral_rest(p, t):
    """Cannot stop thinking on the sofa either: counts on the fingers, and there is the answer."""
    think = span(t, 0.5, 6.4, 0.45)
    raised(p, "left", (-0.24, -0.40, 0.62), think, palm=0.0, elbow=(1, -0.3, -0.4), lift=0.05)
    tap = beats(t, 1.6, 2.5, 3.4, rise=0.14, fall=0.22)
    raised(p, "right", (-0.20 + 0.10 * tap, -0.10 + 0.14 * tap, 0.78), think, palm=-10.0, elbow=(1, -0.6, -0.2), lift=0.05)
    nudge(p, "head", (3 * tap, -7 * think, 8 * think))
    found = span(t, 7.0, 10.4, 0.35)
    raised(p, "right", (0.88, 0.50, 0.46), found, palm=-40.0)
    nudge(p, "chest", (-7 * found, 0, 0))
    nudge(p, "head", (-6 * found, 0, -6 * found))
    kicks(p, t, found, 0.6)
    arms(p, 1 - max(think, found), **LAP)


@naps("coral")
def coral_nap(p, t):
    """Talks in the sleep: one hand still explains something."""
    arms(p, 1.0, **LAP)
    k = curve(t, [(2.6, 0), (3.2, 1), (5.2, 1), (5.9, 0)], 8.0)
    raised(p, "right", (0.62, -0.18 + 0.10 * wave(t, 0.65), 0.56), k, palm=-80.0, elbow=(1, -0.6, -0.4), lift=0.05)
    p["head"] = (7 - 4 * k, 0, -13 + 4 * k)


@drinks("coral", looks=1.0)
def coral_drink(p, t, a, b):
    """Holds the mug up against the light and studies what is in it."""
    p["hand.right"] = tuple(x + (y - x) * a for x, y in zip(p["hand.right"], (0.62, 0.40, 0.72)))
    left(p, (-0.24, 0.02, 0.82), a, palm=-10.0, elbow=(0.9, -0.9, -0.1))
    on_hip(p, 1 - a)
    nudge(p, "chest", (-4 * a, 5 * a, 0))
    nudge(p, "head", (-7 * a, 0, 9 * a + 2 * wave(t, 1.4) * a))


@wins("coral", sway=1.1)
def coral_win(p, t, k):
    """Both fists pump in turn: as calculated!"""
    for side, s in SIDES:
        raised(p, side, (0.80, 0.14 + 0.30 * s * wave(t, 0.4), 0.52), k, palm=-20.0, elbow=(1, -0.6, -0.3))
    nudge(p, "move", (0, 0.05 * abs(wave(t, 0.4)) * k, 0))
    nudge(p, "head", (-6 * k, 0, 8 * wave(t, 0.8) * k))


@claps("coral", period=0.26, wide=0.8, high=0.04, tilt=8.0, bounce=0.04)
def coral_clap(p, t, k):
    """Quick, high and with the whole head."""


@gives("coral")
def coral_deliver(p, t, give, bow):
    """Careful, it is an experiment: holds it out with stretched arms and leans back."""
    nudge(p, "chest", (-9 * give, 0, 0))
    nudge(p, "head", (-4 * give + 5 * bow, 10 * give, 8 * give))
    carry(p, y=0.02 * wave(t, 0.4) * give)


@queues("coral")
def coral_wait(p, t):
    """Counts the seconds on the fingers, and looks who is coming."""
    k = during(t, 0.5, 4.4)
    tick = sum(curve(t, [(at - 0.12, 0), (at, 1), (at + 0.24, 0)], 8.0) for at in (1.2, 2.0, 2.8, 3.6))
    raised(p, "left", (-0.20, -0.20, 0.74), k, **OPEN)
    raised(p, "right", (-0.16 + 0.12 * tick, 0.04 + 0.16 * tick, 0.80), k, palm=-10.0, elbow=(1, -0.6, -0.2), lift=0.05)
    nudge(p, "head", (4 * tick, 0, 6 * k))
    look = during(t, 4.9, 7.4)
    raised(p, "right", (0.40, 0.44, 0.80), look, palm=-10.0, elbow=(1, -0.4, 0), lift=0.1)
    nudge(p, "head", (-4 * look, 18 * wave(t, 2.5, 0.1) * look, 0))


@listens("coral", lift=4)
def coral_listen(p, t):
    """Chin in the hand, then a finger up: a question!"""
    k = span(t, 0.8, 6.2)
    raised(p, "right", (-0.16, 0.04, 0.86), k, palm=-20.0, elbow=(0.9, -1, -0.1), lift=0.05)
    nudge(p, "head", (0, 0, 9 * k))
    ask = span(t, 7.2, 10.4, 0.35)
    raised(p, "right", (0.86, 0.46 + 0.06 * wave(t, 0.5), 0.48), ask, palm=-40.0)
    nudge(p, "head", (-4 * ask, 0, -6 * ask))
    nudge(p, "move", (0, 0.04 * ask, 0))


# --------------------------------------------------- momo: warm and sleepy


@rests("momo", lift=3)
def momo_rest(p, t):
    """Sinks into the cushions, pats the seat beside: sit down with me."""
    sink = 1 - span(t, 6.2, 10.6, 0.5)
    raised(p, "left", (-0.18, -0.24, 0.66), sink, palm=-20.0, elbow=(1, -0.3, -0.4), lift=0.05)
    raised(p, "right", (-0.18, -0.30, 0.64), sink, palm=-20.0, elbow=(1, -0.3, -0.4), lift=0.05)
    sway = wave(t, 3.0) * sink
    nudge(p, "chest", (2 * sink, 0, 4 * sway))
    nudge(p, "head", (0, 0, 7 * sway))
    pat = 1 - sink
    tap = beats(t, 7.3, 7.8, 8.3, rise=0.14, fall=0.18)
    raised(p, "left", (0.86, -0.36 - 0.12 * tap, 0.34), pat, palm=0.0, elbow=(1, -0.2, -0.4), lift=0.1)
    raised(p, "right", (-0.10, -0.50, 0.60), pat, palm=0.0, elbow=(1, -0.1, -0.5), lift=0.0)
    nudge(p, "chest", (0, 6 * pat, -5 * pat))
    nudge(p, "head", (-4 * pat, 13 * pat, 6 * pat))


@naps("momo")
def momo_nap(p, t):
    """The best sleeper of all: hugs the scarf, breathes deep and counts itself."""
    for side, _ in SIDES:
        raised(p, side, (-0.16, -0.10, 0.70), 1.0, palm=-20.0, elbow=(1, -0.4, -0.3), lift=0.0)
        nudge(p, f"shoulder.{side}", (0, 0, -8))
    count = jerk(t, 2.0, 5) + jerk(t, 4.0, 5) + jerk(t, 6.0, 5)
    p["head"] = (9 - count, 0, 14)
    nudge(p, "chest", (3 * wave(t, 4.0), 0, 5))


@drinks("momo", looks=0.4)
def momo_drink(p, t, a, b):
    """Warms both hands and the nose, and sighs with pleasure."""
    both_hands(p, 1 - b)
    glad = pulse(t, 5.0, 6.3, rise=0.4, fall=0.6)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -8 * a))
    nudge(p, "chest", (-4 * glad, 0, 4 * wave(t, 1.7) * a))
    nudge(p, "head", (-5 * glad, 0, 9 * wave(t, 1.7, 0.05) * a))
    left(p, (-0.16, -0.14, 0.70), b, palm=-20.0, elbow=(1, -0.4, -0.3))


@wins("momo", sway=0.6)
def momo_win(p, t, k):
    """Hands at the cheeks, a turn from side to side: me?"""
    arms(p, k, (0.10, 0.02, 0.86), (1, -0.8, -0.2), palm=-20.0)
    nudge(p, "chest", (0, 10 * wave(t, 0.7) * k, 0))
    nudge(p, "head", (-5 * k, 0, 9 * wave(t, 0.7) * k))
    nudge(p, "move", (0, hop(t, 6.6, 6.9, 0.16) + hop(t, 7.0, 7.3, 0.16), 0))


@claps("momo", period=0.36, wide=0.42, high=0.0, tilt=7.0, bounce=0.02)
def momo_clap(p, t, k):
    """Soft claps with mittens, head to one side."""
    nudge(p, "head", (0, 0, 7 * k))


@gives("momo")
def momo_deliver(p, t, give, bow):
    """Does not want to let go of it, then a warm bow."""
    hug = curve(t, [(0.0, 1), (0.6, 1), (1.1, 0), (3.2, 0), (3.8, 1)], 4.0)
    carry(p, z=-0.05 * hug)
    nudge(p, "head", (6 * bow, 0, 9 * hug))
    nudge(p, "chest", (7 * bow, 0, 0))


@verdicts("momo", tilt=1.0)
def momo_inspect(p, t, k):
    """A yawn behind the hand, blinks, and is happy with it."""
    yawn = curve(t, [(5.8, 0), (6.3, 1), (6.9, 1), (7.3, 0)], 10.0)
    raised(p, "right", (-0.20, 0.08, 0.86), yawn, palm=10.0, elbow=(1, -0.7, -0.2), lift=0.05)
    nudge(p, "chest", (-6 * yawn, 0, 0))
    nudge(p, "head", (-10 * yawn, 0, 6 * k))
    verdict(p, t, (0.84, 0.08, 0.60), 7.3, palm=-80.0)


@queues("momo", side=0.5)
def momo_wait(p, t):
    """Rubs the hands warm, then rocks on the heels with the nose in the scarf."""
    rub = during(t, 0.5, 3.4)
    for side, s in SIDES:
        raised(p, side, (-0.28, -0.20 + 0.06 * s * wave(t, 0.36), 0.76), rub, palm=-20.0, elbow=(1, -0.5, -0.3), lift=0.05)
    rock = during(t, 4.0, 7.6)
    arms(p, rock, (-0.16, -0.10, 0.72), (1, -0.4, -0.3), palm=-20.0)
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 13 * max(0.0, wave(t, 1.2)) * rock
    nudge(p, "chest", (3 * rock, 0, 3 * wave(t, 2.4) * rock))
    nudge(p, "head", (2 * rock, 0, 7 * wave(t, 2.4) * rock + 6 * rub))


@listens("momo", lift=5, nods=(2.4, 3.0))
def momo_listen(p, t):
    """The eyes nearly fall shut; a start, and very awake for a moment."""
    arms(p, 1.0, (-0.30, -0.36, 0.60), (1, -0.3, -0.4), palm=0.0)
    doze = curve(t, [(4.6, 0), (6.4, 0.8), (6.6, 0.6), (7.6, 1), (7.75, 1), (7.9, -0.4), (8.6, 0)], IDLE)
    start = beats(t, 7.95, rise=0.12, fall=0.7)
    nudge(p, "head", (11 * doze, 0, 9 * doze))
    raised(p, "left", (0.82, 0.12, 0.56), start, palm=-60.0)
    raised(p, "right", (0.82, 0.12, 0.56), start, palm=-60.0)
    nudge(p, "chest", (-7 * start, 0, 0))


# ------------------------------------------------------ haru: sees pictures


@rests("haru", lift=5)
def haru_rest(p, t):
    """Sketches on the knee, holds it out at arm's length and tips the head."""
    draw = span(t, 0.4, 5.8, 0.4)
    scribble = wave(t, 0.38) * draw * (1 - span(t, 2.6, 3.6, 0.2))
    raised(p, "left", (-0.10, -0.40, 0.64), 1.0, palm=-90.0, elbow=(0.8, -0.6, -0.5), lift=0.0)
    raised(p, "right", (-0.16 + 0.12 * scribble, -0.22 + 0.05 * scribble, 0.70), 1.0, palm=0.0, elbow=(1, -0.4, -0.2), lift=0.0)
    nudge(p, "head", (4 * draw * (1 - span(t, 2.6, 3.6, 0.2)), 0, 5 * draw))
    show = span(t, 6.4, 10.8, 0.45)
    raised(p, "left", (0.62, 0.20, 0.80), show, palm=-60.0, elbow=(1, -0.6, -0.2))
    raised(p, "right", (0.80, -0.10, 0.44), show, **OPEN)
    nudge(p, "chest", (-7 * show, 4 * show, 0))
    nudge(p, "head", (0, 9 * show, 11 * wave(t, 4.4, 0.05) * show))


@naps("haru")
def haru_nap(p, t):
    """Asleep over the sketch: the drawing hand still makes a stroke now and then."""
    arms(p, 1.0, **LAP)
    stroke = curve(t, [(3.0, 0), (3.4, 1), (4.0, -0.6), (4.6, 0)], 8.0)
    nudge(p, "hand.right", (0.16 * stroke, 0.05 * abs(stroke), 0))
    p["head"] = (9 + 2 * wave(t, 4.0), 0, 12)
    nudge(p, "chest", (0, 0, 4))


@drinks("haru", looks=0.8)
def haru_drink(p, t, a, b):
    """Stirs the air with a finger: this brown, exactly this brown."""
    on_hip(p, 1 - a)
    ring = wave(t, 0.8), wave(t, 0.8, 0.25)
    left(p, (0.76 + 0.10 * ring[0], 0.24 + 0.12 * ring[1], 0.62), a, palm=-40.0, elbow=(1, -0.6, -0.3))
    nudge(p, "chest", (0, -6 * a, 3 * a))
    nudge(p, "head", (-3 * a, -8 * a, 9 * a))


@wins("haru", sway=0.9)
def haru_win(p, t, k):
    """A bow for the audience with one arm swept wide."""
    bow = curve(t, [(6.5, 0), (6.85, 1), (7.15, 1), (7.5, 0)])
    raised(p, "right", (0.94, 0.30 - 0.24 * bow, 0.44), k, palm=-70.0)
    raised(p, "left", (-0.40, -0.16, 0.68), k, palm=0.0, elbow=(1, -0.4, -0.3), lift=0.05)
    nudge(p, "hips", (7 * bow, 0, 0))
    nudge(p, "chest", (-5 * k + 14 * bow, 0, 0))
    nudge(p, "head", (-7 * k, 0, 8 * k))


@claps("haru", period=0.34, wide=0.7, high=0.10, tilt=5.0)
def haru_clap(p, t, k):
    """Claps up beside one ear, like in the theatre."""
    nudge(p, "chest", (0, 11 * k, 0))
    nudge(p, "head", (0, -6 * k, 8 * k))


@gives("haru")
def haru_deliver(p, t, give, bow):
    """Unveils it like a painting: here, and now look."""
    nudge(p, "chest", (-7 * bow, 8 * wave(t, 2.0) * give, 0))
    nudge(p, "head", (-8 * bow, 0, 10 * give))
    carry(p, x=0.05 * wave(t, 2.0) * give, y=0.08 * bow)


@verdicts("haru", tilt=1.0)
def haru_inspect(p, t, k):
    """Corrects one line in the air, steps back with the eyes, and it is art."""
    line = curve(t, [(5.9, -1), (6.3, -1), (7.0, 1), (7.2, 1)]) * k
    raised(p, "right", (0.36 + 0.26 * line, 0.16 + 0.10 * line, 0.80), k, palm=-40.0, elbow=(1, -0.6, -0.2), lift=0.05)
    nudge(p, "head", (0, -5 * line, 9 * k))
    verdict(p, t, (0.92, 0.30, 0.50), 7.3)


@queues("haru")
def haru_wait(p, t):
    """Draws the room with one finger; then takes the measure with an outstretched thumb."""
    k = during(t, 0.6, 3.8)
    raised(p, "right", (0.66 + 0.24 * wave(t, 1.6), 0.18 + 0.18 * wave(t, 0.8), 0.68), k, palm=-40.0, elbow=(1, -0.6, -0.3), lift=0.05)
    nudge(p, "head", (0, -7 * wave(t, 1.6) * k, 5 * k))
    thumb = during(t, 4.3, 7.5)
    raised(p, "left", (0.46, 0.26, 0.92), thumb, palm=-70.0, elbow=(1, -0.6, -0.2), lift=0.1)
    raised(p, "right", (0.16, -0.66, 0.24), thumb, palm=30.0, elbow=(1, 0, -0.35), lift=0.0)
    nudge(p, "chest", (-5 * thumb, 0, 0))
    nudge(p, "head", (-3 * thumb, 7 * thumb, 11 * thumb))


# --------------------------------------------- dot: sometimes bad reception


@rests("dot", lift=3)
def dot_rest(p, t):
    """Changes the channel: every click is another mood."""
    arms(p, 1.0, **LAP)
    click = beats(t, 1.4, 4.0, 6.6, 9.2, rise=0.1, fall=0.2)
    zap = span(t, 0.9, 9.8, 0.3)
    raised(p, "right", (0.52, -0.20 + 0.10 * click, 0.82), zap, palm=0.0, elbow=(1, -0.4, -0.3), lift=0.05)
    happy, sad, party = span(t, 1.5, 3.9, 0.2), span(t, 4.1, 6.5, 0.2), span(t, 6.7, 9.1, 0.2)
    nudge(p, "head", (-7 * happy + 9 * sad - 5 * party, 0, 7 * wave(t, 1.2) * happy + 10 * sad + 9 * wave(t, 0.5) * party))
    nudge(p, "chest", (-4 * happy + 6 * sad - 4 * party, 0, 5 * wave(t, 1.0) * party))
    raised(p, "left", (0.82, 0.20 + 0.16 * wave(t, 0.5), 0.52), party, palm=-60.0)
    kicks(p, t, party, 0.5)


@naps("dot")
def dot_nap(p, t):
    """Standby. Once in a while the picture comes back for a moment."""
    arms(p, 1.0, **LAP)
    flash = curve(t, [(4.2, 0), (4.3, 0.8), (4.5, 0.3), (4.62, 1), (5.2, 1), (5.7, 0)], 8.0)
    p["head"] = (12 - 13 * flash, 0, 9 - 6 * flash)
    nudge(p, "chest", (4 - 5 * flash, 0, 0))


@drinks("dot", looks=0.3)
def dot_drink(p, t, a, b):
    """The commercial: shows the mug to the camera from both sides."""
    turned = wave(t, 1.6) * a
    p["hand.right"] = tuple(x + (y - x) * a for x, y in zip(p["hand.right"], (0.56, 0.06, 0.84)))
    left(p, (0.10, -0.14, 0.86), a, palm=-100.0, elbow=(0.7, -0.9, -0.3))
    nudge(p, "chest", (-3 * a, 7 * turned, 0))
    nudge(p, "head", (-5 * a, 0, 8 * turned))
    on_hip(p, 1 - a)


@wins("dot", sway=0.9)
def dot_win(p, t, k):
    """Winner on every channel: arms up in steps, left, right, both."""
    one = curve(t, [(6.3, 0), (6.45, 1), (6.75, 1), (6.9, 0), (7.0, 1)])
    two = curve(t, [(6.7, 0), (6.85, 1)])
    raised(p, "left", (0.90, 0.10 + 0.40 * one, 0.44), k, palm=-50.0)
    raised(p, "right", (0.90, 0.10 + 0.40 * two, 0.44), k, palm=-50.0)
    nudge(p, "head", (-4 * k, 0, 9 * (one - two) * k))


@claps("dot", period=0.40, wide=0.75, tilt=0.0, bounce=0.0)
def dot_clap(p, t, k):
    """Like canned applause: exactly on the beat, the head in small steps."""
    tick = curve(t % 0.8, [(0, -1), (0.28, -1), (0.4, 1), (0.68, 1), (0.8, -1)])
    nudge(p, "head", (0, 0, 7 * tick * k))


@gives("dot")
def dot_deliver(p, t, give, bow):
    """Breaking news: a parcel. Announced to the left and to the right."""
    turned = curve(t, [(1.0, 0), (1.35, 1), (1.75, 1), (2.2, -1), (2.6, -1), (3.1, 0)], 4.0)
    nudge(p, "chest", (-5 * give, 5 * turned, 0))
    nudge(p, "head", (-6 * give, 11 * turned, 5 * turned))


@verdicts("dot", tilt=-0.7)
def dot_inspect(p, t, k):
    """Compares both screens: nods to the small one, and it is on air."""
    nudge(p, "head", (11 * ticks(t, 6.5, 6.95), 0, 7 * k))
    verdict(p, t, (0.90, 0.44, 0.44), 7.2)


@queues("dot")
def dot_wait(p, t):
    """Please stand by: hums the interlude, then twists the aerials with one hand."""
    hum = during(t, 0.4, 4.0)
    arms(p, hum, (-0.34, -0.34, 0.64), (1, -0.4, -0.3), palm=0.0)
    nudge(p, "chest", (0, 0, 4 * wave(t, 0.9) * hum))
    nudge(p, "head", (0, 0, 9 * wave(t, 0.9, 0.05) * hum))
    nudge(p, "move", (0, -0.035 * abs(wave(t, 0.9)) * hum, 0))
    tune = during(t, 4.4, 7.6)
    raised(p, "left", (0.92, 0.58, 0.28), tune, palm=-20.0, elbow=(1, -0.3, -0.3), lift=0.15)
    nudge(p, "head", (-4 * tune, 11 * wave(t, 1.6) * tune, -6 * tune))


@listens("dot", lift=3)
def dot_listen(p, t):
    """Records everything; at the end a thumb of approval beside the screen."""
    arms(p, 1.0, (-0.34, -0.36, 0.62), (1, -0.4, -0.3), palm=0.0)
    tilt = curve(t, [(1.0, 0), (1.3, 1), (3.6, 1), (3.9, -1), (6.4, -1), (6.7, 0)], IDLE)
    nudge(p, "head", (0, 0, 9 * tilt))
    fine = span(t, 7.6, 10.6, 0.35)
    raised(p, "right", (0.88, 0.24, 0.56), fine, palm=-20.0)
    nudge(p, "head", (-4 * fine + 7 * beats(t, 8.6, 9.2), 0, -7 * fine))
