"""Face bake, step 2 (Blender, headless Cycles): per-texel face masks in the shared atlas, averaged over the 12 bodies.

Run after extract.mjs:  /root/bvenv/bin/python tools/characters/faces/bake_faces.py [--samples N]

For every LOD0 body (rest pose, built with from_pydata from extract.mjs's dump) it bakes, into 2048 atlas space:
  - head island (skin region, island of the top of the head): ambient occlusion at 0.05 m and 0.25 m with
    only skin and eyes as occluders (hair cards, brows, lashes and clothing differ per body and are cut-outs);
  - the same island, selected-to-active from the brow and lash cards: the cards' atlas coverage (alpha), so
    the skin under them carries the brows and lash line once the cards minify away;
  - the eyeballs (sclera pieces): world position per texel, turned here into the direction from the eyeball
    centre (up component and angle from the iris axis) for the lid shadow and the limbal ring.
Bodies share the head UVs (asserted: island coverage IoU >= 0.97), so the masks are averaged per texel.
Output: out/masks.bin (float32 planes, atlas orientation: row 0 = top, v down) + out/masks.json (layout).
"""
import json
import math
import os
import sys
import time

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
SIZE = 2048
SAMPLES = 16
for i, a in enumerate(sys.argv):
    if a == '--samples':
        SAMPLES = int(sys.argv[i + 1])

# Atlas pieces (2k pixels, x0, y0, x1, y1) of the shared face parts; checked against the UVs below.
BROW_RECT = (1750, 1785, 1930, 1875)
LASH_RECT = (1900, 1530, 2020, 1645)


def load(entry):
    b = open(os.path.join(OUT, entry['file']), 'rb').read()
    n, m = entry['vertices'], entry['indices']
    pos = np.frombuffer(b, np.float32, n * 3, 0).reshape(n, 3)
    nor = np.frombuffer(b, np.float32, n * 3, n * 12).reshape(n, 3)
    uv = np.frombuffer(b, np.float32, n * 2, n * 24).reshape(n, 2)
    region = np.frombuffer(b, np.uint8, n, n * 32)
    index = np.frombuffer(b[n * 33:], np.uint32, m).reshape(-1, 3)
    return pos, nor, uv, region, index


def components(n, tris):
    par = np.arange(n)

    def f(x):
        while par[x] != x:
            par[x] = par[par[x]]
            x = par[x]
        return x
    for t in tris:
        a = f(t[0])
        par[f(t[1])] = a
        par[f(t[2])] = a
    roots = np.array([f(t[0]) for t in tris]) if len(tris) else np.array([], int)
    return roots


