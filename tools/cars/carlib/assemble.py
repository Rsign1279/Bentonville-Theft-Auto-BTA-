"""Turn a design's detail spec into parts on the hull."""
import numpy as np
from .mesh import STYLE, Part
from .details import (lamp, band_grid, side_grid, side_ribbon, top_ribbon, end_ribbon, mirror_pair,
                      handles, interior, underbody_details)
from .prims import patch_from_grid, superquadric
from .mesh import quad_grid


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


def ring(hull, front, S, Y, lift, style, name, skirt=None, depth=.002, mirror=True):
    """Frame on the fascia chart: S, Y are (nu+3, 4) grids; the middle row's inner cells stay open.

    Used for dark lamp surrounds (no skirt, just above the paint) and raised grille lips (skirted on
    both edges so the opening reads as a recess)."""
    P = hull.end_point(S, np.round(Y, 4), front=front); N = hull.grad(P)
    G = P + N * lift
    n0, n1 = S.shape
    idx = np.arange(n0 * n1).reshape(n0, n1)
    T = []
    for i in range(n0 - 1):
        for j in range(n1 - 1):
            if j == 1 and 0 < i < n0 - 2:
                continue
            a, b, c, e = idx[i, j], idx[i + 1, j], idx[i + 1, j + 1], idx[i, j + 1]
            T += [(a, b, c), (a, c, e)]
    T = np.array(T)
    V = G.reshape(-1, 3); NV = N.reshape(-1, 3)
    fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    bad = np.einsum('ij,ij->i', fn, NV[T[:, 0]]) < 0
    T[bad] = T[bad][:, ::-1]
    face = Part(name, V, T, style)
    face.vn = NV.copy()
    parts = [face]
    if skirt is not None:
        cen = G[1:n0 - 1, 1:3].reshape(-1, 3).mean(0)
        outer = [(i, 0) for i in range(n0)] + [(n0 - 1, j) for j in range(1, n1)] + \
                [(i, n1 - 1) for i in range(n0 - 2, -1, -1)] + [(0, j) for j in range(n1 - 2, 0, -1)]
        inner = [(i, 1) for i in range(1, n0 - 1)] + [(i, 2) for i in range(n0 - 2, 0, -1)]
        for loop, sign in ((outer, 1), (inner, -1)):
            top = np.array([G[i, j] for i, j in loop]); nn = np.array([N[i, j] for i, j in loop])
            Sg = np.stack([top, top - nn * (lift + depth)], 1)
            Vs, Ts = quad_grid(np.concatenate([Sg, Sg[:1]], 0))
            fs = np.cross(Vs[Ts[:, 1]] - Vs[Ts[:, 0]], Vs[Ts[:, 2]] - Vs[Ts[:, 0]])
            flip = sign * np.einsum('ij,ij->i', fs, Vs[Ts].mean(1) - cen) < 0
            Ts[flip] = Ts[flip][:, ::-1]
            parts.append(Part(name + '_wall', Vs, Ts, skirt, smooth_angle=45))
    if mirror:
        parts += [p.mirrored_x() for p in parts]
    return parts


def lamp_surround(hull, front, spec, nu, w, style, lift=.009):
    """Dark frame around a lamp cluster so a red tail lamp still reads on red paint."""
    s0, s1 = spec['s0'], spec['s1']
    f = lambda e, x: e(x) if callable(e) else np.full_like(x, e)
    cols = np.concatenate([[s0 - w], np.linspace(s0, s1, nu + 1), [s1 + w]])
    lo = f(spec['ylo'], np.clip(cols, s0, s1)); hi = f(spec['yhi'], np.clip(cols, s0, s1))
    Y = np.stack([lo - w, lo, hi, hi + w * .8], 1)
    S = np.repeat(cols[:, None], 4, 1)
    return ring(hull, front, S, Y, lift, style, 'lamp_surround')


