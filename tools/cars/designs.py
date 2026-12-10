"""Per-kind design parameters. Gameplay dimensions come from specs.json; the
rest is original styling (no real model, badge or grille is reproduced)."""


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
        char_lines=[(.56, .012, .30, .05, -1.9, 1.75)],
        bow_front=.24, bow_rear=.12, corner_front=.27, corner_rear=.24, roll_top=.036, roll_bottom=.055,
        crown=.06, hood_crease=(.46, .012, 1.2, 2.05), flare_front=.014, flare_rear=.026, taper_front=.05, taper_rear=.03,
        door_front=.98, door_mid=-.12, door_rear=-.93, door_bottom=.27,
        gh=dict(yb=.985, yr=1.455, roof=s['roof'] + .008, roof_arch=.07, roof_peak=.1, wb=B - .05, wr=.665, tumble=1.5,
                zf0=1.08, zf1=.30, zr0=-1.62, zr1=-.92, kf=-.18, kr=-.3, wedge=.03, wedge_z=.9, arch=.09,
                bowf=(.16, .10), bowr=(.14, .09), rcf=(.05, .07), rcr=(.08, .12),
                vb=.07, vt=.93, frame_b=.03, frame_t=.045,
                side=[(('A', .07), (-.09, -.11)), ((-.19, -.20), ('C', .15))],
                black_pillars=('pillar1',)),
        det=dict(
            head=dict(s0=.40, s1=1.06, ylo=lerp_fn(.40, 1.06, .632, .672, 1.3), yhi=lerp_fn(.40, 1.06, .695, .752), style=head_style_modern),
            tail=dict(s0=.30, s1=1.16, ylo=lerp_fn(.30, 1.16, .835, .80), yhi=lerp_fn(.30, 1.16, .94, .94, .8), style=tail_style_modern),
            fascia=courier_fascia(),
            trunk_line=.80, hood_x=.17,
        ),
    )


