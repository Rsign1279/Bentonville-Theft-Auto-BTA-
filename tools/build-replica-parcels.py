#!/usr/bin/env python3
"""Bake survey-aligned landscape surfaces into optional replica GLBs.

Requires NumPy, Pillow, Shapely 2.1+, GDAL's gdaltransform, the shipped archive and
the pinned Bentonville-3d checkout (for the pass 6 survey footprints). Heights
come from shipped terrain collision. House gardens and approaches are
illustrative. Parking surfaces and market paths follow mapped OSM features.
"""
import argparse
from collections import Counter, defaultdict
from functools import lru_cache
import hashlib
import io
import json
import math
from pathlib import Path
import random
import re
import runpy
import struct
import subprocess

import numpy as np
from PIL import Image
from shapely import constrained_delaunay_triangles, make_valid, union_all
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import nearest_points
from shapely.strtree import STRtree

from replica_aerial_ground import aerial_ground
from replica_crystal_parcels import CRYSTAL_WAYS, crystal_blocks
from replica_eighth_street_parcels import MARKET_BLOCK_WAYS, eighth_street_blocks
from replica_j_street_parcels import NORTH_YARDS, j_street_sites, north_yard_access
from replica_promenade_parcels import PROMENADE_WAYS, promenade_block
from replica_residential_parcels import residential_blocks


ROOT = Path(__file__).resolve().parents[1]
REPLICA = ROOT / 'public/replica/v1'
SURVEY_REVISION = '41f67bf0161a3237450b7c4dbdb34364d307ca04'
MARKET_WAYS = {893401882, 1419275778, 1415918159}
MARKET_MEADOW_WAYS = {164555780, 164555807, 1349647546, 896775994, 896775977, 1349647542}
MARKET_DISTRICT = box(1290, -215, 1450, -21)
DOWNTOWN_HARDSCAPE = box(515, -1040, 654, -892)
# 4829, 12257 and 12258 use the wider walks authored in replicaStreetAprons.ts.
# 12216 runs along the opposite surveyed curb; its road-side shoulder
# extends past the navigation link's nominal 1.2 m walking width.
DOWNTOWN_FRONTAGE_WIDTHS = {4829: (4.15, 2.18), 12257: (4.17, 1.15), 12258: (4.17, 1.15), 12216: (2.50, .60)}
REPLICA_RELEASE = 'bta6-1c53c2cf925054341eb0'
EXCLUDED_LAYERS = {'landmarks', 'clarendon'}
# Preserve the surveyed lawns beside the authored Northwest J sidewalks.
# These footprints have no mapped parking on the garden fronts.
PRESERVED_GARDEN_FRONTAGES = {'w1278304479', 'w1278303749'}
UNKNOWN_GRADES = {'wood', 'forest', 'scrub', 'water', 'wetland', 'farmland'}
DESIGNED_KINDS = {'home', 'work', 'shop', 'cafe', 'workshop'}
GROUND_COLORS = {
    'turf': '#647345', 'meadow': '#75844f', 'garden': '#493f33', 'gravel': '#9b8d76',
    'concrete': '#9b998e', 'asphalt': '#626261', 'paint': '#dcd4b3',
    'edge': '#aaa289', 'leaf': '#596f35',
}
TURFS = ('#6c774a', '#697747', '#727b4d', '#68794d', '#647346')
LANDSCAPE_COLORS = ('#667945', '#4c653b', '#576e40', '#7b854a', '#73824f')
BRIGHT_LEAVES = ('#867d56', '#8d8462', '#ae9b60', '#9e8058')
GROUND_LIFT = {'turf': .042, 'meadow': .043, 'concrete': .059, 'gravel': .060, 'edge': .083,
               'garden': .067, 'asphalt': .052, 'paint': .082, 'residential lawn': .046,
               'residential bed': .072, 'residential court': .064, 'residential edging': .079,
               'scraped yard': .060, 'mown lawn': .048}


def read_json(path):
    return json.loads(path.read_bytes())


def finite_key(identifier):
    return int(hashlib.blake2s(identifier.encode(), digest_size=8).hexdigest(), 16)


def area_parts(shape):
    if shape.is_empty:
        return
    if shape.geom_type == 'Polygon':
        yield shape
    elif hasattr(shape, 'geoms'):
        for part in shape.geoms:
            yield from area_parts(part)


def polygon(rings):
    return make_valid(Polygon(rings[0], rings[1:]))


def footprint_data(source):
    revision = subprocess.check_output(['git', '-C', str(source), 'rev-parse', 'HEAD'], text=True).strip()
    if revision != SURVEY_REVISION:
        raise ValueError(f'Check out Bentonville-3d at {SURVEY_REVISION}')
    source_path = source / 'reports/volume6.json'
    data = read_json(source_path)
    if len(data['buildings']) != 19367:
        raise ValueError(f'Expected the {SURVEY_REVISION} building survey')
    buildings = []
    for row in data['buildings']:
        shape = polygon(row['rings']).simplify(.09, preserve_topology=True)
        if shape.area > 2:
            buildings.append((row, shape))
    return buildings