def grille_relief(hull, pc, nu, style, lip=.011, w=.018, slats=2):
    """Raised lip round a grille opening plus horizontal slats, so the grille reads recessed."""
    (a0, b0), (a1, b1) = pc['s']
    ylo, yhi = pc['y']
    if callable(ylo) or callable(yhi):
        return []
    out = []
    rows_y = np.array([ylo - w, ylo, yhi, yhi + w])
    S = np.zeros((nu + 3, 4))
    for j, (a, b) in enumerate(((a0, b0), (a0, b0), (a1, b1), (a1, b1))):
        S[:, j] = np.concatenate([[a - w], np.linspace(a, b, nu + 1), [b + w]])
    Y = np.repeat(rows_y[None, :], nu + 3, 0)
    out += ring(hull, pc['front'], S, Y, lip, style, pc.get('name', 'grille') + '_lip', skirt=STYLE['gloss_black'], mirror=False)
    h = .012
    for k in range(1, slats + 1):
        v = k / (slats + 1)
        yc = ylo + (yhi - ylo) * v
        sa = a0 + (a1 - a0) * v; sb = b0 + (b1 - b0) * v
        out += trap(hull, dict(front=pc['front'], s=((sa, sb), (sa, sb)), y=(yc - h / 2, yc + h / 2), style=style,
                               lift=lip * .7, skirt=STYLE['gloss_black'], depth=.002, n=(nu, 1), name='grille_slat'), True)
    return out


def details(hull, d, lod):
    det = d['det']
    O, G = [], []
    L0 = lod == 0
    Lh = d['length'] / 2; B = d['B']
    h = det['head']
    lnu, lnv = det.get('lamp_n', (12, 5)) if L0 else (4, 2)
    head_style = h['style'] if L0 else h.get('style_lod1', simplified_head_style)
    o, g = lamp(hull, True, h['s0'], h['s1'], h['ylo'], h['yhi'], lnu, lnv,
                head_style, name='head')
    O += o; G += g
    t = det['tail']
    tail_style = t['style'] if L0 else t.get('style_lod1', simplified_tail_style)
    o, g = lamp(hull, False, t['s0'], t['s1'], t['ylo'], t['yhi'], lnu, lnv,
                tail_style, name='tail')
    O += o; G += g
    # round three: dark surrounds so the clusters read as housings, and a tail lamp reads on red paint
    O += lamp_surround(hull, True, h, 6 if L0 else 2, h.get('surround', .02), STYLE['gloss_black'])
    O += lamp_surround(hull, False, t, 8 if L0 else 2, t.get('surround', .024), STYLE['gloss_black'])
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
        if L0 and piece.get('name') in ('grille', 'intake') and piece.get('relief', True):
            O += grille_relief(hull, piece, piece.get('relief_n', 8), det.get('grille_lip', STYLE['gloss_black']),
                               slats=piece.get('slats', 2 if piece.get('name') == 'grille' else 1))
    # rocker trim between the arches
    from .body import arch_at
    za = d['axle'] - d['arch_r'] - .01
    zr = d['axle'] - arch_at(d, -d['axle'])[0] - .01
    rk = d.get('rocker_top')
    if rk:
        # the dark rocker rises toward the rear: rk = (top at the front arch, top at the rear arch)
        ytop = lambda z: rk[1] + (rk[0] - rk[1]) * np.clip((z + zr) / (za + zr), 0, 1)
    else:
        ytop = d['sill']
    for sgn in (1, -1):
        P, N, Z, Y = side_grid(hull, sgn, -zr, za, d['floor'] + .015, ytop, 10 if L0 else 3, 2 if L0 else 1)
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


def simplified_head_style(u, v):
    return np.where(v > .6, STYLE['headlamp'], STYLE['lamp_housing'])


def simplified_tail_style(u, v):
    return np.full(u.shape, STYLE['taillamp'])


def arch_trim(hull, d, L0):
    """Unpainted cladding band around each wheel opening (crossover style)."""
    from .body import arch_at
    w = d['arch_trim']; out = []
    na, nr = (22, 2) if L0 else (8, 1)
    a = np.linspace(-.12, np.pi + .12, na + 1)
    for za in (d['axle'], -d['axle']):
        Ra, yc = arch_at(d, za)
        r = np.linspace(Ra + .004, Ra + w, nr + 1)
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
    if d.get('bed'):
        return out
    # trunk lid
    tz0 = d['gh']['zr0'] - .06; tz1 = -Lh + .14
    for sgn in (1, -1):
        zs = np.linspace(tz0, tz1, 10)
        out.append(top_ribbon(hull, np.full_like(zs, sgn * hx), zs))
    ss = np.linspace(-hx - .1, hx + .1, 22)
    out.append(end_ribbon(hull, False, ss, np.full_like(ss, det['trunk_line'])))
    return out
