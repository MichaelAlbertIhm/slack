"""How every character greets, applauds, waits, asks for help and hands over a parcel."""

from __future__ import annotations

from .actions import CLIPS, clip, deliver, for_both_designs, gesture
from .motion import SIDES, blend, breathe, curve, drift, hop, layer, lean, nudge, stand, wave
from .signatures import ELBOW_IN, MUFF, POCKETS, arms, raised


def at_ease(character):
    """The first pose of the character's own idle, where one-shots start and end."""
    return CLIPS[f"idle_{character}"]["at"](0.0)


def pulse(t, *at, rise=0.12, fall=0.2, period=None):
    return sum(curve(t, [(a - rise, 0), (a, 1), (a + fall, 0)], period) for a in at)


# -------------------------------------------------------------- a greeting

GREET = 2.2


@for_both_designs
def greets(character):
    """Register a greeting: change(pose, t, k), k is 1 from 0.4 to 1.6 s."""

    def register(change):
        def pose_at(t):
            pose = at_ease(character)
            change(pose, t, curve(t, [(0.05, 0), (0.40, 1), (1.6, 1), (2.05, 0)]))
            return pose

        clip(f"greet_{character}", GREET, loop=False)(pose_at)
        return change

    return register


def waves(p, t, k, side="right", hand=(0.88, 0.26, 0.48), reach=0.12, period=0.4):
    x, y, z = hand
    swing = wave(t, period) * curve(t, [(0.3, 0), (0.5, 1), (1.4, 1), (1.65, 0)])
    raised(p, side, (x + reach * swing, y, z), k, palm=-80.0, elbow=(1, -0.5, -0.3))
    nudge(p, f"wrist.{side}", (0, 0, 16 * swing))


@greets("sora")
def sora_greet(p, t, k):
    """Two fingers off the brow and a toss of the hair."""
    flick = curve(t, [(0.7, 0), (0.95, 1), (1.6, 1), (1.9, 0)])
    raised(p, "right", (0.34 + 0.40 * flick, 0.30 - 0.14 * flick, 0.84), k, palm=-50.0, elbow=(1, -0.4, 0))
    nudge(p, "head", (-7 * k, 0, 8 * k - 14 * pulse(t, 1.0, rise=0.2, fall=0.4)))
    nudge(p, "chest", (-4 * k, 0, -3 * k))


@greets("ari")
def ari_greet(p, t, k):
    """Lifts the chin and one hand. That has to be enough."""
    lift = curve(t, [(0.2, 0), (0.45, 1), (0.9, 0.9), (1.3, 0)])
    raised(p, "right", (0.86, -0.02, 0.62), curve(t, [(0.1, 0), (0.5, 1), (1.2, 1), (1.7, 0)]), palm=-80.0, elbow=(0.8, -0.9, -0.3), lift=0.0)
    nudge(p, "head", (-15 * lift, 0, 5 * k))
    nudge(p, "chest", (-4 * lift, 0, 0))


@greets("noah")
def noah_greet(p, t, k):
    """A flutter of the sleeve, shoulders up, then a quick bow."""
    flutter = wave(t, 0.26) * curve(t, [(0.35, 0), (0.5, 1), (1.1, 1), (1.3, 0)])
    raised(p, "left", (0.78 + 0.14 * flutter, 0.60, 0.44), k, palm=-60.0)
    bow = pulse(t, 1.55, rise=0.25, fall=0.4)
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -9 * k))
    nudge(p, "chest", (3 * k + 14 * bow, 0, 0))
    nudge(p, "head", (3 * k + 10 * bow, 0, 8 * k * (1 - bow)))


@greets("rin")
def rin_greet(p, t, k):
    """Both arms up and a jump: you are here!"""
    up = hop(t, 0.42, 0.72, 1.0) + 0.7 * hop(t, 0.84, 1.10, 1.0)
    waves(p, t, k, "right", (0.70, -0.04, 0.86), 0.16, 0.36)
    waves(p, t, k, "left", (0.70, -0.04, 0.86), -0.16, 0.36)
    nudge(p, "move", (0, 0.10 * up - 0.04 * pulse(t, 0.3), 0))
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0, 0.10 * up, 0))
        p[f"pitch.{side}"] += 16 * up
    nudge(p, "chest", (-6 * k, 0, 0))
    nudge(p, "head", (-4 * k, 0, 7 * wave(t, 0.72) * k))


@greets("yuna")
def yuna_greet(p, t, k):
    """A soft wave from the elbow with a tilt of the head."""
    waves(p, t, k, "right", (0.92, 0.08, 0.64), 0.12, 0.5)
    nudge(p, "chest", (2 * k, 0, 3 * k))
    nudge(p, "head", (4 * k, 0, 12 * k))


@greets("kai")
def kai_greet(p, t, k):
    """A big arc overhead, leaning into it."""
    waves(p, t, k, "right", (0.94, 0.42, 0.40), 0.16, 0.44)
    nudge(p, "hips", (0, 0, 3 * k))
    nudge(p, "chest", (-5 * k, 0, 6 * k))
    nudge(p, "head", (-4 * k, 0, -11 * k))


@greets("echo")
def echo_greet(p, t, k):
    """The arm goes up in three clicks: hel-lo-beep."""
    clicks = curve(t, [(0.10, 0), (0.18, 0.4), (0.34, 0.4), (0.42, 0.75), (0.58, 0.75), (0.66, 1), (1.6, 1), (1.85, 0)])
    raised(p, "right", (0.90, 0.24, 0.42), clicks, palm=-80.0, elbow=(1, -0.5, -0.3), lift=0.0)
    nudge(p, "wrist.right", (0, 0, 24 * curve(t, [(0.8, 0), (0.88, 1), (1.0, 1), (1.08, -1), (1.2, -1), (1.28, 1), (1.4, 1), (1.48, 0)])))
    nudge(p, "head", (9 * pulse(t, 0.9, 1.3, rise=0.08, fall=0.1), 0, 10 * clicks))


@greets("index")
def index_greet(p, t, k):
    """Quick little hops and a very fast paw."""
    up = hop(t, 0.35, 0.6, 1.0) + hop(t, 0.66, 0.9, 0.9) + hop(t, 0.96, 1.18, 0.7)
    waves(p, t, k, "right", (0.82, 0.34, 0.50), 0.12, 0.24)
    nudge(p, "move", (0, 0.07 * up, 0))
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0, 0.07 * up, 0))
        p[f"pitch.{side}"] += 12 * up
    nudge(p, "head", (-5 * k, 0, -7 * k))


@greets("min")
def min_greet(p, t, k):
    """Straightens the glasses first, then lifts a hand: ah, good day."""
    glasses = curve(t, [(0.05, 0), (0.35, 1), (0.6, 1), (0.95, 0)])
    raised(p, "right", (-0.10, 0.34, 0.84), glasses, palm=-20.0, elbow=(0.9, -0.8, 0), lift=0.08)
    hand = curve(t, [(0.6, 0), (0.95, 1), (1.65, 1), (2.05, 0)])
    raised(p, "right", (0.62, 0.02, 0.70), hand, palm=-80.0, elbow=(0.8, -0.9, -0.3), lift=0.0)
    nudge(p, "head", (4 * glasses - 5 * hand + 9 * pulse(t, 1.3), 0, 5 * hand))


