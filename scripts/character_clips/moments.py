"""A second moment of its own for every idle, and a clear one for quiet listeners and people who wait."""

from __future__ import annotations

from . import quiet, social  # noqa: F401  register the listeners and those who wait
from .actions import CLIPS, IDLE, for_both_designs
from .motion import SIDES, curve, nudge, wave
from .signatures import beats, raised, span


@for_both_designs
def moments(character, start=4.4, end=7.4, ease=0.45, clip="idle"):
    """Add to a registered clip of 12 s: change(pose, t, k), where k is 1 from start to end."""

    def register(change):
        spec = CLIPS[f"{clip}_{character}"]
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
    raised(p, "left", (0.78 + 0.12 * wave(t, 0.4) * k, 0.60, 0.44), k, palm=-60.0)
    nudge(p, "head", (0, 0, -6 * k))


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


# --------------------------------------------------- reactions at the table


@moments("sora", 2.4, 5.0, clip="listen")
def sora_reacts(p, t, k):
    """And then? An open hand asks for more."""
    roll = wave(t, 0.7) * k
    raised(p, "right", (0.72 + 0.10 * roll, 0.06 + 0.08 * wave(t, 0.7, 0.25) * k, 0.76), k, palm=60.0)


@moments("ari", 8.5, 11.0, 0.35, clip="listen")
def ari_reacts(p, t, k):
    """Wide awake now. Fine by me: both palms up."""
    for side, _ in SIDES:
        raised(p, side, (0.84, 0.00, 0.62), k, palm=70.0, elbow=(1, -0.6, -0.4), lift=0.0)
    nudge(p, "chest", (-7 * k, 0, -7 * k))
    nudge(p, "head", (-6 * k, 0, 14 * k))


@moments("noah", 2.4, 5.2, 0.5, clip="listen")
def noah_reacts(p, t, k):
    """May I say something? One sleeve goes up, slowly."""
    dare = curve(t, [(2.8, 0), (3.6, 1), (4.4, 1), (4.9, 0)], IDLE)
    raised(p, "left", (0.78, 0.40 + 0.22 * dare, 0.46), k, palm=-60.0)
    nudge(p, "head", (0, 0, -7 * k))


@moments("yuna", 2.8, 5.4, clip="listen")
def yuna_reacts(p, t, k):
    """Applauds without a sound."""
    apart = (0.5 + 0.5 * wave(t, 0.42)) * k
    for side, _ in SIDES:
        raised(p, side, (-0.24 + 0.44 * apart, 0.06, 0.84), k, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.05)
    nudge(p, "chest", (-4 * k, 0, 0))


@moments("echo", 8.8, 11.2, 0.2, clip="listen")
def echo_reacts(p, t, k):
    """Stored. Both arms confirm it."""
    beat = max(0.0, wave(t, 0.5)) * k
    for side, _ in SIDES:
        raised(p, side, (0.92, 0.00 + 0.22 * beat, 0.54), k, palm=-20.0, elbow=(1, 0, -0.2), lift=0.0)


@moments("min", 7.4, 9.0, 0.3, clip="listen")
def min_reacts(p, t, k):
    """One question! The pen goes up."""
    raised(p, "right", (0.72, 0.34, 0.62), k, palm=-40.0)
    nudge(p, "chest", (-4 * k, 0, 0))


@moments("orbit", 7.2, 10.4, 0.6, clip="listen")
def orbit_reacts(p, t, k):
    """Draws the orbit of the idea in the air."""
    raised(p, "right", (0.80 + 0.16 * wave(t, 1.2) * k, 0.06 + 0.18 * wave(t, 1.2, 0.25) * k, 0.68), k, palm=-40.0, lift=0.1)


@moments("jin", 5.4, 7.4, 0.35, clip="listen")
def jin_reacts(p, t, k):
    """Ah! A finger goes up."""
    up = curve(t, [(5.6, 0), (5.85, 1.1), (6.0, 1), (6.8, 1), (7.1, 0)], IDLE)
    raised(p, "right", (0.62, 0.10 + 0.22 * up, 0.72), k, palm=-20.0)
    nudge(p, "chest", (-6 * up, 0, 0))
    nudge(p, "head", (-6 * up, 0, -7 * k))


@moments("muse", 9.2, 11.4, 0.35, clip="listen")
def muse_reacts(p, t, k):
    """This big? Both paws show the size of the profit."""
    wide = curve(t, [(9.6, 0), (10.1, 1), (10.8, 1), (11.2, 0)], IDLE)
    for side, _ in SIDES:
        raised(p, side, (0.20 + 0.70 * wide, 0.02, 0.74), k, palm=0.0, elbow=(1, -0.5, -0.3), lift=0.0)
    nudge(p, "chest", (-6 * wide, 0, 0))
    nudge(p, "head", (-6 * wide, 0, 6 * wide))


