#!/usr/bin/env python3
"""Build runtime assets for Classic TDM map `royal-assault` (`Royal Assault`) from
cs_assault_with_real_light.glb:
1. Grounds street floor (-7.0m) to Y = 0.0m (1:1 real meter scale, 70.8m x 76.6m).
2. Applies warm watercolor stylization (shadow lift, warm dusk-ochre & cerulean grading,
   edge-preserving painterly smoothing, light posterization) to all 10 1024x1024 atlases
   and saves `public/maps/royal_assault.glb` cleanly.
3. Seals off the roof/interior air ducts (vents) and upper Hostage Room with solid blocker
   boxes (`ROYAL_ASSAULT_SEAL_BOXES`) while keeping all 6 exterior/interior ladders active
   (`ROYAL_ASSAULT_LADDERS`).
4. Flood-fills walkable NavGrid across street, alleys, overhead bridge ramp, and warehouse
   interior (excluding sealed vents & hostage room), verifies 10 Blue & 10 Red spawns with
   zero direct LOS, and exports `src/game/world/royalAssaultNavData.ts`.
"""
from __future__ import annotations

import base64
import io
import json
import math
import struct
from collections import deque
from pathlib import Path
from PIL import Image, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCE_GLB = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "59e830c7-67ed-41f6-b156-1ba9a85d541c/scratch/cs_maps_inspect/assault/cs_assault_with_real_light.glb"
)
OUT_GLB = ROOT / "public" / "maps" / "royal_assault.glb"
OUT_NAV_TS = ROOT / "src" / "game" / "world" / "royalAssaultNavData.ts"

SHIFT_Y = 7.0  # Moves raw street level (-7.0) cleanly to Y = 0.0

# Solid physical + visual seal boxes [minX, maxX, minY, maxY, minZ, maxZ, label]
# Seals off: (1) Roof & interior ventilation ducts; (2) Upper-floor Hostage Room.
SEAL_BOXES: list[tuple[float, float, float, float, float, float, str]] = [
    # Hostage Room sealed volume + entry barricade (x: 0.2..5.5, z: -32.2..-22.0, y: 2.0..7.5)
    (0.2, 5.5, 2.0, 7.6, -32.2, -21.8, "hostage-room"),
    # Roof vent entry hood & vertical shaft (x: 11.6..14.6, z: -24.0..-21.0, y: 6.4..12.5)
    (11.6, 14.6, 6.4, 12.5, -24.0, -21.0, "vent-roof-entry"),
    # Main T-shaped air duct corridor inside/above warehouse (x: 1.5..14.6, z: -32.5..-25.2, y: 6.4..11.2)
    (1.5, 14.6, 6.4, 11.2, -32.5, -25.2, "vent-duct-core"),
    # North vent branch (x: 11.6..14.6, z: -32.5..-23.5, y: 6.4..11.2)
    (11.6, 14.6, 6.4, 11.2, -32.5, -23.5, "vent-duct-north"),
]

# Climbable vertical ladders (detected directly from GLB ladder rungs; vent ladder omitted!)
LADDERS = [
    # East sniper building rooftop ladder (street y=0 -> roof y=9.7)
    {"x": 25.4, "z": 11.0, "radius": 1.1, "minY": 0.0, "maxY": 9.8, "exitX": 26.8, "exitZ": 11.0},
    # Warehouse east exterior roof ladder (east alley y=0 -> parapet/roof y=7.2)
    {"x": 26.5, "z": -13.35, "radius": 1.05, "minY": 0.0, "maxY": 7.2, "exitX": 24.8, "exitZ": -13.35},
    # Warehouse SW exterior roof ladder (street y=0 -> warehouse roof edge y=6.9)
    {"x": 0.2, "z": -9.3, "radius": 1.05, "minY": 0.0, "maxY": 6.9, "exitX": 1.6, "exitZ": -9.3},
    # Warehouse interior east catwalk ladder (floor y=0 -> interior catwalk y=5.7)
    {"x": 21.1, "z": -11.4, "radius": 1.05, "minY": 0.0, "maxY": 5.7, "exitX": 21.1, "exitZ": -12.6},
    # Warehouse interior south catwalk ladder (raised crates y=2.2 -> south catwalk y=5.9)
    {"x": 7.3, "z": -12.4, "radius": 1.05, "minY": 0.0, "maxY": 5.9, "exitX": 7.3, "exitZ": -13.5},
    # Warehouse west interior catwalk ladder (near back door y=2.2 -> west catwalk y=6.9)
    {"x": 1.2, "z": -22.0, "radius": 1.05, "minY": 0.0, "maxY": 7.0, "exitX": 2.4, "exitZ": -21.2},
]


