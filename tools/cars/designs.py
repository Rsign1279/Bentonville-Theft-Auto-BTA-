"""Per-kind design parameters. Gameplay dimensions come from specs.json; the
rest is original styling (no real model, badge or grille is reproduced)."""


# Visual roof heights below the gameplay roof (round three): sports bodies sit lower than their
# collision boxes so they read as low cars. The chassis, wheelbase and wheels do not change.
VISUAL_ROOF = {'Sprint': 1.335, 'GT': 1.265}


def courier(s):
    L = s['length']; Lh = L / 2; B = s['chassisWidth'] / 2 - .075
    axle = s['wheel']['centreZ']; belt = 1.03
    return dict(
        name='Courier', klass='compact sedan', length=L, B=B, axle=axle, wheel_y=.37, arch_r=.415, chassis_w=s['chassisWidth'],
        floor=.165, sill=.30, shoulder=.86, belt=belt, ytop=1.15, core_top=.62,
        side_lower=[(.10, .90), (.20, .945), (.28, .968), (.36, .983), (.45, .981), (.53, .987), (.62, .997), (.74, 1.0), (.86, .999)],
        side_upper=[(.86, .999), (.89, .979), (.96, .957), (1.04, .925), (1.14, .84)],
        top=[(-Lh, .88), (-Lh + .05, 1.005), (-Lh + .10, 1.035), (-Lh + .30, 1.045), (-1.66, 1.05), (-1.50, 1.04), (-1.36, 1.025),
             (.98, 1.0), (1.14, .962), (1.30, .925), (1.62, .88), (1.90, .83), (2.06, .78), (Lh - .03, .738), (Lh, .70)],
        lean_front=[(.05, .15), (.17, .10), (.25, .045), (.34, .008), (.46, .0), (.58, .012), (.66, .04), (.72, .085), (.78, .16)],
        lean_rear=[(.05, .17), (.17, .12), (.27, .05), (.36, .012), (.50, .0), (.72, .0), (.84, .018), (.94, .055), (1.0, .10), (1.07, .17)],
        char_lines=[(.68, .020, .28, .042, -1.83, 1.63, -.028), (.46, -.010, .20, .041, -1.04, .96)],
        bow_front=.28, bow_rear=.17, corner_front=.30, corner_rear=.27, roll_top=.044, roll_bottom=.062,
        crown=.06, hood_crease=(.46, .012, 1.2, 2.05), flare_front=.014, flare_rear=.026, taper_front=.05, taper_rear=.03,
        door_front=.98, door_mid=-.12, door_rear=-.93, door_bottom=.27,
        gh=dict(yb=.985, yr=1.455, roof=s['roof'] + .008, roof_arch=.085, roof_peak=.18, wb=B - .05, wr=.613, tumble=1.22,
                zf0=1.10, zf1=.20, zr0=-1.72, zr1=-.78, kf=-.20, kr=-.35, wedge=.036, wedge_z=.86, arch=.105,
                bowf=(.16, .10), bowr=(.14, .09), rcf=(.05, .07), rcr=(.08, .12),
                vb=.07, vt=.93, frame_b=.03, frame_t=.045,
                side=[(('A', .07), (-.09, -.11)), ((-.19, -.20), ('C', .15))],
                black_pillars=('pillar1',)),
        det=dict(
            head=dict(s0=.32, s1=1.04, ylo=lerp_fn(.32, 1.04, .650, .710, 1.36), yhi=lerp_fn(.32, 1.04, .700, .797, 1.21), style=head_style_modern),
            tail=dict(s0=.26, s1=1.14, ylo=lerp_fn(.26, 1.14, .860, .800), yhi=lerp_fn(.26, 1.14, .902, .971, 1.25), style=tail_style_modern),
            fascia=courier_fascia(),
            trunk_line=.80, hood_x=.17,
        ),
    )


def courier_fascia():
    S = STYLE_IDS
    return [
        # front: slim upper intake between the lamps, big lower grille in a gloss bezel, corner air curtains
        dict(front=True, s=((-.31, .31), (-.33, .33)), y=(.630, .677), style=S['gloss_black'], lift=.004, skirt=S['gloss_black'], n=(10, 1), name='grille_top'),
        dict(front=True, s=((-.46, .46), (-.575, .575)), y=(.232, .505), style=S['gloss_black'], lift=.0045, n=(20, 3), name='grille_bezel'),
        dict(front=True, s=((-.44, .44), (-.55, .55)), y=(.25, .488), style=S['grille'], lift=.008, skirt=S['gloss_black'], depth=.004, n=(20, 4), name='grille'),
        dict(front=True, s=((.66, .74), (.70, .80)), y=(.275, .462), style=S['grille'], lift=.004, skirt=S['gloss_black'], n=(3, 3), mirror=True, name='curtain'),
        dict(front=True, s=((-.92, .92), (-.95, .95)), y=(.172, .222), style=S['trim'], lift=.003, n=(16, 1), name='lip'),
        # rear: light bar linking the lamps, plate in a gloss recess, dark diffuser with reflectors
        dict(kind='ribbon', front=False, s=(-.27, .27), y=.884, width=.022, lift=.007, style=S['taillamp'], lod1=True, n=5),
        dict(front=False, s=((-.185, .185), (-.185, .185)), y=(.562, .752), style=S['gloss_black'], lift=.003, n=(4, 2), name='plate_recess'),
        dict(front=False, s=((-.155, .155), (-.155, .155)), y=(.58, .735), style=S['plate'], lift=.008, skirt=S['gloss_black'], n=(4, 1), name='plate'),
        dict(front=False, s=((-.80, .80), (-.88, .88)), y=(.18, .32), style=S['trim'], lift=.003, n=(14, 2), name='diffuser'),
        dict(kind='ribbon', front=False, s=(.62, .84), y=.355, width=.022, lift=.006, style=S['taillamp'], n=6, mirror=True),
    ]


