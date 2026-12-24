"""How every character listens at the table and sleeps on the sofa."""

from __future__ import annotations

from .actions import clip, nap, seated, ways_in_and_out
from .motion import SIDES, breathe, curve, layer, nudge, wave
from .signatures import ELBOW_IN, IDLE, MUFF, arms, beats, kicks, raised, span

NAP = 8.0

# ------------------------------------------------------------- listening


def listens(character, lift=0.0, swing=0.3, nods=(1.6, 2.1, 5.2, 8.8, 9.3)):
    """Register a way to listen at the table: change(pose, t), looping after 12 s."""

    def register(change):
        def pose_at(t):
            pose = seated(t, swing)
            breathe(pose, t, 4.0, 1.0)
            towards = curve(t, [(0.4, 0), (1.1, 1), (5.4, 0.9), (6.4, -1), (10.4, -0.9), (11.4, 0)], IDLE)
            nudge(pose, "chest", (-6, 4 * towards, 0))
            nudge(pose, "head", (-lift + 8 * beats(t, *nods, rise=0.16, fall=0.22), 9 * towards, 0))
            change(pose, t)
            return pose

        clip(f"listen_{character}", IDLE, enter="chat_in", exit="chat_out")(pose_at)
        return change

    return register


def folded(p, k):
    """Arms folded in front of the chest."""
    raised(p, "left", (-0.62, -0.06, 0.62), k, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)
    raised(p, "right", (-0.58, -0.20, 0.74), k, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)


@listens("sora", lift=4, nods=(5.6, 10.2))
def sora_listen(p, t):
    """Folded arms, a raised chin and one slow nod of approval."""
    k = span(t, 0.3, 11.4, 0.6)
    folded(p, k)
    doubt = span(t, 6.6, 9.4, 0.5)
    nudge(p, "chest", (-5 * k, 0, -3 * doubt))
    nudge(p, "head", (-3 * k, 0, 11 * doubt))


@listens("ari", lift=2, swing=0.0, nods=(10.4,))
def ari_listen(p, t):
    """Cheek on the fist; nearly drops off, catches the head just in time."""
    k = span(t, 0.4, 11.4, 0.7)
    raised(p, "right", (-0.10, 0.18, 0.72), k, palm=-40.0, elbow=(0.9, -1, 0.1), lift=0.05)
    drop = curve(t, [(4.6, 0), (7.6, 1), (7.8, -0.4), (8.3, 0)], IDLE)
    nudge(p, "hand.right", (0, -0.10 * max(0.0, drop), 0.02 * max(0.0, drop)))
    nudge(p, "chest", (4 * k + 4 * drop, 0, 7 * k))
    nudge(p, "head", (2 * k + 9 * drop, 0, -14 * k - 4 * drop))


@listens("noah", lift=4, swing=0.0, nods=(1.4, 1.7, 2.0, 5.6, 5.9, 9.0, 9.3, 9.6))
def noah_listen(p, t):
    """Small and tidy, both hands at the mouth, very quick nods."""
    k = span(t, 0.4, 11.4, 0.6)
    lower = span(t, 6.4, 8.6, 0.4)
    for side, _ in SIDES:
        raised(p, side, (-0.24, 0.10 - 0.20 * lower, 0.86), k, palm=40.0, elbow=ELBOW_IN, lift=0.05)
        nudge(p, f"shoulder.{side}", (0, 0, -7 * k))
        p[f"toe.{side}"] = -8.0
    nudge(p, "chest", (4 * k, 0, 0))
    nudge(p, "head", (3 * k - 6 * lower, 0, 8 * lower))


