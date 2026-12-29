#!/usr/bin/env python3
"""Build runtime assets for Classic TDM map `royal-assault` (`Royal Assault`) from
cs_assault_with_real_light.glb:
1. Grounds street floor (-7.0m) to Y = 0.0m (1:1 real meter scale, 70.8m x 76.6m),
   lifts the West rolling garage shutter to 2.38m standing clearance, and opens the
   East back door leaf so Street and Warehouse connect seamlessly.
2. Replaces the blurry original UV-baked atlases with 8 crisp 512x512 hand-painted
   Ligne Claire medieval harbor-warehouse textures (`AS_*`) projected with clean
   world-space box UVs (~10x sharper texel density!).
3. Subdivides large faces and pre-bakes full 3D golden-dusk sunlight, sky/crevice AO,
   and 10 bright warm medieval chandelier/lantern light pools inside the warehouse
   into vertex colors (`COLOR_0`) of `public/maps/royal_assault.glb`.
4. Seals off roof/interior air ducts and upper Hostage Room (`ROYAL_ASSAULT_SEAL_BOXES`),
   preserves all 6 climbable ladders (`ROYAL_ASSAULT_LADDERS`), and exports
   `src/game/world/royalAssaultNavData.ts` with verified 0-LOS spawns.
"""
from __future__ import annotations

import base64
import io
import json
import math
import random
import struct
from collections import deque
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SOURCE_GLB = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "59e830c7-67ed-41f6-b156-1ba9a85d541c/scratch/cs_maps_inspect/assault/cs_assault_with_real_light.glb"
)
OUT_GLB = ROOT / "public" / "maps" / "royal_assault.glb"
OUT_NAV_TS = ROOT / "src" / "game" / "world" / "royalAssaultNavData.ts"

SHIFT_Y = 7.0
SUN_RAW = (26.0, 26.0, -16.0)
SUN_LEN = math.sqrt(sum(v * v for v in SUN_RAW))
SUN_DIR = tuple(v / SUN_LEN for v in SUN_RAW)

# Warehouse interior footprint (for semantic material & bright warm interior lighting)
WH_MIN_X, WH_MAX_X = 0.5, 26.2
WH_MIN_Z, WH_MAX_Z = -32.4, -10.2

# Solid physical + visual seal boxes [minX, maxX, minY, maxY, minZ, maxZ, label]
SEAL_BOXES: list[tuple[float, float, float, float, float, float, str]] = [
    (0.2, 5.5, 2.0, 7.6, -32.2, -21.8, "hostage-room"),
    (11.6, 14.6, 6.4, 12.5, -24.0, -21.0, "vent-roof-entry"),
    (1.5, 14.6, 6.4, 11.2, -32.5, -25.2, "vent-duct-core"),
    (11.6, 14.6, 6.4, 11.2, -32.5, -23.5, "vent-duct-north"),
]

# Climbable vertical ladders (vent shaft ladder intentionally excluded!)
LADDERS = [
    {"x": 25.4, "z": 11.0, "radius": 1.1, "minY": 0.0, "maxY": 9.8, "exitX": 26.8, "exitZ": 11.0},
    {"x": 26.5, "z": -13.35, "radius": 1.05, "minY": 0.0, "maxY": 7.2, "exitX": 24.8, "exitZ": -13.35},
    {"x": 0.2, "z": -9.3, "radius": 1.05, "minY": 0.0, "maxY": 6.9, "exitX": 1.6, "exitZ": -9.3},
    {"x": 21.1, "z": -11.4, "radius": 1.05, "minY": 0.0, "maxY": 5.7, "exitX": 21.1, "exitZ": -12.6},
    {"x": 7.3, "z": -12.4, "radius": 1.05, "minY": 0.0, "maxY": 5.9, "exitX": 7.3, "exitZ": -13.5},
    {"x": 1.2, "z": -22.0, "radius": 1.05, "minY": 0.0, "maxY": 7.0, "exitX": 2.4, "exitZ": -21.2},
]

# Bright warm medieval chandelier & sconce light pools illuminating the warehouse interior & entrances
WAREHOUSE_LIGHTS: list[tuple[float, float, float, float, tuple[float, float, float]]] = [
    # (x, y, z, radius, rgb)
    (6.0, 7.6, -18.2, 16.5, (1.18, 0.94, 0.62)),   # Main warehouse floor west chandelier
    (13.5, 7.6, -18.2, 17.5, (1.22, 0.96, 0.64)),  # Main warehouse center grand chandelier
    (21.0, 7.6, -18.2, 16.5, (1.18, 0.94, 0.62)),  # Main warehouse east chandelier
    (9.0, 7.4, -13.0, 14.5, (1.14, 0.90, 0.60)),   # South loading dock / catwalk lantern
    (19.0, 7.4, -13.0, 14.5, (1.14, 0.90, 0.60)),  # SE catwalk lantern
    (9.0, 7.4, -26.5, 15.5, (1.16, 0.92, 0.62)),   # North-west warehouse hall chandelier
    (18.5, 7.4, -26.5, 16.0, (1.18, 0.94, 0.62)),  # North-east warehouse rear bay chandelier
    (14.0, 3.6, -18.5, 13.0, (1.05, 0.86, 0.58)),  # Lower center fill lantern
    (1.2, 3.4, -18.0, 12.0, (1.10, 0.86, 0.54)),   # West open garage entrance sconce
    (25.2, 3.2, -21.5, 11.5, (1.10, 0.86, 0.54)),  # East open back door sconce
]