def common(s, **kw):
    L = s['length']; B = s['chassisWidth'] / 2 - .075
    d = dict(length=L, B=B, axle=s['wheel']['centreZ'], wheel_y=.37, arch_r=.415, chassis_w=s['chassisWidth'],
             roll_top=.036, roll_bottom=.055, taper_front=.05, taper_rear=.03, steer_room=.14)
    d.update(kw)
    return d


def wagon(s):
    L = s['length']; Lh = L / 2; B = s['chassisWidth'] / 2 - .075
    return common(
        s, name='Wagon', klass='compact crossover (5-door)',
        floor=.20, sill=.36, shoulder=.96, belt=1.10, ytop=1.24, core_top=.70,
        side_lower=[(.14, .91), (.24, .95), (.32, .972), (.40, .985), (.50, .988), (.60, .993), (.72, .999), (.84, 1.0), (.96, .998)],
        side_upper=[(.96, .998), (.99, .98), (1.05, .962), (1.12, .935), (1.22, .86)],
        top=[(-Lh, .98), (-Lh + .04, 1.09), (-Lh + .10, 1.12), (-2.0, 1.125), (-1.8, 1.12), (-1.6, 1.11),
             (1.02, 1.085), (1.20, 1.06), (1.45, 1.025), (1.75, .99), (2.0, .955), (2.15, .925), (Lh - .03, .895), (Lh, .86)],
        lean_front=[(.07, .16), (.20, .10), (.30, .04), (.40, .008), (.55, .0), (.70, .008), (.80, .03), (.86, .07), (.91, .14)],
        lean_rear=[(.07, .16), (.20, .10), (.30, .04), (.40, .01), (.55, .0), (.85, .0), (.95, .012), (1.05, .035), (1.12, .08), (1.18, .15)],
        char_lines=[(.64, .010, .30, .05, -2.0, 1.85)],
        bow_front=.22, bow_rear=.14, corner_front=.28, corner_rear=.22, roll_top=.04, roll_bottom=.06,
        crown=.055, hood_crease=(.46, .014, 1.15, 2.1), flare_front=.02, flare_rear=.028, taper_front=.04, taper_rear=.025,
        door_front=1.0, door_mid=-.10, door_rear=-.96, door_bottom=.33, arch_trim=.065,
        hull_res={0: dict(nz=52)},
        seat_z=-.05, rear_seat_z=-.92, exhaust_x=(-.55,),
        gh=dict(yb=1.055, yr=1.62, roof=s['roof'] + .008, roof_arch=.026, roof_peak=-.22, wb=B - .045, wr=.786, tumble=1.88,
                zf0=1.10, zf1=.39, zr0=-2.12, zr1=-2.00, kf=-.145, kr=-.035, wedge=.012, wedge_z=.9, arch=.041,
                bowf=(.16, .10), bowr=(.06, .04), rcf=(.05, .07), rcr=(.10, .12),
                vb=.07, vt=.92, frame_b=.03, frame_t=.04,
                side=[(('A', .07), (-.08, -.10)), ((-.18, -.19), (-1.02, -1.06)), ((-1.14, -1.16), ('C', .14))],
                black_pillars=('pillar1', 'pillar2')),
        det=dict(
            head=dict(s0=.43, s1=1.07, ylo=lerp_fn(.43, 1.07, .740, .710, 1.25), yhi=lerp_fn(.43, 1.07, .830, .897), style=head_style_modern),
            tail=dict(s0=.58, s1=1.10, ylo=lerp_fn(.58, 1.10, .982, .807, 1.63), yhi=lerp_fn(.58, 1.10, 1.059, 1.046, .8),
                      style=tail_style_pickup, style_lod1=simple_tail_style_pickup),
            fascia=wagon_fascia(), trunk_line=.74, hood_x=.17,
        ),
        extras=wagon_extras,
    )


def wagon_fascia():
    S = STYLE_IDS
    return [
        dict(front=True, s=((-.42, .42), (-.455, .455)), y=(.488, .745), style=S['gloss_black'], lift=.0045, n=(16, 3), name='grille_bezel'),
        dict(front=True, s=((-.40, .40), (-.435, .435)), y=(.50, .732), style=S['grille'], lift=.008, skirt=S['gloss_black'], depth=.004, n=(16, 4), name='grille'),
        dict(front=True, s=((-.92, .92), (-.95, .95)), y=(.205, .30), style=S['trim'], lift=.003, n=(18, 1), name='lower_trim'),
        dict(front=True, s=((-.48, .48), (-.56, .56)), y=(.31, .44), style=S['grille'], lift=.006, skirt=S['gloss_black'], n=(14, 2), name='intake', relief_n=6),
        dict(front=True, s=((-.40, .40), (-.44, .44)), y=(.215, .285), style=S['rim'], lift=.007, skirt=S['trim'], n=(10, 1), name='skid'),
        dict(front=True, s=((.66, .76), (.70, .82)), y=(.34, .50), style=S['grille'], lift=.004, skirt=S['gloss_black'], n=(3, 3), mirror=True, name='curtain'),
        dict(kind='ribbon', front=False, s=(-.59, .59), y=1.025, width=.026, lift=.007, style=S['taillamp'], lod1=True, n=9),
        dict(front=False, s=((-.185, .185), (-.185, .185)), y=(.765, .945), style=S['gloss_black'], lift=.003, n=(4, 2), name='plate_recess'),
        dict(front=False, s=((-.155, .155), (-.155, .155)), y=(.78, .93), style=S['plate'], lift=.008, skirt=S['gloss_black'], n=(4, 1), name='plate'),
        dict(front=False, s=((-.92, .92), (-.95, .95)), y=(.205, .40), style=S['trim'], lift=.003, n=(18, 2), name='rear_trim'),
        dict(front=False, s=((-.40, .40), (-.42, .42)), y=(.215, .275), style=S['rim'], lift=.007, skirt=S['trim'], n=(8, 1), name='rear_skid'),
        dict(kind='ribbon', front=False, s=(.64, .86), y=.45, width=.022, lift=.006, style=S['taillamp'], n=6, mirror=True),
    ]


