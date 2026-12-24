"""How every character drinks a coffee and celebrates a win at the arcade machine."""

from __future__ import annotations

from .actions import clip, gesture
from .interactions import ROUND, drink, play
from .motion import SIDES, curve, hop, nudge, wave
from .signatures import arms, raised
from .social import pulse

BREAK = 12.0


def drinks(character, looks=1.0, raise_by=0.0, cheers=1.0):
    """Register a coffee break: change(pose, t, a, b).

    The mug is at the mouth around 1.8 and 8.6 s. a is 1 from 3.8 to 6.9 s and b from
    10.3 to 11.3 s, the free moments in between. The right hand holds the mug.
    raise_by lifts the mug further for a mouth that sits high in the face.
    cheers is how far the mug goes up for everybody to see after the second sip.
    """

    def register(change):
        def pose_at(t):
            pose = drink(t, looks)
            a = curve(t, [(3.4, 0), (3.8, 1), (6.9, 1), (7.4, 0)], BREAK)
            b = curve(t, [(10.0, 0), (10.3, 1), (11.3, 1), (11.7, 0)], BREAK)
            sip = sum(curve(t, [(at - 0.4, 0), (at, 1), (at + 0.75, 1), (at + 1.1, 0)], BREAK) for at in (1.8, 8.6))
            nudge(pose, "hand.right", (0, raise_by * sip, 0.4 * raise_by * sip))
            change(pose, t, a, b)
            toast(pose, curve(t, [(9.9, 0), (10.3, 1.06), (10.45, 1), (11.2, 1), (11.7, 0)], BREAK) * cheers)
            return pose

        clip(f"drink_{character}", BREAK, loose=0.0, props=["mug"])(pose_at)
        return change

    return register


def wins(character, sway=1.0):
    """Register the reaction to a won round: change(pose, t, k), k is 1 from 6.3 to 7.6 s.

    By then the player has turned round to the viewer.
    """

    def register(change):
        clip(f"play_{character}", ROUND, loose=0.0)(lambda t: play(t, change, sway))
        return change

    return register


def left(p, hand, k=1.0, palm=30.0, elbow=(1, -0.2, -0.4)):
    raised(p, "left", hand, k, palm=palm, elbow=elbow, lift=0.05)


def on_hip(p, k=1.0):
    left(p, (0.16, -0.66, 0.24), k, elbow=(1, 0, -0.35))


def both_hands(p, k=1.0):
    """The left hand supports the mug, wherever the right one carries it."""
    x, y, z = p["hand.right"]
    left(p, (-0.10 - 0.3 * (x + 0.10), y - 0.03, z - 0.02), k, palm=-10.0, elbow=(1, -0.7, -0.2))


def toast(p, k):
    """The mug goes up and out, beside the head, where the camera sees it."""
    p["hand.right"] = gesture(p["hand.right"], (0.88, 0.36, 0.58), k, 0.0)
    nudge(p, "chest", (-6 * k, 0, 0))
    nudge(p, "head", (-4 * k, 0, 0))


# -------------------------------------------------------------- coffee breaks


@drinks("sora", looks=0.6)
def sora_drink(p, t, a, b):
    """A hand on the hip and a toss of the hair between two sips."""
    on_hip(p)
    nudge(p, "hips", (0, 0, -2))
    nudge(p, "head", (0, 0, -12 * pulse(t, 4.6, rise=0.25, fall=0.4) + 14 * pulse(t, 5.0, rise=0.3, fall=0.6) - 4 * b))


@drinks("ari", looks=0.3)
def ari_drink(p, t, a, b):
    """Warms both hands on the mug, sunk into the hood."""
    both_hands(p)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -7 - 5 * b))
    nudge(p, "head", (3 * a, 0, -7 * a + 6 * b))


@drinks("noah", looks=0.8)
def noah_drink(p, t, a, b):
    """Too hot! Starts back, shakes the free hand, blows very carefully."""
    ouch = curve(t, [(3.0, 0), (3.12, 1), (3.5, 0.7), (4.2, 0)], BREAK)
    nudge(p, "move", (0, hop(t, 3.0, 3.3, 0.10), 0))
    nudge(p, "chest", (-7 * ouch, 0, 0))
    nudge(p, "head", (-8 * ouch, 0, 5 * wave(t, 0.2) * ouch))
    left(p, (0.52 + 0.10 * wave(t, 0.2), -0.26, 0.52), max(ouch, 0.0), palm=-60.0, elbow=(0.8, -0.8, -0.3))
    blow = curve(t, [(4.6, 0), (4.9, 1), (6.4, 1), (6.8, 0)], BREAK)
    nudge(p, "head", (5 * blow + 1.5 * wave(t, 0.5) * blow, 0, 0))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -6 * blow))


