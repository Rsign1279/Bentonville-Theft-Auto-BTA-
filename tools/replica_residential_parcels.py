"""Fit illustrative lots to the surveyed homes and road frontages west of NW J."""
from shapely.geometry import LineString, Point, Polygon
from shapely.ops import nearest_points


BLOCK_HOME_IDS = frozenset([
    *range(1262, 1272), *range(1278, 1284), *range(4294, 4298), *range(4300, 4313), 4319, 4320,
])
NORTHWEST_J_FRONTS = frozenset([*range(1262, 1272), *range(1278, 1283)])
TURF = ('#74854d', '#657745', '#78824f', '#6c7b49', '#7a874d', '#6e8051')
PAVEMENT = ('#a89d8c', '#a59f90', '#aca28c', '#8f8575')
BED = ('#534538', '#615143', '#625644', '#695b47')
LOCAL_ROADS = {'residential', 'living_street', 'unclassified', 'service', 'tertiary'}


def residential_blocks(plan, buildings, roads, preserved_gardens):
    homes = [(row, footprint) for row, footprint in buildings
             if row['id'] in BLOCK_HOME_IDS and row['kind'] == 'home' and row['layer'] == 'buildings']
    street = [(line, width) for line, width, kind in roads if kind in LOCAL_ROADS]
    # The surveyed verge broadens beside this west-facing corner home. The
    # rear lot of its perpendicular neighbor reaches across that verge, so a
    # setback on either individual lot cannot preserve the original topsoil.
    driveway_verge = Polygon()
    for row, _ in homes:
        if row['id'] != 1265:
            continue
        x, _, z = row['door']
        nx, nz = row['normal']
        driveway_verge = Polygon([
            (x + nz * side + nx * depth, z - nx * side + nz * depth)
            for side, depth in [(3.4, -14), (9.2, -14), (9.2, 10.9), (3.4, 10.9)]
        ])
        break
    planned = set()
    for row, footprint in homes:
        x, _, z = row['door']
        if not footprint.buffer(17).intersects(plan.bounds):
            continue
        nx, nz = row['normal']
        at_door = Point(x, z)
        seed = row['id']

        def place(side, depth):
            return x + nz * side + nx * depth, z - nx * side + nz * depth

        def rectangle(left, right, rear, front):
            return Polygon([place(left, rear), place(right, rear), place(right, front), place(left, front)])

        def strip(a, b, width):
            return LineString([a, b]).buffer(width, cap_style='flat')

        # The entrance heading, neighbor separation and mapped roadway bound
        # the allowance. This is scenery, with no inferred legal property line.
        left, right = 8.8 + seed % 3, 9.3 + seed % 4
        aft = 18.1 + seed % 6
        road_depth = 9.0
        choices = []
        for line, width in street:
            distance = at_door.distance(line)
            if distance < 3.5 or distance > 39:
                continue
            curb = nearest_points(at_door, line)[1]
            along = (curb.x - x) * nx + (curb.y - z) * nz
            if along > distance * .73:
                choices.append((distance, along - width * .5))
        if choices:
            _, road_depth = min(choices)
        front = min(14., road_depth - .85)
        for other, _ in homes:
            if other is row:
                continue
            ox, _, oz = other['door']
            dx, dz = ox - x, oz - z
            side, depth = dx * nz - dz * nx, dx * nx + dz * nz
            alignment = nx * other['normal'][0] + nz * other['normal'][1]
            if alignment > .73 and abs(depth) < 6 and abs(side) > 4:
                if side < 0:
                    left = min(left, -side * .5 - .28)
                else:
                    right = min(right, side * .5 - .28)
            if alignment < -.73 and abs(side) < 11 and depth < -15:
                aft = min(aft, -.5 * depth + 1.2)
        if front < 3.2:
            continue

        shell_side = [((px - x) * nz - (pz - z) * nx) for px, pz in footprint.exterior.coords] if footprint.geom_type == 'Polygon' else []
        shell_depth = [((px - x) * nx + (pz - z) * nz) for px, pz in footprint.exterior.coords] if shell_side else []
        if not shell_depth:
            continue

        back = min(shell_depth) - .65
        # Keep the archive's shaded grass, paved verges and landscaping around
        # the Northwest J approaches. Fit the new lot dressing beyond the back
        # wall so these surfaces never cover the modeled curb and driveway.
        retain_front = seed in NORTHWEST_J_FRONTS or row['key'] in preserved_gardens
        front_limit = back if retain_front else front
        if front_limit <= -aft + 1.4:
            continue
        outline = rectangle(-left, right, -aft, front_limit)
        # Beveled outer corners soften the boundary where adjoining lawns meet.
        yard = outline.buffer(-.75, join_style='mitre').buffer(.75, quad_segs=2).difference(driveway_verge)
        if plan.add(yard, 'residential lawn', TURF[seed % len(TURF)], follow_facets=True).area < 22:
            continue
        if not retain_front:
            planned.add(row['key'])

        open_side = -1 if min(shell_side) + left > right - max(shell_side) else 1
        # Screen the rear and one side with a narrow mulched strip; the front
        # stays open at the entrance, driveway, sidewalk and lane edges.
        flank = (-left + .7) if open_side < 0 else (right - .7)
        hedgerow = strip(place(-left + .87, -aft + .9), place(right - 1.05, -aft + .9), .56)
        if back - 1.2 > -aft:
            hedgerow = hedgerow.union(strip(place(flank, -aft + 1.15), place(flank, min(front - 2.1, back + 4.1)), .48))
        screen = plan.add(hedgerow.intersection(yard), 'residential bed', BED[seed % len(BED)], follow_facets=True)
        plan.planting(screen, seed * 18313, minimum=3.0, maximum=6)

        width = min(5.4, (left + right) * .36)
        shift = open_side * (left if open_side < 0 else right) * .30
        courtyard = rectangle(shift - width * .5, shift + width * .5, max(-aft + 2.15, back - 4.0), back)
        if back > -aft + 4.0:
            if seed % 4 < 2:
                plan.add(courtyard.difference(driveway_verge), 'residential court', PAVEMENT[seed % len(PAVEMENT)], follow_facets=True)
                joint = back - 1.4
                seam = strip(place(shift - width * .5, joint), place(shift + width * .5, joint), .032)
                plan.add(seam.difference(driveway_verge),
                         'residential edging', '#666259', follow_facets=True)
            else:
                for index in range(3):
                    start = shift - width * .46 + index * width * .32
                    cropped = rectangle(start, start + width * .17, max(-aft + 2.8, back - 3.6), back - .4)
                    plan.add(cropped.difference(driveway_verge), 'residential bed', BED[(seed + index) % len(BED)], follow_facets=True)

        # A second hard surface reads between the house row and the camera
        # from above. Avoid the front itself, where runtime garage paving has
        # the exact aperture alignment and remains responsible for approaches.
        if seed >= 4294 and front > 4.6:
            side = (-left + 2.2) if open_side < 0 else (right - 2.2)
            apron = rectangle(side - 1.18, side + 1.18, max(back, -aft + 2.9), front - .4)
            plan.add(apron, 'residential court', PAVEMENT[(seed + 1) % len(PAVEMENT)], follow_facets=True)
    return planned
