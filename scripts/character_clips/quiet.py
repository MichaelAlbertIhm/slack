"""How every character listens at the table, sleeps on the sofa and checks a result."""

from __future__ import annotations

from .actions import CLIPS, clip, for_both_designs, get_up, inspect, nap, offline, seated, sit_down, ways_in_and_out
from .motion import SIDES, breathe, curve, hop, layer, nudge, wave
from .signatures import ELBOW_IN, IDLE, LAP, MUFF, arms, beats, kicks, raised, span

NAP = 8.0

# ------------------------------------------------------------- listening


@for_both_designs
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
    nudge(p, "head", (1 * k - 7 * up, 5 * along * (1 - up), 5 * up))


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


def propped(p, t, nod, tilt):
    """Asleep on the floor, leaning back on both hands."""
    for side, _ in SIDES:
        raised(p, side, (0.46, -0.72, -0.34), 1.0, palm=30.0, elbow=(0.6, -0.1, -1), lift=0.0)
    p["spine"], p["chest"] = (-6, 0, 0), (-4 + 1.9 * wave(t, 4.0), 0, 0.3 * tilt)
    p["head"] = (nod + 3 * wave(t, 4.0, 0.1), 0, tilt + 2 * wave(t, 8.0, 0.1))


def deep(p, t):
    """Slow breaths that can be seen from across the room."""
    air, late = wave(t, 4.0), wave(t, 4.0, 0.12)
    nudge(p, "chest", (-3.0 * air, 0, 0))
    nudge(p, "head", (-2.5 * late, 0, 0))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, 4.0 * air))
    return p


@for_both_designs
def naps(character, floor=None, **notes):
    """Register a way to sleep: change(pose, t), looping after 8 s.

    It serves the sofa and the floor. floor(pose, t) replaces it down there for
    those whose arms lie on the backrest.
    """

    def register(change):
        def pose_at(t):
            pose = nap(t)
            change(pose, t)
            return deep(pose, t)

        clip(f"nap_{character}", NAP, loose=0.0, enter="nap_in", exit="nap_out", **notes)(pose_at)
        ways_in_and_out(f"nap_{{}}_{character}", pose_at)

        def on_floor(t):
            pose = offline(t)
            legs = {key: value for key, value in pose.items() if key.startswith(("foot", "toe", "pitch", "knee"))}
            hips, place = pose["hips"], pose["move"]
            nudge(pose, "spine", (-9, 0, 0))  # the head hangs already, and the camera looks from above
            nudge(pose, "chest", (-8, 0, 0))
            (floor or change)(pose, t)
            nudge(pose, "head", (0.0 if floor else -5.0, 0, 0))
            return deep(pose | legs | {"hips": hips, "move": place}, t)

        awake = CLIPS[f"idle_{character}"]["at"]
        clip(f"offline_{character}", NAP, loose=0.0, enter="offline_in", exit="offline_out", **notes)(on_floor)
        clip(f"offline_in_{character}", 1.0, loop=False, loose=0.0)(lambda t: sit_down(t, awake(0.0), on_floor(0.0)))
        clip(f"offline_out_{character}", 0.9, loop=False, loose=0.0)(lambda t: get_up(t, on_floor(0.0), awake(0.0)))
        return change

    return register


def jerk(t, at, k=1.0):
    return k * curve(t, [(at, 0), (at + 0.12, 1), (at + 0.4, 0)], NAP)


def upright(p, t, nod=16.0, side=0.0):
    """Asleep with the chin on the chest instead of the head to one side."""
    p["head"] = (nod + 3 * wave(t, 4.0, 0.1), 0, side)
    nudge(p, "chest", (0, 0, -4))


@naps("sora", floor=lambda p, t: propped(p, t, -4, 11))
def sora_nap(p, t):
    """Beauty sleep: one arm along the backrest, a hand on the waist, legs crossed."""
    raised(p, "right", (-0.30, -0.44, 0.58), 1.0, palm=0.0, elbow=(1, -0.3, -0.5), lift=0.0)
    raised(p, "left", (0.90, -0.24, 0.02), 1.0, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
    nudge(p, "foot.right", (-0.30, 0.10, 0.02))
    p["head"] = (-13 + 2 * wave(t, 4.0, 0.1), 0, 10)


@naps("ari")
def ari_nap(p, t):
    """Sunk into the hoodie, hands in the pocket."""
    arms(p, 1.0, **MUFF)
    upright(p, t, 7, -9)
    nudge(p, "hips", (-5, 0, 0))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -12))


