"""Things characters hold. The engine shows a prop only during clips that name it.

Prop space: Y is up and +Z points away from the character. Bone, position and
rotation come from the action clips, which place the hands around them.
"""
import numpy as np
from scipy.spatial import ConvexHull

from forms import grid, tube
from paint import color

# name: (bone, translation in metres, rotation quaternion)
SOCKETS = {
    'laptop': ('hips', (0.0, 0.053, 0.239), (0.0523, 0.0, 0.0, 0.9986)),
    'tablet': ('leftHand', (0.083, -0.057, -0.027), (-0.4172, -0.5522, -0.7148, 0.1003)),
    'parcel': ('leftHand', (0.08, -0.131, 0.0), (0.5, 0.5, 0.5, 0.5)),
    'mug': ('rightHand', (-0.062, -0.062, 0.018), (-0.3162, 0.6325, 0.6325, -0.3162)),
    'can': ('rightHand', (-0.065, -0.050, 0.0), (-0.5, 0.5, 0.5, -0.5)),
    'wrench': ('rightHand', (-0.065, -0.050, 0.0), (0.7071, 0.0, 0.0, 0.7071)),
    # The book is held like the tablet and the snack like the mug, further out so that it shows.
    'book': ('leftHand', (0.083, -0.057, -0.027), (-0.4172, -0.5522, -0.7148, 0.1003)),
    'phone': ('rightHand', (-0.080, -0.055, 0.0), (0.5, -0.5, 0.5, 0.5)),
    'bat': ('rightHand', (-0.075, -0.050, 0.0), (0.5, -0.5, 0.5, 0.5)),
    'snack': ('rightHand', (-0.105, -0.085, 0.015), (-0.3162, 0.6325, 0.6325, -0.3162)),
}


def slab(center, half, rgb, bevel=.006, tilt=0.0):
    """A box with bevelled edges; tilt leans it back about X, in degrees."""
    half, corners, normals = np.array(half, float), [], []
    bevel = min(bevel, half.min() * .8)
    for sign in np.stack(np.meshgrid([-1, 1], [-1, 1], [-1, 1]), -1).reshape(-1, 3):
        for axis in range(3):
            corners.append(sign * np.where(np.arange(3) == axis, half, half - bevel))
            normals.append(sign * (np.arange(3) == axis))
    v, n = np.array(corners), np.array(normals, float)
    f = ConvexHull(v).simplices
    cross = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
    inward = np.einsum('ij,ij->i', cross, v[f].mean(1)) < 0
    f[inward] = f[inward][:, ::-1]
    c, s = np.cos(np.radians(tilt)), np.sin(np.radians(tilt))
    turn = np.array([[1, 0, 0], [0, c, -s], [0, s, c]])
    return v @ turn.T + center, n @ turn.T, f, np.tile(color(rgb), (len(v), 1))


def laptop():
    lean = 18
    c, s = np.cos(np.radians(lean)), np.sin(np.radians(lean))

    def on_lid(up, back):
        return (0, .006 + up * c - back * s, .100 + up * s + back * c)
    return [slab((0, 0, 0), (.150, .009, .100), '#d9dde8'),
            slab((0, .0085, .022), (.128, .0025, .050), '#4a5068', .001),
            slab(on_lid(.100, 0), (.150, .100, .007), '#d9dde8', tilt=lean),
            slab(on_lid(.103, -.0065), (.136, .084, .002), '#7fe3d4', .001, lean),
            slab(on_lid(.105, .0070), (.020, .020, .002), '#ee6f5e', .001, lean)]


def tablet():
    return [slab((0, 0, 0), (.120, .090, .009), '#2f6f6c'),
            slab((0, 0, -.0085), (.106, .076, .002), '#a9f0e2', .001)]


def parcel():
    return [slab((0, 0, 0), (.135, .095, .100), '#d9a066', .008),
            slab((0, 0, 0), (.022, .0965, .1015), '#fff0dc', .008),
            slab((.080, .030, -.1000), (.034, .024, .002), '#ee6f5e', .001)]


def turned(profile, rgb, count=14):
    """A piece turned on a lathe: (radius, height) points from the bottom up the outside."""
    a = np.linspace(0, 2 * np.pi, count, endpoint=False)
    v, n, f = [], [], []
    for (r0, y0), (r1, y1) in zip(profile, profile[1:]):
        out = np.array([y1 - y0, r0 - r1]) / np.hypot(y1 - y0, r0 - r1)
        start = len(v) * count
        for r, y in ((r0, y0), (r1, y1)):
            v.append(np.c_[r * np.sin(a), np.full(count, y), r * np.cos(a)])
            n.append(np.c_[out[0] * np.sin(a), np.full(count, out[1]), out[0] * np.cos(a)])
        i, j = np.arange(count), (np.arange(count) + 1) % count
        if r0 > 0:
            f.append(np.c_[i, j, i + count] + start)
        if r1 > 0:
            f.append(np.c_[j, j + count, i + count] + start)
    v = np.vstack(v)
    return v, np.vstack(n), np.vstack(f), np.tile(color(rgb), (len(v), 1))


def mug():
    around = np.array([-1, 0, 1]) / np.sqrt(2)
    handle = tube([around * out + [0, y, 0] for out, y in ((.046, .030), (.078, .030), (.086, .000), (.072, -.028), (.044, -.030))],
                  [.0085] * 5, 6, 7)
    return [turned([(0, -.056), (.042, -.056), (.046, -.050), (.0495, -.012)], '#fff0dc'),
            turned([(.0495, -.012), (.0518, .014)], '#ee6f5e'),
            turned([(.0518, .014), (.0555, .053), (.0535, .056), (.0500, .053), (.0490, .044)], '#fff0dc'),
            turned([(.0490, .044), (0, .044)], '#6b3f2c'),
            (handle.v, handle.n, handle.f, np.tile(color('#fff0dc'), (len(handle.v), 1)))]


