"""A Street Promenade and the service courts of its four surveyed volumes."""

from shapely import union_all
from shapely.geometry import LineString, Polygon, box


PROMENADE_WAYS = {12730420, 1427720549, 1427965391}
PROMENADE_KEYS = {'w912478090', 'w912478091', 'w912478092', 'w1442169780'}
# Lands between Central, SE 2nd, Main, and the OSM pedestrian promenade.
BLOCK = box(567, -917.2, 634, -831.4)
# An open notch in the surveyed department store envelope. Its floor and
# planting are illustrative; the adjacent paths follow the mapped routes.
RECESSED_COURT = Polygon(((590.3, -890.0), (619.4, -889.7), (619.2, -884.5), (590.3, -885.0)))


def promenade_block(plan, rows, ways):
    keys = {row['key'] for row, footprint in rows if footprint.intersects(BLOCK)}
    if not PROMENADE_KEYS <= keys or not PROMENADE_WAYS <= ways.keys():
        raise ValueError('Incomplete A Street Promenade survey or mapped routes')
    promenade = ways[12730420]
    passage = ways[1427720549]
    service = ways[1427965391]
    walk = promenade.buffer(4.0, quad_segs=2).union(passage.buffer(2.8, quad_segs=2))
    court = RECESSED_COURT.union(service.buffer(2.6, quad_segs=2)).difference(walk)
    beds = []
    west = promenade.offset_curve(3.15, quad_segs=2)
    for offset, run in ((9, 4.5), (21, 5.4), (34, 5), (66, 4), (79, 4.6)):
        if offset + run > west.length:
            continue
        line = LineString([west.interpolate(offset), west.interpolate(offset + run)])
        beds.append(line.buffer(.67, quad_segs=2, cap_style='flat'))
    # Low planted beds stay west of the mapped walking line and clear of
    # entrances. Keep the contrasting trim visible even at the far LOD.
    plantings = union_all(beds).intersection(BLOCK)
    plan.add(walk.intersection(BLOCK).difference(plantings), 'concrete', '#9a9080')
    plan.add(court.intersection(BLOCK), 'concrete', '#797972')
    for index, bed in enumerate(beds):
        planted = plan.add(bed.intersection(BLOCK), 'garden', '#5f5039')
        plan.planting(planted, 1403 + index, minimum=2.1, maximum=4)
        plan.add(bed.boundary.buffer(.115, quad_segs=2).intersection(BLOCK), 'edge', '#a69a87')
    curb = walk.boundary.buffer(.16, quad_segs=2).difference(plantings)
    plan.add(curb.intersection(BLOCK), 'edge', '#b1a875')
    left = promenade.offset_curve(3.75, quad_segs=2)
    right = promenade.offset_curve(-3.75, quad_segs=2)
    for offset in (13, 28, 43, 72, 85):
        if offset + .05 < min(left.length, right.length):
            seam = LineString([left.interpolate(offset), right.interpolate(offset)])
            plan.add(seam.buffer(.09, cap_style='flat').intersection(BLOCK).difference(plantings),
                     'edge', '#776e5d')
    return PROMENADE_KEYS