@drinks("rin", looks=0.0)
def rin_drink(p, t, a, b):
    """Dances with the mug, the free hand on the beat."""
    beat, step = 0.5 - 0.5 * wave(t, 0.5, 0.25), wave(t, 1.0)
    k = max(a, b)
    nudge(p, "hips", (0, 0, 4 * step * k))
    nudge(p, "chest", (0, 7 * step * k, -5 * step * k))
    nudge(p, "head", (5 * beat * k, 0, 8 * step * k))
    nudge(p, "move", (0, -0.03 * beat * k, 0))
    left(p, (0.66, 0.10 + 0.14 * beat, 0.46), k, palm=-60.0, elbow=(0.8, -0.8, -0.3))


@drinks("yuna", looks=0.7)
def yuna_drink(p, t, a, b):
    """The other hand under the mug like a saucer, and a delighted sway."""
    both_hands(p)
    delight = max(b, 0.6 * a)
    nudge(p, "head", (-4 * b, 0, 7 * wave(t, 2.0) * delight))
    nudge(p, "chest", (0, 0, 4 * wave(t, 2.0, 0.08) * delight))
    nudge(p, "shoulder.left", (0, 0, -8 * b))


@drinks("kai", looks=0.5)
def kai_drink(p, t, a, b):
    """Drinks it like a sports drink: aah, a fist, and cheers to everybody."""
    on_hip(p, 1 - b)
    pump = pulse(t, 10.5, 10.95, rise=0.16, fall=0.2)
    left(p, (0.52, 0.06 - 0.26 * pump, 0.56), b, palm=10.0, elbow=(0.7, -1, -0.2))
    first = curve(t, [(4.5, 0), (4.9, 1), (5.9, 1), (6.4, 0)], BREAK)
    toast(p, first)
    nudge(p, "chest", (4 * pump, 0, 0))
    nudge(p, "head", (-5 * b, 0, 6 * first))


@drinks("echo", looks=0.0)
def echo_drink(p, t, a, b):
    """Scans the liquid from both sides before approving of it."""
    scan = curve(t, [(3.5, 0), (3.65, 1), (4.5, 1), (4.65, -1), (5.5, -1), (5.65, 1), (6.4, 1), (6.55, 0)], BREAK)
    nudge(p, "head", (5 * a, 9 * scan, 11 * scan))
    left(p, (0.10, -0.34, 0.80), a, palm=-60.0, elbow=(1, -0.6, -0.3))
    nod = pulse(t, 10.45, 10.85, rise=0.1, fall=0.14)
    nudge(p, "head", (9 * nod, 0, 0))


@drinks("index", looks=1.4, raise_by=0.13)
def index_drink(p, t, a, b):
    """Sniffs at it, looks for more, and thumps a foot when it is good."""
    both_hands(p, 0.7 + 0.3 * (1 - a))
    sniff = curve(t, [(0.0, 0), (0.2, 1), (0.9, 1), (1.1, 0)], BREAK)
    nudge(p, "head", (3 * wave(t, 0.24) * sniff, 0, 0))
    thump = max(0.0, wave(t, 0.25)) * b
    p["pitch.left"] = p["pitch.left"] - 16 * thump
    nudge(p, "head", (-3 * thump, 0, 6 * b))


@drinks("min", looks=0.4)
def min_drink(p, t, a, b):
    """Elbow propped on the other hand, lost in a thought until it clicks."""
    left(p, (-0.36, -0.52, 0.62), 1.0, palm=0.0, elbow=(1, -0.4, -0.3))
    nudge(p, "head", (-5 * a, 8 * a, 10 * a))
    idea = pulse(t, 7.1, rise=0.16, fall=0.4)
    nudge(p, "head", (-7 * idea, 0, 0))
    nudge(p, "move", (0, 0.02 * idea, 0))