@greets("orbit")
def orbit_greet(p, t, k):
    """A slow wave from far away, one foot off the ground."""
    swing = wave(t, 0.9) * curve(t, [(0.4, 0), (0.7, 1), (1.4, 1), (1.8, 0)])
    raised(p, "right", (0.88 + 0.14 * swing, 0.30, 0.44), k, palm=-80.0, elbow=(1, -0.4, -0.2))
    nudge(p, "move", (0, 0.03 * k, 0))
    nudge(p, "foot.left", (0.05 * k, 0.10 * k, -0.06 * k))
    p["pitch.left"] += 22 * k
    nudge(p, "chest", (-3 * k, 0, 5 * k))
    nudge(p, "head", (-4 * k, 0, -8 * k + 4 * swing))


@greets("jin")
def jin_greet(p, t, k):
    """An old-school bow, one hand on the chest and the other swept out."""
    bow = curve(t, [(0.3, 0), (0.75, 1), (1.15, 1), (1.7, 0)])
    raised(p, "right", (-0.36, -0.14, 0.62), k, palm=0.0, elbow=(1, -0.5, -0.3), lift=0.05)
    raised(p, "left", (0.92, -0.16, 0.46), k, palm=60.0, elbow=(1, -0.6, -0.4), lift=0.0)
    nudge(p, "hips", (6 * bow, 0, 0))
    nudge(p, "chest", (15 * bow, 0, 0))
    nudge(p, "head", (-8 * bow, 0, 0))


@greets("muse")
def muse_greet(p, t, k):
    """Wiggles the claws one after the other, head low, eyes up."""
    ripple = wave(t, 0.3) * curve(t, [(0.35, 0), (0.5, 1), (1.4, 1), (1.6, 0)])
    raised(p, "right", (0.92 + 0.08 * ripple, 0.12, 0.62), k, palm=-80.0, elbow=(1, -0.6, -0.3))
    nudge(p, "wrist.right", (14 * ripple, 0, 10 * ripple))
    nudge(p, "chest", (6 * k, 0, 3 * k))
    nudge(p, "head", (-7 * k, 9 * k, 9 * k))


@greets("bolt")
def bolt_greet(p, t, k):
    """A salute like on deck: up, hold, and snap away."""
    snap = curve(t, [(0.08, 0), (0.30, 1), (1.25, 1), (1.45, 0)])
    raised(p, "right", (0.66, 0.40, 0.60), snap, palm=-20.0, elbow=(1, 0.0, -0.1), lift=0.1)
    nudge(p, "chest", (-7 * snap, 0, 0))
    nudge(p, "move", (0, 0.012 * snap, 0))
    nudge(p, "head", (7 * pulse(t, 1.6), 0, 0))


@greets("patch")
def patch_greet(p, t, k):
    """One paw up, claws in, like the lucky cat in a shop."""
    beckon = max(0.0, wave(t, 0.5, 0.1)) * curve(t, [(0.4, 0), (0.5, 1), (1.5, 1), (1.7, 0)])
    raised(p, "right", (0.90, 0.20 - 0.14 * beckon, 0.54 + 0.10 * beckon), k, palm=-80.0, elbow=(1, -0.4, -0.2))
    nudge(p, "wrist.right", (0, 0, -24 * beckon))
    nudge(p, "chest", (0, 0, 3 * k))
    nudge(p, "head", (2 * k, 0, -12 * k))


@greets("pip")
def pip_greet(p, t, k):
    """Both flippers beat, the whole penguin rocks from foot to foot."""
    flap = wave(t, 0.28) * curve(t, [(0.3, 0), (0.45, 1), (1.4, 1), (1.65, 0)])
    rock = wave(t, 0.56) * k
    for side, _ in SIDES:
        raised(p, side, (0.92, -0.02, 0.18), k, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.22 * flap, 0))
    nudge(p, "move", (0.025 * rock, 0, 0))
    nudge(p, "hips", (0, 0, 3 * rock))
    nudge(p, "chest", (-5 * k, 0, 3 * rock))
    nudge(p, "head", (-4 * k, 0, -5 * rock))


# ---------------------------------------------------------------- applause

CLAP = 2.6


@for_both_designs
def claps(character, period=0.30, wide=0.95, high=0.0, near=0.86, tilt=6.0, bounce=0.025):
    """Register applause: the hands meet every period s; change(pose, t, k) adds the manner."""

    def register(change):
        def pose_at(t):
            pose = at_ease(character)
            k = curve(t, [(0.05, 0), (0.36, 1), (2.1, 1), (2.5, 0)])
            beat = 0.5 - 0.5 * wave(t, period, 0.25)  # 0 when the palms meet
            beat *= curve(t, [(0.36, 1), (0.5, 1), (2.05, 1), (2.2, 0.4)])
            for side, _ in SIDES:
                over = 0.05 if side == "left" else -0.05
                pose[f"hand.{side}"] = gesture(pose[f"hand.{side}"], (-0.38 + wide * beat, -0.06 + high + over, near), k, 0.1)
                layer(pose, k, **{f"elbow_{side}": (1, -0.7, -0.3), f"palm_{side}": -75.0})
                nudge(pose, f"shoulder.{side}", (0, 0, -5 * k))
            nudge(pose, "move", (0, bounce * k * beat, 0))
            nudge(pose, "chest", (-4 * k, 0, 0.4 * tilt * wave(t, 2 * period) * k))
            nudge(pose, "head", (-3 * k * beat, 0, tilt * wave(t, 2 * period) * k))
            change(pose, t, k)
            return pose

        clip(f"clap_{character}", CLAP, loop=False, loose=0.4)(pose_at)
        return change

    return register


@claps("sora", period=0.52, wide=0.6, high=0.06, tilt=0.0, bounce=0.0)
def sora_clap(p, t, k):
    """Three slow claps with the chin up: finally."""
    nudge(p, "hips", (0, 0, 3 * k))
    nudge(p, "head", (-4 * k, 0, 9 * k))


@claps("ari", period=0.60, wide=0.45, high=-0.18, tilt=0.0, bounce=0.0)
def ari_clap(p, t, k):
    """Claps because everybody does."""
    nudge(p, "chest", (8 * k, 0, 3 * k))
    nudge(p, "head", (2 * k, 11 * k, -9 * k))


@claps("noah", period=0.22, wide=0.32, high=0.08, tilt=0.0, bounce=0.01)
def noah_clap(p, t, k):
    """Very fast and nearly silent, right under the chin."""
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -6 * k))
    nudge(p, "head", (3 * k, 0, 7 * k))


@claps("rin", period=0.30, wide=1.0, high=0.0, tilt=9.0)
def rin_clap(p, t, k):
    """Claps over the beat with a hop on every second one."""
    up = sum(hop(t, a, a + 0.28, 1.0) for a in (0.6, 1.2, 1.8))
    nudge(p, "move", (0, 0.09 * up, 0))
    for side, _ in SIDES:
        nudge(p, f"foot.{side}", (0, 0.09 * up, 0))
        p[f"pitch.{side}"] += 14 * up


@claps("yuna", period=0.34, wide=0.36, high=0.06, tilt=3.0, bounce=0.01)
def yuna_clap(p, t, k):
    """Small claps beside a tilted, smiling face."""
    nudge(p, "chest", (0, 0, 3 * k))
    nudge(p, "head", (0, 0, 11 * k))


