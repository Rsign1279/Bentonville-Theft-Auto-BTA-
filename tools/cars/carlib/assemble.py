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
    gr = det['grille']
    gs0, gs1 = gr['sw']
    # trapezoid: width at the bottom gs0, at the top gs1
    def g_lo(s):
        return gr['ylo'](s / gs1) if callable(gr['ylo']) else gr['ylo']
    def g_hi(s):
        return gr['yhi'](s / gs1) if callable(gr['yhi']) else gr['yhi']
    nu = 14 if L0 else 3; nv = 4 if L0 else 1
    s = np.linspace(-1, 1, nu + 1); t = np.linspace(0, 1, nv + 1)
    Y = g_lo(s * gs1)[:, None] + (g_hi(s * gs1) - g_lo(s * gs1))[:, None] * t[None, :]
    Sg = s[:, None] * (gs0 + (gs1 - gs0) * t[None, :])
    P = hull.end_point(Sg, np.round(Y, 4), front=True); N = hull.grad(P)
    O += patch_from_grid(P, N, .006, np.full((nu, nv), STYLE['grille']), 'grille', skirt_style=STYLE['gloss_black'], skirt_depth=.002)
    if L0:
        for y in gr['slats']:
            f = (y - g_lo(0)) / (g_hi(0) - g_lo(0))
            w = gs0 + (gs1 - gs0) * f - .02
            ss = np.linspace(-w, w, 18)
            O.append(end_ribbon(hull, True, ss, np.full_like(ss, y), width=.010, lift=.013, style=STYLE['gloss_black']))
        # chrome-free signature bar linking the lamps over the grille
        ss = np.linspace(-det['head']['s0'] - .02, det['head']['s0'] + .02, 20)
        O.append(end_ribbon(hull, True, ss, np.full_like(ss, float(g_hi(0)) + .022), width=.014, lift=.009, style=STYLE['headlamp']))
    if det.get('vents'):
        vt = det['vents']
        for sgn in (1, -1):
            pp = flat_patch(hull, True, vt['s0'], vt['s1'], vt['ylo'], vt['yhi'], 4 if L0 else 1, 2 if L0 else 1,
                            STYLE['grille'], .004, skirt=STYLE['gloss_black'], name='vent')
            O += pp if sgn > 0 else [q.mirrored_x() for q in pp]
    it = det['intake']
    O += flat_patch(hull, True, -it['s'], it['s'], it['ylo'], it['yhi'], 12 if L0 else 3, 2 if L0 else 1,
                    STYLE['grille'], .005, skirt=STYLE['trim'], name='intake')
    lp = det['lip_front']
    O += flat_patch(hull, True, -lp['s'], lp['s'], lp['ylo'], lp['yhi'], 14 if L0 else 4, 1, STYLE['trim'], .003, name='lip')
    df = det['diffuser']
    O += flat_patch(hull, False, -df['s'], df['s'], df['ylo'], df['yhi'], 14 if L0 else 4, 2 if L0 else 1, STYLE['trim'], .003, name='diffuser')
    if L0 and det.get('tail_bar'):
        ss = np.linspace(-det['tail']['s0'] - .02, det['tail']['s0'] + .02, 20)
        O.append(end_ribbon(hull, False, ss, np.full_like(ss, det['tail_bar']), width=.016, lift=.007, style=STYLE['taillamp']))
    if det.get('plate_panel'):
        pp = det['plate_panel']
        O += flat_patch(hull, False, -pp['w'], pp['w'], pp['ylo'], pp['yhi'], 6 if L0 else 1, 2 if L0 else 1, STYLE['gloss_black'], .004, name='plate_panel')
    if L0 and det.get('reflectors'):
        rf = det['reflectors']
        for sgn in (1, -1):
            ss = np.linspace(rf['s0'], rf['s1'], 6) * sgn
            O.append(end_ribbon(hull, False, ss, np.full_like(ss, rf['y']), width=.022, lift=.006, style=STYLE['taillamp']))
    for key, front in (('plate_front', True), ('plate_rear', False)):
        p = det.get(key)
        if not p:
            continue
        O += flat_patch(hull, front, -p['w'], p['w'], p['y'], p['y'] + p['h'] * 2, 4 if L0 else 1, 1, STYLE['plate'], .012 if front else .008,
                        skirt=STYLE['gloss_black'], name=key)
    # rocker trim between the arches
    za = d['axle'] - d['arch_r'] - .01
    for sgn in (1, -1):
        P, N, Z, Y = side_grid(hull, sgn, -za, za, d['floor'] + .015, d['sill'], 10 if L0 else 3, 2 if L0 else 1)
        O += patch_from_grid(P, N, .003, np.full((P.shape[0] - 1, P.shape[1] - 1), STYLE['trim']), 'rocker')
    if L0:
        O += gaps(hull, d)
        O += mirror_pair(d)
        O += handles(hull, d)
        O += underbody_details(d, lod)
    else:
        O += mirror_pair(d)
    O += interior(d, lod)
    return O, G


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