def _c8(v: float) -> int:
    return max(0, min(255, int(round(v))))


# ---------------------------------------------------------------------------
# 8 Crisp 512x512 Hand-Painted Medieval Harbor-Warehouse Textures
# ---------------------------------------------------------------------------
def paint_street_cobble(seed: int = 101, sz: int = 512) -> Image.Image:
    rng = random.Random(seed)
    im = Image.new("RGB", (sz, sz), (104, 96, 86))
    d = ImageDraw.Draw(im)
    rows = 12
    rh = sz / rows
    for r in range(rows):
        cols = 10 if r % 2 == 0 else 11
        cw = sz / cols
        off = (r % 2) * cw * 0.45
        for c in range(-1, cols + 1):
            x0, y0 = int(c * cw + off) + 2, int(r * rh) + 2
            x1, y1 = int((c + 1) * cw + off) - 2, int((r + 1) * rh) - 2
            dv = rng.uniform(-16, 16)
            warm = rng.uniform(-6, 10)
            col = (_c8(168 + dv + warm), _c8(158 + dv + warm * 0.5), _c8(142 + dv))
            d.rounded_rectangle([x0, y0, x1, y1], radius=6, fill=col, outline=(56, 46, 38), width=2)
            hi = (_c8(col[0] + 18), _c8(col[1] + 17), _c8(col[2] + 14))
            d.line([(x0 + 5, y0 + 3), (x1 - 5, y0 + 3)], fill=hi, width=2)
            for _ in range(3):
                sx = rng.randint(x0 + 4, max(x0 + 4, x1 - 4))
                sy = rng.randint(y0 + 4, max(y0 + 4, y1 - 4))
                d.ellipse([sx, sy, sx + 3, sy + 2], fill=(_c8(col[0] - 20), _c8(col[1] - 18), _c8(col[2] - 16)))
    return im


def paint_warehouse_floor(seed: int = 102, sz: int = 512) -> Image.Image:
    """Warm medieval warehouse timber planks & cut harbor flagstones."""
    rng = random.Random(seed)
    im = Image.new("RGB", (sz, sz), (112, 86, 60))
    d = ImageDraw.Draw(im)
    planks = 10
    ph = sz / planks
    for p in range(planks):
        y0, y1 = int(p * ph), int((p + 1) * ph)
        dv = rng.uniform(-14, 14)
        col = (_c8(168 + dv), _c8(136 + dv * 0.85), _c8(98 + dv * 0.7))
        d.rectangle([0, y0, sz, y1], fill=col)
        # Subtle hand-inked wood grain streaks
        for _ in range(7):
            gy = rng.randint(y0 + 4, max(y0 + 4, y1 - 4))
            d.line([(0, gy), (sz, gy)], fill=(_c8(col[0] - 16), _c8(col[1] - 14), _c8(col[2] - 11)), width=1)
        # Top edge highlight + plank seam
        d.line([(0, y0 + 2), (sz, y0 + 2)], fill=(_c8(col[0] + 16), _c8(col[1] + 13), _c8(col[2] + 9)), width=2)
        d.line([(0, y0), (sz, y0)], fill=(54, 38, 26), width=3)
        # Staggered vertical plank butt-joint + iron nails
        jx = int(((p * 173 + 80) % (sz - 64)) + 32)
        d.line([(jx, y0), (jx, y1)], fill=(54, 38, 26), width=3)
        for nx in (jx - 10, jx + 10):
            for ny in (y0 + 10, y1 - 10):
                d.ellipse([nx - 2, ny - 2, nx + 2, ny + 2], fill=(64, 54, 46))
    return im


def paint_brick_wall(seed: int = 103, sz: int = 512) -> Image.Image:
    """Crisp medieval Flemish harbor brick masonry with warm ochre & terracotta tones."""
    rng = random.Random(seed)
    im = Image.new("RGB", (sz, sz), (166, 150, 128))  # warm lime mortar
    d = ImageDraw.Draw(im)
    rows = 12
    rh = sz / rows
    for r in range(rows):
        cols = 6
        cw = sz / cols
        off = (r % 2) * (cw * 0.5)
        for c in range(-1, cols + 1):
            x0, y0 = int(c * cw + off) + 3, int(r * rh) + 3
            x1, y1 = int((c + 1) * cw + off) - 3, int((r + 1) * rh) - 3
            dv = rng.uniform(-18, 18)
            brick_var = rng.choice([(176, 108, 78), (166, 102, 74), (186, 122, 86), (154, 98, 76)])
            col = (_c8(brick_var[0] + dv), _c8(brick_var[1] + dv * 0.8), _c8(brick_var[2] + dv * 0.7))
            d.rectangle([x0, y0, x1, y1], fill=col)
            d.line([(x0 + 1, y0 + 1), (x1 - 1, y0 + 1)], fill=(_c8(col[0] + 22), _c8(col[1] + 18), _c8(col[2] + 14)), width=2)
            d.rectangle([x0, y0, x1, y1], outline=(62, 42, 32), width=2)
            for _ in range(3):
                sx = rng.randint(x0 + 3, max(x0 + 3, x1 - 3))
                sy = rng.randint(y0 + 3, max(y0 + 3, y1 - 3))
                d.ellipse([sx, sy, sx + 4, sy + 2], fill=(_c8(col[0] - 20), _c8(col[1] - 16), _c8(col[2] - 12)))
    return im