def osm_data():
    helpers = runpy.run_path(str(ROOT / 'tools/rebuild-replica-open-layers.py'))
    source = helpers['BUNDLED_SOURCE']
    if hashlib.sha256(source.read_bytes()).hexdigest() != helpers['BUNDLED_SHA256']:
        raise ValueError('Bundled OSM snapshot did not match the credited input')
    elements = read_json(source)['elements']
    points = helpers['project_nodes']([row for row in elements if row['type'] == 'node'])
    parking, aisles, garden_paths, sensitive, meadow_ways = [], [], [], [], {}
    for way in elements:
        if way['type'] != 'way' or len(way['nodes']) < 2:
            continue
        ids = way['nodes']
        if any(identifier not in points for identifier in ids):
            continue
        coordinates = [points[identifier] for identifier in ids]
        tags = way.get('tags', {})
        if way['id'] in MARKET_MEADOW_WAYS or way['id'] in CRYSTAL_WAYS or way['id'] in PROMENADE_WAYS or (
                way['id'] in MARKET_BLOCK_WAYS and tags.get('layer', '0') == '0'):
            meadow_ways[way['id']] = LineString(coordinates)
        if way['id'] in MARKET_WAYS:
            garden_paths.append(LineString(coordinates).intersection(MARKET_DISTRICT))
        if tags.get('service') == 'parking_aisle' and tags.get('layer', '0') == '0':
            aisles.append(LineString(coordinates))
        if ids[0] != ids[-1] or len(ids) < 4:
            continue
        buffered = None
        if tags.get('amenity') == 'parking' and tags.get('parking', 'surface') in {'surface', 'street_side'}:
            buffered = polygon([coordinates]).simplify(.14)
            if buffered.area > 45:
                parking.append((way['id'], buffered))
        if (tags.get('natural') in UNKNOWN_GRADES or tags.get('landuse') in UNKNOWN_GRADES
                or tags.get('leisure') in {'park', 'pitch', 'nature_reserve'}
                or tags.get('amenity') == 'school'):
            sensitive.append((buffered if buffered is not None else polygon([coordinates])).buffer(.9))
    return parking, aisles, garden_paths, sensitive, meadow_ways


def protected_points(manifest):
    anchors = (ROOT / 'src/world/replicaAnchors.ts').read_text()
    detour = anchors.split('const detourCoordinates = {', 1)[1].split('} satisfies', 1)[0]
    pairs = re.findall(r':\[(-?[\d.]+),(-?[\d.]+)', detour)
    explicit = re.findall(r'\bx:\s*(-?[\d.]+),\s*z:\s*(-?[\d.]+)', anchors)
    points = [Point(float(x), float(z)).buffer(4) for x, z in [*pairs, *explicit]]
    points += [Point(*spawn['at']).buffer(9) for spawn in manifest['spawns']]
    points += [Point(row['point'][0], row['point'][2]).buffer(14) for row in manifest['landmarks']]
    return points


class Terrain:
    def __init__(self, tile):
        data = (REPLICA / tile['collision']).read_bytes()
        vertices, faces = struct.unpack_from('<II', data)
        positions = np.frombuffer(data, '<f4', count=vertices * 3, offset=8).reshape(-1, 3)
        indices = np.frombuffer(data, '<u4', count=faces * 3, offset=8 + vertices * 12).reshape(-1, 3)
        offset, count = tile['ranges']['terrain']
        self.triangles = defaultdict(list)
        self.cache = {}
        self.facets = []
        self.facet_index = None
        for triangle in positions[indices[offset:offset + count]].tolist():
            a, b, c = triangle
            ax, _, az = a
            ux, uz = b[0] - ax, b[2] - az
            vx, vz = c[0] - ax, c[2] - az
            determinant = ux * vz - uz * vx
            if abs(determinant) < 1e-6:
                continue
            xs, zs = zip(*[(x, z) for x, _, z in triangle])
            plane = (a, b[1] - a[1], c[1] - a[1], ux, uz, vx, vz, 1 / determinant)
            self.facets.append((list(zip(xs, zs)), plane))
            for j in range(math.floor(min(zs) / 32), math.floor(max(zs) / 32) + 1):
                for i in range(math.floor(min(xs) / 32), math.floor(max(xs) / 32) + 1):
                    self.triangles[i, j].append(plane)

    def clip_to_facets(self, shape):
        """Keep authored ground bands on the surveyed terrain planes."""
        if self.facet_index is None:
            self.facet_index = STRtree([Polygon(outline) for outline, _ in self.facets])
        for index in sorted(self.facet_index.query(shape, predicate='intersects')):
            a, uy, vy, ux, uz, vx, vz, inverse = self.facets[index][1]

            def on_plane(x, z):
                dx, dz = x - a[0], z - a[2]
                return a[1] + ((dx * vz - dz * vx) * uy + (ux * dz - uz * dx) * vy) * inverse

            yield shape.intersection(self.facet_index.geometries[index]), on_plane

    def height(self, x, z):
        key = (round(x, 4), round(z, 4))
        if key in self.cache:
            return self.cache[key]
        for a, uy, vy, ux, uz, vx, vz, inverse in self.triangles.get((math.floor(x / 32), math.floor(z / 32)), ()):
            dx, dz = x - a[0], z - a[2]
            u, v = (dx * vz - dz * vx) * inverse, (ux * dz - uz * dx) * inverse
            if u >= -1e-6 and v >= -1e-6 and u + v <= 1.000001:
                result = a[1] + u * uy + v * vy
                self.cache[key] = result
                return result
        self.cache[key] = None
        return None