@naps("ari-px")
def ari_px_nap(p, t):
    """Curled up in the scarf, both paws in the lap."""
    arms(p, 1.0, **LAP)
    upright(p, t, 7, -9)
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
    nudge(p, "hips", (3, 0, 0))
    upright(p, t, -14, -9)  # the face shows below the hair from the sofa's side of the room


@naps("rin", floor=lambda p, t: propped(p, t, -2, -7))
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


@naps("kai", floor=lambda p, t: propped(p, t, -8, 13))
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
    p["head"] = (18 - 20 * reboot, 0, 0)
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
    nudge(p, "head", (-7, 0, 2 * chase * wave(t, 0.4)))


@naps("min", props=["tablet"])
def min_nap(p, t):
    """Fell asleep over the last page; the tablet sinks and is caught again."""
    slip = curve(t, [(0.4, 0), (5.0, 1), (5.2, -0.2), (5.7, 0)], NAP)
    p["hand.left"], p["elbow.left"] = (-0.12, -0.40 - 0.10 * slip, 0.70), (0.9, -0.8, -0.3)
    p["palm.left"], p["wrist.left"] = -96.0, (0, 0, 40 - 12 * slip)
    p["hand.right"], p["elbow.right"], p["palm.right"] = (0.10, -0.46, 0.54), (1, 0, -0.6), 0.0
    upright(p, t, -2 + 12 * slip, 7)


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
    p["head"] = (1 - 7 * check, glance, 17 * (1 - check))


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


@naps("pip", floor=lambda p, t: propped(p, t, -8, 8))
def pip_nap(p, t):
    """A starfish: flippers out, feet up, and a flap from a dream of flying."""
    dream = curve(t, [(3.0, 0), (3.3, 1), (4.9, 1), (5.3, 0)], NAP)
    for side, _ in SIDES:
        raised(p, side, (0.90, -0.34, 0.14), 1.0, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.16 * wave(t, 0.4) * dream, 0))
        nudge(p, f"foot.{side}", (0.12, 0, 0))
        p[f"toe.{side}"] = 30.0
    p["head"] = (-8 + 3 * wave(t, 4.0, 0.1), 0, 6 + 3 * wave(t, 8.0))


# ------------------------------------------------------ checking with the tablet

CHECK = 10.0


@for_both_designs
def verdicts(character, tilt=1.0, aside=0.0):
    """Register a reaction to what the tablet shows: change(pose, t, k), k is 1 from 6.2 to 8.3 s.

    aside turns the face, for those with one eye under the hair.
    """

    def register(change):
        def pose_at(t):
            pose = inspect(t, looks=0.0, tilt=tilt)
            k = curve(t, [(5.8, 0), (6.2, 1), (8.3, 1), (8.7, 0)], CHECK)
            nudge(pose, "head", (-4 * k, aside, 0))
            change(pose, t, k)
            return pose

        clip(f"inspect_{character}", CHECK, loose=0.0, props=["tablet"])(pose_at)
        return change

    return register


def ticks(t, *at, rise=0.13, fall=0.18):
    return sum(curve(t, [(a - rise, 0), (a, 1), (a + fall, 0)], CHECK) for a in at)


def verdict(p, t, hand=(0.94, 0.34, 0.52), start=7.1, palm=-60.0, tilt=5.0):
    """The free hand shows the result, wide enough for the whole room."""
    won = curve(t, [(start, 0), (start + 0.38, 1.06), (start + 0.52, 1), (8.35, 1), (8.8, 0)], CHECK)
    raised(p, "right", hand, won, palm=palm, lift=0.1)
    nudge(p, "chest", (-7 * won, 0, tilt * won))
    nudge(p, "head", (-5 * won, 0, 0))
    nudge(p, "shoulder.right", (0, 0, -8 * won))
    return won


@verdicts("sora", tilt=-0.8, aside=-12)
def sora_inspect(p, t, k):
    """A hand on the hip and a single nod. Then the arm goes up: that will do!"""
    raised(p, "right", (0.40, -0.52, 0.10), k, palm=30.0, elbow=(1, 0, -0.5), lift=0.05)
    nudge(p, "hips", (0, 0, 4 * k))
    nudge(p, "head", (9 * ticks(t, 6.7, rise=0.25, fall=0.35), -8 * k, 9 * k))
    verdict(p, t)


@verdicts("ari", tilt=-0.8, aside=-6)
def ari_inspect(p, t, k):
    """A long sigh, a shrug, back to it."""
    sigh = curve(t, [(5.9, 0), (6.6, -1), (7.0, -1), (7.8, 1), (8.2, 1), (8.8, 0)], CHECK)
    raised(p, "right", (0.42, -0.46, 0.48), k, palm=-100.0, elbow=(0.6, -0.8, -0.5), lift=0.0)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, 9 * sigh))
    nudge(p, "chest", (6 * sigh, 0, 0))
    nudge(p, "head", (9 * sigh, 0, -10 * k))


