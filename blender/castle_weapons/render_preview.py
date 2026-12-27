"""Quick side-view Cycles preview of a castle weapon blend. Env: CW_BLEND, CW_OUT, CW_SAMPLES."""
import bpy, math, os
from mathutils import Vector
sc = bpy.context.scene
out = os.environ.get('CW_OUT') or '/tmp/cw_preview.png'
samples = int(os.environ.get('CW_SAMPLES', '32'))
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
sc.cycles.samples = samples
sc.cycles.use_denoising = True
sc.cycles.denoiser = 'OPENIMAGEDENOISE'
sc.render.image_settings.file_format = 'JPEG'
sc.render.image_settings.quality = 90
sc.view_settings.view_transform = 'AgX'
sc.view_settings.look = 'AgX - Medium High Contrast'
sc.view_settings.exposure = -0.7
# bounds
mins = Vector((1e9, 1e9, 1e9)); maxs = Vector((-1e9, -1e9, -1e9))
for o in bpy.data.objects:
    if o.type != 'MESH':
        continue
    for c in o.bound_box:
        p = o.matrix_world @ Vector(c)
        for i in range(3):
            mins[i] = min(mins[i], p[i]); maxs[i] = max(maxs[i], p[i])
ctr = (mins + maxs) * 0.5
ext = maxs - mins
# world purple
w = bpy.data.worlds.new('CW_PreviewWorld'); w.use_nodes = True
nt = w.node_tree; nt.nodes.clear()
o = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground')
bg.inputs['Color'].default_value = (0.175, 0.024, 0.34, 1.0); bg.inputs['Strength'].default_value = 1.8
nt.links.new(bg.outputs['Background'], o.inputs['Surface']); sc.world = w
# camera side ortho from -Y (visible side in design)
cd = bpy.data.cameras.new('cam'); cam = bpy.data.objects.new('cam', cd); sc.collection.objects.link(cam)
cd.type = 'ORTHO'; cd.ortho_scale = max(ext.x, ext.z) * 1.18
cam.location = (ctr.x, ctr.y - 3.0, ctr.z)
d = Vector((ctr.x, ctr.y, ctr.z)) - cam.location
cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
sc.camera = cam
# lights
def area(name, loc, energy, color, sx, sy):
    ld = bpy.data.lights.new(name, 'AREA'); ld.shape = 'RECTANGLE'; ld.size = sx; ld.size_y = sy
    ld.energy = energy * max(0.35, ext.x / 0.9) ** 2; ld.color = color
    lo = bpy.data.objects.new(name, ld); sc.collection.objects.link(lo); lo.location = loc
    dd = Vector((ctr.x, ctr.y, ctr.z)) - Vector(loc); lo.rotation_euler = dd.to_track_quat('-Z', 'Y').to_euler()
area('key', (ctr.x - 0.45, ctr.y - 1.3, ctr.z + 0.75), 60, (1.0, 0.9, 0.78), 1.4, 0.8)
area('fill', (ctr.x + 0.65, ctr.y - 1.1, ctr.z + 0.05), 16, (0.8, 0.88, 1.0), 1.2, 1.0)
area('top', (ctr.x, ctr.y - 0.1, ctr.z + 1.1), 35, (1.0, 0.95, 0.88), 1.5, 0.25)
area('rim', (ctr.x + 0.3, ctr.y + 1.2, ctr.z + 0.5), 60, (0.78, 0.88, 1.0), 1.0, 0.3)
sc.render.resolution_x = 1400
sc.render.resolution_y = int(max(400, min(1100, 1400 * (ext.z * 1.55 + 0.15) / (ext.x * 1.25))))
# Hide the loose reload shell prop in presentation renders.
for o in list(bpy.data.objects):
    if o.name.startswith('shell_'):
        o.hide_render = True
sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('CW_RENDER_OK', out)
