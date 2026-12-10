"""Original generic bicycles (round three): a road bike and a hardtail mountain bike.

Writes tools/cars/out/bike.glb (raw) and the `_bike` entry of out/kinds.json; postprocess.mjs
compresses it into public/vehicles/bike.glb and adds `bike` to the manifest.

Nodes (one mesh each, COLOR_0 as the cars: R style id, G 0, B AO 1):
  frame_road, frame_mountain   frame, fork, bars, saddle; origin on the ground under the bottom
                               bracket, +z forward, +x left, +y up
  wheel_road, wheel_mountain   one wheel centred on its axle (axle along x); place at the anchors
  crank                        chainring, arms and pedals about the bottom bracket (spins about x)

Usage: /home/claude/bpyenv/bin/python tools/cars/bike.py   (after build_cars.py --export)
"""
import json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import numpy as np
from carlib.mesh import Part, merge, STYLE
from carlib.prims import lathe, tube, superquadric

S = STYLE
OUT = os.path.join(HERE, 'out')

# (z, y) side-view points per trim; tubes are mirrored where a pair exists (stays, fork legs).
TRIMS = {
    'road': dict(
        R=.34, tyre=.026, wheelbase=.99, bb=(0.0, .27), rear=(-.41, .34), seat_top=(-.165, .79),
        head_top=(.415, .80), head_bot=(.445, .665), saddle=(-.205, .935), stem=(.50, .87),
        tube_r=.0165, bar='drop', bar_half=.205, fork_r=.012, susp=False),
    'mountain': dict(
        R=.37, tyre=.055, wheelbase=1.15, bb=(0.0, .31), rear=(-.44, .37), seat_top=(-.175, .74),
        head_top=(.455, .87), head_bot=(.50, .72), saddle=(-.225, .93), stem=(.51, .95),
        tube_r=.021, bar='flat', bar_half=.37, fork_r=.017, susp=True),
}


def p3(zy, x=0.0):
    return np.array([x, zy[1], zy[0]], float)