@verdicts("noah", tilt=-0.8, aside=-6)
def noah_inspect(p, t, k):
    """Alarmed by a number, a hand to the mouth, then relief: it was right all along."""
    fright = curve(t, [(5.8, 0), (6.0, 1), (7.0, 1), (7.4, 0)], CHECK)
    raised(p, "right", (-0.28, 0.14, 0.84), k, palm=40.0, elbow=(0.7, -1, -0.1), lift=0.05)
    nudge(p, "hand.right", (0, -0.24 * (k - fright) * (t > 7.0), 0))
    nudge(p, "chest", (-7 * fright + 6 * k, 0, 0))
    nudge(p, "head", (6 * k - 4 * fright, 0, 7 * (k - fright)))
    verdict(p, t, (0.90, 0.40, 0.48), 7.3)


@verdicts("rin")
def rin_inspect(p, t, k):
    """Loves it: a shimmy with an open hand."""
    shimmy = wave(t, 0.5) * k
    raised(p, "right", (0.86, 0.08, 0.68), k, palm=-90.0, elbow=(1, -0.6, -0.3))
    nudge(p, "hips", (0, 0, 4 * shimmy))
    nudge(p, "chest", (-4 * k, 0, -7 * shimmy))
    nudge(p, "move", (0, -0.03 * abs(shimmy), 0))


@verdicts("yuna")
def yuna_inspect(p, t, k):
    """Fingertips to the lips while thinking, then a bright yes."""
    raised(p, "right", (-0.26, 0.12, 0.84), k, palm=-20.0, elbow=(0.7, -1, -0.1), lift=0.05)
    nudge(p, "chest", (0, 0, 3 * k))
    nudge(p, "head", (3 * k + 7 * ticks(t, 7.6, 8.0), 7 * k, 10 * k))
    verdict(p, t, (0.96, 0.24, 0.52))


@verdicts("kai")
def kai_inspect(p, t, k):
    """Whistles, scratches the back of the neck and punches the air at the result."""
    scratch = wave(t, 0.3) * curve(t, [(6.2, 0), (6.4, 1), (7.0, 1), (7.2, 0)], CHECK)
    raised(p, "right", (0.72, 0.36 + 0.05 * scratch, 0.06), k, palm=-30.0, elbow=(1, 0.1, 0.2), lift=0.1)
    nudge(p, "chest", (-7 * k, 0, 4 * k))
    nudge(p, "head", (0, -9 * k, -8 * k))
    won = verdict(p, t, (0.94, 0.40, 0.48))
    nudge(p, "hand.right", (0, -0.30 * ticks(t, 7.75, rise=0.14, fall=0.16) * won, 0))


@verdicts("echo")
def echo_inspect(p, t, k):
    """Compares left with right, line by line. An arm goes up for every match."""
    steps = curve(t, [(5.8, 0), (5.92, 22), (6.5, 22), (6.62, -22), (7.2, -22), (7.32, 22), (7.8, 22), (7.92, 0)], CHECK)
    nudge(p, "head", (9 * ticks(t, 6.25, 6.95, 7.6, 8.3, rise=0.08, fall=0.1), steps, 0))
    raised(p, "right", (0.36, -0.10, 0.70), k, palm=-90.0, elbow=(0.6, -1, -0.3), lift=0.0)
    verdict(p, t, (0.94, 0.12, 0.50), tilt=0.0)
    nudge(p, "hand.right", (0, 0.30 * ticks(t, 7.65, 8.15, rise=0.1, fall=0.14), 0))


@verdicts("index")
def index_inspect(p, t, k):
    """Found it! Bounces with a paw in the air."""
    up = hop(t, 6.2, 6.6, 1.0) + hop(t, 6.8, 7.2, 1.0) + 0.7 * hop(t, 7.4, 7.75, 1.0)
    raised(p, "right", (0.62, 0.66, 0.36), k, palm=-80.0, elbow=(1, -0.3, 0))
    nudge(p, "move", (0, 0.11 * up, 0))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 16 * up
    nudge(p, "chest", (-5 * k, 0, 4 * k))


@verdicts("min")
def min_inspect(p, t, k):
    """Pushes the glasses up, holds the tablet closer, and there is the mistake: aha!"""
    push = ticks(t, 6.3, rise=0.2, fall=0.4)
    raised(p, "right", (-0.10, 0.34 + 0.08 * push, 0.84), k, palm=-20.0, elbow=(0.9, -0.8, 0), lift=0.08)
    zoom = curve(t, [(6.5, 0), (6.8, 1), (7.0, 1), (7.4, 0)], CHECK)
    nudge(p, "hand.left", (0, 0.12 * zoom, -0.10 * zoom))
    nudge(p, "head", (8 * zoom + 3 * k - 5 * push, 0, 0))
    verdict(p, t, (0.84, 0.46, 0.50))