@drinks("orbit", looks=0.6)
def orbit_drink(p, t, a, b):
    """Every sip makes a little lighter."""
    up = curve(t, [(2.6, 0), (4.2, 1), (6.0, 1), (7.2, 0)], BREAK) + curve(t, [(9.4, 0), (10.4, 0.7), (11.0, 0.7), (11.9, 0)], BREAK)
    nudge(p, "move", (0, 0.16 * up, 0))
    left(p, (0.72, -0.30 + 0.08 * wave(t, 2.0), 0.36), up, palm=-20.0, elbow=(0.3, -0.5, -1))
    for side, s in SIDES:
        p[f"pitch.{side}"] += (16 + 5 * s * wave(t, 2.0)) * up
    nudge(p, "head", (-4 * up, 0, 6 * wave(t, 3.0) * up))


@drinks("jin", looks=0.7)
def jin_drink(p, t, a, b):
    """One hand behind the back; swirls it, and nods like a judge."""
    left(p, (-0.14, -0.58, -0.58), 1.0, palm=0.0, elbow=(1, 0, -0.6))
    swirl = curve(t, [(3.4, 0), (3.8, 1), (6.2, 1), (6.6, 0)], BREAK)
    nudge(p, "hand.right", (0.035 * wave(t, 0.8) * swirl, 0, 0.035 * wave(t, 0.8, 0.25) * swirl))
    nudge(p, "head", (7 * pulse(t, 10.5, 11.0, rise=0.2, fall=0.24), 0, 0))
    nudge(p, "chest", (-3, 0, 0))


@drinks("muse", looks=1.5, cheers=0.0)
def muse_drink(p, t, a, b):
    """Whose coffee is it? A paw over the mug, and a look over both shoulders."""
    both_hands(p, 0.4 + 0.6 * a)
    nudge(p, "move", (0, -0.05 * a, 0))
    nudge(p, "chest", (8 * a, 0, 0))
    nudge(p, "head", (-7 * a, 0, 0))
    snicker = 0.5 - 0.5 * wave(t, 0.25, 0.25)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -(5 * a + 7 * snicker * b)))


@drinks("bolt", looks=0.6)
def bolt_drink(p, t, a, b):
    """Feet planted, a fist on the hip, and an arm across the forehead."""
    wipe = curve(t, [(4.4, 0), (4.8, 1), (5.7, 1), (6.2, 0)], BREAK)
    across = curve(t, [(4.8, 0), (5.7, 1)])
    on_hip(p)
    left(p, (0.62 + 0.30 * across, 0.18, 0.70), wipe, palm=0.0, elbow=(1, -0.2, -0.2))
    nudge(p, "head", (-5 * wipe, 9 * wipe, -6 * wipe + 5 * b))
    nudge(p, "chest", (-5 * b, 0, 0))


@drinks("patch", looks=0.4, raise_by=0.13)
def patch_drink(p, t, a, b):
    """Holds it with both paws, and a happy shiver goes from head to toe."""
    both_hands(p)
    shiver = wave(t, 0.2) * curve(t, [(10.1, 0), (10.3, 1), (10.8, 0.8), (11.4, 0)], BREAK)
    nudge(p, "head", (0, 0, 9 * a + 5 * shiver))
    nudge(p, "chest", (0, 0, 3 * shiver))
    nudge(p, "hips", (0, 1.5 * shiver, 0))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -8 * b))


@drinks("pip", looks=0.8)
def pip_drink(p, t, a, b):
    """Caffeine: the free flipper flaps and the feet leave the ground."""
    buzz = curve(t, [(9.9, 0), (10.1, 1), (11.3, 1), (11.6, 0)], BREAK)
    left(p, (0.86, -0.12 + 0.24 * wave(t, 0.3), 0.10), max(buzz, 0.0), palm=-10.0, elbow=(0.2, -0.6, -1))
    left(p, (0.80, -0.44 + 0.10 * wave(t, 0.4), 0.10), 0.7 * a, palm=-10.0, elbow=(0.2, -0.6, -1))
    nudge(p, "move", (0, hop(t, 10.2, 10.5, 0.09) + hop(t, 10.65, 10.95, 0.09), 0))
    nudge(p, "head", (-4 * buzz, 0, 7 * wave(t, 0.9) * buzz))


# ------------------------------------------------------------------ a won round


