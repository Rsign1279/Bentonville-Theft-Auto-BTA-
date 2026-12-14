#!/usr/bin/env python3
"""Reuse the verified local package's higher-resolution terrain images on far tiles."""
import argparse
import hashlib
import json
from pathlib import Path
import re
import struct


def glb(path, digest):
    raw = path.read_bytes()
    if hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError(f'Package digest mismatch for {path.name}')
    magic, version, total, json_length, json_kind = struct.unpack_from('<4sIIII', raw)
    if (magic, version, total, json_kind) != (b'glTF', 2, len(raw), 0x4E4F534A):
        raise ValueError(f'Unsupported GLB header in {path.name}')
    payload = memoryview(raw)
    json_end = 20 + json_length
    bin_length, bin_kind = struct.unpack_from('<II', payload, json_end)
    if bin_kind != 0x004E4942 or json_end + 8 + bin_length != total:
        raise ValueError(f'Unsupported binary chunk in {path.name}')
    return json.loads(raw[20:json_end]), payload[json_end + 8:]


def buffer_view(document, payload, index):
    view = document['bufferViews'][index]
    if view.get('buffer', 0) != 0:
        raise ValueError('Expected terrain data inside the verified GLB')
    start = view.get('byteOffset', 0)
    return payload[start:start + view['byteLength']]


def terrain(document, payload):
    nodes = [node for node in document['nodes'] if node.get('extras', {}).get('group') == 'terrain']
    if len(nodes) != 1:
        return None
    node = nodes[0]
    primitives = document['meshes'][node['mesh']]['primitives']
    if len(primitives) != 1:
        return None
    primitive = primitives[0]
    color = document['materials'][primitive['material']].get('pbrMetallicRoughness', {}).get('baseColorTexture')
    if not color or color.get('texCoord', 0) != 0 or color.get('extensions'):
        return None
    image = document['images'][document['textures'][color['index']]['source']]
    if 'bufferView' not in image or image['mimeType'] not in ('image/jpeg', 'image/png'):
        return None
    parity = [node.get(key) for key in ('name', 'matrix', 'translation', 'rotation', 'scale')]
    for attr in ('POSITION', 'TEXCOORD_0'):
        accessor = document['accessors'][primitive['attributes'][attr]]
        parity.extend([accessor.get(key) for key in ('type', 'componentType', 'normalized', 'count', 'byteOffset')])
        parity.append(buffer_view(document, payload, accessor['bufferView']))
    return parity, image['mimeType'], buffer_view(document, payload, image['bufferView'])


def extract(package):
    manifest = json.loads((package / 'manifest.json').read_text())
    if manifest.get('schema') != 'bentonville-stream/1':
        raise ValueError('Stage a verified Bentonville replica package before extracting orthos')
    output = package / 'ortho-detail'
    output.mkdir(exist_ok=True)
    images = {}
    for tile in manifest['tiles']:
        tile_id = tile['id']
        if not re.fullmatch(r'-?\d+_-?\d+', tile_id):
            raise ValueError(f'Invalid tile identifier: {tile_id}')
        paths = {lod: (package / tile[lod]).resolve() for lod in ('near', 'far')}
        if any(not path.is_relative_to(package) for path in paths.values()):
            raise ValueError(f'Tile path escapes the staged package: {tile_id}')
        near = terrain(*glb(paths['near'], tile['sha256']['near']))
        far = terrain(*glb(paths['far'], tile['sha256']['far']))
        if not near or not far or near[0] != far[0] or len(near[2]) <= len(far[2]):
            continue
        mime, image = near[1:]
        filename = tile_id + ('.jpg' if mime == 'image/jpeg' else '.png')
        target = output / filename
        pending = target.with_suffix(target.suffix + '.tmp')
        pending.write_bytes(image)
        pending.replace(target)
        images[tile_id] = {'file': filename, 'bytes': len(image), 'sha256': hashlib.sha256(image).hexdigest()}
    payload = {'format': 'bta-replica-ortho-detail-1', 'release': manifest['id'], 'images': images}
    path = output / 'index.json'
    pending = path.with_suffix('.json.tmp')
    pending.write_text(json.dumps(payload, separators=(',', ':'))+'\n')
    pending.replace(path)
    print(f'Staged {len(images)} UV-matched local NAIP textures ({sum(image["bytes"] for image in images.values()):,} bytes)')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--package', type=Path, default=Path('public/replica/v1'))
    extract(parser.parse_args().package.resolve())