@claps("kai", period=0.36, wide=0.95, high=0.16, tilt=5.0)
def kai_clap(p, t, k):
    """Big claps above the shoulders that turn to the whole room."""
    nudge(p, "chest", (-5 * k, 7 * wave(t, 1.4) * k, 0))
    nudge(p, "head", (-3 * k, 5 * wave(t, 1.4) * k, 0))


@claps("echo", period=0.40, wide=0.8, tilt=0.0, bounce=0.0)
def echo_clap(p, t, k):
    """Exactly on the beat, one nod for every second clap."""
    nudge(p, "head", (8 * pulse(t, 0.7, 1.5, rise=0.08, fall=0.12), 0, 0))


@claps("index", period=0.20, wide=0.6, high=0.08, tilt=4.0, bounce=0.05)
def index_clap(p, t, k):
    """A blur of paws, bouncing."""
    nudge(p, "head", (-4 * k, 12 * wave(t, 1.2) * k, 0))


@claps("min", period=0.36, wide=0.5, tilt=2.0, bounce=0.01)
def min_clap(p, t, k):
    """Measured applause, a nod of professional respect."""
    nudge(p, "head", (9 * pulse(t, 0.8, 1.6, rise=0.2, fall=0.3), 0, 4 * k))


@claps("orbit", period=0.56, wide=1.2, high=0.04, tilt=4.0, bounce=0.06)
def orbit_clap(p, t, k):
    """Claps in slow motion; each one gives a little lift."""
    nudge(p, "chest", (-3 * k, 0, 0))


@claps("jin", period=0.46, wide=0.5, high=-0.04, tilt=0.0, bounce=0.0)
def jin_clap(p, t, k):
    """Slow, deep nods: well done, well done."""
    nudge(p, "head", (9 * pulse(t, 0.7, 1.4, 2.0, rise=0.25, fall=0.35), 0, 5 * k))
    nudge(p, "chest", (3 * k, 0, 0))


@claps("muse", period=0.42, wide=0.42, high=-0.02, tilt=0.0, bounce=0.0)
def muse_clap(p, t, k):
    """Slow clap with a look to the side: I could have done that too."""
    nudge(p, "chest", (4 * k, 0, 0))
    nudge(p, "head", (-4 * k, 22 * curve(t, [(0.7, 0), (1.0, 1), (1.5, 1), (1.8, 0)]), 9 * k))


@claps("bolt", period=0.38, wide=1.3, high=-0.04, tilt=3.0, bounce=0.03)
def bolt_clap(p, t, k):
    """Claps like closing a hatch; the whole body takes the hit."""
    hit = 0.5 + 0.5 * wave(t, 0.38, 0.25)
    nudge(p, "chest", (5 * hit * k, 0, 0))
    nudge(p, "head", (4 * hit * k, 0, 0))


@claps("patch", period=0.30, wide=0.6, high=-0.02, tilt=8.0)
def patch_clap(p, t, k):
    """Soft paws and a head that swings along."""
    nudge(p, "hips", (0, 0, 2 * wave(t, 0.6) * k))


@claps("pip", period=0.24, wide=1.1, high=-0.06, tilt=7.0, bounce=0.04)
def pip_clap(p, t, k):
    """Flippers slap in front of the belly, feet pattering."""
    for side, phase in (("left", 0.0), ("right", 0.5)):
        nudge(p, f"foot.{side}", (0, 0.04 * max(0.0, wave(t, 0.48, phase)) * k, 0))


# ------------------------------------------------------------ asking for help

ASK = 8.0


@for_both_designs
def asks(character):
    """Register a call for help: change(pose, t, ask, low).

    ask is 1 from 0.8 to 3.4 s, when the character looks for somebody; low is 1
    from 5 to 7 s, when nobody has come yet.
    """

    def register(change):
        def pose_at(t):
            pose = stand()
            breathe(pose, t, 2.0, 0.6)
            drift(pose, t, ASK)
            ask = curve(t, [(0.2, 0), (0.8, 1), (3.4, 1), (4.0, 0)], ASK)
            low = curve(t, [(4.4, 0), (5.1, 1), (7.0, 1), (7.7, 0)], ASK)
            seek = curve(t, [(0.6, 0), (1.0, 14), (1.9, 14), (2.3, -18), (3.1, -18), (3.6, 0)], ASK)
            nudge(pose, "chest", (0, 0.4 * seek, 0))
            nudge(pose, "head", (0, seek, 0))
            change(pose, t, ask, low)
            return pose

        clip(f"blocked_{character}", ASK)(pose_at)
        return change

    return register


def calls(p, t, ask, side="left", hand=(0.80, 0.36, 0.52), reach=0.13, period=0.4):
    """The raised arm that waves for somebody."""
    x, y, z = hand
    swing = wave(t, period) * curve(t, [(0.8, 0), (1.1, 1), (2.0, 1), (2.3, 0.1), (2.5, 0.9), (3.1, 0.9), (3.4, 0)], ASK)
    raised(p, side, (x + reach * swing, y, z), ask, palm=-80.0, elbow=(1, -0.5, -0.3), lift=0.3)
    nudge(p, f"wrist.{side}", (0, 0, 18 * swing))
    nudge(p, f"shoulder.{side}", (0, 0, -12 * ask))


@asks("sora")
def sora_blocked(p, t, ask, low):
    """Waves high with a hand on the hip and stamps; then taps a foot with folded arms."""
    raised(p, "right", (0.16, -0.66, 0.24), ask, palm=30.0, elbow=(1, 0, -0.35), lift=0.0)
    calls(p, t, ask, hand=(0.98, 0.40, 0.46), reach=0.12, period=0.5)
    stamp = curve(t, [(0.9, 0), (1.1, 1), (3.0, 1), (3.2, 0)], ASK) * max(0.0, wave(t, 0.5))
    nudge(p, "move", (0, -0.06 * stamp, 0))
    raised(p, "left", (-0.62, -0.06, 0.62), low, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)
    raised(p, "right", (-0.58, -0.20, 0.74), low, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.1)
    p["pitch.right"] -= 13 * max(0.0, wave(t, 0.4)) * curve(t, [(5.0, 0), (5.2, 1), (6.8, 1), (7.0, 0)], ASK)
    nudge(p, "chest", (-6 * ask - 4 * low, 0, -8 * ask))
    nudge(p, "head", (-5 * ask - 3 * low, -14 * low, 8 * ask + 7 * low))


@asks("ari")
def ari_blocked(p, t, ask, low):
    """Seriously? Both arms thrown out, twice; then sulks into the hoodie."""
    fling = 0.35 + 0.65 * curve(t, [(0.4, 0), (0.75, 1), (1.7, 1), (2.0, 0.1), (2.3, 1), (3.3, 1)], ASK)
    for side, _ in SIDES:
        raised(p, side, (0.98, -0.34 + 0.56 * fling, 0.50), ask, palm=70.0, elbow=(1, -0.5, -0.4), lift=0.05)
        nudge(p, f"shoulder.{side}", (0, 0, -10 * ask * fling))
    arms(p, low, **MUFF)
    nudge(p, "chest", (-8 * ask * fling + 10 * low, 0, -5 * ask))
    nudge(p, "head", (-5 * ask * fling + 6 * low, -14 * low, 4 * ask))