def watercolorize_atlas(raw_bytes: bytes) -> bytes:
    """Transforms dark realistic baked Assault atlases into sunlit/dusk Ligne Claire watercolor."""
    im = Image.open(io.BytesIO(raw_bytes)).convert("RGB")
    # Downscale slightly to 768x768 for faster painterly smoothing + smaller mobile GLB budget
    im = im.resize((768, 768), Image.Resampling.LANCZOS)
    # 1. Edge-preserving painterly smoothing (MedianFilter mimics flat watercolor pigment washes)
    smooth = im.filter(ImageFilter.MedianFilter(size=5))
    im = Image.blend(im, smooth, 0.62)
    # 2. Lift crushed nighttime shadows with warm parchment-twilight LUT + gentle watercolor quantization
    lut_r = []
    lut_g = []
    lut_b = []
    for i in range(256):
        t = i / 255.0
        # Gamma lift brings dark interior/night shadows into clear readable midtones
        lifted = math.pow(t, 0.64)
        # Warm golden-ochre highlights & cool slate-indigo twilight shadows
        r = min(1.0, lifted * 1.08 + 0.055 * (1.0 - lifted))
        g = min(1.0, lifted * 1.02 + 0.052 * (1.0 - lifted))
        b = min(1.0, lifted * 0.94 + 0.085 * (1.0 - lifted))
        # Subtle watercolor tonal step blend (keeps gradients soft but stylized)
        rq = round(r * 14.0) / 14.0
        gq = round(g * 14.0) / 14.0
        bq = round(b * 14.0) / 14.0
        r = r * 0.68 + rq * 0.32
        g = g * 0.68 + gq * 0.32
        b = b * 0.68 + bq * 0.32
        lut_r.append(max(0, min(255, int(round(r * 255.0)))))
        lut_g.append(max(0, min(255, int(round(g * 255.0)))))
        lut_b.append(max(0, min(255, int(round(b * 255.0)))))
    im = im.point(lut_r + lut_g + lut_b)
    # 3. Mild saturation boost + soft ink-line edge contrast
    im = ImageEnhance.Color(im).enhance(1.24)
    im = ImageEnhance.Contrast(im).enhance(1.06)
    out = io.BytesIO()
    im.save(out, format="JPEG", quality=84, optimize=True)
    return out.getvalue()


def mat4_mul(a: list[float], b: list[float]) -> list[float]:
    return [sum(a[k * 4 + r] * b[c * 4 + k] for k in range(4)) for c in range(4) for r in range(4)]


def node_mat(n: dict) -> list[float]:
    if "matrix" in n:
        return n["matrix"]
    t = n.get("translation", [0.0, 0.0, 0.0])
    r = n.get("rotation", [0.0, 0.0, 0.0, 1.0])
    s = n.get("scale", [1.0, 1.0, 1.0])
    x, y, z, w = r
    x2, y2, z2 = x + x, y + y, z + z
    xx, xy, xz = x * x2, x * y2, x * z2
    yy, yz, zz = y * y2, y * z2, z * z2
    wx, wy, wz = w * x2, w * y2, w * z2
    return [
        (1 - (yy + zz)) * s[0], (xy + wz) * s[0], (xz - wy) * s[0], 0.0,
        (xy - wz) * s[1], (1 - (xx + zz)) * s[1], (yz + wx) * s[1], 0.0,
        (xz + wy) * s[2], (yz - wx) * s[2], (1 - (xx + yy)) * s[2], 0.0,
        t[0], t[1], t[2], 1.0,
    ]


def xform(m: list[float], p: tuple[float, float, float]) -> tuple[float, float, float]:
    x, y, z = p
    return (
        m[0] * x + m[4] * y + m[8] * z + m[12],
        m[1] * x + m[5] * y + m[9] * z + m[13],
        m[2] * x + m[6] * y + m[10] * z + m[14],
    )


def in_seal_box(x: float, y: float, z: float, pad=0.35) -> bool:
    for x0, x1, y0, y1, z0, z1, _lbl in SEAL_BOXES:
        if x0 - pad <= x <= x1 + pad and z0 - pad <= z <= z1 + pad and y0 - 0.3 <= y + 1.0 <= y1 + 0.3:
            return True
    return False