@listens("rin", lift=9, swing=0.9, nods=(1.2, 2.2, 3.2, 9.2, 10.2))
def rin_listen(p, t):
    """Hangs on every word: chin on both hands, sways, then claps with joy."""
    k = span(t, 0.4, 7.0, 0.5)
    cheer = span(t, 7.2, 9.0, 0.3)
    tap = max(0.0, wave(t, 0.3)) * cheer
    for side, _ in SIDES:
        raised(p, side, (-0.30, 0.18, 0.74), k, palm=-50.0, elbow=(0.8, -1, 0), lift=0.1)
        raised(p, side, (-0.36 + 0.22 * tap, 0.02, 0.86), cheer, palm=0.0, elbow=(1, -0.6, -0.2), lift=0.0)
    sway = wave(t, 2.0) * k
    nudge(p, "chest", (3 * k - 6 * cheer, 0, 4 * sway))
    nudge(p, "head", (-2 * k, 0, 9 * sway))
    nudge(p, "move", (0, 0.03 * max(0.0, wave(t, 0.6)) * cheer, 0))


@listens("yuna", lift=4, nods=(2.4, 6.8, 10.4))
def yuna_listen(p, t):
    """Hands folded on the table, a warm tilt of the head, a hand to the heart."""
    p["hand.left"], p["hand.right"] = (-0.22, -0.26, 0.86), (-0.30, -0.20, 0.96)
    touched = span(t, 7.2, 10.2, 0.5)
    raised(p, "right", (-0.34, -0.10, 0.62), touched, palm=0.0, elbow=(1, -0.6, -0.3), lift=0.05)
    tilt = curve(t, [(0.4, 0), (1.3, 1), (5.4, 1), (6.6, -0.9), (10.4, -0.9), (11.5, 0)], IDLE)
    nudge(p, "chest", (0, 0, 2 * tilt))
    nudge(p, "head", (0, 0, 11 * tilt))


@listens("kai", lift=2, nods=(4.8, 9.8))
def kai_listen(p, t):
    """Tipped back in the chair, one arm hanging over the back; points: good one."""
    k = span(t, 0.4, 11.3, 0.8)
    raised(p, "left", (0.62, -0.62, -0.14), k, palm=0.0, elbow=(0.3, -0.4, -1), lift=0.0)
    point = span(t, 7.6, 9.6, 0.3)
    raised(p, "right", (0.24, 0.16, 0.92), point, palm=-60.0, elbow=(1, -0.5, -0.3))
    rock = wave(t, 2.0) * k
    nudge(p, "chest", (-10 * k + 1.5 * rock, 0, 3 * k))
    nudge(p, "head", (5 * k, 0, -5 * k + 7 * point))


@listens("echo", swing=0.0, nods=())
def echo_listen(p, t):
    """Records: exact head tilts, a double beep for every point stored."""
    steps = curve(t, [(1.0, 0), (1.12, 14), (4.0, 14), (4.12, -14), (7.0, -14), (7.12, 0), (9.0, 0), (9.12, 14), (11.0, 14), (11.12, 0)], IDLE)
    beep = beats(t, 2.4, 2.75, 5.6, 5.95, 8.2, 10.2, 10.55, rise=0.08, fall=0.1)
    nudge(p, "head", (9 * beep, 0, steps))
    k = span(t, 1.0, 8.6, 0.15)
    raised(p, "right", (0.30, 0.30, 0.44), k, palm=-20.0, elbow=(1, -0.4, 0.0), lift=0.0)  # a hand at the antenna
    nudge(p, "chest", (2 * k, 0, -3 * k))


@listens("index", lift=2, swing=1.0, nods=(1.2, 1.5, 1.8, 6.0, 6.3, 6.6))
def index_listen(p, t):
    """Knows the answer: the arm shoots up, waves, and has to wait."""
    k = span(t, 3.0, 8.6, 0.25)
    eager = wave(t, 0.36) * span(t, 4.6, 8.2, 0.4)
    raised(p, "right", (0.62 + 0.16 * eager, 0.72, 0.30), k, palm=-80.0, elbow=(1, -0.3, 0))
    nudge(p, "shoulder.right", (0, 0, -10 * k))
    nudge(p, "move", (0, 0.05 * max(0.0, wave(t, 0.72)) * span(t, 4.6, 8.2, 0.4), 0))
    slump = span(t, 8.9, 11.2, 0.6)
    nudge(p, "chest", (-5 * k + 9 * slump, 0, 5 * k))
    nudge(p, "head", (-4 * k + 5 * slump, 0, -5 * k + 7 * slump))


