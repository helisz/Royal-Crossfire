"""Build dedicated articulated first-person arms/hands for Royal Crossfire.

Run with Blender headless:
  Blender --background --python blender/fp_arms/build_fp_arms.py

Produces glTF binaries in src/assets/models/ for four visual variants:
  fp_arms_specops.glb      (TDM blue / Destiny blue)
  fp_arms_ranger.glb       (TDM red / Zombie red)
  fp_arms_knight_blue.glb  (Castle blue)
  fp_arms_knight_red.glb   (Castle red)

Coordinate convention in the exported GLB (and in the TS rig):
  +X = right, +Y = up, -Z = forward (fingers point along -Z in bind pose).
Both arms are built in a bind pose with shoulders at (+/-0.55, 0, 0),
elbows at (+/-0.55, 0, -0.27), wrists at (+/-0.55, 0, -0.53).
"""
import bpy
import bmesh
import json
import math
import os
from mathutils import Vector, Matrix, Euler

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
LAYOUT = json.load(open(os.path.join(HERE, 'atlas_layout.json')))
TEX_DIR = os.path.join(HERE, 'textures')
OUT_DIR = os.path.join(ROOT, 'src', 'assets', 'models')
os.makedirs(OUT_DIR, exist_ok=True)
os.makedirs(os.path.join(HERE, 'renders'), exist_ok=True)

# ---- canonical skeleton constants (game space, metres) --------------------
ARM_X = 0.55
SHOULDER_Z = 0.0
ELBOW_Z = -0.27
WRIST_Z = -0.53

# finger rest joints are relative to wrist, in canonical hand-local axes.
FINGER_NAMES = ('Thumb', 'Index', 'Middle', 'Ring', 'Pinky')
FINGER_REST = {}  # filled per side: (side, finger) -> dict(joints=[j0,j1,j2,tip], radii=[...])
ARM_BONE_NAMES = {}


def to_bl(p):
    """Game-space (X right, Y up, -Z forward) -> Blender Z-up."""
    return Vector((p[0], -p[2], p[1]))


def normalize(v):
    v = Vector(v)
    l = v.length
    return v / l if l > 1e-9 else Vector((0, 0, -1))


def side_sign(side):
    return 1.0 if side == 'R' else -1.0


def finger_rest(side):
    key = side
    if key in FINGER_REST:
        return FINGER_REST[key]
    sx = side_sign(side)
    thumb_sign = -sx  # right hand thumb is on -X local, left hand thumb on +X local
    out = {}
    # four fingers
    specs = {
        'Index':  (thumb_sign * 0.0300, 0.002, -0.098, (0.032, 0.023, 0.018), 0.0104),
        'Middle': (thumb_sign * 0.0100, 0.003, -0.101, (0.035, 0.026, 0.019), 0.0108),
        'Ring':   (-thumb_sign * 0.0105, 0.002, -0.098, (0.033, 0.024, 0.018), 0.0102),
        'Pinky':  (-thumb_sign * 0.0305, 0.000, -0.090, (0.027, 0.019, 0.016), 0.0092),
    }
    for name, (x, y, z, lens, rad) in specs.items():
        j0 = Vector((x, y, z))
        j1 = j0 + Vector((0, 0, -lens[0]))
        j2 = j1 + Vector((0, 0, -lens[1]))
        tip = j2 + Vector((0, 0, -lens[2]))
        out[name] = {
            'joints': [j0, j1, j2, tip],
            'radii': [rad, rad * 0.96, rad * 0.88, rad * 0.66],
            'seg_lens': list(lens),
        }
    # thumb: starts on the side of the palm and angles forward along the index finger
    t0 = Vector((thumb_sign * 0.037, -0.004, -0.022))
    dirs = [
        Vector((thumb_sign * 0.42, -0.10, -0.90)),
        Vector((-thumb_sign * 0.10, -0.10, -0.99)),
        Vector((-thumb_sign * 0.36, -0.12, -0.93)),
    ]
    lens = (0.034, 0.028, 0.022)
    pts = [t0]
    for d, l in zip(dirs, lens):
        pts.append(pts[-1] + normalize(d) * l)
    out['Thumb'] = {
        'joints': pts,
        'radii': [0.0138, 0.0122, 0.0108, 0.0082],
        'seg_lens': list(lens),
    }
    FINGER_REST[key] = out
    return out


def bone_names(side):
    if side in ARM_BONE_NAMES:
        return ARM_BONE_NAMES[side]
    names = {
        'upper': f'{side}_UpperArm',
        'fore': f'{side}_Forearm',
        'hand': f'{side}_Hand',
    }
    for fn in FINGER_NAMES:
        for i in range(1, 4):
            names[f'{fn}{i}'] = f'{side}_{fn}{i}'
    ARM_BONE_NAMES[side] = names
    return names


# ---- mesh builder ----------------------------------------------------------
class Builder:
    def __init__(self):
        self.verts = []
        self.weights = []
        self.faces = []
        self.face_uvs = []
        self.face_smooth = []

    def add_vert(self, p, weights):
        self.verts.append(Vector(p))
        total = sum(max(0.0, w) for w in weights.values())
        if total <= 1e-8:
            weights = {'R_Hand': 1.0}
            total = 1.0
        self.weights.append({k: max(0.0, v) / total for k, v in weights.items() if v > 1e-5})
        return len(self.verts) - 1

    def add_face(self, idxs, uvs, smooth=True):
        # drop degenerate faces
        if len(set(idxs)) < 3:
            return
        self.faces.append(tuple(idxs))
        self.face_uvs.append(list(uvs))
        self.face_smooth.append(smooth)