@lru_cache(maxsize=20)
def navigable_geometry(path):
    nav = read_json(REPLICA / path)
    roads, protected = [], []
    for row in nav['roads']:
        if row['a'] == row['b']:
            continue
        line = LineString([row['a'], row['b']])
        roads.append((line, row['width'], row['kind']))
        protected.append(line.buffer(row['width'] / 2 + .95, quad_segs=3))
    for row in nav['sidewalks']:
        a, b = row['a'], row['b']
        if a == b:
            continue
        protected.append(LineString([a, b]).buffer(row['width'] / 2 + .62, quad_segs=3))
        if widths := DOWNTOWN_FRONTAGE_WIDTHS.get(row['id']):
            length = math.dist(a, b)
            normal = ((a[1] - b[1]) / length, (b[0] - a[0]) / length)
            left, right = widths
            frontage = Polygon([
                (a[0] - normal[0] * left, a[1] - normal[1] * left),
                (b[0] - normal[0] * left, b[1] - normal[1] * left),
                (b[0] + normal[0] * right, b[1] + normal[1] * right),
                (a[0] + normal[0] * right, a[1] + normal[1] * right),
            ])
            protected.append(frontage.buffer(.18, quad_segs=2))
    for row in nav['doors']:
        x, _, z = row['point']
        nx, nz = row['normal']
        protected.append(LineString([[x, z], [x + nx * 5.5, z + nz * 5.5]]).buffer(
            max(1.7, row['width'] / 2 + .9), quad_segs=3))
    for row in nav['water']:
        xyz = np.asarray(row['top']).reshape(-1, 3)
        for a, b, c in xyz.reshape(-1, 3, 3):
            shape = Polygon([(x, z) for x, _, z in (a, b, c)])
            if shape.area > .001:
                protected.append(shape.buffer(.8, quad_segs=2))
    return roads, protected


def preserved_paving(tile):
    # Downtown plazas and frontage sidewalks are wider than their navigation
    # centerlines. Preserve their actual top surfaces, including broad corners.
    if tile['id'] != '0_-1':
        return []
    payload = (REPLICA / tile['near']).read_bytes()
    json_bytes = struct.unpack_from('<I', payload, 12)[0]
    gltf = json.loads(payload[20:20 + json_bytes])
    data_start = 28 + json_bytes
    dtypes = {5123: '<u2', 5125: '<u4', 5126: '<f4'}

    def values(index, width):
        field = gltf['accessors'][index]
        view = gltf['bufferViews'][field['bufferView']]
        offset = data_start + view.get('byteOffset', 0) + field.get('byteOffset', 0)
        return np.frombuffer(payload, dtypes[field['componentType']], count=field['count'] * width, offset=offset)

    layers = []
    west, south, east, north = DOWNTOWN_HARDSCAPE.bounds
    for node in gltf['nodes']:
        if node.get('extras', {}).get('group') != 'paving':
            continue
        for primitive in gltf['meshes'][node['mesh']]['primitives']:
            xyz = values(primitive['attributes']['POSITION'], 3).reshape(-1, 3)
            triangles = xyz[values(primitive['indices'], 1).reshape(-1, 3)][:, :, [0, 2]]
            inside_x = (triangles[:, :, 0].max(axis=1) >= west) & (triangles[:, :, 0].min(axis=1) <= east)
            inside_z = (triangles[:, :, 1].max(axis=1) >= south) & (triangles[:, :, 1].min(axis=1) <= north)
            for points in triangles[inside_x & inside_z]:
                prism = Polygon(points)
                if prism.area > .035:
                    layers.append(prism)
    return [union_all(layers).buffer(.22, quad_segs=2).intersection(DOWNTOWN_HARDSCAPE)]


def buffered_line(a, b, radius):
    return LineString([a, b]).buffer(radius, cap_style='flat', join_style='round', quad_segs=3)


def bisect(points, limit):
    a, b, c = points
    edges = [((q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2) for p, q in [(a, b), (b, c), (c, a)]]
    longest = edges.index(max(edges))
    if edges[longest] <= limit ** 2:
        yield points
        return
    a, b, c = points[longest:] + points[:longest]
    middle = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)
    yield from bisect((a, middle, c), limit)
    yield from bisect((middle, b, c), limit)


def srgb_to_byte(value):
    return round(255 * ((value / 12.92) if value <= .04045 else ((value + .055) / 1.055) ** 2.4))


def substrate_noise(x, z, metres):
    # Value noise is evaluated offline and stitched over all terrain facets.
    # Distinct scales break up the grading pad without another material map.
    x, z = x / metres, z / metres
    west, north = math.floor(x), math.floor(z)
    u, v = x - west, z - north

    def sample(i, j):
        value = (i * 1597334677 ^ j * 3812015801) & 0xffffffff
        value = ((value ^ (value >> 16)) * 2246822507) & 0xffffffff
        return ((value ^ (value >> 13)) & 0xffff) / 65535

    a = sample(west, north) * (1 - u) + sample(west + 1, north) * u
    b = sample(west, north + 1) * (1 - u) + sample(west + 1, north + 1) * u
    return a * (1 - v) + b * v


