"""Details placed through the hull charts: lamps, grilles, plates, gaps, mirrors, handles, interior."""
import numpy as np
from .mesh import Part, merge, STYLE, quad_grid
from .prims import patch_from_grid, ribbon, superquadric, tube, rot_x, rot_y, rot_z, orient_outward, lathe


def band_grid(hull, front, s0, s1, ylo, yhi, nu, nv):
    """Chart grid between two height curves ylo(s), yhi(s) over s in [s0,s1]."""
    s = np.linspace(s0, s1, nu + 1)
    lo = ylo(s) if callable(ylo) else np.full_like(s, ylo)
    hi = yhi(s) if callable(yhi) else np.full_like(s, yhi)
    t = np.linspace(0, 1, nv + 1)
    Y = lo[:, None] + (hi - lo)[:, None] * t[None, :]
    S = np.broadcast_to(s[:, None], Y.shape)
    # quantise heights so the chart reuses outline traces
    Yq = np.round(Y, 4)
    P = hull.end_point(S, Yq, front=front)
    N = hull.grad(P)
    return P, N, S, Y


def side_grid(hull, sign, z0, z1, ylo, yhi, nu, nv):
    z = np.linspace(z0, z1, nu + 1)
    lo = ylo(z) if callable(ylo) else np.full_like(z, ylo)
    hi = yhi(z) if callable(yhi) else np.full_like(z, yhi)
    t = np.linspace(0, 1, nv + 1)
    Y = lo[:, None] + (hi - lo)[:, None] * t[None, :]
    Z = np.broadcast_to(z[:, None], Y.shape)
    P = hull.side_point(Z, Y, sign)
    N = hull.grad(P)
    return P, N, Z, Y


def lamp(hull, front, s0, s1, ylo, yhi, nu, nv, style_fn, lift=.004, lens_lift=.010, lens_style=None,
         skirt=STYLE['gloss_black'], mirror=True, name='lamp'):
    """Lamp cluster on both sides: styled face, clear lens and a sealing skirt."""
    opaque, glass = [], []
    P, N, S, Y = band_grid(hull, front, s0, s1, ylo, yhi, nu, nv)
    u = (S[:-1, :-1] + S[1:, 1:]) * .5; v = (Y[:-1, :-1] + Y[1:, 1:]) * .5
    styles = style_fn((u - s0) / (s1 - s0), (v - Y[:-1, :1]) / (Y[:-1, -1:] - Y[:-1, :1] + 1e-9))
    face = patch_from_grid(P, N, lift, styles, name)[0]
    lens = patch_from_grid(P, N, lens_lift, np.full(styles.shape, lens_style if lens_style is not None else STYLE['lens']), name + '_lens', skirt_style=None)[0]
    # skirt from lens rim to the body
    sk = patch_from_grid(P, N, lens_lift, np.zeros(styles.shape, int), name + '_sk', skirt_style=skirt, skirt_depth=.003)[1]
    parts_o = [face, sk]; parts_g = [lens]
    if mirror:
        parts_o += [p.mirrored_x() for p in parts_o]
        parts_g += [p.mirrored_x() for p in parts_g]
    return parts_o, parts_g


def side_ribbon(hull, sign, zs, ys, width=.0045, lift=.0016, style=STYLE['gap']):
    P = hull.side_point(np.asarray(zs), np.asarray(ys), sign)
    N = hull.grad(P)
    return ribbon(P, N, width, lift, style)


def top_ribbon(hull, xs, zs, width=.0045, lift=.0016, style=STYLE['gap']):
    P = hull.top_point(np.asarray(xs), np.asarray(zs))
    N = hull.grad(P)
    return ribbon(P, N, width, lift, style)


def end_ribbon(hull, front, ss, ys, width=.0045, lift=.0016, style=STYLE['gap']):
    P = hull.end_point(np.asarray(ss), np.round(np.asarray(ys), 4), front=front)
    N = hull.grad(P)
    return ribbon(P, N, width, lift, style)


def mirror_pair(d, door_side=-1, lod=0):
    g = d['gh']
    zbase = g['a_base_z'] - .02
    y = g['yb'] + .085
    x = min(g['wb'] + .095, d.get('chassis_w', 9) / 2 + .012 - .10)
    L0 = lod == 0
    nu, nv = (6, 10) if L0 else (3, 6)
    parts = []
    for sgn in (1, -1):
        c = np.array([sgn * x, y, zbase - .04])
        house = superquadric(c, (.10, .058, .055), .45, .45, nu, nv, STYLE['paint'], name='mirror', rot=rot_y(sgn * .12))
        glassm = superquadric(c + np.array([0, 0, -.05]), (.088, .046, .008), .3, .3, 2 if not L0 else 3, 6 if not L0 else 8, STYLE['mirror'], name='mirror_glass', rot=rot_y(sgn * .12))
        arm = superquadric(np.array([sgn * (x - .08), y - .026, zbase - .01]), (.042, .02, .045), .4, .4, 2 if not L0 else 3, 4 if not L0 else 6, STYLE['gloss_black'], name='mirror_arm')
        door = 1 if sgn == door_side else 2
        for p in (house, glassm, arm):
            p.door[:] = door
            parts.append(p)
    return parts


