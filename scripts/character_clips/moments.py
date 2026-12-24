"""A second moment of its own for every idle, while the figure looks to its right."""

from __future__ import annotations

from .actions import CLIPS, IDLE
from .motion import SIDES, curve, nudge, wave
from .signatures import beats, raised, span


def moments(character, start=4.4, end=7.4, ease=0.45):
    """Add to a registered idle: change(pose, t, k), where k is 1 from start to end."""

    def register(change):
        spec = CLIPS[f"idle_{character}"]
        before = spec["at"]

        def pose_at(t):
            pose = dict(before(t))
            k = span(t, start, end, ease)
            if k:
                change(pose, t, k)
            return pose

        spec["at"] = pose_at
        return change

    return register


@moments("sora")
def sora(p, t, k):
    """You there! Points twice."""
    shot = beats(t, 5.4, 6.1, rise=0.14, fall=0.22)
    raised(p, "right", (0.78 + 0.16 * shot, 0.04 + 0.08 * shot, 0.72), k, palm=-30.0)
    nudge(p, "chest", (4 * shot - 4 * k, 0, 0))


@moments("ari")
def ari(p, t, k):
    """Whatever: a flick of the hand."""
    flick = beats(t, 5.7, rise=0.16, fall=0.4)
    raised(p, "right", (0.66 + 0.30 * flick, -0.10 + 0.16 * flick, 0.68), k, palm=-30.0)
    nudge(p, "wrist.right", (0, 0, 30 * flick))
    nudge(p, "head", (-7 * k, 0, 5 * k))


@moments("noah")
def noah(p, t, k):
    """Waves with the tip of a sleeve."""
    raised(p, "right", (0.88 + 0.10 * wave(t, 0.4) * k, 0.06, 0.62), k, palm=-80.0)
    nudge(p, "head", (0, 0, 8 * k))


@moments("rin")
def rin(p, t, k):
    """Blows a kiss."""
    blow = curve(t, [(5.5, 0), (5.9, 1), (6.7, 1), (7.2, 0)], IDLE)
    raised(p, "right", (-0.26 + 1.16 * blow, 0.12, 0.88 - 0.20 * blow), k, palm=-30.0 - 50 * blow, lift=0.05)
    nudge(p, "chest", (5 * blow - 5 * k, 0, 0))
    nudge(p, "head", (0, 0, -8 * k))


@moments("yuna")
def yuna(p, t, k):
    """A small curtsy."""
    dip = curve(t, [(5.1, 0), (5.6, 1), (6.0, 1), (6.6, 0)], IDLE)
    for side, _ in SIDES:
        raised(p, side, (0.84, -0.40, 0.34), k, palm=0.0, lift=0.0)
    nudge(p, "move", (0, -0.15 * dip, 0))
    nudge(p, "head", (3 * dip, 0, 9 * dip))


@moments("kai")
def kai(p, t, k):
    """Drums in the air."""
    for side, phase in (("left", 0.0), ("right", 0.5)):
        hit = max(0.0, wave(t, 0.5, phase)) * k
        raised(p, side, (0.44, -0.20 + 0.30 * hit, 0.76), k, palm=0.0, elbow=(1, -0.6, -0.2), lift=0.0)
    nod = max(0.0, wave(t, 0.5)) * k
    nudge(p, "head", (5 * nod - 4 * k, 0, 0))
    nudge(p, "move", (0, -0.03 * nod, 0))


@moments("echo", ease=0.2)
def echo(p, t, k):
    """Tests one arm: out, up, down, in."""
    up = curve(t, [(5.0, 0), (5.15, 1), (5.7, 1), (5.85, -1), (6.4, -1), (6.55, 0)], IDLE)
    raised(p, "right", (0.94, -0.06 + 0.36 * up, 0.52), k, palm=-20.0, elbow=(1, 0, -0.2), lift=0.0)