@asks("ari-px")
def ari_px_blocked(p, t, ask, low):
    """Seriously? Both arms thrown out, twice; then the shoulders and the head drop."""
    fling = 0.35 + 0.65 * curve(t, [(0.4, 0), (0.75, 1), (1.7, 1), (2.0, 0.1), (2.3, 1), (3.3, 1)], ASK)
    for side, _ in SIDES:
        raised(p, side, (0.98, -0.34 + 0.56 * fling, 0.50), ask, palm=70.0, elbow=(1, -0.5, -0.4), lift=0.05)
        nudge(p, f"shoulder.{side}", (0, 0, -10 * ask * fling))
    arms(p, low, (0.44, -0.80, 0.16), (1, 0, -0.5))
    nudge(p, "chest", (-8 * ask * fling + 10 * low, 0, -5 * ask))
    nudge(p, "head", (-5 * ask * fling + 6 * low, -14 * low, 4 * ask))


@asks("noah")
def noah_blocked(p, t, ask, low):
    """Panic: both sleeves flail and the feet hop; then hides the face."""
    for side, phase in (("left", 0.0), ("right", 0.5)):
        raised(p, side, (0.92, 0.36 + 0.22 * wave(t, 0.4, phase), 0.46), ask, palm=-60.0, lift=0.1)
        raised(p, side, (-0.20, 0.12, 0.88), low, palm=50.0, elbow=ELBOW_IN, lift=0.05)
        nudge(p, f"shoulder.{side}", (0, 0, -7 * ask - 9 * low))
    nudge(p, "move", (0, sum(hop(t, a, a + 0.32, 0.12) for a in (0.9, 1.35, 2.3, 2.75)) - 0.08 * low, 0))
    shake = wave(t, 0.5) * curve(t, [(5.3, 0), (5.6, 1), (6.4, 1), (6.7, 0)], ASK)
    nudge(p, "chest", (-5 * ask + 10 * low, 0, 5 * ask * wave(t, 0.8)))
    nudge(p, "head", (-4 * ask + 4 * low, 11 * shake, 0))


@asks("rin")
def rin_blocked(p, t, ask, low):
    """Both arms, jumping, impossible to overlook; then falls into a pout."""
    calls(p, t, ask, "left", (1.02, 0.02, 0.66), 0.10, 0.36)
    calls(p, t, ask, "right", (1.02, 0.02, 0.66), -0.10, 0.36)
    up = max(0.0, wave(t, 0.72)) * curve(t, [(0.9, 0), (1.2, 1), (3.0, 1), (3.3, 0)], ASK)
    nudge(p, "move", (0, 0.11 * up, 0))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 24 * up
        raised(p, side, (0.16, -0.66, 0.24), low, palm=30.0, elbow=(1, 0, -0.35), lift=0.0)
    nudge(p, "chest", (-6 * ask + 7 * low, 0, 0))
    nudge(p, "head", (-6 * ask + 4 * low, 14 * low, 8 * low))


@asks("yuna")
def yuna_blocked(p, t, ask, low):
    """A polite hand with the other one supporting the elbow; then worried hands."""
    calls(p, t, ask, hand=(0.96, 0.10, 0.66), reach=0.10, period=0.6)
    raised(p, "right", (-0.40, -0.28, 0.70), ask, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.0)
    rub = wave(t, 0.8) * low
    raised(p, "left", (-0.30, -0.22, 0.78), low, palm=0.0, elbow=(1, -0.5, -0.3), lift=0.0)
    raised(p, "right", (-0.34 + 0.03 * rub, -0.18 + 0.03 * rub, 0.86), low, palm=0.0, elbow=(1, -0.5, -0.3), lift=0.0)
    nudge(p, "chest", (4 * low, 0, -3 * ask))
    nudge(p, "head", (5 * low, 8 * low, 7 * ask + 9 * low))


@asks("kai")
def kai_blocked(p, t, ask, low):
    """Hey, over here! And then a long scratch behind the head."""
    calls(p, t, ask, hand=(0.98, 0.36, 0.42), reach=0.12, period=0.44)
    scratch = wave(t, 0.3) * curve(t, [(5.3, 0), (5.5, 1), (6.6, 1), (6.8, 0)], ASK)
    raised(p, "right", (0.72, 0.36 + 0.05 * scratch, 0.06), low, palm=-30.0, elbow=(1, 0.1, 0.2), lift=0.1)
    nudge(p, "chest", (-5 * ask + 4 * low, 0, -5 * ask + 4 * low))
    nudge(p, "head", (-4 * ask + 7 * low, 10 * low, 8 * ask - 8 * low))


@asks("echo")
def echo_blocked(p, t, ask, low):
    """Error: tries the same move three times, then hangs."""
    tries = curve(t, [(0.25, 0), (0.48, 1), (1.1, 1), (1.25, 0.3), (1.4, 1), (2.0, 1), (2.15, 0.3), (2.3, 1), (3.3, 1), (3.5, 0)], ASK)
    raised(p, "left", (0.90, 0.24, 0.42), tries, palm=-80.0, elbow=(1, -0.5, -0.3), lift=0.0)
    hang = curve(t, [(4.6, 0), (4.8, 1), (6.9, 1), (7.1, 0)], ASK)
    glitch = curve(t, [(5.5, 0), (5.56, 1), (5.66, -1), (5.74, 0), (6.2, 0), (6.26, -1), (6.34, 1), (6.42, 0)], ASK)
    nudge(p, "chest", (12 * hang, 0, 0))
    nudge(p, "head", (18 * hang, 7 * glitch, 6 * glitch))
    for side, _ in SIDES:
        nudge(p, f"hand.{side}", (0, 0, 0.20 * hang))


@asks("index")
def index_blocked(p, t, ask, low):
    """Hops up and down with both arms out to be seen; then the ears drop."""
    calls(p, t, ask, "left", (0.92, 0.04, 0.66), 0.12, 0.3)
    calls(p, t, ask, "right", (0.92, 0.04, 0.66), -0.12, 0.3)
    p["go"] = (0, sum(hop(t, at, at + 0.34, 0.26) for at in (0.9, 1.3, 2.3, 2.7)), 0)
    nudge(p, "move", (0, 0.035 * ask, 0))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 14 * ask
        raised(p, side, (-0.22, -0.20, 0.80), low, palm=0.0, elbow=(0.9, -0.6, -0.4), lift=0.0)
    nudge(p, "chest", (-5 * ask + 10 * low, 0, -4 * ask))
    nudge(p, "head", (-5 * ask + 15 * low, 0, 5 * ask - 8 * low))


@asks("min")
def min_blocked(p, t, ask, low):
    """A question, please! On tiptoe with the arm high; then no idea: both palms up."""
    calls(p, t, ask, hand=(0.96, 0.46, 0.46), reach=0.07, period=0.6)
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 16 * ask
        raised(p, side, (0.92, -0.02, 0.56), low, palm=70.0, elbow=(1, -0.6, -0.4), lift=0.0)
        nudge(p, f"shoulder.{side}", (0, 0, -13 * low))
    nudge(p, "chest", (-5 * ask - 3 * low, 0, -6 * ask))
    shake = wave(t, 0.7) * curve(t, [(5.3, 0), (5.6, 1), (6.4, 1), (6.7, 0)], ASK)
    nudge(p, "head", (-5 * ask, 10 * shake, 6 * ask - 11 * low))