def handles(hull, d, door_side=-1, lod=0):
    out = []
    y = d['belt'] - .145
    zs = [d['door_mid'] + .16]
    if d.get('rear_doors', True):
        zs.append(d['door_rear'] + .14)
    for sgn in (1, -1):
        for k, z in enumerate(zs):
            P, N, Z, Y = side_grid(hull, sgn, z - .095, z + .095, y - .013, y + .013, 4 if lod == 0 else 1, 2 if lod == 0 else 1)
            st = np.full((P.shape[0] - 1, P.shape[1] - 1), d.get('handle_style', STYLE['paint']))
            ps = patch_from_grid(P, N, .007, st, 'handle', skirt_style=STYLE['gloss_black'], skirt_depth=.002)
            door = (1 if sgn == door_side else 2) if k == 0 else 0
            for p in ps:
                p.door[:] = door
            out += ps
    return out


def interior(d, lod=0):
    """Seats, dash and wheel; visible through the glass. Driver on +x (matches the cockpit camera)."""
    g = d['gh']; belt = d['belt']
    parts = []
    nu, nv = (5, 8) if lod == 0 else (2, 4)
    seat_z = d.get('seat_z', -.08)
    for sgn in (1, -1):
        x = sgn * .40
        parts.append(superquadric((x, belt - .22, seat_z), (.25, .08, .26), .4, .4, nu, nv, STYLE['interior_light'], name='cushion'))
        back = superquadric((x, belt + .07, seat_z - .30), (.24, .30, .07), .4, .4, nu, nv, STYLE['interior_light'], name='back', rot=rot_x(-.22))
        parts.append(back)
        if lod == 0:
            parts.append(superquadric((x, belt + .33, seat_z - .36), (.13, .085, .05), .5, .5, 4, 8, STYLE['interior_light'], name='headrest', rot=rot_x(-.15)))
    if d.get('rear_seat', True):
        rz = d.get('rear_seat_z', -.86)
        parts.append(superquadric((0, belt - .04, rz), (.68, .24, .08), .4, .4, nu, nv, STYLE['interior_light'], name='rear_back', rot=rot_x(-.25)))
        if lod == 0:
            for x in (-.42, .42):
                parts.append(superquadric((x, belt + .20, rz - .06), (.12, .07, .05), .5, .5, 4, 8, STYLE['interior_light'], name='rhead'))
    dz = g['zf0'] - .58
    parts.append(superquadric((0, belt - .02, dz), (.80, .09, .22), .35, .35, nu, nv + 2, STYLE['interior'], name='dash'))
    parts.append(superquadric((0, belt - .12, dz - .55), (.11, .14, .38), .4, .4, nu, nv, STYLE['interior'], name='console'))
    # steering wheel on the cockpit camera's side
    wz = dz - .30; wy = belt + .10; wx = .40
    if lod == 0:
        ang = np.linspace(0, 2 * np.pi, 20)
        ring = np.stack([wx + .18 * np.cos(ang), wy + .18 * np.sin(ang) * np.cos(.45), wz + .18 * np.sin(ang) * np.sin(.45)], 1)
        parts.append(tube(ring, .017, 6, STYLE['interior'], name='wheel', caps=False))
        parts.append(superquadric((wx, wy, wz), (.06, .06, .03), .5, .5, 4, 8, STYLE['interior'], name='hub', rot=rot_x(.45)))
    # cabin tub (faces inward) so an open driver door shows a dark cabin, and the door card
    B = d['B']; xi = B - .29  # clear of the wheel wells
    z0 = d.get('rear_seat_z', -.86) - .22 if d.get('rear_seat', True) else seat_z - .62
    z1 = g['zf0'] - .30
    y0 = d['floor'] + .09; y1 = belt - .03
    box = np.array([[-xi, y0, z0], [xi, y0, z0], [xi, y1, z0], [-xi, y1, z0],
                    [-xi, y0, z1], [xi, y0, z1], [xi, y1, z1], [-xi, y1, z1]])
    quads = [(0, 1, 5, 4), (0, 4, 7, 3), (1, 2, 6, 5), (0, 3, 2, 1), (4, 5, 6, 7)]  # floor, sides, ends (no lid)
    tris = [(a, b, c) for a, b, c, _ in quads] + [(a, c, e) for a, _, c, e in quads]
    tub = orient_outward(Part('tub', box, tris, STYLE['interior'], smooth_angle=0), np.array([0, (y0 + y1) / 2, (z0 + z1) / 2])).flipped()
    tub.vn = None
    parts.append(tub)
    dz0, dz1 = d['door_front'] - .04, d['door_mid'] + .04
    yd0, yd1 = d['door_bottom'] + .06, belt - .02
    xd = -(B - .075)
    card = Part('door_card', [[xd, yd0, dz1], [xd, yd0, dz0], [xd, yd1, dz0], [xd, yd1, dz1]], [(0, 1, 2), (0, 2, 3)], STYLE['interior'], door=1, smooth_angle=0)
    fn = np.cross(card.v[1] - card.v[0], card.v[2] - card.v[0])
    if fn[0] < 0:
        card = card.flipped()
    parts.append(card)
    return parts


def underbody_details(d, lod=0, hull=None):
    parts = []
    Lh = d['length'] / 2
    if lod == 0:
        for x in d.get('exhaust_x', (-.55,)):
            y = d.get('exhaust_y', .27)
            zs = -Lh
            if hull is not None:
                # tip just proud of the bumper surface at this x
                zs = float(hull.trace(np.array([x, y, -Lh + .8]), np.array([x, y, -Lh - .3]))[2])
            ns = d.get('exhaust_sides', 12)
            parts.append(tube(np.array([[x, y, zs - .02], [x, y, zs + .25]]), .038, ns, STYLE['chrome'], name='exhaust'))
            parts.append(tube(np.array([[x, y, zs - .015], [x, y, zs + .05]]), .030, ns, STYLE['underbody'], name='exhaust_in', caps=True))
    return parts
