"""Road wheel: 235-section tyre with tread grooves, ten-spoke alloy, disc, caliper.

Axle along x, outer face toward +x, centre at the origin. Radius .36 m."""
import numpy as np
from .mesh import Part, merge, STYLE
from .prims import lathe, superquadric, tube, orient_outward
from .mesh import quad_grid


# Round three: 18.5-inch class rims (bead radius .254, 70 % of the tyre diameter) on a lower-profile tyre.
RIM_K = .254 / .232


def _sidewall(r):
    """Maps the round-two sidewall radius (bead .232 .. tread .36) onto the bigger rim."""
    return .254 + (r - .232) * (.36 - .254) / (.36 - .232)


def tyre_profile(lod):
    W = .1175
    if lod == 0:
        side = [(-.093, .232), (-.104, .250), (-.113, .272), (-.118, .296), (-.118, .316), (-.113, .334), (-.104, .348), (-.090, .3572)]
        tread = [(-.072, .36), (-.050, .36), (-.050, .3505), (-.041, .3505), (-.041, .36),
                 (-.0045, .36), (-.0045, .3505), (.0045, .3505), (.0045, .36),
                 (.041, .36), (.041, .3505), (.050, .3505), (.050, .36), (.072, .36)]
    else:
        side = [(-.093, .232), (-.113, .272), (-.118, .310), (-.104, .348), (-.088, .358)]
        tread = [(-.06, .36), (.06, .36)]
    side = [(a, _sidewall(r)) for a, r in side]
    outer = [(-a, r) for a, r in side[::-1]]
    return side + tread + outer


def build_wheel(lod=0):
    segs = 40 if lod == 0 else 18
    parts = []
    tp = tyre_profile(lod)
    tyre = lathe(tp, segs, STYLE['rubber'], smooth_angle=38, name='tyre')
    parts.append(tyre)
    # rim: outer lip, a dish down to the spoke seat and the inner barrel
    rim_prof = [(.093, .232), (.100, .2375), (.1055, .2345), (.1045, .2265), (.097, .2215), (.090, .214),
                (.060, .212), (-.085, .212), (-.093, .2265), (-.095, .232)] if lod == 0 else \
               [(.093, .232), (.105, .233), (.096, .218), (-.085, .212), (-.095, .232)]
    rim_prof = [(a, r * RIM_K) for a, r in rim_prof]
    # walking this profile from the outer bead inward, outside (visible) is on the left
    rim = lathe(rim_prof[::-1], segs, STYLE['rim'], smooth_angle=35, name='rim')
    # fix facing: barrel and lip face away from the axle on the visible side
    parts.append(orient_outward(rim, np.array([0, 0, 0])))
    # hub face and centre cap
    hub_prof = [(.048, 0.0), (.050, .018), (.050, .030), (.066, .034), (.074, .040), (.078, .062), (.076, .074), (.060, .078)] if lod == 0 else \
               [(.052, 0.0), (.054, .03), (.074, .045), (.074, .075), (.06, .078)]
    hub = lathe(hub_prof[::-1], segs if lod == 0 else 12, STYLE['rim'], smooth_angle=40, name='hub')
    parts.append(hub)
    if lod == 0:
        cap = lathe([(.0505, 0.0), (.0505, .028)][::-1], 16, STYLE['gloss_black'], name='cap')
        parts.append(cap)
    # spokes: five twin spokes, slightly concave toward the rim
    n_pairs = 5
    for k in range(n_pairs):
        for off in (-.115, .115):
            ang = 2 * np.pi * k / n_pairs + off
            ca, sa = np.cos(ang), np.sin(ang)
            radial = np.array([0, ca, sa]); tang = np.array([0, -sa, ca])
            n_seg = 5 if lod == 0 else 2
            ts = np.linspace(0, 1, n_seg + 1)
            rr = .066 + (.214 * RIM_K - .066) * ts
            ax = .074 + .018 * ts ** 1.6 + .008 * np.sin(ts * np.pi) * -1
            wid = (.026 - .008 * ts) / 2
            dep = (.030 - .010 * ts) / 2
            # 4-sided section: front face rounded by an extra mid vertex
            secs = []
            for i in range(n_seg + 1):
                c = np.array([ax[i], 0, 0]) + radial * rr[i]
                sec = [c + np.array([dep[i], 0, 0]) * .9 - tang * wid[i] * .55,
                       c + np.array([dep[i], 0, 0]) * 1.15,
                       c + np.array([dep[i], 0, 0]) * .9 + tang * wid[i] * .55,
                       c + tang * wid[i],
                       c - np.array([dep[i], 0, 0]) + tang * wid[i] * .7,
                       c - np.array([dep[i], 0, 0]) - tang * wid[i] * .7,
                       c - tang * wid[i]]
                secs.append(sec)
            P = np.array(secs)
            V, T = quad_grid(P, closed_v=True)
            sp = Part('spoke', V, T, STYLE['rim'], smooth_angle=50)
            parts.append(orient_outward(sp, np.array([ax.mean(), 0, 0]) + radial * rr.mean()))
    if lod == 0:
        # lug nuts
        for k in range(5):
            ang = 2 * np.pi * (k + .5) / 5
            c = np.array([.078, np.cos(ang) * .044, np.sin(ang) * .044])
            nut = lathe([(.0, .0), (0, .0085), (.012, .0085), (.014, .006), (.014, 0.0)][::-1], 6, STYLE['chrome'], name='nut', smooth_angle=20)
            nut.v = nut.v + c
            parts.append(nut)
    # brake disc (spins with the wheel)
    disc_prof = [(-.040, .095), (-.040, .180), (-.014, .180), (-.014, .095), (.03, .085), (.03, .05)] if lod == 0 else \
                [(-.040, .095), (-.040, .180), (-.014, .180), (.03, .05)]
    disc = lathe(disc_prof, 28 if lod == 0 else 12, STYLE['brake_disc'], smooth_angle=30, name='disc')
    parts.append(disc)
    wheel = merge(parts, 'wheel')
    return wheel


def build_caliper(lod=0):
    """Caliper stays put while the wheel spins: centred behind the axle, upper rear."""
    nu, nv = (6, 10) if lod == 0 else (3, 6)
    ang = np.radians(140)  # measured from +y toward -z (rear)
    pos_r = .168
    c = np.array([-.026, np.cos(ang) * pos_r, -np.sin(ang) * pos_r])
    from .prims import rot_x
    cal = superquadric(c, (.030, .040, .062), .35, .35, nu, nv, STYLE['caliper'], name='caliper', rot=rot_x(-ang + np.pi / 2))
    # rotation applied about origin before translate in superquadric
    return cal