@asks("orbit")
def orbit_blocked(p, t, ask, low):
    """Signals to ground control with wide slow arms; no contact, floats limp."""
    slow = wave(t, 1.3)
    for side, s in SIDES:
        raised(p, side, (0.96, 0.16 + 0.24 * slow, 0.36), ask, palm=-60.0, elbow=(1, -0.3, -0.2))
        raised(p, side, (0.62, -0.42, 0.44), low, palm=-20.0, elbow=(0.4, -0.5, -1), lift=0.0)
    nudge(p, "move", (0, 0.02 * low * (1 + wave(t, 2.0)), 0))
    nudge(p, "chest", (-5 * ask + 6 * low, 0, 4 * low * wave(t, 2.0)))
    nudge(p, "head", (-7 * ask + 11 * low, 0, 9 * low * wave(t, 2.0)))


@asks("jin")
def jin_blocked(p, t, ask, low):
    """Beckons somebody over, then leans on the lower back and sighs."""
    beckon = max(0.0, wave(t, 0.7)) * ask
    raised(p, "left", (0.92 - 0.20 * beckon, 0.20 - 0.10 * beckon, 0.62 - 0.06 * beckon), ask, palm=-100.0, elbow=(0.9, -0.8, -0.3))
    for side, _ in SIDES:
        raised(p, side, (0.30, -0.62, -0.10), low, palm=30.0, elbow=(1, 0.1, -0.8), lift=0.0)
    sigh = curve(t, [(5.0, 0), (5.6, -1), (5.9, -1), (6.6, 1), (7.0, 1), (7.6, 0)], ASK)
    nudge(p, "chest", (-5 * low + 7 * sigh, 0, 0))
    nudge(p, "head", (4 * low + 8 * sigh, 0, 6 * ask))


@asks("muse")
def muse_blocked(p, t, ask, low):
    """Psst! A paw beside the mouth, then both wave you over; and a hard think with narrow eyes."""
    psst = curve(t, [(0.2, 0), (0.7, 1), (1.6, 1), (2.0, 0)], ASK)
    here = curve(t, [(1.7, 0), (2.1, 1), (3.5, 1), (4.0, 0)], ASK)
    raised(p, "left", (0.42, 0.14, 0.78), psst, palm=-60.0, elbow=(1, -0.6, -0.2))
    raised(p, "left", (0.92 - 0.14 * max(0.0, wave(t, 0.36)), 0.06, 0.66), here, palm=-80.0, elbow=(1, -0.6, -0.2), lift=0.1)
    raised(p, "right", (0.92 - 0.14 * max(0.0, wave(t, 0.36)), 0.06, 0.66), here, palm=-80.0, elbow=(1, -0.6, -0.2), lift=0.1)
    rub = wave(t, 0.5) * low
    for side, s in SIDES:
        raised(p, side, (-0.34, -0.16, 0.78), low, palm=0.0, elbow=(0.9, -0.5, -0.4), lift=0.0)
        nudge(p, f"hand.{side}", (0, 0.05 * rub * s, 0.05 * rub * s))
        nudge(p, f"shoulder.{side}", (0, 0, -7 * low))
    side_eye = curve(t, [(5.1, 0), (5.4, 22), (5.9, 22), (6.2, -22), (6.7, -22), (7.0, 0)], ASK)
    nudge(p, "chest", (4 * ask + 7 * low, 0, 0))
    nudge(p, "head", (-4 * low, side_eye, 7 * ask + 0.2 * side_eye))


@asks("bolt")
def bolt_blocked(p, t, ask, low):
    """Signals like a ship, then stamps and lets the shoulders hang."""
    calls(p, t, ask, hand=(0.94, 0.28, 0.40), reach=0.10, period=0.8)
    stamp = curve(t, [(4.5, 0), (4.75, 1), (4.88, 0)], ASK)
    jolt = curve(t, [(4.85, 0), (4.95, 1), (5.3, 0)], ASK)
    nudge(p, "foot.right", (0, 0.13 * stamp, 0.02 * stamp))
    nudge(p, "move", (0, -0.03 * jolt - 0.02 * low, 0))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, 9 * low))
        nudge(p, f"hand.{side}", (0.02 * low, 0, 0.16 * low))
    nudge(p, "chest", (-4 * ask + 10 * low + 4 * jolt, 0, -4 * ask))
    nudge(p, "head", (10 * low, 10 * low * wave(t, 1.0) * curve(t, [(5.4, 0), (5.7, 1), (6.4, 1), (6.7, 0)], ASK), 5 * ask))


@asks("patch")
def patch_blocked(p, t, ask, low):
    """Paws at the air for attention; then hangs the head and washes a cheek."""
    calls(p, t, ask, hand=(0.96, 0.18, 0.46), reach=0.10, period=0.4)
    rub = wave(t, 0.5) * curve(t, [(5.2, 0), (5.4, 1), (6.7, 1), (6.9, 0)], ASK)
    raised(p, "right", (0.06, 0.10 + 0.10 * rub, 0.96), low, palm=40.0, elbow=(1, -0.8, -0.1), lift=0.1)
    nudge(p, "chest", (5 * low, 0, -4 * ask))
    nudge(p, "head", (9 * low + 3 * rub, 0, 6 * ask + 9 * low))


@asks("pip")
def pip_blocked(p, t, ask, low):
    """Flaps with both flippers, cannot take off, sinks into itself."""
    flap = wave(t, 0.3) * ask
    for side, _ in SIDES:
        raised(p, side, (0.94, 0.02, 0.20), ask, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"hand.{side}", (0.02 * low, 0.24 * flap, 0.12 * low))
        nudge(p, f"shoulder.{side}", (0, 0, 8 * low))
    nudge(p, "move", (0, 0.025 * abs(flap) - 0.05 * low, 0))
    shake = curve(t, [(5.4, 0), (5.7, 14), (6.05, -14), (6.4, 9), (6.7, 0)], ASK)
    nudge(p, "chest", (-7 * ask + 9 * low, 0, 0))
    nudge(p, "head", (-6 * ask + 12 * low, shake, 0))


# ------------------------------------------------------------ handing it over

HAND_OVER = 4.0


@for_both_designs
def gives(character):
    """Register a delivery: change(pose, t, give, bow) moves the body; the parcel keeps both hands."""

    def register(change):
        def pose_at(t):
            pose = deliver(t)
            give = curve(t, [(0.8, 0), (1.2, 1), (2.7, 1), (3.3, 0)], HAND_OVER)
            bow = curve(t, [(1.6, 0), (1.95, 1), (2.3, 1), (2.65, 0)], HAND_OVER)
            change(pose, t, give, bow)
            return pose

        clip(f"deliver_{character}", HAND_OVER, loose=0.0, props=["parcel"])(pose_at)
        return change

    return register


def carry(p, x=0.0, y=0.0, z=0.0):
    """Move the parcel; x is towards the character's left."""
    for side, s in SIDES:
        nudge(p, f"hand.{side}", (x * s, y, z))


@gives("sora")
def sora_deliver(p, t, give, bow):
    """No bow. Here you go, you are welcome."""
    nudge(p, "chest", (-12 * bow - 3 * give, 0, 0))
    nudge(p, "head", (-15 * bow, 0, 9 * give))


@gives("ari")
def ari_deliver(p, t, give, bow):
    """Holds it out, looks the other way."""
    nudge(p, "chest", (-7 * bow, 0, 0))
    nudge(p, "head", (-10 * bow, 24 * give, -6 * give))


