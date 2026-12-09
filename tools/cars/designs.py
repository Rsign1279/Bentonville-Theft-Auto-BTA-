"""Per-kind design parameters. Gameplay dimensions come from specs.json; the
rest is original styling (no real model, badge or grille is reproduced)."""


def courier(s):
    L = s['length']; Lh = L / 2; B = s['chassisWidth'] / 2 - .075
    axle = s['wheel']['centreZ']; belt = 1.03
    return dict(
        name='Courier', klass='compact sedan', length=L, B=B, axle=axle, wheel_y=.37, arch_r=.415,
        floor=.165, sill=.30, shoulder=.86, belt=belt, ytop=1.15, core_top=.62,
        side_lower=[(.10, .90), (.20, .945), (.28, .968), (.36, .983), (.45, .981), (.53, .987), (.62, .997), (.74, 1.0), (.86, .999)],
        side_upper=[(.86, .999), (.89, .979), (.96, .957), (1.04, .925), (1.14, .84)],
        top=[(-Lh, .88), (-Lh + .05, 1.005), (-Lh + .10, 1.035), (-Lh + .30, 1.045), (-1.66, 1.05), (-1.50, 1.04), (-1.36, 1.025),
             (.98, 1.0), (1.14, .962), (1.30, .925), (1.62, .88), (1.90, .83), (2.06, .78), (Lh - .03, .738), (Lh, .70)],
        lean_front=[(.05, .14), (.17, .095), (.25, .04), (.34, .0), (.56, .0), (.64, .012), (.70, .04), (.76, .12)],
        lean_rear=[(.05, .16), (.17, .12), (.27, .045), (.36, .0), (.90, .0), (.98, .02), (1.07, .07)],
        bow_front=.21, bow_rear=.12, corner_front=.27, corner_rear=.24, roll_top=.036, roll_bottom=.055,
        crown=.035, hood_crease=(.46, .012, 1.2, 2.05), flare_front=.014, flare_rear=.026, taper_front=.05, taper_rear=.03,
        door_front=.98, door_mid=-.12, door_rear=-.93, door_bottom=.27,
        gh=dict(yb=.985, yr=1.50, roof=s['roof'] + .008, wb=B - .05, wr=.665, tumble=1.5,
                zf0=1.24, zf1=.34, zr0=-1.50, zr1=-.80, kf=-.8, kr=-.75, wedge=.03, wedge_z=.9, arch=.05,
                bowf=(.22, .12), bowr=(.17, .11), rcf=(.10, .17), rcr=(.13, .24),
                vb=.07, vt=.93, frame_b=.03, frame_t=.045,
                side=[((.84, .24), (-.085, -.10)), ((-.175, -.19), (-1.02, -.58))],
                black_pillars=('pillar1',)),
        det=dict(
            head=dict(s0=.44, s1=1.02, ylo=lerp_fn(.44, 1.02, .645, .70, 1.4), yhi=lerp_fn(.44, 1.02, .705, .745), style=head_style_modern),
            grille=dict(s=lerp_fn(0, 1, .46, .46), ylo=lerp_fn(0, .5, .47, .50, 2), yhi=lerp_fn(0, .5, .695, .69), slats=(.53, .575, .62, .66), sw=(.40, .48)),
            intake=dict(s=.62, ylo=.255, yhi=lerp_fn(0, .62, .40, .385)),
            vents=dict(s0=.70, s1=.84, ylo=lerp_fn(.70, .84, .29, .31), yhi=lerp_fn(.70, .84, .43, .45)),
            plate_front=None,
            lip_front=dict(s=1.05, ylo=.175, yhi=.235),
            tail=dict(s0=.30, s1=1.12, ylo=lerp_fn(.30, 1.12, .855, .845), yhi=lerp_fn(.30, 1.12, .945, .935, .8), style=tail_style_modern),
            tail_bar=.925,
            plate_rear=dict(w=.27, y=.60, h=.065),
            plate_panel=dict(w=.40, ylo=.565, yhi=.75),
            diffuser=dict(s=.92, ylo=.185, yhi=.34),
            reflectors=dict(s0=.62, s1=.86, y=.37),
            trunk_line=.80, hood_x=.17,
        ),
    )


DESIGNS = {'Courier': courier}


import numpy as _np
from carlib.mesh import STYLE as _S


def lerp_fn(s0, s1, y0, y1, p=1.0):
    return lambda s: y0 + (y1 - y0) * _np.clip((_np.abs(s) - s0) / (s1 - s0), 0, 1) ** p


def head_style_modern(u, v):
    st = _np.full(u.shape, _S['lamp_housing'])
    st[v > .74] = _S['headlamp']                      # LED signature strip along the top
    st[(u > .16) & (u < .46) & (v > .12) & (v < .62)] = _S['headlamp']   # projector module
    st[(u > .52) & (u < .80) & (v > .14) & (v < .60)] = _S['gloss_black']  # smoked reflector bay
    st[u > .86] = _S['indicator']
    return st


def tail_style_modern(u, v):
    st = _np.full(u.shape, _S['taillamp'])
    st[(v > .34) & (v < .62) & (u < .80)] = _S['gloss_black']
    st[(u > .06) & (u < .26) & (v < .30)] = _S['reverse']
    st[(u > .30) & (u < .45) & (v < .30)] = _S['indicator']
    return st
