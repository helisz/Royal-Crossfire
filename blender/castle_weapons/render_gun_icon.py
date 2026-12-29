"""Render a transparent clay side-view weapon icon (1024x512) for menu/HUD cards.
Env: CW_BLEND (input .blend), CW_OUT (output PNG)."""
import bpy, math, os
from mathutils import Vector
sc = bpy.context.scene
out = os.environ.get('CW_OUT') or '/tmp/gun_icon.png'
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
sc.cycles.samples = 48
sc.cycles.use_denoising = True
sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.render.image_settings.file_format = 'PNG'
sc.render.image_settings.color_mode = 'RGBA'
sc.render.film_transparent = True
sc.view_settings.view_transform = 'Standard'
sc.view_settings.look = 'None'
sc.view_settings.exposure = 0.0

# Neutral gray clay material on every mesh
clay = bpy.data.materials.new('IconClay')
clay.use_nodes = True
nt = clay.node_tree
bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
bs.inputs['Base Color'].default_value = (0.036, 0.037, 0.034, 1.0)
bs.inputs['Roughness'].default_value = 0.62
bs.inputs['Metallic'].default_value = 0.0
for o in bpy.data.objects:
    if o.type == 'MESH':
        o.hide_render = o.name.startswith(('SMG_Floor', 'TT_', 'shell_', 'gauge_glass'))
        o.data.materials.clear()
        o.data.materials.append(clay)
        for p in o.data.polygons:
            p.use_smooth = True

# Bounds
mn = Vector((1e9, 1e9, 1e9)); mx = Vector((-1e9, -1e9, -1e9))
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    for c in o.bound_box:
        p = o.matrix_world @ Vector(c)
        for i in range(3):
            mn[i] = min(mn[i], p[i]); mx[i] = max(mx[i], p[i])
ctr = (mn + mx) * 0.5
ext = mx - mn

# World soft gray
w = bpy.data.worlds.new('IconWorld'); w.use_nodes = True
wnt = w.node_tree; wnt.nodes.clear()
wo = wnt.nodes.new('ShaderNodeOutputWorld'); wb = wnt.nodes.new('ShaderNodeBackground')
wb.inputs['Color'].default_value = (0.45, 0.46, 0.44, 1.0); wb.inputs['Strength'].default_value = 0.26
wnt.links.new(wb.outputs['Background'], wo.inputs['Surface']); sc.world = w

# Camera side: from +Y looking -Y => muzzle (Blender X=0) appears on the right.
cd = bpy.data.cameras.new('IconCam'); cam = bpy.data.objects.new('IconCam', cd); sc.collection.objects.link(cam)
cd.type = 'ORTHO'
cd.ortho_scale = max(ext.x * 1.24, ext.z * 2.42)
cam.location = (ctr.x, ctr.y + 3.0, ctr.z + 0.0)
d = Vector((ctr.x, ctr.y, ctr.z)) - cam.location
cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam

def area(name, loc, energy, color, sx, sy):
    ld = bpy.data.lights.new(name, 'AREA'); ld.shape = 'RECTANGLE'; ld.size = sx; ld.size_y = sy
    ld.energy = energy * max(0.35, ext.x / 0.95) ** 2; ld.color = color
    lo = bpy.data.objects.new(name, ld); sc.collection.objects.link(lo); lo.location = loc
    dd = Vector((ctr.x, ctr.y, ctr.z)) - Vector(loc)
    lo.rotation_euler = dd.to_track_quat('-Z', 'Y').to_euler()
area('key', (ctr.x + 0.35, ctr.y + 1.3, ctr.z + 0.85), 30, (1.0, 0.97, 0.92), 1.4, 0.8)
area('fill', (ctr.x - 0.55, ctr.y + 1.2, ctr.z + 0.15), 5, (0.86, 0.92, 1.0), 1.2, 1.0)
area('rim', (ctr.x - 0.25, ctr.y + 0.7, ctr.z - 0.9), 8, (0.85, 0.9, 1.0), 1.4, 0.5)

sc.render.resolution_x = 1024
sc.render.resolution_y = 512
sc.render.resolution_percentage = 100
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('ICON_RENDER_OK', out)