@listens("min", lift=1, swing=0.0, nods=(3.0, 6.4, 9.6))
def min_listen(p, t):
    """Takes notes: writes, looks up over the glasses, writes on."""
    k = span(t, 0.3, 11.5, 0.5)
    write = wave(t, 0.3) * (span(t, 0.9, 3.6, 0.2) + span(t, 5.2, 7.4, 0.2) + span(t, 9.0, 11.0, 0.2))
    up = span(t, 3.7, 5.1, 0.3) + span(t, 7.5, 8.9, 0.3)
    along = curve(t, [(0.8, -1), (3.6, 1), (5.2, -1), (7.4, 1), (9.0, -1), (11.0, 1)], IDLE)
    raised(p, "right", (-0.10 + 0.07 * along, -0.14, 0.94), k, palm=30.0, elbow=(1, -0.5, -0.3), lift=0.0)
    raised(p, "left", (-0.24, -0.20, 0.84), k, palm=0.0, elbow=(1, -0.5, -0.3), lift=0.0)
    nudge(p, "hand.right", (0.02 * write, 0.02 * abs(write), 0))
    nudge(p, "chest", (5 * k - 6 * up, 0, 0))
    nudge(p, "head", (9 * k - 13 * up, 5 * along * (1 - up), 5 * up))


@listens("orbit", lift=8, swing=0.0, nods=(6.0,))
def orbit_listen(p, t):
    """Follows the thought into space; the seat is only a suggestion."""
    up = 0.5 - 0.5 * wave(t, 6.0, 0.25)
    nudge(p, "move", (0, 0.10 * up, 0))
    for side, s in SIDES:
        raised(p, side, (0.56, -0.36 + 0.20 * up, 0.52), span(t, 0.4, 11.4, 1.2), palm=-50.0, elbow=(0.6, -0.5, -0.6), lift=0.0)
        nudge(p, f"foot.{side}", (0, (0.12 + 0.05 * s) * up, 0))
    nudge(p, "head", (-4 * up, 0, 9 * wave(t, 12.0)))
    nudge(p, "chest", (0, 0, -3 * wave(t, 12.0)))


@listens("jin", lift=5, swing=0.0, nods=(3.2, 3.9, 9.6, 10.3))
def jin_listen(p, t):
    """Strokes the chin with the elbow propped on the other arm. Hm. Hm-hm."""
    k = span(t, 0.4, 11.4, 0.7)
    stroke = wave(t, 1.0) * (span(t, 1.4, 5.4) + span(t, 7.0, 10.6))
    raised(p, "left", (-0.56, -0.24, 0.66), k, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.0)
    raised(p, "right", (-0.42, 0.22 - 0.06 * stroke, 0.74), k, palm=0.0, elbow=ELBOW_IN, lift=0.1)
    layer(p, k, wrist_right=(0, 0, -20))
    nudge(p, "chest", (-5 * k, 0, 0))
    nudge(p, "head", (0, 0, 7 * k))


@listens("muse", lift=5, nods=(9.8,))
def muse_listen(p, t):
    """Drums the claws together, narrows in, looks aside: interesting."""
    k = span(t, 0.4, 11.4, 0.6)
    close = span(t, 5.4, 8.8, 0.7)
    aside = curve(t, [(2.4, 0), (2.7, 24), (3.9, 24), (4.2, 0)], IDLE)
    for side, phase in (("left", 0.0), ("right", 0.5)):
        raised(p, side, (-0.38, -0.02, 0.80), k, palm=0.0, elbow=(0.9, -0.5, -0.4), lift=0.0)
        nudge(p, f"wrist.{side}", (0, 0, 14 * wave(t, 0.6, phase) * k))
        nudge(p, f"shoulder.{side}", (0, 0, -7 * close))
    nudge(p, "chest", (8 * close, 0, 0))
    nudge(p, "head", (-9 * close, aside, 0.2 * aside + 8 * close))