def fist(p, side, k, down=0.0):
    raised(p, side, (0.74, 0.56 - 0.5 * down, 0.30), k, palm=-60.0, elbow=(1, -0.6, -0.3))


@wins("sora", sway=0.8)
def sora_win(p, t, k):
    """Hand on the hip, two fingers up, the hair flies."""
    raised(p, "right", (0.16, -0.66, 0.24), k, palm=30.0, elbow=(1, 0, -0.35))
    raised(p, "left", (0.94, 0.20, 0.52), k, palm=-60.0, elbow=(1, -0.6, -0.3))
    nudge(p, "hips", (0, 0, -4 * k))
    nudge(p, "head", (-6 * k, 0, -14 * pulse(t, 6.4, rise=0.2, fall=0.3) + 12 * pulse(t, 6.75, rise=0.25, fall=0.5)))


@wins("ari", sway=0.35)
def ari_win(p, t, k):
    """One small fist at the hip. Nobody saw it."""
    pump = pulse(t, 6.4, rise=0.16, fall=0.4)
    raised(p, "right", (0.42, -0.30 - 0.24 * pump, 0.46), k, palm=0.0, elbow=(0.8, -0.4, -1), lift=0.05)
    nudge(p, "chest", (5 * pump, 0, 0))
    nudge(p, "head", (5 * pump, 0, 0))


@wins("noah", sway=0.7)
def noah_win(p, t, k):
    """Cannot believe it: hands to the hood, then little jumps."""
    arms(p, k, hand=(0.66, 0.30, 0.34), elbow=(1, 0.1, -0.2), palm=60.0)
    nudge(p, "move", (0, hop(t, 6.4, 6.7, 0.12) + hop(t, 6.8, 7.1, 0.12), 0))
    nudge(p, "head", (-6 * k, 0, 7 * wave(t, 0.5) * k))


@wins("rin", sway=1.3)
def rin_win(p, t, k):
    """Drum solo in the air and a headbang."""
    for side, phase in (("left", 0.0), ("right", 0.5)):
        raised(p, side, (0.78, 0.36 + 0.26 * wave(t, 0.34, phase), 0.44), k, palm=-20.0, elbow=(1, -0.6, -0.2))
    nudge(p, "head", (9 * wave(t, 0.34) * k, 0, 8 * wave(t, 0.68) * k))
    nudge(p, "hips", (0, 0, 5 * wave(t, 0.68) * k))


@wins("yuna", sway=0.8)
def yuna_win(p, t, k):
    """Arms wide like a ballerina, up on the toes."""
    arms(p, k, hand=(0.92, 0.36, 0.42), elbow=(1, -0.4, -0.2), palm=-50.0)
    nudge(p, "chest", (0, 9 * wave(t, 1.0) * k, 6 * wave(t, 1.0) * k))
    nudge(p, "head", (-5 * k, 0, 9 * wave(t, 1.0) * k))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 26 * k


@wins("kai", sway=1.2)
def kai_win(p, t, k):
    """A jump with the fist first."""
    fist(p, "right", k)
    raised(p, "left", (0.46, -0.34, 0.40), k, palm=0.0, elbow=(0.8, -0.4, -1), lift=0.05)
    nudge(p, "move", (0, hop(t, 6.2, 6.65, 0.30), 0))
    nudge(p, "chest", (-8 * k, -12 * k, 0))
    nudge(p, "head", (-7 * k, 6 * k, 0))


@wins("echo", sway=0.5)
def echo_win(p, t, k):
    """Arms go up and down in turn, by the numbers."""
    step = curve(t, [(6.2, -1), (6.32, 1), (6.55, 1), (6.67, -1), (6.9, -1), (7.02, 1), (7.3, 1)])
    for side, s in SIDES:
        raised(p, side, (0.80, 0.22 + 0.40 * s * step, 0.40), k, palm=-60.0, elbow=(1, -0.6, -0.3))
    nudge(p, "head", (0, 0, 9 * step * k))


@wins("index", sway=1.2)
def index_win(p, t, k):
    """Bounces like a rabbit, of course."""
    arms(p, k, hand=(0.46, 0.02, 0.66), elbow=(1, -0.8, -0.2), palm=-90.0)
    nudge(p, "move", (0, hop(t, 6.1, 6.4, 0.22) + hop(t, 6.48, 6.78, 0.22) + hop(t, 6.86, 7.16, 0.22), 0))
    nudge(p, "head", (-6 * k, 0, 7 * wave(t, 0.76) * k))


