"""Ground treatments for the surveyed SE H and SE J commercial blocks.

The outlines fit the existing footprints, access ways and grade transitions
visible in the bundled NAIP ground tiles. Surface repairs, stall striping and
planting are illustrative. All shapes go through the parcel clearance pass.
"""
import math

from shapely import union_all
from shapely.geometry import LineString, Point, Polygon


GRASS = '#748448'
DRY_GRASS = '#7f8854'
STORMWATER = '#657846'
ASPHALT = '#56595a'
AGGREGATE = '#9e9684'
CONCRETE = '#aeada0'
CURB = '#b6b09d'
JOINT = '#868781'
PAINT = '#e0d9be'
MULCH = '#69553d'
YARD_TOP = Polygon([(1498, -159), (1504, -180), (1526, -181), (1542, -166),
                   (1585, -169), (1603, -149), (1605, -111), (1610, -91),
                   (1593, -73), (1567, -72), (1547, -79), (1527, -72),
                   (1516, -58), (1502, -69), (1500, -105)])
YARD_TOE = Polygon([(1537, -57), (1569, -63), (1602, -59), (1612, -42),
                   (1606, -18), (1585, -17), (1574, -24), (1540, -19), (1531, -33)])
NORTH_YARDS = union_all([YARD_TOP, YARD_TOE])


def north_yard_access(ways):
    # This mapped service path was not included in the archive navigation.
    return ways[896775977].buffer(2.85, quad_segs=3)


def ribbon(points, half_width):
    return LineString(points).buffer(half_width, cap_style='flat', quad_segs=3)


def band(shape, width):
    return shape.difference(shape.buffer(-width, quad_segs=3))


def parcel_surface(plan, shape, kind, color):
    if kind not in {'garden', 'turf', 'meadow'}:
        # Older parking and approaches already use these elevations. Keep the
        # authored joint between materials and avoid coplanar overlapping fans.
        west, south, east, north = shape.bounds
        if not shape.is_empty:
            shared = []
            for previous, finish, _ in plan.surfaces:
                if finish != kind:
                    continue
                px, pz, qx, qz = previous.bounds
                if px < east and west < qx and pz < north and south < qz:
                    shared.append(previous)
            if shared:
                shape = shape.difference(union_all(shared))
    return plan.add(shape, kind, color, follow_facets=True)


def court(plan, outline, color=CONCRETE):
    slab = parcel_surface(plan, Polygon(outline), 'concrete', color)
    if not slab.is_empty:
        parcel_surface(plan, band(slab, .28), 'edge', CURB)
    return slab


def beds(plan, centers, base_seed):
    for i, (x, z, radius) in enumerate(centers):
        island = Point(x, z).buffer(radius, quad_segs=5)
        parcel_surface(plan, band(island, .24), 'edge', CURB)
        patch = parcel_surface(plan, island.buffer(-.23), 'garden', MULCH)
        plan.planting(patch, base_seed + i * 1771, minimum=6.8, maximum=18)


def work_apron(plan, outline, scores):
    apron = court(plan, outline)
    for points in scores:
        joint = ribbon(points, .095).intersection(apron.buffer(-.29))
        parcel_surface(plan, joint, 'edge', JOINT)


def used_gravel(plan, outline, alignment, natural, compacted, worn):
    """Split a surveyed bare pad into exposed, packed and worn aggregate."""
    centre = LineString(alignment)
    packed = ribbon(alignment, 2.65).intersection(outline.buffer(-.28))
    treads = union_all([
        centre.offset_curve(offset, quad_segs=3).buffer(.41, cap_style='flat', quad_segs=3)
        for offset in (-.99, .94)
    ]).intersection(packed)
    # These material bands share one terrain and do not stack coplanar faces.
    parcel_surface(plan, outline.difference(packed), 'gravel', natural)
    parcel_surface(plan, packed.difference(treads), 'gravel', compacted)
    parcel_surface(plan, treads, 'gravel', worn)


def service_stalls(plan, lot, axis):
    if lot.is_empty:
        return
    for i in range(4, int(axis.length - 5), 3):
        a, b = axis.interpolate(i), axis.interpolate(i + .45)
        dx, dz = b.x - a.x, b.y - a.y
        length = math.hypot(dx, dz)
        if length < .05:
            continue
        nx, nz = -dz / length, dx / length
        for side in (-1, 1):
            mark = ribbon([(a.x + nx * depth * side, a.y + nz * depth * side)
                           for depth in (3.15, 8.65)], .063)
            if lot.covers(mark):
                parcel_surface(plan, mark, 'paint', PAINT)


