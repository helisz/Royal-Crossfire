"""Build low-LOD + bake BaseColor atlas + export one de-castle steampunk weapon GLB.

Run:  CW_WEAPON=pistol Blender --background --python blender/castle_weapons/bake_export_castle.py
Env:  CW_WEAPON (pistol|sniper|shotgun|lmg|rifle), CW_LOD (default 0.18), CW_BAKE_SIZE (default 1024)
"""
import bpy
import bmesh
import math
import os
import sys
import traceback
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
WEAPON = os.environ.get('CW_WEAPON', 'pistol')
LOD = os.environ.get('CW_LOD', '0.18')
BAKE_SIZE = int(os.environ.get('CW_BAKE_SIZE', '1024'))
HIGH_BLEND = os.path.join(HERE, f'{WEAPON}.blend')
LOW_BLEND = os.path.join(HERE, f'{WEAPON}_low.blend')
GAME_DIR = os.path.join(HERE, 'game')
os.makedirs(GAME_DIR, exist_ok=True)
OUT_GLB = os.path.join(ROOT, 'src', 'assets', 'models', 'weapons', f'{WEAPON}_castle.glb')
BASE_PNG = os.path.join(GAME_DIR, f'{WEAPON}_base.png')
LOG = open(os.path.join(HERE, f'bake_{WEAPON}.log'), 'w')


def log(*a):
    s = ' '.join(str(x) for x in a)
    print(s)
    LOG.write(s + '\n')
    LOG.flush()


PARTS = {
    'pistol': [('SLIDE', ('slide_',)), ('MAG', ('mag_',))],
    'sniper': [('BOLT', ('bolt_',)), ('MAG', ('mag_',))],
    'shotgun': [('PUMP', ('pump_',)), ('SHELL', ('shell_',))],
    'lmg': [('BOLT', ('bolt_',)), ('MAG', ('mag_',))],
    'rifle': [('BOLT', ('bolt_',)), ('MAG', ('clip_',))],
}[WEAPON]
PART_EXPORT_NAME = {
    'pistol': {'SLIDE': 'pistol_slide', 'MAG': 'pistol_magazine'},
    'sniper': {'BOLT': 'sniper_bolt', 'MAG': 'sniper_magazine'},
    'shotgun': {'PUMP': 'shotgun_pump', 'SHELL': 'shotgun_shell'},
    'lmg': {'BOLT': 'lmg_bolt', 'MAG': 'lmg_magazine'},
    'rifle': {'BOLT': 'rifle_bolt', 'MAG': 'rifle_clip'},
}[WEAPON]
# Blender-space pivots (x forward, z up) for moving mechanical parts.
PIVOTS = {
    'pistol': {'MAG': (0.347, 0.0, -0.119), 'SLIDE': (0.245, 0.0, -0.006)},
    'sniper': {'MAG': (0.708, 0.0, -0.048), 'BOLT': (0.742, 0.0, 0.021)},
    'shotgun': {'PUMP': (0.270, 0.0, -0.030), 'SHELL': (0.520, 0.0, 0.086)},
    'lmg': {'MAG': (0.562, 0.0, -0.058), 'BOLT': (0.680, 0.0, 0.028)},
    'rifle': {'MAG': (0.705, 0.0, -0.086), 'BOLT': (0.720, 0.042, -0.004)},
}[WEAPON]
BODY_NAME = f'{WEAPON}_castle'
MAT_NAME = f'{WEAPON.capitalize()}_Castle'


