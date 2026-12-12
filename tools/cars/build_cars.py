"""Author the original car bodies in Blender's Python module.

Usage: /home/claude/bpyenv/bin/python tools/cars/build_cars.py [--kinds Courier,GT] [--render tag] [--export]
"""
import argparse, json, os, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
from carlib.mesh import Part, merge, STYLE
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


def build_car(kind, spec, lod):
    d = DESIGNS[kind](spec)
    # the front door's leading edge stays behind the front wheel opening
    d['door_front'] = min(d['door_front'], d['axle'] - d['arch_r'] - .06)
    hull = Hull(d)
    r = RES[lod]
    hres = dict(r['hull']); hres.update(d.get('hull_res', {}).get(lod, {}))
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
    gop, glass, _, _, _ = gh.build(door_side=-1)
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


def wheel_instances(d):
    out = []
    xw = d['B'] - .02 - .1175
    xf, xr = d.get('wheel_x', (xw, xw))
    for z, x in ((d['axle'], xf), (-d['axle'], xr)):
        for sgn in (1, -1):
            out.append((np.array([sgn * x, d['wheel_y'], z]), sgn))
    return out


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
    ap.add_argument('--rays', type=int, default=32)
    a = ap.parse_args()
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
        paint = {'Courier': (.06, .16, .32), 'Wagon': (.30, .31, .30), 'Sprint': (.55, .03, .03),
                 'GT': (.62, .63, .64), 'Patrol': (.88, .88, .87), 'Pickup': (.10, .16, .12)}[kind]
        mats = R.materials(paint, (.02, .03, .05), debug=a.debug)
        R.part_object(kind + '_body', merge(opaque), mats)
        R.part_object(kind + '_glass', merge(glass), mats)
        for i, (pos, sgn) in enumerate(wheel_instances(d)):
            w = wheel.copy(); c = cal.copy()
            if sgn < 0:
                w = w.transformed(np.diag([-1.0, 1, -1])); c = c.transformed(np.diag([-1.0, 1, -1]))
            w.v = w.v + pos; c.v = c.v + pos
            R.part_object('wheel%d' % i, w, mats); R.part_object('cal%d' % i, c, mats)
        R.world_and_lights()
        rw, rh = map(int, a.size.split('x'))
        R.setup_render(w=rw, h=rh, samples=a.samples)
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
        }
        outdir = os.environ.get('CAR_OUT', '/mnt/project-files/bta-redesign/round2/cars')
        for v in a.views.split(','):
            eye, tgt = views[v]
            cam = R.camera(v, eye, tgt, lens=50 if v != 'top' else 35)
            path = os.path.join(outdir, f'{kind.lower()}_{a.render}_{v}.png')
            R.render_to(cam, path)
            print('wrote', path)


OUT = os.path.join(HERE, 'out')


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
                occ = occluder_bvh([O] + placed_wheels(d, w0, c0) + [ground()])
                bounds = np.concatenate([O.v, G.v])
                info['bounds'] = dict(min=[round(float(x), 4) for x in bounds.min(0)], max=[round(float(x), 4) for x in bounds.max(0)])
            bo = bake(O, occ, rays=rays if lod == 0 else max(8, rays // 2))
            bg = bake(G, occ, rays=8)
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