def region_uv(region, u, v):
    u0, v0, u1, v1 = LAYOUT['regions'][region]
    u = max(0.0, min(1.0, u))
    v = max(0.0, min(1.0, v))
    return (u0 + (u1 - u0) * u, v0 + (v1 - v0) * v)


def superellipse(angle, rx, ry, n=2.0):
    c, s = math.cos(angle), math.sin(angle)
    if abs(n - 2.0) < 1e-4:
        return c * rx, s * ry
    x = math.copysign(abs(c) ** (2.0 / n), c) * rx
    y = math.copysign(abs(s) ** (2.0 / n), s) * ry
    return x, y


def add_loft(builder, stations, sides, region, cap_start=True, cap_end=True,
             uv_region=None, uv_repeat=(1.0, 1.0), n=2.0, smooth=True):
    """Loft a tube through stations.

    station: dict(center=Vector, rx, ry, weights=dict, tangent=Vector(optional), n=optional, v=optional)
    Returns ring vertex index lists.
    """
    region = uv_region or region
    rings = []
    centers = [Vector(s['center']) for s in stations]
    station_vs = []
    for si, st in enumerate(stations):
        c = centers[si]
        if st.get('tangent') is not None:
            t = normalize(st['tangent'])
        elif si == 0:
            t = normalize(centers[1] - centers[0]) if len(centers) > 1 else Vector((0, 0, -1))
        elif si == len(centers) - 1:
            t = normalize(centers[-1] - centers[-2])
        else:
            t = normalize(centers[si + 1] - centers[si - 1])
        up_hint = Vector(st.get('up', (0, 1, 0)))
        if abs(up_hint.normalized().dot(t)) > 0.97:
            up_hint = Vector((0, 0, 1))
        width_axis = normalize(up_hint.cross(t))
        thick_axis = normalize(t.cross(width_axis))
        rx, ry = st['rx'], st['ry']
        exp = st.get('n', n)
        ring = []
        for i in range(sides):
            ang = 2.0 * math.pi * i / sides
            ox, oy = superellipse(ang, rx, ry, exp)
            p = c + width_axis * ox + thick_axis * oy
            ring.append(builder.add_vert(p, st['weights']))
        rings.append(ring)
        station_vs.append(st.get('v', si / max(1, len(stations) - 1)))

    for si in range(len(rings) - 1):
        a_ring, b_ring = rings[si], rings[si + 1]
        va, vb = station_vs[si], station_vs[si + 1]
        for i in range(sides):
            j = (i + 1) % sides
            u0 = (i / sides) * uv_repeat[0]
            u1 = ((i + 1) / sides) * uv_repeat[0]
            uvs = [
                region_uv(region, u0, va * uv_repeat[1]),
                region_uv(region, u1, va * uv_repeat[1]),
                region_uv(region, u1, vb * uv_repeat[1]),
                region_uv(region, u0, vb * uv_repeat[1]),
            ]
            builder.add_face((a_ring[i], a_ring[j], b_ring[j], b_ring[i]), uvs, smooth)

    if cap_start:
        st = stations[0]
        c = centers[0]
        ci = builder.add_vert(c, st['weights'])
        ring = rings[0]
        for i in range(sides):
            j = (i + 1) % sides
            u0 = (i / sides) * uv_repeat[0]
            u1 = ((i + 1) / sides) * uv_repeat[0]
            uvs = [
                region_uv(region, 0.5 * (u0 + u1), station_vs[0] * uv_repeat[1]),
                region_uv(region, u1, station_vs[0] * uv_repeat[1]),
                region_uv(region, u0, station_vs[0] * uv_repeat[1]),
            ]
            builder.add_face((ci, ring[j], ring[i]), uvs, smooth)
    if cap_end:
        st = stations[-1]
        c = centers[-1]
        ci = builder.add_vert(c, st['weights'])
        ring = rings[-1]
        for i in range(sides):
            j = (i + 1) % sides
            u0 = (i / sides) * uv_repeat[0]
            u1 = ((i + 1) / sides) * uv_repeat[0]
            uvs = [
                region_uv(region, 0.5 * (u0 + u1), station_vs[-1] * uv_repeat[1]),
                region_uv(region, u0, station_vs[-1] * uv_repeat[1]),
                region_uv(region, u1, station_vs[-1] * uv_repeat[1]),
            ]
            builder.add_face((ci, ring[i], ring[j]), uvs, smooth)
    return rings