def north_yards(plan, travel):
    # The archive's aerial survey shows an opened aggregate pad north of
    # 8th Street and a smaller bare grade between the two retained tree rows.
    # The mapped service path is missing from the archive navigation. Reserve
    # its roadbed explicitly, as well as the archive's usual clearance.
    upper = YARD_TOP.difference(travel)
    lower = YARD_TOE.difference(travel)
    stock = Polygon([(1517, -172), (1547, -153), (1584, -156), (1596, -139),
                     (1597, -121), (1573, -117), (1549, -124), (1522, -113)])
    load = Polygon([(1532, -117), (1558, -118), (1583, -113), (1596, -103),
                    (1597, -89), (1577, -82), (1545, -85), (1522, -91)])
    lane = ribbon([(1511, -153), (1516, -126), (1514, -100), (1522, -81)], 2.25)
    boundaries = band(YARD_TOP, 3.4)
    bands = union_all([stock, load, lane, boundaries])
    parcel_surface(plan, upper.difference(bands), 'gravel', '#aaa08b')
    used_gravel(plan, stock.intersection(upper),
                [(1524, -159), (1542, -151), (1562, -148), (1584, -153), (1595, -143)],
                '#a59d86', '#8d8574', '#756f63')
    used_gravel(plan, load.intersection(upper),
                [(1528, -97), (1546, -101), (1567, -99), (1585, -93), (1596, -94)],
                '#9a937f', '#847d6b', '#716f61')
    parcel_surface(plan, lane.intersection(upper), 'gravel', '#807b6a')
    parcel_surface(plan, boundaries.intersection(upper), 'gravel', '#8d8367')

    worn = ribbon([(1544, -37), (1572, -42), (1605, -34)], 2.45).intersection(lower)
    verge = band(YARD_TOE, 3.8).intersection(lower)
    parcel_surface(plan, lower.difference(union_all([worn, verge])), 'gravel', '#aba28a')
    parcel_surface(plan, worn, 'gravel', '#969079')
    parcel_surface(plan, verge, 'gravel', '#8a866e')


def scraped_work_yard(plan, outline):
    # The southern survey pad is bare ground with gray spread aggregate and
    # a diagonal transition to the loading apron. Break up that transition
    # with irregular cut edges and a single service turnout.
    travel = [(1448, 95), (1458, 91), (1466, 90), (1472, 93),
              (1480, 96), (1488, 95), (1494, 90), (1498, 84)]
    axle = LineString(travel)
    turnout = ribbon(travel, 2.25)
    ruts = union_all([
        axle.offset_curve(offset, quad_segs=2).buffer(.36, cap_style='flat', quad_segs=2)
        for offset in (-.89, 1.03)
    ])
    finishes = [
        (ruts.intersection(turnout), '#777363'),
        (turnout, '#938d7a'),
        (Polygon([(1458, 85), (1467, 81), (1474, 82), (1481, 79), (1490, 81),
                  (1498, 85), (1492, 87), (1485, 86), (1477, 89), (1469, 85)]), '#a9a492'),
        (Polygon([(1453, 98), (1461, 101), (1468, 98), (1475, 101), (1486, 101),
                  (1481, 106), (1468, 107), (1461, 104)]), '#a3997c'),
        (Polygon([(1490, 93), (1497, 90), (1502, 87), (1503, 92), (1495, 97),
                  (1490, 98)]), '#a39e89'),
    ]
    remaining = outline
    for patch, color in finishes:
        # Partition the original pad rather than stacking colored material
        # on top of it. Shared edges stay on their surveyed terrain planes.
        parcel_surface(plan, remaining.intersection(patch), 'scraped yard', color)
        remaining = remaining.difference(patch)
    parcel_surface(plan, remaining, 'scraped yard', '#a0947a')