def wagon_extras(hull, d, lod):
    from carlib.prims import tube, superquadric
    g = d['gh']; O = []
    x = g['wr'] - .075; y = g['yr'] + .084
    z0 = g['zf1'] - .19; z1 = g['zr1'] + .24
    for sgn in (1, -1):
        zs = np.linspace(z0, z1, 10 if lod == 0 else 3)
        ys = y + .012 * np.sin(np.linspace(0, np.pi, len(zs)))
        path = np.stack([np.full_like(zs, sgn * x), ys, zs], 1)
        O.append(tube(path, .021, 6 if lod == 0 else 4, STYLE_IDS['gloss_black'], name='rail'))
        for z in (z0 + .06, z1 - .06):
            O.append(superquadric((sgn * x, y - .043, z), (.023, .045, .071), .5, .5, 3, 6, STYLE_IDS['gloss_black'], name='rail_foot'))
    return O, []


def sprint(s):
    L = s['length']; Lh = L / 2; B = s['chassisWidth'] / 2 - .075
    return common(
        s, name='Sprint', klass='sport hatchback (2-door)',
        floor=.14, sill=.32, shoulder=.79, belt=.89, ytop=1.0, core_top=.57, arch_r=.412,
        # round six: a sport hatchback on a wide track: flared haunches, rising crease and rocker
        arch_r_rear=.398, arch_raise=(.006, .012), arch_lip=(0, .008), arch_fit=True, wheel_x=(.83, .867),
        rocker_top=(.32, .35), hull_res={1: dict(ny=8, nz=28, arch_lip=False)},
        side_lower=[(.09, .86), (.18, .90), (.26, .925), (.34, .945), (.42, .965), (.50, .985), (.60, .997), (.70, 1.0), (.79, .999)],
        side_upper=[(.79, .999), (.82, .978), (.87, .952), (.94, .91), (1.04, .82)],
        top=[(-Lh, .80), (-Lh + .03, .875), (-Lh + .08, .90), (-1.95, .915), (-1.80, .93), (-1.70, .935),
             (.84, .90), (1.00, .875), (1.25, .835), (1.52, .785), (1.78, .735), (1.98, .69), (Lh - .03, .65), (Lh, .615)],
        lean_front=[(.05, .14), (.15, .09), (.23, .04), (.31, .005), (.42, .0), (.52, .012), (.58, .04), (.63, .085), (.68, .15)],
        # raked tail: the rear face leans forward ~9 deg from the valance to the hatch
        lean_rear=[(.05, .15), (.15, .09), (.24, .035), (.32, .006), (.40, .012), (.50, .028), (.60, .044), (.70, .060), (.78, .074),
                   (.84, .088), (.89, .11), (.94, .15), (.99, .21)],
        char_lines=[(.74, .012, .24, .035, -1.85, 1.7, .0169), (.47, -.014, .11, .03, -1.0, .80, .025)],
        bow_front=.25, bow_rear=.14, corner_front=.28, corner_rear=.24, roll_top=.034,
        crown=.06, fender_peak=(.07, .05, .74, .55), hood_crease=(.42, .012, 1.1, 1.95), flare_front=.04, flare_rear=.057, taper_front=.05, taper_rear=.03,
        door_front=.92, door_mid=-.43, door_rear=None, door_bottom=.25, rear_doors=False,
        seat_z=-.10, rear_seat_z=-.86, exhaust_x=(-.10, .10), exhaust_sides=8,
        gh=dict(yb=.853, yr=1.30, roof=VISUAL_ROOF['Sprint'], roof_arch=.05, roof_peak=.42, wb=B - .03, wr=.70, tumble=1.55,
                zf0=.88, zf1=.20, zr0=-1.76, zr1=-1.24, kf=-.16, kr=-.08, wedge=.032, wedge_z=.9, arch=.04,
                bowf=(.16, .10), bowr=(.12, .06), rcf=(.05, .07), rcr=(.10, .10),
                vb=.08, vt=.92, frame_b=.03, frame_t=.045,
                side=[(('A', .07), (-.40, -.42)), ((-.50, -.51), ('C', .30, .10))],
                black_pillars=('pillar1',)),
        det=dict(
            head=dict(s0=.36, s1=1.04, ylo=lerp_fn(.36, 1.04, .585, .605, 1.3), yhi=lerp_fn(.36, 1.04, .645, .68), style=head_style_modern),
            # thin, wide tail lamps high on the raked tail
            tail=dict(s0=.22, s1=1.06, ylo=lerp_fn(.22, 1.06, .805, .80), yhi=lerp_fn(.22, 1.06, .875, .87, .8), style=tail_style_modern),
            fascia=sprint_fascia(), trunk_line=.70, hood_x=.17, lamp_n=(8, 4),
        ),
        extras=sprint_extras,
    )


def sprint_fascia():
    S = STYLE_IDS
    return [
        dict(front=True, s=((-.34, .34), (-.35, .35)), y=(.592, .626), style=S['gloss_black'], lift=.004, skirt=S['gloss_black'], n=(10, 1), name='grille_top'),
        dict(front=True, s=((-.44, .44), (-.585, .585)), y=(.185, .485), style=S['gloss_black'], lift=.0045, n=(20, 3), name='grille_bezel'),
        dict(front=True, s=((-.42, .42), (-.56, .56)), y=(.20, .47), style=S['grille'], lift=.008, skirt=S['gloss_black'], depth=.004, n=(20, 4), name='grille'),
        dict(front=True, s=((.64, .80), (.68, .87)), y=(.22, .44), style=S['grille'], lift=.004, skirt=S['gloss_black'], n=(4, 3), mirror=True, name='side_intake'),
        dict(front=True, s=((-.90, .90), (-.93, .93)), y=(.148, .19), style=S['gloss_black'], lift=.006, skirt=S['trim'], n=(18, 1), name='splitter'),
        dict(kind='ribbon', front=False, s=(-.24, .24), y=.838, width=.014, lift=.007, style=S['taillamp']),
        dict(front=False, s=((-.185, .185), (-.185, .185)), y=(.505, .695), style=S['gloss_black'], lift=.003, n=(4, 2), name='plate_recess'),
        dict(front=False, s=((-.155, .155), (-.155, .155)), y=(.523, .678), style=S['plate'], lift=.008, skirt=S['gloss_black'], n=(4, 1), name='plate'),
        dict(front=False, s=((-.72, .72), (-.82, .82)), y=(.15, .345), style=S['trim'], lift=.008, n=(16, 2), n1=(4, 3), name='diffuser'),
        dict(kind='ribbon', front=False, s=(.60, .80), y=.37, width=.02, lift=.006, style=S['taillamp'], n=6, mirror=True),
    ]