@gives("noah")
def noah_deliver(p, t, give, bow):
    """Hides behind the parcel and peeps over it."""
    shy = curve(t, [(0.2, 1), (1.0, 0), (3.0, 0), (3.6, 1)], HAND_OVER)
    carry(p, y=0.14 * shy)
    nudge(p, "head", (6 * shy + 4 * bow, 0, 5 * give))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -6))


@gives("rin")
def rin_deliver(p, t, give, bow):
    """Ta-da! Up high, then under your nose."""
    nudge(p, "chest", (-16 * bow, 0, 5 * wave(t, 0.8) * give))
    nudge(p, "head", (-18 * bow, 0, -7 * wave(t, 0.8) * give))
    carry(p, y=0.12 * bow)


@gives("yuna")
def yuna_deliver(p, t, give, bow):
    """A deep, unhurried bow."""
    nudge(p, "hips", (3 * bow, 0, 0))
    nudge(p, "head", (0, 0, 9 * give * (1 - bow)))


@gives("kai")
def kai_deliver(p, t, give, bow):
    """Bounces it once and offers it with a grin."""
    toss = hop(t, 0.30, 0.62, 1.0)
    carry(p, y=0.12 * toss)
    nudge(p, "chest", (-9 * bow, 0, 4 * give))
    nudge(p, "head", (-6 - 8 * bow - 4 * toss, 0, -9 * give))


@gives("echo")
def echo_deliver(p, t, give, bow):
    """Package. Recipient. Confirm: two exact nods."""
    nudge(p, "chest", (-9 * bow, 0, 0))
    nudge(p, "head", (-15 * bow + 10 * pulse(t, 1.75, 2.1, rise=0.08, fall=0.12, period=HAND_OVER), 0, 0))


@gives("index")
def index_deliver(p, t, give, bow):
    """Special delivery! Cannot keep the feet still."""
    shake = wave(t, 0.25) * curve(t, [(1.5, 0), (1.7, 1), (2.4, 1), (2.6, 0)], HAND_OVER)
    nudge(p, "move", (0, 0.03 * abs(shake), 0))
    nudge(p, "chest", (-10 * bow, 0, 0))
    nudge(p, "head", (-15 * bow, 0, 5 * shake))


@gives("min")
def min_deliver(p, t, give, bow):
    """Reads the label once more before letting go."""
    check = curve(t, [(0.5, 1), (0.9, 0), (3.4, 0), (3.8, 1)], HAND_OVER)
    nudge(p, "head", (9 * check - 4 * bow, 5 * check, 6 * check))
    carry(p, y=0.06 * check)


@gives("orbit")
def orbit_deliver(p, t, give, bow):
    """The parcel weighs nothing and wants to leave."""
    float_up = 0.5 - 0.5 * wave(t, 2.0, 0.25)
    carry(p, y=0.10 * float_up)
    nudge(p, "chest", (-10 * bow, 0, 3 * wave(t, 4.0)))
    nudge(p, "head", (-14 * bow - 5 * float_up, 0, 5 * wave(t, 4.0)))


@gives("jin")
def jin_deliver(p, t, give, bow):
    """Heavy for these old bones; a nod instead of a bow."""
    nudge(p, "hips", (4, 0, 0))
    nudge(p, "chest", (4 - 7 * bow, 0, 0))
    nudge(p, "head", (-6, 0, 5 * give))


@gives("muse")
def muse_deliver(p, t, give, bow):
    """Offers it, pulls it back for a moment, then gives it up."""
    tease = curve(t, [(1.4, 0), (1.62, 1), (2.0, 1), (2.25, 0)], HAND_OVER)
    carry(p, z=-0.20 * tease)
    nudge(p, "chest", (-9 * bow - 4 * tease, 9 * tease, 0))
    nudge(p, "head", (-12 * bow, -7 * tease, 11 * give))


@gives("bolt")
def bolt_deliver(p, t, give, bow):
    """Lifts it like an anchor and sets it before you: thud."""
    heave = curve(t, [(0.6, 0), (1.0, 1), (1.2, 0)], HAND_OVER)
    thud = curve(t, [(1.2, 0), (1.32, 1), (1.7, 0)], HAND_OVER)
    carry(p, y=0.16 * heave - 0.05 * thud)
    nudge(p, "chest", (-9 * heave + 5 * thud - 9 * bow, 0, 0))
    nudge(p, "head", (-13 * bow + 5 * thud, 0, 0))


@gives("patch")
def patch_deliver(p, t, give, bow):
    """Sniffs at it, then parts with it."""
    sniff = pulse(t, 0.25, 0.5, 3.75, rise=0.1, fall=0.13, period=HAND_OVER)
    nudge(p, "head", (6 * sniff - 9 * bow, 0, 11 * give))
    nudge(p, "chest", (-6 * bow, 0, 0))


@gives("pip")
def pip_deliver(p, t, give, bow):
    """Waddles in place, proud of the post."""
    rock = wave(t, 1.0)
    nudge(p, "move", (0.015 * rock, 0, 0))
    nudge(p, "hips", (0, 0, 2 * rock))
    nudge(p, "chest", (-11 * bow, 0, -2 * rock))
    nudge(p, "head", (-14 * bow, 0, -4 * rock))


# ----------------------------------------------------------- waiting for a turn

QUEUE = 8.0


@for_both_designs
def queues(character, side=0.7):
    """Register a way to wait: change(pose, t), looping after 8 s; side is the leg that rests."""

    def register(change):
        def pose_at(t):
            pose = stand()
            breathe(pose, t, 2.0, 0.6)
            drift(pose, t, QUEUE)
            lean(pose, side * curve(t, [(0, 1), (3.4, 1), (4.2, -1), (7.2, -1), (7.9, 1)], QUEUE))
            change(pose, t)
            return pose

        clip(f"wait_{character}", QUEUE, loose=0.4)(pose_at)
        return change

    return register


def during(t, start, end, ease=0.35):
    return curve(t, [(start, 0), (start + ease, 1), (end - ease, 1), (end, 0)], QUEUE)


def taps(p, side, t, start, end, period=0.4):
    """The toes tap while the heel stays down."""
    p[f"pitch.{side}"] -= 14 * max(0.0, wave(t, period)) * during(t, start, end, 0.15)


def glances(p, t, *keys):
    yaw = curve(t, list(keys), QUEUE)
    nudge(p, "chest", (0, 0.3 * yaw, 0))
    nudge(p, "head", (0, yaw, 0.25 * yaw))


@queues("sora", side=1.0)
def sora_wait(p, t):
    """Folded arms, tapping foot. She does not queue."""
    raised(p, "left", (-0.62, -0.06, 0.62), 1.0, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.0)
    raised(p, "right", (-0.58, -0.20, 0.74), 1.0, palm=0.0, elbow=(1, -0.5, -0.2), lift=0.0)
    taps(p, "right", t, 0.4, 3.0)
    glances(p, t, (0.4, 0), (0.9, 20), (3.0, 18), (3.8, 0), (4.6, -18), (6.4, -16), (7.2, 0))
    nudge(p, "chest", (-5, 0, 0))
    nudge(p, "head", (-3, 0, 0))