class TriGrid:
    def __init__(self, tris: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], float]], min_x: float, max_x: float, min_z: float, max_z: float, cell=2.4):
        self.tris = tris
        self.min_x = min_x
        self.min_z = min_z
        self.cell = cell
        self.cols = int(math.ceil((max_x - min_x) / cell)) + 1
        self.rows = int(math.ceil((max_z - min_z) / cell)) + 1
        self.grid: list[list[int]] = [[] for _ in range(self.cols * self.rows)]
        for idx, (a, b, c, _ny) in enumerate(tris):
            c0 = max(0, min(self.cols - 1, int((min(a[0], b[0], c[0]) - min_x) / cell)))
            c1 = max(0, min(self.cols - 1, int((max(a[0], b[0], c[0]) - min_x) / cell)))
            r0 = max(0, min(self.rows - 1, int((min(a[2], b[2], c[2]) - min_z) / cell)))
            r1 = max(0, min(self.rows - 1, int((max(a[2], b[2], c[2]) - min_z) / cell)))
            for r in range(r0, r1 + 1):
                ro = r * self.cols
                for col in range(c0, c1 + 1):
                    self.grid[ro + col].append(idx)

    def floor_heights(self, px: float, pz: float) -> list[float]:
        ci = int((px - self.min_x) / self.cell)
        ri = int((pz - self.min_z) / self.cell)
        if ci < 0 or ci >= self.cols or ri < 0 or ri >= self.rows:
            return []
        ys: list[float] = []
        for tidx in self.grid[ri * self.cols + ci]:
            a, b, c, ny = self.tris[tidx]
            if ny < 0.65:
                continue
            if px < min(a[0], b[0], c[0]) - 1e-4 or px > max(a[0], b[0], c[0]) + 1e-4:
                continue
            if pz < min(a[2], b[2], c[2]) - 1e-4 or pz > max(a[2], b[2], c[2]) + 1e-4:
                continue
            v0x, v0z = c[0] - a[0], c[2] - a[2]
            v1x, v1z = b[0] - a[0], b[2] - a[2]
            denom = v0x * v1z - v1x * v0z
            if abs(denom) < 1e-8:
                continue
            v2x, v2z = px - a[0], pz - a[2]
            u = (v2x * v1z - v1x * v2z) / denom
            v = (v0x * v2z - v2x * v0z) / denom
            if u >= -1e-4 and v >= -1e-4 and u + v <= 1.0001:
                ys.append(a[1] + u * (c[1] - a[1]) + v * (b[1] - a[1]))
        ys.sort()
        merged: list[float] = []
        for y in ys:
            if not merged or y - merged[-1] > 0.45:
                merged.append(y)
        return merged

    def wall_blocked_circle(self, px: float, py: float, pz: float, radius: float) -> bool:
        if in_seal_box(px, py, pz, radius):
            return True
        c0 = max(0, min(self.cols - 1, int((px - radius - self.min_x) / self.cell)))
        c1 = max(0, min(self.cols - 1, int((px + radius - self.min_x) / self.cell)))
        r0 = max(0, min(self.rows - 1, int((pz - radius - self.min_z) / self.cell)))
        r1 = max(0, min(self.rows - 1, int((pz + radius - self.min_z) / self.cell)))
        y_lo, y_hi = py + 0.42, py + 1.68
        r2 = radius * radius
        seen: set[int] = set()
        for r in range(r0, r1 + 1):
            ro = r * self.cols
            for col in range(c0, c1 + 1):
                for tidx in self.grid[ro + col]:
                    if tidx in seen:
                        continue
                    seen.add(tidx)
                    a, b, c, ny = self.tris[tidx]
                    if abs(ny) > 0.62:
                        continue
                    if max(a[1], b[1], c[1]) < y_lo or min(a[1], b[1], c[1]) > y_hi:
                        continue
                    for p0, p1 in ((a, b), (b, c), (c, a)):
                        ex, ez = p1[0] - p0[0], p1[2] - p0[2]
                        elen2 = ex * ex + ez * ez
                        if elen2 < 1e-8:
                            dx, dz = px - p0[0], pz - p0[2]
                        else:
                            t = max(0.0, min(1.0, ((px - p0[0]) * ex + (pz - p0[2]) * ez) / elen2))
                            dx, dz = px - (p0[0] + t * ex), pz - (p0[2] + t * ez)
                        if dx * dx + dz * dz < r2:
                            return True
        return False

    def ray_hits_any(self, ox: float, oy: float, oz: float, dx: float, dy: float, dz: float, max_t: float) -> bool:
        steps = max(1, int(math.hypot(dx * max_t, dz * max_t) / (self.cell * 0.6)) + 1)
        visited_cells: set[int] = set()
        visited_tris: set[int] = set()
        for s in range(steps + 1):
            ray_t = (s / steps) * max_t
            ci = int((ox + dx * ray_t - self.min_x) / self.cell)
            ri = int((oz + dz * ray_t - self.min_z) / self.cell)
            if ci < 0 or ci >= self.cols or ri < 0 or ri >= self.rows:
                continue
            cid = ri * self.cols + ci
            if cid in visited_cells:
                continue
            visited_cells.add(cid)
            for tidx in self.grid[cid]:
                if tidx in visited_tris:
                    continue
                visited_tris.add(tidx)
                a, b, c, _ny = self.tris[tidx]
                e1x, e1y, e1z = b[0] - a[0], b[1] - a[1], b[2] - a[2]
                e2x, e2y, e2z = c[0] - a[0], c[1] - a[1], c[2] - a[2]
                hx, hy, hz = dy * e2z - dz * e2y, dz * e2x - dx * e2z, dx * e2y - dy * e2x
                det = e1x * hx + e1y * hy + e1z * hz
                if abs(det) < 1e-8:
                    continue
                inv_det = 1.0 / det
                sx, sy, sz = ox - a[0], oy - a[1], oz - a[2]
                u = (sx * hx + sy * hy + sz * hz) * inv_det
                if u < 0.0 or u > 1.0:
                    continue
                qx, qy, qz = sy * e1z - sz * e1y, sz * e1x - sx * e1z, sx * e1y - sy * e1x
                v = (dx * qx + dy * qy + dz * qz) * inv_det
                if v < 0.0 or u + v > 1.0:
                    continue
                t = (e2x * qx + e2y * qy + e2z * qz) * inv_det
                if 0.05 < t < max_t:
                    return True
        return False