class Mesh:
    def __init__(self, terrain, far):
        self.terrain = terrain
        self.far = far
        self.positions = []
        self.normals = []
        self.colors = []
        self.indices = []
        self.counts = Counter()
        self.vertices = {}

    def triangle(self, points, kind, color):
        a, b, c = points
        ux, uy, uz = (b[0] - a[0], b[1] - a[1], b[2] - a[2])
        vx, vy, vz = (c[0] - a[0], c[1] - a[1], c[2] - a[2])
        n = (uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        if n[1] < 0:
            points = (a, c, b)
            n = tuple(-value for value in n)
        length = math.sqrt(sum(value * value for value in n))
        if length < 1e-8:
            return
        normal = tuple(round(value / length, 4) for value in n)
        rgb = tuple(int(color[i:i+2], 16) / 255 for i in (1, 3, 5))
        for x, y, z in points:
            version = round(x, 4), round(y, 4), round(z, 4), normal, kind, color
            existing = self.vertices.get(version)
            if existing is None:
                variation = .96 + .045 * math.sin(x * 1.26 + z * .62) + .04 * math.cos(x * .33 - z * .57)
                if kind == 'meadow':
                    variation = .99 + .102 * math.sin(x * .044 + z * .018) + .13 * math.sin(x * .033 - z * .076)
                    variation += .09 * math.cos(x * .094 + z * .056) + .044 * math.sin(z * .76 + x * .08)
                if kind in {'turf', 'residential lawn'}:
                    variation += .05 * math.sin(x * .11 + z * .17) + .042 * math.sin(x * .19 - z * .85)
                if kind == 'scraped yard':
                    variation = .79 + .28 * substrate_noise(x, z, 7.4) + .14 * substrate_noise(x, z, 2.8)
                if kind == 'mown lawn':
                    offset = 2.8 * substrate_noise(x, z, 24)
                    variation = .91 + .13 * substrate_noise(x, z, 11.8) + .052 * math.sin(x * .29 + z * .40 + offset)
                existing = len(self.positions)
                self.vertices[version] = existing
                self.positions.append((x, y, z))
                self.normals.append(normal)
                self.colors.append(tuple(srgb_to_byte(min(value * variation, 1)) for value in rgb) + (255,))
            self.indices.append(existing)
        self.counts[kind] += 1

    def surface(self, shape, kind, color=None, *, follow_facets=False):
        if shape.area < .065:
            return
        limit = ((19 if self.far else 9) if kind in {'asphalt', 'paint'} else
                 (13 if self.far else 6.5))
        subdivide = not follow_facets or kind in {'scraped yard', 'mown lawn'}
        if kind == 'scraped yard':
            limit = 8.5 if self.far else 5.25
        elif kind == 'mown lawn':
            limit = 6.5 if self.far else 4.0
        patches = self.terrain.clip_to_facets(shape) if follow_facets else ((shape, self.terrain.height),)
        for patch, height_at in patches:
            for part in area_parts(patch):
                if part.area < (.001 if follow_facets else .065):
                    continue
                for triangle in constrained_delaunay_triangles(part).geoms:
                    points = tuple(triangle.exterior.coords)[:3]
                    # Ground treatments subdivide inside the original terrain
                    # plane so their baked colors remain legible from above.
                    for corners in bisect(points, limit) if subdivide else (points,):
                        height = [height_at(x, z) for x, z in corners]
                        if any(y is None for y in height) or max(height) - min(height) > 1.4 * max(
                            math.dist(corners[0], corners[1]), math.dist(corners[1], corners[2]), math.dist(corners[2], corners[0])
                        ):
                            continue
                        self.triangle(tuple((x, y + GROUND_LIFT[kind], z) for (x, z), y in zip(corners, height)),
                                      kind, color or GROUND_COLORS[kind])

    def shrub(self, x, z, radius, height, color, rng):
        y = self.terrain.height(x, z)
        if y is None:
            return
        petals = 4 if self.far else 7
        ring = []
        for index in range(petals):
            angle = math.tau * index / petals
            stretch = rng.uniform(.69, 1.0)
            ring.append((x + math.cos(angle) * radius * stretch, y + height * rng.uniform(.15, .4),
                         z + math.sin(angle) * radius * stretch))
        crown = (x + rng.uniform(-.2, .2) * radius, y + height, z + rng.uniform(-.18, .18) * radius)
        for index in range(petals):
            self.triangle((ring[index], ring[(index + 1) % petals], crown), 'leaf', color)
        if not self.far:
            for _ in range(2):
                px, pz = rng.uniform(-.45, .45) * radius, rng.uniform(-.45, .45) * radius
                base = (x + px, y + .38 * height, z + pz)
                self.triangle((base, (base[0] + radius * .34, y + height * .46, base[2]),
                               (base[0] + radius * .62, y + height * .84, base[2] + radius * .15)),
                              'flower', rng.choice(BRIGHT_LEAVES))

    def glb(self, normal_map):
        blob = bytearray()
        views, accessors = [], []

        def accessor(data, dtype, component, dims, target, **extra):
            start = len(blob)
            blob.extend(np.asarray(data, dtype=dtype).tobytes())
            views.append({'buffer': 0, 'byteOffset': start, 'byteLength': len(blob) - start, 'target': target})
            blob.extend(b'\0' * (-len(blob) % 4))
            accessors.append({'bufferView': len(views) - 1, 'componentType': component, 'count': len(data),
                              'type': dims, **extra})
            return len(accessors) - 1

        positions = np.asarray(self.positions, dtype='<f4')
        attrs = {
            'POSITION': accessor(positions, '<f4', 5126, 'VEC3', 34962,
                                 min=positions.min(axis=0).tolist(), max=positions.max(axis=0).tolist()),
            'NORMAL': accessor(self.normals, '<f4', 5126, 'VEC3', 34962),
            'COLOR_0': accessor(self.colors, 'u1', 5121, 'VEC4', 34962, normalized=True),
        }
        if not self.far:
            texcoord = positions[:, [0, 2]]
            texcoord /= 1.8
            attrs['TEXCOORD_0'] = accessor(texcoord, '<f4', 5126, 'VEC2', 34962)
        indices = (accessor(self.indices, '<u2', 5123, 'SCALAR', 34963) if len(positions) < 65536
                   else accessor(self.indices, '<u4', 5125, 'SCALAR', 34963))
        extras = {'group': 'replica_parcels', 'parcelVersion': 1}
        meta = {
            'asset': {'version': '2.0', 'generator': 'BTA replica parcel baker'},
            'scene': 0, 'scenes': [{'nodes': [0], 'extras': extras}],
            'nodes': [{'name': 'replica_parcels', 'mesh': 0, 'extras': extras}],
            'materials': [{'name': 'Site surfaces', 'doubleSided': False, 'pbrMetallicRoughness':
                          {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': .95}}],
            'meshes': [{'name': 'replica_parcels', 'extras': {**extras, 'parts': dict(self.counts)},
                        'primitives': [{'attributes': attrs, 'indices': indices, 'material': 0}]}],
            'buffers': [{'byteLength': len(blob)}], 'bufferViews': views, 'accessors': accessors,
            'extras': extras,
        }
        if not self.far:
            views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(normal_map)})
            blob.extend(normal_map)
            blob.extend(b'\0' * (-len(blob) % 4))
            meta['buffers'][0]['byteLength'] = len(blob)
            meta['images'] = [{'bufferView': len(views) - 1, 'mimeType': 'image/png'}]
            meta['textures'] = [{'source': 0, 'sampler': 0}]
            meta['samplers'] = [{'minFilter': 9987, 'magFilter': 9729, 'wrapS': 10497, 'wrapT': 10497}]
            meta['materials'][0]['normalTexture'] = {'index': 0, 'scale': .33}
        json_chunk = json.dumps(meta, separators=(',', ':')).encode()
        json_chunk += b' ' * (-len(json_chunk) % 4)
        header = struct.pack('<4sII', b'glTF', 2, 28 + len(json_chunk) + len(blob))
        return b''.join((header, struct.pack('<I4s', len(json_chunk), b'JSON'), json_chunk,
                         struct.pack('<I4s', len(blob), b'BIN\0'), blob))


def tile_rectangle(manifest, tile, margin=0):
    ox, oz = manifest['origin']
    size = manifest['size']
    x, z = ox + tile['i'] * size, oz + tile['j'] * size
    return box(x - margin, z - margin, x + size + margin, z + size + margin)


def local_rows(rows, tree, bounds):
    return [rows[index] for index in sorted(tree.query(bounds, predicate='intersects'))]


class ParcelPlan:
    def __init__(self, clearance, bounds, parking):
        self.clearance = clearance
        self.bounds = bounds
        self.parking = parking
        self.surfaces = []
        self.faceted = set()
        self.plants = []
        self.landscape_cells = defaultdict(list)

    def register_landscape(self, shape, kind):
        # Clip coplanar treatments in neighboring yards to avoid z-fighting at their shared edge.
        west, north, east, south = shape.bounds
        cells = [(kind, i, j) for i in range(math.floor(west / 24), math.floor(east / 24) + 1)
                 for j in range(math.floor(north / 24), math.floor(south / 24) + 1)]
        previous = {surface for key in cells for surface in self.landscape_cells[key] if shape.intersects(surface)}
        if previous:
            shape = shape.difference(union_all(list(previous)))
        if shape.area >= .065:
            for key in cells:
                self.landscape_cells[key].append(shape)
        return shape

    def add(self, shape, kind, color=None, *, honor_parking=True, follow_facets=False):
        clipped = shape.intersection(self.bounds).difference(self.clearance)
        if honor_parking:
            clipped = clipped.difference(self.parking)
        enrollment = {'meadow': 'turf', 'residential lawn': 'turf', 'mown lawn': 'turf',
                      'residential bed': 'garden'}.get(kind, kind)
        if enrollment in {'turf', 'garden'} and clipped.area >= .065:
            clipped = self.register_landscape(clipped, enrollment)
        if clipped.area >= .065:
            self.surfaces.append((clipped, kind, color))
            if follow_facets:
                self.faceted.add(clipped)
        return clipped

    def planting(self, area, seed, *, minimum=3.5, maximum=25):
        rng = random.Random(seed)
        for patch in area_parts(area):
            if patch.area < 1.6:
                continue
            west, north, east, south = patch.bounds
            count = min(maximum, int(patch.area / minimum))
            radius = rng.uniform(.38, .58)
            usable = patch.buffer(-radius * 1.15)
            if count < 1 or usable.is_empty:
                continue
            if usable.bounds:
                west, north, east, south = usable.bounds
            installed = []
            for _ in range(count * 7):
                x, z = rng.uniform(west, east), rng.uniform(north, south)
                if not usable.covers(Point(x, z)) or any(math.hypot(x - a, z - b) < radius * 2.2 for a, b in installed):
                    continue
                height = rng.uniform(.27, .57)
                self.plants.append((x, z, rng.uniform(.62, 1.0) * radius, height,
                                    rng.choice(LANDSCAPE_COLORS), rng.getrandbits(32)))
                installed.append((x, z))
                if len(installed) >= count:
                    break


def painted_stalls(plan, parking, axis, rng):
    for line in [axis] if axis.geom_type == 'LineString' else axis.geoms:
        if line.geom_type != 'LineString' or line.length < 12:
            continue
        for side in (-1, 1):
            for offset in np.arange(4, line.length - 2.5, 2.72):
                a = line.interpolate(offset)
                b = line.interpolate(min(offset + .35, line.length))
                dx, dz = b.x - a.x, b.y - a.y
                length = math.hypot(dx, dz)
                if length < .1:
                    continue
                nx, nz = -dz / length * side, dx / length * side
                start = (a.x + nx * 3.4, a.y + nz * 3.4)
                end = (a.x + nx * 8.9, a.y + nz * 8.9)
                bar = buffered_line(start, end, .058 if rng.random() > .25 else .045)
                if parking.covers(bar):
                    plan.add(bar, 'paint', honor_parking=False)


def mapped_parking(plan, mapped, aisles):
    for identifier, lot in mapped:
        # Existing traffic/sidewalks remain exactly as the archive baked them.
        prepared = plan.add(lot.buffer(-.34), 'asphalt', honor_parking=False)
        if prepared.area < 55:
            continue
        rng = random.Random(identifier)
        nearby_aisles = [line.intersection(lot.buffer(.5)) for line in aisles if lot.distance(line) < 1.1]
        if nearby_aisles:
            for lane in nearby_aisles:
                if not lane.is_empty:
                    painted_stalls(plan, prepared, lane, rng)
        elif lot.area > 480:
            # Choose the longest lot axis for a single worn stripe run along its edge.
            outside = max(area_parts(lot), key=lambda part: part.area).exterior
            points = list(outside.coords)
            a, b = max(zip(points, points[1:]), key=lambda edge: math.dist(*edge))
            baseline = LineString([a, b])
            if baseline.length >= 20:
                for side in [-1, 1]:
                    axis = baseline.offset_curve(side * 9, quad_segs=3)
                    if not axis.is_empty:
                        painted_stalls(plan, prepared, axis, rng)
        # Surface scuff patches use tones close to the lot rather than new decals.
        for part in area_parts(prepared):
            if part.area < 120:
                continue
            west, north, east, south = part.bounds
            for _ in range(min(12, int(part.area / 125))):
                x, z = rng.uniform(west, east), rng.uniform(north, south)
                shade = rng.choice(('#575957', '#60605a', '#6d6b62'))
                patch = Point(x, z).buffer(rng.uniform(.5, 1.35), quad_segs=3)
                if part.covers(patch):
                    # Asphalt relief shares the same geometry clearance and sits on a higher paint layer.
                    plan.add(patch, 'paint', shade, honor_parking=False)


def market_verges(plan, paths):
    for route in paths:
        if route.is_empty or route.length < 9:
            continue
        outer = route.buffer(6.9, quad_segs=4)
        inner = route.buffer(1.45, quad_segs=4)
        plan.add(outer.difference(inner), 'turf', '#75834f')
        for direction in (-1, 1):
            for spacing in (3.2,):
                edge = route.offset_curve(direction * spacing, quad_segs=3)
                if edge.is_empty:
                    continue
                plan.add(edge.buffer(.28, quad_segs=3), 'edge', '#a79c78')
                for number, part in enumerate([edge] if edge.geom_type == 'LineString' else list(edge.geoms)):
                    for interval in np.arange(5, part.length - 3, 12):
                        a, b = part.interpolate(interval - 3.7), part.interpolate(interval + 3.7)
                        bed = LineString([a, b]).buffer(1.1, quad_segs=3)
                        area = plan.add(bed, 'garden', '#655440')
                        plan.planting(area, int(interval * 717) + number * 24791 + direction, minimum=2.8)
        seats = route.buffer(2.4, quad_segs=4).difference(inner)
        plan.add(seats, 'gravel', '#a49980')


def market_meadow(plan, ways):
    if not MARKET_MEADOW_WAYS <= ways.keys():
        raise ValueError('Bundled 8th Street field-side paths are incomplete')
    # Connect the paths bounding the existing open field. The northwestern seam
    # marks the transition to the old Greenway embankment, not a parcel claim.
    north = ways[164555780].intersection(box(1446, -290, 1642, -180)).simplify(1.4)
    east = ways[164555807].intersection(box(1605, -207, 1650, -2.2)).simplify(.9)
    south = ways[1349647546].simplify(.75)
    west = ways[896775994].intersection(box(1437, -197, 1451, -6)).simplify(.85)
    outline = Polygon([*reversed(north.coords), *east.coords, *south.coords, *west.coords])
    if not outline.is_valid:
        outline = make_valid(outline)
    inside = outline.buffer(-2.7).simplify(.6)
    verge_features = (
        (ways[1349647542], 12.0, 2.8, '#78844e'),
        (ways[896775977], 9.4, 3.6, '#7e8752'),
        (north, 14.0, 3.0, '#7c8651'),
        (east, 9.6, 2.4, '#778650'),
        (south, 7.8, 2.5, '#7e8853'),
    )
    for line, width, protected_path, tint in verge_features:
        shoulder = line.buffer(width, quad_segs=3).difference(line.buffer(protected_path, quad_segs=3))
        plan.add(shoulder.intersection(inside), 'meadow', tint)
    plan.add(inside, 'meadow')


def yard(plan, row, footprint, roads, road_index):
    kind = row['kind']
    seed = finite_key(row['key'])
    rng = random.Random(seed)
    front = Point(row['door'][0], row['door'][2])
    if footprint.area > 3_000 or kind == 'home' and seed % 3 == 0:
        return
    close = road_index.query(front.buffer(38), predicate='intersects')
    options = [roads[index] for index in close if roads[index][2] not in {'motorway', 'trunk', 'motorway_link'}]
    if not options:
        return
    line, width, _ = min(options, key=lambda value: front.distance(value[0]))
    curb = nearest_points(front, line)[1]
    remaining = front.distance(curb) - width / 2
    if not 3.5 <= remaining <= (29 if kind == 'home' else 34):
        return
    dx, dz = curb.x - front.x, curb.y - front.y
    length = math.hypot(dx, dz)
    ux, uz = dx / length, dz / length
    nx, nz = -uz, ux
    yard_width = min(19, max(7.8, math.sqrt(footprint.area) * 1.05))
    working_depth = min(21.0, remaining + .65)

    def xy(forward, side):
        return front.x + ux * forward + nx * side, front.y + uz * forward + nz * side

    forecourt = Polygon([xy(-2.3, -yard_width * .55), xy(-2.3, yard_width * .55),
                         xy(working_depth, yard_width * .55), xy(working_depth, -yard_width * .55)])
    trim = footprint.buffer(rng.uniform(2.8, 5.65), quad_segs=3)
    visible = plan.add(trim.union(forecourt), 'turf', rng.choice(TURFS))
    if visible.area < 6:
        return

    if kind == 'home':
        side = 1 if seed & 1 else -1
        lateral = max(2.65, min(4.45, yard_width * .25)) * side
        # A short side approach stays beside the true footprint and leaves the exported doorway open.
        if remaining > 5 and seed % 4 != 3:
            drive = buffered_line(xy(-3.2, lateral), xy(remaining - .39, lateral), rng.uniform(1.21, 1.58))
            plan.add(drive, 'concrete' if seed % 5 < 3 else 'gravel')
        for d in (-1, 1):
            bed = buffered_line(xy(1.15, d * 3.0), xy(1.15, d * (yard_width * .5)), .72)
            prepared = plan.add(bed, 'garden')
            plan.planting(prepared, seed ^ (d + 5), minimum=1.55, maximum=5)
        if remaining > 12 and seed % 4 == 1:
            # Soft planting edge in the back half of the yard, clear of walking and driving.
            hedge = buffered_line(xy(6.5, -side * yard_width * .53),
                                  xy(min(13.0, remaining - 1.9), -side * yard_width * .53), .58)
            prepared = plan.add(hedge, 'garden')
            plan.planting(prepared, seed + 17331, minimum=1.55, maximum=6)
    else:
        # Shops and worksites get distinct hardscape pockets and small planting islands.
        forecourt_edge = min(working_depth, 11.0)
        terrace = Polygon([xy(.48, -yard_width * .51), xy(.48, yard_width * .51),
                           xy(forecourt_edge, yard_width * .51), xy(forecourt_edge, -yard_width * .51)])
        plan.add(terrace, 'concrete' if kind in {'shop', 'cafe'} else 'gravel')
        for d in (-1, 1):
            bed = buffered_line(xy(1.8, d * yard_width * .41),
                                xy(forecourt_edge - .9, d * yard_width * .41), .67)
            prepared = plan.add(bed, 'garden', '#62503c')
            plan.planting(prepared, seed ^ (d + 35), minimum=1.8, maximum=10)
        if seed % 3 == 0:
            plan.add(buffered_line(xy(forecourt_edge, -yard_width * .51),
                                   xy(forecourt_edge, yard_width * .51), .12), 'edge')


def plan_tile(manifest, tile, nearby, buildings, building_tree, parking, parking_tree, aisles, paths, sensitive, meadow_ways):
    bounds = tile_rectangle(manifest, tile)
    widened = bounds.buffer(54, quad_segs=2)
    building_rows = local_rows(buildings, building_tree, widened)
    mapped = local_rows(parking, parking_tree, bounds)
    commercial_paths = [line for line in paths if line.intersects(bounds)]
    if not building_rows and not mapped and not commercial_paths:
        return None
    road_rows, protected = [], []
    for adjacent in nearby:
        roads, reserved = navigable_geometry(adjacent['data'])
        road_rows.extend(roads)
        protected.extend(reserved)
    if not road_rows and not mapped and not commercial_paths:
        return None
    road_rows = [row for row in road_rows if row[0].intersects(widened)]
    protected = [value for value in protected if value.intersects(bounds)]
    protected.extend(preserved_paving(tile))
    protected.extend(footprint.buffer(.57, quad_segs=2) for _, footprint in building_rows if footprint.intersects(bounds))
    protected.extend(value.intersection(bounds) for value in sensitive if value.intersects(bounds))
    clearance = union_all(protected)
    mapped_area = union_all([lot for _, lot in mapped])
    plan = ParcelPlan(clearance, bounds.buffer(-.035, join_style='mitre'), mapped_area)
    mapped_parking(plan, mapped, [line for line in aisles if line.intersects(widened)])
    market_verges(plan, commercial_paths)
    planned_yards = set()
    if tile['id'] == '0_-1':
        planned_yards.update(promenade_block(plan, building_rows, meadow_ways))
    if tile['id'] == '1_0':
        # Keep the orthophoto-aligned bare pads separate from the surrounding
        # modeled meadow. The mapped lanes and paths stay reserved on both.
        plan.clearance = clearance.union(NORTH_YARDS).union(north_yard_access(meadow_ways))
        planned_yards = eighth_street_blocks(plan, building_rows, road_rows, meadow_ways, mapped)
        market_meadow(plan, meadow_ways)
    if tile['id'] in {'-1_-1', '-2_-1'}:
        planned_yards.update(residential_blocks(plan, building_rows, road_rows, PRESERVED_GARDEN_FRONTAGES))
    road_index = STRtree([line for line, _, _ in road_rows])
    for row, footprint in building_rows:
        if (row['kind'] not in DESIGNED_KINDS or row['layer'] in EXCLUDED_LAYERS
                or row['key'] in PRESERVED_GARDEN_FRONTAGES
                or row['key'] in planned_yards
                or not footprint.intersects(bounds.buffer(32, quad_segs=2))):
            continue
        yard(plan, row, footprint, road_rows, road_index)
    if tile['id'] == '1_0':
        plan.clearance = clearance
        j_street_sites(plan, meadow_ways)
    crystal_blocks(plan, tile['id'], building_rows, road_rows, meadow_ways)
    aerial_ground(plan, tile['id'], mapped)
    return plan


def aggregate_normal():
    rng = np.random.default_rng(196676)
    fine = rng.random((64, 64))
    # Wrapping the samples preserves a clean mipmapped edge without an image source.
    coarse = (fine + np.roll(fine, 1, axis=0) + np.roll(fine, 1, axis=1)) / 3
    height = fine * .56 + coarse * .44
    dx = np.roll(height, 1, axis=1) - np.roll(height, -1, axis=1)
    dz = np.roll(height, 1, axis=0) - np.roll(height, -1, axis=0)
    vectors = np.dstack((dx * .58, dz * .58, np.ones_like(dx)))
    vectors /= np.linalg.norm(vectors, axis=2)[:, :, None]
    pixels = np.rint(vectors * 127.5 + 127.5).astype('u1')
    encoded = io.BytesIO()
    Image.fromarray(pixels).save(encoded, format='PNG', optimize=True)
    return encoded.getvalue()


def bake(args):
    manifest = read_json(REPLICA / 'manifest.json')
    if manifest['id'] != REPLICA_RELEASE:
        raise ValueError(f'Expected replica release {REPLICA_RELEASE}')
    tiles = {tile['id']: tile for tile in manifest['tiles']}
    requested = sorted(tiles.keys() if args.tiles is None else args.tiles.split(','))
    if unexpected := set(requested) - tiles.keys():
        raise ValueError(f'Unknown tiles: {sorted(unexpected)}')
    buildings = footprint_data(args.replica_source)
    building_tree = STRtree([shape for _, shape in buildings])
    parking, aisles, paths, sensitive, meadow_ways = osm_data()
    parking_tree = STRtree([shape for _, shape in parking])
    sensitive.extend(protected_points(manifest))
    args.output.mkdir(parents=True, exist_ok=True)
    index = {'version': 1, 'tiles': {}}
    counts = Counter()
    pending = {}
    index_path = args.output / 'index.json'

    def compress_pending():
        if not pending:
            return
        index_path.write_text(json.dumps({'version': 1, 'tiles': pending}, separators=(',', ':')) + '\n')
        subprocess.run(['node', str(ROOT / 'tools/compress-replica-parcels.mjs'), str(args.output)], check=True)
        index['tiles'].update(read_json(index_path)['tiles'])
        pending.clear()

    normal_map = aggregate_normal()
    for key in requested:
        tile = tiles[key]
        if 'terrain' not in tile['ranges']:
            continue
        nearby = [tiles[identifier] for i in range(tile['i'] - 1, tile['i'] + 2)
                  for j in range(tile['j'] - 1, tile['j'] + 2)
                  if (identifier := f'{i}_{j}') in tiles]
        plan = plan_tile(manifest, tile, nearby, buildings, building_tree, parking, parking_tree, aisles, paths, sensitive, meadow_ways)
        if plan is None or not plan.surfaces:
            continue
        ground = Terrain(tile)
        files = {}
        for lod, suffix in [('near', ''), ('far', '.far')]:
            mesh = Mesh(ground, lod == 'far')
            for shape, kind, color in plan.surfaces:
                mesh.surface(shape, kind, color, follow_facets=shape in plan.faceted)
            for x, z, radius, height, color, seed in plan.plants:
                mesh.shrub(x, z, radius, height, color, random.Random(seed))
            if not mesh.indices:
                continue
            payload = mesh.glb(normal_map)
            path = args.output / f'{key}{suffix}.glb'
            path.write_bytes(payload)
            files[lod] = {'bytes': len(payload), 'sha256': hashlib.sha256(payload).hexdigest()}
            counts[lod] += len(mesh.indices) // 3
        if files:
            pending[key] = files
            sizes = " ".join(f"{lod}={stats['bytes']:,}" for lod, stats in files.items())
            print(f"{key} {sizes}", flush=True)
        if len(pending) >= 8:
            compress_pending()
    compress_pending()
    index_path.write_text(json.dumps(index, separators=(',', ':')) + '\n')
    print(f'{len(index["tiles"])} occupied tiles, {counts["near"]:,} near / {counts["far"]:,} far triangles')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--replica-source', type=Path, required=True)
    parser.add_argument('--tiles', help='Comma-separated tile ids for an isolated pilot output')
    parser.add_argument('--output', type=Path, default=REPLICA / 'parcels')
    bake(parser.parse_args())