def sprint_extras(hull, d, lod):
    return [roof_spoiler(d['gh'], lod)], []


def roof_spoiler(g, lod, half=.58, reach=.062):
    """Roof spoiler lip carrying the roof line rearward past the hatch glass header.

    Swept along the roof's rear edge (the cabin's v = 1 ring, which bows forward at the sides): the
    leading edge lies on the roof skin just ahead of the edge, the blade stands ~1 cm proud over it and
    trails `reach` behind it with a slight kick-up; the ends taper to a point in plan. It sits on the
    roof rather than in it, so no roof skin is buried under it (a blade overlapping the roof shaded the
    roof behind the apex black in the baked AO and left its underside facing into the cabin)."""
    from carlib.mesh import Part, quad_grid, drop_degenerate
    ring, labels = g['_roof_ring']
    rear = np.array([ring[j] for j, l in enumerate(labels) if l[0] == 'rear'])
    rear = rear[np.argsort(rear[:, 0])]
    cab = g['_cabin']; T = cab.v[cab.t]

    def roof_y(x, z):
        # highest cabin-skin hit of a vertical ray at (x, z)
        o = np.array([x, 5.0, z]); dvec = np.array([0, -1.0, 0])
        e1 = T[:, 1] - T[:, 0]; e2 = T[:, 2] - T[:, 0]
        p = np.cross(dvec, e2); det = (e1 * p).sum(1)
        ok = np.abs(det) > 1e-12; inv = np.where(ok, 1 / np.where(ok, det, 1), 0)
        s = o - T[:, 0]; u = (s * p).sum(1) * inv
        q = np.cross(s, e1); v = (q * dvec).sum(1) * inv; t = (q * e2).sum(1) * inv
        hit = ok & (u >= 0) & (u <= 1) & (v >= 0) & (u + v <= 1) & (t > 0)
        return 5.0 - t[hit].min()

    ns = 11 if lod == 0 else 4
    xs = half * np.sin(np.linspace(-np.pi / 2, np.pi / 2, ns))
    # section (dz, dy) from the edge point, leading edge -> top -> trailing tip -> underside
    if lod == 0:
        sec = [None, (-.015, .011), (-reach, .013), (-reach + .006, .006), (-.008, .0)]
    else:
        sec = [None, (-reach, .013), (-reach + .006, .006), (-.008, .0)]
    rows = []
    for x in xs:
        ze = np.interp(x, rear[:, 0], rear[:, 2]); ye = np.interp(x, rear[:, 0], rear[:, 1])
        za = ze + .03
        pts = [(za, roof_y(x, za) + .002)] + [(ze + dz, ye + dy) for dz, dy in sec[1:]]
        P = np.array([(x, y, z) for z, y in pts])
        # ends taper to a point in plan and section
        f = np.sqrt(max(1 - (x / half) ** 4, 0.0))
        c = P.mean(0)
        rows.append(c + (P - c) * f)
    V, Tq = quad_grid(np.array(rows), closed_v=True)
    sp = drop_degenerate(Part('spoiler', V, Tq, STYLE_IDS['gloss_black'], smooth_angle=50))
    # wind outward: each face away from the blade's own centre line
    cen = V[sp.t].mean(1); fn = np.cross(V[sp.t[:, 1]] - V[sp.t[:, 0]], V[sp.t[:, 2]] - V[sp.t[:, 0]])
    axis = np.array([r.mean(0) for r in rows])
    mid = np.stack([cen[:, 0], np.interp(cen[:, 0], axis[:, 0], axis[:, 1]), np.interp(cen[:, 0], axis[:, 0], axis[:, 2])], 1)
    flip = np.einsum('ij,ij->i', fn, cen - mid) < 0
    sp.t[flip] = sp.t[flip][:, ::-1]
    return sp