@listens("bolt", lift=2, swing=0.0, nods=(2.0, 6.2, 10.0))
def bolt_listen(p, t):
    """Both fists on the table like two anchors; one big thump: agreed."""
    k = span(t, 0.3, 11.5, 0.5)
    windup = curve(t, [(6.8, 0), (7.3, 1), (7.45, 0)], IDLE)
    jolt = curve(t, [(7.4, 0), (7.5, 1), (7.9, 0)], IDLE)
    for side, _ in SIDES:
        raised(p, side, (0.30, -0.22, 0.86), k, palm=0.0, elbow=(1, -0.1, -0.3), lift=0.0)
    nudge(p, "hand.right", (0.05 * windup, 0.44 * windup, -0.08 * windup))
    nudge(p, "chest", (-4 * k - 4 * windup + 5 * jolt, 0, 0))
    nudge(p, "move", (0, 0.03 * jolt, 0))
    nudge(p, "head", (7 * jolt, 0, 0))


@listens("patch", lift=3, swing=0.5, nods=(8.6, 9.1))
def patch_listen(p, t):
    """The head follows an invisible fly; one paw reaches for it."""
    fly = curve(t, [(1.0, 0), (1.5, 20), (2.4, 16), (2.9, -18), (3.9, -14), (4.5, 12), (6.4, 10), (7.0, 0)], IDLE)
    high = curve(t, [(1.0, 0), (1.5, -8), (2.9, 2), (4.5, -10), (6.4, -10), (7.0, 0)], IDLE)
    nudge(p, "head", (high, fly, 0.4 * fly))
    k = span(t, 4.6, 6.8, 0.3)
    bat = beats(t, 5.3, 5.8, 6.2)
    raised(p, "left", (0.34 - 0.12 * bat, 0.12 + 0.18 * bat, 0.90), k, palm=-60.0, elbow=(1, -0.5, -0.2))
    nudge(p, "chest", (4 * k, 0, -3 * k))


@listens("pip", lift=1, swing=0.9, nods=(1.4, 1.8, 2.2, 7.8, 8.2))
def pip_listen(p, t):
    """Tilts the head far to one side, then to the other: come again?"""
    tilt = curve(t, [(2.8, 0), (3.1, 16), (4.6, 16), (4.9, -16), (6.5, -16), (6.8, 0)], IDLE)
    k = span(t, 7.4, 9.0, 0.25)
    for side, _ in SIDES:
        raised(p, side, (0.80, -0.30, 0.20), k, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.20 * wave(t, 0.3) * k, 0))
    nudge(p, "head", (0, 0, tilt))
    nudge(p, "chest", (-4 * k, 0, 0.2 * tilt))


# ---------------------------------------------------------- asleep on the sofa


def naps(character, **notes):
    """Register a way to sleep on the sofa: change(pose, t), looping after 8 s."""

    def register(change):
        def pose_at(t):
            pose = nap(t)
            change(pose, t)
            return pose

        clip(f"nap_{character}", NAP, loose=0.0, enter="nap_in", exit="nap_out", **notes)(pose_at)
        ways_in_and_out(f"nap_{{}}_{character}", pose_at)
        return change

    return register


def jerk(t, at, k=1.0):
    return k * curve(t, [(at, 0), (at + 0.12, 1), (at + 0.4, 0)], NAP)


def upright(p, t, nod=16.0, side=0.0):
    """Asleep with the chin on the chest instead of the head to one side."""
    p["head"] = (nod + 3 * wave(t, 4.0, 0.1), 0, side)
    nudge(p, "chest", (0, 0, -4))


@naps("sora")
def sora_nap(p, t):
    """Beauty sleep: one arm along the backrest, a hand on the waist, legs crossed."""
    raised(p, "right", (-0.30, -0.44, 0.58), 1.0, palm=0.0, elbow=(1, -0.3, -0.5), lift=0.0)
    raised(p, "left", (0.90, -0.24, 0.02), 1.0, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
    nudge(p, "foot.right", (-0.30, 0.10, 0.02))
    p["head"] = (-6 + 2 * wave(t, 4.0, 0.1), 0, 10)


@naps("ari")
def ari_nap(p, t):
    """Sunk into the hoodie, hands in the pocket."""
    arms(p, 1.0, **MUFF)
    upright(p, t, 14, -9)
    nudge(p, "hips", (-5, 0, 0))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -12))


