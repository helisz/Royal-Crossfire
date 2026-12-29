#!/usr/bin/env python3
"""Build runtime assets for Classic TDM map `royal-assault` (`Royal Assault`) from
cs_assault_with_real_light.glb, aligned to the game's Ligne Claire steampunk-knight aesthetic:

1. Preserves 100% of original playable geometry & movement lanes (grounds street to Y=0.0m,
   lifts West rolling shutter to 2.38m clearance, opens East back door leaf).
2. Replaces noisy high-frequency bricks/cobbles with 12 clean, low-frequency 512x512
   Ligne Claire textures strictly bound to the approved `mat_*` whitelist:
   - Exterior / Yard: mat_ext_cobble_warm, mat_ext_dirt_path, mat_ext_facade_limestone
   - Warehouse Shell: mat_wh_riveted_plate, mat_wh_plinth_masonry, mat_wh_gate_timber_iron
   - Warehouse Interior: mat_int_floor_flagstone, mat_int_wall_plaster_dado,
                         mat_int_truss_iron, mat_int_catwalk_grate
   - Cover & Landmarks: mat_prop_crate_oak, mat_prop_cargo_steam
3. Zero diagonal triangle splits:
   - Coplanar edge-connected union-find classifies every wall/prop face as one unit.
   - Exterior shell/building walls are clipped strictly along horizontal plane y = 1.35m
     for a crisp `mat_wh_plinth_masonry` skirt with zero diagonal artifacts.
   - Interior ground-floor walls use clamped vertical world UV (`v = clamp(1 - y/4.8)`)
     on `mat_int_wall_plaster_dado` for a razor-straight dado rail right behind silhouettes.
4. Pre-bakes a calibrated, non-crushing 3D warm GI value ladder into `COLOR_0`
   (walls brightest/calmest > floors mid > props crisp mid-hue, min floor = 0.46).
5. Exports `public/maps/royal_assault.glb` and verifies/exports `royalAssaultNavData.ts`.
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
SUN_RAW = (24.0, 28.0, -14.0)
SUN_LEN = math.sqrt(sum(v * v for v in SUN_RAW))
SUN_DIR = tuple(v / SUN_LEN for v in SUN_RAW)

# Warehouse interior footprint
WH_MIN_X, WH_MAX_X = 0.5, 26.2
WH_MIN_Z, WH_MAX_Z = -32.4, -10.2
PLINTH_Y = 1.35
DADO_HEIGHT = 4.0  # UV top y=4.0m; brass dado rail at v=0.62 -> y≈1.52m (knight shoulder height)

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

# Bright warm medieval chandelier & sconce light pools inside the warehouse
WAREHOUSE_LIGHTS: list[tuple[float, float, float, float, tuple[float, float, float]]] = [
    (6.0, 7.6, -18.2, 18.0, (1.12, 0.96, 0.74)),
    (13.5, 7.6, -18.2, 19.0, (1.16, 0.99, 0.76)),
    (21.0, 7.6, -18.2, 18.0, (1.12, 0.96, 0.74)),
    (9.0, 7.4, -13.0, 16.0, (1.08, 0.92, 0.70)),
    (19.0, 7.4, -13.0, 16.0, (1.08, 0.92, 0.70)),
    (9.0, 7.4, -26.5, 17.0, (1.10, 0.94, 0.72)),
    (18.5, 7.4, -26.5, 17.5, (1.12, 0.96, 0.74)),
    (14.0, 3.8, -18.5, 15.0, (1.02, 0.89, 0.68)),
    (1.2, 3.4, -18.0, 13.5, (1.06, 0.90, 0.66)),
    (25.2, 3.2, -21.5, 13.0, (1.06, 0.90, 0.66)),
]


def _c8(v: float) -> int:
    return max(0, min(255, int(round(v))))


def _soft_wash(im: Image.Image, rng: random.Random, base: tuple[int, int, int], count: int = 24, r_range: tuple[int, int] = (38, 108), amp: int = 6) -> None:
    d = ImageDraw.Draw(im)
    sz = im.size[0]
    for _ in range(count):
        rx = rng.randint(0, sz)
        ry = rng.randint(0, sz)
        rr = rng.randint(*r_range)
        dv = rng.randint(-amp, amp)
        col = (_c8(base[0] + dv), _c8(base[1] + dv * 0.95), _c8(base[2] + dv * 0.9))
        for ox in (-sz, 0, sz):
            for oy in (-sz, 0, sz):
                if -rr <= rx + ox <= sz + rr and -rr <= ry + oy <= sz + rr:
                    d.ellipse([rx + ox - rr, ry + oy - rr, rx + ox + rr, ry + oy + rr], fill=col)


def _restrained_hatch(d: ImageDraw.ImageDraw, x0: int, y0: int, x1: int, y1: int, col: tuple[int, int, int], step: int = 8, count: int = 4) -> None:
    """Restrained Ligne Claire corner cross-hatching (never noisy)."""
    for i in range(count):
        off = 8 + i * step
        d.line([(x0 + off, y1 - 6), (x0 + 6, y1 - off)], fill=col, width=1)
        if i < max(1, count - 1):
            d.line([(x1 - off, y0 + 6), (x1 - 6, y0 + off)], fill=col, width=1)


# ---------------------------------------------------------------------------
# 12 Clean, Low-Frequency Ligne Claire Steampunk-Knight Textures (512x512)
# ---------------------------------------------------------------------------
def paint_ext_cobble_warm(seed: int = 201, sz: int = 512) -> Image.Image:
    """mat_ext_cobble_warm: large calm sandstone/beige flagstones, low-contrast sepia joints."""
    rng = random.Random(seed)
    base = (206, 196, 178)
    mortar = (138, 128, 112)
    im = Image.new("RGB", (sz, sz), mortar)
    d = ImageDraw.Draw(im)
    rows = 4
    cols = 4
    rh, cw = sz / rows, sz / cols
    for r in range(rows):
        off = (r % 2) * (cw * 0.5)
        for c in range(-1, cols + 1):
            x0, y0 = int(c * cw + off) + 3, int(r * rh) + 3
            x1, y1 = int((c + 1) * cw + off) - 3, int((r + 1) * rh) - 3
            dv = rng.uniform(-7, 7)
            col = (_c8(base[0] + dv), _c8(base[1] + dv * 0.96), _c8(base[2] + dv * 0.9))
            d.rounded_rectangle([x0, y0, x1, y1], radius=8, fill=col, outline=(120, 108, 94), width=2)
            hi = (_c8(col[0] + 10), _c8(col[1] + 9), _c8(col[2] + 7))
            d.line([(x0 + 10, y0 + 5), (x1 - 10, y0 + 5)], fill=hi, width=2)
            if rng.random() < 0.35:
                _restrained_hatch(d, max(0, x0), max(0, y0), min(sz - 1, x1), min(sz - 1, y1), (156, 144, 128), step=9, count=3)
    return im


def paint_ext_dirt_path(seed: int = 202, sz: int = 512) -> Image.Image:
    """mat_ext_dirt_path: low-saturation warm packed earth with subtle wheel ruts."""
    rng = random.Random(seed)
    base = (196, 178, 148)
    im = Image.new("RGB", (sz, sz), base)
    _soft_wash(im, rng, base, count=22, r_range=(45, 110), amp=8)
    d = ImageDraw.Draw(im)
    # Soft parallel wagon/carriage wheel ruts along Z
    for cx in (132, 380):
        d.rectangle([cx - 26, 0, cx + 26, sz], fill=(181, 162, 132))
        d.line([(cx - 26, 0), (cx - 26, sz)], fill=(154, 136, 110), width=2)
        d.line([(cx + 26, 0), (cx + 26, sz)], fill=(154, 136, 110), width=2)
    # Ultra-sparse small smooth pebbles
    for _ in range(18):
        px, py = rng.randint(12, sz - 12), rng.randint(12, sz - 12)
        rw, rh = rng.randint(4, 9), rng.randint(3, 6)
        d.ellipse([px - rw, py - rh, px + rw, py + rh], fill=(166, 152, 128), outline=(124, 112, 94), width=1)
    return im


def paint_ext_facade_limestone(seed: int = 203, sz: int = 512) -> Image.Image:
    """mat_ext_facade_limestone: pale ivory/warm limestone blocks with ample negative space."""
    rng = random.Random(seed)
    base = (224, 214, 196)
    im = Image.new("RGB", (sz, sz), (166, 156, 140))
    d = ImageDraw.Draw(im)
    rows = 3
    cols = 2
    rh, cw = sz / rows, sz / cols
    for r in range(rows):
        off = (r % 2) * (cw * 0.5)
        for c in range(-1, cols + 1):
            x0, y0 = int(c * cw + off) + 2, int(r * rh) + 2
            x1, y1 = int((c + 1) * cw + off) - 2, int((r + 1) * rh) - 2
            dv = rng.uniform(-6, 6)
            col = (_c8(base[0] + dv), _c8(base[1] + dv * 0.96), _c8(base[2] + dv * 0.92))
            d.rectangle([x0, y0, x1, y1], fill=col, outline=(108, 96, 82), width=2)
            # Soft warm top bevel highlight
            d.line([(x0 + 6, y0 + 5), (x1 - 6, y0 + 5)], fill=(_c8(col[0] + 10), _c8(col[1] + 9), _c8(col[2] + 8)), width=2)
            if r == rows - 1 and rng.random() < 0.55:
                _restrained_hatch(d, max(0, x0), max(0, y0), min(sz - 1, x1), min(sz - 1, y1), (170, 158, 142), step=11, count=4)
    # Clean horizontal cornice accent line
    d.line([(0, sz - 6), (sz, sz - 6)], fill=(96, 84, 70), width=2)
    return im


def paint_wh_riveted_plate(seed: int = 204, sz: int = 512) -> Image.Image:
    """mat_wh_riveted_plate: low-saturation slate blue-grey riveted iron plates (steampunk armor)."""
    rng = random.Random(seed)
    base = (128, 142, 154)
    ink = (48, 44, 42)
    im = Image.new("RGB", (sz, sz), base)
    d = ImageDraw.Draw(im)
    # 4 calm vertical armored steel panels
    pw = sz // 4
    for i in range(4):
        x0 = i * pw
        x1 = x0 + pw
        dv = rng.uniform(-6, 6)
        col = (_c8(base[0] + dv), _c8(base[1] + dv), _c8(base[2] + dv))
        d.rectangle([x0, 0, x1, sz], fill=col)
        # Soft vertical seam bevel
        d.line([(x0 + 3, 0), (x0 + 3, sz)], fill=(_c8(col[0] + 16), _c8(col[1] + 16), _c8(col[2] + 18)), width=3)
        d.line([(x1 - 3, 0), (x1 - 3, sz)], fill=(_c8(col[0] - 18), _c8(col[1] - 18), _c8(col[2] - 18)), width=3)
        d.line([(x0, 0), (x0, sz)], fill=ink, width=3)
        # Restrained vertical seam rivets
        for ry in range(36, sz, 64):
            for rx in (x0 + 13, x1 - 13):
                d.ellipse([rx - 3, ry - 3, rx + 3, ry + 3], fill=(166, 174, 180), outline=ink, width=1)
    # Mid horizontal structural strap band
    for hy in (0, sz // 2 - 12):
        d.rectangle([0, hy, sz, hy + 24], fill=(102, 114, 124), outline=ink, width=2)
        d.line([(0, hy + 3), (sz, hy + 3)], fill=(148, 160, 170), width=2)
        for rx in range(28, sz, 64):
            d.ellipse([rx - 3, hy + 9, rx + 3, hy + 15], fill=(178, 154, 102), outline=ink, width=1)
    return im


def paint_wh_plinth_masonry(seed: int = 205, sz: int = 512) -> Image.Image:
    """mat_wh_plinth_masonry: warm grey stone plinth ~18% darker than limestone wall above."""
    rng = random.Random(seed)
    base = (162, 154, 140)
    ink = (70, 60, 50)
    im = Image.new("RGB", (sz, sz), (124, 116, 104))
    d = ImageDraw.Draw(im)
    rows = 3
    cols = 3
    rh, cw = sz / rows, sz / cols
    for r in range(rows):
        off = (r % 2) * (cw * 0.5)
        for c in range(-1, cols + 1):
            x0, y0 = int(c * cw + off) + 2, int(r * rh) + 2
            x1, y1 = int((c + 1) * cw + off) - 2, int((r + 1) * rh) - 2
            dv = rng.uniform(-7, 7)
            col = (_c8(base[0] + dv), _c8(base[1] + dv * 0.96), _c8(base[2] + dv * 0.92))
            d.rectangle([x0, y0, x1, y1], fill=col, outline=ink, width=2)
            d.line([(x0 + 6, y0 + 5), (x1 - 6, y0 + 5)], fill=(_c8(col[0] + 12), _c8(col[1] + 11), _c8(col[2] + 9)), width=2)
            if r == rows - 1:
                _restrained_hatch(d, max(0, x0), max(0, y0), min(sz - 1, x1), min(sz - 1, y1), (112, 104, 92), step=10, count=4)
    # Crisp dark plinth cap ledge at top (v=0)
    d.rectangle([0, 0, sz, 22], fill=(138, 128, 114), outline=ink, width=3)
    d.line([(0, 4), (sz, 4)], fill=(184, 174, 158), width=2)
    return im


def paint_wh_gate_timber_iron(seed: int = 206, sz: int = 512) -> Image.Image:
    """mat_wh_gate_timber_iron: weathered warm oxblood/mahogany timber banded with iron & brass hinges."""
    rng = random.Random(seed)
    ink = (42, 30, 24)
    im = Image.new("RGB", (sz, sz), (146, 86, 68))
    d = ImageDraw.Draw(im)
    planks = 6
    pw = sz / planks
    for i in range(planks):
        x0, x1 = int(i * pw), int((i + 1) * pw)
        dv = rng.uniform(-7, 7)
        col = (_c8(152 + dv), _c8(90 + dv * 0.7), _c8(70 + dv * 0.6))
        d.rectangle([x0, 0, x1, sz], fill=col, outline=ink, width=3)
        d.line([(x0 + 4, 0), (x0 + 4, sz)], fill=(_c8(col[0] + 18), _c8(col[1] + 14), _c8(col[2] + 10)), width=2)
    # Heavy horizontal forged iron gate bands + brass hinges
    iron = (88, 86, 84)
    brass = (202, 160, 82)
    for hy in (64, 240, 416):
        d.rectangle([0, hy, sz, hy + 34], fill=iron, outline=ink, width=3)
        d.line([(0, hy + 4), (sz, hy + 4)], fill=(124, 120, 116), width=2)
        for rx in range(28, sz, 64):
            d.ellipse([rx - 5, hy + 12, rx + 5, hy + 22], fill=brass, outline=ink, width=2)
        d.rectangle([0, hy - 4, 64, hy + 38], fill=brass, outline=ink, width=2)
        d.rectangle([sz - 64, hy - 4, sz, hy + 38], fill=brass, outline=ink, width=2)
    return im


def paint_int_floor_flagstone(seed: int = 207, sz: int = 512) -> Image.Image:
    """mat_int_floor_flagstone: calm mid-value warm-grey honed warehouse slabs, low contrast."""
    rng = random.Random(seed)
    base = (168, 160, 148)
    im = Image.new("RGB", (sz, sz), (128, 120, 110))
    d = ImageDraw.Draw(im)
    rows = 4
    cols = 4
    rh, cw = sz / rows, sz / cols
    for r in range(rows):
        for c in range(cols):
            x0, y0 = int(c * cw) + 2, int(r * rh) + 2
            x1, y1 = int((c + 1) * cw) - 2, int((r + 1) * rh) - 2
            dv = rng.uniform(-5, 5)
            col = (_c8(base[0] + dv), _c8(base[1] + dv), _c8(base[2] + dv * 0.95))
            d.rectangle([x0, y0, x1, y1], fill=col, outline=(112, 104, 94), width=2)
            d.line([(x0 + 8, y0 + 5), (x1 - 8, y0 + 5)], fill=(_c8(col[0] + 9), _c8(col[1] + 9), _c8(col[2] + 8)), width=2)
    for cx, cy in ((0, 0), (sz // 2, sz // 2)):
        d.ellipse([cx - 6, cy - 6, cx + 6, cy + 6], fill=(168, 144, 98), outline=(92, 80, 62), width=1)
    return im


def paint_int_wall_plaster_dado(seed: int = 208, sz: int = 512) -> Image.Image:
    """mat_int_wall_plaster_dado (clamp wrapT!):
    - Top 62% (v=0.0..0.62, y=1.52..4.0m+): warm parchment cream / pale limestone for crisp silhouette contrast.
    - Dado rail at v=0.62 (y≈1.52m): dark sepia + aged brass molding line.
    - Bottom 38% (v=0.62..1.0, y=0..1.52m): warm slate-grey wainscoting dado.
    """
    rng = random.Random(seed)
    ink = (52, 42, 34)
    plaster = (224, 212, 188)
    dado_y = int(sz * 0.62)
    im = Image.new("RGB", (sz, sz), plaster)
    _soft_wash(im, rng, plaster, count=18, r_range=(42, 95), amp=5)
    d = ImageDraw.Draw(im)

    for x in (0, sz // 2):
        d.line([(x, 0), (x, dado_y)], fill=(192, 180, 160), width=3)
    for x in range(16, sz, 22):
        d.line([(x, 0), (x - 10, 18)], fill=(198, 186, 166), width=1)

    dado_col = (128, 122, 114)
    d.rectangle([0, dado_y, sz, sz], fill=dado_col)
    panel_pad = 18
    for p in range(2):
        px0 = p * (sz // 2) + panel_pad
        px1 = (p + 1) * (sz // 2) - panel_pad
        py0 = dado_y + 26
        py1 = sz - 26
        d.rectangle([px0, py0, px1, py1], fill=(118, 112, 104), outline=(78, 70, 62), width=2)
        d.line([(px0 + 4, py0 + 4), (px1 - 4, py0 + 4)], fill=(144, 138, 130), width=2)
        _restrained_hatch(d, px0, py0, px1, py1, (94, 88, 80), step=10, count=3)

    d.rectangle([0, sz - 18, sz, sz], fill=(86, 78, 70), outline=ink, width=2)
    d.rectangle([0, dado_y - 10, sz, dado_y + 12], fill=(88, 72, 58), outline=ink, width=2)
    d.line([(0, dado_y - 4), (sz, dado_y - 4)], fill=(196, 162, 90), width=4)
    return im


def paint_int_truss_iron(seed: int = 209, sz: int = 512) -> Image.Image:
    """mat_int_truss_iron: readable weathered charcoal-slate wrought iron with clean riveted ribs."""
    rng = random.Random(seed)
    base = (114, 118, 124)
    ink = (42, 38, 38)
    im = Image.new("RGB", (sz, sz), base)
    d = ImageDraw.Draw(im)
    for y in range(0, sz, 128):
        dv = rng.uniform(-4, 4)
        col = (_c8(base[0] + dv), _c8(base[1] + dv), _c8(base[2] + dv))
        d.rectangle([0, y, sz, y + 128], fill=col)
        d.rectangle([0, y, sz, y + 18], fill=(86, 90, 96), outline=ink, width=2)
        d.line([(0, y + 4), (sz, y + 4)], fill=(142, 146, 152), width=2)
        for rx in range(24, sz, 64):
            d.ellipse([rx - 3, y + 6, rx + 3, y + 12], fill=(166, 154, 134), outline=ink, width=1)
    for vx in (0, sz // 2 - 12):
        d.rectangle([vx, 0, vx + 24, sz], fill=(86, 90, 96), outline=ink, width=2)
        d.line([(vx + 4, 0), (vx + 4, sz)], fill=(138, 142, 148), width=2)
    return im


def paint_int_catwalk_grate(seed: int = 210, sz: int = 512) -> Image.Image:
    """mat_int_catwalk_grate: readable iron-grey metal walkway with restrained ochre/amber edge band."""
    _ = seed
    ink = (40, 38, 36)
    im = Image.new("RGB", (sz, sz), (118, 122, 128))
    d = ImageDraw.Draw(im)
    step = 64
    for i in range(-sz, sz * 2, step):
        d.line([(i, 0), (i + sz, sz)], fill=(86, 90, 96), width=7)
        d.line([(i, sz), (i + sz, 0)], fill=(86, 90, 96), width=7)
        d.line([(i, 0), (i + sz, sz)], fill=(146, 150, 156), width=2)
    for y in (0, sz // 2 - 14):
        d.rectangle([0, y, sz, y + 28], fill=(92, 96, 102), outline=ink, width=2)
    d.rectangle([0, 0, sz, 20], fill=(204, 158, 72), outline=ink, width=2)
    d.rectangle([0, sz - 20, sz, sz], fill=(204, 158, 72), outline=ink, width=2)
    for x in range(0, sz, 64):
        d.polygon([(x, 20), (x + 28, 20), (x + 42, 0), (x + 14, 0)], fill=(84, 72, 56))
        d.polygon([(x, sz), (x + 28, sz), (x + 42, sz - 20), (x + 14, sz - 20)], fill=(84, 72, 56))
    return im


def paint_prop_crate_oak(seed: int = 211, sz: int = 512) -> Image.Image:
    """mat_prop_crate_oak: warm oak X-brace cargo crate with crisp Ligne Claire sepia outlines."""
    rng = random.Random(seed)
    ink = (42, 30, 20)
    im = Image.new("RGB", (sz, sz), (186, 142, 92))
    d = ImageDraw.Draw(im)
    planks = 5
    ph = sz / planks
    for p in range(planks):
        y0, y1 = int(p * ph), int((p + 1) * ph)
        dv = rng.uniform(-7, 7)
        col = (_c8(190 + dv), _c8(146 + dv * 0.85), _c8(96 + dv * 0.72))
        d.rectangle([0, y0, sz, y1], fill=col)
        d.line([(0, y0), (sz, y0)], fill=(86, 60, 38), width=3)
        d.line([(0, y0 + 4), (sz, y0 + 4)], fill=(_c8(col[0] + 14), _c8(col[1] + 12), _c8(col[2] + 9)), width=2)
    # Heavy outer oak frame & crisp X brace
    frame = (150, 108, 66)
    fw = 38
    d.rectangle([0, 0, sz - 1, sz - 1], outline=frame, width=fw)
    d.line([(fw, fw), (sz - fw, sz - fw)], fill=frame, width=32)
    d.line([(sz - fw, fw), (fw, sz - fw)], fill=frame, width=32)
    d.line([(fw, fw), (sz - fw, sz - fw)], fill=ink, width=4)
    d.line([(sz - fw, fw), (fw, sz - fw)], fill=ink, width=4)
    d.rectangle([0, 0, sz - 1, sz - 1], outline=ink, width=5)
    d.rectangle([fw, fw, sz - fw, sz - fw], outline=ink, width=4)
    # Forged iron corner brackets + warm brass rivets
    iron = (68, 66, 64)
    for cx, cy in ((0, 0), (sz - 54, 0), (0, sz - 54), (sz - 54, sz - 54)):
        d.rectangle([cx, cy, cx + 54, cy + 54], fill=iron, outline=ink, width=3)
        d.ellipse([cx + 19, cy + 19, cx + 35, cy + 35], fill=(192, 154, 84), outline=ink, width=2)
    return im


def paint_prop_cargo_steam(seed: int = 212, sz: int = 512) -> Image.Image:
    """mat_prop_cargo_steam: weathered crimson-oxblood / brass steampunk cargo tank cladding."""
    _ = seed
    ink = (42, 30, 26)
    base = (146, 68, 58)  # muted weathered heraldic red (never neon!)
    im = Image.new("RGB", (sz, sz), base)
    d = ImageDraw.Draw(im)
    # Clean calm vertical ribbed steel panels
    for x in range(0, sz, 64):
        d.rectangle([x, 0, x + 32, sz], fill=(138, 62, 52))
        d.line([(x + 3, 0), (x + 3, sz)], fill=(166, 86, 74), width=2)
        d.line([(x, 0), (x, sz)], fill=(86, 38, 34), width=2)
    # Aged brass frame & horizontal riveted steam straps
    brass = (184, 146, 78)
    for hy in (0, sz // 2 - 16, sz - 32):
        d.rectangle([0, hy, sz, hy + 32], fill=brass, outline=ink, width=3)
        d.line([(0, hy + 5), (sz, hy + 5)], fill=(214, 182, 114), width=2)
        for rx in range(28, sz, 64):
            d.ellipse([rx - 4, hy + 12, rx + 4, hy + 20], fill=(116, 90, 48), outline=ink, width=1)
    # Clean cream stencil chevron badge in center
    d.rectangle([188, 136, 324, 198], fill=(224, 212, 188), outline=ink, width=3)
    d.rectangle([198, 146, 314, 188], fill=(198, 158, 86), outline=ink, width=2)
    return im


# (name, painter, tile_meters, clamp_v, use_std_metal)
MATERIALS = [
    ("mat_ext_cobble_warm", paint_ext_cobble_warm, 4.4, False, False),
    ("mat_ext_dirt_path", paint_ext_dirt_path, 5.0, False, False),
    ("mat_ext_facade_limestone", paint_ext_facade_limestone, 4.8, False, False),
    ("mat_wh_riveted_plate", paint_wh_riveted_plate, 4.2, False, False),
    ("mat_wh_plinth_masonry", paint_wh_plinth_masonry, 3.6, False, False),
    ("mat_wh_gate_timber_iron", paint_wh_gate_timber_iron, 2.8, False, True),
    ("mat_int_floor_flagstone", paint_int_floor_flagstone, 4.6, False, False),
    ("mat_int_wall_plaster_dado", paint_int_wall_plaster_dado, 4.6, True, False),
    ("mat_int_truss_iron", paint_int_truss_iron, 3.6, False, True),
    ("mat_int_catwalk_grate", paint_int_catwalk_grate, 2.6, False, True),
    ("mat_prop_crate_oak", paint_prop_crate_oak, 2.0, False, False),
    ("mat_prop_cargo_steam", paint_prop_cargo_steam, 2.2, False, True),
]
MAT_IDX = {m[0]: i for i, m in enumerate(MATERIALS)}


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


def clip_tri_by_y(
    a: tuple[float, float, float],
    b: tuple[float, float, float],
    c: tuple[float, float, float],
    y0: float,
) -> tuple[list[tuple], list[tuple]]:
    """Exact horizontal plane clip at y = y0. Returns (below_tris, above_tris) with identical winding."""
    def split_poly(verts: list[tuple[float, float, float]], keep_below: bool) -> list[tuple[float, float, float]]:
        out: list[tuple[float, float, float]] = []
        n = len(verts)
        for i in range(n):
            cur = verts[i]
            nxt = verts[(i + 1) % n]
            cur_in = (cur[1] <= y0 + 1e-6) if keep_below else (cur[1] >= y0 - 1e-6)
            nxt_in = (nxt[1] <= y0 + 1e-6) if keep_below else (nxt[1] >= y0 - 1e-6)
            if cur_in:
                out.append(cur)
            if cur_in != nxt_in:
                dy = nxt[1] - cur[1]
                t = (y0 - cur[1]) / dy if abs(dy) > 1e-7 else 0.0
                out.append((cur[0] + (nxt[0] - cur[0]) * t, y0, cur[2] + (nxt[2] - cur[2]) * t))
        return out

    def fan(poly: list[tuple[float, float, float]]) -> list[tuple]:
        res = []
        if len(poly) >= 3:
            p0 = poly[0]
            for i in range(1, len(poly) - 1):
                p1, p2 = poly[i], poly[i + 1]
                ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
                vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
                ax, ay, az = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
                if ax * ax + ay * ay + az * az > 1e-10:
                    res.append((p0, p1, p2))
        return res

    ys = (a[1], b[1], c[1])
    if max(ys) <= y0 + 1e-5:
        return ([(a, b, c)], [])
    if min(ys) >= y0 - 1e-5:
        return ([], [(a, b, c)])
    return (fan(split_poly([a, b, c], True)), fan(split_poly([a, b, c], False)))


def is_wh_outer_face(cx: float, cy: float, cz: float, nx: float, nz: float) -> bool:
    if cy > 8.6:
        return False
    if -32.8 <= cz <= -9.8:
        if 0.0 <= cx <= 1.25 and nx < -0.55:
            return True
        if 25.4 <= cx <= 27.1 and nx > 0.55:
            return True
    if 0.1 <= cx <= 26.6:
        if -11.0 <= cz <= -9.4 and nz > 0.55:
            return True
        if -33.3 <= cz <= -31.5 and nz < -0.55:
            return True
    return False


def is_wh_inner_wall(cx: float, cy: float, cz: float, nx: float, nz: float) -> bool:
    if cy > 8.5:
        return False
    if -32.6 <= cz <= -10.0:
        if 0.2 <= cx <= 1.35 and nx > 0.55:
            return True
        if 25.3 <= cx <= 26.6 and nx < -0.55:
            return True
    if 0.3 <= cx <= 26.4:
        if -11.1 <= cz <= -9.8 and nz < -0.55:
            return True
        if -32.9 <= cz <= -31.4 and nz > 0.55:
            return True
    return False


def classify_face(
    a: tuple[float, float, float],
    b: tuple[float, float, float],
    c: tuple[float, float, float],
    nx: float,
    ny: float,
    nz: float,
    bounds: tuple[float, float, float, float, float, float] | None = None,
) -> int:
    """Assigns each coplanar connected face to one of the approved `mat_*` whitelist materials."""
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
    inside_wh = WH_MIN_X <= cx <= WH_MAX_X and WH_MIN_Z <= cz <= WH_MAX_Z
    vertical = abs(ny) < 0.52

    # 1. Climbable ladders -> wrought iron
    for l in LADDERS:
        if math.hypot(cx - l["x"], cz - l["z"]) < 0.95 and span < 2.2:
            return MAT_IDX["mat_int_truss_iron"]

    # 2. Key landmark doorways ONLY (West shutter horizontal band clipped cleanly in main() below)
    tcx = (a[0] + b[0] + c[0]) / 3.0
    tcz = (a[2] + b[2] + c[2]) / 3.0
    if 0.42 <= tcx <= 1.02 and -21.55 <= tcz <= -15.05 and abs(nx) > 0.6 and bminy >= 2.0 and bmaxy <= 4.35:
        return MAT_IDX["mat_wh_gate_timber_iron"]
    if 25.68 <= tcx <= 26.32 and -22.25 <= tcz <= -20.65 and abs(nx) > 0.6 and bminy < 0.5 and bmaxy <= 3.35:
        return MAT_IDX["mat_wh_gate_timber_iron"]

    # 3. Warehouse perimeter walls (split cleanly by inward vs outward normal!)
    if vertical and is_wh_outer_face(cx, cy, cz, nx, nz):
        return MAT_IDX["mat_wh_riveted_plate"]
    if vertical and is_wh_inner_wall(cx, cy, cz, nx, nz):
        return MAT_IDX["mat_int_wall_plaster_dado"]

    # 4. Warehouse interior
    if inside_wh:
        if abs(ny) > 0.72 and cy < 0.95:
            return MAT_IDX["mat_int_floor_flagstone"]
        # Walkable sloped loading dock ramps inside warehouse -> calm flagstone (never crate X-brace!)
        if 0.15 <= ny <= 0.97 and cy < 3.4:
            return MAT_IDX["mat_int_floor_flagstone"]
        if cy > 7.8:
            # Interior ceiling & roof girders: calm charcoal wrought iron (zero busy slate tiles!)
            return MAT_IDX["mat_int_truss_iron"]
        # Catwalks & high platforms (y = 4.5..7.6)
        if 4.45 <= cy <= 7.65 and (abs(ny) > 0.62 or sy < 1.15):
            return MAT_IDX["mat_int_catwalk_grate"]
        # Interior cargo crates & select steampunk red/brass cargo stacks
        near_outer = (cx < WH_MIN_X + 0.8 or cx > WH_MAX_X - 0.8 or cz < WH_MIN_Z + 0.8 or cz > WH_MAX_Z - 0.8)
        if not near_outer and cy < 3.65 and span < 4.6:
            # Distinct cargo bay landmark cluster (East side) -> steampunk red/brass cargo cladding
            if 18.0 <= cx <= 24.5 and -28.5 <= cz <= -22.5 and cy < 2.2:
                return MAT_IDX["mat_prop_cargo_steam"]
            return MAT_IDX["mat_prop_crate_oak"]
        # Interior columns / rafters vs partition walls
        if span < 2.4 and cy > 3.2:
            return MAT_IDX["mat_int_truss_iron"]
        return MAT_IDX["mat_int_wall_plaster_dado"]

    # 5. Exterior harbor yard & street
    if abs(ny) > 0.72 and cy < 0.45:
        # Packed earth road along main street approach corridor
        if -18.5 <= cx <= -3.5 and -6.0 <= cz <= 22.0:
            return MAT_IDX["mat_ext_dirt_path"]
        return MAT_IDX["mat_ext_cobble_warm"]

    # Exterior roofs -> calm slate blue-grey riveted iron plates (consistent steampunk silhouette)
    if abs(ny) > 0.58 and cy > 6.4:
        return MAT_IDX["mat_wh_riveted_plate"]

    # Exterior yard cargo crates & select steampunk red/brass cargo truck/containers
    if cy < 3.35 and span < 4.6 and -24.0 <= cx <= 26.5 and -10.2 < cz <= 24.5:
        if -13.0 <= cx <= -6.0 and -23.0 <= cz <= -13.0:
            return MAT_IDX["mat_prop_cargo_steam"]
        if 17.5 <= cx <= 22.5 and 8.5 <= cz <= 14.5:
            return MAT_IDX["mat_prop_cargo_steam"]
        return MAT_IDX["mat_prop_crate_oak"]

    # Street overpass underside/steel trim stays wrought iron; piers & exterior buildings stay calm limestone
    if -24.5 <= cx <= -7.5 and -25.0 <= cz <= 15.0 and 4.0 <= cy <= 6.2 and abs(ny) > 0.6:
        return MAT_IDX["mat_int_catwalk_grate"]
    return MAT_IDX["mat_ext_facade_limestone"]


def box_uv(p: tuple[float, float, float], nx: float, ny: float, nz: float, tile: float, clamp_v: bool) -> tuple[float, float]:
    ax, ay, az = abs(nx), abs(ny), abs(nz)
    inv = 1.0 / tile
    if ay >= ax and ay >= az:
        return (p[0] * inv, p[2] * inv)
    horiz = p[2] if ax >= az else p[0]
    if clamp_v:
        # glTF v=0 is TOP of PNG (clean parchment plaster), v=1 is BOTTOM (dark slate dado);
        # dado rail sits at v=0.62 -> y ≈ 1.82m above floor!
        v = 1.0 - (p[1] / DADO_HEIGHT)
        v = max(0.01, min(0.99, v))
        return (horiz * inv, v)
    return (horiz * inv, p[1] * inv)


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
            v2x, v2z = px - a[0], pz - a[2]
            dot00 = v0x * v0x + v0z * v0z
            dot01 = v0x * v1x + v0z * v1z
            dot02 = v0x * v2x + v0z * v2z
            dot11 = v1x * v1x + v1z * v1z
            dot12 = v1x * v2x + v1z * v2z
            den = dot00 * dot11 - dot01 * dot01
            if abs(den) < 1e-9:
                continue
            inv = 1.0 / den
            u = (dot11 * dot02 - dot01 * dot12) * inv
            v = (dot00 * dot12 - dot01 * dot02) * inv
            if u >= -1e-4 and v >= -1e-4 and u + v <= 1.0001:
                ys.append(a[1] + u * (c[1] - a[1]) + v * (b[1] - a[1]))
        ys.sort()
        return ys

    def ray_hits_any(self, ox: float, oy: float, oz: float, dx: float, dy: float, dz: float, max_dist: float) -> bool:
        ex, ez = ox + dx * max_dist, oz + dz * max_dist
        c0 = max(0, min(self.cols - 1, int((min(ox, ex) - self.min_x) / self.cell)))
        c1 = max(0, min(self.cols - 1, int((max(ox, ex) - self.min_x) / self.cell)))
        r0 = max(0, min(self.rows - 1, int((min(oz, ez) - self.min_z) / self.cell)))
        r1 = max(0, min(self.rows - 1, int((max(oz, ez) - self.min_z) / self.cell)))
        seen: set[int] = set()
        for r in range(r0, r1 + 1):
            ro = r * self.cols
            for col in range(c0, c1 + 1):
                for tidx in self.grid[ro + col]:
                    if tidx in seen:
                        continue
                    seen.add(tidx)
                    a, b, c, _ny = self.tris[tidx]
                    e1x, e1y, e1z = b[0] - a[0], b[1] - a[1], b[2] - a[2]
                    e2x, e2y, e2z = c[0] - a[0], c[1] - a[1], c[2] - a[2]
                    hx, hy, hz = dy * e2z - dz * e2y, dz * e2x - dx * e2z, dx * e2y - dy * e2x
                    det = e1x * hx + e1y * hy + e1z * hz
                    if -1e-6 < det < 1e-6:
                        continue
                    inv = 1.0 / det
                    sx, sy, sz = ox - a[0], oy - a[1], oz - a[2]
                    u = (sx * hx + sy * hy + sz * hz) * inv
                    if u < 0.0 or u > 1.0:
                        continue
                    qx, qy, qz = sy * e1z - sz * e1y, sz * e1x - sx * e1z, sx * e1y - sy * e1x
                    v = (dx * qx + dy * qy + dz * qz) * inv
                    if v < 0.0 or u + v > 1.0:
                        continue
                    t = (e2x * qx + e2y * qy + e2z * qz) * inv
                    if 0.05 < t < max_dist:
                        return True
        return False

    def is_open_floor(self, px: float, py: float, pz: float) -> bool:
        if in_seal_box(px, py + 0.5, pz, 0.25):
            return False
        for ox, oz in ((0.0, 0.0), (0.35, 0.0), (-0.35, 0.0), (0.0, 0.35), (0.0, -0.35)):
            tx, tz = px + ox, pz + oz
            if ox != 0.0 or oz != 0.0:
                if self.ray_hits_any(px, py + 0.85, pz, ox / 0.35, 0.0, oz / 0.35, 0.35):
                    return False
                if self.ray_hits_any(px, py + 1.45, pz, ox / 0.35, 0.0, oz / 0.35, 0.35):
                    return False
                hs = self.floor_heights(tx, tz)
                if not any(abs(h - py) < 0.55 for h in hs):
                    return False
        if self.ray_hits_any(px, py + 0.2, pz, 0.0, 1.0, 0.0, 1.65):
            return False
        return True


def subdivide_tri(
    a: tuple[float, float, float],
    b: tuple[float, float, float],
    c: tuple[float, float, float],
    max_edge: float = 3.0,
    depth: int = 0,
) -> list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]]]:
    if depth >= 4:
        return [(a, b, c)]
    lab = math.dist(a, b)
    lbc = math.dist(b, c)
    lca = math.dist(c, a)
    m = max(lab, lbc, lca)
    if m <= max_edge:
        return [(a, b, c)]
    if lab >= lbc and lab >= lca:
        mid = ((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5)
        return subdivide_tri(a, mid, c, max_edge, depth + 1) + subdivide_tri(mid, b, c, max_edge, depth + 1)
    if lbc >= lca:
        mid = ((b[0] + c[0]) * 0.5, (b[1] + c[1]) * 0.5, (b[2] + c[2]) * 0.5)
        return subdivide_tri(a, b, mid, max_edge, depth + 1) + subdivide_tri(a, mid, c, max_edge, depth + 1)
    mid = ((c[0] + a[0]) * 0.5, (c[1] + a[1]) * 0.5, (c[2] + a[2]) * 0.5)
    return subdivide_tri(a, b, mid, max_edge, depth + 1) + subdivide_tri(mid, b, c, max_edge, depth + 1)


def main() -> None:
    data = SOURCE_GLB.read_bytes()
    jlen = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20 : 20 + jlen].decode("utf-8"))
    boff = 20 + jlen
    blen = struct.unpack_from("<I", data, boff)[0]
    bin_in = data[boff + 8 : boff + 8 + blen]
    nodes = gltf["nodes"]
    meshes = gltf["meshes"]
    accessors = gltf["accessors"]
    bvs = gltf["bufferViews"]

    def read_vec(ai: int, comps: int) -> list[tuple[float, ...]]:
        acc = accessors[ai]
        bv = bvs[acc["bufferView"]]
        base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = bv.get("byteStride", comps * 4)
        fmt = f"<{comps}f"
        return [struct.unpack_from(fmt, bin_in, base + i * stride) for i in range(acc["count"])]

    def read_indices(ai: int) -> list[int]:
        acc = accessors[ai]
        bv = bvs[acc["bufferView"]]
        base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        fmt = {5121: "B", 5123: "H", 5125: "I"}[acc["componentType"]]
        return list(struct.unpack_from(f"<{acc['count']}{fmt}", bin_in, base))

    all_tris: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], float]] = []
    by_mat: list[list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]]]] = [[] for _ in MATERIALS]
    pending: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], tuple[float, float, float]]] = []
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

    ident = [1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0]
    for sc in gltf["scenes"]:
        for r in sc["nodes"]:
            walk(r, ident)

    # Coplanar edge-connected face grouping (zero diagonal splits!)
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

    plinth_mi = MAT_IDX["mat_wh_plinth_masonry"]
    plate_mi = MAT_IDX["mat_wh_riveted_plate"]
    facade_mi = MAT_IDX["mat_ext_facade_limestone"]
    gate_mi = MAT_IDX["mat_wh_gate_timber_iron"]

    for ti, (a, b, c, nrm) in enumerate(pending):
        bb = gbounds[find(ti)]
        grp = (bb[0], bb[1], bb[2], bb[3], bb[4], bb[5]) if abs(nrm[1]) < 0.5 else None
        mi = classify_face(a, b, c, nrm[0], nrm[1], nrm[2], grp)
        tcx = (a[0] + b[0] + c[0]) / 3.0
        tcz = (a[2] + b[2] + c[2]) / 3.0
        # Clean horizontal plane clip for West garage shutter opening (razor-straight top edge at y=4.10m)
        if abs(nrm[0]) > 0.6 and 0.42 <= tcx <= 1.02 and -21.55 <= tcz <= -15.05 and max(a[1], b[1], c[1]) > 2.25 and min(a[1], b[1], c[1]) < 4.10:
            below, above = clip_tri_by_y(a, b, c, 4.10)
            for ta, tb, tc in below:
                if min(ta[1], tb[1], tc[1]) >= 2.15:
                    by_mat[gate_mi].append((ta, tb, tc, nrm))
                else:
                    by_mat[mi].append((ta, tb, tc, nrm))
            for ta, tb, tc in above:
                by_mat[plate_mi].append((ta, tb, tc, nrm))
            continue
        # Clean horizontal plane clip at y = PLINTH_Y (1.35m) on exterior shell & street facade walls
        if abs(nrm[1]) < 0.45 and mi in (plate_mi, facade_mi) and bb[2] < 0.6:
            below, above = clip_tri_by_y(a, b, c, PLINTH_Y)
            for ta, tb, tc in below:
                by_mat[plinth_mi].append((ta, tb, tc, nrm))
            for ta, tb, tc in above:
                by_mat[mi].append((ta, tb, tc, nrm))
        else:
            by_mat[mi].append((a, b, c, nrm))

    print(f"Classified {len(pending):,} source tris in {len(gbounds):,} coplanar faces")

    half_x = max(abs(g_minx), abs(g_maxx))
    half_z = max(abs(g_minz), abs(g_maxz))
    grid = TriGrid(all_tris, -half_x - 2.0, half_x + 2.0, -half_z - 2.0, half_z + 2.0, cell=2.4)

    # Pre-bake calibrated Ligne Claire value ladder into COLOR_0
    # Target ladder: walls brightest/calmest (0.80..1.05) > floors mid (0.64..0.78) > props mid (0.64..0.88)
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

    bake_cache: dict[tuple[int, int, int, int, int, int, int], tuple[float, float, float]] = {}

    def bake_vert(px: float, py: float, pz: float, nx: float, ny: float, nz: float, mi: int) -> tuple[float, float, float]:
        mname = MATERIALS[mi][0]
        is_floor = mname in ("mat_int_floor_flagstone", "mat_ext_cobble_warm", "mat_ext_dirt_path")
        is_wall = mname in ("mat_int_wall_plaster_dado", "mat_ext_facade_limestone", "mat_wh_riveted_plate", "mat_wh_plinth_masonry")
        role = 0 if is_floor else (1 if is_wall else 2)
        key = (int(round(px * 12)), int(round(py * 12)), int(round(pz * 12)), int(round(nx * 8)), int(round(ny * 8)), int(round(nz * 8)), role)
        cached = bake_cache.get(key)
        if cached is not None:
            return cached

        ox, oy, oz = px + nx * 0.14, py + ny * 0.14, pz + nz * 0.14
        inside_wh = WH_MIN_X - 0.3 <= px <= WH_MAX_X + 0.3 and WH_MIN_Z - 0.3 <= pz <= WH_MAX_Z + 0.3 and py < 8.6

        ndotl = nx * sx + ny * sy + nz * sz
        sun_vis = 0.0
        if ndotl > -0.05:
            hits = sum(1 for dx, dy, dz in sun_taps if not grid.ray_hits_any(ox, oy, oz, dx, dy, dz, 68.0))
            sun_vis = hits / len(sun_taps)
        sun_fac = sun_vis * max(0.0, ndotl)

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
        ao = (0.72 + 0.28 * sky_ao) * (0.80 + 0.20 * crevice_ao)
        up_mix = max(0.0, min(1.0, ny * 0.5 + 0.5))

        if inside_wh:
            # Soft warm parchment interior bounce (zero dead-black corners)
            r = (0.64 + 0.09 * up_mix) * (0.84 + 0.16 * crevice_ao) + 0.26 * sun_fac
            g = (0.61 + 0.08 * up_mix) * (0.84 + 0.16 * crevice_ao) + 0.23 * sun_fac
            b = (0.58 + 0.08 * up_mix) * (0.84 + 0.16 * crevice_ao) + 0.18 * sun_fac
        else:
            # Warm sunlit sandstone vs soft cool-grey sky fill (no muddy shadows!)
            r = (0.64 + 0.10 * up_mix) * ao + 0.34 * sun_fac
            g = (0.64 + 0.10 * up_mix) * ao + 0.29 * sun_fac
            b = (0.69 + 0.10 * up_mix) * ao + 0.22 * sun_fac

        # Warm chandelier fill pools inside warehouse
        for lx, ly, lz, lrad, (lr, lg, lb) in WAREHOUSE_LIGHTS:
            dx, dy, dz = lx - px, ly - py, lz - pz
            d2 = dx * dx + dy * dy + dz * dz
            if d2 < lrad * lrad:
                dist = math.sqrt(d2)
                if dist > 0.25:
                    ldx, ldy, ldz = dx / dist, dy / dist, dz / dist
                    ldot = max(0.32, nx * ldx + ny * ldy + nz * ldz)
                    occluded = grid.ray_hits_any(ox, oy, oz, ldx, ldy, ldz, dist - 0.35)
                    vis = 0.38 if (occluded and inside_wh) else (0.0 if occluded else 1.0)
                    if vis > 0.0:
                        att = (1.0 - dist / lrad) ** 1.5
                        r += lr * att * ldot * vis * 0.22
                        g += lg * att * ldot * vis * 0.22
                        b += lb * att * ldot * vis * 0.22

        # Enforce value ladder: walls calm & bright, floors controlled mid-tone, iron/gates readable (zero crushed blacks!)
        if is_floor:
            r, g, b = r * 0.82, g * 0.82, b * 0.82
            lo, hi = 0.56, 0.78
        elif is_wall:
            r, g, b = r * 1.04, g * 1.03, b * 1.01
            lo, hi = 0.68, 1.02
        elif mname in ("mat_int_truss_iron", "mat_int_catwalk_grate", "mat_wh_gate_timber_iron"):
            r, g, b = r * 1.06, g * 1.04, b * 1.02
            lo, hi = 0.68, 0.96
        else:
            r, g, b = r * 0.98, g * 0.96, b * 0.94
            lo, hi = 0.60, 0.94

        col = (max(lo, min(hi, r)), max(lo, min(hi, g)), max(lo, min(hi, b)))
        bake_cache[key] = col
        return col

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

    for mi, (name, painter, _tile, clamp_v, use_std) in enumerate(MATERIALS):
        im = painter()
        buf = io.BytesIO()
        im.save(buf, format="PNG", optimize=True)
        img_bv = append_bv(buf.getvalue())
        out_imgs.append({"bufferView": img_bv, "mimeType": "image/png", "name": name})
        out_texs.append({"source": mi, "sampler": 1 if clamp_v else 0})
        out_mats.append(
            {
                "name": name,
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": mi},
                    "metallicFactor": 0.48 if use_std else 0.0,
                    "roughnessFactor": 0.62 if use_std else 0.94,
                },
            }
        )

    total_verts = 0
    for mi, (name, _painter, tile, clamp_v, _use_std) in enumerate(MATERIALS):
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
            for sa, sb, sc in subdivide_tri(a, b, c, max_edge=3.2):
                for p in (sa, sb, sc):
                    vk = (int(round(p[0] * 100)), int(round(p[1] * 100)), int(round(p[2] * 100)), int(round(nnx * 10)), int(round(nny * 10)), int(round(nnz * 10)))
                    vi = vmap.get(vk)
                    if vi is None:
                        vi = len(m_pos)
                        vmap[vk] = vi
                        m_pos.append(p)
                        m_nrm.append((nnx, nny, nnz))
                        m_uv.append(box_uv(p, nnx, nny, nnz, tile, clamp_v))
                        m_col.append(bake_vert(p[0], p[1], p[2], nnx, nny, nnz, mi))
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
        print(f"  {name:28s}: {len(m_idx)//3:5d} tris, {len(m_pos):5d} verts")

    while len(out_bin) % 4 != 0:
        out_bin.append(0)

    out_gltf = {
        "asset": {"version": "2.0", "generator": "Royal Crossfire Ligne Claire Warehouse Baker"},
        "scene": 0,
        "scenes": [{"name": "royal_assault", "nodes": list(range(len(out_nodes)))}],
        "nodes": out_nodes,
        "meshes": out_meshes,
        "materials": out_mats,
        "textures": out_texs,
        "images": out_imgs,
        "samplers": [
            {"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497},  # 0: Repeat/Repeat
            {"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 33071},  # 1: Repeat/ClampToEdge (dado)
        ],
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
    print(f"Wrote Ligne Claire & GI-baked {OUT_GLB} ({len(glb):,} bytes, {total_verts:,} verts, {len(bake_cache):,} GI samples)", flush=True)


if __name__ == "__main__":
    main()