def add_plate(builder, center, size, region, weights, rot=(0, 0, 0), exp=3.2, bevel=0.34, axis='z'):
    """Rounded chamfered plate/box built as a short superellipse loft."""
    cx, cy, cz = center
    w, h, d = size
    if axis == 'z':
        half = d * 0.5
        # rings along local Z: front bevel, body, back bevel
        rings_def = [
            (-half, w * 0.5 * (1 - bevel * 0.55), h * 0.5 * (1 - bevel * 0.55)),
            (-half + d * bevel * 0.5, w * 0.5, h * 0.5),
            (half - d * bevel * 0.5, w * 0.5, h * 0.5),
            (half, w * 0.5 * (1 - bevel * 0.55), h * 0.5 * (1 - bevel * 0.55)),
        ]
        local_axis = Vector((0, 0, 1))
    elif axis == 'y':
        half = h * 0.5
        rings_def = [
            (-half, w * 0.5 * (1 - bevel * 0.55), d * 0.5 * (1 - bevel * 0.55)),
            (-half + h * bevel * 0.5, w * 0.5, d * 0.5),
            (half - h * bevel * 0.5, w * 0.5, d * 0.5),
            (half, w * 0.5 * (1 - bevel * 0.55), d * 0.5 * (1 - bevel * 0.55)),
        ]
        local_axis = Vector((0, 1, 0))
    else:
        half = w * 0.5
        rings_def = [
            (-half, h * 0.5 * (1 - bevel * 0.55), d * 0.5 * (1 - bevel * 0.55)),
            (-half + w * bevel * 0.5, h * 0.5, d * 0.5),
            (half - w * bevel * 0.5, h * 0.5, d * 0.5),
            (half, h * 0.5 * (1 - bevel * 0.55), d * 0.5 * (1 - bevel * 0.55)),
        ]
        local_axis = Vector((1, 0, 0))
    rotm = Euler(rot, 'XYZ').to_matrix()
    stations = []
    for k, (off, ra, rb) in enumerate(rings_def):
        # local offset along the loft axis; cross-section uses the other two local axes.
        if axis == 'z':
            local_c = Vector((0, 0, off))
            tangent = Vector((0, 0, 1))
            up = Vector((0, 1, 0))
            rx, ry = ra, rb
        elif axis == 'y':
            local_c = Vector((0, off, 0))
            tangent = Vector((0, 1, 0))
            up = Vector((0, 0, 1))
            rx, ry = ra, rb
        else:
            local_c = Vector((off, 0, 0))
            tangent = Vector((1, 0, 0))
            up = Vector((0, 1, 0))
            rx, ry = ra, rb
        c = Vector(center) + rotm @ local_c
        stations.append({
            'center': c,
            'rx': rx, 'ry': ry,
            'weights': weights,
            'tangent': rotm @ tangent,
            'up': rotm @ up,
            'n': exp,
            'v': k / 3.0,
        })
    return add_loft(builder, stations, 10, region, cap_start=True, cap_end=True, n=exp)


def add_finger(builder, variant, side, finger_name, hb, wrist):
    info = finger_rest(side)[finger_name]
    joints = [wrist + p for p in info['joints']]
    radii = info['radii']
    seg_lens = info['seg_lens']
    names = bone_names(side)
    bnames = [names[f'{finger_name}{i}'] for i in (1, 2, 3)]

    # Region per variant
    if variant == 'ranger':
        finger_region = 'skin'
        glove_band = True
    elif variant == 'knight_blue' or variant == 'knight_red':
        finger_region = 'glove'
        glove_band = False
    else:
        finger_region = 'glove'
        glove_band = False

    # Build centerline stations with blended weights near joints.
    total_len = sum(seg_lens)
    stations = []
    def seg_point(seg, t):
        return joints[seg].lerp(joints[seg + 1], t)

    def add_st(key, center, rad, weights, v):
        stations.append({
            'center': center,
            'rx': rad, 'ry': rad * 0.92,
            'weights': weights,
            'tangent': normalize(joints[min(3, key + 1)] - joints[max(0, min(2, key))]),
            'n': 2.15,
            'v': v,
        })

    # base inside palm (partially follows hand for a smooth knuckle crease)
    base_weights = {bnames[0]: 0.82, names['hand']: 0.18}
    add_st(0, seg_point(0, -0.08), radii[0] * 0.98, base_weights, 0.0)
    add_st(0, seg_point(0, 0.12), radii[0] * 1.02, {bnames[0]: 1.0}, 0.08)
    add_st(0, seg_point(0, 0.58), radii[0] * 0.98, {bnames[0]: 1.0}, 0.22)
    add_st(1, seg_point(0, 0.90), radii[1] * 1.03, {bnames[0]: 0.86, bnames[1]: 0.14}, 0.33)
    add_st(1, seg_point(1, 0.06), radii[1] * 1.04, {bnames[0]: 0.35, bnames[1]: 0.65}, 0.38)
    add_st(1, seg_point(1, 0.52), radii[1] * 0.98, {bnames[1]: 1.0}, 0.52)
    add_st(2, seg_point(1, 0.90), radii[2] * 1.02, {bnames[1]: 0.84, bnames[2]: 0.16}, 0.64)
    add_st(2, seg_point(2, 0.06), radii[2] * 1.03, {bnames[1]: 0.32, bnames[2]: 0.68}, 0.69)
    add_st(2, seg_point(2, 0.55), radii[2] * 0.94, {bnames[2]: 1.0}, 0.84)
    add_st(2, seg_point(2, 0.90), radii[2] * 0.80, {bnames[2]: 1.0}, 0.95)
    add_st(3, joints[3], radii[3] * 0.25, {bnames[2]: 1.0}, 1.0)

    add_loft(builder, stations, 8, finger_region, cap_start=True, cap_end=True, n=2.15)

    # fingerless glove knuckle band at the very base for ranger
    if glove_band:
        add_loft(builder, [
            {'center': seg_point(0, -0.06), 'rx': radii[0] * 1.08, 'ry': radii[0] * 1.0,
             'weights': base_weights, 'v': 0.0},
            {'center': seg_point(0, 0.15), 'rx': radii[0] * 1.10, 'ry': radii[0] * 1.02,
             'weights': {bnames[0]: 1.0}, 'v': 1.0},
        ], 8, 'glove', cap_start=False, cap_end=True, n=2.15)

    # Knuckle / dorsal plates for specops & knight gauntlets
    if variant == 'specops' or variant.startswith('knight'):
        plate_region = 'metal' if variant.startswith('knight') else 'plate'
        # For each phalanx, add a small dorsal guard plate hugging +Y side.
        for seg in range(3):
            a = seg_point(seg, 0.20)
            b = seg_point(seg, 0.82)
            mid = (a + b) * 0.5
            seg_dir = normalize(b - a)
            length = (b - a).length * 0.82
            r = radii[seg]
            # Build a small rounded plate lofted along the segment direction, sitting on the back (+Y).
            c = mid + Vector((0, r * 0.82, 0))
            w = r * 1.55
            h = r * 0.62
            # rotated plate: local Z along segment dir, local Y toward +Y-ish
            zax = seg_dir
            yax = Vector((0, 1, 0))
            xax = normalize(yax.cross(zax))
            yax = normalize(zax.cross(xax))
            mat = Matrix((xax, yax, zax)).transposed()
            rot = mat.to_euler('XYZ')
            add_plate(builder, c, (w, h, length), plate_region, {bnames[seg]: 1.0},
                      rot=(rot.x, rot.y, rot.z), axis='z', exp=2.8, bevel=0.45)