def frame(t):
    T = TRIMS[t]
    front = (T['rear'][0] + T['wheelbase'], T['rear'][1])
    bb, rear, st, ht, hb = (p3(T[k]) for k in ('bb', 'rear', 'seat_top', 'head_top', 'head_bot'))
    fa = p3(front)
    r = T['tube_r']; seg = 5
    parts = []
    tb = lambda a, b, rr, style=S['paint'], n=2, segs=seg: parts.append(
        tube(np.linspace(a, b, n), rr, segs, style, name='frame', smooth_angle=60))
    tb(bb, st, r)                                   # seat tube
    tb(st + [0, -.02, .01], ht, r * .95)            # top tube
    tb(bb, hb + [0, -.01, 0], r * 1.1)              # down tube
    tb(hb, ht + [0, .02, 0], r * 1.25)              # head tube
    for sx in (1, -1):
        tb(bb + [sx * .035, 0, -.02], rear + [sx * .065, 0, 0], r * .62)          # chainstays
        tb(st + [sx * .02, -.05, -.01], rear + [sx * .065, .01, 0], r * .55)      # seatstays
        # fork legs: straight blade (road) or stanchion + lower (suspension)
        crown = hb + [sx * .045, -.02, .006]
        if T['susp']:
            mid = crown + (fa + [sx * .055, 0, 0] - crown) * .45
            tb(crown, mid, T['fork_r'], S['chrome'])
            tb(mid - (mid - crown) * .1, fa + [sx * .055, .03, 0], T['fork_r'] * 1.35, S['gloss_black'])
        else:
            bend = crown + (fa - crown) * .7 + [0, 0, .02]
            parts.append(tube(np.array([crown, bend, fa + [sx * .05, 0, 0]]), T['fork_r'], 5, S['paint'], name='fork'))
    parts.append(superquadric(hb + [0, -.035, .005], (.06, .025, .03), .5, .5, 2, 6, S['paint'], name='crown'))
    # seat post and saddle
    sad = p3(T['saddle'])
    tb(st, sad + [0, -.03, .01], r * .7, S['gloss_black'])
    parts.append(superquadric(sad, (.07, .022, .135), .45, .6, 3, 8, S['gloss_black'], name='saddle'))
    # steerer, stem and bars
    stem = p3(T['stem'])
    tb(ht + [0, .02, 0], ht + [0, .05, -.01], r * 1.1, S['gloss_black'])
    tb(ht + [0, .045, -.01], stem + [0, -.01, 0], r * .9, S['gloss_black'])
    h = T['bar_half']
    if T['bar'] == 'flat':
        xs = np.linspace(-h, h, 5)
        bar = np.stack([xs, stem[1] + .012 * (1 - (xs / h) ** 2), stem[2] - .03 * np.abs(xs / h)], 1)
        parts.append(tube(bar, .012, 6, S['gloss_black'], name='bar'))
        for sx in (1, -1):
            g = bar[0 if sx < 0 else -1]
            tb(g - [sx * .12, 0, 0], g, .016, S['trim'])     # grips
    else:
        # drop bar: tops, then the hooks curl forward and down to the drops
        for sx in (1, -1):
            a = np.linspace(0, np.pi * 1.05, 6)
            hook = np.stack([np.full_like(a, sx * h), stem[1] - .055 + .055 * np.cos(a), stem[2] + .055 * np.sin(a) * 1.1], 1)
            top = np.array([[0, stem[1], stem[2]], [sx * h * .6, stem[1], stem[2] + .005], [sx * h, stem[1], stem[2] + .0]])
            parts.append(tube(np.vstack([top, hook[1:], hook[-1] + [0, 0, -.09]]), .012, 6, S['trim'], name='bar'))
            hood = np.array([sx * h, stem[1] + .015, stem[2] + .06])
            parts.append(superquadric(hood, (.014, .028, .03), .5, .5, 2, 5, S['gloss_black'], name='hood'))
    # anchors
    grip = (h - .05) if T['bar'] == 'flat' else h
    hand_y = stem[1] + (0 if T['bar'] == 'flat' else .015)
    hand_z = stem[2] - (.025 if T['bar'] == 'flat' else -.06)
    anchors = dict(
        seat=[0.0, round(float(sad[1] + .025), 4), round(float(sad[2] - .02), 4)],
        hands=dict(left=[round(grip, 4), round(float(hand_y), 4), round(float(hand_z), 4)],
                   right=[round(-grip, 4), round(float(hand_y), 4), round(float(hand_z), 4)]),
        bottomBracket=[0.0, round(float(bb[1]), 4), 0.0],
        wheels=dict(rear=[0.0, T['R'], round(float(rear[2]), 4)], front=[0.0, T['R'], round(float(fa[2]), 4)]),
        steerAxis=dict(top=[0.0, round(float(ht[1]), 4), round(float(ht[2]), 4)], bottom=[0.0, round(float(fa[1]), 4), round(float(fa[2]), 4)]),
    )
    return merge(parts, 'frame_' + t), anchors


def wheel(t):
    T = TRIMS[t]
    R, w = T['R'], T['tyre']
    rr = R - w * .95
    segs = 16
    tyre = lathe([(-w * .5, rr + .004), (-w * .55, rr + w * .5), (0, R), (w * .55, rr + w * .5), (w * .5, rr + .004)],
                 segs, S['rubber'], smooth_angle=70, name='tyre')
    rim_d = .022 if t == 'road' else .026
    rim = lathe([(.011, rr + .006), (0, rr - rim_d), (-.011, rr + .006)], segs, S['rim'], smooth_angle=70, name='rim')
    hub = lathe([(-.045, .014), (.045, .014)], 6, S['rim'], name='hub')
    parts = [tyre, rim, hub]
    n = 6
    for k in range(n):
        a = 2 * np.pi * k / n
        side = .035 if k % 2 else -.035
        a0 = np.array([side, .02 * np.cos(a), .02 * np.sin(a)])
        a1 = np.array([0, (rr - rim_d * .8) * np.cos(a + .2), (rr - rim_d * .8) * np.sin(a + .2)])
        parts.append(tube(np.array([a0, a1]), .0022, 3, S['chrome'], name='spoke', caps=False))
    return merge(parts, 'wheel_' + t)