def sel_only(objs, active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = active or (objs[0] if objs else None)


def join_objs(objs, name):
    if not objs:
        raise RuntimeError('join_objs: empty ' + name)
    sel_only(objs, objs[0])
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = name
    obj.data.name = name
    sel_only([obj], obj)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return obj


def part_for_name(name):
    for tag, prefixes in PARTS:
        if any(name.startswith(p) for p in prefixes):
            return tag
    return None


def main():
    # 1) Build low-poly via the weapon builder
    log('WEAPON', WEAPON, 'LOD', LOD)
    os.environ['SMG_LOD'] = str(LOD)
    os.environ['CW_BLEND'] = LOW_BLEND
    builder_path = os.path.join(HERE, f'build_{WEAPON}.py')
    g = {'__file__': builder_path, '__name__': '__main__'}
    exec(compile(open(builder_path).read(), builder_path, 'exec'), g)
    low_meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    groups = {tag: [] for tag, _ in PARTS}
    body_objs = []
    for o in low_meshes:
        tag = part_for_name(o.name)
        if tag:
            groups[tag].append(o)
        else:
            body_objs.append(o)
    log('low raw objs', len(low_meshes), {k: len(v) for k, v in groups.items()}, 'body', len(body_objs))
    part_objs = []
    for tag, _ in PARTS:
        objs = groups[tag]
        if not objs:
            log('WARN no low objects for part', tag)
            continue
        part = join_objs(objs, f'LowPart_{tag}')
        vg = part.vertex_groups.new(name=tag)
        vg.add([v.index for v in part.data.vertices], 1.0, 'REPLACE')
        part_objs.append(part)
    body = join_objs(body_objs, 'LowBody')
    low = join_objs([body] + part_objs, 'LowAll')
    low_tris = sum(len(p.vertices) - 2 for p in low.data.polygons)
    log('low joined tris', low_tris, 'verts', len(low.data.vertices),
        'groups', [vg.name for vg in low.vertex_groups])

    # 2) Append and join high-poly source
    with bpy.data.libraries.load(HIGH_BLEND, link=False) as (df, dt):
        dt.objects = [n for n in df.objects if 'gauge_glass' not in n]
    high_objs = []
    for o in dt.objects:
        if o and o.type == 'MESH':
            bpy.context.scene.collection.objects.link(o)
            high_objs.append(o)
    high = join_objs(high_objs, 'HighAll')
    high_tris = sum(len(p.vertices) - 2 for p in high.data.polygons)
    log('high joined objs', len(high_objs), 'tris', high_tris, 'mats', len(high.data.materials))

    # 3) UV unwrap low mesh
    sel_only([low], low)
    if not low.data.uv_layers:
        low.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    try:
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.0025,
                                 area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    except Exception as e:
        log('smart_project err', e)
        bpy.ops.uv.smart_project()
    try:
        bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(rotate=True, margin=0.002)
    except Exception as e:
        log('pack err', e)
    bpy.ops.object.mode_set(mode='OBJECT')
    log('uv done', len(low.data.uv_layers))

    # 4) Bake BaseColor (emission from high materials, already includes procedural patina/AO/wear)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        cp = bpy.context.preferences.addons['cycles'].preferences
        cp.compute_device_type = 'METAL'
        cp.get_devices()
        for d in cp.devices:
            d.use = True
        sc.cycles.device = 'GPU'
    except Exception:
        sc.cycles.device = 'CPU'
    sc.cycles.samples = 4
    sc.cycles.use_denoising = False
    sc.render.bake.use_selected_to_active = True
    sc.render.bake.cage_extrusion = 0.0030
    sc.render.bake.max_ray_distance = 0.020
    sc.render.bake.margin = 10
    sc.render.bake.use_clear = True

    img = bpy.data.images.new(f'{WEAPON}_bake_base', BAKE_SIZE, BAKE_SIZE, alpha=False, float_buffer=False)
    img.colorspace_settings.name = 'sRGB'
    img.pixels.foreach_set([0.0, 0.0, 0.0, 1.0] * (BAKE_SIZE * BAKE_SIZE))

    bake_mat = bpy.data.materials.new('CW_BakeTmp')
    bake_mat.use_nodes = True
    nt = bake_mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    tn = nt.nodes.new('ShaderNodeTexImage')
    tn.image = img
    tn.interpolation = 'Linear'
    nt.nodes.active = tn
    low.data.materials.clear()
    low.data.materials.append(bake_mat)

    # Patch high materials to emit their Base Color for the bake
    patched = []
    seen_mats = set()
    for mat in high.data.materials:
        if mat is None or mat.name in seen_mats or not mat.use_nodes:
            continue
        seen_mats.add(mat.name)
        mnt = mat.node_tree
        mout = next((n for n in mnt.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        mbsdf = next((n for n in mnt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if not mout or not mbsdf:
            continue
        surf = mout.inputs['Surface']
        orig_src = surf.links[0].from_socket if surf.is_linked else None
        em = mnt.nodes.new('ShaderNodeEmission')
        em.inputs['Strength'].default_value = 1.0
        base_in = mbsdf.inputs['Base Color']
        color_src = base_in.links[0].from_socket if base_in.is_linked else None
        color_const = tuple(base_in.default_value)
        if color_src is not None:
            mnt.links.new(color_src, em.inputs['Color'])
        else:
            em.inputs['Color'].default_value = color_const
        mnt.links.new(em.outputs['Emission'], surf)
        patched.append((mat, mnt, surf, orig_src, em))

    sel_only([low, high], low)
    log('baking base color', BAKE_SIZE)
    bpy.ops.object.bake(type='EMIT')
    img.filepath_raw = BASE_PNG
    img.file_format = 'PNG'
    img.save()
    log('baked saved', BASE_PNG)

    # 5) Split low into body + moving parts by vertex groups
    gidx = {vg.name: vg.index for vg in low.vertex_groups}

    def split_part(name, want_tag):
        o = low.copy()
        o.data = low.data.copy()
        o.name = name
        o.data.name = name
        sc.collection.objects.link(o)
        bm = bmesh.new()
        bm.from_mesh(o.data)
        dl = bm.verts.layers.deform.active
        dead = []
        for f in bm.faces:
            face_tag = None
            for tname, tidx in gidx.items():
                if any(v[dl].get(tidx, 0.0) > 0.5 for v in f.verts):
                    face_tag = tname
                    break
            if face_tag != want_tag:
                dead.append(f)
        if dead:
            bmesh.ops.delete(bm, geom=dead, context='FACES')
        bm.to_mesh(o.data)
        bm.free()
        return o

    body_obj = split_part(BODY_NAME, None)
    part_split = {}
    for tag, _ in PARTS:
        if tag in gidx:
            o = split_part(PART_EXPORT_NAME[tag], tag)
            part_split[tag] = o
    bpy.data.objects.remove(low, do_unlink=True)
    bpy.data.objects.remove(high, do_unlink=True)

    # Bounds -> canonical midpoint origin (same convention as smg_castle)
    all_low_objs = [body_obj] + list(part_split.values())
    minx = miny = minz = 1e9
    maxx = maxy = maxz = -1e9
    for o in all_low_objs:
        for v in o.data.vertices:
            p = v.co
            minx = min(minx, p.x); maxx = max(maxx, p.x)
            miny = min(miny, p.y); maxy = max(maxy, p.y)
            minz = min(minz, p.z); maxz = max(maxz, p.z)
    xmid = (minx + maxx) * 0.5
    log('canonical bounds blender x[%.3f,%.3f] y[%.3f,%.3f] z[%.3f,%.3f] xmid=%.4f len=%.3f'
        % (minx, maxx, miny, maxy, minz, maxz, xmid, maxx - minx))

    M = Matrix.Translation((0.0, xmid, 0.0)) @ Matrix.Rotation(math.radians(-90.0), 4, 'Z')
    R = M.to_3x3().to_4x4()
    # body geometry -> canonical, origin stays at 0
    body_obj.data.transform(M)
    body_obj.matrix_world = Matrix.Identity(4)
    # moving parts keep their own pivot
    for tag, o in part_split.items():
        P = Vector(PIVOTS.get(tag, (xmid, 0.0, 0.0)))
        o.data.transform(R @ Matrix.Translation(-P))
        o.matrix_world = Matrix.Translation(M @ P)
        log('part', o.name, 'pivot canonical', tuple(round(c, 4) for c in (M @ P)),
            'tris', sum(len(p.vertices) - 2 for p in o.data.polygons))
    log('body tris', sum(len(p.vertices) - 2 for p in body_obj.data.polygons))

    # 6) Single baked-base material, export GLB (the runtime converts it to a toon material)
    base = bpy.data.images.load(BASE_PNG, check_existing=False)
    base.name = f'{WEAPON}_base'
    base.colorspace_settings.name = 'sRGB'
    mat = bpy.data.materials.new(MAT_NAME)
    mat.use_nodes = True
    mnt = mat.node_tree
    mnt.nodes.clear()
    mout = mnt.nodes.new('ShaderNodeOutputMaterial')
    mbsdf = mnt.nodes.new('ShaderNodeBsdfPrincipled')
    mnt.links.new(mbsdf.outputs['BSDF'], mout.inputs['Surface'])
    tbn = mnt.nodes.new('ShaderNodeTexImage')
    tbn.image = base
    tbn.interpolation = 'Linear'
    mnt.links.new(tbn.outputs['Color'], mbsdf.inputs['Base Color'])
    mbsdf.inputs['Roughness'].default_value = 0.68
    mbsdf.inputs['Metallic'].default_value = 0.0
    for o in all_low_objs:
        o.data.materials.clear()
        o.data.materials.append(mat)
    for m in list(bpy.data.materials):
        if m is not mat:
            try:
                bpy.data.materials.remove(m)
            except Exception:
                pass
    for im in list(bpy.data.images):
        if im is not base:
            try:
                bpy.data.images.remove(im)
            except Exception:
                pass

    sel_only(all_low_objs, body_obj)
    kwargs = dict(
        filepath=OUT_GLB,
        export_format='GLB',
        use_selection=True,
        export_apply=True,
        export_yup=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=82,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_extras=False,
        export_normals=True,
        export_texcoords=True,
        export_tangents=False,
    )
    wm = bpy.context.window_manager
    win = wm.windows[0] if wm.windows else None
    override_kwargs = dict(active_object=body_obj, object=body_obj, selected_objects=all_low_objs,
                           selected_editable_objects=all_low_objs, scene=sc, view_layer=bpy.context.view_layer)
    if win is not None:
        override_kwargs['window'] = win
        override_kwargs['screen'] = win.screen
        if win.screen.areas:
            override_kwargs['area'] = win.screen.areas[0]
    with bpy.context.temp_override(**override_kwargs):
        try:
            bpy.ops.export_scene.gltf(**kwargs)
        except TypeError:
            for k in ('export_extras', 'export_animations', 'export_lights', 'export_cameras', 'export_tangents', 'export_normals', 'export_texcoords'):
                kwargs.pop(k, None)
            bpy.ops.export_scene.gltf(**kwargs)
    log('EXPORT_OK', OUT_GLB, os.path.getsize(OUT_GLB))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(HERE, f'{WEAPON}_game.blend'))
    log('CW_PIPELINE_OK', WEAPON)


try:
    main()
except Exception:
    err = traceback.format_exc()
    log(err)
    print(err)