def add_arm(builder, variant, side):
    sx = side_sign(side)
    x = sx * ARM_X
    names = bone_names(side)
    wrist = Vector((x, 0, WRIST_Z))
    elbow = Vector((x, 0, ELBOW_Z))
    shoulder = Vector((x, 0, SHOULDER_Z))

    is_knight = variant.startswith('knight')
    is_ranger = variant == 'ranger'
    upper_w = {names['upper']: 1.0}
    fore_w = {names['fore']: 1.0}
    elbow_w = {names['upper']: 0.52, names['fore']: 0.48}
    hand_w = {names['hand']: 1.0}

    # ---------- upper sleeve (mostly off-screen, but visible on wide views) ----------
    if is_ranger:
        add_loft(builder, [
            {'center': Vector((x, 0, 0.035)), 'rx': 0.054, 'ry': 0.052, 'weights': upper_w, 'v': 0.0},
            {'center': Vector((x, 0, -0.06)), 'rx': 0.058, 'ry': 0.055, 'weights': upper_w, 'v': 0.25},
            {'center': Vector((x, 0, -0.16)), 'rx': 0.054, 'ry': 0.052, 'weights': upper_w, 'v': 0.55},
            {'center': Vector((x, 0, -0.245)), 'rx': 0.049, 'ry': 0.047, 'weights': upper_w, 'v': 0.85},
            {'center': Vector((x, 0, -0.268)), 'rx': 0.051, 'ry': 0.049, 'weights': upper_w, 'v': 1.0},
        ], 12, 'cloth', cap_start=True, cap_end=True, n=2.7)
        # rolled-up thick shirt cuff
        add_loft(builder, [
            {'center': Vector((x, 0, -0.235)), 'rx': 0.056, 'ry': 0.054, 'weights': upper_w, 'v': 0.0},
            {'center': Vector((x, 0, -0.255)), 'rx': 0.063, 'ry': 0.060, 'weights': upper_w, 'v': 0.3},
            {'center': Vector((x, 0, -0.300)), 'rx': 0.061, 'ry': 0.058, 'weights': upper_w, 'v': 0.75},
            {'center': Vector((x, 0, -0.318)), 'rx': 0.054, 'ry': 0.052, 'weights': upper_w, 'v': 1.0},
        ], 12, 'cloth', cap_start=True, cap_end=True, n=2.8)
    elif is_knight:
        add_loft(builder, [
            {'center': Vector((x, 0, 0.035)), 'rx': 0.053, 'ry': 0.051, 'weights': upper_w, 'v': 0.0},
            {'center': Vector((x, 0, -0.07)), 'rx': 0.056, 'ry': 0.054, 'weights': upper_w, 'v': 0.3},
            {'center': Vector((x, 0, -0.17)), 'rx': 0.050, 'ry': 0.048, 'weights': upper_w, 'v': 0.65},
            {'center': Vector((x, 0, -0.245)), 'rx': 0.045, 'ry': 0.043, 'weights': upper_w, 'v': 1.0},
        ], 12, 'cloth', cap_start=True, cap_end=True, n=2.7)
        # team accent cloth band on upper arm
        add_loft(builder, [
            {'center': Vector((x, 0, -0.105)), 'rx': 0.057, 'ry': 0.055, 'weights': upper_w, 'v': 0.0},
            {'center': Vector((x, 0, -0.135)), 'rx': 0.059, 'ry': 0.057, 'weights': upper_w, 'v': 0.5},
            {'center': Vector((x, 0, -0.16)), 'rx': 0.056, 'ry': 0.054, 'weights': upper_w, 'v': 1.0},
        ], 12, 'accent', cap_start=True, cap_end=True, n=2.8)
        # metal rerebrace / elbow cop
        add_loft(builder, [
            {'center': Vector((x, 0, -0.185)), 'rx': 0.048, 'ry': 0.046, 'weights': elbow_w, 'v': 0.0},
            {'center': Vector((x, 0, -0.215)), 'rx': 0.055, 'ry': 0.053, 'weights': elbow_w, 'v': 0.3},
            {'center': Vector((x, 0, -0.265)), 'rx': 0.053, 'ry': 0.051, 'weights': elbow_w, 'v': 0.7},
            {'center': Vector((x, 0, -0.305)), 'rx': 0.047, 'ry': 0.045, 'weights': fore_w, 'v': 1.0},
        ], 12, 'metal', cap_start=True, cap_end=True, n=2.9)
    else:
        add_loft(builder, [
            {'center': Vector((x, 0, 0.035)), 'rx': 0.050, 'ry': 0.049, 'weights': upper_w, 'v': 0.0},
            {'center': Vector((x, 0, -0.07)), 'rx': 0.053, 'ry': 0.051, 'weights': upper_w, 'v': 0.3},
            {'center': Vector((x, 0, -0.17)), 'rx': 0.049, 'ry': 0.047, 'weights': upper_w, 'v': 0.7},
            {'center': Vector((x, 0, -0.26)), 'rx': 0.044, 'ry': 0.042, 'weights': upper_w, 'v': 1.0},
        ], 12, 'cloth', cap_start=True, cap_end=True, n=2.7)
        # blue accent stripe near elbow
        add_loft(builder, [
            {'center': Vector((x, 0, -0.205)), 'rx': 0.051, 'ry': 0.049, 'weights': upper_w, 'v': 0.0},
            {'center': Vector((x, 0, -0.228)), 'rx': 0.052, 'ry': 0.050, 'weights': upper_w, 'v': 0.5},
            {'center': Vector((x, 0, -0.248)), 'rx': 0.049, 'ry': 0.047, 'weights': upper_w, 'v': 1.0},
        ], 12, 'accent', cap_start=True, cap_end=True, n=2.8)

    # Soft elbow ball hides any seam when the rigid upper/forearm pieces bend.
    elbow_region = 'metal' if is_knight else ('cloth' if not is_ranger else 'cloth')
    add_loft(builder, [
        {'center': Vector((x, 0, -0.230)), 'rx': 0.036, 'ry': 0.034, 'weights': elbow_w, 'v': 0.0},
        {'center': Vector((x, 0, -0.252)), 'rx': 0.049, 'ry': 0.047, 'weights': elbow_w, 'v': 0.3},
        {'center': Vector((x, 0, -0.282)), 'rx': 0.049, 'ry': 0.047, 'weights': elbow_w, 'v': 0.65},
        {'center': Vector((x, 0, -0.318)), 'rx': 0.038, 'ry': 0.036, 'weights': elbow_w, 'v': 1.0},
    ], 12, elbow_region, cap_start=True, cap_end=True, n=2.2)

    # ---------- forearm ----------
    if is_ranger:
        # bare tan forearm
        add_loft(builder, [
            {'center': Vector((x, 0, -0.295)), 'rx': 0.041, 'ry': 0.039, 'weights': fore_w, 'v': 0.0},
            {'center': Vector((x, 0, -0.345)), 'rx': 0.044, 'ry': 0.042, 'weights': fore_w, 'v': 0.22},
            {'center': Vector((x, 0, -0.42)), 'rx': 0.038, 'ry': 0.036, 'weights': fore_w, 'v': 0.55},
            {'center': Vector((x, 0, -0.49)), 'rx': 0.031, 'ry': 0.029, 'weights': fore_w, 'v': 0.86},
            {'center': Vector((x, 0, -0.535)), 'rx': 0.029, 'ry': 0.027, 'weights': fore_w, 'v': 1.0},
        ], 12, 'skin', cap_start=True, cap_end=True, n=2.5)
        # layered red cloth wrist wraps
        for z0, z1, r0, r1 in [
            (-0.445, -0.475, 0.037, 0.034),
            (-0.470, -0.502, 0.034, 0.032),
            (-0.498, -0.530, 0.033, 0.031),
            (-0.524, -0.548, 0.032, 0.029),
        ]:
            add_loft(builder, [
                {'center': Vector((x, 0, z0)), 'rx': r0, 'ry': r0 * 0.93, 'weights': fore_w, 'v': 0.0},
                {'center': Vector((x, 0, (z0 + z1) * 0.5)), 'rx': max(r0, r1) * 1.05, 'ry': max(r0, r1) * 0.97, 'weights': fore_w, 'v': 0.5},
                {'center': Vector((x, 0, z1)), 'rx': r1, 'ry': r1 * 0.93, 'weights': fore_w, 'v': 1.0},
            ], 12, 'wraps', cap_start=True, cap_end=True, n=2.6)
    else:
        # inner sleeve / dark under-cuff
        base_region = 'cloth' if not is_knight else 'dark'
        add_loft(builder, [
            {'center': Vector((x, 0, -0.265)), 'rx': 0.043, 'ry': 0.041, 'weights': fore_w, 'v': 0.0},
            {'center': Vector((x, 0, -0.36)), 'rx': 0.043, 'ry': 0.041, 'weights': fore_w, 'v': 0.3},
            {'center': Vector((x, 0, -0.47)), 'rx': 0.035, 'ry': 0.033, 'weights': fore_w, 'v': 0.75},
            {'center': Vector((x, 0, -0.548)), 'rx': 0.032, 'ry': 0.030, 'weights': fore_w, 'v': 1.0},
        ], 12, base_region, cap_start=True, cap_end=True, n=2.7)

        if is_knight:
            # articulated steel vambrace with flared cuff
            add_loft(builder, [
                {'center': Vector((x, 0, -0.295)), 'rx': 0.050, 'ry': 0.048, 'weights': fore_w, 'v': 0.0},
                {'center': Vector((x, 0, -0.325)), 'rx': 0.055, 'ry': 0.053, 'weights': fore_w, 'v': 0.14},
                {'center': Vector((x, 0, -0.40)), 'rx': 0.047, 'ry': 0.045, 'weights': fore_w, 'v': 0.4},
                {'center': Vector((x, 0, -0.475)), 'rx': 0.041, 'ry': 0.039, 'weights': fore_w, 'v': 0.68},
                {'center': Vector((x, 0, -0.520)), 'rx': 0.039, 'ry': 0.037, 'weights': fore_w, 'v': 0.88},
                {'center': Vector((x, 0, -0.548)), 'rx': 0.043, 'ry': 0.041, 'weights': fore_w, 'v': 1.0},
            ], 12, 'metal', cap_start=True, cap_end=True, n=2.75)
            # raised dorsal plate ridge
            add_plate(builder, (x, 0.045, -0.395), (0.042, 0.024, 0.195), 'plate', fore_w, rot=(0, 0, 0), axis='z', exp=3.2, bevel=0.35)
            # team accent stripe on outer side of vambrace
            add_plate(builder, (x + sx * 0.047, 0.0, -0.39), (0.009, 0.018, 0.105), 'accent', fore_w, rot=(0, 0, 0), axis='z', exp=3.0, bevel=0.4)
            # leather strap near wrist
            add_loft(builder, [
                {'center': Vector((x, 0, -0.492)), 'rx': 0.043, 'ry': 0.041, 'weights': fore_w, 'v': 0.0},
                {'center': Vector((x, 0, -0.512)), 'rx': 0.045, 'ry': 0.043, 'weights': fore_w, 'v': 0.5},
                {'center': Vector((x, 0, -0.532)), 'rx': 0.042, 'ry': 0.040, 'weights': fore_w, 'v': 1.0},
            ], 12, 'wraps', cap_start=True, cap_end=True, n=2.7)
            # rivets on vambrace
            for rz in (-0.335, -0.445):
                for ang in (-0.9, 0.9):
                    px = x + math.sin(ang) * 0.049
                    py = math.cos(ang) * 0.046
                    add_plate(builder, (px, py, rz), (0.011, 0.011, 0.011), 'plate', fore_w, axis='y', exp=2.0, bevel=0.55)
        else:
            # Spec-Ops armored blue-steel bracer shell
            add_loft(builder, [
                {'center': Vector((x, 0, -0.315)), 'rx': 0.048, 'ry': 0.046, 'weights': fore_w, 'v': 0.0},
                {'center': Vector((x, 0, -0.340)), 'rx': 0.052, 'ry': 0.050, 'weights': fore_w, 'v': 0.14},
                {'center': Vector((x, 0, -0.42)), 'rx': 0.047, 'ry': 0.045, 'weights': fore_w, 'v': 0.48},
                {'center': Vector((x, 0, -0.50)), 'rx': 0.039, 'ry': 0.037, 'weights': fore_w, 'v': 0.84},
                {'center': Vector((x, 0, -0.532)), 'rx': 0.037, 'ry': 0.035, 'weights': fore_w, 'v': 1.0},
            ], 12, 'metal', cap_start=True, cap_end=True, n=2.8)
            # accent trim rings
            add_loft(builder, [
                {'center': Vector((x, 0, -0.328)), 'rx': 0.051, 'ry': 0.049, 'weights': fore_w, 'v': 0.0},
                {'center': Vector((x, 0, -0.352)), 'rx': 0.054, 'ry': 0.052, 'weights': fore_w, 'v': 0.5},
                {'center': Vector((x, 0, -0.372)), 'rx': 0.050, 'ry': 0.048, 'weights': fore_w, 'v': 1.0},
            ], 12, 'accent', cap_start=True, cap_end=True, n=2.8)
            add_loft(builder, [
                {'center': Vector((x, 0, -0.498)), 'rx': 0.041, 'ry': 0.039, 'weights': fore_w, 'v': 0.0},
                {'center': Vector((x, 0, -0.518)), 'rx': 0.043, 'ry': 0.041, 'weights': fore_w, 'v': 0.5},
                {'center': Vector((x, 0, -0.540)), 'rx': 0.039, 'ry': 0.037, 'weights': fore_w, 'v': 1.0},
            ], 12, 'wraps', cap_start=True, cap_end=True, n=2.7)
            # dorsal bracer ridge plate
            add_plate(builder, (x, 0.045, -0.42), (0.044, 0.026, 0.16), 'plate', fore_w, axis='z', exp=3.2, bevel=0.35)
            add_plate(builder, (x + sx * 0.048, 0.0, -0.42), (0.012, 0.032, 0.12), 'accent', fore_w, axis='z', exp=3.0, bevel=0.4)

    # ---------- hand palm ----------
    # local wrist frame: palm from z +0.015 to -0.103
    palm_stations = [
        {'center': wrist + Vector((0, -0.001, 0.016)), 'rx': 0.029, 'ry': 0.023, 'weights': hand_w, 'v': 0.0},
        {'center': wrist + Vector((0, -0.002, -0.006)), 'rx': 0.033, 'ry': 0.025, 'weights': hand_w, 'v': 0.15},
        {'center': wrist + Vector((0, -0.003, -0.032)), 'rx': 0.039, 'ry': 0.025, 'weights': hand_w, 'v': 0.36},
        {'center': wrist + Vector((0, -0.004, -0.060)), 'rx': 0.044, 'ry': 0.023, 'weights': hand_w, 'v': 0.58},
        {'center': wrist + Vector((0, -0.003, -0.085)), 'rx': 0.045, 'ry': 0.021, 'weights': hand_w, 'v': 0.78},
        {'center': wrist + Vector((0, -0.001, -0.101)), 'rx': 0.043, 'ry': 0.018, 'weights': hand_w, 'v': 1.0},
    ]
    for st in palm_stations:
        st['tangent'] = Vector((0, 0, -1))
        st['up'] = Vector((0, 1, 0))
        st['n'] = 3.0
    palm_region = 'glove'
    add_loft(builder, palm_stations, 12, palm_region, cap_start=True, cap_end=True, n=3.0)

    # thenar / thumb base bulge
    tsign = -side_sign(side)
    tb0 = wrist + Vector((tsign * 0.026, -0.006, -0.014))
    tb1 = wrist + Vector((tsign * 0.047, -0.004, -0.032))
    tb_dir = normalize(tb1 - tb0)
    add_loft(builder, [
        {'center': tb0, 'rx': 0.020, 'ry': 0.018,
         'weights': {names['hand']: 1.0}, 'tangent': tb_dir, 'v': 0.0, 'n': 2.3},
        {'center': (tb0 + tb1) * 0.5 + Vector((tsign * 0.003, -0.002, 0)), 'rx': 0.021, 'ry': 0.019,
         'weights': {names['hand']: 1.0}, 'tangent': tb_dir, 'v': 0.5, 'n': 2.3},
        {'center': tb1, 'rx': 0.016, 'ry': 0.015,
         'weights': {names['hand']: 0.5, names['Thumb1']: 0.5}, 'tangent': tb_dir, 'v': 1.0, 'n': 2.3},
    ], 10, palm_region, cap_start=True, cap_end=True, n=2.3)

    # ---------- fingers ----------
    for fn in FINGER_NAMES:
        add_finger(builder, variant, side, fn, wrist, wrist)

    # ---------- back-of-hand details ----------
    if is_knight:
        # steel back-of-hand plate + team enamel accent + rivets
        add_plate(builder, wrist + Vector((0, 0.022, -0.061)), (0.074, 0.016, 0.058), 'metal', hand_w, axis='y', exp=3.2, bevel=0.4)
        add_plate(builder, wrist + Vector((0, 0.031, -0.056)), (0.034, 0.010, 0.038), 'plate', hand_w, axis='y', exp=3.0, bevel=0.45)
        add_plate(builder, wrist + Vector((0, 0.030, -0.082)), (0.070, 0.012, 0.022), 'plate', hand_w, axis='y', exp=3.0, bevel=0.4)
        for rx_ in (-0.030, 0.030):
            for rz_ in (-0.040, -0.078):
                add_plate(builder, wrist + Vector((rx_, 0.032, rz_)), (0.010, 0.010, 0.010), 'plate', hand_w, axis='y', exp=2.0, bevel=0.55)
        # wrist cuff flare
        add_loft(builder, [
            {'center': wrist + Vector((0, 0, 0.010)), 'rx': 0.036, 'ry': 0.030, 'weights': hand_w, 'v': 0.0},
            {'center': wrist + Vector((0, 0, -0.004)), 'rx': 0.038, 'ry': 0.031, 'weights': hand_w, 'v': 0.5},
            {'center': wrist + Vector((0, 0, -0.018)), 'rx': 0.034, 'ry': 0.028, 'weights': hand_w, 'v': 1.0},
        ], 12, 'metal', cap_start=True, cap_end=True, n=2.8)
    elif is_ranger:
        # brown fingerless glove back strap + red hand wrap
        add_plate(builder, wrist + Vector((0, 0.019, -0.060)), (0.072, 0.018, 0.038), 'glove', hand_w, axis='y', exp=3.2, bevel=0.42)
        add_plate(builder, wrist + Vector((0, 0.027, -0.062)), (0.060, 0.010, 0.020), 'dark', hand_w, axis='y', exp=3.0, bevel=0.4)
        add_loft(builder, [
            {'center': wrist + Vector((0, 0, 0.010)), 'rx': 0.036, 'ry': 0.029, 'weights': hand_w, 'v': 0.0},
            {'center': wrist + Vector((0, 0, -0.004)), 'rx': 0.038, 'ry': 0.031, 'weights': hand_w, 'v': 0.5},
            {'center': wrist + Vector((0, 0, -0.018)), 'rx': 0.035, 'ry': 0.028, 'weights': hand_w, 'v': 1.0},
        ], 12, 'wraps', cap_start=True, cap_end=True, n=2.7)
    else:
        # Spec-Ops armored knuckle plate + bright blue accent strip
        add_plate(builder, wrist + Vector((0, 0.021, -0.064)), (0.072, 0.017, 0.046), 'metal', hand_w, axis='y', exp=3.2, bevel=0.4)
        add_plate(builder, wrist + Vector((0, 0.031, -0.056)), (0.026, 0.010, 0.032), 'accent', hand_w, axis='y', exp=3.0, bevel=0.45)
        # knuckle guard bumps above finger bases
        tsign = -side_sign(side)
        for kx in (tsign * 0.030, tsign * 0.010, -tsign * 0.0105, -tsign * 0.0305):
            add_plate(builder, wrist + Vector((kx, 0.021, -0.092)), (0.016, 0.014, 0.024), 'plate', hand_w, axis='y', exp=2.4, bevel=0.5)
        # wrist strap
        add_loft(builder, [
            {'center': wrist + Vector((0, 0, 0.010)), 'rx': 0.035, 'ry': 0.028, 'weights': hand_w, 'v': 0.0},
            {'center': wrist + Vector((0, 0, -0.004)), 'rx': 0.037, 'ry': 0.030, 'weights': hand_w, 'v': 0.5},
            {'center': wrist + Vector((0, 0, -0.018)), 'rx': 0.034, 'ry': 0.027, 'weights': hand_w, 'v': 1.0},
        ], 12, 'dark', cap_start=True, cap_end=True, n=2.7)