@wins("min", sway=0.4)
def min_win(p, t, k):
    """As calculated: one finger up, a small bow to the machine."""
    raised(p, "right", (0.66, 0.40, 0.44), k, palm=-60.0, elbow=(1, -0.6, -0.3))
    raised(p, "left", (0.16, -0.66, 0.24), k, palm=30.0, elbow=(1, 0, -0.35), lift=0.05)
    bow = pulse(t, 6.9, rise=0.24, fall=0.36)
    nudge(p, "chest", (-5 * k + 13 * bow, 0, 0))
    nudge(p, "head", (-4 * k + 6 * bow, 0, 6 * k))


@wins("orbit", sway=0.8)
def orbit_win(p, t, k):
    """Takes off for a moment."""
    up = curve(t, [(6.0, 0), (6.6, 1), (6.9, 1), (7.5, 0)])
    arms(p, k, hand=(0.90, 0.22 + 0.08 * wave(t, 0.8), 0.20), elbow=(0.4, -0.5, -1), palm=-10.0)
    nudge(p, "move", (0, 0.30 * up, 0))
    for side, s in SIDES:
        p[f"pitch.{side}"] += (24 + 8 * s) * up
    nudge(p, "head", (-6 * k, 0, 9 * wave(t, 1.6) * k))


@wins("jin", sway=0.35)
def jin_win(p, t, k):
    """Straightens the waistcoat. It was never in doubt."""
    tug = pulse(t, 6.5, 6.9, rise=0.16, fall=0.2)
    arms(p, k, hand=(0.02, -0.36 - 0.12 * tug, 0.56), elbow=(1, -0.2, -0.4), palm=0.0)
    nudge(p, "chest", (-7 * k, 0, 0))
    nudge(p, "head", (-7 * k, 0, 5 * k))


@wins("muse", sway=1.1)
def muse_win(p, t, k):
    """Rubs the paws and looks who was watching."""
    rub = wave(t, 0.28)
    for side, s in SIDES:
        raised(p, side, (-0.24, -0.28 + 0.07 * s * rub, 0.72), k, palm=-75.0, elbow=(1, -0.5, -0.3), lift=0.1)
        nudge(p, f"shoulder.{side}", (0, 0, -9 * k))
    nudge(p, "head", (0, 34 * curve(t, [(6.2, 0), (6.4, 1), (6.75, 1), (7.0, -1), (7.3, -1), (7.6, 0)]), 0))
    nudge(p, "chest", (5 * k, 0, 0))


@wins("bolt", sway=0.9)
def bolt_win(p, t, k):
    """Both biceps, twice."""
    flex = pulse(t, 6.45, 6.95, rise=0.18, fall=0.26)
    arms(p, k, hand=(0.72, 0.34 - 0.10 * flex, 0.10), elbow=(1, -0.3 - 0.2 * flex, 0), palm=20.0)
    nudge(p, "chest", (-6 * k, 7 * flex, 0))
    nudge(p, "move", (0, -0.04 * flex, 0))


@wins("patch", sway=0.9)
def patch_win(p, t, k):
    """Paws up and a wiggle from the hips."""
    arms(p, k, hand=(0.84, 0.10, 0.66), elbow=(1, -0.8, -0.2), palm=-85.0)
    wiggle = wave(t, 0.36) * k
    nudge(p, "hips", (0, 7 * wiggle, 4 * wiggle))
    nudge(p, "chest", (-5 * k, -5 * wiggle, -4 * wiggle))
    nudge(p, "head", (-4 * k, 0, 6 * wiggle))


@wins("pip", sway=1.3)
def pip_win(p, t, k):
    """Flaps as fast as it goes, and nearly flies."""
    for side, _ in SIDES:
        raised(p, side, (0.92, 0.12 + 0.34 * wave(t, 0.22), 0.16), k, palm=-10.0, elbow=(0.3, -0.5, -1))
    nudge(p, "move", (0, hop(t, 6.2, 6.6, 0.22) + hop(t, 6.7, 7.2, 0.30), 0))
    nudge(p, "head", (-7 * k, 0, 0))
