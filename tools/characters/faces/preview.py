"""Face bake, step 4: Cycles portrait sheets, before / after, with a material that mirrors the game's albedo.

Run after composite.mjs:  /root/bvenv/bin/python tools/characters/faces/preview.py [outDir] [--samples N]
(default outDir /mnt/project-files/bta-redesign/round6/D)

Material (src/characters/material.ts): linear albedo = tex.rgb * mix(1, 2 * tint[region], w),
w = saturate(2 * tex.a - 1) outside the hair region, w = 1 and alpha cut at 0.5 inside it (region 4).
Tints are the variant's authored tints; the eye (fixed) tint is white before (the pristine atlas has no tinted
eye texel) and a palette colour after (out/preview.json, from src/characters/appearance.ts).
Lighting: a warm key sun from front-left above plus a sky fill; three's ACESFilmic tone map applied here.
Sheets: 12 columns (manifest variant order), row 1 before, row 2 after:
  close-lod0-2k.png, close-lod1-1k.png (head close-up), small-lod0-2k.png, small-lod1-1k.png (head ~32 px,
  shown x4 nearest), and zoom-eyes-lod0-2k.png (eyes and mouth crops of four bodies).
"""
import json
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
args = [a for a in sys.argv[1:] if not a.startswith('--')]
DEST = args[0] if args else '/mnt/project-files/bta-redesign/round6/D'
SAMPLES = 48
for i, a in enumerate(sys.argv):
    if a == '--samples':
        SAMPLES = int(sys.argv[i + 1])
os.makedirs(DEST, exist_ok=True)

ROUGH = {0: .55, 1: .85, 2: .85, 3: .6, 4: .6, 5: .3, 6: .8}
REGIONS = ['skin', 'top', 'bottom', 'shoes', 'hair', 'fixed', 'outer']


def s2l(c):
    c = np.asarray(c, np.float64)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def l2s(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def hexlin(h):
    h = h.lstrip('#') if isinstance(h, str) else f'{h:06x}'
    return s2l([int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)])


IN_M = np.array([[0.59719, 0.35458, 0.04823], [0.07600, 0.90834, 0.01566], [0.02840, 0.13383, 0.83777]])
OUT_M = np.array([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]])


def aces(rgb, exposure=1.0):
    v = rgb * exposure / 0.6
    v = v @ IN_M.T
    v = (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)
    v = v @ OUT_M.T
    return l2s(np.clip(v, 0, 1))


def load(entry):
    b = open(os.path.join(OUT, entry['file']), 'rb').read()
    n, m = entry['vertices'], entry['indices']
    pos = np.frombuffer(b, np.float32, n * 3, 0).reshape(n, 3)
    nor = np.frombuffer(b, np.float32, n * 3, n * 12).reshape(n, 3)
    uv = np.frombuffer(b, np.float32, n * 2, n * 24).reshape(n, 2)
    region = np.frombuffer(b, np.uint8, n, n * 32)
    index = np.frombuffer(b[n * 33:], np.uint32, m).reshape(-1, 3)
    return pos, nor, uv, region, index