@moments("index")
def index(p, t, k):
    """Hello over there! On tiptoe with a quick paw."""
    raised(p, "right", (0.92 + 0.12 * wave(t, 0.3) * k, 0.16, 0.62), k, palm=-80.0)
    nudge(p, "move", (0, 0.03 * k, 0))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 14 * k


@moments("min")
def minseo(p, t, k):
    """Does a sum in the air."""
    draw = span(t, 4.9, 7.0, 0.2)
    raised(p, "right", (0.62 + 0.20 * wave(t, 0.7) * draw, 0.06 + 0.16 * wave(t, 0.35, 0.25) * draw, 0.76), k, palm=-30.0)
    nudge(p, "head", (-5 * k, 0, 6 * k))


@moments("orbit")
def orbit(p, t, k):
    """Balances on a line that only astronauts see."""
    tilt = wave(t, 1.5) * k
    for side, s in SIDES:
        raised(p, side, (0.98, -0.12 + 0.20 * s * tilt, 0.36), k, palm=-20.0, elbow=(0.2, -1, -0.5), lift=0.0)
    nudge(p, "chest", (0, 0, -9 * tilt))
    nudge(p, "head", (-4 * k, 0, 7 * tilt))


@moments("jin")
def jin(p, t, k):
    """Straightens the bow tie, chin up."""
    tug = beats(t, 5.5, 6.0, 6.4, rise=0.12, fall=0.16)
    for side, _ in SIDES:
        raised(p, side, (-0.22 + 0.16 * tug, 0.02, 0.74), k, palm=0.0, elbow=(1, -0.3, -0.2), lift=0.05)
    nudge(p, "chest", (-7 * k, 0, 0))
    nudge(p, "head", (-8 * k, 0, 4 * wave(t, 1.0) * k))


@moments("muse")
def muse(p, t, k):
    """Juggles something that nobody else can see."""
    for side, phase in (("left", 0.0), ("right", 0.5)):
        toss = max(0.0, wave(t, 0.7, phase)) * k
        raised(p, side, (0.48 + 0.10 * toss, -0.24 + 0.36 * toss, 0.72), k, palm=60.0, elbow=(1, -0.8, -0.2), lift=0.0)
    nudge(p, "head", (-8 * k, 12 * wave(t, 0.7) * k, 0))


@moments("bolt")
def bolt(p, t, k):
    """Knock, knock on the helmet: all fine in there."""
    knock = beats(t, 5.2, 5.55, 5.9, rise=0.1, fall=0.12)
    thumb = curve(t, [(6.1, 0), (6.4, 1), (6.9, 1), (7.3, 0)], IDLE)
    raised(p, "right", (1.02 - 0.12 * knock, 0.34 - 0.30 * thumb, 0.52 + 0.20 * thumb), k, palm=-10.0)
    nudge(p, "head", (0, 0, 7 * knock))


@moments("patch")
def patch(p, t, k):
    """Bats at a fly."""
    for side, at in (("left", (5.1, 6.1)), ("right", (5.55, 6.5))):
        bat = beats(t, *at, rise=0.12, fall=0.2)
        raised(p, side, (0.56 + 0.20 * bat, -0.16 + 0.34 * bat, 0.70), k, palm=-20.0, elbow=(1, -0.6, -0.2), lift=0.0)
        nudge(p, "head", (-4 * bat, 0, (6 if side == "left" else -6) * bat))
    nudge(p, "move", (0, -0.05 * k, 0))


@moments("pip")
def pip(p, t, k):
    """Rocks from foot to foot with the flippers out."""
    rock = wave(t, 0.8) * k
    for side, s in SIDES:
        raised(p, side, (0.92, -0.30 + 0.14 * s * rock, 0.12), k, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"foot.{side}", (0, 0.16 * max(0.0, s * rock), 0))
    nudge(p, "hips", (0, 0, 5 * rock))
    nudge(p, "head", (0, 0, -7 * rock))
