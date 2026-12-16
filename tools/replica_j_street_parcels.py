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
DIRT = '#938164'
ASPHALT = '#56595a'
AGGREGATE = '#9e9684'
CONCRETE = '#aeada0'
CURB = '#b6b09d'
JOINT = '#868781'
PAINT = '#e0d9be'
MULCH = '#69553d'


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
    return plan.add(shape, kind, color)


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


def j_street_sites(plan, ways):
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
    gravel = parcel_surface(plan, work_area, 'gravel', AGGREGATE)
    if not gravel.is_empty:
        parcel_surface(plan, band(gravel, .38), 'edge', CURB)
    older_grade = Polygon([(1450, 86), (1464, 76), (1483, 74), (1504, 81),
                           (1503, 94), (1481, 108), (1461, 103)])
    parcel_surface(plan, older_grade, 'garden', DIRT)
    work_apron(plan, [(1427, 45), (1463, 43), (1465, 70), (1428, 72)],
               [((1420, 53), (1469, 51)), ((1421, 63), (1469, 61))])
    work_apron(plan, [(1470, 36), (1494, 35), (1508, 43), (1508, 65),
                      (1491, 73), (1468, 71)],
               [((1466, 48), (1510, 47)), ((1465, 59), (1510, 56))])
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
