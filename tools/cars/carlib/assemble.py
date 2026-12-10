"""Turn a design's detail spec into parts on the hull."""
import numpy as np
from .mesh import STYLE, Part
from .details import (lamp, band_grid, side_grid, side_ribbon, top_ribbon, end_ribbon, mirror_pair,
                      handles, interior, underbody_details)
from .prims import patch_from_grid, superquadric


def flat_patch(hull, front, s0, s1, ylo, yhi, nu, nv, style, lift, skirt=None, depth=.002, name='patch'):
    P, N, S, Y = band_grid(hull, front, s0, s1, ylo, yhi, nu, nv)
    st = np.full((nu, nv), style)
    return patch_from_grid(P, N, lift, st, name, skirt_style=skirt, skirt_depth=depth)


def trap(hull, pc, L0):
    """A fascia piece between four chart corners (s along the outline, y height).

    pc: front, s=((s0_bottom, s1_bottom), (s0_top, s1_top)), y=(ylo, yhi) numbers
    or callables of s, style, lift, skirt, depth, n=(nu, nv) at LOD0, mirror."""
    (a0, b0), (a1, b1) = pc['s']
    nu, nv = pc.get('n', (8, 2)) if L0 else pc.get('n1', (2, 1))
    u = np.linspace(0, 1, nu + 1); v = np.linspace(0, 1, nv + 1)
    sa = a0 + (a1 - a0) * v; sb = b0 + (b1 - b0) * v
    S = sa[None, :] + (sb - sa)[None, :] * u[:, None]
    ylo, yhi = pc['y']
    f = lambda e, x: e(x) if callable(e) else np.full_like(x, e)
    Y = f(ylo, S[:, :1]) + (f(yhi, S[:, -1:]) - f(ylo, S[:, :1])) * v[None, :]
    P = hull.end_point(S, np.round(Y, 4), front=pc['front']); N = hull.grad(P)
    st = pc['style']
    st = st(u, v) if callable(st) else np.full((nu, nv), st)
    parts = patch_from_grid(P, N, pc.get('lift', .004), st, pc.get('name', 'fascia'),
                            skirt_style=pc.get('skirt'), skirt_depth=pc.get('depth', .002))
    if pc.get('mirror'):
        parts += [p.mirrored_x() for p in parts]
    return parts


def details(hull, d, lod):
    det = d['det']
    O, G = [], []
    L0 = lod == 0
    Lh = d['length'] / 2; B = d['B']
    h = det['head']
    o, g = lamp(hull, True, h['s0'], h['s1'], h['ylo'], h['yhi'], 14 if L0 else 4, 5 if L0 else 2,
                h['style'] if L0 else (lambda u, v: np.where(v > .6, STYLE['headlamp'], STYLE['lamp_housing'])), name='head')
    O += o; G += g
    t = det['tail']
    o, g = lamp(hull, False, t['s0'], t['s1'], t['ylo'], t['yhi'], 14 if L0 else 4, 5 if L0 else 2,
                t['style'] if L0 else (lambda u, v: np.full(u.shape, STYLE['taillamp'])), name='tail')
    O += o; G += g
    for piece in det.get('fascia', []):
        if piece.get('kind') == 'ribbon':
            if L0 or piece.get('lod1'):
                a, b = piece['s']
                ss = np.linspace(a, b, piece.get('n', 20))
                y = piece['y'](ss) if callable(piece['y']) else np.full_like(ss, piece['y'])
                r = end_ribbon(hull, piece['front'], ss, y, width=piece['width'], lift=piece.get('lift', .007), style=piece['style'])
                O.append(r)
                if piece.get('mirror'):
                    O.append(r.mirrored_x())
            continue
        if piece.get('lod0_only') and not L0:
            continue
        O += trap(hull, piece, L0)
    # rocker trim between the arches
    za = d['axle'] - d['arch_r'] - .01
    for sgn in (1, -1):
        P, N, Z, Y = side_grid(hull, sgn, -za, za, d['floor'] + .015, d['sill'], 10 if L0 else 3, 2 if L0 else 1)
        O += patch_from_grid(P, N, .003, np.full((P.shape[0] - 1, P.shape[1] - 1), STYLE['trim']), 'rocker')
    if d.get('arch_trim'):
        O += arch_trim(hull, d, L0)
    if d.get('extras'):
        o, g = d['extras'](hull, d, lod)
        O += o; G += g
    if L0:
        O += gaps(hull, d)
        O += mirror_pair(d, lod=0)
        O += handles(hull, d)
        O += underbody_details(d, lod, hull)
    else:
        O += mirror_pair(d, lod=1)
    O += interior(d, lod)
    return O, G


def arch_trim(hull, d, L0):
    """Unpainted cladding band around each wheel opening (crossover style)."""
    w = d['arch_trim']; Ra = d['arch_r']; yc = d['wheel_y']; out = []
    na, nr = (22, 2) if L0 else (8, 1)
    a = np.linspace(-.12, np.pi + .12, na + 1)
    r = np.linspace(Ra + .004, Ra + w, nr + 1)
    for za in (d['axle'], -d['axle']):
        for sgn in (1, -1):
            # the band flares out at the bottom ends so it meets the rocker trim
            Z = za + np.cos(a)[:, None] * r[None, :]
            Y = np.maximum(yc + np.sin(a)[:, None] * r[None, :], d['floor'] + .02)
            P = hull.side_point(Z, Y, sgn); N = hull.grad(P)
            parts = patch_from_grid(P, N, .006, np.full((na, nr), STYLE['trim']), 'arch_trim')
            out += parts
    return out


def gaps(hull, d):
    det = d['det']; out = []
    B = hull.B; Lh = hull.Lh
    def top_at(z):
        return float(hull.top(np.array([B * .9]), np.array([z]))[0])
    for sgn in (1, -1):
        for z in (d['door_front'], d['door_mid'], d['door_rear']):
            if z is None:
                continue
            ytop = min(top_at(z) - .03, d['belt'] - .02)
            ys = np.linspace(d['door_bottom'] + .03, ytop, 14)
            out.append(side_ribbon(hull, sgn, np.full_like(ys, z), ys))
        z0 = d['door_rear'] if d['door_rear'] is not None else d['door_mid']
        zs = np.linspace(z0, d['door_front'], 24)
        out.append(side_ribbon(hull, sgn, zs, np.full_like(zs, d['door_bottom'] + .03)))
    # hood: two longitudinal lines and the front edge across the nose
    hx = B - det['hood_x']
    z0 = d['gh']['zf0'] - .12; z1 = Lh - .30
    for sgn in (1, -1):
        zs = np.linspace(z0, z1, 18)
        xs = sgn * (hx - .04 * ((zs - z0) / (z1 - z0)) ** 2)
        out.append(top_ribbon(hull, xs, zs))
    zs = np.linspace(-hx, hx, 22)
    out.append(top_ribbon(hull, zs, np.full_like(zs, d['gh']['zf0'] - .12)))
    # trunk lid
    tz0 = d['gh']['zr0'] - .06; tz1 = -Lh + .14
    for sgn in (1, -1):
        zs = np.linspace(tz0, tz1, 10)
        out.append(top_ribbon(hull, np.full_like(zs, sgn * hx), zs))
    ss = np.linspace(-hx - .1, hx + .1, 22)
    out.append(end_ribbon(hull, False, ss, np.full_like(ss, det['trunk_line'])))
    return out
