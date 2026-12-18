"""Illustrative landscape for the existing 8th Street blocks.

The closed footprint, route and obstruction data come from the pinned survey
and bundled OSM snapshot. Planting areas show the local land use at game scale.
"""
import math

from shapely.geometry import LineString, Point, box
from shapely.ops import nearest_points


MARKET_BLOCK_WAYS = {
    1264839792, 1307111429, 1307111431, 1307111434, 1307111436,
    1349647546, 896775994, 896775977, 164555780, 164555807,
    1306674904, 1306674905, 1306674906, 1307111451, 1421078556, 1421078557,
    1306687889, 1306687890, 1306687891, 1457602837,
}
EAST_J_PARKING = 1306674910
MARKET_BLOCK_YARDS = {
    'w912506002', 'w912506003', 'w912506004', 'w912506753',
    'w912506754', 'w912506755', 'w912506757', 'w912506758',
    'w912506759', 'w912506760', 'MS023113010_149707',
}
MEADOW_SHADES = ('#798757', '#778a56', '#70804f', '#7b8857')
BED_SHADES = ('#665943', '#75624b', '#60573f')


def ribbon(line, depth):
    return line.buffer(depth, quad_segs=3, cap_style='flat')


def spaced_beds(plan, route, side, setback, first, step, minimum, tint, seed):
    for index, offset in enumerate(range(first, int(route.length - 5), step)):
        ahead = route.interpolate(offset + 2.8)
        behind = route.interpolate(offset - 2.8)
        run = ahead.x - behind.x, ahead.y - behind.y
        length = math.hypot(*run)
        if length < .2:
            continue
        nx, nz = -run[1] * side / length, run[0] * side / length
        axis = LineString([(p.x + setback * nx, p.y + setback * nz) for p in (behind, ahead)])
        outline = axis.buffer(minimum, quad_segs=3)
        bed = plan.add(outline, 'garden', tint)
        plan.planting(bed, seed + index * 673, minimum=2.15, maximum=9)


def front_yard(plan, row, footprint, roads):
    door = Point(row['door'][0], row['door'][2])
    acceptable = [line for line, _, kind in roads if kind == 'residential' and line.distance(door) < 34]
    if not acceptable:
        return
    street = min(acceptable, key=door.distance)
    curb = nearest_points(door, street)[1]
    distance = door.distance(curb)
    if not 6 <= distance <= 34:
        return
    ux, uz = (curb.x - door.x) / distance, (curb.y - door.y) / distance
    nx, nz = -uz, ux
    sidestep = 1 if row['id'] % 2 else -1

    def point(out, flank):
        return door.x + out * ux + flank * nx, door.y + out * uz + flank * nz

    drive_offset = sidestep * (4.85 + row['id'] % 3 * .65)
    if row['id'] % 4 == 0:
        drives = (drive_offset - .76, drive_offset + .76)
        drive_width = .27
    else:
        drives = (drive_offset,)
        drive_width = 1.42
    yard = footprint.buffer(4.3 + row['id'] % 3 * .8, quad_segs=3).union(
        ribbon(LineString([point(1.4, 0), point(distance - 4, 0)]), 7.4))
    if plan.add(yard, 'turf', MEADOW_SHADES[row['id'] % len(MEADOW_SHADES)]).area < .065:
        return False
    for lateral in drives:
        drive = ribbon(LineString([point(-2.6, lateral), point(distance - .35, lateral)]), drive_width)
        material = 'gravel' if row['id'] % 5 == 0 else 'concrete'
        plan.add(drive, material, '#a89b82' if material == 'gravel' else '#a6a396')
    for i, out in enumerate((2.6, 6.4)):
        flank = (4.15 + i * 1.1) * -sidestep
        bed = LineString([point(out, flank), point(out + 2.25, flank)]).buffer(.74 + .11 * i, quad_segs=3)
        planted = plan.add(bed, 'garden', BED_SHADES[(row['id'] + i) % len(BED_SHADES)])
        plan.planting(planted, row['id'] * 3277 + i, minimum=1.72, maximum=7)


    return True


