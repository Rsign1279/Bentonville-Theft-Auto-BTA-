"""Cycles turntable renders of the assembled car (Blender is Z-up; game is Y-up).

Baked AO: parts may carry `ao` (one value per triangle corner, as exported in COLOR_0.B). part_object stores it
as the corner attribute `ao` (1 where a part has none, like the wheels), and materials(ao=True) darkens the
base colour by mix(1, ao, AO_WEIGHT) so previews show what the game's baked occlusion does.
ao_only_materials() shows the attribute itself as flat grey (render with setup_render(flat=True))."""
import numpy as np
import bpy
from .mesh import STYLE, corner_normals

INV = {v: k for k, v in STYLE.items()}
AO_WEIGHT = .75


def to_blender(v):
    v = np.asarray(v)
    return np.stack([v[..., 0], -v[..., 2], v[..., 1]], -1)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _principled(name, base, metallic=0.0, rough=.5, coat=0.0, coat_rough=.03, emission=None, emit=0.0,
               transmission=0.0, alpha=1.0, ior=1.45, backface_debug=False, ao=False):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*base, 1)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['IOR'].default_value = ior
    if 'Coat Weight' in bsdf.inputs:
        bsdf.inputs['Coat Weight'].default_value = coat
        bsdf.inputs['Coat Roughness'].default_value = coat_rough
    if transmission:
        bsdf.inputs['Transmission Weight'].default_value = transmission
    if emission is not None:
        bsdf.inputs['Emission Color'].default_value = (*emission, 1)
        bsdf.inputs['Emission Strength'].default_value = emit
    if alpha < 1:
        bsdf.inputs['Alpha'].default_value = alpha
    if ao:
        # base * mix(1, ao, AO_WEIGHT) = base * (1 - w + w * ao)
        attr = nt.nodes.new('ShaderNodeAttribute'); attr.attribute_name = 'ao'
        k = nt.nodes.new('ShaderNodeMath'); k.operation = 'MULTIPLY_ADD'
        nt.links.new(attr.outputs['Fac'], k.inputs[0])
        k.inputs[1].default_value = AO_WEIGHT; k.inputs[2].default_value = 1 - AO_WEIGHT
        mul = nt.nodes.new('ShaderNodeVectorMath'); mul.operation = 'MULTIPLY'
        mul.inputs[0].default_value = base
        nt.links.new(k.outputs['Value'], mul.inputs[1])
        nt.links.new(mul.outputs['Vector'], bsdf.inputs['Base Color'])
    if backface_debug:
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        mix = nt.nodes.new('ShaderNodeMixShader')
        red = nt.nodes.new('ShaderNodeEmission'); red.inputs['Color'].default_value = (1, 0, 0, 1); red.inputs['Strength'].default_value = 2
        out = nt.nodes.get('Material Output')
        nt.links.new(geo.outputs['Backfacing'], mix.inputs['Fac'])
        nt.links.new(bsdf.outputs['BSDF'], mix.inputs[1])
        nt.links.new(red.outputs['Emission'], mix.inputs[2])
        nt.links.new(mix.outputs['Shader'], out.inputs['Surface'])
    return m


