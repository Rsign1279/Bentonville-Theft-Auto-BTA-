"""Author the original car bodies in Blender's Python module.

Usage: /home/claude/bpyenv/bin/python tools/cars/build_cars.py [--kinds Courier,GT] [--render tag] [--export]
       [--rays 96] [--views chase,side --lod 1 --ao-only]
"""
import argparse, json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
from carlib.mesh import Part, merge, STYLE, drop_degenerate
from carlib.shape import Hull
from carlib.greenhouse import Greenhouse
from carlib.body import build_hull, cut_arches, style_hull
from carlib.wheel import build_wheel, build_caliper
from designs import DESIGNS, CHASSIS

RES = {
    0: dict(hull=dict(nx=22, ny=16, nz=58),
            gh=dict(nf=14, nc=5, nr=12, npil=3, nwin=[8, 7, 4], ntail=3,
                    v_levels=None, cap=[.04, .12, .3, .55, .8])),
    1: dict(hull=dict(nx=12, ny=9, nz=30),
            gh=dict(nf=6, nc=2, nr=6, npil=1, nwin=[3, 3, 2], ntail=1,
                    v_levels=None, cap=[.12, .5, .85])),
}


def v_levels(g, lod):
    vb, vt = g['vb'], g['vt']; fb, ft = g['frame_b'], g['frame_t']
    if lod == 0:
        mid = list(np.linspace(vb, vt, 7))
        return sorted(set([0.0, vb - fb] + mid + [vt + ft, (vt + ft + 1) / 2, 1.0]))
    return sorted(set([0.0, vb - fb, vb, (vb + vt) / 2, vt, vt + ft, 1.0]))


LATTICE = ('nx', 'ny', 'nz')


def form_flags(d, lod):
    """The hull_res switches for a LOD that change form (e.g. arch_lip), not lattice resolution."""
    return {k: v for k, v in d.get('hull_res', {}).get(lod, {}).items() if k not in LATTICE}


def build_car(kind, spec, lod, form_lod=None):
    """form_lod: build at `lod`'s resolution with another LOD's form switches (an AO occluder for that LOD)."""
    d = DESIGNS[kind](spec)
    # the front door's leading edge stays behind the front wheel opening
    d['door_front'] = min(d['door_front'], d['axle'] - d['arch_r'] - .06)
    hull = Hull(d)
    r = RES[lod]
    hres = dict(r['hull']); hres.update(d.get('hull_res', {}).get(lod, {}))
    if form_lod is not None:
        hres.update(form_flags(d, form_lod))
    # lattice stations on the door shut lines keep the driver-door faces exact at every LOD
    d['z_breaks'] = [z for z in (d['door_front'], d['door_mid'], d.get('door_rear')) if z is not None] + d.get('extra_z_breaks', [])
    hp = build_hull(hull, d, hres)
    hp, liners = cut_arches(hp, hull, d)
    g = d['gh']
    if g.get('follow', True):
        m = g.get('base_margin', .035)
        g['base_w'] = lambda z: hull.width(np.full_like(z, g['yb'] + .03), z) - m
    ghres = dict(r['gh']); ghres['v_levels'] = v_levels(g, lod)
    ghres['nwin'] = ghres['nwin'][:len(g['side'])]
    gh = Greenhouse(g, ghres)
    gop, glass, GV, labels, gvs = gh.build(door_side=-1)
    # Greenhouse.build winds the cabin and its panes facing into the cabin; turn them outward so the
    # corner normals (and the AO rays shot along them) point out of the car like the hull's.
    gop, glass = untangle(gop.flipped(), glass.flipped(), labels)
    # for details that sit on the cabin (a roof spoiler): the finished cabin skin and its roof-edge ring
    n = len(labels)
    g['_cabin'] = gop
    g['_roof_ring'] = (GV[(len(gvs) - 1) * n:len(gvs) * n].copy(), labels)
    g['a_base_z'] = gh.side_span(g['vb'])[2][0][0]
    style_hull(hp, d, (g['zf0'] - g['bowf'][0], g['zr0'] + g['bowr'][0], g['wb']))
    from carlib.assemble import details
    dhull = hull
    if d.get('bed'):
        # a pickup: the hull stops at the bed floor; walls, lamps and fascia sit on the rail-height body
        d['_hull_low'] = hull
        dhull = Hull(dict(d, top=d['bed']['top_full']))
        # the strip of hull showing under the bed walls shades as the side it continues, not as the
        # rounded edge of the bed floor hidden behind them
        V = hp.v; b = d['bed']
        sel = (V[:, 2] < b['front'] + .03) & (V[:, 1] > b['low'] - .1) & (V[:, 1] < b['floor'] + .04) & \
              ((np.abs(V[:, 0]) > d['B'] - .3) | (V[:, 2] < -d['length'] / 2 + .3))
        hp.vn[sel] = dhull.grad(V[sel])
    O, G = details(dhull, d, lod)
    opaque = [hp, gop] + liners + O
    return d, opaque, [glass] + G