def crank():
    ring = lathe([(.009, .055), (.009, .106), (.003, .055)], 12, S['brake_disc'], name='ring')
    ring.v[:, 0] += .045
    parts = [ring]
    for sx, ang in ((-1, 0.0), (1, np.pi)):  # right pedal (-x) forward at crank 0
        c, s = np.cos(ang), np.sin(ang)
        x = sx * .075
        end = np.array([x, -.17 * s, .17 * c])
        parts.append(tube(np.array([[x, 0, 0], end]), .011, 4, S['rim'], name='arm'))
        parts.append(superquadric(end + [sx * .05, 0, 0], (.045, .012, .05), .4, .4, 2, 4, S['gloss_black'], name='pedal'))
    parts.append(tube(np.array([[-.085, 0, 0], [.085, 0, 0]]), .016, 5, S['rim'], name='spindle', caps=False))
    return merge(parts, 'crank')


def main():
    from carlib.export import bake, write_glb
    os.makedirs(OUT, exist_ok=True)
    meshes = []; info = dict(trims={}, crank=dict(radius=.17, pedalOffset=.125, node='crank'))
    ck = crank()
    for t in TRIMS:
        f, anchors = frame(t)
        wh = wheel(t)
        tris = int(f.tri_count + 2 * wh.tri_count + ck.tri_count)
        meshes += [('frame_' + t, bake(f), 'paint'), ('wheel_' + t, bake(wh), 'rim')]
        info['trims'][t] = dict(frame='frame_' + t, wheel='wheel_' + t, radius=TRIMS[t]['R'],
                                tris=dict(frame=int(f.tri_count), wheel=int(wh.tri_count), total=tris), **anchors)
        print(t, 'frame', f.tri_count, 'wheel', wh.tri_count, 'crank', ck.tri_count, 'total', tris)
    meshes.append(('crank', bake(ck), 'rim'))
    size = write_glb(os.path.join(OUT, 'bike.glb'), meshes, extras=dict(kind='bike'))
    man_path = os.path.join(OUT, 'kinds.json')
    man = json.load(open(man_path)) if os.path.exists(man_path) else {}
    man['_bike'] = info
    json.dump(man, open(man_path, 'w'), indent=1)
    print('bike.glb raw', size)


if __name__ == '__main__':
    if '--render' in sys.argv:
        from carlib import render as R
        R.reset()
        mats = R.materials((.62, .08, .05), (.02, .03, .05))
        for i, t in enumerate(TRIMS):
            off = np.array([(i - .5) * 1.0, 0, 0])
            f, a = frame(t)
            rot = np.array([[0, 0, 1], [0, 1, 0], [-1, 0, 0]], float)  # side view toward +x camera
            for nm, p in [('f', f)] + [('w%d' % j, wheel(t)) for j in range(2)] + [('c', crank())]:
                q = p.copy()
                if nm.startswith('w'):
                    q.v = q.v + np.array(a['wheels']['rear' if nm == 'w0' else 'front'])
                if nm == 'c':
                    q.v = q.v + np.array(a['bottomBracket'])
                q.v = q.v + np.array([0, 0, (i - .5) * 2.2])
                R.part_object(f'{t}_{nm}', q, mats)
        R.world_and_lights()
        R.setup_render(w=1200, h=520, samples=int(os.environ.get('SAMPLES', 16)))
        cam = R.camera('bikes', (4.6, 1.2, 0.3), (0, .55, 0), lens=40)
        out = os.environ.get('CAR_OUT', '/home/claude/wt3/f-scratch') + '/bikes.png'
        R.render_to(cam, out)
        print('wrote', out)
    else:
        main()
