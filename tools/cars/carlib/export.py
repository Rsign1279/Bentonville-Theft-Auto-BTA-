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


def cosine_strata(rays, seed=7):
    """Stratified (u1, u2) sample pairs: an nu x nv grid with one jittered sample per cell.

    nu is the largest divisor of `rays` not above sqrt(rays), so 96 rays are 8 x 12 and 16 are 4 x 4."""
    nu = max(1, int(np.sqrt(rays)))
    while rays % nu:
        nu -= 1
    nv = rays // nu
    rng = np.random.default_rng(seed)
    i, j = np.meshgrid(np.arange(nu), np.arange(nv), indexing='ij')
    u1 = (i.ravel() + rng.random(rays)) / nu
    u2 = (j.ravel() + rng.random(rays)) / nv
    return u1, u2


def corner_ao(part, bvh, rays=96, dist=.8, seed=7):
    """Cosine-weighted hemisphere occlusion per unique (vertex, normal) corner.

    The rays are stratified over the hemisphere (cosine-mapped grid cells) and every corner gets its own
    Cranley-Patterson rotation of that pattern (a random shift of both strata coordinates, which also
    spins it about the normal), so neighbouring vertices do not share the same few directions and the
    remaining error is fine-grained noise that smooth_ao() removes, not banding."""
    cn = corner_normals(part).reshape(-1, 3)
    cp = part.v[part.t].reshape(-1, 3)
    key = np.concatenate([np.round(cp / 1e-5), np.round(cn * 100)], 1).astype(np.int64)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    K = len(first)
    u1, u2 = cosine_strata(rays, seed)
    rot = np.random.default_rng(seed + 1).random((K, 2))
    U1 = (u1[None, :] + rot[:, :1]) % 1.0
    U2 = (u2[None, :] + rot[:, 1:]) % 1.0
    r = np.sqrt(U1); phi = 2 * np.pi * U2
    lx, ly, lz = r * np.cos(phi), r * np.sin(phi), np.sqrt(np.maximum(1 - U1, 0))
    n = cn[first] / (np.linalg.norm(cn[first], axis=1, keepdims=True) + 1e-12)
    bad = ~np.isfinite(n).all(1) | (np.linalg.norm(n, axis=1) < .5)
    n[bad] = (0, 1.0, 0)
    a = np.where((np.abs(n[:, 0]) < .9)[:, None], np.array([1.0, 0, 0]), np.array([0, 1.0, 0]))
    t = np.cross(n, a); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(n, t)
    dirs = lx[..., None] * t[:, None] + ly[..., None] * b[:, None] + lz[..., None] * n[:, None]  # (K, rays, 3)
    orig = cp[first] + n * .004
    ao = np.ones(K)
    cast = bvh.ray_cast
    for k in range(K):
        o = tuple(orig[k]); hit = 0.0
        for dv in dirs[k].tolist():
            loc, _, _, d = cast(o, dv, dist)
            if loc is not None:
                hit += 1 - (d / dist) ** 2 * .5
        ao[k] = 1 - hit / rays
    return np.clip(ao[inv.ravel()], 0, 1)


def smooth_ao(ao, normal, style, tris, passes=2, max_angle=25.0, max_step=.05):
    """Average AO over edge neighbours of the same style whose normals are within max_angle degrees.

    ao, normal, style: per welded vertex; tris: (F, 3) welded vertex ids. Each pass replaces a value by the
    mean of itself and its qualifying neighbours. A neighbour whose AO differs by more than max_step is left
    out (ray noise at 96 rays is a few hundredths; a larger step is mostly real: a panel running under the
    greenhouse base or into an arch, a door card behind the sill), so a crease (arch lip, sill, pillar
    edge) keeps its own values, dark wells stay dark and hidden faces do not smudge visible ones."""
    e = np.concatenate([tris[:, [0, 1]], tris[:, [1, 2]], tris[:, [2, 0]]])
    e = np.unique(np.sort(e, 1), axis=0)
    e = e[e[:, 0] != e[:, 1]]
    ok = (style[e[:, 0]] == style[e[:, 1]]) & \
        ((normal[e[:, 0]] * normal[e[:, 1]]).sum(1) >= np.cos(np.radians(max_angle)))
    a0, b0 = e[ok, 0], e[ok, 1]
    for _ in range(passes):
        near = np.abs(ao[a0] - ao[b0]) <= max_step
        a, b = a0[near], b0[near]
        cnt = np.ones(len(ao)); np.add.at(cnt, a, 1); np.add.at(cnt, b, 1)
        s = ao.copy(); np.add.at(s, a, ao[b]); np.add.at(s, b, ao[a])
        ao = s / cnt
    return ao


def occluder_bvh(parts):
    from mathutils.bvhtree import BVHTree
    vs, ts, base = [], [], 0
    for p in parts:
        vs.append(p.v); ts.append(p.t + base); base += len(p.v)
    v = np.concatenate(vs); t = np.concatenate(ts)
    return BVHTree.FromPolygons(v.tolist(), t.tolist(), epsilon=0.0)


def bake(part, bvh=None, door_code=1, rays=96, smooth=2):
    """Unweld to corners, attach attributes, weld identical corners. Returns dict of arrays.

    AO is traced per corner, averaged per welded vertex, smoothed (smooth_ao, `smooth` passes) and only
    then quantised to 8 bits, so the weld key sees fewer distinct AO bytes. `corner_ao` (per input corner,
    the quantised value) is for preview renders; write_glb ignores it."""
    F = len(part.t)
    cp = part.v[part.t].reshape(-1, 3)
    cn = corner_normals(part).reshape(-1, 3)
    cn /= np.linalg.norm(cn, axis=1, keepdims=True) + 1e-12
    style = np.repeat(part.style, 3)
    door = np.repeat((part.door == door_code).astype(np.int64), 3)
    base = np.concatenate([np.round(cp / 1e-5), np.round(cn * 2000), style[:, None], door[:, None]], 1).astype(np.int64)
    if bvh is not None:
        ao = corner_ao(part, bvh, rays)
        _, g0, ginv = np.unique(base, axis=0, return_index=True, return_inverse=True)
        ginv = ginv.ravel()
        ag = np.bincount(ginv, ao, len(g0)) / np.bincount(ginv, minlength=len(g0))
        if smooth:
            ag = smooth_ao(ag, cn[g0], style[g0], ginv.reshape(-1, 3), passes=smooth)
        ao = ag[ginv]
    else:
        ao = np.ones(F * 3)
    ao8 = np.round(np.clip(ao, 0, 1) * 255).astype(np.int64)
    key = np.concatenate([base, ao8[:, None]], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.ravel()
    col = np.stack([style[first], door[first] * 255, ao8[first], np.full(len(first), 255)], 1).astype(np.uint8)
    return dict(position=cp[first].astype(np.float32), normal=cn[first].astype(np.float32), color=col,
                index=inv.reshape(-1, 3).astype(np.uint32), corner_ao=ao8 / 255.0)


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