def courier_fascia():
    S = STYLE_IDS
    return [
        # front: slim upper intake between the lamps, big lower grille in a gloss bezel, corner air curtains
        dict(front=True, s=((-.38, .38), (-.395, .395)), y=(.632, .684), style=S['gloss_black'], lift=.004, skirt=S['gloss_black'], n=(10, 1), name='grille_top'),
        dict(front=True, s=((-.46, .46), (-.575, .575)), y=(.232, .505), style=S['gloss_black'], lift=.0045, n=(20, 3), name='grille_bezel'),
        dict(front=True, s=((-.44, .44), (-.55, .55)), y=(.25, .488), style=S['grille'], lift=.008, skirt=S['gloss_black'], depth=.004, n=(20, 4), name='grille'),
        dict(front=True, s=((.66, .74), (.70, .80)), y=(.275, .462), style=S['grille'], lift=.004, skirt=S['gloss_black'], n=(3, 3), mirror=True, name='curtain'),
        dict(front=True, s=((-.92, .92), (-.95, .95)), y=(.172, .222), style=S['trim'], lift=.003, n=(16, 1), name='lip'),
        # rear: light bar linking the lamps, plate in a gloss recess, dark diffuser with reflectors
        dict(kind='ribbon', front=False, s=(-.32, .32), y=.90, width=.016, lift=.007, style=S['taillamp']),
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
        gh=dict(yb=1.055, yr=1.62, roof=s['roof'] + .008, roof_arch=.03, roof_peak=0.0, wb=B - .05, wr=.74, tumble=1.6,
                zf0=1.10, zf1=.30, zr0=-2.12, zr1=-1.98, kf=-.15, kr=-.05, wedge=.02, wedge_z=.9, arch=.04,
                bowf=(.16, .10), bowr=(.06, .04), rcf=(.05, .07), rcr=(.10, .12),
                vb=.07, vt=.92, frame_b=.03, frame_t=.04,
                side=[(('A', .07), (-.08, -.10)), ((-.18, -.19), (-1.02, -1.06)), ((-1.14, -1.16), ('C', .14))],
                black_pillars=('pillar1', 'pillar2')),
        det=dict(
            head=dict(s0=.44, s1=1.10, ylo=lerp_fn(.44, 1.10, .745, .775, 1.3), yhi=lerp_fn(.44, 1.10, .815, .86), style=head_style_modern),
            tail=dict(s0=.40, s1=1.16, ylo=lerp_fn(.40, 1.16, .965, .94), yhi=lerp_fn(.40, 1.16, 1.055, 1.07, .8), style=tail_style_modern),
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
        dict(front=True, s=((-.48, .48), (-.56, .56)), y=(.31, .44), style=S['grille'], lift=.006, skirt=S['gloss_black'], n=(14, 2), name='intake'),
        dict(front=True, s=((-.40, .40), (-.44, .44)), y=(.215, .285), style=S['rim'], lift=.007, skirt=S['trim'], n=(10, 1), name='skid'),
        dict(front=True, s=((.66, .76), (.70, .82)), y=(.34, .50), style=S['grille'], lift=.004, skirt=S['gloss_black'], n=(3, 3), mirror=True, name='curtain'),
        dict(kind='ribbon', front=False, s=(-.40, .40), y=1.012, width=.014, lift=.007, style=S['taillamp']),
        dict(front=False, s=((-.185, .185), (-.185, .185)), y=(.765, .945), style=S['gloss_black'], lift=.003, n=(4, 2), name='plate_recess'),
        dict(front=False, s=((-.155, .155), (-.155, .155)), y=(.78, .93), style=S['plate'], lift=.008, skirt=S['gloss_black'], n=(4, 1), name='plate'),
        dict(front=False, s=((-.92, .92), (-.95, .95)), y=(.205, .40), style=S['trim'], lift=.003, n=(18, 2), name='rear_trim'),
        dict(front=False, s=((-.40, .40), (-.42, .42)), y=(.215, .275), style=S['rim'], lift=.007, skirt=S['trim'], n=(8, 1), name='rear_skid'),
        dict(kind='ribbon', front=False, s=(.64, .86), y=.45, width=.022, lift=.006, style=S['taillamp'], n=6, mirror=True),
    ]


def wagon_extras(hull, d, lod):
    from carlib.prims import tube, superquadric
    g = d['gh']; O = []
    x = g['wr'] - .07; y = g['yr'] + .045
    z0 = g['zf1'] - .13; z1 = g['zr1'] + .13
    for sgn in (1, -1):
        zs = np.linspace(z0, z1, 10 if lod == 0 else 3)
        ys = y + .012 * np.sin(np.linspace(0, np.pi, len(zs)))
        path = np.stack([np.full_like(zs, sgn * x), ys, zs], 1)
        O.append(tube(path, .014, 8 if lod == 0 else 4, STYLE_IDS['gloss_black'], name='rail'))
        for z in (z0 + .06, z1 - .06):
            O.append(superquadric((sgn * x, y - .024, z), (.016, .03, .05), .5, .5, 3, 6, STYLE_IDS['gloss_black'], name='rail_foot'))
    return O, []


def sprint(s):
    L = s['length']; Lh = L / 2; B = s['chassisWidth'] / 2 - .075
    return common(
        s, name='Sprint', klass='sport hatchback (2-door)',
        floor=.14, sill=.27, shoulder=.80, belt=.92, ytop=1.04, core_top=.58,
        side_lower=[(.09, .90), (.18, .945), (.26, .97), (.34, .985), (.42, .985), (.50, .99), (.60, .998), (.70, 1.0), (.80, .999)],
        side_upper=[(.80, .999), (.83, .975), (.88, .955), (.95, .92), (1.04, .84)],
        top=[(-Lh, .80), (-Lh + .04, .92), (-Lh + .10, .945), (-1.90, .95), (-1.80, .945), (-1.70, .935),
             (.95, .905), (1.10, .875), (1.30, .835), (1.55, .79), (1.80, .745), (1.98, .70), (Lh - .03, .665), (Lh, .63)],
        lean_front=[(.05, .14), (.15, .09), (.23, .04), (.31, .005), (.42, .0), (.52, .012), (.58, .04), (.63, .085), (.68, .15)],
        lean_rear=[(.05, .15), (.15, .10), (.24, .04), (.32, .01), (.45, .0), (.66, .0), (.76, .02), (.85, .06), (.92, .11), (.97, .18)],
        char_lines=[(.52, .012, .28, .045, -1.85, 1.7)],
        bow_front=.25, bow_rear=.14, corner_front=.28, corner_rear=.26, roll_top=.034,
        crown=.06, fender_peak=(.085, .03, .74, .55), hood_crease=(.42, .014, 1.1, 1.95), flare_front=.02, flare_rear=.04, taper_front=.05, taper_rear=.035,
        door_front=.92, door_mid=-.30, door_rear=None, door_bottom=.25, rear_doors=False,
        seat_z=-.10, rear_seat_z=-.86, exhaust_x=(-.10, .10),
        gh=dict(yb=.905, yr=1.33, roof=s['roof'] + .008, roof_arch=.06, roof_peak=.15, wb=B - .05, wr=.63, tumble=1.55,
                zf0=1.02, zf1=.22, zr0=-1.72, zr1=-.92, kf=-.16, kr=-.12, wedge=.012, wedge_z=.9, arch=.08,
                bowf=(.16, .10), bowr=(.18, .12), rcf=(.05, .07), rcr=(.10, .16),
                vb=.08, vt=.92, frame_b=.03, frame_t=.045,
                side=[(('A', .07), (-.27, -.29)), ((-.37, -.38), ('C', .28))],
                black_pillars=('pillar1',)),
        det=dict(
            head=dict(s0=.36, s1=1.04, ylo=lerp_fn(.36, 1.04, .585, .605, 1.3), yhi=lerp_fn(.36, 1.04, .645, .68), style=head_style_modern),
            tail=dict(s0=.30, s1=1.10, ylo=lerp_fn(.30, 1.10, .715, .675), yhi=lerp_fn(.30, 1.10, .855, .875, .8), style=tail_style_modern),
            fascia=sprint_fascia(), trunk_line=.70, hood_x=.17,
        ),
    )


def sprint_fascia():
    S = STYLE_IDS
    return [
        dict(front=True, s=((-.34, .34), (-.35, .35)), y=(.592, .626), style=S['gloss_black'], lift=.004, skirt=S['gloss_black'], n=(10, 1), name='grille_top'),
        dict(front=True, s=((-.44, .44), (-.585, .585)), y=(.185, .485), style=S['gloss_black'], lift=.0045, n=(20, 3), name='grille_bezel'),
        dict(front=True, s=((-.42, .42), (-.56, .56)), y=(.20, .47), style=S['grille'], lift=.008, skirt=S['gloss_black'], depth=.004, n=(20, 4), name='grille'),
        dict(front=True, s=((.64, .80), (.68, .87)), y=(.22, .44), style=S['grille'], lift=.004, skirt=S['gloss_black'], n=(4, 3), mirror=True, name='side_intake'),
        dict(front=True, s=((-.90, .90), (-.93, .93)), y=(.148, .19), style=S['gloss_black'], lift=.006, skirt=S['trim'], n=(18, 1), name='splitter'),
        dict(kind='ribbon', front=False, s=(-.32, .32), y=.80, width=.022, lift=.007, style=S['taillamp']),
        dict(front=False, s=((-.185, .185), (-.185, .185)), y=(.505, .695), style=S['gloss_black'], lift=.003, n=(4, 2), name='plate_recess'),
        dict(front=False, s=((-.155, .155), (-.155, .155)), y=(.523, .678), style=S['plate'], lift=.008, skirt=S['gloss_black'], n=(4, 1), name='plate'),
        dict(front=False, s=((-.72, .72), (-.82, .82)), y=(.15, .345), style=S['trim'], lift=.004, n=(16, 2), name='diffuser'),
        dict(kind='ribbon', front=False, s=(.60, .80), y=.37, width=.02, lift=.006, style=S['taillamp'], n=6, mirror=True),
    ]


def sprint_extras(hull, d, lod):
    from carlib.prims import superquadric, rot_x
    g = d['gh']
    z = g['zr1'] - .05; y = g['yr'] + .012
    sp = superquadric((0, y, z), (g['wr'] - .04, .012, .11), .35, .25, 4 if lod == 0 else 2, 12 if lod == 0 else 6,
                      STYLE_IDS['gloss_black'], name='spoiler', rot=rot_x(-.14))
    return [sp], []


def gt(s):
    L = s['length']; Lh = L / 2; B = s['chassisWidth'] / 2 - .075
    return common(
        s, name='GT', klass='sports coupe / grand tourer (2-door)',
        floor=.13, sill=.25, shoulder=.74, belt=.86, ytop=.99, core_top=.54,
        side_lower=[(.08, .89), (.16, .94), (.24, .966), (.32, .982), (.40, .985), (.48, .99), (.57, .998), (.66, 1.0), (.74, .999)],
        side_upper=[(.74, .999), (.77, .972), (.82, .95), (.89, .91), (.98, .82)],
        top=[(-Lh, .78), (-Lh + .04, .885), (-Lh + .10, .91), (-1.95, .915), (-1.85, .905), (-1.75, .89),
             (.80, .865), (.95, .85), (1.15, .83), (1.40, .80), (1.65, .755), (1.88, .705), (2.05, .66), (Lh - .03, .625), (Lh, .585)],
        lean_front=[(.05, .13), (.14, .08), (.21, .035), (.28, .005), (.38, .0), (.46, .015), (.52, .045), (.56, .09), (.60, .16)],
        lean_rear=[(.05, .15), (.14, .10), (.22, .04), (.30, .01), (.42, .0), (.62, .0), (.72, .02), (.80, .05), (.86, .10), (.91, .18)],
        char_lines=[(.50, .014, .26, .04, -1.9, 1.75)],
        bow_front=.28, bow_rear=.14, corner_front=.30, corner_rear=.28, roll_top=.032,
        crown=.06, fender_peak=(.10, .05, .74, .55), hood_crease=(.40, .018, .95, 2.0), flare_front=.03, flare_rear=.055, taper_front=.06, taper_rear=.03,
        door_front=.84, door_mid=-.42, door_rear=None, door_bottom=.24, rear_doors=False,
        seat_z=-.16, rear_seat_z=-.98, exhaust_x=(-.70, -.58, .58, .70),
        gh=dict(yb=.845, yr=1.30, roof=s['roof'] + .008, roof_arch=.07, roof_peak=.05, wb=B - .07, wr=.60, tumble=1.7,
                zf0=.82, zf1=-.06, zr0=-1.80, zr1=-.80, kf=-.15, kr=-.35, wedge=.01, wedge_z=.9, arch=.08,
                bowf=(.18, .10), bowr=(.20, .12), rcf=(.05, .07), rcr=(.10, .16),
                vb=.08, vt=.92, frame_b=.03, frame_t=.045,
                side=[(('A', .07), (-.39, -.41)), ((-.49, -.50), ('C', .22))],
                black_pillars=('pillar1',)),
        det=dict(
            head=dict(s0=.32, s1=1.0, ylo=lerp_fn(.32, 1.0, .54, .56, 1.3), yhi=lerp_fn(.32, 1.0, .585, .625), style=head_style_modern),
            tail=dict(s0=.40, s1=1.10, ylo=lerp_fn(.40, 1.10, .70, .665), yhi=lerp_fn(.40, 1.10, .795, .81, .8), style=tail_style_modern),
            fascia=gt_fascia(), trunk_line=.66, hood_x=.15,
        ),
    )


def gt_fascia():
    S = STYLE_IDS
    return [
        dict(front=True, s=((-.52, .52), (-.68, .68)), y=(.165, .415), style=S['gloss_black'], lift=.0045, n=(22, 3), name='grille_bezel'),
        dict(front=True, s=((-.50, .50), (-.66, .66)), y=(.18, .40), style=S['grille'], lift=.008, skirt=S['gloss_black'], depth=.004, n=(22, 4), name='grille'),
        dict(front=True, s=((.74, .88), (.78, .96)), y=(.20, .42), style=S['grille'], lift=.004, skirt=S['gloss_black'], n=(4, 3), mirror=True, name='side_intake'),
        dict(front=True, s=((-.90, .90), (-.93, .93)), y=(.135, .172), style=S['gloss_black'], lift=.007, skirt=S['trim'], n=(18, 1), name='splitter'),
        dict(kind='ribbon', front=False, s=(-.40, .40), y=.752, width=.018, lift=.007, style=S['taillamp'], n=30),
        dict(front=False, s=((-.185, .185), (-.185, .185)), y=(.475, .665), style=S['gloss_black'], lift=.003, n=(4, 2), name='plate_recess'),
        dict(front=False, s=((-.155, .155), (-.155, .155)), y=(.493, .648), style=S['plate'], lift=.008, skirt=S['gloss_black'], n=(4, 1), name='plate'),
        dict(front=False, s=((-.80, .80), (-.88, .88)), y=(.14, .33), style=S['trim'], lift=.004, n=(16, 2), name='diffuser'),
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


DESIGNS = {'Courier': courier, 'Wagon': wagon, 'Sprint': sprint, 'GT': gt, 'Patrol': patrol}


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
