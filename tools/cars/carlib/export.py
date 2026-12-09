"""Bake per-vertex attributes and write plain (uncompressed) glTF binaries.

Vertex layout written for every body, glass and wheel mesh:
  POSITION  float32 vec3, metres, vehicle space (+x left, +y up, +z forward)
  NORMAL    float32 vec3
  COLOR_0   uint8 normalized vec4:
              R = surface style id / 255 (decode: round(R * 255), table in manifest.styles)
              G = driver-door weight (1 on the driver door, its glass, mirror and handle)
              B = baked ambient occlusion (1 open, 0 fully occluded)
              A = 1 (reserved)
tools/cars/postprocess.mjs then quantizes and meshopt-compresses these files.
"""
import json, struct
import numpy as np
from .mesh import corner_normals


def corner_ao(part, bvh, rays=32, dist=.8, seed=7):
    """Cosine-weighted hemisphere occlusion per unique (vertex, normal) corner."""
    from mathutils import Vector
    cn = corner_normals(part).reshape(-1, 3)
    cp = part.v[part.t].reshape(-1, 3)
    key = np.concatenate([np.round(cp / 1e-5), np.round(cn * 100)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    rng = np.random.default_rng(seed)
    u1 = rng.random(rays); u2 = rng.random(rays)
    r = np.sqrt(u1); phi = 2 * np.pi * u2
    local = np.stack([r * np.cos(phi), r * np.sin(phi), np.sqrt(1 - u1)], 1)
    ao = np.ones(len(first))
    for k, i in enumerate(first):
        n = cn[i] / (np.linalg.norm(cn[i]) + 1e-12)
        if not np.isfinite(n).all() or np.linalg.norm(n) < .5:
            n = np.array([0, 1.0, 0])
        a = np.array([1.0, 0, 0]) if abs(n[0]) < .9 else np.array([0, 1.0, 0])
        t = np.cross(n, a); t /= np.linalg.norm(t); b = np.cross(n, t)
        dirs = local[:, :1] * t + local[:, 1:2] * b + local[:, 2:3] * n
        o = Vector(cp[i] + n * .004)
        hit = 0
        for dv in dirs:
            loc, _, _, d = bvh.ray_cast(o, Vector(dv), dist)
            if loc is not None:
                hit += 1 - (d / dist) ** 2 * .5
        ao[k] = 1 - hit / rays
    return np.clip(ao[inv.ravel()], 0, 1)


def occluder_bvh(parts):
    from mathutils.bvhtree import BVHTree
    vs, ts, base = [], [], 0
    for p in parts:
        vs.append(p.v); ts.append(p.t + base); base += len(p.v)
    v = np.concatenate(vs); t = np.concatenate(ts)
    return BVHTree.FromPolygons(v.tolist(), t.tolist(), epsilon=0.0)


def bake(part, bvh=None, door_code=1, rays=32):
    """Unweld to corners, attach attributes, weld identical corners. Returns dict of arrays."""
    F = len(part.t)
    cp = part.v[part.t].reshape(-1, 3)
    cn = corner_normals(part).reshape(-1, 3)
    cn /= np.linalg.norm(cn, axis=1, keepdims=True) + 1e-12
    style = np.repeat(part.style, 3)
    door = np.repeat((part.door == door_code).astype(np.int64), 3)
    ao = corner_ao(part, bvh, rays) if bvh is not None else np.ones(F * 3)
    ao8 = np.round(ao * 255).astype(np.int64)
    key = np.concatenate([np.round(cp / 1e-5), np.round(cn * 2000), style[:, None], door[:, None], ao8[:, None]], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    col = np.stack([style[first], door[first] * 255, ao8[first], np.full(len(first), 255)], 1).astype(np.uint8)
    return dict(position=cp[first].astype(np.float32), normal=cn[first].astype(np.float32), color=col,
                index=inv.reshape(-1, 3).astype(np.uint32))


def write_glb(path, meshes, extras=None):
    """meshes: list of (node_name, baked dict, material_name). One node and mesh each."""
    blob = bytearray(); views = []; accessors = []
    def add_view(data, target):
        while len(blob) % 4:
            blob.append(0)
        off = len(blob); blob.extend(data)
        views.append(dict(buffer=0, byteOffset=off, byteLength=len(data), target=target))
        return len(views) - 1
    def add_acc(arr, ctype, typ, target, normalized=False, minmax=False):
        v = add_view(arr.tobytes(), target)
        a = dict(bufferView=v, componentType=ctype, count=int(arr.shape[0]), type=typ)
        if normalized:
            a['normalized'] = True
        if minmax:
            a['min'] = [float(x) for x in arr.min(0)]; a['max'] = [float(x) for x in arr.max(0)]
        accessors.append(a)
        return len(accessors) - 1
    mats = {}; gl_meshes = []; nodes = []
    for name, b, mat in meshes:
        if mat not in mats:
            glass = mat.startswith('glass')
            mats[mat] = dict(name=mat, pbrMetallicRoughness=dict(baseColorFactor=[.05, .06, .07, .6] if glass else [.8, .8, .8, 1],
                                                                 metallicFactor=0.0, roughnessFactor=.1 if glass else .5))
            if glass:
                mats[mat]['alphaMode'] = 'BLEND'
        pos = add_acc(b['position'], 5126, 'VEC3', 34962, minmax=True)
        nrm = add_acc(b['normal'], 5126, 'VEC3', 34962)
        col = add_acc(b['color'], 5121, 'VEC4', 34962, normalized=True)
        idx = b['index'].ravel()
        if idx.max() < 65536:
            ia = add_acc(idx.astype(np.uint16).reshape(-1, 1), 5123, 'SCALAR', 34963)
        else:
            ia = add_acc(idx.reshape(-1, 1), 5125, 'SCALAR', 34963)
        mi = list(mats).index(mat)
        gl_meshes.append(dict(name=name, primitives=[dict(attributes=dict(POSITION=pos, NORMAL=nrm, COLOR_0=col), indices=ia, material=mi)]))
        nodes.append(dict(name=name, mesh=len(gl_meshes) - 1))
    while len(blob) % 4:
        blob.append(0)
    gltf = dict(asset=dict(version='2.0', generator='tools/cars/build_cars.py (Blender bpy + numpy)', copyright='CC0-1.0'),
                scene=0, scenes=[dict(nodes=list(range(len(nodes))))], nodes=nodes, meshes=gl_meshes,
                materials=list(mats.values()), accessors=accessors, bufferViews=views, buffers=[dict(byteLength=len(blob))])
    if extras:
        gltf['asset']['extras'] = extras
    js = json.dumps(gltf, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    out = bytearray(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(blob)))
    out += struct.pack('<II', len(js), 0x4E4F534A) + js
    out += struct.pack('<II', len(blob), 0x004E4942) + bytes(blob)
    with open(path, 'wb') as f:
        f.write(out)
    return len(out)
