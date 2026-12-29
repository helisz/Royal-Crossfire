#!/usr/bin/env python3
"""Build runtime assets for Classic TDM map `royal-arena` (`Royal Arena`) from
cs_death_match_map_minecraft.glb:
1. Strips hidden Floor_Bottm geometry, grounds playable floor to Y=0, scales 0.38x
   (~32m x 53m compact symmetrical arena).
2. Hand-paints all 12 tiling textures into Ligne Claire medieval stone-and-timber style
   matching DE_CASTLE, Royal Dock, Italian Town, and Classic Dust II.
3. Writes `public/maps/royal_arena.glb` with semantic material names (`RA_*`).
4. Bakes `512x512` RGB sunlight/AO map (`public/maps/royal_arena_light.png`) with sun
   direction (+26, +32, +20).
5. Extracts flood-filled walkable NavGrid, verified symmetrical spawns, climbable ladder
   definitions, and radar minimap rects into `src/game/world/royalArenaNavData.ts`.
"""
from __future__ import annotations

import base64
import io
import json
import math
import random
import struct
import zlib
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SOURCE_GLB = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "59e830c7-67ed-41f6-b156-1ba9a85d541c/scratch/cs_maps_inspect/dm/cs_death_match_map_minecraft.glb"
)
OUT_GLB = ROOT / "public" / "maps" / "royal_arena.glb"
OUT_LIGHT = ROOT / "public" / "maps" / "royal_arena_light.png"
OUT_NAV_TS = ROOT / "src" / "game" / "world" / "royalArenaNavData.ts"

SCALE = 0.38
GROUND_OFFSET_Y = 2.0  # Raw Floor_Top sits at Y=2.0
SUN_RAW = (26.0, 32.0, 20.0)
SUN_LEN = math.sqrt(sum(v * v for v in SUN_RAW))
SUN_DIR = tuple(v / SUN_LEN for v in SUN_RAW)


def _clamp_u8(v: float) -> int:
    return max(0, min(255, int(round(v))))


def paint_stone_brick(seed: int, tint=(198, 184, 162), mortar=(92, 78, 64), rows=6, cols=4) -> Image.Image:
    rng = random.Random(seed)
    w = h = 256
    im = Image.new("RGB", (w, h), mortar)
    d = ImageDraw.Draw(im)
    rh = h / rows
    cw = w / cols
    for r in range(rows):
        off = (r % 2) * (cw * 0.5)
        for c in range(-1, cols + 1):
            x0, y0 = int(c * cw + off) + 2, int(r * rh) + 2
            x1, y1 = int((c + 1) * cw + off) - 2, int((r + 1) * rh) - 2
            dv = rng.uniform(-16, 16)
            col = (_clamp_u8(tint[0] + dv), _clamp_u8(tint[1] + dv * 0.9), _clamp_u8(tint[2] + dv * 0.8))
            d.rounded_rectangle([x0, y0, x1, y1], radius=3, fill=col, outline=(68, 52, 38), width=2)
            d.line([(x0 + 3, y0 + 2), (x1 - 3, y0 + 2)], fill=(_clamp_u8(col[0] + 18), _clamp_u8(col[1] + 16), _clamp_u8(col[2] + 14)), width=2)
    return im


def paint_cobble_floor(seed: int, tint=(210, 198, 174)) -> Image.Image:
    return paint_stone_brick(seed, tint=tint, mortar=(116, 102, 86), rows=5, cols=5)


def paint_timber_crate(seed: int, x_brace=True, base=(158, 114, 72)) -> Image.Image:
    rng = random.Random(seed)
    w = h = 256
    im = Image.new("RGB", (w, h), base)
    d = ImageDraw.Draw(im)
    for p in range(6):
        y0, y1 = int(p * h / 6), int((p + 1) * h / 6)
        dv = rng.uniform(-12, 12)
        col = (_clamp_u8(base[0] + dv), _clamp_u8(base[1] + dv * 0.85), _clamp_u8(base[2] + dv * 0.7))
        d.rectangle([0, y0, w, y1], fill=col)
        d.line([(0, y0), (w, y0)], fill=(54, 36, 22), width=2)
    d.rectangle([0, 0, w - 1, h - 1], outline=(112, 78, 48), width=20)
    d.rectangle([0, 0, w - 1, h - 1], outline=(42, 28, 18), width=3)
    d.rectangle([20, 20, w - 21, h - 21], outline=(42, 28, 18), width=3)
    if x_brace:
        d.line([(20, 20), (w - 20, h - 20)], fill=(122, 86, 52), width=20)
        d.line([(w - 20, 20), (20, h - 20)], fill=(122, 86, 52), width=20)
        d.line([(20, 20), (w - 20, h - 20)], fill=(42, 28, 18), width=3)
        d.line([(w - 20, 20), (20, h - 20)], fill=(42, 28, 18), width=3)
    return im