def gt(s):
    L = s['length']; Lh = L / 2; B = s['chassisWidth'] / 2 - .075
    return common(
        s, name='GT', klass='sports coupe / grand tourer (2-door)',
        floor=.13, sill=.30, shoulder=.74, belt=.83, ytop=.95, core_top=.53, arch_r=.408,
        # round six: tighter arches over a wider track, flared lips, a tucked sill and a rising rocker
        arch_r_rear=.398, arch_raise=(.006, .015), arch_lip=(0, .008), arch_fit=True, wheel_x=(.87, .8925),
        rocker_top=(.30, .34), hull_res={1: dict(ny=8, nz=28, arch_lip=False)},
        side_lower=[(.08, .84), (.16, .875), (.24, .90), (.32, .925), (.40, .955), (.48, .98), (.56, .995), (.64, 1.0), (.74, .999)],
        side_upper=[(.74, .999), (.77, .976), (.82, .946), (.88, .90), (.96, .82)],
        top=[(-Lh, .70), (-Lh + .02, .80), (-Lh + .05, .834), (-Lh + .10, .812), (-1.95, .832), (-1.75, .852), (-1.35, .860), (-.90, .858),
             (.64, .835), (.80, .825), (1.05, .805), (1.35, .775), (1.62, .735), (1.86, .69), (2.05, .645), (Lh - .03, .61), (Lh, .575)],
        lean_front=[(.05, .13), (.14, .08), (.21, .035), (.28, .005), (.38, .0), (.46, .015), (.52, .045), (.56, .09), (.60, .16)],
        lean_rear=[(.05, .15), (.14, .10), (.22, .04), (.30, .01), (.42, .0), (.62, .0), (.70, .01), (.76, .02), (.80, .03), (.84, .05), (.89, .12)],
        # shoulder crease rising toward the haunch, and a lower-door scallop that kicks up to the rear
        char_lines=[(.70, .012, .22, .035, -1.9, 1.75, .0164), (.44, -.015, .12, .03, -1.15, .95, .03)],
        bow_front=.28, bow_rear=.14, corner_front=.30, corner_rear=.26, roll_top=.032,
        crown=.06, fender_peak=(.06, .04, .74, .55), hood_crease=(.40, .012, .95, 2.0), flare_front=.045, flare_rear=.065, taper_front=.06, taper_rear=.03,
        door_front=.84, door_mid=-.62, door_rear=None, door_bottom=.24, rear_doors=False,
        seat_z=-.16, rear_seat_z=-.98, exhaust_x=(-.66, -.54, .54, .66), exhaust_sides=8,
        gh=dict(yb=.797, yr=1.227, roof=VISUAL_ROOF['GT'], roof_arch=.07, roof_peak=.14, wb=B - .06, wr=.67, tumble=1.7,
                zf0=.62, zf1=-.06, zr0=-1.78, zr1=-.82, kf=-.15, kr=-.2, wedge=.025, wedge_z=.9, arch=.08,
                bowf=(.18, .10), bowr=(.20, .08), rcf=(.05, .07), rcr=(.10, .10),
                vb=.08, vt=.92, frame_b=.03, frame_t=.045,
                side=[(('A', .07), (-.56, -.58)), ((-.65, -.66), ('C', .30, .06))],
                black_pillars=('pillar1',)),
        det=dict(
            head=dict(s0=.32, s1=1.0, ylo=lerp_fn(.32, 1.0, .54, .56, 1.3), yhi=lerp_fn(.32, 1.0, .585, .625), style=head_style_modern),
            tail=dict(s0=.40, s1=1.10, ylo=lerp_fn(.40, 1.10, .665, .64), yhi=lerp_fn(.40, 1.10, .748, .752, .8), style=tail_style_modern),
            fascia=gt_fascia(), trunk_line=.66, hood_x=.15, lamp_n=(8, 4),
        ),
    )


def gt_fascia():
    S = STYLE_IDS
    return [
        dict(front=True, s=((-.52, .52), (-.68, .68)), y=(.165, .415), style=S['gloss_black'], lift=.0045, n=(22, 3), name='grille_bezel'),
        dict(front=True, s=((-.50, .50), (-.66, .66)), y=(.18, .40), style=S['grille'], lift=.008, skirt=S['gloss_black'], depth=.004, n=(22, 4), name='grille'),
        dict(front=True, s=((.74, .88), (.78, .96)), y=(.20, .42), style=S['grille'], lift=.004, skirt=S['gloss_black'], n=(4, 3), mirror=True, name='side_intake'),
        dict(front=True, s=((-.90, .90), (-.93, .93)), y=(.135, .172), style=S['gloss_black'], lift=.007, skirt=S['trim'], n=(18, 1), name='splitter'),
        dict(kind='ribbon', front=False, s=(-.40, .40), y=.706, width=.018, lift=.007, style=S['taillamp'], n=30),
        dict(front=False, s=((-.185, .185), (-.185, .185)), y=(.445, .635), style=S['gloss_black'], lift=.003, n=(4, 2), name='plate_recess'),
        dict(front=False, s=((-.155, .155), (-.155, .155)), y=(.463, .618), style=S['plate'], lift=.008, skirt=S['gloss_black'], n=(4, 1), name='plate'),
        dict(front=False, s=((-.80, .80), (-.88, .88)), y=(.14, .33), style=S['trim'], lift=.008, n=(16, 3), name='diffuser'),
    ]


def patrol(s):
    L = s['length']; Lh = L / 2; B = s['chassisWidth'] / 2 - .075
    return common(
        s, name='Patrol', klass='full-size police sedan', length=L - .07,
        floor=.17, sill=.31, shoulder=.88, belt=1.04, ytop=1.16, core_top=.63,
        side_lower=[(.10, .90), (.20, .945), (.28, .968), (.36, .983), (.45, .981), (.53, .987), (.62, .997), (.75, 1.0), (.88, .999)],
        side_upper=[(.88, .999), (.91, .979), (.98, .957), (1.06, .925), (1.16, .84)],
        top=[(-Lh, .90), (-Lh + .05, 1.02), (-Lh + .10, 1.05), (-Lh + .30, 1.06), (-1.70, 1.065), (-1.55, 1.055), (-1.40, 1.04),
             (1.0, 1.01), (1.15, .98), (1.35, .945), (1.65, .905), (1.90, .865), (2.08, .83), (Lh - .03, .795), (Lh, .76)],
        lean_front=[(.05, .14), (.17, .10), (.25, .045), (.34, .008), (.46, .0), (.60, .008), (.70, .03), (.76, .07), (.82, .14)],
        lean_rear=[(.05, .17), (.17, .12), (.27, .05), (.36, .012), (.50, .0), (.72, .0), (.84, .018), (.94, .055), (1.0, .10), (1.07, .17)],
        char_lines=[(.58, .010, .30, .05, -1.9, 1.8)],
        bow_front=.20, bow_rear=.12, corner_front=.25, corner_rear=.22,
        crown=.055, hood_crease=(.46, .012, 1.2, 2.1), flare_front=.014, flare_rear=.022,
        door_front=.99, door_mid=-.11, door_rear=-.95, door_bottom=.28,
        livery='patrol', livery_front=.99, livery_rear=-.95,
        gh=dict(yb=.995, yr=1.395, roof=s['roof'] - .092, roof_arch=.05, roof_peak=.05, wb=B - .05, wr=.67, tumble=1.5,
                zf0=1.10, zf1=.30, zr0=-1.66, zr1=-.92, kf=-.15, kr=-.3, wedge=.02, wedge_z=.9, arch=.07,
                bowf=(.16, .10), bowr=(.14, .09), rcf=(.05, .07), rcr=(.08, .12),
                vb=.07, vt=.93, frame_b=.03, frame_t=.045,
                side=[(('A', .07), (-.08, -.10)), ((-.18, -.19), ('C', .15))],
                black_pillars=('pillar1',)),
        det=dict(
            head=dict(s0=.42, s1=1.04, ylo=lerp_fn(.42, 1.04, .68, .70, 1.3), yhi=lerp_fn(.42, 1.04, .755, .79), style=head_style_modern),
            tail=dict(s0=.30, s1=1.14, ylo=lerp_fn(.30, 1.14, .845, .82), yhi=lerp_fn(.30, 1.14, .935, .935, .8), style=tail_style_modern),
            fascia=patrol_fascia(), trunk_line=.80, hood_x=.17,
        ),
        extras=patrol_extras,
    )