@moments("bolt", 6.4, 9.2, clip="listen")
def bolt_reacts(p, t, k):
    """Can be done! A big thumb up."""
    raised(p, "right", (0.90, 0.24 + 0.08 * beats(t, 7.3, 8.0), 0.54), k, palm=-10.0)
    nudge(p, "chest", (-6 * k, 0, 5 * k))


@moments("kai", 6.0, 8.8, 0.35, clip="listen")
def kai_reacts(p, t, k):
    """Yes, that! Points at whoever said it."""
    shot = beats(t, 6.7, 7.4, rise=0.14, fall=0.24)
    raised(p, "right", (0.84 + 0.12 * shot, 0.14 + 0.08 * shot, 0.60), k, palm=-30.0)
    nudge(p, "chest", (5 * shot - 6 * k, 0, 0))


@moments("patch", 6.2, 8.8, clip="listen")
def patch_reacts(p, t, k):
    """Me too, me too: a paw goes up."""
    raised(p, "right", (0.90 + 0.08 * wave(t, 0.4) * k, 0.34, 0.50), k, palm=-60.0)
    nudge(p, "head", (0, 0, -8 * k))


@moments("rin", 5.6, 9.0, clip="listen")
def rin_reacts(p, t, k):
    """Conducts the meeting."""
    beat = wave(t, 0.8) * k
    for side, s in SIDES:
        raised(p, side, (0.92, 0.12 + 0.20 * s * beat, 0.56), k, palm=-40.0)
    nudge(p, "chest", (-5 * k, 0, 5 * beat))
    nudge(p, "head", (0, 0, -8 * beat))


# ---------------------------------------------------- one thing to do while waiting


@moments("sora", 4.7, 7.4, 0.6, clip="wait")
def sora_waits(p, t, k):
    """Well? Both arms fly open."""
    for side, _ in SIDES:
        raised(p, side, (0.94, 0.04, 0.54), k, palm=70.0, elbow=(1, -0.5, -0.4), lift=0.05)
        nudge(p, f"shoulder.{side}", (0, 0, -9 * k))
    nudge(p, "chest", (-6 * k, 0, 0))
    nudge(p, "head", (-4 * k, 0, 9 * k))


@moments("bolt", 6.3, 7.7, 0.35, clip="wait")
def bolt_waits(p, t, k):
    """Nothing in sight: a stretch to both sides."""
    for side, _ in SIDES:
        raised(p, side, (0.96, 0.20, 0.44), k)
    nudge(p, "chest", (-7 * k, 0, 0))


@moments("noah", 5.0, 7.4, 0.4, clip="wait")
def noah_waits(p, t, k):
    """You go first! Waves everybody through with both sleeves."""
    sweep = wave(t, 0.7) * k
    for side, _ in SIDES:
        raised(p, side, (0.90 + 0.08 * sweep, 0.16 + 0.12 * sweep, 0.54), k)
    nudge(p, "chest", (-6 * k, 0, 0))
    nudge(p, "head", (-7 * k, 0, 6 * k))


@moments("yuna", 4.4, 7.2, clip="wait")
def yuna_waits(p, t, k):
    """A turn of the hands like a dancer."""
    turn = wave(t, 1.4) * k
    for side, s in SIDES:
        raised(p, side, (0.92, 0.10 + 0.20 * s * turn, 0.50), k)
    nudge(p, "chest", (-4 * k, 0, 7 * turn))
    nudge(p, "head", (0, 0, -5 * turn))


@moments("index", 4.6, 7.2, 0.35, clip="wait")
def index_waits(p, t, k):
    """Me! Me! Both paws up."""
    for side, phase in (("left", 0.0), ("right", 0.5)):
        raised(p, side, (0.90, 0.30 + 0.18 * wave(t, 0.4, phase) * k, 0.50), k)
    nudge(p, "chest", (-6 * k, 0, 0))


@moments("muse", 0.5, 3.4, 0.35, clip="wait")
def muse_waits(p, t, k):
    """Counts the people in front with a stretched arm."""
    count = beats(t, 1.1, 1.7, 2.3, 2.9, rise=0.16, fall=0.2)
    raised(p, "right", (0.90, 0.02 + 0.24 * count, 0.58), k, palm=-40.0)
    nudge(p, "chest", (-4 * k, 0, 4 * k))


@moments("patch", 4.9, 7.2, clip="wait")
def patch_waits(p, t, k):
    """A yawn with both arms out."""
    for side, _ in SIDES:
        raised(p, side, (0.96, 0.44, 0.46), k)
    nudge(p, "chest", (0, 0, 6 * wave(t, 1.5) * k))


@moments("pip", 4.4, 6.8, 0.35, clip="wait")
def pip_waits(p, t, k):
    """A test flight, still on the ground."""
    flap = wave(t, 0.3) * k
    for side, _ in SIDES:
        raised(p, side, (0.96, -0.06 + 0.26 * flap, 0.14), k, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
    nudge(p, "chest", (-7 * k, 0, 0))
    nudge(p, "head", (-7 * k, 0, 0))