def untangle(gop, glass, labels, fold_min=.001, fold_max=.03):
    """Collapse the places where a cabin ring doubles back on itself.

    Each ring runs from the front centre rearward down one side to the rear centre and forward up the
    other, so z must fall, then rise. Where a segment ends ahead of where it starts (the GT's C-pillar
    meets the roof 1.6 cm "behind" its own front edge, rows above the glass and the whole roof cap behind
    them) the strip between is a fold: three overlapping layers, the middle one facing into the car, which
    shades and bakes as a dark line across the roof. Each such vertex is merged into the column it folded
    back over, so the strip has no area and is dropped (in the cabin and, by index, in the glass).
    Only steps back of more than fold_min, onto a vertex within fold_max, count: a flat panel's sub-millimetre
    wobble (the Pickup's cab back) is left alone. Rings without a fold come back unchanged."""
    n = len(labels)
    mid = lambda name: [j for j, l in enumerate(labels) if l[0] == name][sum(l[0] == name for l in labels) // 2]
    fc, rc = mid('front'), mid('rear')
    # both sides walked from the front centre rearward, so they are treated alike
    sides = ([j % n for j in range(fc, fc + n + 1)][:(rc - fc) % n + 1],
             [j % n for j in range(fc, fc - n - 1, -1)][:(fc - rc) % n + 1])
    rows = len(gop.v) // n
    remap = np.arange(len(gop.v))
    for r in range(rows):
        P = gop.v[r * n:(r + 1) * n]
        for seq in sides:
            src = seq[0]
            for j in seq[1:]:
                back = P[j, 2] - P[src, 2]
                if back <= 0:
                    src = j
                elif back > fold_min and np.linalg.norm(P[j] - P[src]) < fold_max:
                    remap[r * n + j] = r * n + src
    if (remap == np.arange(len(remap))).all():
        return gop, glass
    out = []
    for p in (gop, glass):
        p = p.copy()
        p.v[remap != np.arange(len(remap))] = p.v[remap[remap != np.arange(len(remap))]]
        p.t = remap[p.t]
        out.append(drop_degenerate(p))
    return out


def wheel_instances(d):
    """Wheel centres and side signs. d['wheel_x'] = (front, rear) sets each axle's |x| (default: track
    from the body half-width, the same on both axles)."""
    out = []
    xw = d['B'] - .02 - .1175
    xf, xr = d.get('wheel_x', (xw, xw))
    for z, x in ((d['axle'], xf), (-d['axle'], xr)):
        for sgn in (1, -1):
            out.append((np.array([sgn * x, d['wheel_y'], z]), sgn))
    return out


GLASS_RAYS = 16


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kinds', default='Courier')
    ap.add_argument('--render', default='')
    ap.add_argument('--views', default='front,side,rear')
    ap.add_argument('--debug', action='store_true')
    ap.add_argument('--samples', type=int, default=40)
    ap.add_argument('--lod', type=int, default=0)
    ap.add_argument('--size', default='1000x560')
    ap.add_argument('--export', action='store_true')
    ap.add_argument('--rays', type=int, default=96, help='AO rays per vertex, LOD0 and LOD1 (glass uses %d)' % GLASS_RAYS)
    ap.add_argument('--ao-only', action='store_true', help='render the baked AO as flat grey (no lighting)')
    ap.add_argument('--no-ao', action='store_true', help='render without baked AO (old preview look)')
    # Blender passes its own options ahead of `--`; a Python bpy environment calls this directly.
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    a = ap.parse_args(args)
    spec = json.load(open(os.path.join(HERE, 'specs.json')))
    if a.export:
        return export(a.kinds.split(','), spec, a.rays)
    from carlib import render as R
    import bpy
    for kind in a.kinds.split(','):
        t0 = time.time()
        d, opaque, glass = build_car(kind, spec['kinds'][CHASSIS.get(kind, kind)], a.lod)
        tris = sum(p.tri_count for p in opaque + glass)
        wheel = build_wheel(a.lod); cal = build_caliper(a.lod)
        print(kind, 'tris body', tris, 'wheel', wheel.tri_count, 'build', round(time.time() - t0, 1), 's')
        if not a.render:
            continue
        R.reset()
        O, G = merge(opaque), merge(glass)
        if not a.no_ao:
            t1 = time.time()
            preview_ao(kind, spec, a.lod, d, O, G, a.rays)
            print(kind, 'ao bake', round(time.time() - t1, 1), 's')
        paint = {'Courier': (.06, .16, .32), 'Wagon': (.30, .31, .30), 'Sprint': (.55, .03, .03),
                 'GT': (.62, .63, .64), 'Patrol': (.88, .88, .87), 'Pickup': (.10, .16, .12)}[kind]
        mats = R.materials(paint, (.02, .03, .05), debug=a.debug, ao=not a.no_ao)
        if a.ao_only:
            mats = R.ao_only_materials()
        R.part_object(kind + '_body', O, mats)
        R.part_object(kind + '_glass', G, mats)
        for i, (pos, sgn) in enumerate(wheel_instances(d)):
            w = wheel.copy(); c = cal.copy()
            if sgn < 0:
                w = w.transformed(np.diag([-1.0, 1, -1])); c = c.transformed(np.diag([-1.0, 1, -1]))
            w.v = w.v + pos; c.v = c.v + pos
            R.part_object('wheel%d' % i, w, mats); R.part_object('cal%d' % i, c, mats)
        R.world_and_lights()
        rw, rh = map(int, a.size.split('x'))
        R.setup_render(w=rw, h=rh, samples=a.samples, flat=a.ao_only)
        L = d['length']
        views = {
            'front': ((-4.6, 1.45, 5.6), (0, .62, .25)),
            'side': ((-8.4, 1.0, 0.0), (0, .66, 0)),
            'rear': ((-4.4, 1.6, -5.8), (0, .66, -.3)),
            'top': ((-.01, 9.0, 0.01), (0, 0, 0)),
            'frontlow': ((-2.4, .55, 4.2), (0, .45, 1.2)),
            'nose': ((-1.2, 1.0, 6.2), (0, .62, 1.6)),
            'tail': ((1.4, 1.1, -6.2), (0, .70, -1.6)),
            'topq': ((-3.2, 5.2, 3.2), (0, .6, 0)),
            'tailc': ((-2.3, 1.25, -4.3), (-.6, .8, -2.1)),
            'nosec': ((-2.0, 1.0, 4.6), (-.3, .55, 2.1)),
            # the game's follow camera: 6.04 m behind, 2.26 m up, aimed at 1.1 m, 18 mm lens
            'chase': ((0.0, 2.26, -6.04), (0, 1.1, 0)),
            'chase25': ((-6.04 * np.sin(np.radians(25)), 2.26, -6.04 * np.cos(np.radians(25))), (0, 1.1, 0)),
            # a pedestrian's eye on a parked car 20 m away (the distance LOD1 is drawn at); render with --lod 1
            'street': ((-20 * np.sin(np.radians(40)), 1.6, 20 * np.cos(np.radians(40))), (0, .7, 0)),
        }
        lens = {'top': 35, 'chase': 18, 'chase25': 18}
        tag = a.render + ('_lod%d' % a.lod if a.lod and 'lod' not in a.render else '') + ('_ao' if a.ao_only else '')
        outdir = os.environ.get('CAR_OUT', '/mnt/project-files/bta-redesign/round2/cars')
        for v in a.views.split(','):
            eye, tgt = views[v]
            cam = R.camera(v, eye, tgt, lens=lens.get(v, 50))
            path = os.path.join(outdir, f'{kind.lower()}_{tag}_{v}.png')
            R.render_to(cam, path)
            print('wrote', path)


OUT = os.path.join(HERE, 'out')


def preview_ao(kind, spec, lod, d, O, G, rays):
    """Bake AO exactly as --export does (LOD0 body, wheels and ground as occluders, smoothing, 8-bit) and
    attach it per corner to the merged body O and glass G for the preview material."""
    import bpy  # noqa: F401  (makes mathutils importable)
    from carlib.export import bake, occluder_bvh
    O0 = O if lod == 0 else merge(build_car(kind, spec['kinds'][CHASSIS.get(kind, kind)], 0)[1])
    occ = occluder_bvh([occluder_body(kind, spec, lod, d, O0)] + placed_wheels(d, build_wheel(0), build_caliper(0)) + [ground()])
    O.ao = bake(O, occ, rays=rays)['corner_ao']
    G.ao = bake(G, occ, rays=GLASS_RAYS)['corner_ao']


def occluder_body(kind, spec, lod, d, O0):
    """The LOD0 body that occludes `lod`'s AO rays. When the LOD switches a form feature off (hull_res,
    e.g. the GT's and Sprint's LOD1 arch rims without the 8 mm flare), the occluder is the LOD0 body with
    the same switch: otherwise LOD1's rim vertices sit just inside LOD0's proud rim, every ray from them
    hits it, and LOD1 bakes a dark ring round each arch that it does not have."""
    if lod == 0 or form_flags(d, lod) == form_flags(d, 0):
        return O0
    return merge(build_car(kind, spec['kinds'][CHASSIS.get(kind, kind)], 0, form_lod=lod)[1])


def placed_wheels(d, wheel, cal):
    parts = []
    for pos, sgn in wheel_instances(d):
        for p in (wheel, cal):
            q = p.transformed(np.diag([-1.0, 1, -1])) if sgn < 0 else p.copy()
            q.v = q.v + pos
            parts.append(q)
    return parts


def ground(size=6.0):
    return Part('ground', [(-size, 0, -size), (size, 0, -size), (size, 0, size), (-size, 0, size)], [(0, 2, 1), (0, 3, 2)], 0)


def export(kinds, spec, rays):
    import bpy  # noqa: F401  (makes mathutils importable)
    from carlib.export import bake, write_glb, occluder_bvh
    os.makedirs(OUT, exist_ok=True)
    man_path = os.path.join(OUT, 'kinds.json')
    man = json.load(open(man_path)) if os.path.exists(man_path) else {}
    w0, c0 = build_wheel(0), build_caliper(0)
    for kind in kinds:
        t0 = time.time()
        meshes = []; info = dict(lods=[])
        for lod in (0, 1):
            d, opaque, glass = build_car(kind, spec['kinds'][CHASSIS.get(kind, kind)], lod)
            O = merge(opaque); G = merge(glass)
            if lod == 0:
                O0 = O
                bounds = np.concatenate([O.v, G.v])
                info['bounds'] = dict(min=[round(float(x), 4) for x in bounds.min(0)], max=[round(float(x), 4) for x in bounds.max(0)])
            occ = occluder_bvh([occluder_body(kind, spec, lod, d, O0)] + placed_wheels(d, w0, c0) + [ground()])
            bo = bake(O, occ, rays=rays)
            bg = bake(G, occ, rays=GLASS_RAYS)
            meshes += [('body_lod%d' % lod, bo, 'paint'), ('glass_lod%d' % lod, bg, 'glass')]
            info['lods'].append(dict(lod=lod, body='body_lod%d' % lod, glass='glass_lod%d' % lod,
                                     tris=int(O.tri_count + G.tri_count), bodyTris=int(O.tri_count), glassTris=int(G.tri_count)))
        info.update(car_facts(d, spec['kinds'][CHASSIS.get(kind, kind)]))
        if kind in CHASSIS:
            info['chassis'] = CHASSIS[kind]
        path = os.path.join(OUT, kind.lower() + '.glb')
        size = write_glb(path, meshes, extras=dict(kind=kind))
        man[kind] = info
        print(kind, 'lod0', info['lods'][0]['tris'], 'lod1', info['lods'][1]['tris'], 'raw', size, 'bytes', round(time.time() - t0, 1), 's')
    # shared wheel
    meshes = []
    wtris = {}
    for lod in (0, 1):
        w = build_wheel(lod); c = build_caliper(lod)
        meshes += [('wheel_lod%d' % lod, bake(w), 'rim'), ('caliper_lod%d' % lod, bake(c), 'caliper')]
        wtris[lod] = dict(wheel=int(w.tri_count), caliper=int(c.tri_count))
    size = write_glb(os.path.join(OUT, 'wheel.glb'), meshes, extras=dict(kind='wheel'))
    man['_wheel'] = dict(tris=wtris)
    print('wheel', wtris, 'raw', size)
    json.dump(man, open(man_path, 'w'), indent=1)
    from carlib.mesh import STYLE, STYLE_INFO
    json.dump([dict(id=i, name=n, use=STYLE_INFO[n]) for n, i in sorted(STYLE.items(), key=lambda kv: kv[1])],
              open(os.path.join(HERE, 'styles.json'), 'w'), indent=1)


def car_facts(d, s):
    """Placement data the runtime needs, all in vehicle space."""
    from carlib.shape import Hull
    hull = Hull(d)
    wheels = []
    for name, (pos, sgn) in zip(('frontLeft', 'frontRight', 'rearLeft', 'rearRight'), wheel_instances(d)):
        wheels.append(dict(name=name, position=[round(float(x), 4) for x in pos], flipped=bool(sgn < 0), steers=name.startswith('front')))
    zf = d['door_front']
    hx = float(hull.side_point(np.array([zf]), np.array([d['belt'] - .1]), -1)[0][0])
    return dict(
        klass=d['klass'],
        wheels=wheels,
        door=dict(side=-1, hinge=[round(hx + .01, 4), 0.0, round(zf, 4)], axis=[0, 1, 0], openSign=1,
                  maxAngle=s['door']['maxAngle'], frontZ=round(zf, 4), rearZ=round(d['door_mid'], 4)),
        **({'lamps': d['lamp_points']} if d.get('lamp_points') else {}),
    )


if __name__ == '__main__':
    main()
