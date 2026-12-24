"""Colours: hex strings in, linear RGB out."""
import numpy as np


def color(value):
    """'#rrggbb' to linear RGB."""
    if not isinstance(value, str):
        return np.asarray(value, float)
    s = np.array([int(value[i:i + 2], 16) for i in (1, 3, 5)]) / 255
    return np.where(s <= .04045, s / 12.92, ((s + .055) / 1.055) ** 2.4)


def mix(a, b, t):
    return color(a) + (color(b) - color(a)) * np.asarray(t, float)[..., None]


def bands(first, *rest):
    """Hard colour changes along a form: bands(red, (.4, white), (.6, red))."""
    def paint(form):
        rgb = np.tile(color(first), (len(form.v), 1))
        for start, c in rest:
            rgb[form.s > start] = color(c)
        return rgb
    return paint