@naps("noah")
def noah_nap(p, t):
    """Curled up small around the knees."""
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (-0.04, 0.04, -0.34))
        p[f"pitch.{side}"], p[f"toe.{side}"] = -6.0, -6.0
        p[f"hand.{side}"], p[f"elbow.{side}"] = (-0.30, -0.42, 0.92), (1, -0.2, -0.2)
    nudge(p, "hips", (9, 0, 0))
    upright(p, t, 12, 12)


@naps("rin")
def rin_nap(p, t):
    """Out like a light in the middle of a song: arms wide, one foot keeps the beat."""
    raised(p, "right", (0.98, 0.04, -0.10), 1.0, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
    raised(p, "left", (0.80, -0.50, 0.30), 1.0, palm=-90.0, elbow=(0.6, -0.4, -0.8), lift=0.0)
    p["pitch.left"] -= 12 * max(0.0, wave(t, 1.0)) * curve(t, [(2.0, 0), (2.4, 1), (5.6, 1), (6.0, 0)], NAP)
    nudge(p, "foot.right", (0.16, 0, 0))
    p["head"] = (-8 + 3 * wave(t, 4.0, 0.1), 0, -17)


@naps("yuna")
def yuna_nap(p, t):
    """Cheek on both folded hands, like in a picture book."""
    raised(p, "left", (0.10, 0.16, 0.66), 1.0, palm=-40.0, elbow=(0.7, -1, 0), lift=0.0)
    raised(p, "right", (-0.64, 0.10, 0.62), 1.0, palm=-40.0, elbow=(0.7, -1, 0), lift=0.0)
    p["head"] = (2 + 2 * wave(t, 4.0, 0.1), 0, -17)
    nudge(p, "chest", (0, 0, -8))


@naps("kai")
def kai_nap(p, t):
    """Both arms over the backrest, head back, feet crossed."""
    for side, _ in SIDES:
        raised(p, side, (0.98, -0.04, -0.14), 1.0, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
    nudge(p, "foot.left", (-0.32, 0.12, 0.02))
    p["head"] = (-12 + 4 * wave(t, 4.0, 0.1) + jerk(t, 5.0, 8), 6, 12)


@naps("echo")
def echo_nap(p, t):
    """Powered down; every now and then the system checks itself."""
    reboot = curve(t, [(3.4, 0), (3.52, 0.5), (3.9, 0.5), (4.02, 1), (4.7, 1), (4.95, 0)], NAP)
    p["spine"], p["chest"] = (-3, 0, 0), (6, 0, 0)
    p["head"] = (24 - 24 * reboot, 0, 0)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, 6 - 6 * reboot))


@naps("index")
def index_nap(p, t):
    """Dreams of the chase: the paws and feet run on their own."""
    chase = curve(t, [(2.4, 0), (3.0, 1), (5.4, 1), (6.0, 0)], NAP)
    kicks(p, t, 0.8 * chase, 0.4)
    for side, phase in (("left", 0.0), ("right", 0.5)):
        p[f"hand.{side}"] = (-0.02, -0.34 + 0.08 * chase * wave(t, 0.4, phase), 0.72)
        p[f"elbow.{side}"] = (0.9, -0.5, -0.5)
    nudge(p, "head", (0, 0, 2 * chase * wave(t, 0.4)))


@naps("min", props=["tablet"])
def min_nap(p, t):
    """Fell asleep over the last page; the tablet sinks and is caught again."""
    slip = curve(t, [(0.4, 0), (5.0, 1), (5.2, -0.2), (5.7, 0)], NAP)
    p["hand.left"], p["elbow.left"] = (-0.12, -0.52 - 0.12 * slip, 0.74), (0.9, -0.8, -0.3)
    p["palm.left"], p["wrist.left"] = -96.0, (0, 0, 40 - 12 * slip)
    p["hand.right"], p["elbow.right"], p["palm.right"] = (0.16, -0.62, 0.50), (1, 0, -0.6), 0.0
    upright(p, t, 6 + 12 * slip, 7)