def patrol_fascia():
    S = STYLE_IDS
    return [
        dict(front=True, s=((-.40, .40), (-.42, .42)), y=(.505, .715), style=S['gloss_black'], lift=.0045, n=(14, 3), name='grille_bezel'),
        dict(front=True, s=((-.38, .38), (-.40, .40)), y=(.52, .70), style=S['grille'], lift=.008, skirt=S['gloss_black'], depth=.004, n=(14, 3), name='grille'),
        dict(front=True, s=((-.50, .50), (-.56, .56)), y=(.26, .42), style=S['grille'], lift=.006, skirt=S['gloss_black'], n=(14, 2), name='intake'),
        dict(front=True, s=((-.92, .92), (-.95, .95)), y=(.18, .232), style=S['trim'], lift=.003, n=(16, 1), name='lip'),
        dict(front=False, s=((-.185, .185), (-.185, .185)), y=(.562, .752), style=S['gloss_black'], lift=.003, n=(4, 2), name='plate_recess'),
        dict(front=False, s=((-.155, .155), (-.155, .155)), y=(.58, .735), style=S['plate'], lift=.008, skirt=S['gloss_black'], n=(4, 1), name='plate'),
        dict(front=False, s=((-.82, .82), (-.88, .88)), y=(.19, .31), style=S['trim'], lift=.003, n=(14, 2), name='diffuser'),
        dict(kind='ribbon', front=False, s=(.62, .84), y=.36, width=.022, lift=.006, style=S['taillamp'], n=6, mirror=True),
    ]


def patrol_extras(hull, d, lod):
    from carlib.prims import tube, superquadric
    S = STYLE_IDS; g = d['gh']; O = []
    L0 = lod == 0
    zc = .5 * (g['zf1'] + g['zr1']) + .12
    y0 = g['roof'] - .006
    nu, nv = (4, 12) if L0 else (2, 6)
    O.append(superquadric((0, y0 + .03, zc), (.60, .03, .15), .3, .2, nu, nv, S['beacon_base'], name='bar_base'))
    for sgn, st in ((1, S['beacon_red']), (-1, S['beacon_blue'])):
        O.append(superquadric((sgn * .30, y0 + .072, zc), (.285, .032, .125), .4, .25, nu, nv, st, name='bar_lamp'))
    for sgn in (1, -1):
        O.append(superquadric((sgn * .55, y0 + .004, zc), (.03, .012, .12), .5, .5, 2, 6, S['beacon_base'], name='bar_foot'))
    # push bar ahead of the grille
    Lh = d['length'] / 2; zf = Lh + .045
    for x in (-.34, .34):
        O.append(tube(np.array([[x, .24, zf - .07], [x, .30, zf], [x, .66, zf - .01], [x, .72, zf - .10]]), .022, 8 if L0 else 4, S['trim'], name='push_post'))
    for y in (.40, .60):
        O.append(tube(np.array([[-.40, y, zf + .005], [.40, y, zf + .005]]), .018, 8 if L0 else 4, S['trim'], name='push_rail'))
    O.append(superquadric((0, .50, zf + .012), (.36, .09, .012), .4, .4, 2, 6, S['trim'], name='push_pad'))
    # A-pillar spotlight on the driver (-x) side
    if L0:
        O.append(superquadric((-(g['wb'] - .01), g['yb'] + .16, g['zf0'] - .52), (.045, .045, .06), .5, .5, 4, 8, S['chrome'], name='spot'))
    return O, []


# Bodies that ride on another kind's gameplay chassis (collision box, wheelbase, wheels).
CHASSIS = {'Pickup': 'Wagon'}

# Pickup bed: the hull's top drops to the bed floor behind the cab; the walls and tailgate are one
# loft around the bed whose outer face follows the 'full' hull (the same body with the top kept at
# rail height), so lamps and fascia on the walls sit on that full hull.
BED = dict(front=-.50, floor=.86, rail=1.15, wall=.055, low=.80)


def _pickup_top(Lh, bed):
    front = [(Lh, .95), (Lh - .03, 1.00), (2.10, 1.06), (1.80, 1.10), (1.40, 1.14), (1.05, 1.17), (.60, 1.18), (-.40, 1.18)]
    if bed:
        rear = [(-.43, 1.175), (-.47, .88), (-.52, BED['floor']), (-Lh + .10, BED['floor']), (-Lh + .04, BED['floor'] - .01), (-Lh, .78)]
    else:
        rear = [(-.43, 1.18), (-Lh + .10, 1.18), (-Lh + .04, 1.16), (-Lh, 1.06)]
    return sorted(front + rear)


