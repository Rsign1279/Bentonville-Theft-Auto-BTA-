#!/usr/bin/env python3
"""Stage independent OSM vectors for an openly sourced replica rebuild."""

import argparse
import hashlib
import json
import math
from pathlib import Path
import re
import subprocess


REPO = Path(__file__).resolve().parents[1]
BUNDLED_SOURCE = REPO / 'data/osm/square.json'
BUNDLED_SHA256 = '6523c029a59f5f50716ffd0af1c86a613e2c945ec4af2c056b126730d9de672c'
ORIGIN = (391000, 4025000)

# ESRI:108190 transforms the datum. The last step projects into EPSG:26915.
DATUM_TO_GRID = (
    '+proj=pipeline +step +proj=axisswap +order=2,1 '
    '+step +proj=unitconvert +xy_in=deg +xy_out=rad +step +proj=push +v_3 '
    '+step +proj=cart +ellps=WGS84 '
    '+step +proj=helmert +x=0.9956 +y=-1.9013 +z=-0.5215 '
    '+rx=0.025915 +ry=0.009426 +rz=0.011599 +s=0.00062 +convention=coordinate_frame '
    '+step +inv +proj=cart +ellps=GRS80 +step +proj=pop +v_3 '
    '+step +proj=utm +zone=15 +ellps=GRS80'
)
ROAD_WIDTHS = {
    'motorway': 11, 'trunk': 10, 'primary': 9, 'secondary': 8, 'tertiary': 7,
    'residential': 6, 'unclassified': 6, 'living_street': 5, 'service': 4, 'track': 3,
}
PATH_WIDTHS = {
    'footway': 1.8, 'pedestrian': 3, 'path': 1.5, 'cycleway': 2.4, 'steps': 1.5,
}
LAND_USE = {'allotments', 'commercial', 'farmland', 'forest', 'grass', 'industrial', 'meadow', 'recreation_ground', 'residential', 'retail'}
PROPS = {
    'amenity': {'bench', 'bicycle_parking', 'drinking_water', 'waste_basket'},
    'emergency': {'fire_hydrant'},
    'highway': {'bus_stop', 'street_lamp'},
    'natural': {'tree'},
    'power': {'pole'},
}


def project_nodes(nodes):
    coordinates = ''.join(f"{node['lon']} {node['lat']}\n" for node in nodes)
    result = subprocess.run(
        ['gdaltransform', '-s_srs', 'EPSG:4326', '-t_srs', 'EPSG:26915', '-ct', DATUM_TO_GRID],
        input=coordinates, text=True, capture_output=True, check=True,
    )
    origin_east, origin_north = ORIGIN
    points = {}
    for node, line in zip(nodes, result.stdout.splitlines(), strict=True):
        east, north, *_ = map(float, line.split())
        if not math.isfinite(east) or not math.isfinite(north):
            raise ValueError(f"Could not project OSM node {node['id']}")
        points[node['id']] = [round(east - origin_east, 3), round(origin_north - north, 3)]
    return points


def tag_length(value):
    match = re.fullmatch(r'([0-9]+(?:\.[0-9]+)?)\s*m?', value)
    if not match:
        return None
    metres = float(match[1])
    return metres if math.isfinite(metres) and metres > 0 else None


def mapped_line(way, tags, line, width):
    return {
        'osmWay': way['id'], 'points': line, 'widthM': width,
        'surface': tags.get('surface'), 'bridge': tags.get('bridge', 'no'),
        'tunnel': tags.get('tunnel', 'no'), 'layer': tags.get('layer', '0'),
    }