@verdicts("orbit")
def orbit_inspect(p, t, k):
    """Checks the numbers against the sky."""
    raised(p, "right", (0.60, 0.50, 0.50), k, palm=-40.0, elbow=(1, -0.4, -0.2))
    nudge(p, "hand.right", (0.12 * wave(t, 1.6) * k, 0, 0))
    nudge(p, "chest", (-7 * k, -4 * k, 0))
    nudge(p, "head", (-9 * k, -12 * k + 5 * wave(t, 1.6) * k, -6 * k))


@verdicts("jin")
def jin_inspect(p, t, k):
    """Reads it over the rim of the glasses, strokes the chin, and declares it good."""
    stroke = wave(t, 0.8) * k
    raised(p, "right", (-0.40, 0.18 - 0.06 * stroke, 0.76), k, palm=0.0, elbow=ELBOW_IN, lift=0.1)
    nudge(p, "chest", (-6 * k, 0, 0))
    nudge(p, "head", (11 * k + 6 * ticks(t, 6.7, 7.75), 0, 6 * k))
    verdict(p, t, (0.80, 0.46, 0.52))


@verdicts("muse")
def muse_inspect(p, t, k):
    """Peeks over both shoulders and hugs the tablet: mine."""
    glance = curve(t, [(5.9, 0), (6.15, 30), (6.8, 30), (7.0, -30), (7.4, -30), (7.7, 0)], CHECK)
    raised(p, "right", (-0.24, -0.26, 0.80), k, palm=0.0, elbow=(0.9, -0.5, -0.4), lift=0.0)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -8 * k))
    nudge(p, "chest", (6 * k, 0.4 * glance, 0))
    nudge(p, "head", (0, glance, 0.2 * glance))
    laugh = verdict(p, t, (0.94, 0.26, 0.54), 7.4)
    nudge(p, "head", (3 * wave(t, 0.22) * laugh, 0, 0))


@verdicts("bolt")
def bolt_inspect(p, t, k):
    """Taps the tablet with a big finger until it behaves; flexes at the result."""
    hit = ticks(t, 6.2, 6.5, 6.8, rise=0.1, fall=0.12)
    flex = curve(t, [(7.0, 0), (7.3, 1), (8.2, 1), (8.7, 0)], CHECK)
    nudge(p, "hand.right", (0, -0.10 * hit, 0))
    raised(p, "right", (0.84, 0.10, 0.34), flex, palm=-20.0, elbow=(1, -0.2, -0.3))
    nudge(p, "chest", (4 * hit - 7 * flex, 0, 5 * flex))
    nudge(p, "head", (7 * hit + 6 * (k - flex) * (t < 8.0), -8 * flex, 0))


@verdicts("patch")
def patch_inspect(p, t, k):
    """Something moves on the screen: pat, pat, and no idea what it was."""
    pat = ticks(t, 6.2, 6.5, 6.8, rise=0.1, fall=0.14)
    nudge(p, "hand.right", (0.04 * k, 0.12 * k - 0.24 * pat, 0))
    puzzled = curve(t, [(7.0, 0), (7.3, 1), (8.2, 1), (8.6, 0)], CHECK)
    nudge(p, "head", (7 * (k - puzzled) * (t < 7.6), 0, 17 * puzzled))
    nudge(p, "chest", (0, 0, 3 * puzzled))
    raised(p, "right", (0.94, -0.04, 0.56), puzzled, palm=70.0, elbow=(1, -0.6, -0.4), lift=0.0)


@verdicts("pip")
def pip_inspect(p, t, k):
    """Reads with one eye, then with the other, and flaps: approved."""
    tilt = curve(t, [(5.8, 0), (6.0, 17), (6.7, 17), (6.95, -17), (7.4, -17), (7.6, 0)], CHECK)
    flap = curve(t, [(7.4, 0), (7.6, 1), (8.4, 1), (8.7, 0)], CHECK)
    raised(p, "right", (0.92, -0.10, 0.16), flap, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
    nudge(p, "hand.right", (0, 0.24 * wave(t, 0.28) * flap, 0))
    nudge(p, "head", (6 * (k - flap) * (t < 8.0), 0, tilt))
    nudge(p, "move", (0, 0.03 * max(0.0, wave(t, 0.28)) * flap, 0))