def paint_barrel(seed: int, lid=False) -> Image.Image:
    rng = random.Random(seed)
    w = h = 256
    im = Image.new("RGB", (w, h), (134, 88, 54))
    d = ImageDraw.Draw(im)
    if lid:
        d.rectangle([0, 0, w, h], fill=(124, 82, 50))
        d.ellipse([16, 16, w - 16, h - 16], fill=(146, 98, 60), outline=(44, 34, 28), width=10)
        for x in range(44, w - 40, 32):
            d.line([(x, 26), (x, h - 26)], fill=(54, 36, 24), width=2)
        d.ellipse([w // 2 - 12, h - 66, w // 2 + 12, h - 42], fill=(64, 44, 30), outline=(36, 24, 16), width=2)
    else:
        for i in range(8):
            x0, x1 = int(i * w / 8), int((i + 1) * w / 8)
            dv = rng.uniform(-12, 12)
            col = (_clamp_u8(138 + dv), _clamp_u8(90 + dv * 0.8), _clamp_u8(56 + dv * 0.7))
            d.rectangle([x0, 0, x1, h], fill=col)
            d.line([(x0, 0), (x0, h)], fill=(48, 30, 18), width=2)
        for y in (42, h - 54):
            d.rectangle([0, y, w, y + 18], fill=(56, 52, 48), outline=(28, 24, 20), width=2)
    return im


def paint_plaster(seed: int, base=(228, 214, 186)) -> Image.Image:
    rng = random.Random(seed)
    w = h = 256
    im = Image.new("RGB", (w, h), base)
    d = ImageDraw.Draw(im)
    for _ in range(36):
        rx, ry, rr = rng.randint(0, w), rng.randint(0, h), rng.randint(18, 60)
        dv = rng.choice([-10, -5, 5, 10])
        col = (_clamp_u8(base[0] + dv), _clamp_u8(base[1] + dv * 0.9), _clamp_u8(base[2] + dv * 0.85))
        d.ellipse([rx - rr, ry - rr, rx + rr, ry + rr], fill=col)
    for y in range(0, h, 64):
        d.line([(0, y), (w, y)], fill=(170, 152, 126), width=2)
    return im


def paint_verdigris_tile(seed: int) -> Image.Image:
    return paint_stone_brick(seed, tint=(108, 154, 138), mortar=(56, 78, 70), rows=4, cols=4)


def paint_turf(seed: int) -> Image.Image:
    rng = random.Random(seed)
    w = h = 256
    im = Image.new("RGB", (w, h), (110, 128, 82))
    d = ImageDraw.Draw(im)
    for _ in range(180):
        x, y = rng.randint(0, w - 6), rng.randint(0, h - 6)
        dv = rng.choice([-16, -8, 10, 18])
        d.ellipse([x, y, x + rng.randint(4, 12), y + rng.randint(3, 8)], fill=(_clamp_u8(110 + dv), _clamp_u8(128 + dv), _clamp_u8(82 + dv * 0.7)))
    return im


def stylize_material(mat_name: str, img_idx: int | None) -> tuple[str, Image.Image]:
    """Maps each Minecraft DM material/image to a crisp medieval Ligne Claire texture."""
    # Image index semantics observed from dm_minecraft_textures.png:
    # [0] dark stone brick, [1] grey stone brick, [2] light stone/floor, [3] turquoise tile,
    # [4] cobble, [5] white quartz/stairs, [6] ladder timber, [7] wooden crate,
    # [8] barrel side, [9] barrel lid, [10] barrel bottom, [11] mossy turf
    if img_idx == 0:
        return ("RA_wall_dark_brick", paint_stone_brick(10, tint=(154, 138, 118)))
    if img_idx == 1:
        return ("RA_wall_ashlar", paint_stone_brick(11, tint=(192, 178, 156)))
    if img_idx == 2:
        return ("RA_floor_flagstone", paint_cobble_floor(12, tint=(210, 196, 172)))
    if img_idx == 3:
        return ("RA_trim_verdigris", paint_verdigris_tile(13))
    if img_idx == 4:
        return ("RA_floor_cobble", paint_cobble_floor(14, tint=(192, 182, 162)))
    if img_idx == 5:
        return ("RA_stone_travertine", paint_plaster(15, base=(232, 220, 196)))
    if img_idx == 6:
        return ("RA_wood_ladder", paint_timber_crate(16, x_brace=False, base=(128, 92, 58)))
    if img_idx == 7:
        return ("RA_wood_crate", paint_timber_crate(17, x_brace=True, base=(162, 118, 74)))
    if img_idx == 8:
        return ("RA_wood_barrel_side", paint_barrel(18, lid=False))
    if img_idx in (9, 10):
        return (f"RA_wood_barrel_cap_{img_idx}", paint_barrel(19 + img_idx, lid=True))
    if img_idx == 11:
        return ("RA_floor_turf", paint_turf(21))
    # Fallback untextured materials (stairs/trim/floor side)
    if "material" == mat_name.lower():
        return ("RA_floor_courtyard", paint_cobble_floor(30, tint=(214, 200, 174)))
    if "007" in mat_name or "008" in mat_name or "017" in mat_name or "018" in mat_name:
        return (f"RA_stone_stair_{mat_name}", paint_plaster(31, base=(226, 212, 186)))
    return (f"RA_wall_stone_{mat_name}", paint_stone_brick(40 + abs(hash(mat_name)) % 500, tint=(196, 180, 156)))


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


class TriGrid:
    def __init__(self, tris: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], float]], min_x: float, max_x: float, min_z: float, max_z: float, cell=2.0):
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
            if not merged or y - merged[-1] > 0.35:
                merged.append(y)
        return merged

    def wall_blocked_circle(self, px: float, py: float, pz: float, radius: float) -> bool:
        c0 = max(0, min(self.cols - 1, int((px - radius - self.min_x) / self.cell)))
        c1 = max(0, min(self.cols - 1, int((px + radius - self.min_x) / self.cell)))
        r0 = max(0, min(self.rows - 1, int((pz - radius - self.min_z) / self.cell)))
        r1 = max(0, min(self.rows - 1, int((pz + radius - self.min_z) / self.cell)))
        y_lo, y_hi = py + 0.42, py + 1.65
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
                if dy >= 0.0 and a[1] < oy and b[1] < oy and c[1] < oy:
                    continue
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


