"""Shared procedural modeling helpers for the de-castle steampunk weapon set.

Reuses the proven SMG hard-surface helpers (revolve / loft / sweep / boolean / knurl)
and procedural PBR material library, and adds gauges, rivets, bullets, and low-LOD
pruning used by the four new castle gun builders.
"""
import bpy
import bmesh
import fnmatch
import math
import os
import sys
from mathutils import Vector, Matrix, Quaternion

HERE = os.path.dirname(os.path.abspath(__file__))
SMG_DIR = os.path.abspath(os.path.join(HERE, '..', 'smg'))
if SMG_DIR not in sys.path:
    sys.path.insert(0, SMG_DIR)
import smg_lib as L  # noqa: E402
import smg_materials as SM  # noqa: E402

LOW = L.LOD < 0.6


def _mirror_profile(prof, sy):
    return [(u * sy, r) for (u, r) in prof]


class Builder:
    def __init__(self, weapon_name):
        self.name = weapon_name
        self.scene = L.reset_scene()
        self.M = SM.build_materials()
        self.ALL = []
        self.screw_cache = {}
        self.rivet_cache = {}
        self.low_keep_prefixes = ('mag_', 'slide_', 'bolt_', 'pump_')

    def reg(self, obj, name=None):
        if name:
            obj.name = name
        self.ALL.append(obj)
        return obj

    # ---- fasteners --------------------------------------------------------
    def screw(self, name, x, y, z, r, mat, facing=-1, angle_deg=0.0):
        key = (round(r, 5), mat.name)
        if key not in self.screw_cache:
            h = r * 0.42
            if LOW:
                prof = [(0, r * 0.72), (h * 0.35, r * 0.95), (h, r * 0.86)]
                tmp = L.revolve('tpl_screw', prof, 'Z', mat, segs=8, sharp_deg=40.0, caps=True)
            else:
                prof = [(0, 0), (0, r * 0.97), (h * 0.22, r), (h * 0.72, r), (h, r * 0.84), (h, 0)]
                tmp = L.revolve('tpl_screw', prof, 'Z', mat, segs=32, sharp_deg=32.0)
                bm = bmesh.new()
                L.box_bm(bm, -r * 1.35, r * 1.35, -r * 0.14, r * 0.14, h - r * 0.34, h + 0.002, bevel=0)
                cut = L.obj_from_bm('slot_cut', bm, None, sharp_deg=None)
                L.boolean_diff(tmp, cut)
            me = tmp.data
            me.name = 'screw_mesh'
            bpy.data.objects.remove(tmp, do_unlink=True)
            self.screw_cache[key] = me
        o = bpy.data.objects.new(name, self.screw_cache[key])
        bpy.context.scene.collection.objects.link(o)
        rx = math.radians(90) * (-facing)
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = Quaternion((1, 0, 0), rx) @ Quaternion((0, 0, 1), math.radians(angle_deg))
        o.location = (x, y, z)
        return self.reg(o)

    def rivet(self, name, x, y, z, r, mat, facing=-1):
        key = (round(r, 5), mat.name)
        if key not in self.rivet_cache:
            h = r * 0.72
            prof = [(0, 0), (0, r), (h * 0.32, r), (h * 0.68, r * 0.86), (h * 0.92, r * 0.55), (h, 0)]
            tmp = L.revolve('tpl_rivet', prof, 'Z', mat, segs=(8 if LOW else 24), sharp_deg=40.0)
            me = tmp.data
            me.name = 'rivet_mesh'
            bpy.data.objects.remove(tmp, do_unlink=True)
            self.rivet_cache[key] = me
        o = bpy.data.objects.new(name, self.rivet_cache[key])
        bpy.context.scene.collection.objects.link(o)
        rx = math.radians(90) * (-facing)
        o.rotation_mode = 'QUATERNION'
        o.rotation_quaternion = Quaternion((1, 0, 0), rx)
        o.location = (x, y, z)
        return self.reg(o)

    def screw_pair(self, name, x, y_surf, z, r, mat, angle_deg=0.0):
        for sy in (-1, 1):
            self.screw(f'{name}_{"r" if sy > 0 else "l"}', x, sy * y_surf, z, r, mat, facing=sy, angle_deg=angle_deg)

    def rivet_pair(self, name, x, y_surf, z, r, mat):
        for sy in (-1, 1):
            self.rivet(f'{name}_{"r" if sy > 0 else "l"}', x, sy * y_surf, z, r, mat, facing=sy)

    # ---- wrappers ---------------------------------------------------------
    def box(self, name, x0, x1, y0, y1, z0, z1, mat, bevel=0.0012, segs=2, sharp_deg=35.0):
        return self.reg(L.box(name, x0, x1, y0, y1, z0, z1, mat, bevel=bevel, segs=segs, sharp_deg=sharp_deg))

    def sym_box(self, name, x0, x1, half_y, z0, z1, mat, bevel=0.0012, segs=2, sharp_deg=35.0):
        return self.box(name, x0, x1, -half_y, half_y, z0, z1, mat, bevel=bevel, segs=segs, sharp_deg=sharp_deg)

    def prism(self, name, pts_xz, y0, y1, mat, bevel=0.0012, segs=2, sharp_deg=35.0):
        return self.reg(L.prism_y(name, pts_xz, y0, y1, mat, bevel=bevel, segs=segs, sharp_deg=sharp_deg))

    def sym_prism(self, name, pts_xz, half_y, mat, bevel=0.0012, segs=2, sharp_deg=35.0):
        return self.prism(name, pts_xz, -half_y, half_y, mat, bevel=bevel, segs=segs, sharp_deg=sharp_deg)

    def revolve(self, name, profile, axis, mat, segs=64, closed=False, sharp_deg=38.0, caps=False, loc=(0, 0, 0)):
        return self.reg(L.revolve(name, profile, axis, mat, segs=segs, closed=closed, sharp_deg=sharp_deg, caps=caps, loc=loc))

    def cyl_x(self, name, x0, x1, y, z, r, mat, segs=48, bevel=0.0008):
        return self.reg(L.cylinder(name, 'X', x0, x1, (y, z), r, mat, segs=segs, bevel=bevel))

    def cyl_y(self, name, y0, y1, x, z, r, mat, segs=36, bevel=0.0006):
        return self.reg(L.cylinder(name, 'Y', min(y0, y1), max(y0, y1), (x, z), r, mat, segs=segs, bevel=bevel))

    def cyl_z(self, name, z0, z1, x, y, r, mat, segs=36, bevel=0.0006):
        return self.reg(L.cylinder(name, 'Z', z0, z1, (x, y), r, mat, segs=segs, bevel=bevel))

    def tube(self, name, points, radius, mat, segs=14, samples=8, closed=False, sharp_deg=60.0):
        return self.reg(L.sweep_tube(name, points, radius, mat, segs=segs, samples=samples, closed=closed, sharp_deg=sharp_deg))

    def bar(self, name, points_xz, half_y, half_n, mat, samples=8, closed=False, offset_y=0.0, sharp_deg=42.0):
        return self.reg(L.sweep_bar_xz(name, points_xz, half_y, half_n, mat, samples=samples, closed=closed, offset_y=offset_y, sharp_deg=sharp_deg))

    def loft_x(self, name, sections, mat, n=2.6, samples=28, sharp_deg=55.0, cap=True):
        return self.reg(L.loft_x(name, sections, mat, n=n, samples=samples, sharp_deg=sharp_deg, cap=cap))

    def loft_z(self, name, sections, mat, n=2.6, samples=28, sharp_deg=55.0, cap=True):
        return self.reg(L.loft_z(name, sections, mat, n=n, samples=samples, sharp_deg=sharp_deg, cap=cap))

    def knurl(self, name, axis, u0, u1, offset, r, mat, peaks_u=22, peaks_v=3, amp=0.0006, segs=120, rows=8):
        return self.reg(L.knurled_band(name, axis, u0, u1, offset, r, mat, peaks_u=peaks_u, peaks_v=peaks_v,
                                       amp=amp, segs=segs, rows=rows, sharp_deg=65.0))

    # ---- gauge (both sides unless facing specified) -----------------------
    def gauge(self, name, x, z, r, y_surf, mat_bezel=None, facing=0):
        mat_b = mat_bezel or self.M['brass']
        sides = (facing,) if facing else (-1, 1)
        for sy in sides:
            tag = f'{name}_{"r" if sy > 0 else "l"}'
            base = sy * (y_surf - r * 0.02)
            outer = sy * (y_surf + r * 0.34)
            def bu(du):
                return base + sy * (r * du)
            bez_prof = [
                (bu(0.00), r * 0.76), (bu(0.00), r * 0.95), (bu(0.09), r * 1.0),
                (bu(0.28), r * 1.0), (bu(0.35), r * 0.93), (bu(0.31), r * 0.82),
                (bu(0.18), r * 0.77),
            ]
            self.revolve(f'gauge_bezel_{tag}', bez_prof, 'Y', mat_b, segs=64, closed=True, sharp_deg=34.0, loc=(x, 0, z))
            face_y = bu(0.20)
            self.cyl_y(f'gauge_face_{tag}', face_y - sy * r * 0.05, face_y, x, z, r * 0.77, self.M['dial'], segs=64, bevel=0.0)
            ring_prof = [
                (bu(0.18), r * 0.73), (bu(0.18), r * 0.78), (bu(0.27), r * 0.78),
                (bu(0.30), r * 0.73), (bu(0.30), r * 0.69), (bu(0.18), r * 0.69),
            ]
            self.revolve(f'gauge_inner_ring_{tag}', ring_prof, 'Y', self.M['steel_dark'], segs=64, closed=True, sharp_deg=35.0, loc=(x, 0, z))
            yf = face_y + sy * r * 0.025
            n_ticks = 40
            for i in range(n_ticks):
                if LOW and i % 5 != 0:
                    continue
                a = math.pi * 0.25 + (math.pi * 1.5) * i / (n_ticks - 1)
                major = (i % 5 == 0)
                r1 = r * (0.52 if major else 0.60)
                r2 = r * 0.70
                wd = r * (0.045 if major else 0.025)
                ln = (r2 - r1)
                cx = x + math.cos(a) * (r1 + r2) * 0.5
                cz = z + math.sin(a) * (r1 + r2) * 0.5
                ux, uz = math.cos(a), math.sin(a)
                tx, tz = -uz, ux
                pts = [
                    (cx + ux * ln * 0.5 + tx * wd * 0.5, cz + uz * ln * 0.5 + tz * wd * 0.5),
                    (cx + ux * ln * 0.5 - tx * wd * 0.5, cz + uz * ln * 0.5 - tz * wd * 0.5),
                    (cx - ux * ln * 0.5 - tx * wd * 0.5, cz - uz * ln * 0.5 - tz * wd * 0.5),
                    (cx - ux * ln * 0.5 + tx * wd * 0.5, cz - uz * ln * 0.5 + tz * wd * 0.5),
                ]
                y0, y1 = (yf, yf + sy * r * 0.015) if sy > 0 else (yf + sy * r * 0.015, yf)
                self.reg(L.prism_y(f'gauge_tick_{tag}_{i}', pts, y0, y1,
                                   self.M['red'] if i <= 5 else self.M['ink'], bevel=0.0, sharp_deg=None))
            # needle
            na = math.radians(52)
            ux, uz = math.cos(na), math.sin(na)
            tx, tz = -uz, ux
            pts = [
                (x + ux * r * 0.62, z + uz * r * 0.62),
                (x + ux * r * 0.15 + tx * r * 0.06, z + uz * r * 0.15 + tz * r * 0.06),
                (x - ux * r * 0.30, z - uz * r * 0.30),
                (x + ux * r * 0.15 - tx * r * 0.06, z + uz * r * 0.15 - tz * r * 0.06),
            ]
            y0, y1 = (yf, yf + sy * r * 0.03) if sy > 0 else (yf + sy * r * 0.03, yf)
            self.reg(L.prism_y(f'gauge_needle_{tag}', pts, y0, y1, self.M['ink'], bevel=0.0, sharp_deg=None))
            self.cyl_y(f'gauge_hub_{tag}', yf, yf + sy * r * 0.12, x, z, r * 0.11, self.M['brass_dark'], segs=24, bevel=0.0003)
            if not LOW:
                self.cyl_y(f'gauge_glass_{tag}', bu(0.24), bu(0.28), x, z, r * 0.73, self.M['glass'], segs=48, bevel=0.0)

    # ---- bullets / shells -------------------------------------------------
    def bullet(self, name, x_tip, y, z, length, r, axis='X'):
        # brass casing at rear, copper bullet at front; axis X means points toward -X (muzzle forward)
        case_len = length * 0.58
        tip_len = length * 0.42
        # casing
        p0 = x_tip + length
        p1 = x_tip + tip_len
        if axis == 'X':
            prof_c = [(p1, 0.0), (p1, r * 0.92), (p1 + case_len * 0.08, r), (p0 - case_len * 0.08, r),
                      (p0, r * 0.86), (p0, 0.0)]
            self.revolve(f'{name}_case', prof_c, 'X', self.M['brass'], segs=(10 if LOW else 24),
                         closed=False, sharp_deg=38.0, loc=(0, y, z))
            prof_b = [(x_tip, 0.0), (x_tip + tip_len * 0.45, r * 0.58), (x_tip + tip_len * 0.85, r * 0.80),
                      (x_tip + tip_len, r * 0.86)]
            self.revolve(f'{name}_bullet', prof_b, 'X', self.M['copper'], segs=(10 if LOW else 24),
                         closed=False, sharp_deg=40.0, loc=(0, y, z))
        else:
            # vertical (Z-up) shell standing on base at z
            prof_c = [(z, 0.0), (z, r * 0.9), (z + length * 0.08, r), (z + length, r),
                      (z + length * 1.02, r * 0.84), (z + length * 1.02, 0.0)]
            self.revolve(f'{name}_case', prof_c, 'Z', self.M['brass'], segs=(10 if LOW else 24),
                         closed=False, sharp_deg=38.0, loc=(x, y, 0))

    # ---- low LOD cleanup --------------------------------------------------
    def prune_low(self, extra_patterns=()):
        if not LOW:
            return
        pats = [
            '*screw*', '*rivet*', '*pin*', 'gauge_tick*', 'gauge_hub*', 'gauge_glass*',
            'gauge_needle*', 'gauge_inner_ring*', '*knurl_detail*', '*decor*',
        ] + list(extra_patterns)
        removed = 0
        for o in list(self.ALL):
            nm = o.name
            dnm = o.data.name if o.data else ''
            if dnm.startswith('screw_mesh') or dnm.startswith('rivet_mesh') or any(fnmatch.fnmatch(nm, p) for p in pats):
                try:
                    self.ALL.remove(o)
                except ValueError:
                    pass
                try:
                    bpy.data.objects.remove(o, do_unlink=True)
                    removed += 1
                except Exception:
                    pass
        print('LOW_PRUNED', removed)

    def save(self):
        out = os.environ.get('CW_BLEND') or os.path.join(HERE, f'{self.name}.blend')
        bpy.ops.wm.save_as_mainfile(filepath=out)
        tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
        objs = len([o for o in bpy.data.objects if o.type == 'MESH'])
        print(f'CW_BUILD_OK {self.name} objects={objs} tris={tris} mats={len(bpy.data.materials)}')
        return out
