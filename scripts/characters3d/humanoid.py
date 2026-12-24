"""Body pieces that most characters share: head form, hands, trousers and boots."""
import numpy as np

from sculpt import Sculpt, band, bezier, box, ellipsoid, loft, moved, tube

SKULL = np.array([0, .80, 0])


def head(low=(-.29, .52, -.27), high=(.29, 1.08, .29), voxel=.004):
    """A round anime head with soft cheeks and a small chin."""
    s = Sculpt(low, high, voxel)
    s.add(ellipsoid(SKULL, (.232, .240, .222)))
    s.add(ellipsoid((0, .695, .030), (.192, .112, .172)), .06)
    s.add(ellipsoid((0, .632, .085), (.085, .055, .085)), .07)
    s.both(ellipsoid((.105, .672, .105), (.075, .062, .070)), .05)
    return s


def head_distance(sculpt):
    """Trilinear lookup into a finished head, for laying decals on it."""
    from scipy.ndimage import map_coordinates

    def distance(p):
        at = (p - sculpt.low) / sculpt.voxel
        return map_coordinates(sculpt.field, at.T, order=1, mode='nearest')
    return distance


def hands():
    """Chubby mitten-like hands with readable fingers, palms down."""
    s = Sculpt((-.43, .42, -.07), (.43, .56, .08), .0032)
    s.both(tube([(.265, .49, 0), (.314, .49, 0)], [.026, .027]))
    s.both(ellipsoid((.335, .489, .002), (.037, .026, .037)), .02)
    for z, length in ((-.024, .026), (-.008, .034), (.008, .036), (.024, .030)):
        s.both(tube(bezier([(.350, .490, z), (.367 + length / 2, .491, z * 1.08), (.363 + length, .478, z * 1.05)], 6),
                    [.0130, .0130, .0115]), .006)
    s.both(tube(bezier([(.325, .486, .026), (.343, .484, .050), (.365, .480, .050)], 6), [.014, .013, .011]), .010)
    return s


def trousers():
    s = Sculpt((-.20, .02, -.16), (.20, .36, .16), .004)
    s.add(loft([(.225, .118, .088, 0), (.27, .134, .098, 0), (.345, .118, .088, 0)]))
    s.both(tube([(.070, .245, 0), (.074, .150, .002), (.076, .080, 0)], [.070, .062, .052]), .025)
    s.cut(box((0, .08, 0), (.0035, .142, .2), .002), .012)
    return s


def boots():
    s = Sculpt((-.20, -.04, -.12), (.20, .15, .20), .004)
    s.both(band((.076, .055, -.002), 1, .061, .060, .012))
    s.both(ellipsoid((.080, .018, .044), (.064, .050, .092), 2.4), .035)
    s.both(band((.076, .108, -.002), 1, .070, .014, .006), .003)
    s.cut(box((0, -.08, 0), (.3, .058, .3), .001))
    return s


def soles():
    s = Sculpt((-.20, -.04, -.12), (.20, .02, .20), .004)
    s.both(moved(loft([(-.029, .062, .096, 0), (-.010, .066, .102, 0)], 2.6), (.080, 0, .042)))
    return s