def open_layers(elements):
    nodes = [element for element in elements if element['type'] == 'node']
    points = project_nodes(nodes)
    roads, paths, buildings, props = [], [], [], []
    water_areas, land_use, linear_fixtures = [], [], []
    incomplete_ways = 0

    for way in elements:
        if way['type'] != 'way' or way.get('tags', {}).get('area:highway'):
            continue
        tags = way.get('tags', {})
        highway = tags.get('highway', '')
        building = tags.get('building')
        natural = tags.get('natural')
        water = tags.get('water', 'unclassified') if natural == 'water' else None
        if tags.get('waterway') == 'riverbank':
            water = 'river'
        use = tags.get('landuse')
        cover = use if use in LAND_USE else 'woodland' if natural == 'wood' else 'park' if tags.get('leisure') == 'park' else None
        fixture = 'fence' if tags.get('barrier') == 'fence' else tags.get('power')
        if fixture not in ('fence', 'line', 'minor_line'):
            fixture = None
        if not (highway or building or water or cover or fixture):
            continue
        if any(node not in points for node in way['nodes']):
            incomplete_ways += 1
            continue
        line = [points[node] for node in way['nodes']]
        if len(line) < 2:
            continue

        road_width = ROAD_WIDTHS.get(highway.removesuffix('_link'))
        tagged_width = tag_length(tags.get('width', ''))
        if road_width and tags.get('area') != 'yes':
            road = mapped_line(way, tags, line, tagged_width or road_width)
            road.update({
                'highway': highway, 'name': tags.get('name'), 'lanes': tags.get('lanes'),
                'oneway': tags.get('oneway'), 'sidewalk': tags.get('sidewalk'),
                'widthFromOSM': tagged_width is not None,
            })
            roads.append(road)

        if highway in PATH_WIDTHS and tags.get('area') != 'yes':
            path = mapped_line(way, tags, line, tagged_width or PATH_WIDTHS[highway])
            path.update({'highway': highway, 'footway': tags.get('footway')})
            paths.append(path)

        if fixture:
            linear_fixtures.append({'osmWay': way['id'], 'points': line, 'kind': fixture})

        if len(line) < 4 or line[0] != line[-1]:
            continue
        area = abs(sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(line, line[1:]))) / 2
        if area <= 0.5:
            continue
        if building and building != 'no':
            buildings.append({
                'osmWay': way['id'], 'outline': line, 'building': building,
                'name': tags.get('name'), 'heightM': tag_length(tags.get('height', '')),
                'levels': tags.get('building:levels'),
            })
        if water:
            water_areas.append({'osmWay': way['id'], 'outline': line, 'kind': water})
        if cover:
            land_use.append({'osmWay': way['id'], 'outline': line, 'kind': cover})

    for node in nodes:
        tags = node.get('tags', {})
        for key, allowed in PROPS.items():
            if tags.get(key) in allowed:
                props.append({'osmNode': node['id'], 'position': points[node['id']], 'type': tags[key]})

    layers = {
        'roadCenterlines': roads, 'pedestrianPaths': paths, 'buildingOutlines': buildings, 'mappedProps': props,
        'waterAreas': water_areas, 'landUse': land_use, 'mappedLinearFixtures': linear_fixtures,
    }
    return layers, incomplete_ways


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--osm', type=Path, default=BUNDLED_SOURCE, help='OpenStreetMap Map API JSON snapshot')
    parser.add_argument('--sha256', help='Expected digest, required with any different snapshot')
    parser.add_argument('--output', type=Path, required=True, help='New directory for intermediate vectors')
    args = parser.parse_args()

    source = args.osm.resolve()
    out = args.output.resolve()
    if any(out.is_relative_to(REPO / location) for location in ('public', 'dist')):
        parser.error('Vector staging must happen outside the served asset directories')
    bundled = source == BUNDLED_SOURCE
    if not bundled and not args.sha256:
        parser.error('Pass --sha256 with an independently sourced snapshot')
    expected = BUNDLED_SHA256 if bundled else args.sha256.lower()
    content = source.read_bytes()
    digest = hashlib.sha256(content).hexdigest()
    if digest != expected or (args.sha256 and digest != args.sha256.lower()):
        parser.error(f'OSM snapshot digest mismatch: {digest}')

    document = json.loads(content)
    elements = document['elements']
    layers, incomplete_ways = open_layers(elements)

    manifest = {
        'format': 'bta6-open-osm-vectors-1',
        'source': {
            'attribution': '© OpenStreetMap contributors', 'license': 'ODbL 1.0',
            'url': 'https://www.openstreetmap.org/copyright', 'bounds': document.get('bounds'),
            'sha256': digest,
        },
        'coordinateSystem': {'crs': 'EPSG:26915', 'originEastingNorthing': ORIGIN, 'axes': ['east', 'south']},
        'counts': {name: len(items) for name, items in layers.items()},
        'incompleteWaysSkipped': incomplete_ways,
    }
    out.mkdir(parents=True, exist_ok=False)
    for name, payload in {**layers, 'sources': manifest}.items():
        (out / f'{name}.json').write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')) + '\n')
    print(json.dumps(manifest, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