@naps("orbit")
def orbit_nap(p, t):
    """Sleeps a hand's breadth above the cushion."""
    up = 0.5 - 0.5 * wave(t, 8.0, 0.25)
    nudge(p, "move", (0, 0.10 + 0.12 * up, 0))
    for side, s in SIDES:
        p[f"hand.{side}"], p[f"elbow.{side}"] = (0.70, -0.30 + 0.16 * up, 0.40), (0.3, -0.5, -1)
        nudge(p, f"foot.{side}", (0.03, 0.14 + (0.10 + 0.05 * s) * up, -0.04))
    p["head"] = (-8, 0, 12 * wave(t, 8.0, 0.1))


@naps("jin")
def jin_nap(p, t):
    """Hands on the belly, head back, snoring with the whole chest."""
    snore = curve(t, [(0.2, 0), (1.6, 1), (2.0, 1), (3.4, 0)], NAP / 2)
    for side, s in SIDES:
        p[f"hand.{side}"] = (-0.24, -0.50 + 0.03 * s + 0.04 * snore, 0.62 + 0.03 * snore)
        p[f"elbow.{side}"] = (1, -0.3, -0.5)
        nudge(p, f"shoulder.{side}", (0, 0, -8 * snore))
    nudge(p, "chest", (-6 * snore, 0, -4))
    p["head"] = (-2 - 11 * snore, 0, 7)


@naps("muse")
def muse_nap(p, t):
    """Pretends to sleep: lifts the head, checks both sides, sinks back."""
    check = curve(t, [(3.6, 0), (4.0, 1), (6.0, 1), (6.6, 0)], NAP)
    glance = curve(t, [(3.9, 0), (4.2, 24), (4.8, 24), (5.1, -24), (5.8, -24), (6.2, 0)], NAP)
    for side, _ in SIDES:
        p[f"hand.{side}"], p[f"elbow.{side}"] = (-0.30, -0.42, 0.66), (0.9, -0.5, -0.4)
    p["head"] = (8 - 13 * check, glance, 17 * (1 - check))


@naps("bolt")
def bolt_nap(p, t):
    """Folded arms, feet wide, chin down: on guard even now."""
    raised(p, "left", (-0.50, -0.18, 0.66), 1.0, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.0)
    raised(p, "right", (-0.46, -0.32, 0.78), 1.0, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.0)
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0.20, 0, 0))
        p[f"toe.{side}"] = 24.0
    upright(p, t, 14 - jerk(t, 5.0, 12))


@naps("patch")
def patch_nap(p, t):
    """Curled to one side with a paw at the cheek; the paw twitches."""
    raised(p, "left", (0.16, 0.10, 0.74), 1.0, palm=40.0, elbow=(1, -0.8, -0.1), lift=0.0)
    p["hand.right"], p["elbow.right"] = (-0.34, -0.40, 0.64), (1, -0.4, -0.3)
    twitch = jerk(t, 3.0) + jerk(t, 3.5, 0.7)
    nudge(p, "hand.left", (0.05 * twitch, 0.06 * twitch, 0.05 * twitch))
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0, 0.03, -0.22))
        p[f"pitch.{side}"] = -20.0
    p["head"] = (6 + 2 * wave(t, 4.0, 0.1), 0, -18)
    nudge(p, "chest", (0, 0, -10))


@naps("pip")
def pip_nap(p, t):
    """A starfish: flippers out, feet up, and a flap from a dream of flying."""
    dream = curve(t, [(3.0, 0), (3.3, 1), (4.9, 1), (5.3, 0)], NAP)
    for side, _ in SIDES:
        raised(p, side, (0.90, -0.34, 0.14), 1.0, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.16 * wave(t, 0.4) * dream, 0))
        nudge(p, f"foot.{side}", (0.12, 0, 0))
        p[f"toe.{side}"] = 30.0
    p["head"] = (-8 + 3 * wave(t, 4.0, 0.1), 0, 6 + 3 * wave(t, 8.0))
