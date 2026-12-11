"""Render all car kinds side by side in one scene (review image only).

Usage: /home/claude/bpyenv/bin/python tools/cars/lineup.py out.png [--samples 48] [--size 1800x640]
"""
import argparse, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
from build_cars import build_car, wheel_instances
from designs import CHASSIS
from carlib.mesh import merge
from carlib.wheel import build_wheel, build_caliper

PAINT = {'Courier': (.06, .16, .32), 'Wagon': (.30, .31, .30), 'Sprint': (.55, .03, .03),
         'GT': (.62, .63, .64), 'Patrol': (.88, .88, .87), 'Pickup': (.10, .16, .12)}


_a = np.radians(-38)
YAW = np.array([[np.cos(_a), 0, np.sin(_a)], [0, 1, 0], [-np.sin(_a), 0, np.cos(_a)]])


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('out')
    ap.add_argument('--kinds', default='Courier,Wagon,Pickup,Sprint,GT,Patrol')
    ap.add_argument('--samples', type=int, default=48)
    ap.add_argument('--size', default='1800x640')
    a = ap.parse_args()
    spec = json.load(open(os.path.join(HERE, 'specs.json')))
    from carlib import render as R
    R.reset()
    kinds = a.kinds.split(',')
    gap = 2.95
    wheel = build_wheel(0); cal = build_caliper(0)
    for i, kind in enumerate(kinds):
        off = np.array([(i - (len(kinds) - 1) / 2) * gap, 0, 0])
        d, opaque, glass = build_car(kind, spec['kinds'][CHASSIS.get(kind, kind)], 0)
        mats = R.materials(PAINT[kind], (.02, .03, .05))
        for nm, p in (('body', merge(opaque)), ('glass', merge(glass))):
            p = p.transformed(YAW); p.v = p.v + off
            R.part_object(f'{kind}_{nm}', p, mats)
        for j, (pos, sgn) in enumerate(wheel_instances(d)):
            for nm, src in (('w', wheel), ('c', cal)):
                q = src.transformed(np.diag([-1.0, 1, -1])) if sgn < 0 else src.copy()
                q.v = q.v + pos
                q = q.transformed(YAW); q.v = q.v + off
                R.part_object(f'{kind}_{nm}{j}', q, mats)
    R.world_and_lights()
    w, h = map(int, a.size.split('x'))
    R.setup_render(w=w, h=h, samples=a.samples)
    cam = R.camera('lineup', (.25, 3.4, 22.5), (.25, 1.0, 0), lens=40)
    R.render_to(cam, os.path.abspath(a.out))
    print('wrote', a.out)


if __name__ == '__main__':
    main()