def materials(paint, paint2, debug=False, night=False, ao=True):
    lamp_on = 3.0 if night else .0
    M = {}
    S = STYLE
    def principled(*args, **kw):
        return _principled(*args, ao=ao, **kw)
    M[S['paint']] = principled('paint', paint, metallic=.45, rough=.34, coat=1.0, coat_rough=.025, backface_debug=debug)
    M[S['paint2']] = principled('paint2', paint2, metallic=.4, rough=.34, coat=1.0, coat_rough=.03, backface_debug=debug)
    M[S['trim']] = principled('trim', (.028, .029, .03), rough=.62, backface_debug=debug)
    M[S['gloss_black']] = principled('gloss_black', (.012, .012, .013), rough=.1, coat=.6, backface_debug=debug)
    M[S['chrome']] = principled('chrome', (.92, .92, .93), metallic=1, rough=.07, backface_debug=debug)
    M[S['glass']] = principled('glass', (.03, .035, .04), rough=.01, transmission=.55, ior=1.5, backface_debug=False)
    M[S['headlamp']] = principled('headlamp', (.95, .95, .95), rough=.2, emission=(1, .97, .9), emit=1.5 + lamp_on * 8, backface_debug=debug)
    M[S['lamp_housing']] = principled('lamp_housing', (.55, .56, .58), metallic=1, rough=.18, backface_debug=debug)
    M[S['lens']] = principled('lens', (1, 1, 1), rough=.01, transmission=1.0, ior=1.49)
    M[S['taillamp']] = principled('taillamp', (.42, .015, .012), rough=.25, emission=(1, .05, .03), emit=.8 + lamp_on * 3, backface_debug=debug)
    M[S['tail_lens']] = principled('tail_lens', (.8, .05, .04), rough=.02, transmission=.9, ior=1.49)
    M[S['indicator']] = principled('indicator', (.65, .3, .02), rough=.25, backface_debug=debug)
    M[S['reverse']] = principled('reverse', (.85, .85, .85), rough=.15, backface_debug=debug)
    M[S['rubber']] = principled('rubber', (.022, .022, .023), rough=.86, backface_debug=debug)
    M[S['interior']] = principled('interior', (.035, .034, .033), rough=.75, backface_debug=debug)
    M[S['interior_light']] = principled('interior_light', (.16, .15, .14), rough=.7, backface_debug=debug)
    M[S['underbody']] = principled('underbody', (.012, .012, .012), rough=.9, backface_debug=debug)
    M[S['grille']] = principled('grille', (.018, .019, .02), rough=.45, backface_debug=debug)
    M[S['plate']] = principled('plate', (.78, .78, .74), rough=.45, backface_debug=debug)
    M[S['rim']] = principled('rim', (.72, .73, .74), metallic=1, rough=.22, backface_debug=debug)
    M[S['brake_disc']] = principled('brake_disc', (.38, .38, .38), metallic=1, rough=.45, backface_debug=debug)
    M[S['caliper']] = principled('caliper', (.5, .05, .04), rough=.35, coat=.5, backface_debug=debug)
    M[S['beacon_red']] = principled('beacon_red', (.7, .03, .03), rough=.1, emission=(1, .05, .05), emit=2 + lamp_on * 4, backface_debug=debug)
    M[S['beacon_blue']] = principled('beacon_blue', (.03, .08, .7), rough=.1, emission=(.1, .2, 1), emit=.4 + lamp_on * 4, backface_debug=debug)
    M[S['gap']] = principled('gap', (.004, .004, .004), rough=.9, backface_debug=debug)
    M[S['mirror']] = principled('mirror', (.9, .9, .9), metallic=1, rough=.02, backface_debug=debug)
    M[S['beacon_base']] = principled('beacon_base', (.02, .02, .022), rough=.4, backface_debug=debug)
    M[S['pad']] = principled('pad', (.035, .045, .06), rough=.9, backface_debug=debug)
    return M


def ao_only_materials():
    """One unlit material for every style: emission = the baked AO attribute (view with setup_render(flat=True))."""
    m = bpy.data.materials.new('ao_only')
    m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    attr = nt.nodes.new('ShaderNodeAttribute'); attr.attribute_name = 'ao'
    em = nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value = 1.0
    nt.links.new(attr.outputs['Fac'], em.inputs['Color'])
    nt.links.new(em.outputs['Emission'], out.inputs['Surface'])
    return {sid: m for sid in STYLE.values()}