def pickup(s):
    L = s['length'] + .23; Lh = L / 2; B = s['chassisWidth'] / 2 - .075
    d = common(
        s, name='Pickup', klass='full-size pickup (single cab, short bed)', length=L,
        floor=.22, sill=.38, shoulder=.98, belt=1.15, ytop=1.24, core_top=.72,
        side_lower=[(.14, .91), (.24, .95), (.32, .972), (.40, .985), (.50, .99), (.60, .995), (.72, 1.0), (.86, 1.0), (.98, .999)],
        side_upper=[(.98, .999), (1.04, .992), (1.10, .975), (1.16, .945), (1.24, .86)],
        top=_pickup_top(Lh, True),
        lean_front=[(.07, .16), (.20, .10), (.30, .045), (.40, .012), (.55, .0), (.80, .0), (.92, .02), (.98, .05), (1.02, .10), (1.06, .16)],
        lean_rear=[(.07, .12), (.20, .07), (.30, .03), (.40, .008), (.55, .0), (1.10, .0), (1.16, .02), (1.22, .06)],
        char_lines=[(.73, .018, .29, .047, -2.1, 2.0), (.50, -.012, .20, .055, -1.06, .95)],
        bow_front=.13, bow_rear=.05, corner_front=.18, corner_rear=.12, roll_top=.043, roll_bottom=.061,
        crown=.041, hood_crease=(.41, .033, .98, 2.04), flare_front=.02, flare_rear=.024, taper_front=.026, taper_rear=.0,
        door_front=1.0, door_mid=-.36, door_rear=None, door_bottom=.36, rear_doors=False, rear_seat=False,
        hull_res={0: dict(nz=56)},
        seat_z=.10, exhaust_x=(-.62,),
        gh=dict(yb=1.15, yr=1.62, roof=s['roof'] + .008, roof_arch=.025, roof_peak=-.25, wb=B - .05, wr=.785, tumble=1.65,
                zf0=1.02, zf1=.44, zr0=-.36, zr1=-.31, kf=-.16, kr=-.02, wedge=.0, wedge_z=.9, arch=.044,
                bowf=(.16, .10), bowr=(.04, .03), rcf=(.05, .07), rcr=(.06, .08),
                vb=.07, vt=.92, frame_b=.03, frame_t=.04,
                side=[(('A', .07), ('C', .09))]),
        det=dict(
            head=dict(s0=.68, s1=1.03, ylo=lerp_fn(.68, 1.03, .624, .680), yhi=lerp_fn(.68, 1.03, 1.009, .973),
                      style=head_style_pickup, style_lod1=head_style_pickup),
            tail=dict(s0=.68, s1=.95, ylo=.832, yhi=1.10, style=tail_style_pickup, style_lod1=simple_tail_style_pickup, surround=.022),
            fascia=pickup_fascia(), trunk_line=None, hood_x=.17, grille_lip=STYLE_IDS['chrome'],
        ),
        extras=pickup_extras,
    )
    d['bed'] = dict(BED, top_full=_pickup_top(Lh, False))
    d['extra_z_breaks'] = [-.43, -.50]
    return d


def tail_style_pickup(u, v):
    st = _np.full(u.shape, _S['taillamp'])
    st[(v > .40) & (v < .58)] = _S['reverse']
    return st


def simple_tail_style_pickup(u, v):
    return _np.where((v < .5) & (u < .45), _S['reverse'], _S['taillamp'])


def head_style_pickup(u, v):
    st = _np.full(u.shape, _S['lamp_housing'])
    st[(v > .73) | ((u > .61) & (v > .31))] = _S['headlamp']
    st[v < .26] = _S['indicator']
    return st


def pickup_fascia():
    S = STYLE_IDS
    return [
        dict(front=True, s=((-.60, .60), (-.63, .63)), y=(.54, .959), style=S['gloss_black'], lift=.0045, n=(18, 3), name='grille_bezel'),
        dict(front=True, s=((-.56, .56), (-.59, .59)), y=(.57, .924), style=S['grille'], lift=.008, skirt=S['gloss_black'], depth=.004, n=(18, 4), name='grille'),
        dict(kind='ribbon', front=True, s=(-.59, .59), y=.765, width=.039, lift=.017, style=S['chrome'], lod1=True, n=8),
        dict(front=True, s=((-.98, .98), (-1.0, 1.0)), y=(.26, .47), style=S['chrome'], lift=.02, skirt=S['trim'], depth=.004, n=(20, 2), name='bumper'),
        dict(front=True, s=((-.46, .46), (-.48, .48)), y=(.30, .43), style=S['trim'], lift=.024, skirt=S['trim'], n=(10, 1), name='bumper_vent'),
        dict(front=False, s=((-.99, .99), (-1.0, 1.0)), y=(.30, .47), style=S['chrome'], lift=.02, skirt=S['trim'], depth=.004, n=(20, 2), name='rear_bumper'),
        dict(front=False, s=((-.185, .185), (-.185, .185)), y=(.505, .685), style=S['gloss_black'], lift=.003, n=(4, 2), name='plate_recess'),
        dict(front=False, s=((-.155, .155), (-.155, .155)), y=(.52, .67), style=S['plate'], lift=.008, skirt=S['gloss_black'], n=(4, 1), name='plate'),
        dict(front=False, s=((-.11, .11), (-.11, .11)), y=(1.03, 1.07), style=S['gloss_black'], lift=.006, skirt=S['gloss_black'], n=(3, 1), name='tailgate_handle'),
    ]