def material():
    mat = bpy.data.materials.new('character')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    N = nt.nodes.new
    L = nt.links.new
    out = N('ShaderNodeOutputMaterial')
    tex = N('ShaderNodeTexImage')
    tex.name = 'atlas'
    tex.interpolation = 'Linear'
    tint = N('ShaderNodeAttribute')
    tint.name = 'tint'
    tint.attribute_name = 'tint_before'
    hair = N('ShaderNodeAttribute')
    hair.attribute_name = 'hair'
    rough = N('ShaderNodeAttribute')
    rough.attribute_name = 'rough'
    # w = max(hair, clamp(2a - 1))
    wa = N('ShaderNodeMath'); wa.operation = 'MULTIPLY_ADD'; wa.use_clamp = True
    wa.inputs[1].default_value = 2.0; wa.inputs[2].default_value = -1.0
    L(tex.outputs['Alpha'], wa.inputs[0])
    w = N('ShaderNodeMath'); w.operation = 'MAXIMUM'
    L(wa.outputs[0], w.inputs[0]); L(hair.outputs['Fac'], w.inputs[1])
    two = N('ShaderNodeVectorMath'); two.operation = 'SCALE'; two.inputs['Scale'].default_value = 2.0
    L(tint.outputs['Color'], two.inputs[0])
    mix = N('ShaderNodeMix'); mix.data_type = 'RGBA'
    mix.inputs[6].default_value = (1, 1, 1, 1)
    L(w.outputs[0], mix.inputs[0]); L(two.outputs[0], mix.inputs[7])
    mul = N('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'
    L(tex.outputs['Color'], mul.inputs[0]); L(mix.outputs[2], mul.inputs[1])
    bsdf = N('ShaderNodeBsdfPrincipled')
    L(mul.outputs[0], bsdf.inputs['Base Color'])
    L(rough.outputs['Fac'], bsdf.inputs['Roughness'])
    bsdf.inputs['Specular IOR Level'].default_value = 0.5
    # alpha cut (hair only): keep = 1 - hair * (a < 0.5)
    lt = N('ShaderNodeMath'); lt.operation = 'LESS_THAN'; lt.inputs[1].default_value = 0.5
    L(tex.outputs['Alpha'], lt.inputs[0])
    cut = N('ShaderNodeMath'); cut.operation = 'MULTIPLY'
    L(lt.outputs[0], cut.inputs[0]); L(hair.outputs['Fac'], cut.inputs[1])
    transp = N('ShaderNodeBsdfTransparent')
    mixs = N('ShaderNodeMixShader')
    L(cut.outputs[0], mixs.inputs[0]); L(bsdf.outputs[0], mixs.inputs[1]); L(transp.outputs[0], mixs.inputs[2])
    L(mixs.outputs[0], out.inputs[0])
    return mat


def build(entry, variant, eye_after, mat):
    pos, nor, uv, region, index = load(entry)
    me = bpy.data.meshes.new(entry['id'])
    me.from_pydata([(float(x), float(-z), float(y)) for x, y, z in pos], [], [tuple(map(int, f)) for f in index])
    me.update()
    loops = np.zeros(len(me.loops), np.int64)
    me.loops.foreach_get('vertex_index', loops)
    layer = me.uv_layers.new(name='UVMap')
    layer.data.foreach_set('uv', np.stack([uv[loops, 0], 1 - uv[loops, 1]], 1).astype(np.float32).ravel())
    bn = np.stack([nor[:, 0], -nor[:, 2], nor[:, 1]], 1)
    me.normals_split_custom_set_from_vertices(bn.tolist())
    for poly in me.polygons:
        poly.use_smooth = True
    tints = {}
    for k, name in enumerate(REGIONS):
        tints[k] = np.ones(3) if name == 'fixed' else hexlin(variant['tints'].get(name, '#808080'))
    for tag, eye in (('tint_before', np.ones(3)), ('tint_after', eye_after)):
        a = me.color_attributes.new(tag, 'FLOAT_COLOR', 'POINT')
        col = np.array([np.r_[eye if r == 5 else tints[int(r)], 1.0] for r in region], np.float32)
        a.data.foreach_set('color', col.ravel())
    h = me.attributes.new('hair', 'FLOAT', 'POINT')
    h.data.foreach_set('value', (region == 4).astype(np.float32))
    r = me.attributes.new('rough', 'FLOAT', 'POINT')
    r.data.foreach_set('value', np.array([ROUGH[int(x)] for x in region], np.float32))
    ob = bpy.data.objects.new(entry['id'], me)
    ob.shadow_terminator_geometry_offset = 0.4  # low-poly heads: no faceted self-shadow at the terminator
    ob.data.materials.append(mat)
    bpy.context.scene.collection.objects.link(ob)
    eyes = pos[region == 5]
    centre = eyes.mean(0)
    return ob, np.array([centre[0], -centre[2], centre[1]])


def mip(im, level):
    """The atlas at mip `level` (linear-light box average, like the GPU's generated mipmaps)."""
    w, h = im.size
    a = np.empty(w * h * 4, np.float32)
    im.pixels.foreach_get(a)
    a = a.reshape(h, w, 4).astype(np.float64)
    a[:, :, :3] = s2l(a[:, :, :3])
    f = 2 ** level
    a = a.reshape(h // f, f, w // f, f, 4).mean((1, 3))
    a[:, :, :3] = l2s(a[:, :, :3])
    out = bpy.data.images.new(f'{im.name}-mip{level}', w // f, h // f, alpha=True)
    out.colorspace_settings.name = 'sRGB'
    out.alpha_mode = 'CHANNEL_PACKED'
    out.pixels.foreach_set(a.astype(np.float32).ravel())
    out.pack()
    return out


def camera(target, dist, lens, yaw=-0.32, pitch=0.04):
    cam = bpy.data.objects.get('cam')
    if cam is None:
        cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
        bpy.context.scene.collection.objects.link(cam)
        bpy.context.scene.camera = cam
    cam.data.lens = lens
    d = np.array([np.sin(yaw), -np.cos(yaw), np.sin(pitch)])
    cam.location = (target + d * dist).tolist()
    direction = target - np.array(cam.location)
    import mathutils
    cam.rotation_euler = mathutils.Vector(direction.tolist()).to_track_quat('-Z', 'Y').to_euler()


def render(w, h, samples):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.cycles.samples = samples
    path = os.path.join(OUT, '_render.exr')
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path, check_existing=False)
    a = np.empty(w * h * 4, np.float32)
    img.pixels.foreach_get(a)
    bpy.data.images.remove(img)
    rgb = a.reshape(h, w, 4)[::-1, :, :3]
    return aces(rgb, 1.0)


def save(arr, name):
    h, w, _ = arr.shape
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.colorspace_settings.name = 'Non-Color'
    rgba = np.concatenate([arr[::-1], np.ones((h, w, 1))], 2).astype(np.float32)
    img.pixels.foreach_set(rgba.ravel())
    img.filepath_raw = os.path.join(DEST, name)
    img.file_format = 'PNG'
    img.save()
    bpy.data.images.remove(img)
    print('[faces] sheet', os.path.join(DEST, name), flush=True)


def main():
    meta = json.load(open(os.path.join(OUT, 'meshes.json')))
    prev = json.load(open(os.path.join(OUT, 'preview.json')))
    variants = prev['variants']
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.use_denoising = False
    sc.view_settings.view_transform = 'Standard'
    sc.render.image_settings.file_format = 'OPEN_EXR'
    sc.render.film_transparent = False
    world = bpy.data.worlds.new('sky')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (0.42, 0.5, 0.62, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = 0.9
    sc.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 2.4
    sun.data.color = (1.0, 0.95, 0.88)
    sun.data.angle = 0.12
    sun.rotation_euler = (0.95, 0.0, -0.55)
    sc.collection.objects.link(sun)
    mat = material()
    imgs = {}
    for tag in ('pristine', 'new'):
        for res in ('2k', '1k'):
            im = bpy.data.images.load(os.path.join(OUT, f'{tag}-atlas-{res}.png'))
            im.colorspace_settings.name = 'sRGB'
            im.alpha_mode = 'CHANNEL_PACKED'
            imgs[tag, res] = im
            # gameplay scale (head ~32 px): the GPU samples about the 256-texel mip of either atlas there, where
            # the cut-out brow and lash cards have mostly faded below the alpha test
            imgs[tag, res, 'mip'] = mip(im, 3 if res == '2k' else 2)
    tex = mat.node_tree.nodes['atlas']
    tint = mat.node_tree.nodes['tint']
    shots = {('close', 'lod0'): [], ('close', 'lod1'): [], ('small', 'lod0'): [], ('small', 'lod1'): []}
    zooms = []
    for lod, res in (('lod0', '2k'), ('lod1', '1k')):
        for k, entry in enumerate(meta[lod]):
            for o in list(bpy.data.objects):
                if o.type == 'MESH':
                    bpy.data.objects.remove(o)
            ob, centre = build(entry, variants[k], hexlin(variants[k]['eye']), mat)
            target = centre + np.array([0, 0, -0.035])
            pair = {}
            for tag in ('pristine', 'new'):
                tex.image = imgs[tag, res]
                tint.attribute_name = 'tint_before' if tag == 'pristine' else 'tint_after'
                camera(target, 0.62, 85)
                close = render(200, 250, SAMPLES)
                camera(centre + np.array([0, 0, -0.06]), 0.7, 50)  # head (chin to crown) ~32 px of 64
                tex.image = imgs[tag, res, 'mip']
                small = render(64, 64, SAMPLES * 2)
                shots['close', lod].append((tag, close))
                shots['small', lod].append((tag, small.repeat(4, 0).repeat(4, 1)))
                tex.image = imgs[tag, res]
                if lod == 'lod0' and k in (0, 3, 7, 9):
                    camera(centre + np.array([0, 0, -0.018]), 0.26, 85, yaw=-0.12, pitch=0.02)
                    pair[tag] = render(300, 200, SAMPLES)
            if pair:
                zooms.append(np.concatenate([pair['pristine'], np.ones((pair['new'].shape[0], 6, 3)), pair['new']], 1))
            print('[faces] rendered', lod, entry['id'], flush=True)
    for (kind, lod), lst in shots.items():
        before = np.concatenate([a for t, a in lst if t == 'pristine'], 1)
        after = np.concatenate([a for t, a in lst if t == 'new'], 1)
        sheet = np.concatenate([before, np.ones((4, before.shape[1], 3)), after], 0)
        save(sheet, f"{kind}-{lod}-{'2k' if lod == 'lod0' else '1k'}.png")
    pad = [np.ones((4, zooms[0].shape[1], 3))]
    save(np.concatenate(sum(([z] + pad for z in zooms), [])[:-1], 0), 'zoom-eyes-lod0-2k.png')


main()