def main() -> None:
    raw = SOURCE_GLB.read_bytes()
    off = 12
    chunks: dict[bytes, bytes] = {}
    while off < len(raw):
        clen, ctype = struct.unpack_from("<I4s", raw, off)
        off += 8
        chunks[ctype] = raw[off : off + clen]
        off += clen
    gltf = json.loads(chunks[b"JSON"].decode("utf-8"))
    bin_in = chunks[b"BIN\x00"]
    nodes, meshes, accs, bvs = gltf["nodes"], gltf["meshes"], gltf["accessors"], gltf["bufferViews"]
    imgs = gltf.get("images", [])

    def read_vec(acc_idx: int, comps: int) -> list[tuple[float, ...]]:
        acc = accs[acc_idx]
        bv = bvs[acc["bufferView"]]
        base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = bv.get("byteStride", comps * 4)
        fmt = "<" + "f" * comps
        return [struct.unpack_from(fmt, bin_in, base + i * stride) for i in range(acc["count"])]

    def read_indices(acc_idx: int) -> list[int]:
        acc = accs[acc_idx]
        bv = bvs[acc["bufferView"]]
        base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        fmt = {5121: "B", 5123: "H", 5125: "I"}[acc["componentType"]]
        return list(struct.unpack_from(f"<{acc['count']}{fmt}", bin_in, base))

    out_bin = bytearray()
    out_bvs: list[dict] = []
    out_accs: list[dict] = []
    out_meshes: list[dict] = []
    out_nodes: list[dict] = []
    out_mats: list[dict] = []
    out_texs: list[dict] = []
    out_imgs: list[dict] = []

    def append_bv(payload: bytes, target: int | None = None) -> int:
        while len(out_bin) % 4 != 0:
            out_bin.append(0)
        bo = len(out_bin)
        out_bin.extend(payload)
        bv: dict = {"buffer": 0, "byteOffset": bo, "byteLength": len(payload)}
        if target is not None:
            bv["target"] = target
        idx = len(out_bvs)
        out_bvs.append(bv)
        return idx

    # Watercolorize all 10 baked atlases cleanly!
    for ii, im_def in enumerate(imgs):
        bv = bvs[im_def["bufferView"]]
        orig_bytes = bin_in[bv.get("byteOffset", 0) : bv.get("byteOffset", 0) + bv["byteLength"]]
        wc_bytes = watercolorize_atlas(orig_bytes)
        img_bv = append_bv(wc_bytes)
        name = f"AS_watercolor_{ii}"
        out_imgs.append({"bufferView": img_bv, "mimeType": "image/jpeg", "name": name})
        out_texs.append({"source": ii, "sampler": 0})
        out_mats.append(
            {
                "name": name,
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": ii},
                    "metallicFactor": 0.0,
                    "roughnessFactor": 0.94,
                },
            }
        )

    all_tris: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], float]] = []
    g_minx = g_minz = 1e9
    g_maxx = g_maxz = -1e9

    def walk(ni: int, pm: list[float]) -> None:
        nonlocal g_minx, g_maxx, g_minz, g_maxz
        n = nodes[ni]
        m = mat4_mul(pm, node_mat(n))
        if "mesh" in n:
            for prim in meshes[n["mesh"]].get("primitives", []):
                mat_i = prim.get("material", 0)
                raw_pos = read_vec(prim["attributes"]["POSITION"], 3)
                pos = []
                for p in raw_pos:
                    wx, wy, wz = xform(m, p)  # type: ignore[arg-type]
                    ny = wy + SHIFT_Y
                    # Lift the half-closed West rolling garage shutter cleanly to 2.38m standing clearance!
                    if 0.52 <= wx <= 0.92 and -21.52 <= wz <= -15.05 and 1.40 <= ny <= 2.34:
                        ny = 2.38
                    pos.append((wx, ny, wz))
                    if wx < g_minx: g_minx = wx
                    if wx > g_maxx: g_maxx = wx
                    if wz < g_minz: g_minz = wz
                    if wz > g_maxz: g_maxz = wz
                uvs = (
                    [(u, v) for u, v in read_vec(prim["attributes"]["TEXCOORD_0"], 2)]
                    if "TEXCOORD_0" in prim["attributes"]
                    else [(0.0, 0.0)] * len(pos)
                )
                raw_idxs = read_indices(prim["indices"]) if "indices" in prim else list(range(len(pos)))
                # Strip the closed East Back Door leaf (x=25.91..26.05, y=0..1.80, z=-22.10..-20.88)
                # so both the West Garage Entrance and East Back Door are open for TDM combat!
                idxs: list[int] = []
                for ti in range(0, len(raw_idxs), 3):
                    ia, ib, ic = raw_idxs[ti], raw_idxs[ti + 1], raw_idxs[ti + 2]
                    a, b, c = pos[ia], pos[ib], pos[ic]
                    tx_min, tx_max = min(a[0], b[0], c[0]), max(a[0], b[0], c[0])
                    ty_max = max(a[1], b[1], c[1])
                    tz_min, tz_max = min(a[2], b[2], c[2]), max(a[2], b[2], c[2])
                    if tx_min >= 25.86 and tx_max <= 26.10 and ty_max <= 1.82 and tz_min >= -22.10 and tz_max <= -20.88:
                        continue
                    idxs.extend((ia, ib, ic))

                nrm_acc = [[0.0, 0.0, 0.0] for _ in range(len(pos))]
                for ti in range(0, len(idxs), 3):
                    ia, ib, ic = idxs[ti], idxs[ti + 1], idxs[ti + 2]
                    a, b, c = pos[ia], pos[ib], pos[ic]
                    ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
                    vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
                    nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
                    ln = math.sqrt(nx * nx + ny * ny + nz * nz)
                    if ln > 1e-7:
                        nnx, nny, nnz = nx / ln, ny / ln, nz / ln
                        for vi in (ia, ib, ic):
                            nrm_acc[vi][0] += nnx
                            nrm_acc[vi][1] += nny
                            nrm_acc[vi][2] += nnz
                        all_tris.append((a, b, c, nny))

                pos_b, nrm_b, uv_b = bytearray(), bytearray(), bytearray()
                pmin = [1e9, 1e9, 1e9]
                pmax = [-1e9, -1e9, -1e9]
                for (px, py, pz), (nx, ny, nz), (u, v) in zip(pos, nrm_acc, uvs):
                    ln = math.sqrt(nx * nx + ny * ny + nz * nz)
                    nnx, nny, nnz = (nx / ln, ny / ln, nz / ln) if ln > 1e-7 else (0.0, 1.0, 0.0)
                    pos_b.extend(struct.pack("<fff", px, py, pz))
                    nrm_b.extend(struct.pack("<fff", nnx, nny, nnz))
                    uv_b.extend(struct.pack("<ff", u, v))
                    if px < pmin[0]: pmin[0] = px
                    if py < pmin[1]: pmin[1] = py
                    if pz < pmin[2]: pmin[2] = pz
                    if px > pmax[0]: pmax[0] = px
                    if py > pmax[1]: pmax[1] = py
                    if pz > pmax[2]: pmax[2] = pz

                idx_b = struct.pack(f"<{len(idxs)}H", *idxs) if max(idxs) < 65535 else struct.pack(f"<{len(idxs)}I", *idxs)
                idx_t = 5123 if max(idxs) < 65535 else 5125

                bv_p = append_bv(bytes(pos_b), 34962)
                bv_n = append_bv(bytes(nrm_b), 34962)
                bv_u = append_bv(bytes(uv_b), 34962)
                bv_i = append_bv(idx_b, 34963)

                ap = len(out_accs); out_accs.append({"bufferView": bv_p, "componentType": 5126, "count": len(pos), "type": "VEC3", "min": pmin, "max": pmax})
                an = len(out_accs); out_accs.append({"bufferView": bv_n, "componentType": 5126, "count": len(pos), "type": "VEC3"})
                au = len(out_accs); out_accs.append({"bufferView": bv_u, "componentType": 5126, "count": len(uvs), "type": "VEC2"})
                ai = len(out_accs); out_accs.append({"bufferView": bv_i, "componentType": idx_t, "count": len(idxs), "type": "SCALAR"})

                m_idx = len(out_meshes)
                name = f"AS_part_{m_idx}"
                out_meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": ap, "NORMAL": an, "TEXCOORD_0": au}, "indices": ai, "material": mat_i}]})
                out_nodes.append({"name": name, "mesh": m_idx})
        for ch in n.get("children", []):
            walk(ch, m)

    ident = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]
    for sc in gltf["scenes"]:
        for r in sc["nodes"]:
            walk(r, ident)

    while len(out_bin) % 4 != 0:
        out_bin.append(0)

    out_gltf = {
        "asset": {"version": "2.0", "generator": "Royal Crossfire Assault Watercolorizer (CC-BY-4.0 base by Neo_minigan)"},
        "scene": 0,
        "scenes": [{"name": "royal_assault", "nodes": list(range(len(out_nodes)))}],
        "nodes": out_nodes,
        "meshes": out_meshes,
        "materials": out_mats,
        "textures": out_texs,
        "images": out_imgs,
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "accessors": out_accs,
        "bufferViews": out_bvs,
        "buffers": [{"byteLength": len(out_bin)}],
    }
    jb = json.dumps(out_gltf, separators=(",", ":")).encode("utf-8")
    while len(jb) % 4 != 0:
        jb += b" "
    glb = struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(jb) + 8 + len(out_bin)) + struct.pack("<I4s", len(jb), b"JSON") + jb + struct.pack("<I4s", len(out_bin), b"BIN\x00") + bytes(out_bin)
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    OUT_GLB.write_bytes(glb)
    half_x = max(abs(g_minx), abs(g_maxx))
    half_z = max(abs(g_minz), abs(g_maxz))
    print(f"Wrote watercolorized {OUT_GLB} ({len(glb):,} bytes, {len(all_tris):,} tris, size={half_x*2:.1f}x{half_z*2:.1f}m)")

    # Extract 0.8m NavGrid across Street, Alleys, Bridge & Warehouse Floor (excluding sealed vents & hostage room)
    grid = TriGrid(all_tris, -half_x - 2.0, half_x + 2.0, -half_z - 2.0, half_z + 2.0, cell=2.4)
    NAV_CELL = 0.8
    NAV_MIN_X, NAV_MAX_X = -35.2, 30.4
    NAV_MIN_Z, NAV_MAX_Z = -34.4, 34.4
    cols = int(round((NAV_MAX_X - NAV_MIN_X) / NAV_CELL)) + 1
    rows = int(round((NAV_MAX_Z - NAV_MIN_Z) / NAV_CELL)) + 1
    raw_h = [-1.0] * (cols * rows)
    raw_ok = [0] * (cols * rows)

    for j in range(rows):
        z = NAV_MIN_Z + j * NAV_CELL
        for i in range(cols):
            x = NAV_MIN_X + i * NAV_CELL
            floors = grid.floor_heights(x, z)
            cand = [fy for fy in floors if -0.5 <= fy <= 5.2]
            if not cand:
                continue
            y = cand[0]
            if in_seal_box(x, y, z, 0.45):
                continue
            if grid.wall_blocked_circle(x, y, z, 0.40):
                continue
            idx = j * cols + i
            raw_h[idx] = max(0.0, y)
            raw_ok[idx] = 1

    # Flood-fill from open main street (-6, +14)
    si = int(round((-6.0 - NAV_MIN_X) / NAV_CELL))
    sj = int(round((14.0 - NAV_MIN_Z) / NAV_CELL))
    seed = None
    for rad in range(6):
        for dj in range(-rad, rad + 1):
            for di in range(-rad, rad + 1):
                ni, nj = si + di, sj + dj
                if 0 <= ni < cols and 0 <= nj < rows and raw_ok[nj * cols + ni]:
                    seed = (ni, nj)
                    break
            if seed:
                break
        if seed:
            break
    assert seed is not None, "Could not find street seed for Royal Assault!"

    visited = [0] * (cols * rows)
    q = deque([seed])
    visited[seed[1] * cols + seed[0]] = 1
    while q:
        ci, cj = q.popleft()
        ch = raw_h[cj * cols + ci]
        for oz in (-1, 0, 1):
            for ox in (-1, 0, 1):
                if ox == 0 and oz == 0:
                    continue
                ni, nj = ci + ox, cj + oz
                if not (0 <= ni < cols and 0 <= nj < rows):
                    continue
                nidx = nj * cols + ni
                if visited[nidx] or not raw_ok[nidx]:
                    continue
                if abs(raw_h[nidx] - ch) <= 0.46:
                    visited[nidx] = 1
                    q.append((ni, nj))

    print(f"Royal Assault NavGrid: {cols}x{rows}, connected walkable cells = {sum(visited)}")

    packed = bytearray(cols * rows)
    for idx in range(cols * rows):
        if visited[idx]:
            packed[idx] = max(1, min(255, int(round(raw_h[idx] * 30.0)) + 1))
    rle: list[int] = []
    i = 0
    while i < len(packed):
        v = packed[i]
        run = 1
        while i + run < len(packed) and packed[i + run] == v and run < 255:
            run += 1
        rle.extend((v, run))
        i += run
    rle_b64 = base64.b64encode(bytes(rle)).decode("ascii")

    mm_rects: list[tuple[float, float, float, float]] = []
    step = 2
    for j in range(0, rows - 1, step):
        rs = -1
        for i in range(0, cols, step):
            ok = visited[j * cols + i] or (i + 1 < cols and visited[j * cols + i + 1])
            if ok and rs < 0:
                rs = i
            elif not ok and rs >= 0:
                mm_rects.append((round(NAV_MIN_X + rs * NAV_CELL, 1), round(NAV_MIN_Z + j * NAV_CELL, 1), round((i - rs) * NAV_CELL, 1), round(step * NAV_CELL, 1)))
                rs = -1
        if rs >= 0:
            mm_rects.append((round(NAV_MIN_X + rs * NAV_CELL, 1), round(NAV_MIN_Z + j * NAV_CELL, 1), round((cols - rs) * NAV_CELL, 1), round(step * NAV_CELL, 1)))

    def nearest_walkable(tx: float, tz: float) -> tuple[float, float, float]:
        best = None
        bd = 1e9
        for j in range(1, rows - 1):
            for i in range(1, cols - 1):
                if not visited[j * cols + i]:
                    continue
                if not (visited[j * cols + i - 1] and visited[j * cols + i + 1] and visited[(j - 1) * cols + i] and visited[(j + 1) * cols + i]):
                    continue
                wx, wz = NAV_MIN_X + i * NAV_CELL, NAV_MIN_Z + j * NAV_CELL
                d = (wx - tx) ** 2 + (wz - tz) ** 2
                if d < bd:
                    bd = d
                    best = (round(wx, 2), round(wz, 2), round(raw_h[j * cols + i], 2))
        assert best is not None
        return best

    # Blue (CT): South Street & SW Alley behind APC/overpass cover
    blue_targets = [
        (-16.0, 26.0), (-16.0, 22.0), (-16.0, 18.0), (-12.0, 16.0), (-8.0, 16.0),
        (-3.2, 16.0), (1.6, 16.0), (-14.0, 11.2), (-20.0, 11.2), (-24.0, 14.0),
    ]
    # Red (T): Inside Warehouse main floor (z=-20..-16, x=4..22) — strictly outside sealed Hostage Room!
    red_targets = [
        (4.0, -16.8), (7.2, -16.8), (10.4, -16.8), (14.4, -16.8), (18.4, -16.8),
        (21.6, -16.8), (5.6, -19.2), (10.4, -19.2), (16.0, -19.2), (20.8, -19.2),
    ]
    used_spawns: set[tuple[float, float]] = set()
    def pick_unique(tx: float, tz: float) -> tuple[float, float, float]:
        best = None
        bd = 1e9
        for j in range(1, rows - 1):
            for i in range(1, cols - 1):
                if not visited[j * cols + i]:
                    continue
                if not (visited[j * cols + i - 1] and visited[j * cols + i + 1] and visited[(j - 1) * cols + i] and visited[(j + 1) * cols + i]):
                    continue
                wx, wz = round(NAV_MIN_X + i * NAV_CELL, 2), round(NAV_MIN_Z + j * NAV_CELL, 2)
                if any((wx - ux) ** 2 + (wz - uz) ** 2 < 2.2 for ux, uz in used_spawns):
                    continue
                d = (wx - tx) ** 2 + (wz - tz) ** 2
                if d < bd:
                    bd = d
                    best = (wx, wz, round(raw_h[j * cols + i], 2))
        assert best is not None
        used_spawns.add((best[0], best[1]))
        return best

    blue_spawns = [pick_unique(x, z) for x, z in blue_targets]
    red_spawns = [pick_unique(x, z) for x, z in red_targets]

    unblocked = 0
    for bx, bz, by in blue_spawns:
        for rx, rz, ry in red_spawns:
            dx, dy, dz = rx - bx, (ry + 1.64) - (by + 1.64), rz - bz
            dist = math.sqrt(dx * dx + dy * dy + dz * dz)
            if not grid.ray_hits_any(bx, by + 1.64, bz, dx / dist, dy / dist, dz / dist, dist - 0.15):
                unblocked += 1
                print(f"WARNING: unblocked Assault spawn LOS Blue({bx},{bz}) -> Red({rx},{rz})")
    print(f"Royal Assault spawn LOS check: 100 pairs, unblocked={unblocked}")

    ts = [
        "// Auto-generated from cs_assault_with_real_light.glb by scripts/build-royal-assault-assets.py",
        "import type { SpawnDef } from './mapData';",
        "import type { LadderDef } from './triMeshCollider';",
        "",
        f"export const ROYAL_ASSAULT_HALF_X = {round(half_x, 2)};",
        f"export const ROYAL_ASSAULT_HALF_Z = {round(half_z, 2)};",
        "",
        f"export const ROYAL_ASSAULT_NAV_CELL = {NAV_CELL};",
        f"export const ROYAL_ASSAULT_NAV_MIN_X = {NAV_MIN_X};",
        f"export const ROYAL_ASSAULT_NAV_MIN_Z = {NAV_MIN_Z};",
        f"export const ROYAL_ASSAULT_NAV_COLS = {cols};",
        f"export const ROYAL_ASSAULT_NAV_ROWS = {rows};",
        "",
        "/** Solid blocker boxes sealing air ducts/vents and the upper Hostage Room. */",
        "export const ROYAL_ASSAULT_SEAL_BOXES: ReadonlyArray<{",
        "  minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number; label: string;",
        "}> = [",
        *[
            f"  {{ minX: {x0}, maxX: {x1}, minY: {y0}, maxY: {y1}, minZ: {z0}, maxZ: {z1}, label: '{lbl}' }},"
            for x0, x1, y0, y1, z0, z1, lbl in SEAL_BOXES
        ],
        "];",
        "",
        "/** Climbable vertical ladders (street rooftop, warehouse roof, and interior catwalk). */",
        "export const ROYAL_ASSAULT_LADDERS: readonly LadderDef[] = [",
        *[
            f"  {{ x: {l['x']}, z: {l['z']}, radius: {l['radius']}, minY: {l['minY']}, maxY: {l['maxY']}, exitX: {l['exitX']}, exitZ: {l['exitZ']} }},"
            for l in LADDERS
        ],
        "];",
        "",
        "export const ROYAL_ASSAULT_BLUE_SPAWNS: SpawnDef[] = [",
        *[f"  {{ x: {x}, z: {z} }}," for x, z, _ in blue_spawns],
        "];",
        "",
        "export const ROYAL_ASSAULT_RED_SPAWNS: SpawnDef[] = [",
        *[f"  {{ x: {x}, z: {z} }}," for x, z, _ in red_spawns],
        "];",
        "",
        f"export const ROYAL_ASSAULT_NAV_RLE_B64 = '{rle_b64}';",
        "",
        "export const ROYAL_ASSAULT_MINIMAP_RECTS: ReadonlyArray<readonly [number, number, number, number]> = [",
        *[f"  [{x}, {z}, {w}, {d}]," for x, z, w, d in mm_rects],
        "];",
        "",
    ]
    OUT_NAV_TS.write_text("\n".join(ts), encoding="utf-8")
    print(f"Wrote {OUT_NAV_TS} ({OUT_NAV_TS.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