@queues("ari", side=1.0)
def ari_wait(p, t):
    """Hands in the pocket; kicks at a stone that is not there, then throws up the arms: how long?"""
    arms(p, 1.0, **MUFF)
    kick = curve(t, [(1.6, 0), (2.0, -0.5), (2.25, 1), (2.8, 0)], QUEUE)
    nudge(p, "foot.right", (0, 0.05 * abs(kick), 0.12 * kick))
    nudge(p, "chest", (6, 0, 0))
    nudge(p, "head", (5 * during(t, 1.2, 3.4), 0, -7))
    glances(p, t, (3.8, 0), (4.4, -22), (6.4, -20), (7.1, 0))
    k = during(t, 5.0, 7.2, 0.35)
    for side, _ in SIDES:
        raised(p, side, (0.90, -0.10, 0.54), k, palm=70.0, elbow=(1, -0.6, -0.4), lift=0.0)
    nudge(p, "chest", (-10 * k, 0, 0))
    nudge(p, "head", (-7 * k, 0, 7 * k))


@queues("ari-px", side=1.0)
def ari_px_wait(p, t):
    """Kicks at a stone that is not there, then throws up the arms: how long?"""
    kick = curve(t, [(1.6, 0), (2.0, -0.5), (2.25, 1), (2.8, 0)], QUEUE)
    nudge(p, "foot.right", (0, 0.05 * abs(kick), 0.12 * kick))
    nudge(p, "chest", (6, 0, 0))
    nudge(p, "head", (5 * during(t, 1.2, 3.4), 0, -7))
    glances(p, t, (3.8, 0), (4.4, -22), (6.4, -20), (7.1, 0))
    k = during(t, 5.0, 7.2, 0.35)
    for side, _ in SIDES:
        raised(p, side, (0.90, -0.10, 0.54), k, palm=70.0, elbow=(1, -0.6, -0.4), lift=0.0)
    nudge(p, "chest", (-10 * k, 0, 0))
    nudge(p, "head", (-7 * k, 0, 7 * k))


@queues("noah", side=0.3)
def noah_wait(p, t):
    """Heels together, sleeves twisted, makes room for everybody."""
    twist = wave(t, 1.0)
    for side, s in SIDES:
        p[f"hand.{side}"] = (-0.30, -0.44 + 0.05 * s * twist, 0.66)
        p[f"elbow.{side}"] = (1, -0.3, -0.5)
        nudge(p, f"shoulder.{side}", (0, 0, -5 - 6 * during(t, 4.4, 6.4)))
    nudge(p, "chest", (4 + 7 * during(t, 4.4, 6.4), 0, 0))
    glances(p, t, (0.6, 0), (1.0, 18), (1.8, 16), (2.2, -18), (3.2, -16), (3.8, 0))
    nudge(p, "head", (4 + 5 * during(t, 4.4, 6.4), 0, 0))


@queues("noah-px", side=0.3)
def noah_px_wait(p, t):
    """Stands patiently and makes room for everybody."""
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -6 * during(t, 4.4, 6.4)))
    nudge(p, "chest", (5 * during(t, 4.4, 6.4), 0, 0))
    glances(p, t, (0.6, 0), (1.0, 18), (1.8, 16), (2.2, -18), (3.2, -16), (3.8, 0))
    nudge(p, "head", (3 * during(t, 4.4, 6.4), 0, 0))


@queues("rin", side=1.0)
def rin_wait(p, t):
    """Dances to the tune in her head."""
    sway = wave(t, 1.0)
    for side, s in SIDES:
        p[f"hand.{side}"] = (0.84, -0.06 + 0.24 * s * sway, 0.52)
        p[f"elbow.{side}"] = (1, -0.5, -0.4)
        p[f"pitch.{side}"] += 10 * max(0.0, s * sway)
    nudge(p, "hips", (0, 0, 4 * sway))
    nudge(p, "chest", (0, 0, -8 * sway))
    nudge(p, "head", (-4, 0, 9 * sway))


@queues("rin-px", side=1.0)
def rin_px_wait(p, t):
    """Hands in the jacket pockets, sways to a tune until the arms have to join in."""
    sway = wave(t, 1.0)
    arms(p, 1.0, **POCKETS)
    dance = during(t, 3.4, 7.0, 0.4)
    for side, s in SIDES:
        raised(p, side, (0.84, -0.06 + 0.24 * s * sway, 0.52), dance, palm=0.0, elbow=(1, -0.5, -0.4), lift=0.0)
        p[f"pitch.{side}"] += 10 * max(0.0, s * sway)
    nudge(p, "hips", (0, 0, 4 * sway))
    nudge(p, "chest", (0, 0, -8 * sway))
    nudge(p, "head", (-4, 0, 9 * sway))


@queues("yuna", side=0.5)
def yuna_wait(p, t):
    """Hands folded, rocks gently from heel to toe and hums."""
    rock = wave(t, 2.0)
    p["hand.left"], p["hand.right"] = (-0.24, -0.58, 0.60), (-0.30, -0.52, 0.76)
    for side, _ in SIDES:
        p[f"elbow.{side}"] = (1, -0.3, -0.5)
        p[f"pitch.{side}"] += 11 * max(rock, 0)
    nudge(p, "move", (0, 0.03 * max(rock, 0), 0.03 * rock))
    nudge(p, "head", (0, 0, 9 * wave(t, 4.0)))


@queues("kai", side=0.9)
def kai_wait(p, t):
    """Loosens up like before a match: neck, shoulders, arms across."""
    swing = curve(t, [(0.4, 0), (0.9, 1), (1.4, 0), (1.9, 1), (2.4, 0), (2.9, 1), (3.4, 0)], QUEUE)
    for side, _ in SIDES:
        raised(p, side, (-0.40 + 1.36 * swing, -0.14, 0.86 - 0.50 * swing), during(t, 0.2, 3.7), palm=-40.0, elbow=(1, -0.3, -0.3), lift=0.0)
    roll = curve(t, [(4.4, 0), (4.9, 17), (5.5, 14), (6.1, -17), (6.8, -14), (7.4, 0)], QUEUE)
    nudge(p, "head", (0, 0, roll))
    nudge(p, "chest", (-5 * swing * during(t, 0.2, 3.7), 0, -0.3 * roll))


@queues("echo", side=0.0)
def echo_wait(p, t):
    """Stands by. Counts on both arms, one notch per second."""
    notch = curve(t, [(k + d, v) for k, v in ((0, 0), (1, 10), (2, 20), (3, 10), (4, 0), (5, -10), (6, -20), (7, -10)) for d in (0.0, 0.88)], QUEUE)
    nudge(p, "head", (0, notch, 0))
    nudge(p, "head", (8 * pulse(t, 3.94, 7.6, rise=0.08, fall=0.1, period=QUEUE), 0, 0))
    swap = curve(t, [(k + d, v) for k, v in ((0, -1), (1, 1), (2, -1), (3, 1), (4, -1), (5, 1), (6, -1), (7, 1)) for d in (0.0, 0.84)], QUEUE)
    for side, s in SIDES:
        up = 0.5 + 0.5 * s * swap
        p[f"hand.{side}"] = blend((0.36, -0.72, 0.36), (0.80, -0.06, 0.60), up)
        p[f"elbow.{side}"] = (1, -0.4, -0.4)
        p[f"palm.{side}"] = -40.0 * up
    nudge(p, "chest", (0, 0, -3 * swap))


