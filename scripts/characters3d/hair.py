"""Hair built from large clean locks laid over a smooth cap."""
import numpy as np

from forms import grid, join, strand, unit
from model import HAIR


class Scalp:
    """The rounded volume that hair lies on."""

    def __init__(self, center=(0, .812, -.012), radii=(.250, .252, .244), whorl=(180, 72)):
        self.center, self.radii, self.whorl = np.array(center, float), np.array(radii, float), whorl

    def direction(self, azimuth, elevation):
        a, e = np.radians(azimuth), np.radians(elevation)
        return np.array([np.sin(a) * np.cos(e), np.sin(e), np.cos(a) * np.cos(e)])

    def surface(self, d, lift):
        """Below the equator hair hangs instead of curling under the skull."""
        d = unit(d)
        flat = np.linalg.norm(d[:, [0, 2]], axis=1, keepdims=True)
        hang = np.where(d[:, 1:2] < 0, np.maximum(flat, 1 - .42 * d[:, 1:2] ** 2) / np.maximum(flat, 1e-6), 1)
        p = d * [1, 1, 1]
        p[:, [0, 2]] *= hang
        return self.center + p * (self.radii + np.asarray(lift)[:, None])

    def cap(self, front=22, back=-32, side=-12, grow=0.0):
        """The hair under the locks. It ends at a hairline: high in front, low behind."""
        azimuth = np.linspace(0, 360, 33)[:-1]
        turn = np.cos(np.radians(azimuth))
        line = np.where(turn > 0, side + (front - side) * np.clip(turn * 1.5, 0, 1) ** 1.5, side + (back - side) * np.abs(turn))
        rows = []
        for t in np.linspace(0, 1, 11):
            d = np.array([self.direction(a, 90 + (e - 90) * t) for a, e in zip(azimuth, line)])
            rows.append(self.surface(d, np.full(len(d), grow)))
        # Tuck the edge back into the head.
        d = np.array([self.direction(a, e - 3) for a, e in zip(azimuth, line)])
        rows.append(self.surface(d, np.full(len(d), -.045)))
        return grid(np.array(rows))

    def lock(self, azimuth, elevation, width, depth=.026, lift=.004, puff=.010, flick=0.0, start=None, swirl=0.0,
             count=13, belly=.45, soft=.35, begin=0.0):
        """One lock from the whorl (or start) down to a tip at (azimuth, elevation)."""
        a = self.direction(*(start or self.whorl))
        b = self.direction(azimuth, elevation)
        t = np.linspace(begin, 1, 9)[:, None]
        gap = np.arccos(np.clip(a @ b, -1, 1))
        d = (np.sin((1 - t) * gap) * a + np.sin(t * gap) * b) / np.sin(gap)
        if swirl:
            across = np.cross(a, b) / np.linalg.norm(np.cross(a, b))
            d = d + across * np.sin(np.pi * np.maximum(t, 0) ** 1.6) * swirl
        u = t[:, 0]
        path = self.surface(d, lift + puff * np.sin(np.pi * u) + flick * np.maximum(u - .6, 0) ** 2 * 6.25)
        k = np.linspace(0, 1, 9)
        shape = np.where(k < belly, .42 + .58 * np.sin(k / belly * np.pi / 2),
                         1 - np.maximum((k - belly) / (1 - belly), 0) ** 2.3)
        # Pinched shut at the root, so that no open end shows at the whorl.
        shape[0] = .05
        return strand(path, width * shape, depth * np.minimum(shape * 1.15, 1), self.center, count,
                      soften=(self.center, soft))


def curl(path, widths, depths, center, count=14, soft=.25):
    """A free lock through given points."""
    return strand(path, widths, depths, center, count, soften=(np.asarray(center, float), soft))


def add_hair(c, forms, paint, weights='head'):
    c.add(join(*forms), paint, weights, HAIR)
