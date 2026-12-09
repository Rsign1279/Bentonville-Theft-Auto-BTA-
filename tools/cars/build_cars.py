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
from designs import DESIGNS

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
    hull = Hull(d)
    r = RES[lod]
    hp = build_hull(hull, d, r['hull'])
    hp, liners = cut_arches(hp, hull, d)
    g = d['gh']
    ghres = dict(r['gh']); ghres['v_levels'] = v_levels(g, lod)
    ghres['nwin'] = ghres['nwin'][:len(g['side'])]
    gh = Greenhouse(g, ghres)
    gop, glass, _, _, _ = gh.build(door_side=-1)
    style_hull(hp, d, (g['zf0'] - g['bowf'][0], g['zr0'] + g['bowr'][0], g['wb']))
    from carlib.assemble import details
    O, G = details(hull, d, lod)
    opaque = [hp, gop] + liners + O
    return d, opaque, [glass] + G


def wheel_instances(d):
    out = []
    xw = d['B'] - .02 - .1175
    for z in (d['axle'], -d['axle']):
        for sgn in (1, -1):
            out.append((np.array([sgn * xw, d['wheel_y'], z]), sgn))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--kinds', default='Courier')
    ap.add_argument('--render', default='')
    ap.add_argument('--views', default='front,side,rear')
    ap.add_argument('--debug', action='store_true')
    ap.add_argument('--samples', type=int, default=40)
    ap.add_argument('--lod', type=int, default=0)
    a = ap.parse_args()
    spec = json.load(open(os.path.join(HERE, 'specs.json')))
    from carlib import render as R
    import bpy
    for kind in a.kinds.split(','):
        t0 = time.time()
        d, opaque, glass = build_car(kind, spec['kinds'][kind], a.lod)
        tris = sum(p.tri_count for p in opaque + glass)
        wheel = build_wheel(a.lod); cal = build_caliper(a.lod)
        print(kind, 'tris body', tris, 'wheel', wheel.tri_count, 'build', round(time.time() - t0, 1), 's')
        if not a.render:
            continue
        R.reset()
        paint = {'Courier': (.06, .16, .32), 'Wagon': (.30, .31, .30), 'Sprint': (.55, .03, .03),
                 'GT': (.62, .63, .64), 'Patrol': (.88, .88, .87)}[kind]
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
        R.setup_render(samples=a.samples)
        L = d['length']
        views = {
            'front': ((-4.6, 1.45, 5.6), (0, .62, .25)),
            'side': ((-8.4, 1.0, 0.0), (0, .66, 0)),
            'rear': ((-4.4, 1.6, -5.8), (0, .66, -.3)),
            'top': ((-.01, 9.0, 0.01), (0, 0, 0)),
            'frontlow': ((-2.4, .55, 4.2), (0, .45, 1.2)),
        }
        outdir = '/mnt/project-files/bta-redesign/round2/cars'
        for v in a.views.split(','):
            eye, tgt = views[v]
            cam = R.camera(v, eye, tgt, lens=50 if v != 'top' else 35)
            path = os.path.join(outdir, f'{kind.lower()}_{a.render}_{v}.png')
            R.render_to(cam, path)
            print('wrote', path)


if __name__ == '__main__':
    main()
