"""Baked landscape on the surveyed approaches to Crystal Bridges.

Paths and parking axes use the credited, bundled OSM snapshot. Planting,
materials and the 901 NE J parking courts are illustrative details fitted to
the released terrain image. The baker clips them out of navigable geometry,
entrances, built footprints, marked woodland/water and mission clearances.
"""

from shapely.geometry import LineString, Polygon, box


CRYSTAL_TILES = {'0_-2', '1_-2'}
TRAILS = {
    # North Forest, Orchard and Art Trail approaches and the J Street paths.
    440403304: 'paved', 440926888: 'paved', 502809032: 'paved',
    502809033: 'paved', 582392650: 'paved', 582529829: 'paved',
    1005941183: 'paved', 1007453917: 'paved', 1274706240: 'paved',
    1412768435: 'court', 1412768437: 'court', 1429130072: 'court',
    1429130076: 'court', 1429130077: 'court', 1429130088: 'court',
    1444577167: 'court', 1444577169: 'court', 1444577170: 'court',
    1444577171: 'court', 1461359174: 'paved', 1461359175: 'paved',
    1461359176: 'paved', 1461432720: 'paved', 1482598084: 'paved',
    1568583357: 'trail', 1568583358: 'trail', 1568583359: 'trail',
    1568583361: 'trail', 1531267616: 'paved', 1539608438: 'paved',
}
PARKING_AXES = {970530186, 970530187, 970530188, 970530189,
                970530190, 970530191, 1220183952}
CRYSTAL_WAYS = set(TRAILS) | PARKING_AXES

# Camera-facing blocks follow the park and visitor deck approaches. Bounds
# keep the treatment off the museum's original courtyards and urban housing.
APPROACH = box(875, -2145, 1668, -1562)
COLORS = {
    'court': ('#788457', '#a39a83', '#65523b'),
    'paved': ('#6b7c4f', '#918972', '#655441'),
    'trail': ('#737b49', '#917961', '#65553d'),
}


def line_parts(line):
    if line.geom_type == 'LineString' and not line.is_empty:
        yield line
    elif hasattr(line, 'geoms'):
        for part in line.geoms:
            yield from line_parts(part)


def planted_verge(plan, route, kind, seed, *, follow_facets=False):
    turf, gravel, mulch = COLORS[kind]
    path_width = 2.05 if kind == 'paved' else 1.55
    verge_width = 5.1 if kind == 'court' else 4.25
    path = route.buffer(path_width, quad_segs=3)
    verge = route.buffer(verge_width, quad_segs=3).difference(path)
    plan.add(verge, 'turf', turf, follow_facets=follow_facets)
    for side in (-1, 1):
        shoulder = route.offset_curve(side * (path_width + .24), quad_segs=3)
        for length in line_parts(shoulder):
            plan.add(length.buffer(.22, quad_segs=3), 'gravel', gravel, follow_facets=follow_facets)
        if kind == 'trail':
            continue
        outer = route.offset_curve(side * (verge_width - .54), quad_segs=3)
        cadence = 14 if kind == 'court' else 25
        for part_no, length in enumerate(line_parts(outer)):
            for walk in range(8, int(length.length - 4), cadence):
                a, b = length.interpolate(walk - 2.7), length.interpolate(walk + 2.7)
                bed = LineString((a, b)).buffer(.96, quad_segs=4).difference(path)
                clipped = plan.add(bed, 'garden', mulch)
                plan.planting(clipped, seed + 182 * walk + 17 * part_no + int(side > 0), minimum=2.25, maximum=6)


# Court perimeter and four existing islands read from the pinned NAIP field
# coverage. The OSM service centrelines set stall angle and travel direction.
OFFICE_COURT = Polygon(((1496,-1921),(1557,-1922),(1558,-1944),(1665,-1940),
                        (1664,-1886),(1638,-1885),(1637,-1852),(1665,-1852),
                        (1663,-1804),(1512,-1808),(1500,-1816)))
COURT_ISLANDS = (
    ((1570,-1918),(1594,-1917),(1595,-1934),(1570,-1935)),
    ((1612,-1929),(1641,-1928),(1641,-1913),(1613,-1913)),
    ((1523,-1829),(1547,-1828),(1547,-1821),(1523,-1822)),
    ((1617,-1840),(1643,-1840),(1642,-1828),(1617,-1828)),
)


def office_court(plan, ways, footprint):
    court = OFFICE_COURT.difference(footprint.buffer(2.8))
    island_mask = plan.parking
    for index, ring in enumerate(COURT_ISLANDS):
        island = Polygon(ring).buffer(.6, quad_segs=3).intersection(court)
        island_mask = island_mask.union(island.buffer(.5, quad_segs=2))
        edge = island.buffer(.26, quad_segs=3).difference(island)
        plan.add(edge, 'edge', '#a49b8b', follow_facets=True)
        plan.add(island, 'turf', '#777e4e', follow_facets=True)
        strip = island.intersection(island.buffer(-1.5, quad_segs=2))
        if strip.area > 1:
            bed = plan.add(strip, 'garden', '#544d3e', follow_facets=True)
            plan.planting(bed, 810218060 + index, minimum=4.0, maximum=23)
    court = court.difference(island_mask)
    # Share the same terrain triangles for the roadbed and its paint. This
    # keeps the stall markings above the asphalt across changes in grade.
    asphalt = plan.add(court, 'asphalt', '#5c5c59', follow_facets=True)
    plan.add(court.buffer(.29, quad_segs=2).difference(court), 'edge', '#918a7c', follow_facets=True)
    for key in sorted(PARKING_AXES):
        lane = ways[key]
        for offset in range(7, int(lane.length - 3), 3):
            a = lane.interpolate(offset)
            b = lane.interpolate(min(lane.length, offset + .32))
            run = a.distance(b)
            if run < .06:
                continue
            nx, nz = (a.y - b.y) / run, (b.x - a.x) / run
            for side in (-1, 1):
                marking = LineString([(a.x + nx * cut * side, a.y + nz * cut * side) for cut in (4.25, 9.05)])
                stripe = marking.buffer(.065, cap_style='flat')
                if asphalt.covers(stripe):
                    plan.add(stripe, 'paint', '#b7af92', follow_facets=True)


def crystal_blocks(plan, tile_id, building_rows, _road_rows, ways):
    if tile_id not in CRYSTAL_TILES:
        return
    if not CRYSTAL_WAYS <= ways.keys():
        raise ValueError('Bundled Crystal Bridges approach paths and parking drives are incomplete')
    for key, treatment in TRAILS.items():
        for route in line_parts(ways[key].intersection(APPROACH).simplify(.23)):
            if route.length > 13:
                planted_verge(plan, route, treatment, key, follow_facets=tile_id == '1_-2')
    if tile_id == '1_-2':
        office = next(footprint for row, footprint in building_rows if row['key'] == 'w810218060')
        office_court(plan, ways, office)