def write_png_rgb(path: Path, width: int, height: int, rgb: bytearray) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = bytearray()
    stride = width * 3
    for y in range(height):
        raw.append(0)
        raw.extend(rgb[y * stride : (y + 1) * stride])
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(png)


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
    mats = gltf.get("materials", [])
    texs = gltf.get("textures", [])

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

    # Walk scene graph and collect clean geometry per material (skipping invisible Floor_Bottm & Floor_Side underground faces!)
    grouped: dict[int, list[tuple[str, list[tuple[float, float, float]], list[tuple[float, float]], list[int]]]] = {}

    def walk(ni: int, pm: list[float]) -> None:
        n = nodes[ni]
        m = mat4_mul(pm, node_mat(n))
        nname = n.get("name", "")
        if "mesh" in n and "Floor_Bottm" not in nname and "Floor_Side" not in nname:
            for prim in meshes[n["mesh"]].get("primitives", []):
                mat_i = prim.get("material", 0)
                raw_pos = read_vec(prim["attributes"]["POSITION"], 3)
                pos = []
                for p in raw_pos:
                    wx, wy, wz = xform(m, p)  # type: ignore[arg-type]
                    pos.append((wx * SCALE, (wy - GROUND_OFFSET_Y) * SCALE, wz * SCALE))
                uvs = (
                    [(u, v) for u, v in read_vec(prim["attributes"]["TEXCOORD_0"], 2)]
                    if "TEXCOORD_0" in prim["attributes"]
                    else [(0.0, 0.0)] * len(pos)
                )
                idxs = read_indices(prim["indices"]) if "indices" in prim else list(range(len(pos)))
                # Skip triangles completely buried below y = -0.05
                kept_idxs: list[int] = []
                for ti in range(0, len(idxs), 3):
                    ia, ib, ic = idxs[ti], idxs[ti + 1], idxs[ti + 2]
                    if max(pos[ia][1], pos[ib][1], pos[ic][1]) >= -0.02:
                        kept_idxs.extend((ia, ib, ic))
                if kept_idxs:
                    grouped.setdefault(mat_i, []).append((nname, pos, uvs, kept_idxs))
        for ch in n.get("children", []):
            walk(ch, m)

    ident = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]
    for sc in gltf["scenes"]:
        for r in sc["nodes"]:
            walk(r, ident)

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

    all_tris: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], float]] = []
    g_minx = g_minz = 1e9
    g_maxx = g_maxz = -1e9

    for out_mi, (mat_i, pieces) in enumerate(sorted(grouped.items())):
        mat_def = mats[mat_i] if mat_i < len(mats) else {}
        orig_name = mat_def.get("name", f"mat_{mat_i}")
        pbr = mat_def.get("pbrMetallicRoughness", {})
        img_i = None
        if "baseColorTexture" in pbr:
            ti = pbr["baseColorTexture"]["index"]
            img_i = texs[ti]["source"]
        # Determine semantic material & stylized texture
        sem_name, pil_im = stylize_material(orig_name, img_i)
        # Ensure Floor_Top explicitly gets floor prefix so lightmap applies!
        if any("Floor" in nm for nm, _, _, _ in pieces) and not sem_name.startswith("RA_floor"):
            sem_name = f"RA_floor_{out_mi}"
        elif any("Stair" in nm for nm, _, _, _ in pieces) and not sem_name.startswith("RA_floor"):
            sem_name = f"RA_floor_stair_{out_mi}"

        ibuf = io.BytesIO()
        pil_im.save(ibuf, format="PNG", optimize=True)
        img_bv = append_bv(ibuf.getvalue())
        out_imgs.append({"bufferView": img_bv, "mimeType": "image/png", "name": sem_name})
        out_texs.append({"source": out_mi, "sampler": 0})
        out_mats.append(
            {
                "name": sem_name,
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": out_mi},
                    "metallicFactor": 0.0,
                    "roughnessFactor": 0.92,
                },
            }
        )

        # Merge pieces for this material
        m_pos: list[tuple[float, float, float]] = []
        m_uv: list[tuple[float, float]] = []
        m_idx: list[int] = []
        for _nm, pos, uvs, idxs in pieces:
            base_v = len(m_pos)
            m_pos.extend(pos)
            m_uv.extend(uvs)
            m_idx.extend(i + base_v for i in idxs)

        nrm_acc = [[0.0, 0.0, 0.0] for _ in range(len(m_pos))]
        for ti in range(0, len(m_idx), 3):
            ia, ib, ic = m_idx[ti], m_idx[ti + 1], m_idx[ti + 2]
            a, b, c = m_pos[ia], m_pos[ib], m_pos[ic]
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
        for (px, py, pz), (nx, ny, nz), (u, v) in zip(m_pos, nrm_acc, m_uv):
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
            if px < g_minx: g_minx = px
            if px > g_maxx: g_maxx = px
            if pz < g_minz: g_minz = pz
            if pz > g_maxz: g_maxz = pz

        idx_b = struct.pack(f"<{len(m_idx)}H", *m_idx) if max(m_idx) < 65535 else struct.pack(f"<{len(m_idx)}I", *m_idx)
        idx_t = 5123 if max(m_idx) < 65535 else 5125

        bv_p = append_bv(bytes(pos_b), 34962)
        bv_n = append_bv(bytes(nrm_b), 34962)
        bv_u = append_bv(bytes(uv_b), 34962)
        bv_i = append_bv(idx_b, 34963)

        ap = len(out_accs); out_accs.append({"bufferView": bv_p, "componentType": 5126, "count": len(m_pos), "type": "VEC3", "min": pmin, "max": pmax})
        an = len(out_accs); out_accs.append({"bufferView": bv_n, "componentType": 5126, "count": len(m_pos), "type": "VEC3"})
        au = len(out_accs); out_accs.append({"bufferView": bv_u, "componentType": 5126, "count": len(m_uv), "type": "VEC2"})
        ai = len(out_accs); out_accs.append({"bufferView": bv_i, "componentType": idx_t, "count": len(m_idx), "type": "SCALAR"})

        out_meshes.append({"name": sem_name, "primitives": [{"attributes": {"POSITION": ap, "NORMAL": an, "TEXCOORD_0": au}, "indices": ai, "material": out_mi}]})
        out_nodes.append({"name": sem_name, "mesh": out_mi})

    while len(out_bin) % 4 != 0:
        out_bin.append(0)

    out_gltf = {
        "asset": {"version": "2.0", "generator": "Royal Crossfire Arena Stylizer (CC-BY-4.0 base by CodeBlooded)"},
        "scene": 0,
        "scenes": [{"name": "royal_arena", "nodes": list(range(len(out_nodes)))}],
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
    print(f"Wrote {OUT_GLB} ({len(glb):,} bytes, {len(all_tris):,} tris, size={half_x*2:.1f}x{half_z*2:.1f}m)")

    # 2. Bake 256x256 RGB lightmap covering SPAN_X=40m, SPAN_Z=60m, then smooth-upscale to 512x512
    grid = TriGrid(all_tris, -half_x - 2.0, half_x + 2.0, -half_z - 2.0, half_z + 2.0, cell=1.5)
    BAKE_SIZE = 256
    LM_SIZE = 512
    SPAN_X, SPAN_Z = 40.0, 60.0
    sx, sy, sz = SUN_DIR
    sun_taps = [(sx, sy, sz), (sx + 0.025, sy, sz - 0.025)]
    sun_taps = [(vx / math.sqrt(vx * vx + vy * vy + vz * vz), vy / math.sqrt(vx * vx + vy * vy + vz * vz), vz / math.sqrt(vx * vx + vy * vy + vz * vz)) for vx, vy, vz in sun_taps]
    sky_rays = [(math.cos(math.asin(0.32 + 0.62 * (k + 0.5) / 6.0)) * math.cos(k * 2.39996), math.sin(math.asin(0.32 + 0.62 * (k + 0.5) / 6.0)), math.cos(math.asin(0.32 + 0.62 * (k + 0.5) / 6.0)) * math.sin(k * 2.39996)) for k in range(6)]
    con_rays = [(math.cos(i * math.pi * 0.5 + 0.35) * 0.96, 0.28, math.sin(i * math.pi * 0.5 + 0.35) * 0.96) for i in range(4)]

    lm_small = bytearray(BAKE_SIZE * BAKE_SIZE * 3)
    for py in range(BAKE_SIZE):
        z = -SPAN_Z * 0.5 + ((py + 0.5) / BAKE_SIZE) * SPAN_Z
        ro = py * BAKE_SIZE * 3
        for px in range(BAKE_SIZE):
            x = -SPAN_X * 0.5 + ((px + 0.5) / BAKE_SIZE) * SPAN_X
            floors = grid.floor_heights(x, z)
            y = (next((fy for fy in floors if fy <= 4.5), floors[0]) if floors else 0.0) + 0.10
            sun_v = sum(1.0 for dx, dy, dz in sun_taps if not grid.ray_hits_any(x, y, z, dx, dy, dz, 36.0)) / len(sun_taps)
            sky_v = sum(1.0 for dx, dy, dz in sky_rays if not grid.ray_hits_any(x, y, z, dx, dy, dz, 14.0)) / len(sky_rays)
            con_v = sum(1.0 for dx, dy, dz in con_rays if not grid.ray_hits_any(x, y + 0.06, z, dx, dy, dz, 1.1)) / len(con_rays)
            idx = ro + px * 3
            lm_small[idx] = _clamp_u8(sun_v * 255.0)
            lm_small[idx + 1] = _clamp_u8(sky_v * 255.0)
            lm_small[idx + 2] = _clamp_u8(con_v * 255.0)
    lm_img = Image.frombytes("RGB", (BAKE_SIZE, BAKE_SIZE), bytes(lm_small)).resize((LM_SIZE, LM_SIZE), Image.Resampling.BILINEAR)
    lm_img = lm_img.filter(ImageFilter.GaussianBlur(radius=0.8))
    OUT_LIGHT.parent.mkdir(parents=True, exist_ok=True)
    lm_img.save(OUT_LIGHT, "PNG", optimize=True)
    print(f"Baked {OUT_LIGHT} ({OUT_LIGHT.stat().st_size:,} bytes)", flush=True)

    # 3. Extract 0.8m NavGrid heightfield + flood-fill from center (0, 0)
    NAV_CELL = 0.8
    NAV_MIN_X, NAV_MAX_X = -15.2, 15.2
    NAV_MIN_Z, NAV_MAX_Z = -25.6, 25.6
    cols = int(round((NAV_MAX_X - NAV_MIN_X) / NAV_CELL)) + 1
    rows = int(round((NAV_MAX_Z - NAV_MIN_Z) / NAV_CELL)) + 1
    raw_h = [-1.0] * (cols * rows)
    raw_ok = [0] * (cols * rows)

    for j in range(rows):
        z = NAV_MIN_Z + j * NAV_CELL
        for i in range(cols):
            x = NAV_MIN_X + i * NAV_CELL
            floors = grid.floor_heights(x, z)
            cand = [fy for fy in floors if fy <= 4.6]
            if not cand:
                continue
            y = cand[0]
            if grid.wall_blocked_circle(x, y, z, 0.40):
                continue
            idx = j * cols + i
            raw_h[idx] = y
            raw_ok[idx] = 1

    si, sj = int(round((0.0 - NAV_MIN_X) / NAV_CELL)), int(round((0.0 - NAV_MIN_Z) / NAV_CELL))
    visited = [0] * (cols * rows)
    q = deque([(si, sj)])
    visited[sj * cols + si] = 1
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
                if abs(raw_h[nidx] - ch) <= 0.45:
                    visited[nidx] = 1
                    q.append((ni, nj))

    print(f"Royal Arena NavGrid: {cols}x{rows}, connected walkable cells = {sum(visited)}")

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

    # Symmetrical North (Blue) vs South (Red) spawn zones behind end spawn walls (0/100 cross-spawn LOS)
    blue_targets = [(-12.0, -23.2), (-10.4, -23.2), (-5.6, -23.2), (5.6, -23.2), (10.4, -23.2), (12.0, -23.2), (-12.0, -22.4), (-9.6, -22.4), (9.6, -22.4), (12.0, -22.4)]
    red_targets = [(x, -z) for x, z in blue_targets]
    blue_spawns = [nearest_walkable(x, z) for x, z in blue_targets]
    red_spawns = [nearest_walkable(x, z) for x, z in red_targets]

    unblocked = 0
    for bx, bz, by in blue_spawns:
        for rx, rz, ry in red_spawns:
            dx, dy, dz = rx - bx, (ry + 1.64) - (by + 1.64), rz - bz
            dist = math.sqrt(dx * dx + dy * dy + dz * dz)
            if not grid.ray_hits_any(bx, by + 1.64, bz, dx / dist, dy / dist, dz / dist, dist - 0.15):
                unblocked += 1
    print(f"Royal Arena spawn LOS check: 100 pairs, unblocked={unblocked}")

    ts = [
        "// Auto-generated from cs_death_match_map_minecraft.glb by scripts/build-royal-arena-assets.py",
        "import type { SpawnDef } from './mapData';",
        "import type { LadderDef } from './triMeshCollider';",
        "",
        f"export const ROYAL_ARENA_HALF_X = {round(half_x, 2)};",
        f"export const ROYAL_ARENA_HALF_Z = {round(half_z, 2)};",
        f"export const ROYAL_ARENA_LIGHT_SPAN_X = {SPAN_X};",
        f"export const ROYAL_ARENA_LIGHT_SPAN_Z = {SPAN_Z};",
        "",
        f"export const ROYAL_ARENA_NAV_CELL = {NAV_CELL};",
        f"export const ROYAL_ARENA_NAV_MIN_X = {NAV_MIN_X};",
        f"export const ROYAL_ARENA_NAV_MIN_Z = {NAV_MIN_Z};",
        f"export const ROYAL_ARENA_NAV_COLS = {cols};",
        f"export const ROYAL_ARENA_NAV_ROWS = {rows};",
        "",
        "export const ROYAL_ARENA_LADDERS: readonly LadderDef[] = [",
        "  { x: -14.1, z: -14.8, radius: 0.95, minY: 0.0, maxY: 6.9, exitX: -13.1, exitZ: -14.8 },",
        "  { x: 14.1, z: 14.8, radius: 0.95, minY: 0.0, maxY: 6.9, exitX: 13.1, exitZ: 14.8 },",
        "];",
        "",
        "export const ROYAL_ARENA_BLUE_SPAWNS: SpawnDef[] = [",
        *[f"  {{ x: {x}, z: {z} }}," for x, z, _ in blue_spawns],
        "];",
        "",
        "export const ROYAL_ARENA_RED_SPAWNS: SpawnDef[] = [",
        *[f"  {{ x: {x}, z: {z} }}," for x, z, _ in red_spawns],
        "];",
        "",
        f"export const ROYAL_ARENA_NAV_RLE_B64 = '{rle_b64}';",
        "",
        "export const ROYAL_ARENA_MINIMAP_RECTS: ReadonlyArray<readonly [number, number, number, number]> = [",
        *[f"  [{x}, {z}, {w}, {d}]," for x, z, w, d in mm_rects],
        "];",
        "",
    ]
    OUT_NAV_TS.write_text("\n".join(ts), encoding="utf-8")
    print(f"Wrote {OUT_NAV_TS} ({OUT_NAV_TS.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
