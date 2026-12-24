"""Things characters hold. The engine shows a prop only during clips that name it.

Prop space: Y is up and +Z points away from the character. Bone, position and
rotation come from the action clips, which place the hands around them.
"""
import numpy as np
from scipy.spatial import ConvexHull

from forms import tube
from paint import color

# name: (bone, translation in metres, rotation quaternion)
SOCKETS = {
    'laptop': ('hips', (0.0, 0.053, 0.239), (0.0523, 0.0, 0.0, 0.9986)),
    'tablet': ('leftHand', (0.083, -0.057, -0.027), (-0.4172, -0.5522, -0.7148, 0.1003)),
    'parcel': ('leftHand', (0.08, -0.131, 0.0), (0.5, 0.5, 0.5, 0.5)),
    'mug': ('rightHand', (-0.062, -0.062, 0.018), (-0.3162, 0.6325, 0.6325, -0.3162)),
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


def turned(profile, rgb, count=20):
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
                  [.0085] * 5, 8, 10)
    return [turned([(0, -.056), (.042, -.056), (.046, -.050), (.0495, -.012)], '#fff0dc'),
            turned([(.0495, -.012), (.0518, .014)], '#ee6f5e'),
            turned([(.0518, .014), (.0555, .053), (.0535, .056), (.0500, .053), (.0490, .044)], '#fff0dc'),
            turned([(.0490, .044), (0, .044)], '#6b3f2c'),
            (handle.v, handle.n, handle.f, np.tile(color('#fff0dc'), (len(handle.v), 1)))]


def all_props(material, hand=1.0):
    out = []
    for build in (laptop, tablet, parcel, mug):
        v, n, f, rgb = zip(*build())
        starts = np.cumsum([0] + [len(p) for p in v])
        bone, translation, rotation = SOCKETS[build.__name__]
        out.append(dict(name='prop_' + build.__name__, bone=bone, translation=tuple(np.array(translation) * hand), rotation=rotation,
                        position=np.vstack(v), normal=np.vstack(n), color=np.vstack(rgb),
                        faces=np.vstack([p + s for p, s in zip(f, starts)]), material=material))
    return out