def part_object(name, part, mats):
    v = to_blender(part.v)
    t = part.t
    me = bpy.data.meshes.new(name)
    me.from_pydata(v.tolist(), [], t.tolist())
    me.update()
    # materials by style
    used = sorted(set(part.style.tolist()))
    slot = {}
    for s in used:
        me.materials.append(mats[s]); slot[s] = len(me.materials) - 1
    mi = np.array([slot[s] for s in part.style], dtype=np.int32)
    me.polygons.foreach_set('material_index', mi)
    me.polygons.foreach_set('use_smooth', np.ones(len(t), dtype=bool))
    cn = corner_normals(part)  # (F,3,3) game space
    cnb = to_blender(cn.reshape(-1, 3))
    me.normals_split_custom_set([tuple(x) for x in cnb])
    ao = getattr(part, 'ao', None)
    att = me.attributes.new('ao', 'FLOAT', 'CORNER')
    att.data.foreach_set('value', (np.ones(3 * len(t)) if ao is None else np.asarray(ao, float)).astype(np.float32))
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def world_and_lights(sun_dir=(-.45, -.55, .70), sun_strength=2.6):
    sc = bpy.context.scene
    w = bpy.data.worlds.new('studio'); sc.world = w
    w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])
    # colour ramp over z: ground -> horizon glow -> sky
    mapz = nt.nodes.new('ShaderNodeMapRange')
    mapz.inputs['From Min'].default_value = -1; mapz.inputs['From Max'].default_value = 1
    nt.links.new(sep.outputs['Z'], mapz.inputs['Value'])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    cr = ramp.color_ramp
    cr.elements[0].position = 0.0; cr.elements[0].color = (.06, .06, .058, 1)
    cr.elements[1].position = 1.0; cr.elements[1].color = (.22, .34, .58, 1)
    e = cr.elements.new(.47); e.color = (.16, .155, .15, 1)
    e = cr.elements.new(.500); e.color = (.95, .95, .96, 1)
    e = cr.elements.new(.53); e.color = (.62, .70, .82, 1)
    e = cr.elements.new(.75); e.color = (.36, .48, .70, 1)
    nt.links.new(mapz.outputs['Result'], ramp.inputs['Fac'])
    # soft overhead softbox stripes to give paint something to reflect
    noise = nt.nodes.new('ShaderNodeTexWave')
    noise.wave_type = 'BANDS'; noise.inputs['Scale'].default_value = 1.4; noise.inputs['Distortion'].default_value = 0.0
    nt.links.new(tc.outputs['Generated'], noise.inputs['Vector'])
    mix = nt.nodes.new('ShaderNodeMixRGB'); mix.blend_type = 'ADD'
    mask = nt.nodes.new('ShaderNodeMath'); mask.operation = 'GREATER_THAN'; mask.inputs[1].default_value = .62
    nt.links.new(sep.outputs['Z'], mask.inputs[0])
    m2 = nt.nodes.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'
    nt.links.new(noise.outputs['Fac'], m2.inputs[0]); nt.links.new(mask.outputs['Value'], m2.inputs[1])
    m3 = nt.nodes.new('ShaderNodeMath'); m3.operation = 'MULTIPLY'; m3.inputs[1].default_value = .9
    nt.links.new(m2.outputs['Value'], m3.inputs[0])
    nt.links.new(ramp.outputs['Color'], mix.inputs[1])
    nt.links.new(m3.outputs['Value'], mix.inputs[2]); mix.inputs['Fac'].default_value = 1
    nt.links.new(mix.outputs['Color'], bg.inputs['Color'])
    bg.inputs['Strength'].default_value = 1.0
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])
    sun = bpy.data.lights.new('sun', 'SUN'); sun.energy = sun_strength; sun.angle = np.radians(2.5)
    sun.color = (1, .96, .9)
    so = bpy.data.objects.new('sun', sun); sc.collection.objects.link(so)
    d = np.array(sun_dir, float); d /= np.linalg.norm(d)
    so.rotation_euler = (np.arccos(d[2]), 0, np.arctan2(d[1], d[0]) + np.pi / 2)
    so.rotation_mode = 'XYZ'
    import mathutils
    so.rotation_euler = mathutils.Vector(tuple(-d)).to_track_quat('-Z', 'Y').to_euler()
    # softboxes: a long overhead strip and two side strips, so paint shows highlight lines
    import mathutils
    for nm, loc, size, energy, aim in [('box_top', (0, 0, 6.0), (2.2, 9.0), 260, (0, 0, 0)),
                                       ('box_l', (6.5, 2.0, 2.4), (1.2, 8.0), 140, (0, 0, .6)),
                                       ('box_r', (-6.5, -2.5, 2.8), (1.2, 8.0), 90, (0, 0, .6))]:
        L = bpy.data.lights.new(nm, 'AREA'); L.shape = 'RECTANGLE'
        L.size, L.size_y = size; L.energy = energy; L.color = (1, .99, .97)
        o = bpy.data.objects.new(nm, L); sc.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (mathutils.Vector(aim) - mathutils.Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        try:
            o.visible_camera = False
        except Exception:
            pass
    # ground: light concrete, large
    me = bpy.data.meshes.new('ground')
    s = 40
    me.from_pydata([(-s, -s, 0), (s, -s, 0), (s, s, 0), (-s, s, 0)], [], [(0, 1, 2, 3)])
    g = bpy.data.objects.new('ground', me); sc.collection.objects.link(g)
    gm = bpy.data.materials.new('ground'); gm.use_nodes = True
    b = gm.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (.30, .29, .275, 1); b.inputs['Roughness'].default_value = .7
    me.materials.append(gm)


def camera(name, eye_game, target_game, lens=50):
    sc = bpy.context.scene
    cam = bpy.data.cameras.new(name); cam.lens = lens; cam.sensor_width = 36
    co = bpy.data.objects.new(name, cam); sc.collection.objects.link(co)
    import mathutils
    e = mathutils.Vector(tuple(to_blender(np.array(eye_game, float))))
    t = mathutils.Vector(tuple(to_blender(np.array(target_game, float))))
    co.location = e
    co.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler()
    return co


def setup_render(w=1000, h=560, samples=48, flat=False):
    """flat: raw view transform, so an emission of v renders as pixel value v (for ao_only_materials)."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    except Exception:
        pass
    sc.cycles.max_bounces = 6; sc.cycles.transmission_bounces = 6; sc.cycles.glossy_bounces = 4
    sc.render.resolution_x = w; sc.render.resolution_y = h
    sc.render.film_transparent = False
    sc.view_settings.view_transform = 'AgX' if 'AgX' in [i.identifier for i in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
    try:
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    if flat:
        sc.view_settings.view_transform = 'Raw'
        sc.view_settings.look = 'None'
        sc.cycles.use_denoising = False
    sc.render.image_settings.file_format = 'PNG'


def render_to(cam, path):
    sc = bpy.context.scene
    sc.camera = cam
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