def pickup_extras(hull, d, lod):
    """Bed walls and tailgate (one loft), bedliner floor, tailgate shut lines and the bike pad trim."""
    from carlib.mesh import Part
    from carlib.details import end_ribbon
    from carlib.prims import patch_from_grid, superquadric
    bed = d['bed']; L0 = lod == 0
    Lh = d['length'] / 2; zc = -Lh + .55
    full = hull  # details() hands extras the full (rail-height) hull for a bed body
    y_out = [bed['low'], bed['floor'], .94, 1.02, 1.09, bed['rail'] - .015, bed['rail']] if L0 else [bed['low'], .98, bed['rail']]
    zs = _np.linspace(bed['front'], zc, 7 if L0 else 3)
    th = _np.array([0, .22, .45, .7, .95, 1.2, 1.4, _np.pi / 2]) if L0 else _np.array([0, .55, 1.1, _np.pi / 2])
    path = []  # (origin x0, z0, dir x, dir z)
    for z in zs:
        path.append((z, 1.0, 0.0))
    for t in th[1:]:
        path.append((zc, _np.cos(t), -_np.sin(t)))
    path = path + [(z, -dx, dz) for (z, dx, dz) in path[::-1][1:]]
    n = len(path); m = len(y_out)
    grid = _np.zeros((n, m + 3, 3))
    for i, (z0, dx, dz) in enumerate(path):
        dirv = _np.array([dx, 0, dz])
        o = _np.array([[0, y, z0] for y in y_out]); t = o + dirv * 3.0
        P = full.trace(o, t) + dirv * .0015
        top = P[-1]
        inner = top - dirv * bed['wall']
        grid[i, :m] = P
        grid[i, m] = inner
        grid[i, m + 1] = inner * [1, 0, 1] + [0, .98 if L0 else bed['floor'], 0]
        grid[i, m + 2] = inner * [1, 0, 1] + [0, bed['low'], 0]
    from carlib.mesh import quad_grid
    V, T = quad_grid(grid)
    # styles per cell row: outer paint, rail cap black, inner bedliner
    rows = m + 2
    st_row = [STYLE_IDS['paint']] * (m - 1) + [STYLE_IDS['trim']] + [STYLE_IDS['trim']] * 2
    st = _np.tile(_np.array(st_row), (n - 1, 1)).ravel()
    st = _np.concatenate([st, st])
    loft = Part('bed_wall', V, T, st, smooth_angle=40)
    # outward: compare with the bed centre (the outer face looks away from it)
    c = _np.array([0, 1.0, (bed['front'] - Lh) / 2])
    fn = _np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    # row 0 cells are outer faces: decide the winding from them
    k = (n - 1)
    if _np.sum(_np.einsum('ij,ij->i', fn[:k * rows][::rows], V[T[:k * rows][::rows]].mean(1) - c)) < 0:
        loft.t = loft.t[:, ::-1].copy()
    O = [loft]
    # front end caps of the two walls (fan over the cross-section)
    for i in (0, n - 1):
        sec = grid[i]
        cen = sec.mean(0)
        v = _np.vstack([sec, cen[None]]); ci = len(sec)
        tris = [(j, (j + 1) % len(sec), ci) for j in range(len(sec))]
        cap = Part('bed_cap', v, tris, STYLE_IDS['paint'], smooth_angle=0)
        cap = cap if _np.sign(sum(_np.cross(v[a] - v[ci], v[b] - v[ci])[2] for a, b, _ in tris)) > 0 else cap.flipped()
        O.append(cap)
    # bedliner floor
    xi = d['B'] - bed['wall'] - .03
    xs = _np.linspace(-xi, xi, 5 if L0 else 2); zz = _np.linspace(bed['front'] - .02, -Lh + .10, 6 if L0 else 2)
    X, Z = _np.meshgrid(xs, zz, indexing='ij')
    o = _np.stack([X, _np.full_like(X, .5), Z], -1); t = o + [0, 1.0, 0]
    from carlib.shape import Hull
    low = d['_hull_low']
    Pf = low.trace(o, t); Nf = low.grad(Pf)
    O += patch_from_grid(Pf, Nf, .004, _np.full((X.shape[0] - 1, X.shape[1] - 1), STYLE_IDS['trim']), 'bed_floor')
    # Bed wheel tubs and running boards have recognizable depth even in the street LOD.
    for side in (-1, 1):
        O.append(superquadric((side * (xi - .090), bed['floor'] + .054, -d['axle']),
                              (.119, .111, .377), .55, .59, 4 if L0 else 2, 8 if L0 else 6,
                              STYLE_IDS['trim'], name='bed_wheel_tub'))
        O.append(superquadric((side * (d['B'] - .045), .285, .020),
                              (.094, .026, .822), .42, .27, 3 if L0 else 2, 8 if L0 else 6,
                              STYLE_IDS['trim'], name='running_board'))
    if L0:
        # tailgate shut lines
        ys = _np.linspace(bed['low'] + .01, bed['rail'] - .04, 10)
        for sgn in (1, -1):
            O.append(end_ribbon(full, False, _np.full_like(ys, sgn * .78), ys, width=.006, lift=.0035, style=STYLE_IDS['gap']))
        ss = _np.linspace(-.78, .78, 16)
        O.append(end_ribbon(full, False, ss, _np.full_like(ss, bed['low'] + .01), width=.006, lift=.0035, style=STYLE_IDS['gap']))
    O.append(bike_pad(full, d, lod))
    return O, []


def bike_pad(full, d, lod):
    """Padded cover hung over the tailgate (trim part, style 'pad')."""
    from carlib.mesh import Part, quad_grid
    bed = d['bed']; L0 = lod == 0
    xs = _np.linspace(-.60, .60, 7 if L0 else 3)
    Lh = d['length'] / 2
    rows = []
    for x in xs:
        o_out = lambda y: full.trace(_np.array([[x, y, -Lh + .6]]), _np.array([[x, y, -Lh - 1.0]]))[0]
        top = o_out(bed['rail'])
        z_in = top[2] + bed['wall']
        prof = [
            _np.array([x, bed['rail'] - .09, z_in + .012]),
            _np.array([x, bed['rail'] + .012, z_in + .012]),
            _np.array([x, bed['rail'] + .026, (top[2] + z_in) / 2]),
            top + [0, .012, -.014],
        ]
        for y in ((1.06, .98, .91) if L0 else (.95,)):
            prof.append(o_out(y) + [0, 0, -.016])
        rows.append(prof)
    G = _np.array(rows)
    V, T = quad_grid(G)
    p = Part('bike_pad', V, T, STYLE_IDS['pad'], smooth_angle=50)
    fn = _np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    c = _np.array([0, bed['rail'] - .2, -Lh + .3])
    if _np.sum(_np.einsum('ij,ij->i', fn, V[T].mean(1) - c)) < 0:
        p.t = p.t[:, ::-1].copy()
    return p


DESIGNS = {'Courier': courier, 'Wagon': wagon, 'Sprint': sprint, 'GT': gt, 'Patrol': patrol, 'Pickup': pickup}


import numpy as _np
import numpy as np
from carlib.mesh import STYLE as _S
STYLE_IDS = _S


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
    st[(v > .44) & (v < .56) & (u < .78)] = _S['gloss_black']
    st[(u > .08) & (u < .22) & (v < .26)] = _S['reverse']
    st[(u > .25) & (u < .36) & (v < .26)] = _S['indicator']
    return st