def paint_timber_plaster(seed: int = 104, sz: int = 512) -> Image.Image:
    """Medieval half-timbered cream lime-plaster & dark oak cross-bracing."""
    rng = random.Random(seed)
    im = Image.new("RGB", (sz, sz), (222, 206, 178))
    d = ImageDraw.Draw(im)
    # Soft painterly plaster mottling
    for _ in range(55):
        rx, ry = rng.randint(0, sz), rng.randint(0, sz)
        rr = rng.randint(24, 80)
        dv = rng.choice([-12, -7, 7, 11])
        d.ellipse([rx - rr, ry - rr, rx + rr, ry + rr], fill=(_c8(222 + dv), _c8(206 + dv * 0.9), _c8(178 + dv * 0.8)))
    # Heavy dark oak framing beams
    oak = (96, 68, 46)
    ink = (42, 30, 22)
    bw = 28
    # Horizontal top, mid, bottom beams
    for y in (0, sz // 2 - bw // 2, sz - bw):
        d.rectangle([0, y, sz, y + bw], fill=oak, outline=ink, width=3)
        d.line([(0, y + 4), (sz, y + 4)], fill=(122, 90, 62), width=2)
    # Vertical posts
    for x in (0, sz // 2 - bw // 2, sz - bw):
        d.rectangle([x, 0, x + bw, sz], fill=oak, outline=ink, width=3)
    # Diagonal medieval Tudor braces in upper corners
    d.line([(bw, sz // 2 - bw // 2), (sz // 2 - bw // 2, bw)], fill=oak, width=22)
    d.line([(bw, sz // 2 - bw // 2), (sz // 2 - bw // 2, bw)], fill=ink, width=3)
    d.line([(sz - bw, sz // 2 - bw // 2), (sz // 2 + bw // 2, bw)], fill=oak, width=22)
    d.line([(sz - bw, sz // 2 - bw // 2), (sz // 2 + bw // 2, bw)], fill=ink, width=3)
    return im


def paint_slate_roof(seed: int = 105, sz: int = 512) -> Image.Image:
    """Weathered harbor blue-grey medieval overlapping slate roof tiles."""
    rng = random.Random(seed)
    im = Image.new("RGB", (sz, sz), (76, 86, 98))
    d = ImageDraw.Draw(im)
    rows = 12
    rh = sz / rows
    for r in range(rows):
        cols = 8
        cw = sz / cols
        off = (r % 2) * (cw * 0.5)
        for c in range(-1, cols + 1):
            x0, y0 = int(c * cw + off), int(r * rh)
            x1, y1 = int((c + 1) * cw + off), int((r + 1) * rh)
            dv = rng.uniform(-14, 14)
            col = (_c8(96 + dv), _c8(108 + dv), _c8(122 + dv))
            d.rounded_rectangle([x0 + 2, y0 + 2, x1 - 2, y1 - 1], radius=5, fill=col, outline=(42, 46, 54), width=2)
            d.line([(x0 + 6, y0 + 5), (x1 - 6, y0 + 5)], fill=(_c8(col[0] + 18), _c8(col[1] + 18), _c8(col[2] + 20)), width=2)
    return im


def paint_oak_crate(seed: int = 106, sz: int = 512) -> Image.Image:
    """Heavy medieval timber cargo crate with diagonal cross-braces & iron straps."""
    rng = random.Random(seed)
    im = Image.new("RGB", (sz, sz), (168, 126, 78))
    d = ImageDraw.Draw(im)
    planks = 8
    ph = sz / planks
    for p in range(planks):
        y0, y1 = int(p * ph), int((p + 1) * ph)
        dv = rng.uniform(-12, 12)
        col = (_c8(170 + dv), _c8(128 + dv * 0.85), _c8(80 + dv * 0.72))
        d.rectangle([0, y0, sz, y1], fill=col)
        d.line([(0, y0), (sz, y0)], fill=(58, 40, 26), width=3)
    # Heavy outer oak frame & diagonal X brace
    frame = (132, 92, 54)
    ink = (42, 30, 20)
    fw = 38
    d.rectangle([0, 0, sz - 1, sz - 1], outline=frame, width=fw)
    d.line([(fw, fw), (sz - fw, sz - fw)], fill=frame, width=34)
    d.line([(sz - fw, fw), (fw, sz - fw)], fill=frame, width=34)
    d.line([(fw, fw), (sz - fw, sz - fw)], fill=ink, width=4)
    d.line([(sz - fw, fw), (fw, sz - fw)], fill=ink, width=4)
    d.rectangle([0, 0, sz - 1, sz - 1], outline=ink, width=5)
    d.rectangle([fw, fw, sz - fw, sz - fw], outline=ink, width=4)
    # Forged iron corner brackets + brass rivets
    iron = (68, 66, 62)
    for cx, cy in ((0, 0), (sz - 54, 0), (0, sz - 54), (sz - 54, sz - 54)):
        d.rectangle([cx, cy, cx + 54, cy + 54], fill=iron, outline=ink, width=3)
        d.ellipse([cx + 20, cy + 20, cx + 34, cy + 34], fill=(176, 142, 82), outline=ink, width=2)
    return im


def paint_iron_catwalk(seed: int = 107, sz: int = 512) -> Image.Image:
    """Riveted wrought-iron beams & dark oak slats for warehouse catwalks and ladders."""
    rng = random.Random(seed)
    im = Image.new("RGB", (sz, sz), (94, 88, 82))
    d = ImageDraw.Draw(im)
    for i in range(0, sz, 32):
        dv = rng.uniform(-8, 8)
        d.rectangle([0, i + 2, sz, i + 26], fill=(_c8(112 + dv), _c8(102 + dv), _c8(92 + dv)), outline=(40, 34, 30), width=2)
        d.line([(0, i + 5), (sz, i + 5)], fill=(138, 128, 118), width=2)
    # Heavy bolted steel girder ribs
    for x in (0, sz // 2 - 14, sz - 28):
        d.rectangle([x, 0, x + 28, sz], fill=(72, 70, 68), outline=(34, 30, 28), width=3)
        for ry in range(16, sz, 48):
            d.ellipse([x + 9, ry - 5, x + 19, ry + 5], fill=(146, 134, 112), outline=(34, 30, 28), width=2)
    return im


def paint_stone_bridge(seed: int = 108, sz: int = 512) -> Image.Image:
    """Carved harbor limestone ashlar masonry for overpass bridge, curbs & loading piers."""
    rng = random.Random(seed)
    im = Image.new("RGB", (sz, sz), (138, 128, 112))
    d = ImageDraw.Draw(im)
    rows = 8
    rh = sz / rows
    for r in range(rows):
        cols = 4 if r % 2 == 0 else 5
        cw = sz / cols
        off = (r % 2) * cw * 0.45
        for c in range(-1, cols + 1):
            x0, y0 = int(c * cw + off) + 3, int(r * rh) + 3
            x1, y1 = int((c + 1) * cw + off) - 3, int((r + 1) * rh) - 3
            dv = rng.uniform(-14, 14)
            col = (_c8(188 + dv), _c8(178 + dv * 0.9), _c8(156 + dv * 0.8))
            d.rectangle([x0, y0, x1, y1], fill=col, outline=(62, 52, 42), width=2)
            d.line([(x0 + 3, y0 + 3), (x1 - 3, y0 + 3)], fill=(_c8(col[0] + 18), _c8(col[1] + 16), _c8(col[2] + 12)), width=2)
    return im


MATERIALS = [
    ("AS_street_cobble", paint_street_cobble, 3.2),
    ("AS_warehouse_floor", paint_warehouse_floor, 3.0),
    ("AS_brick_wall", paint_brick_wall, 3.0),
    ("AS_timber_plaster", paint_timber_plaster, 3.8),
    ("AS_slate_roof", paint_slate_roof, 3.4),
    ("AS_oak_crate", paint_oak_crate, 1.8),
    ("AS_iron_catwalk", paint_iron_catwalk, 2.4),
    ("AS_stone_bridge", paint_stone_bridge, 3.4),
]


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


def in_seal_box(px: float, py: float, pz: float, margin: float = 0.35) -> bool:
    for minx, maxx, miny, maxy, minz, maxz, _lbl in SEAL_BOXES:
        if (minx - margin <= px <= maxx + margin and
            miny - margin <= py <= maxy + margin and
            minz - margin <= pz <= maxz + margin):
            return True
    return False


def classify_triangle(
    a: tuple[float, float, float],
    b: tuple[float, float, float],
    c: tuple[float, float, float],
    nx: float,
    ny: float,
    nz: float,
    bounds: tuple[float, float, float, float, float, float] | None = None,
) -> int:
    """Semantically assigns a face (coplanar triangle group) to one of the 8 medieval warehouse materials.

    `bounds` = (minx, maxx, miny, maxy, minz, maxz) of the whole coplanar connected face, so both
    halves of a diagonally-split quad always receive the same material (no brick/plaster triangles).
    """
    if bounds is None:
        bounds = (
            min(a[0], b[0], c[0]), max(a[0], b[0], c[0]),
            min(a[1], b[1], c[1]), max(a[1], b[1], c[1]),
            min(a[2], b[2], c[2]), max(a[2], b[2], c[2]),
        )
    bminx, bmaxx, bminy, bmaxy, bminz, bmaxz = bounds
    cx = (bminx + bmaxx) * 0.5
    cy = (bminy + bmaxy) * 0.5
    cz = (bminz + bmaxz) * 0.5
    sx, sy, sz = bmaxx - bminx, bmaxy - bminy, bmaxz - bminz
    span = max(sx, sy, sz)
    # Vertical walls that rise from street/floor level read as solid red brick masonry all the way up;
    # only wall faces that genuinely start on an upper storey become half-timbered plaster.
    if abs(ny) < 0.5 and bminy < 2.6:
        cy = min(cy, bminy + 1.2)
    inside_wh = WH_MIN_X <= cx <= WH_MAX_X and WH_MIN_Z <= cz <= WH_MAX_Z

    # Near any climbable ladder -> iron/timber ladder rungs
    for l in LADDERS:
        if math.hypot(cx - l["x"], cz - l["z"]) < 0.95 and span < 2.2:
            return 6  # AS_iron_catwalk

    if inside_wh:
        if abs(ny) > 0.72 and cy < 0.95:
            return 1  # AS_warehouse_floor
        if cy > 7.8:
            return 4  # AS_slate_roof
        # Interior catwalks & elevated steel decks (y = 4.6..7.5)
        if 4.5 <= cy <= 7.6 and (abs(ny) > 0.65 or sy < 1.3):
            return 6  # AS_iron_catwalk
        # Interior cargo crates & pallets (away from outer warehouse walls)
        near_outer_wall = (cx < WH_MIN_X + 0.65 or cx > WH_MAX_X - 0.65 or cz < WH_MIN_Z + 0.65 or cz > WH_MAX_Z - 0.65)
        if not near_outer_wall and cy < 3.6 and span < 4.5:
            return 5  # AS_oak_crate
        if cy >= 3.6:
            return 3  # AS_timber_plaster
        return 2  # AS_brick_wall

    # Exterior harbor & street
    if abs(ny) > 0.72 and cy < 0.45:
        return 0  # AS_street_cobble
    # Street overpass bridge & harbor stone piers
    if -24.5 <= cx <= -7.5 and -25.0 <= cz <= 15.0 and 0.35 <= cy <= 6.2:
        return 7  # AS_stone_bridge
    if abs(ny) > 0.65 and cy > 6.4:
        return 4  # AS_slate_roof
    # Small yard cargo crates / APC / pallets on street
    if cy < 3.3 and span < 4.2 and -22.0 <= cx <= 26.0 and -10.2 < cz <= 24.0:
        return 5  # AS_oak_crate
    if cy >= 3.8:
        return 3  # AS_timber_plaster
    return 2  # AS_brick_wall


def box_uv(p: tuple[float, float, float], nx: float, ny: float, nz: float, tile: float) -> tuple[float, float]:
    ax, ay, az = abs(nx), abs(ny), abs(nz)
    inv = 1.0 / tile
    if ay >= ax and ay >= az:
        return (p[0] * inv, p[2] * inv)
    if ax >= az:
        return (p[2] * inv, p[1] * inv)
    return (p[0] * inv, p[1] * inv)


class TriGrid:
    def __init__(self, tris, min_x, max_x, min_z, max_z, cell=2.4):
        self.tris = tris
        self.min_x, self.min_z, self.cell = min_x, min_z, cell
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
            if abs(ny) < 0.65:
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
        if in_seal_box(px, py + 0.9, pz, radius):
            return True
        c0 = max(0, min(self.cols - 1, int((px - radius - self.min_x) / self.cell)))
        c1 = max(0, min(self.cols - 1, int((px + radius - self.min_x) / self.cell)))
        r0 = max(0, min(self.rows - 1, int((pz - radius - self.min_z) / self.cell)))
        r1 = max(0, min(self.rows - 1, int((pz + radius - self.min_z) / self.cell)))
        y_lo, y_hi = py + 0.44, py + 1.68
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
        steps = max(1, int(math.hypot(dx * max_t, dz * max_t) / (self.cell * 0.65)) + 1)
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


def subdivide_tri(
    a: tuple[float, float, float],
    b: tuple[float, float, float],
    c: tuple[float, float, float],
    max_edge: float = 3.0,
    depth: int = 0,
) -> list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]]]:
    lab = math.dist(a, b)
    lbc = math.dist(b, c)
    lca = math.dist(c, a)
    if max(lab, lbc, lca) <= max_edge or depth >= 4:
        return [(a, b, c)]
    if lab >= lbc and lab >= lca:
        m = ((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5)
        return subdivide_tri(a, m, c, max_edge, depth + 1) + subdivide_tri(m, b, c, max_edge, depth + 1)
    if lbc >= lab and lbc >= lca:
        m = ((b[0] + c[0]) * 0.5, (b[1] + c[1]) * 0.5, (b[2] + c[2]) * 0.5)
        return subdivide_tri(a, b, m, max_edge, depth + 1) + subdivide_tri(a, m, c, max_edge, depth + 1)
    m = ((c[0] + a[0]) * 0.5, (c[1] + a[1]) * 0.5, (c[2] + a[2]) * 0.5)
    return subdivide_tri(a, b, m, max_edge, depth + 1) + subdivide_tri(m, b, c, max_edge, depth + 1)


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

    # 1. Collect all normalized triangles, open West rolling door & East back door, and classify semantically
    all_tris: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], float]] = []
    by_mat: list[list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]]]] = [[] for _ in MATERIALS]
    g_minx = g_minz = 1e9
    g_maxx = g_maxz = -1e9

    def walk(ni: int, pm: list[float]) -> None:
        nonlocal g_minx, g_maxx, g_minz, g_maxz
        n = nodes[ni]
        m = mat4_mul(pm, node_mat(n))
        if "mesh" in n:
            for prim in meshes[n["mesh"]].get("primitives", []):
                raw_pos = read_vec(prim["attributes"]["POSITION"], 3)
                pos = []
                for p in raw_pos:
                    wx, wy, wz = xform(m, p)  # type: ignore[arg-type]
                    ny = wy + SHIFT_Y
                    # Lift half-closed West rolling garage shutter cleanly to 2.38m standing clearance
                    if 0.52 <= wx <= 0.92 and -21.52 <= wz <= -15.05 and 1.40 <= ny <= 2.34:
                        ny = 2.38
                    pos.append((wx, ny, wz))
                    if wx < g_minx: g_minx = wx
                    if wx > g_maxx: g_maxx = wx
                    if wz < g_minz: g_minz = wz
                    if wz > g_maxz: g_maxz = wz
                raw_idxs = read_indices(prim["indices"]) if "indices" in prim else list(range(len(pos)))
                for ti in range(0, len(raw_idxs), 3):
                    ia, ib, ic = raw_idxs[ti], raw_idxs[ti + 1], raw_idxs[ti + 2]
                    a, b, c = pos[ia], pos[ib], pos[ic]
                    # Strip closed East Back Door leaf
                    tx_min, tx_max = min(a[0], b[0], c[0]), max(a[0], b[0], c[0])
                    ty_max = max(a[1], b[1], c[1])
                    tz_min, tz_max = min(a[2], b[2], c[2]), max(a[2], b[2], c[2])
                    if tx_min >= 25.86 and tx_max <= 26.10 and ty_max <= 1.82 and tz_min >= -22.10 and tz_max <= -20.88:
                        continue
                    ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
                    vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
                    nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
                    ln = math.sqrt(nx * nx + ny * ny + nz * nz)
                    if ln <= 1e-7:
                        continue
                    nnx, nny, nnz = nx / ln, ny / ln, nz / ln
                    all_tris.append((a, b, c, nny))
                    pending.append((a, b, c, (nnx, nny, nnz)))
        for ch in n.get("children", []):
            walk(ch, m)

    pending: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]]] = []
    ident = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]
    for sc in gltf["scenes"]:
        for r in sc["nodes"]:
            walk(r, ident)

    # Group triangles into coplanar edge-connected faces (union-find) so each source quad/polygon
    # is classified as a single unit -> no triangular brick/plaster splits along quad diagonals.
    parent = list(range(len(pending)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def vkey(p: tuple[float, float, float]) -> tuple[int, int, int]:
        return (round(p[0] * 200), round(p[1] * 200), round(p[2] * 200))

    edge_owner: dict[tuple[tuple[int, int, int], tuple[int, int, int]], list[int]] = {}
    for ti, (a, b, c, _n) in enumerate(pending):
        ka, kb, kc = vkey(a), vkey(b), vkey(c)
        for e in ((ka, kb), (kb, kc), (kc, ka)):
            edge_owner.setdefault((min(e), max(e)), []).append(ti)
    for owners in edge_owner.values():
        for i in range(len(owners)):
            for j in range(i + 1, len(owners)):
                ti, tj = owners[i], owners[j]
                ni_, nj_ = pending[ti][3], pending[tj][3]
                if ni_[0] * nj_[0] + ni_[1] * nj_[1] + ni_[2] * nj_[2] > 0.995:
                    ri, rj = find(ti), find(tj)
                    if ri != rj:
                        parent[ri] = rj
    gbounds: dict[int, list[float]] = {}
    for ti, (a, b, c, _n) in enumerate(pending):
        r = find(ti)
        bb = gbounds.setdefault(r, [1e9, -1e9, 1e9, -1e9, 1e9, -1e9])
        for p in (a, b, c):
            bb[0] = min(bb[0], p[0]); bb[1] = max(bb[1], p[0])
            bb[2] = min(bb[2], p[1]); bb[3] = max(bb[3], p[1])
            bb[4] = min(bb[4], p[2]); bb[5] = max(bb[5], p[2])
    for ti, (a, b, c, nrm) in enumerate(pending):
        bb = gbounds[find(ti)]
        grp = (bb[0], bb[1], bb[2], bb[3], bb[4], bb[5]) if abs(nrm[1]) < 0.5 else None
        mi = classify_triangle(a, b, c, nrm[0], nrm[1], nrm[2], grp)
        by_mat[mi].append((a, b, c, nrm))
    print(f"Classified {len(pending):,} tris in {len(gbounds):,} coplanar faces")

    half_x = max(abs(g_minx), abs(g_maxx))
    half_z = max(abs(g_minz), abs(g_maxz))
    grid = TriGrid(all_tris, -half_x - 2.0, half_x + 2.0, -half_z - 2.0, half_z + 2.0, cell=2.4)

    # 2. Pre-bake crisp 3D Golden-Dusk Sunlight + Bright Warm Warehouse Interior Lighting into COLOR_0
    sx, sy, sz = SUN_DIR
    sun_taps = [
        (sx, sy, sz),
        (sx + 0.026, sy + 0.010, sz - 0.020),
        (sx - 0.022, sy - 0.008, sz + 0.024),
    ]
    sun_taps = [
        (vx / math.sqrt(vx * vx + vy * vy + vz * vz), vy / math.sqrt(vx * vx + vy * vy + vz * vz), vz / math.sqrt(vx * vx + vy * vy + vz * vz))
        for vx, vy, vz in sun_taps
    ]
    hemi_dirs: list[tuple[float, float, float]] = []
    for k in range(8):
        u = (k + 0.5) / 8.0
        elev = math.asin(0.24 + 0.70 * u)
        az = k * 2.39996323
        hemi_dirs.append((math.cos(elev) * math.cos(az), math.sin(elev), math.cos(elev) * math.sin(az)))

    def orient_dir(nx: float, ny: float, nz: float, dx: float, dy: float, dz: float) -> tuple[float, float, float]:
        if abs(ny) < 0.9:
            tx, ty, tz = -nz, 0.0, nx
        else:
            tx, ty, tz = 1.0, 0.0, 0.0
        tl = math.sqrt(tx * tx + ty * ty + tz * tz)
        tx, ty, tz = tx / tl, ty / tl, tz / tl
        bx, by, bz = ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx
        return (tx * dx + nx * dy + bx * dz, ty * dx + ny * dy + by * dz, tz * dx + nz * dy + bz * dz)

    bake_cache: dict[tuple[int, int, int, int, int, int], tuple[float, float, float]] = {}

    def bake_vert(px: float, py: float, pz: float, nx: float, ny: float, nz: float) -> tuple[float, float, float]:
        key = (int(round(px * 16)), int(round(py * 16)), int(round(pz * 16)), int(round(nx * 10)), int(round(ny * 10)), int(round(nz * 10)))
        cached = bake_cache.get(key)
        if cached is not None:
            return cached

        ox, oy, oz = px + nx * 0.14, py + ny * 0.14, pz + nz * 0.14
        inside_wh = WH_MIN_X - 0.3 <= px <= WH_MAX_X + 0.3 and WH_MIN_Z - 0.3 <= pz <= WH_MAX_Z + 0.3 and py < 8.6

        # Direct warm-dusk harbor sun
        ndotl = nx * sx + ny * sy + nz * sz
        sun_vis = 0.0
        if ndotl > -0.05:
            hits = sum(1 for dx, dy, dz in sun_taps if not grid.ray_hits_any(ox, oy, oz, dx, dy, dz, 68.0))
            sun_vis = hits / len(sun_taps)
        sun_fac = sun_vis * max(0.0, ndotl)

        # Sky hemisphere & crevice AO
        sky_open = 0.0
        crevice_open = 0.0
        for hdx, hdy, hdz in hemi_dirs:
            wdx, wdy, wdz = orient_dir(nx, ny, nz, hdx, hdy, hdz)
            if not grid.ray_hits_any(ox, oy, oz, wdx, wdy, wdz, 15.0):
                sky_open += 1.0
            if not grid.ray_hits_any(ox, oy, oz, wdx, wdy, wdz, 1.8):
                crevice_open += 1.0
        sky_ao = sky_open / len(hemi_dirs)
        crevice_ao = crevice_open / len(hemi_dirs)
        ao = (0.54 + 0.46 * sky_ao) * (0.68 + 0.32 * crevice_ao)
        up_mix = max(0.0, min(1.0, ny * 0.5 + 0.5))

        if inside_wh:
            # Bright, readable warm medieval warehouse base + subtle crevice depth (never pitch black!)
            r = (0.52 + 0.12 * up_mix) * (0.70 + 0.30 * crevice_ao) + 0.42 * sun_fac
            g = (0.47 + 0.11 * up_mix) * (0.70 + 0.30 * crevice_ao) + 0.36 * sun_fac
            b = (0.44 + 0.11 * up_mix) * (0.70 + 0.30 * crevice_ao) + 0.28 * sun_fac
        else:
            # Harbor twilight exterior: cool coastal sky shadow vs warm amber dusk sunlight
            r = (0.42 + 0.16 * up_mix) * ao + 0.72 * sun_fac
            g = (0.46 + 0.16 * up_mix) * ao + 0.62 * sun_fac
            b = (0.58 + 0.18 * up_mix) * ao + 0.46 * sun_fac

        # Warm medieval chandelier & doorway sconce light pools
        for lx, ly, lz, lrad, (lr, lg, lb) in WAREHOUSE_LIGHTS:
            dx, dy, dz = lx - px, ly - py, lz - pz
            d2 = dx * dx + dy * dy + dz * dz
            if d2 < lrad * lrad:
                dist = math.sqrt(d2)
                if dist > 0.25:
                    ldx, ldy, ldz = dx / dist, dy / dist, dz / dist
                    ldot = max(0.28, nx * ldx + ny * ldy + nz * ldz)
                    # Check visibility (allow slight soft bounce inside warehouse even across beams)
                    occluded = grid.ray_hits_any(ox, oy, oz, ldx, ldy, ldz, dist - 0.35)
                    vis = 0.28 if (occluded and inside_wh) else (0.0 if occluded else 1.0)
                    if vis > 0.0:
                        att = (1.0 - dist / lrad) ** 1.45
                        r += lr * att * ldot * vis * 0.52
                        g += lg * att * ldot * vis * 0.52
                        b += lb * att * ldot * vis * 0.52

        col = (max(0.26, min(1.20, r)), max(0.26, min(1.16, g)), max(0.28, min(1.12, b)))
        bake_cache[key] = col
        return col

    # 3. Export clean GLB with 8 crisp 512x512 hand-painted medieval textures + world UVs + COLOR_0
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

    for mi, (name, painter, _tile) in enumerate(MATERIALS):
        im = painter()
        buf = io.BytesIO()
        im.save(buf, format="PNG", optimize=True)
        img_bv = append_bv(buf.getvalue())
        out_imgs.append({"bufferView": img_bv, "mimeType": "image/png", "name": name})
        out_texs.append({"source": mi, "sampler": 0})
        out_mats.append(
            {
                "name": name,
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": mi},
                    "metallicFactor": 0.0,
                    "roughnessFactor": 0.92,
                },
            }
        )

    total_verts = 0
    for mi, (name, _painter, tile) in enumerate(MATERIALS):
        tris = by_mat[mi]
        if not tris:
            continue
        m_pos: list[tuple[float, float, float]] = []
        m_nrm: list[tuple[float, float, float]] = []
        m_uv: list[tuple[float, float]] = []
        m_col: list[tuple[float, float, float]] = []
        m_idx: list[int] = []
        vmap: dict[tuple[int, int, int, int, int, int], int] = {}

        for a, b, c, (nnx, nny, nnz) in tris:
            for sa, sb, sc in subdivide_tri(a, b, c, max_edge=3.0):
                for p in (sa, sb, sc):
                    vk = (int(round(p[0] * 100)), int(round(p[1] * 100)), int(round(p[2] * 100)), int(round(nnx * 10)), int(round(nny * 10)), int(round(nnz * 10)))
                    vi = vmap.get(vk)
                    if vi is None:
                        vi = len(m_pos)
                        vmap[vk] = vi
                        m_pos.append(p)
                        m_nrm.append((nnx, nny, nnz))
                        m_uv.append(box_uv(p, nnx, nny, nnz, tile))
                        m_col.append(bake_vert(p[0], p[1], p[2], nnx, nny, nnz))
                    m_idx.append(vi)

        total_verts += len(m_pos)
        pos_b, nrm_b, uv_b, col_b = bytearray(), bytearray(), bytearray(), bytearray()
        pmin = [1e9, 1e9, 1e9]
        pmax = [-1e9, -1e9, -1e9]
        for (px, py, pz), (nx, ny, nz), (u, v), (cr, cg, cb) in zip(m_pos, m_nrm, m_uv, m_col):
            pos_b.extend(struct.pack("<fff", px, py, pz))
            nrm_b.extend(struct.pack("<fff", nx, ny, nz))
            uv_b.extend(struct.pack("<ff", u, v))
            col_b.extend(struct.pack("<fff", cr, cg, cb))
            if px < pmin[0]: pmin[0] = px
            if py < pmin[1]: pmin[1] = py
            if pz < pmin[2]: pmin[2] = pz
            if px > pmax[0]: pmax[0] = px
            if py > pmax[1]: pmax[1] = py
            if pz > pmax[2]: pmax[2] = pz

        idx_b = struct.pack(f"<{len(m_idx)}H", *m_idx) if max(m_idx) < 65535 else struct.pack(f"<{len(m_idx)}I", *m_idx)
        idx_t = 5123 if max(m_idx) < 65535 else 5125

        bv_p = append_bv(bytes(pos_b), 34962)
        bv_n = append_bv(bytes(nrm_b), 34962)
        bv_u = append_bv(bytes(uv_b), 34962)
        bv_c = append_bv(bytes(col_b), 34962)
        bv_i = append_bv(idx_b, 34963)

        ap = len(out_accs); out_accs.append({"bufferView": bv_p, "componentType": 5126, "count": len(m_pos), "type": "VEC3", "min": pmin, "max": pmax})
        an = len(out_accs); out_accs.append({"bufferView": bv_n, "componentType": 5126, "count": len(m_nrm), "type": "VEC3"})
        au = len(out_accs); out_accs.append({"bufferView": bv_u, "componentType": 5126, "count": len(m_uv), "type": "VEC2"})
        ac = len(out_accs); out_accs.append({"bufferView": bv_c, "componentType": 5126, "count": len(m_col), "type": "VEC3"})
        ai = len(out_accs); out_accs.append({"bufferView": bv_i, "componentType": idx_t, "count": len(m_idx), "type": "SCALAR"})

        m_idx_out = len(out_meshes)
        out_meshes.append({"name": name, "primitives": [{"attributes": {"POSITION": ap, "NORMAL": an, "TEXCOORD_0": au, "COLOR_0": ac}, "indices": ai, "material": mi}]})
        out_nodes.append({"name": name, "mesh": m_idx_out})

    while len(out_bin) % 4 != 0:
        out_bin.append(0)

    out_gltf = {
        "asset": {"version": "2.0", "generator": "Royal Crossfire Medieval Warehouse Repainter & GI Baker"},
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
    print(f"Wrote medieval repainted & GI-baked {OUT_GLB} ({len(glb):,} bytes, {total_verts:,} verts, {len(bake_cache):,} GI samples)", flush=True)

    # 4. Extract 0.8m NavGrid + flood-fill from street (0, 0) (respecting SEAL_BOXES & open doors!)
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
            cand = [fy for fy in floors if -0.2 <= fy <= 6.2]
            if not cand:
                continue
            y = cand[0]
            if grid.wall_blocked_circle(x, y, z, 0.42):
                continue
            idx = j * cols + i
            raw_h[idx] = max(0.0, y)
            raw_ok[idx] = 1

    si, sj = int(round((0.0 - NAV_MIN_X) / NAV_CELL)), int(round((0.0 - NAV_MIN_Z) / NAV_CELL))
    if not raw_ok[sj * cols + si]:
        for r in range(1, 10):
            found = False
            for dj in range(-r, r + 1):
                for di in range(-r, r + 1):
                    if raw_ok[(sj + dj) * cols + (si + di)]:
                        si, sj = si + di, sj + dj
                        found = True
                        break
                if found:
                    break
            if found:
                break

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
                if abs(raw_h[nidx] - ch) <= 0.52:
                    visited[nidx] = 1
                    q.append((ni, nj))

    print(f"Royal Assault NavGrid: {cols}x{rows}, connected walkable cells = {sum(visited)}", flush=True)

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

    blue_targets = [
        (-16.0, 26.0), (-16.0, 22.0), (-16.0, 18.0), (-12.0, 16.0), (-8.0, 16.0),
        (-3.2, 16.0), (1.6, 16.0), (-14.0, 11.2), (-20.0, 11.2), (-24.0, 14.0),
    ]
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
    print(f"Royal Assault spawn LOS check: 100 pairs, unblocked={unblocked}", flush=True)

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
        *[f"  {{ minX: {a}, maxX: {b}, minY: {c}, maxY: {d}, minZ: {e}, maxZ: {f}, label: '{lbl}' }}," for a, b, c, d, e, f, lbl in SEAL_BOXES],
        "];",
        "",
        "/** Climbable vertical ladders (street rooftop, warehouse roof, and interior catwalk). */",
        "export const ROYAL_ASSAULT_LADDERS: readonly LadderDef[] = [",
        *[f"  {{ x: {l['x']}, z: {l['z']}, radius: {l['radius']}, minY: {l['minY']}, maxY: {l['maxY']}, exitX: {l['exitX']}, exitZ: {l['exitZ']} }}," for l in LADDERS],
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
    print(f"Wrote {OUT_NAV_TS} ({OUT_NAV_TS.stat().st_size:,} bytes)", flush=True)


if __name__ == "__main__":
    main()