@queues("index", side=0.4)
def index_wait(p, t):
    """Soon? Now? Cranes the neck on tiptoe, thumps with a foot."""
    up = during(t, 0.4, 3.4)
    nudge(p, "move", (0, 0.035 * up, 0))
    for side, _ in SIDES:
        p[f"pitch.{side}"] += 14 * up
        p[f"hand.{side}"] = (-0.10, -0.24, 0.74)
        p[f"elbow.{side}"] = (0.9, -0.5, -0.5)
    glances(p, t, (0.6, 0), (1.0, 24), (1.8, 22), (2.2, -24), (3.0, -22), (3.5, 0))
    taps(p, "left", t, 4.4, 7.0, 0.24)
    nudge(p, "head", (-6 * up, 0, 7 * during(t, 4.4, 7.0)))


@queues("min", side=0.8)
def min_wait(p, t):
    """Reads whatever hangs on the wall and follows it with a finger."""
    for side, _ in SIDES:
        p[f"hand.{side}"] = (0.30, -0.84, 0.16)
        p[f"elbow.{side}"] = (0.4, 0, -1)
    read = curve(t, [(0.4, 0), (1.0, 20), (2.2, 6), (2.5, 20), (3.7, 6), (4.6, -16), (6.8, -14), (7.6, 0)], QUEUE)
    closer = during(t, 0.8, 3.8, 0.5)
    nudge(p, "chest", (6 * closer, 0.3 * read, 0))
    nudge(p, "head", (-7 * closer, read, 4 * closer))
    finger = during(t, 1.0, 4.0, 0.4)
    raised(p, "left", (0.62 + 0.014 * read, 0.22, 0.70), finger, palm=-40.0)
    glasses = during(t, 4.8, 6.8, 0.4)
    raised(p, "right", (-0.06, 0.32, 0.84), glasses, palm=-20.0, elbow=(0.9, -0.8, 0), lift=0.08)


@queues("orbit", side=0.2)
def orbit_wait(p, t):
    """The arms float up on their own and have to be called back."""
    up = curve(t, [(0.4, 0), (4.6, 1), (5.2, 1), (5.9, 0)], QUEUE)
    for side, _ in SIDES:
        raised(p, side, (0.90, 0.04, 0.30), up, palm=-20.0, elbow=(0.4, -0.5, -1), lift=0.0)
    noticed = curve(t, [(4.6, 0), (4.9, 1), (5.6, 1), (6.2, 0)], QUEUE)
    nudge(p, "head", (-9 * up * (1 - noticed) + 8 * noticed, 22 * noticed, 6 * wave(t, 8.0)))
    nudge(p, "chest", (-3 * up, 0, 0))


@queues("jin", side=0.5)
def jin_wait(p, t):
    """Hands folded, rocking on the heels; looks at the watch, no hurry."""
    rock = wave(t, 4.0)
    for side, _ in SIDES:
        p[f"hand.{side}"] = (-0.24, -0.52, 0.68)
        p[f"elbow.{side}"] = (1, -0.3, -0.5)
        p[f"pitch.{side}"] += 9 * max(rock, 0)
    nudge(p, "move", (0, 0.022 * max(rock, 0), 0.025 * rock))
    nudge(p, "chest", (-4 - 2 * rock, 0, 0))
    nudge(p, "head", (7 * pulse(t, 5.4, 5.9, rise=0.2, fall=0.3, period=QUEUE), 9 * wave(t, 8.0), 0))
    k = during(t, 1.4, 4.6, 0.45)
    raised(p, "left", (0.16, -0.06, 0.82), k, palm=30.0, elbow=(1, -0.4, -0.2), lift=0.1)
    nudge(p, "head", (5 * k, 10 * k, 5 * k))
    shrug = during(t, 4.7, 6.6, 0.4)
    for side, _ in SIDES:
        raised(p, side, (0.84, -0.20, 0.50), shrug, palm=70.0, elbow=(1, -0.6, -0.4), lift=0.0)


@queues("muse", side=0.9)
def muse_wait(p, t):
    """Counts the people in front, plans a short cut."""
    count = pulse(t, 0.9, 1.5, 2.1, 2.7, rise=0.16, fall=0.2, period=QUEUE)
    k = during(t, 0.3, 3.3)
    raised(p, "right", (0.24 + 0.05 * wave(t, 2.4) * k, -0.02 + 0.14 * count, 0.86), k, palm=-60.0, elbow=(1, -0.6, -0.2))
    rub = wave(t, 0.4) * during(t, 4.2, 7.2)
    for side, s in SIDES:
        raised(p, side, (-0.34, -0.20 + 0.05 * rub * s, 0.76), during(t, 4.0, 7.4), palm=0.0, elbow=(0.9, -0.5, -0.4), lift=0.0)
    glances(p, t, (4.2, 0), (4.5, 24), (5.3, 22), (5.7, -24), (6.6, -22), (7.1, 0))
    nudge(p, "chest", (6 * during(t, 4.0, 7.4), 0, 0))


@queues("bolt", side=0.2)
def bolt_wait(p, t):
    """Stands like a lighthouse; one hand over the lens, the helmet sweeps once around."""
    arms(p, 1.0, (0.50, -0.78, 0.04), (1, 0, -0.35))  # clear of the pouch
    sweep = curve(t, [(0.6, 0), (2.0, 32), (2.6, 32), (5.2, -32), (5.8, -32), (7.4, 0)], QUEUE)
    nudge(p, "chest", (-5, 0.3 * sweep, 0))
    nudge(p, "head", (0, sweep, 0))
    k = during(t, 1.0, 6.6, 0.6)
    raised(p, "left", (0.60, 0.30, 0.68), k, palm=-10.0, elbow=(1, -0.2, -0.2))


@queues("patch", side=0.7)
def patch_wait(p, t):
    """Washes a paw; there is always time for that."""
    k = during(t, 0.5, 4.4, 0.5)
    lick = wave(t, 0.6) * during(t, 1.0, 4.0)
    raised(p, "right", (0.02, 0.06 + 0.10 * lick, 0.96), k, palm=40.0, elbow=(1, -0.8, -0.1), lift=0.1)
    nudge(p, "head", (6 * k + 5 * lick, -8 * k, 9 * k))
    yawn = curve(t, [(5.0, 0), (5.7, 1), (6.4, 1), (7.0, 0)], QUEUE)
    nudge(p, "chest", (-7 * yawn, 0, 0))
    nudge(p, "head", (-10 * yawn, 0, 5 * yawn))
    for side, _ in SIDES:
        nudge(p, f"shoulder.{side}", (0, 0, -12 * yawn))


@queues("pip", side=0.0)
def pip_wait(p, t):
    """Shuffles from foot to foot, flippers half out."""
    rock = wave(t, 0.8)
    for side, s in SIDES:
        raised(p, side, (0.72, -0.56, 0.20), 1.0, palm=-10.0, elbow=(0.2, -0.6, -1), lift=0.0)
        nudge(p, f"foot.{side}", (0, 0.045 * max(0.0, -s * rock), 0))
    nudge(p, "move", (0.03 * rock, 0, 0))
    nudge(p, "hips", (0, 0, -3 * rock))
    nudge(p, "chest", (0, 0, 5 * rock))
    nudge(p, "head", (0, 14 * wave(t, 8.0), -3 * rock))