def eighth_street_blocks(plan, buildings, roads, ways, parking):
    missing = MARKET_BLOCK_WAYS - ways.keys()
    if missing:
        raise ValueError(f'Bundled 8th Street survey ways missing: {sorted(missing)}')

    # Tie the maintained road shoulders to their surveyed cycleways. Insets
    # leave the original sidewalk and driveway surfaces with the archive.
    treatments = (
        (1264839792, 1, 4.5, 10, 18, 1.40, '#645743'),
        (1307111429, 1, 3.2, 15, 19, 1.15, '#685a47'),
        (1307111431, 1, 4.1, 12, 17, 1.33, '#665944'),
        (1307111434, 1, 4.2, 12, 19, 1.42, '#645641'),
        (1349647546, -1, 6.6, 10, 19, 1.62, '#675940'),
        (896775994, 1, 5.4, 18, 24, 1.35, '#625844'),
        (164555807, 1, 7.5, 18, 24, 1.55, '#635844'),
        (1421078556, 1, 4.6, 9, 17, 1.42, '#63553f'),
        (1421078557, 1, 4.6, 11, 16, 1.55, '#645843'),
        (1457602837, 1, 4.3, 10, 16, 1.25, '#665742'),
    )
    district = box(1250, -245, 1840, 113)
    for number, (identifier, side, setback, first, step, width, color) in enumerate(treatments):
        route = ways[identifier]
        if not route.intersects(district):
            continue
        shoulders = ribbon(route, setback + width + 1.1).difference(ribbon(route, 2.0))
        plan.add(shoulders.intersection(district), 'turf', MEADOW_SHADES[number % len(MEADOW_SHADES)])
        spaced_beds(plan, route, side, setback, first, step, width, color, 83450 + number * 773)

    # Meadow management has a broad mown center and an irregular planted
    # drainage edge. Keep large clear fields at their surveyed locations.
    east_field = box(1454, -208, 1631, -17)
    eastern_access = ways[896775977].intersection(east_field)
    open_greens = ribbon(eastern_access, 24).difference(ribbon(eastern_access, 3.6))
    for i, radius in enumerate((18.6, 19.1, 25.5, 19.8, 21.1, 19.4, 16.7)):
        x = 1471 + i * 21.4
        z = -136.5 + 22 * math.sin(i * 1.31) + 8.7 * math.sin(i * 4.06)
        island = Point(x, z).buffer(radius, quad_segs=9).intersection(east_field).difference(open_greens)
        plan.add(island, 'meadow', MEADOW_SHADES[i % len(MEADOW_SHADES)])
    for identifier, side in ((896775977, 1), (164555807, 1), (164555780, -1)):
        route = ways[identifier]
        center = route.interpolate(.66, normalized=True)
        if east_field.distance(center) < 23:
            spaced_beds(plan, route, side, 11.5, 18, 26, 2.75, '#716343', identifier)

    # Extra joints and darker aggregate around the real loading and parking
    # aisles create separate surfaces in longer aerial shots.
    for identifier in (1306687889, 1306687890, 1306687891, 1306674904, 1306674905, 1306674906, 1307111451):
        route = ways[identifier]
        shoulder = ribbon(route, 5.35).difference(ribbon(route, 3.65))
        plan.add(shoulder, 'gravel', '#9e9581')
        seam = ribbon(route, 5.5).difference(ribbon(route, 5.34))
        plan.add(seam, 'edge', '#a09a86')

    residential = [(line, width, kind) for line, width, kind in roads
                   if kind == 'residential' and line.intersects(district)]
    for identifier, lot in parking:
        if identifier != EAST_J_PARKING:
            continue
        setback = lot.buffer(.75, quad_segs=3)
        plan.add(setback.difference(lot), 'gravel', '#8f8c7d')
        planter = lot.buffer(3.65, quad_segs=3).difference(setback)
        for i, span in enumerate((lot.bounds[0], lot.bounds[2])):
            edge = box(span - 6.0, lot.bounds[1] - 4.0, span + 6.0, lot.bounds[3] + 4.0)
            beds = plan.add(planter.intersection(edge), 'garden', BED_SHADES[i])
            plan.planting(beds, EAST_J_PARKING * (i + 2), minimum=4.45, maximum=23)

    return {row['key'] for row, footprint in buildings
            if row['key'] in MARKET_BLOCK_YARDS and front_yard(plan, row, footprint, residential)}