def make_object(name, pos, uv, tris, material):
    used = np.unique(tris)
    remap = -np.ones(len(pos), np.int64)
    remap[used] = np.arange(len(used))
    t = remap[tris]
    me = bpy.data.meshes.new(name)
    # glTF (y up, z forward) -> Blender (z up, -y forward): x, -z, y
    p = pos[used]
    me.from_pydata([(float(x), float(-z), float(y)) for x, y, z in p], [], [tuple(map(int, f)) for f in t])
    me.update()
    layer = me.uv_layers.new(name='UVMap')
    loops = np.zeros(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', loops)
    u = uv[used][loops]
    flat = np.stack([u[:, 0], 1.0 - u[:, 1]], 1).astype(np.float32).ravel()
    layer.data.foreach_set('uv', flat)
    for poly in me.polygons:
        poly.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    if material:
        ob.data.materials.append(material)
    return ob


def image(name):
    img = bpy.data.images.new(name, SIZE, SIZE, alpha=True, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    img.generated_color = (0, 0, 0, 0)
    return img


def pixels(img):
    a = np.empty(SIZE * SIZE * 4, np.float32)
    img.pixels.foreach_get(a)
    return a.reshape(SIZE, SIZE, 4)[::-1].copy()  # atlas orientation (row 0 = top)


def target_node(mat, img):
    nt = mat.node_tree
    for n in nt.nodes:
        n.select = False
    node = nt.nodes.new('ShaderNodeTexImage')
    node.image = img
    node.select = True
    nt.nodes.active = node
    return node


def emission_material(name, build):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    em = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(em.outputs[0], out.inputs[0])
    nt.links.new(build(nt), em.inputs[0])
    return mat


def ao_rgb(nt):
    comb = nt.nodes.new('ShaderNodeCombineColor')
    for k, dist in enumerate((0.05, 0.25)):
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
        ao.samples = 32
        ao.inputs['Distance'].default_value = dist
        nt.links.new(ao.outputs['AO'], comb.inputs[k])
    comb.inputs[2].default_value = 1.0  # coverage
    return comb.outputs[0]


def card_rgb(atlas):
    def build(nt):
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = atlas
        tex.interpolation = 'Linear'
        uv = nt.nodes.new('ShaderNodeUVMap')
        uv.uv_map = 'UVMap'
        nt.links.new(uv.outputs[0], tex.inputs[0])
        # brow coverage in R, lash coverage in G: the card UV tells which (the lash piece lies above the brows in
        # the atlas; Blender v = 1 - atlas v)
        sep = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(uv.outputs[0], sep.inputs[0])
        lash = nt.nodes.new('ShaderNodeMath')
        lash.operation = 'GREATER_THAN'
        lash.inputs[1].default_value = 1.0 - (LASH_RECT[3] + BROW_RECT[1]) / 2 / SIZE
        nt.links.new(sep.outputs[1], lash.inputs[0])
        brow = nt.nodes.new('ShaderNodeMath')
        brow.operation = 'SUBTRACT'
        brow.inputs[0].default_value = 1.0
        nt.links.new(lash.outputs[0], brow.inputs[1])
        r = nt.nodes.new('ShaderNodeMath')
        r.operation = 'MULTIPLY'
        nt.links.new(tex.outputs['Alpha'], r.inputs[0])
        nt.links.new(brow.outputs[0], r.inputs[1])
        g = nt.nodes.new('ShaderNodeMath')
        g.operation = 'MULTIPLY'
        nt.links.new(tex.outputs['Alpha'], g.inputs[0])
        nt.links.new(lash.outputs[0], g.inputs[1])
        comb = nt.nodes.new('ShaderNodeCombineColor')
        nt.links.new(r.outputs[0], comb.inputs[0])
        nt.links.new(g.outputs[0], comb.inputs[1])
        comb.inputs[2].default_value = 1.0
        return comb.outputs[0]
    return build


def position_rgb(nt):
    geo = nt.nodes.new('ShaderNodeNewGeometry')
    return geo.outputs['Position']


def bake(active, selected=(), extrusion=0.0, ray=0.0):
    bpy.ops.object.select_all(action='DESELECT')
    for o in selected:
        o.select_set(True)
    active.select_set(True)
    bpy.context.view_layer.objects.active = active
    b = bpy.context.scene.render.bake
    b.use_selected_to_active = bool(selected)
    b.cage_extrusion = extrusion
    b.max_ray_distance = ray
    b.margin = 0
    b.use_clear = True
    bpy.ops.object.bake(type='EMIT')


def sphere_fit(p):
    a = np.c_[2 * p, np.ones(len(p))]
    f = (p ** 2).sum(1)
    c, *_ = np.linalg.lstsq(a, f, rcond=None)
    return c[:3]


def main():
    t0 = time.time()
    meta = json.load(open(os.path.join(OUT, 'meshes.json')))
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = False
    world = bpy.data.worlds.new('w')
    world.color = (0, 0, 0)
    sc.world = world
    atlas = bpy.data.images.load(os.path.join(OUT, 'pristine-atlas-2k.png'))
    atlas.colorspace_settings.name = 'Non-Color'
    atlas.alpha_mode = 'CHANNEL_PACKED'

    acc = {k: np.zeros((SIZE, SIZE), np.float64) for k in ('ao_s', 'ao_l', 'brow', 'lash', 'head_n', 'px', 'py', 'pz', 'eyed', 'eyey', 'eyex', 'lid', 'axis', 'eye_n')}
    eye_local, iris_boxes = [], None
    head_masks = []
    report = []
    for entry in meta['lod0']:
        for o in list(bpy.data.objects):
            bpy.data.objects.remove(o)
        pos, nor, uv, region, index = load(entry)
        reg = region[index[:, 0]]
        tri_px = uv[index].mean(1) * SIZE  # (t, 2) centroid in atlas px
        skin = np.where(reg == 0)[0]
        roots = components(len(pos), index[skin])
        top = skin[np.argmax(pos[index[skin]][:, :, 1].max(1))]
        head_root = roots[list(skin).index(top)]
        head_tris = index[skin[roots == head_root]]
        other_skin = index[skin[roots != head_root]]
        eye_tris = np.where(reg == 5)[0]
        cards = np.where((reg == 4) & (
            ((tri_px[:, 0] >= BROW_RECT[0]) & (tri_px[:, 0] <= BROW_RECT[2]) & (tri_px[:, 1] >= BROW_RECT[1]) & (tri_px[:, 1] <= BROW_RECT[3])) |
            ((tri_px[:, 0] >= LASH_RECT[0]) & (tri_px[:, 0] <= LASH_RECT[2]) & (tri_px[:, 1] >= LASH_RECT[1]) & (tri_px[:, 1] <= LASH_RECT[3]))))[0]
        if not len(cards):
            raise SystemExit(f"{entry['id']}: no brow / lash cards in the expected atlas pieces")
        # the cards sit on the face: within 6 cm of the head island's front
        hp = pos[np.unique(head_tris)]
        card_c = pos[index[cards]].mean(1)
        if np.abs(card_c[:, 0]).max() > 0.08 or (card_c[:, 2] < hp[:, 2].max() - 0.06).any():
            raise SystemExit(f"{entry['id']}: card triangles away from the face")

        m_ao = emission_material('ao', ao_rgb)
        m_card = emission_material('card', card_rgb(atlas))
        m_pos = emission_material('pos', position_rgb)
        head = make_object('head', pos, uv, head_tris, m_ao)
        make_object('occ', pos, uv, np.concatenate([other_skin, index[eye_tris]]), m_ao)
        img = image('ao')
        target_node(m_ao, img)
        bake(head)
        ao = pixels(img)
        # brows and lashes: rays from 8 mm out along the skin normal back through the cards
        card_ob = make_object('cards', pos, uv, index[cards], m_card)  # after the AO bake: cards are no occluders
        img2 = image('cards')
        for n in m_ao.node_tree.nodes:
            if n.type == 'TEX_IMAGE':
                n.image = img2
        bake(head, [card_ob], extrusion=0.008, ray=0.016)
        cd = pixels(img2)

        cov = ao[:, :, 2] > 0.5
        head_masks.append(cov)
        acc['ao_s'] += np.where(cov, ao[:, :, 0], 0)
        acc['ao_l'] += np.where(cov, ao[:, :, 1], 0)
        acc['brow'] += np.where(cov, cd[:, :, 0], 0)
        acc['lash'] += np.where(cov, cd[:, :, 1], 0)
        acc['head_n'] += cov

        # eyes: sclera texel positions -> direction from the eyeball centre
        e_roots = components(len(pos), index[eye_tris])
        groups = [eye_tris[e_roots == r] for r in np.unique(e_roots)]
        groups.sort(key=lambda g: -len(g))
        scleras, irises = groups[:2], groups[2:4]
        if len(irises) != 2:
            raise SystemExit(f"{entry['id']}: expected two eyeballs and two irises, got {[len(g) for g in groups]}")
        eyes = []
        for s in scleras:
            sp = pos[np.unique(index[s])]
            c = sphere_fit(sp.astype(np.float64))
            iris = min(irises, key=lambda g: np.linalg.norm(pos[index[g]].mean((0, 1)) - c))
            ip = pos[np.unique(index[iris])]
            ic = ip.mean(0)
            axis = (ic - c) / np.linalg.norm(ic - c)
            ang = max(math.acos(min(1.0, float(np.dot((p - c) / np.linalg.norm(p - c), axis)))) for p in ip)
            eyes.append((c, axis, ang, float(np.linalg.norm(sp - c, axis=1).mean())))
        eyes.sort(key=lambda e: e[0][0])
        sc_ob = make_object('sclera', pos, uv, np.concatenate([index[s] for s in scleras]), m_pos)
        img3 = image('pos')
        target_node(m_pos, img3)
        bake(sc_ob)
        P = pixels(img3)
        ecov = np.abs(P[:, :, :3]).sum(2) > 0.5
        # Blender (x, -z, y) back to glTF (x, y, z)
        G = np.stack([P[:, :, 0], P[:, :, 2], -P[:, :, 1]], 2).astype(np.float64)
        dists, ups, rels = [], [], []
        for (c, axis, ang, r) in eyes:
            d = G - c
            dist = np.linalg.norm(d, axis=2)
            dn = d / np.maximum(dist, 1e-9)[:, :, None]
            dists.append(dist)
            ups.append(dn[:, :, 1])
            rels.append(np.arccos(np.clip((dn * axis).sum(2), -1, 1)) / ang)  # 1 = iris rim
        near = dists[0] <= dists[1]
        lid = np.where(near, ups[0], ups[1])
        rel = np.where(near, rels[0], rels[1])
        # head texel positions relative to the midpoint of the eyeball centres ("mean head" across the bodies)
        mid = (eyes[0][0] + eyes[1][0]) / 2
        eye_local.append([(e[0] - mid).tolist() for e in eyes])
        img4 = image('hpos')
        head.data.materials[0] = m_pos
        target_node(m_pos, img4)
        bake(head)
        H = pixels(img4)
        HG = np.stack([H[:, :, 0], H[:, :, 2], -H[:, :, 1]], 2).astype(np.float64)
        for k in range(3):
            acc[('px', 'py', 'pz')[k]] += np.where(cov, HG[:, :, k] - mid[k], 0)
        # lid geometry: signed distance from the nearest eyeball surface, height and sideways offset from its centre
        de = [np.linalg.norm(HG - e[0], axis=2) - e[3] for e in eyes]
        ne = de[0] <= de[1]
        for k, plane in enumerate(('eyed', 'eyey', 'eyex')):
            v = [np.minimum(d, 0.05) if k == 0 else (HG[:, :, 1] - e[0][1] if k == 1 else np.abs(HG[:, :, 0] - e[0][0])) for d, e in zip(de, eyes)]
            acc[plane] += np.where(cov, np.where(ne, v[0], v[1]), 0)
        # iris discs in the atlas (px): UV boxes of the two iris meshes, united over the bodies (simplification
        # trims a body's disc by up to a texel or two)
        boxes = []
        for g in irises:
            u = uv[np.unique(index[g])] * SIZE
            boxes.append([float(u[:, 0].min()), float(u[:, 1].min()), float(u[:, 0].max()), float(u[:, 1].max())])
        boxes.sort()
        if iris_boxes is None:
            iris_boxes = boxes
        else:
            if max(abs(a - b) for d, e in zip(boxes, iris_boxes) for a, b in zip(d, e)) > 3:
                raise SystemExit(f"{entry['id']}: iris UVs differ {boxes} vs {iris_boxes}")
            iris_boxes = [[min(a[0], b[0]), min(a[1], b[1]), max(a[2], b[2]), max(a[3], b[3])] for a, b in zip(boxes, iris_boxes)]
        acc['lid'] += np.where(ecov, lid, 0)
        acc['axis'] += np.where(ecov, rel, 0)
        acc['eye_n'] += ecov
        report.append({'id': entry['id'], 'headTexels': int(cov.sum()), 'scleraTexels': int(ecov.sum()),
                       'irisAngleDeg': [round(math.degrees(e[2]), 2) for e in eyes], 'eyeRadius': [round(e[3], 4) for e in eyes],
                       'cardTris': int(len(cards)), 'seconds': round(time.time() - t0, 1)})
        print('[faces]', report[-1], flush=True)

    # The bodies share the head UVs: every island covers (nearly) the same texels.
    union = np.any(head_masks, 0)
    for k, m in enumerate(head_masks):
        iou = (m & head_masks[0]).sum() / max(1, (m | head_masks[0]).sum())
        report[k]['headIoU'] = round(float(iou), 4)
        if iou < 0.97:
            raise SystemExit(f"{meta['lod0'][k]['id']}: head island UVs differ (IoU {iou:.3f})")
    n = np.maximum(acc['head_n'], 1)
    ne = np.maximum(acc['eye_n'], 1)
    planes = {
        'head': (acc['head_n'] / len(head_masks)),
        'ao_s': acc['ao_s'] / n, 'ao_l': acc['ao_l'] / n, 'brow': acc['brow'] / n, 'lash': acc['lash'] / n,
        'px': acc['px'] / n, 'py': acc['py'] / n, 'pz': acc['pz'] / n,
        'eyed': acc['eyed'] / n, 'eyey': acc['eyey'] / n, 'eyex': acc['eyex'] / n,
        'eye': acc['eye_n'] / len(head_masks), 'lid': acc['lid'] / ne, 'axis': acc['axis'] / ne,
    }
    ys, xs = np.where(union)
    head_rect = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]
    ey, ex = np.where(acc['eye_n'] > 0)
    eye_rect = [int(ex.min()), int(ey.min()), int(ex.max()) + 1, int(ey.max()) + 1]
    iris_discs = [[(b[0] + b[2]) / 2, (b[1] + b[3]) / 2, max(b[2] - b[0], b[3] - b[1]) / 2] for b in iris_boxes]
    layout = {'size': SIZE, 'planes': list(planes), 'dtype': 'float32', 'order': 'plane, row (top first), column',
              'headRect': head_rect, 'eyeRect': eye_rect, 'irisDiscs': iris_discs,
              'eyeCentres': np.mean(eye_local, 0).round(5).tolist(), 'samples': SAMPLES, 'bodies': report}
    with open(os.path.join(OUT, 'masks.bin'), 'wb') as f:
        for v in planes.values():
            f.write(v.astype(np.float32).tobytes())
    json.dump(layout, open(os.path.join(OUT, 'masks.json'), 'w'), indent=1)
    print('[faces] masks', head_rect, eye_rect, f'{time.time() - t0:.0f} s')


main()
