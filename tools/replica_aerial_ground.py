"""Authored ground treatments between the surveyed roads and buildings.

These are visual grounds, not inferred property boundaries. Surveyed paving,
footprints, entrances and navigation keep their original authorities.
"""

from shapely import union_all
from shapely.geometry import LineString, Polygon, box


DOWNTOWN_BOUNDS = box(563, -1112, 779, -923)
EIGHTH_BOUNDS = box(1282, 12.5, 1432, 108)
NORTHWEST_J_BOUNDS = box(-899, -1171, -812, -1057)
EAST_CIVIC_PARKING = 1335273984


def open_ground(plan, boundary):
    existing = [shape for shape, _, _ in plan.surfaces if shape.intersects(boundary)]
    return boundary.difference(union_all(existing))


def rounded(outline):
    return Polygon(outline).buffer(-.85, join_style='mitre').buffer(.85, quad_segs=3)


def ribbon(points, width):
    return LineString(points).buffer(width, quad_segs=2, cap_style='flat')


def downtown_courts(plan, parking):
    ground = open_ground(plan, DOWNTOWN_BOUNDS)
    service = rounded([(574, -1105), (629, -1102), (630, -1078), (627, -1049),
                       (629, -1020), (624, -994), (575, -995), (572, -1039)])
    paved = rounded([(612, -1100), (628, -1099), (627, -1078), (624, -1058),
                     (627, -1039), (622, -1013), (618, -1013), (620, -1043),
                     (616, -1058), (619, -1081)])
    loading = rounded([(574, -1074), (611, -1065), (618, -1057), (589, -1055), (575, -1060)])
    plan.add(service.difference(paved.union(loading)).intersection(ground),
             'gravel', '#8b8273', follow_facets=True)
    plan.add(paved.intersection(ground), 'concrete', '#a19a8c', follow_facets=True)
    plan.add(loading.intersection(ground), 'asphalt', '#6f6d63', follow_facets=True)

    # The civic frontage stays as reserved paving. These bands sit behind it
    # and lead toward the mapped east parking court.
    civic = rounded([(668, -1025), (693, -1024), (701, -1004), (702, -982), (669, -980)])
    walk = ribbon([(673, -1020), (681, -1008), (684, -992), (695, -983)], 1.06)
    garden = ribbon([(677, -1022), (686, -1010), (688, -998), (699, -985)], 2.1)
    plan.add(civic.difference(walk.union(garden)).intersection(ground),
             'mown lawn', '#798151', follow_facets=True)
    plan.add(walk.intersection(civic).intersection(ground), 'concrete', '#a59b86', follow_facets=True)
    planting = plan.add(garden.difference(walk).intersection(civic).intersection(ground),
                        'garden', '#74634e', follow_facets=True)
    plan.planting(planting, 18431, minimum=8.0, maximum=12)

    for identifier, lot in parking:
        if identifier != EAST_CIVIC_PARKING:
            continue
        edge = lot.buffer(.86, quad_segs=2).difference(lot)
        plan.add(edge.intersection(ground), 'edge', '#a49e8d', follow_facets=True)
        # Worn lane joints fit the existing lot without moving its stalls.
        joints = (
            ribbon([(712, -959), (733, -958), (763, -959), (773, -956)], .30),
            ribbon([(725, -978), (737, -972), (737, -966)], .23),
            ribbon([(742, -945), (752, -944), (770, -945)], .18),
        )
        old_markings = union_all([shape for shape, kind, _ in plan.surfaces
                                  if kind == 'paint' and shape.intersects(lot)])
        plan.add(union_all(joints).intersection(lot.buffer(-1.2)).difference(old_markings.buffer(.12)),
                 'paint', '#76736a', honor_parking=False, follow_facets=True)


def eighth_foregrounds(plan):
    ground = open_ground(plan, EIGHTH_BOUNDS)
    # Low relief behind the front row of 8th Street homes keeps the far
    # service courts readable while leaving the real driveways open.
    greens = rounded([(1311, 18), (1336, 14), (1346, 23), (1347, 54), (1344, 84),
                      (1336, 104), (1308, 99), (1304, 82), (1307, 45)])
    swale = rounded([(1331, 20), (1341, 18), (1345, 32), (1342, 51), (1344, 70),
                     (1338, 93), (1332, 100), (1327, 94), (1333, 78), (1333, 54), (1328, 39)])
    west_lawn = rounded([(1284, 16), (1302, 14), (1310, 25), (1311, 47), (1294, 53), (1285, 47)])
    plan.add(greens.difference(swale).intersection(ground), 'mown lawn', '#7f8856', follow_facets=True)
    plan.add(swale.intersection(ground), 'mown lawn', '#6d7d53', follow_facets=True)
    plan.add(west_lawn.intersection(ground), 'mown lawn', '#778557', follow_facets=True)

    apron = rounded([(1412, 42), (1431, 43), (1429, 60), (1418, 63),
                     (1416, 59), (1410, 58), (1407, 48)])
    service = rounded([(1408, 63), (1418, 64), (1427, 61), (1431, 68),
                       (1426, 79), (1411, 85), (1407, 78)])
    plan.add(apron.intersection(ground), 'concrete', '#99958a', follow_facets=True)
    plan.add(service.intersection(ground), 'gravel', '#9e9279', follow_facets=True)


def northwest_j_backlots(plan):
    ground = open_ground(plan, NORTHWEST_J_BOUNDS)
    south = rounded([(-891, -1129), (-875, -1146), (-852, -1162), (-840, -1155),
                     (-842, -1136), (-841, -1116), (-854, -1112), (-878, -1115), (-892, -1120)])
    north = rounded([(-890, -1123), (-879, -1118), (-853, -1113), (-843, -1117),
                     (-822, -1105), (-823, -1080), (-834, -1074), (-857, -1076),
                     (-876, -1069), (-894, -1075), (-893, -1106)])
    shed = rounded([(-866, -1114), (-851, -1114), (-848, -1104), (-853, -1099),
                    (-862, -1101), (-868, -1106)])
    sump = rounded([(-888, -1101), (-877, -1102), (-871, -1094), (-871, -1086),
                    (-878, -1080), (-889, -1082)])
    line = ribbon([(-892, -1121), (-875, -1117), (-858, -1112), (-851, -1116), (-842, -1117)], 1.48)
    exclusions = union_all([shed, sump, line])
    plan.add(south.difference(exclusions).intersection(ground), 'mown lawn', '#808755', follow_facets=True)
    plan.add(north.difference(south.union(exclusions)).intersection(ground),
             'mown lawn', '#758254', follow_facets=True)
    plan.add(sump.intersection(ground), 'mown lawn', '#68794b', follow_facets=True)
    plan.add(shed.intersection(ground), 'gravel', '#a29377', follow_facets=True)
    planting = plan.add(line.difference(shed).intersection(ground), 'garden', '#756349', follow_facets=True)
    plan.planting(planting, 68427, minimum=6.0, maximum=20)


def aerial_ground(plan, tile, parking):
    if tile == '0_-1':
        downtown_courts(plan, parking)
    elif tile == '1_0':
        eighth_foregrounds(plan)
    elif tile == '-1_-1':
        northwest_j_backlots(plan)