def build_variant(variant):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    b = Builder()
    for side in ('R', 'L'):
        add_arm(b, variant, side)

    # --- create armature ---
    arm_data = bpy.data.armatures.new(f'ARM_FpArms_{variant}')
    arm_obj = bpy.data.objects.new(f'ARM_FpArms_{variant}', arm_data)
    bpy.context.scene.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones
    created = {}

    def add_bone(name, head_game, tail_game):
        bone = eb.new(name)
        bone.head = to_bl(head_game)
        bone.tail = to_bl(tail_game)
        bone.roll = 0.0
        bone.parent = None
        bone.use_connect = False
        created[name] = bone
        return bone

    for side in ('R', 'L'):
        sx = side_sign(side)
        x = sx * ARM_X
        names = bone_names(side)
        wrist = Vector((x, 0, WRIST_Z))
        elbow = Vector((x, 0, ELBOW_Z))
        shoulder = Vector((x, 0, SHOULDER_Z))
        add_bone(names['upper'], shoulder, elbow)
        add_bone(names['fore'], elbow, wrist)
        add_bone(names['hand'], wrist, wrist + Vector((0, 0, -0.085)))
        info = finger_rest(side)
        for fn in FINGER_NAMES:
            joints = info[fn]['joints']
            for i in range(3):
                nm = names[f'{fn}{i + 1}']
                head = wrist + joints[i]
                tail = wrist + joints[i + 1] if i < 2 else wrist + joints[3]
                add_bone(nm, head, tail)
    bpy.ops.object.mode_set(mode='OBJECT')

    # --- create mesh ---
    mesh = bpy.data.meshes.new(f'SM_FpArms_{variant}')
    mesh.from_pydata([tuple(to_bl(v)) for v in b.verts], [], b.faces)
    mesh.update()
    # per-loop UVs
    uv_layer = mesh.uv_layers.new(name='UVMap')
    for poly_index, poly in enumerate(mesh.polygons):
        for loop_index in poly.loop_indices:
            # match loop order to face order
            vl = mesh.loops[loop_index].vertex_index
            # find which corner of this face corresponds to vl
            fi = poly_index
            face = b.faces[fi]
            corner = face.index(vl) if vl in face else 0
            uv = b.face_uvs[fi][corner]
            uv_layer.data[loop_index].uv = uv
        poly.use_smooth = b.face_smooth[poly_index]

    mesh_obj = bpy.data.objects.new(f'SM_FpArms_{variant}', mesh)
    bpy.context.scene.collection.objects.link(mesh_obj)
    mesh_obj.parent = arm_obj
    mod = mesh_obj.modifiers.new('Armature', 'ARMATURE')
    mod.object = arm_obj

    # vertex groups
    all_bones = set()
    for side in ('R', 'L'):
        names = bone_names(side)
        all_bones.update(names.values())
    for bn in sorted(all_bones):
        mesh_obj.vertex_groups.new(name=bn)
    for vi, w in enumerate(b.weights):
        for bn, wt in w.items():
            if bn not in mesh_obj.vertex_groups:
                mesh_obj.vertex_groups.new(name=bn)
            mesh_obj.vertex_groups[bn].add([vi], wt, 'REPLACE')

    # recalc outward normals per closed shell
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    # material with atlas texture
    tex_path = os.path.join(TEX_DIR, f'fp_arms_{variant}.png')
    img = bpy.data.images.load(tex_path)
    mat = bpy.data.materials.new(f'MAT_FpArms_{variant}')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    bsdf.inputs['Roughness'].default_value = 0.82
    bsdf.inputs['Metallic'].default_value = 0.05
    tex_node = nt.nodes.new('ShaderNodeTexImage')
    tex_node.image = img
    nt.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
    mesh.materials.append(mat)

    # export
    out_path = os.path.join(OUT_DIR, f'fp_arms_{variant}.glb')
    for o in list(bpy.context.scene.objects):
        o.select_set(o in (arm_obj, mesh_obj))
    bpy.context.view_layer.objects.active = arm_obj
    kwargs = dict(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_apply=False,
        export_yup=True,
        export_materials='EXPORT',
        export_image_format='WEBP',
        export_image_quality=90,
        export_cameras=False,
        export_lights=False,
        export_animations=False,
        export_extras=False,
        export_skins=True,
        export_normals=True,
        export_texcoords=True,
        export_tangents=False,
        export_morph=False,
    )
    wm = bpy.context.window_manager
    win = wm.windows[0] if wm.windows else None
    okw = dict(active_object=arm_obj, object=arm_obj, selected_objects=[arm_obj, mesh_obj],
               selected_editable_objects=[arm_obj, mesh_obj], scene=bpy.context.scene, view_layer=bpy.context.view_layer)
    if win is not None:
        okw['window'] = win; okw['screen'] = win.screen
        if win.screen.areas:
            okw['area'] = win.screen.areas[0]
    with bpy.context.temp_override(**okw):
        try:
            bpy.ops.export_scene.gltf(**kwargs)
        except TypeError as e:
            print('export TypeError', e)
            for k in ('export_skins', 'export_normals', 'export_texcoords', 'export_tangents', 'export_extras', 'export_animations', 'export_lights', 'export_cameras', 'export_morph'):
                kwargs.pop(k, None)
            bpy.ops.export_scene.gltf(**kwargs)
    tris = sum(len(p.vertices) - 2 for p in mesh.polygons)
    print('EXPORTED', variant, out_path, os.path.getsize(out_path), 'verts', len(mesh.vertices), 'tris', tris, 'bones', len(arm_data.bones))
    return arm_obj, mesh_obj


def main():
    for variant in LAYOUT['variants'].keys():
        build_variant(variant)
    # keep a blend of the last variant? save separate blends for reference
    blend_dir = HERE
    # Save each variant blend by rebuilding? Simpler: save current as knight_red; previews generated separately.
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(blend_dir, 'fp_arms.blend'))
    print('FP_ARMS_BUILD_OK')


if __name__ == '__main__':
    main()