def painted(form, rgb):
    return form.v, form.n, form.f, np.tile(color(rgb), (len(form.v), 1))


def can():
    """A watering can with an upright handle at the back; the spout points ahead."""
    middle = np.array([0, 0, .100])
    body = [turned([(0, -.070), (.052, -.070), (.055, -.054), (.047, .046)], '#5fa8a0', 12), turned([(.047, .046), (.038, .050), (.036, .040), (0, .040)], '#3f7f7a', 12)]
    handle = tube([(0, .040, .060), (0, .042, .012), (0, 0, 0), (0, -.042, .012), (0, -.050, .052)], [.0095] * 5, 5, 6, up=(1, 0, 0))
    spout = tube([(0, -.040, .145), (0, -.016, .200), (0, .020, .256)], [.019, .013, .011], 6, 3, up=(1, 0, 0))
    rose = tube([(0, .018, .252), (0, .030, .270)], [.015, .027], 8, 2, dome=.15, up=(1, 0, 0))
    return [(v + middle, n, f, rgb) for v, n, f, rgb in body] + [painted(handle, '#f0b040'), painted(spout, '#5fa8a0'), painted(rose, '#f0b040')]


def wrench():
    jaw = [tube([(0, .100, 0), (side * .024, .112, 0), (side * .021, .146, 0)], [.013, .013, .009], 5, 3, up=(0, 0, 1)) for side in (1, -1)]
    return [slab((0, .020, 0), (.0105, .085, .0065), '#a9b0bd', .003), slab((0, -.055, 0), (.0135, .030, .0095), '#dc5f52', .004)] + [painted(j, '#a9b0bd') for j in jaw]


def book():
    """An open book: the pages face the reader (-Z), the cover faces away."""
    out = []
    for side in (1, -1):
        # Each half leans towards the reader at its outer edge.
        for center, half, rgb, bevel in (((.060, 0, .004), (.060, .080, .004), '#c4504a', .002), ((.056, 0, -.006), (.053, .073, .007), '#fff3e0', .003),
                                         ((.055, .010, -.0135), (.034, .030, .0008), '#cbb69a', .0004)):
            v, n, f, paint = slab(center, half, rgb, bevel)
            a = np.radians(14)
            turn = np.array([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]])
            v, n = v @ turn.T, n @ turn.T
            out.append((v * [side, 1, 1], n * [side, 1, 1], f if side > 0 else f[:, ::-1], paint))
    return out


def phone():
    return [slab((0, 0, 0), (.0375, .070, .006), '#3a3f55', .004), slab((0, .002, .0062), (.032, .060, .0010), '#8fe0ee', .0005),
            slab((-.018, .048, -.0068), (.011, .013, .0018), '#23263a', .001)]


def snack():
    """A rice ball with a strip of seaweed."""
    a = np.linspace(0, 2 * np.pi, 18, endpoint=False)
    r = .044 + .009 * np.cos(3 * a)
    ring = np.c_[r * np.sin(a) * 1.02, r * np.cos(a) - .004, np.zeros(18)]
    rows = [ring * [k, k, 1] + [0, 0, z] for k, z in ((.02, -.023), (.80, -.022), (1, -.012), (1, .012), (.80, .022), (.02, .023))]
    rice = grid(np.array(rows))
    return [painted(rice, '#fff8ea'), slab((0, -.031, 0), (.0185, .0225, .0250), '#2f4238', .004)]


def bat():
    """A table tennis bat: red on the palm's side (+Z), black behind."""
    a = np.linspace(0, 2 * np.pi, 12, endpoint=False)
    edge = np.c_[.068 * np.sin(a), .095 + .068 * np.cos(a), np.zeros(12)]
    out = [slab((0, 0, 0), (.013, .042, .011), '#d9a066', .004)]
    for side, rgb in ((1, '#d8433f'), (-1, '#2b2a33')):
        v = np.vstack([edge + [0, 0, .009 * side], edge, edge + [0, 0, .009 * side], [[0, .095, .009 * side]]])
        rim = np.c_[np.sin(a), np.cos(a), np.zeros(12)]
        n = np.vstack([rim, rim, np.tile([0, 0, side], (13, 1))]).astype(float)
        i, j = np.arange(12), (np.arange(12) + 1) % 12
        f = np.vstack([np.c_[i, i + 12, j + 12], np.c_[i, j + 12, j], np.c_[np.full(12, 36), i + 24, j + 24]])
        cross = np.cross(v[f[:, 1]] - v[f[:, 0]], v[f[:, 2]] - v[f[:, 0]])
        inward = np.einsum('ij,ij->i', cross, n[f].mean(1)) < 0
        f[inward] = f[inward][:, ::-1]
        out.append((v, n, f, np.tile(color(rgb), (len(v), 1))))
    return out


def all_props(material, hand=1.0):
    out = []
    for build in (laptop, tablet, parcel, mug, can, wrench, book, phone, snack, bat):
        v, n, f, rgb = zip(*build())
        starts = np.cumsum([0] + [len(p) for p in v])
        bone, translation, rotation = SOCKETS[build.__name__]
        out.append(dict(name='prop_' + build.__name__, bone=bone, translation=tuple(np.array(translation) * hand), rotation=rotation,
                        position=np.vstack(v), normal=np.vstack(n), color=np.vstack(rgb),
                        faces=np.vstack([p + s for p, s in zip(f, starts)]), material=material))
    return out