def j_street_sites(plan, ways):
    north_yards(plan, north_yard_access(ways))
    # The western deck and the Market access are visible on the left edge of
    # the fixed aerial review. The strip between their drives is a grass verge.
    west_verge = Polygon([(1245, -168), (1286, -159), (1294, -136),
                          (1294, -83), (1278, -64), (1257, -79), (1247, -109)])
    parcel_surface(plan, west_verge, 'turf', GRASS)
    access = Polygon([(1253, -156), (1280, -151), (1284, -122),
                      (1283, -89), (1266, -71), (1251, -90)])
    west_yard = parcel_surface(plan, access, 'asphalt', ASPHALT)
    if not west_yard.is_empty:
        parcel_surface(plan, band(west_yard, .56), 'edge', JOINT)
    work_apron(plan, [(1256, -142), (1268, -141), (1269, -93), (1254, -94)],
               [((1250, -128), (1273, -127)), ((1250, -112), (1273, -111))])
    beds(plan, [(1283, -142, 3.2), (1286, -119, 3.1), (1286, -104, 2.7)], 120773)

    # South of the 8th Street sidepath, the H–J tract changes from a planted
    # frontage to work yards and then the surveyed service and parking lanes.
    front = Polygon([(1373, 13), (1427, 18), (1464, 22), (1497, 31),
                     (1515, 46), (1507, 74), (1479, 87), (1420, 90),
                     (1394, 100), (1372, 84)])
    parcel_surface(plan, front, 'turf', GRASS)
    meadow = Polygon([(1387, 84), (1424, 70), (1466, 72), (1491, 92),
                      (1501, 118), (1457, 120), (1430, 107), (1394, 118)])
    parcel_surface(plan, meadow, 'meadow', DRY_GRASS)

    work_area = Polygon([(1420, 33), (1460, 30), (1498, 36), (1528, 46),
                         (1529, 75), (1513, 93), (1483, 113), (1448, 102),
                         (1431, 81), (1422, 67)])
    older_grade = Polygon([(1446, 90), (1463, 77), (1484, 74), (1504, 81),
                           (1502, 94), (1480, 108), (1460, 103)])
    west_apron = [(1427, 45), (1463, 43), (1465, 70), (1428, 72)]
    east_apron = [(1470, 36), (1494, 35), (1508, 43), (1508, 65), (1491, 73), (1468, 71)]
    passage = ribbon([(1466, 37), (1466, 64), (1472, 73)], 1.45).intersection(work_area)
    graded = union_all([older_grade, Polygon(west_apron), Polygon(east_apron), passage])
    gravel = parcel_surface(plan, work_area.difference(graded), 'gravel', AGGREGATE)
    if not gravel.is_empty:
        parcel_surface(plan, band(gravel, .38).intersection(work_area.boundary.buffer(.52)), 'edge', CURB)
    scraped_work_yard(plan, older_grade)
    parcel_surface(plan, passage, 'asphalt', ASPHALT)
    work_apron(plan, west_apron, [((1420, 53), (1469, 51)), ((1421, 63), (1469, 61))])
    work_apron(plan, east_apron, [((1466, 48), (1510, 47)), ((1465, 59), (1510, 56))])
    beds(plan, [(1416, 23, 3.0), (1441, 28, 2.8), (1463, 29, 3.2),
                (1420, 68, 3.0), (1434, 95, 3.8), (1461, 110, 3.4),
                (1497, 107, 4.1), (1508, 94, 3.45)], 243008)

    service = Polygon([(1531, 37), (1575, 38), (1614, 43), (1621, 54),
                       (1620, 96), (1613, 108), (1532, 112), (1521, 102),
                       (1524, 83), (1528, 65)])
    parking_islands = [
        ribbon([(1542, 95), (1559, 95)], 1.35),
        ribbon([(1595, 102), (1608, 102)], 1.3),
        ribbon([(1609, 63), (1608, 79)], 1.8),
        ribbon([(1555, 40), (1567, 40)], 1.1),
    ]
    prepared = parcel_surface(plan, service.difference(union_all(parking_islands)), 'asphalt', ASPHALT)
    if not prepared.is_empty:
        parcel_surface(plan, band(prepared, .25).intersection(service.boundary.buffer(.55)), 'edge', CURB)
    for i, island in enumerate(parking_islands):
        parcel_surface(plan, band(island, .24), 'edge', CURB)
        bed = parcel_surface(plan, island.buffer(-.23), 'garden', MULCH)
        plan.planting(bed, 81208 + i * 6659, minimum=5.1)
    service_stalls(plan, prepared, ways[1306687891])
    work_apron(plan, [(1581, 54), (1605, 54), (1606, 92), (1582, 93)],
               [((1574, 57), (1610, 57)), ((1574, 72), (1610, 71)), ((1578, 84), (1610, 83))])

    # A lighter hardscape terrace and a planted water-collection strip follow
    # the east sidepath without changing its surveyed grade or clear width.
    east = Polygon([(1643, 35), (1660, 34), (1671, 43), (1671, 122),
                    (1668, 146), (1648, 156), (1642, 135)])
    parcel_surface(plan, east, 'turf', GRASS)
    parcel_surface(plan, ribbon([(1658, 55), (1656, 88), (1656, 125)], 2.1), 'garden', STORMWATER)
    work_apron(plan, [(1670, 34), (1729, 36), (1739, 52), (1735, 61),
                      (1695, 61), (1670, 52)],
               [((1685, 29), (1685, 61)), ((1702, 29), (1702, 65)), ((1720, 30), (1719, 65))])
    beds(plan, [(1654, 47, 2.65), (1655, 101, 3.25), (1656, 139, 3.8)], 117455)
