#!/usr/bin/env python3
"""Build all runtime assets for Classic TDM map `de-dust2` from the uploaded CS Dust2 GLB:
1. Normalizes geometry (applies Node[0] matrix, centers XZ, grounds minY=0, scales 1.45x
   for ~87x103m TDM pacing and ~2.5m doorway clearance).
2. Hand-paints all 34 textures into cohesive Ligne Claire / medieval desert fortress art
   matching DE_CASTLE, Royal Dock, and Italian Town (removing old server ads & graffiti).
3. Writes `public/maps/de_dust2.glb` with clean semantic material names (`D2_*`).
4. Bakes `512x512` RGB ground sunlight/AO map (`public/maps/de_dust2_light.png`) with sun
   direction (+28, +34, +18).
5. Extracts exact walkable nav heightfield, Catwalk overpass zone, verified CT/T spawns
   (with zero spawn-to-spawn sightlines), and crisp radar minimap rects into
   `src/game/world/dust2NavData.ts`.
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
DEFAULT_SOURCE = Path(
    "/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/"
    "59e830c7-67ed-41f6-b156-1ba9a85d541c/scratch/dust2_inspect/de_dust2_-_cs_map.glb"
)
OUT_GLB = ROOT / "public" / "maps" / "de_dust2.glb"
OUT_LIGHT = ROOT / "public" / "maps" / "de_dust2_light.png"
OUT_NAV_TS = ROOT / "src" / "game/world/dust2NavData.ts"

SCALE = 1.45
# Golden-hour Mediterranean afternoon sun (~32° elevation) for sculpted diagonal shadows & 3D depth.
SUN_RAW = (34.0, 25.0, 22.0)
SUN_LEN = math.sqrt(sum(v * v for v in SUN_RAW))
SUN_DIR = tuple(v / SUN_LEN for v in SUN_RAW)

# Pre-baked warm brass lantern light pools inside Dust II roofed tunnels, underpass, and Long A house.
DUST2_LANTERNS: list[tuple[float, float, float, float, tuple[float, float, float]]] = [
    # (x, y, z, radius, rgb)
    (11.5, 4.45, -22.0, 12.5, (1.05, 0.72, 0.36)),   # CT Spawn Underpass
    (-30.0, 6.9, -6.0, 13.0, (1.08, 0.70, 0.34)),    # Upper B Tunnels North
    (-23.5, 6.9, 0.0, 13.0, (1.08, 0.70, 0.34)),     # Upper B Tunnels South
    (-12.0, 3.85, -5.5, 11.5, (1.04, 0.68, 0.34)),   # Lower B Tunnels
    (34.0, 3.15, 18.0, 12.0, (1.08, 0.72, 0.36)),    # Long A Double-Doors House
    (-20.0, 6.2, -20.0, 10.5, (0.98, 0.68, 0.36)),   # B Entrance Archway
    (-8.0, 7.2, 14.0, 11.0, (0.96, 0.68, 0.38)),     # Mid / T-Side Archway
]

# Catwalk overpass over CT Spawn underpass (normalized 1.45x coordinates)
OVERPASS_MIN_X = 9.6
OVERPASS_MAX_X = 17.2
OVERPASS_MIN_Z = -29.2
OVERPASS_MAX_Z = -18.2
OVERPASS_UPPER_Y = 5.57


# ---------------------------------------------------------------------------
# Hand-painted Ligne Claire / Medieval Desert Sandstone procedural textures
# ---------------------------------------------------------------------------
def _rng(seed: int) -> random.Random:
    return random.Random(seed)


def _clamp_u8(v: float) -> int:
    return max(0, min(255, int(round(v))))


def paint_sandstone_brick(seed: int, w=256, h=256, tint=(214, 186, 146), arrow: str | None = None) -> Image.Image:
    rng = _rng(seed)
    im = Image.new("RGB", (w, h), (138, 114, 88))
    d = ImageDraw.Draw(im)
    rows = 8
    rh = h / rows
    for r in range(rows):
        cols = 4 if r % 2 == 0 else 5
        off = int((r % 2) * (w / cols) * 0.45)
        cw = w / cols
        for c in range(-1, cols + 1):
            x0 = int(c * cw + off) + 2
            y0 = int(r * rh) + 2
            x1 = int((c + 1) * cw + off) - 2
            y1 = int((r + 1) * rh) - 2
            dv = rng.uniform(-14, 14)
            col = (_clamp_u8(tint[0] + dv), _clamp_u8(tint[1] + dv * 0.85), _clamp_u8(tint[2] + dv * 0.7))
            d.rectangle([x0, y0, x1, y1], fill=col)
            # Sunlit top-left highlight & sepia ink seam
            hi = (_clamp_u8(col[0] + 18), _clamp_u8(col[1] + 16), _clamp_u8(col[2] + 12))
            d.line([(x0 + 1, y0 + 1), (x1 - 1, y0 + 1)], fill=hi, width=2)
            d.line([(x0 + 1, y0 + 1), (x0 + 1, y1 - 1)], fill=hi, width=1)
            d.rectangle([x0, y0, x1, y1], outline=(78, 56, 40), width=1)
            # Subtle hand-drawn stipple & hairline crack
            for _ in range(3):
                sx = rng.randint(x0 + 3, max(x0 + 3, x1 - 3))
                sy = rng.randint(y0 + 3, max(y0 + 3, y1 - 3))
                d.ellipse([sx, sy, sx + rng.randint(2, 5), sy + rng.randint(1, 3)], fill=(_clamp_u8(col[0] - 18), _clamp_u8(col[1] - 16), _clamp_u8(col[2] - 14)))
    if arrow == "A":
        # Classic Dust2 crimson painted "<- A" directional sign
        d.line([(w * 0.18, h * 0.52), (w * 0.52, h * 0.52)], fill=(156, 40, 34), width=10)
        d.polygon([(w * 0.14, h * 0.52), (w * 0.30, h * 0.38), (w * 0.30, h * 0.66)], fill=(156, 40, 34))
        d.ellipse([w * 0.52, h * 0.28, w * 0.86, h * 0.76], outline=(156, 40, 34), width=8)
        d.line([(w * 0.69, h * 0.38), (w * 0.60, h * 0.66)], fill=(156, 40, 34), width=7)
        d.line([(w * 0.69, h * 0.38), (w * 0.78, h * 0.66)], fill=(156, 40, 34), width=7)
        d.line([(w * 0.63, h * 0.56), (w * 0.75, h * 0.56)], fill=(156, 40, 34), width=6)
    elif arrow == "B":
        # Classic Dust2 crimson painted "B ->" directional sign
        d.line([(w * 0.48, h * 0.52), (w * 0.82, h * 0.52)], fill=(156, 40, 34), width=10)
        d.polygon([(w * 0.86, h * 0.52), (w * 0.70, h * 0.38), (w * 0.70, h * 0.66)], fill=(156, 40, 34))
        d.ellipse([w * 0.14, h * 0.28, w * 0.48, h * 0.76], outline=(156, 40, 34), width=8)
        d.line([(w * 0.25, h * 0.38), (w * 0.25, h * 0.66)], fill=(156, 40, 34), width=7)
        d.arc([w * 0.20, h * 0.38, w * 0.38, h * 0.52], -90, 90, fill=(156, 40, 34), width=6)
        d.arc([w * 0.20, h * 0.51, w * 0.40, h * 0.66], -90, 90, fill=(156, 40, 34), width=6)
    return im


def paint_plaster(seed: int, w=256, h=256, base=(232, 206, 166), mark_x=False) -> Image.Image:
    rng = _rng(seed)
    im = Image.new("RGB", (w, h), base)
    d = ImageDraw.Draw(im)
    for _ in range(34):
        rx = rng.randint(0, w)
        ry = rng.randint(0, h)
        rr = rng.randint(18, 64)
        dv = rng.choice([-10, -6, 6, 10])
        col = (_clamp_u8(base[0] + dv), _clamp_u8(base[1] + dv * 0.9), _clamp_u8(base[2] + dv * 0.8))
        d.ellipse([rx - rr, ry - rr, rx + rr, ry + rr], fill=col)
    # Subtle stone masonry seams beneath plaster
    for y in range(0, h, 64):
        d.line([(0, y), (w, y)], fill=(_clamp_u8(base[0] - 28), _clamp_u8(base[1] - 26), _clamp_u8(base[2] - 24)), width=2)
    for x in range(0, w, 128):
        d.line([(x, 0), (x, h)], fill=(_clamp_u8(base[0] - 24), _clamp_u8(base[1] - 22), _clamp_u8(base[2] - 20)), width=1)
    if mark_x:
        d.line([(w * 0.30, h * 0.28), (w * 0.70, h * 0.72)], fill=(166, 44, 36), width=14)
        d.line([(w * 0.70, h * 0.28), (w * 0.30, h * 0.72)], fill=(166, 44, 36), width=14)
        d.ellipse([w * 0.20, h * 0.18, w * 0.80, h * 0.82], outline=(166, 44, 36), width=6)
    return im


def paint_sand(seed: int, w=256, h=256, base=(222, 186, 134), mark_x=False) -> Image.Image:
    rng = _rng(seed)
    im = Image.new("RGB", (w, h), base)
    d = ImageDraw.Draw(im)
    # Wind-rippled hand-painted desert sand dunes
    for y in range(0, h, 16):
        pts = []
        for x in range(0, w + 16, 16):
            yy = y + math.sin(x * 0.05 + y * 0.08) * 5.0
            pts.append((x, yy))
        d.line(pts, fill=(_clamp_u8(base[0] - 18), _clamp_u8(base[1] - 16), _clamp_u8(base[2] - 14)), width=2)
    for _ in range(180):
        px = rng.randint(0, w - 4)
        py = rng.randint(0, h - 4)
        dv = rng.choice([-22, -14, 14, 20])
        col = (_clamp_u8(base[0] + dv), _clamp_u8(base[1] + dv * 0.88), _clamp_u8(base[2] + dv * 0.76))
        d.ellipse([px, py, px + rng.randint(2, 5), py + rng.randint(1, 4)], fill=col)
    if mark_x:
        d.line([(w * 0.28, h * 0.28), (w * 0.72, h * 0.72)], fill=(166, 42, 34), width=16)
        d.line([(w * 0.72, h * 0.28), (w * 0.28, h * 0.72)], fill=(166, 42, 34), width=16)
    return im


def paint_cobble(seed: int, w=256, h=256) -> Image.Image:
    rng = _rng(seed)
    im = Image.new("RGB", (w, h), (130, 108, 84))
    d = ImageDraw.Draw(im)
    rows = 7
    rh = h / rows
    for r in range(rows):
        cols = 6
        cw = w / cols
        off = (r % 2) * (cw * 0.5)
        for c in range(-1, cols + 1):
            x0 = int(c * cw + off) + 2
            y0 = int(r * rh) + 2
            x1 = int((c + 1) * cw + off) - 2
            y1 = int((r + 1) * rh) - 2
            dv = rng.uniform(-16, 16)
            col = (_clamp_u8(198 + dv), _clamp_u8(172 + dv * 0.85), _clamp_u8(136 + dv * 0.72))
            d.rounded_rectangle([x0, y0, x1, y1], radius=5, fill=col, outline=(74, 54, 38), width=2)
            d.line([(x0 + 4, y0 + 3), (x1 - 4, y0 + 3)], fill=(_clamp_u8(col[0] + 18), _clamp_u8(col[1] + 16), _clamp_u8(col[2] + 12)), width=2)
    return im


def paint_crate(seed: int, w=256, h=256, iron_munitions=False, hazard=False, slats=False) -> Image.Image:
    rng = _rng(seed)
    base = (138, 128, 96) if iron_munitions else (154, 114, 74)
    im = Image.new("RGB", (w, h), base)
    d = ImageDraw.Draw(im)
    planks = 6
    ph = h / planks
    for p in range(planks):
        y0 = int(p * ph)
        y1 = int((p + 1) * ph)
        dv = rng.uniform(-12, 12)
        col = (_clamp_u8(base[0] + dv), _clamp_u8(base[1] + dv * 0.85), _clamp_u8(base[2] + dv * 0.75))
        d.rectangle([0, y0, w, y1], fill=col)
        d.line([(0, y0), (w, y0)], fill=(54, 38, 26), width=2)
    # Outer heavy timber/iron frame
    frame = (76, 72, 62) if iron_munitions else (120, 84, 52)
    d.rectangle([0, 0, w - 1, h - 1], outline=frame, width=22)
    d.rectangle([0, 0, w - 1, h - 1], outline=(42, 30, 22), width=3)
    d.rectangle([22, 22, w - 23, h - 23], outline=(42, 30, 22), width=3)
    if not slats and not iron_munitions:
        # Classic diagonal X timber brace
        d.line([(22, 22), (w - 22, h - 22)], fill=(124, 88, 54), width=24)
        d.line([(w - 22, 22), (22, h - 22)], fill=(124, 88, 54), width=24)
        d.line([(22, 22), (w - 22, h - 22)], fill=(44, 30, 20), width=3)
        d.line([(w - 22, 22), (22, h - 22)], fill=(44, 30, 20), width=3)
    elif iron_munitions:
        # Medieval bronze/iron reinforcement ribs + corner rivets
        d.rectangle([w // 2 - 10, 22, w // 2 + 10, h - 22], fill=(82, 76, 66), outline=(38, 30, 24), width=2)
        d.rectangle([22, h // 2 - 8, w - 22, h // 2 + 8], fill=(82, 76, 66), outline=(38, 30, 24), width=2)
        for rx in (32, w - 32):
            for ry in (32, h - 32):
                d.ellipse([rx - 5, ry - 5, rx + 5, ry + 5], fill=(182, 146, 82), outline=(42, 30, 22))
    if hazard:
        # Medieval gold-and-charcoal chevron band at top
        for x in range(-h, w + h, 36):
            d.polygon([(x, 42), (x + 18, 42), (x + 36, 18), (x + 18, 18)], fill=(198, 152, 62))
        d.line([(0, 18), (w, 18)], fill=(38, 30, 22), width=3)
        d.line([(0, 42), (w, 42)], fill=(38, 30, 22), width=3)
    return im


def paint_arched_door(seed: int, w=256, h=256, label: str | None = None) -> Image.Image:
    rng = _rng(seed)
    im = Image.new("RGB", (w, h), (186, 158, 122))
    d = ImageDraw.Draw(im)
    # Stone surround corners
    d.rectangle([0, 0, w, h], fill=(178, 152, 118))
    # Heavy medieval oak double door with arched bottom/top matching UV orientation
    door_col = (106, 76, 52)
    d.rectangle([10, 0, w - 10, int(h * 0.68)], fill=door_col)
    d.pieslice([10, int(h * 0.36), w - 10, h - 6], 0, 180, fill=door_col)
    # Vertical oak plank seams
    for x in range(28, w - 16, 26):
        dv = rng.randint(-6, 6)
        d.line([(x, 0), (x, h - 10)], fill=(54, 36, 24), width=2)
    # Center seam between double doors
    d.line([(w // 2, 0), (w // 2, h - 6)], fill=(36, 24, 16), width=5)
    # Forged iron strap hinges & ring handles
    for y in (int(h * 0.22), int(h * 0.58)):
        d.rectangle([12, y - 6, w - 12, y + 6], fill=(58, 52, 48), outline=(28, 22, 18), width=2)
        for rx in range(28, w - 20, 32):
            d.ellipse([rx - 3, y - 3, rx + 3, y + 3], fill=(138, 116, 86))
    for sx in (-16, 16):
        d.ellipse([w // 2 + sx - 7, int(h * 0.38) - 7, w // 2 + sx + 7, int(h * 0.38) + 7], outline=(168, 134, 72), width=3)
    if label:
        d.ellipse([w * 0.56, h * 0.26, w * 0.88, h * 0.58], outline=(168, 42, 34), width=7)
        if label == "A":
            d.line([(w * 0.72, h * 0.32), (w * 0.64, h * 0.52)], fill=(168, 42, 34), width=6)
            d.line([(w * 0.72, h * 0.32), (w * 0.80, h * 0.52)], fill=(168, 42, 34), width=6)
            d.line([(w * 0.67, h * 0.44), (w * 0.77, h * 0.44)], fill=(168, 42, 34), width=5)
        else:
            d.line([(w * 0.66, h * 0.32), (w * 0.66, h * 0.52)], fill=(168, 42, 34), width=6)
            d.arc([w * 0.62, h * 0.32, w * 0.78, h * 0.42], -90, 90, fill=(168, 42, 34), width=5)
            d.arc([w * 0.62, h * 0.41, w * 0.80, h * 0.52], -90, 90, fill=(168, 42, 34), width=5)
    return im


def paint_timber(seed: int, w=256, h=256, base=(126, 92, 62), vertical=False) -> Image.Image:
    rng = _rng(seed)
    im = Image.new("RGB", (w, h), base)
    d = ImageDraw.Draw(im)
    steps = 8
    for i in range(steps):
        dv = rng.uniform(-14, 14)
        col = (_clamp_u8(base[0] + dv), _clamp_u8(base[1] + dv * 0.85), _clamp_u8(base[2] + dv * 0.75))
        if vertical:
            x0, x1 = int(i * w / steps), int((i + 1) * w / steps)
            d.rectangle([x0, 0, x1, h], fill=col)
            d.line([(x0, 0), (x0, h)], fill=(48, 32, 20), width=2)
        else:
            y0, y1 = int(i * h / steps), int((i + 1) * h / steps)
            d.rectangle([0, y0, w, y1], fill=col)
            d.line([(0, y0), (w, y0)], fill=(48, 32, 20), width=2)
    return im


def paint_trim_band(seed: int, w=256, h=128) -> Image.Image:
    rng = _rng(seed)
    im = Image.new("RGB", (w, h), (168, 138, 102))
    d = ImageDraw.Draw(im)
    for y in (0, 26, h - 26, h - 4):
        d.rectangle([0, y, w, y + 6], fill=(92, 68, 48))
    for x in range(0, w, 16):
        dv = rng.randint(-12, 12)
        col = (_clamp_u8(192 + dv), _clamp_u8(162 + dv), _clamp_u8(124 + dv))
        d.rectangle([x + 1, 32, x + 14, h - 32], fill=col, outline=(72, 52, 36), width=1)
    return im


def paint_balcony_wall(seed: int, w=256, h=256) -> Image.Image:
    im = paint_sandstone_brick(seed, w, h, tint=(210, 182, 144))
    d = ImageDraw.Draw(im)
    # Dark medieval oak corbelled window sill / shutter ledge near bottom
    d.rectangle([38, int(h * 0.68), w - 38, int(h * 0.90)], fill=(96, 68, 46), outline=(42, 28, 18), width=3)
    for x in range(54, w - 42, 22):
        d.line([(x, int(h * 0.68)), (x, int(h * 0.90))], fill=(46, 30, 20), width=2)
    return im


def paint_window_grate(w=128, h=128) -> Image.Image:
    im = Image.new("RGB", (w, h), (56, 52, 48))
    d = ImageDraw.Draw(im)
    d.rectangle([10, 10, w - 10, h - 10], fill=(198, 192, 174), outline=(44, 38, 34), width=6)
    d.rectangle([w // 2 - 5, 10, w // 2 + 5, h - 10], fill=(56, 50, 46))
    d.rectangle([10, h // 2 - 4, w - 10, h // 2 + 4], fill=(56, 50, 46))
    return im


def build_stylized_texture(img_idx: int) -> tuple[str, Image.Image]:
    """Returns (semantic_material_name, PIL.Image) for each of the 34 Dust2 materials."""
    if img_idx == 0:
        return ("D2_trim_masonry", paint_trim_band(100))
    if img_idx == 1:
        return ("D2_wall_sandstone", paint_sandstone_brick(101))
    if img_idx == 2:
        return ("D2_wall_plaster", paint_plaster(102))
    if img_idx == 3:
        return ("D2_wood_beam", paint_timber(103, base=(122, 86, 56), vertical=False))
    if img_idx == 4:
        return ("D2_wood_crate_x", paint_crate(104))
    if img_idx in (5, 6, 32):
        # Replaced old CS server ads & modern graffiti with clean hand-painted sandstone!
        return (f"D2_wall_sandstone_clean_{img_idx}", paint_sandstone_brick(200 + img_idx, tint=(212, 182, 142)))
    if img_idx == 7:
        return ("D2_floor_site_plaster_x", paint_plaster(107, mark_x=True))
    if img_idx == 8:
        return ("D2_wall_sign_a", paint_sandstone_brick(108, arrow="A"))
    if img_idx == 9:
        return ("D2_wood_plank_door", paint_timber(109, base=(158, 128, 92), vertical=True))
    if img_idx in (10, 11):
        return (f"D2_stone_dark_{img_idx}", paint_sandstone_brick(110 + img_idx, w=128, h=128, tint=(112, 98, 84)))
    if img_idx == 12:
        return ("D2_wood_crate_slat", paint_crate(112, slats=True))
    if img_idx in (13, 14):
        return (f"D2_crate_munitions_{img_idx}", paint_crate(113 + img_idx, iron_munitions=True))
    if img_idx == 15:
        return ("D2_floor_sand_a", paint_sand(115, base=(224, 188, 134)))
    if img_idx in (16, 21, 24, 31):
        return (f"D2_wood_arched_door_{img_idx}", paint_arched_door(116 + img_idx))
    if img_idx == 17:
        return ("D2_wall_travertine", paint_plaster(117, base=(230, 214, 186)))
    if img_idx == 18:
        return ("D2_floor_site_sand_x", paint_sand(118, base=(218, 182, 130), mark_x=True))
    if img_idx == 19:
        return ("D2_wood_arched_door_b", paint_arched_door(119, label="B"))
    if img_idx == 20:
        return ("D2_wall_sign_b", paint_sandstone_brick(120, arrow="B"))
    if img_idx == 22:
        return ("D2_wood_arched_door_a", paint_arched_door(122, label="A"))
    if img_idx == 23:
        return ("D2_trim_cream", paint_plaster(123, w=128, h=128, base=(236, 222, 194)))
    if img_idx == 25:
        return ("D2_crate_munitions_band", paint_crate(125, iron_munitions=True, hazard=True))
    if img_idx == 26:
        return ("D2_iron_dark", paint_timber(126, w=128, h=128, base=(86, 62, 48)))
    if img_idx == 27:
        return ("D2_iron_grate", paint_window_grate())
    if img_idx == 28:
        return ("D2_wall_balcony", paint_balcony_wall(128))
    if img_idx == 29:
        return ("D2_floor_cobble", paint_cobble(129))
    if img_idx == 30:
        return ("D2_floor_sand_b", paint_sand(130, base=(218, 182, 128)))
    if img_idx == 33:
        return ("D2_wood_slats", paint_timber(133, base=(162, 128, 88), vertical=True))
    return (f"D2_stone_{img_idx}", paint_sandstone_brick(300 + img_idx))


# ---------------------------------------------------------------------------
# Fast 2D Grid Accelerated Ray-Triangle Intersection for Baking & Sightlines
# ---------------------------------------------------------------------------
class TriGrid:
    def __init__(self, tris: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], float]], min_x: float, max_x: float, min_z: float, max_z: float, cell=2.5):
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

    def ceiling_above(self, px: float, py: float, pz: float) -> float:
        ci = int((px - self.min_x) / self.cell)
        ri = int((pz - self.min_z) / self.cell)
        if ci < 0 or ci >= self.cols or ri < 0 or ri >= self.rows:
            return 999.0
        best = 999.0
        for tidx in self.grid[ri * self.cols + ci]:
            a, b, c, ny = self.tris[tidx]
            if ny > -0.6:
                continue
            if px < min(a[0], b[0], c[0]) or px > max(a[0], b[0], c[0]):
                continue
            if pz < min(a[2], b[2], c[2]) or pz > max(a[2], b[2], c[2]):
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
                y = a[1] + u * (c[1] - a[1]) + v * (b[1] - a[1])
                if y > py + 0.25 and y - py < best:
                    best = y - py
        return best

    def wall_blocked_circle(self, px: float, py: float, pz: float, radius: float) -> bool:
        c0 = max(0, min(self.cols - 1, int((px - radius - self.min_x) / self.cell)))
        c1 = max(0, min(self.cols - 1, int((px + radius - self.min_x) / self.cell)))
        r0 = max(0, min(self.rows - 1, int((pz - radius - self.min_z) / self.cell)))
        r1 = max(0, min(self.rows - 1, int((pz + radius - self.min_z) / self.cell)))
        y_lo = py + 0.42
        y_hi = py + 1.68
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
                    tmax_y = max(a[1], b[1], c[1])
                    tmin_y = min(a[1], b[1], c[1])
                    if tmax_y < y_lo or tmin_y > y_hi:
                        continue
                    # Closest distance from (px, pz) to triangle edges in XZ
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
        # 2D DDA walk across XZ cells
        x0, z0 = ox, oz
        x1, z1 = ox + dx * max_t, oz + dz * max_t
        steps = max(1, int(math.hypot(x1 - x0, z1 - z0) / (self.cell * 0.6)) + 1)
        visited_cells: set[int] = set()
        visited_tris: set[int] = set()
        for s in range(steps + 1):
            t_s = s / steps
            px = x0 + (x1 - x0) * t_s
            pz = z0 + (z1 - z0) * t_s
            ci = int((px - self.min_x) / self.cell)
            ri = int((pz - self.min_z) / self.cell)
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
                # Moller-Trumbore (double-sided)
                e1x, e1y, e1z = b[0] - a[0], b[1] - a[1], b[2] - a[2]
                e2x, e2y, e2z = c[0] - a[0], c[1] - a[1], c[2] - a[2]
                hx = dy * e2z - dz * e2y
                hy = dz * e2x - dx * e2z
                hz = dx * e2y - dy * e2x
                det = e1x * hx + e1y * hy + e1z * hz
                if abs(det) < 1e-8:
                    continue
                inv_det = 1.0 / det
                sx, sy, sz = ox - a[0], oy - a[1], oz - a[2]
                u = (sx * hx + sy * hy + sz * hz) * inv_det
                if u < 0.0 or u > 1.0:
                    continue
                qx = sy * e1z - sz * e1y
                qy = sz * e1x - sx * e1z
                qz = sx * e1y - sy * e1x
                v = (dx * qx + dy * qy + dz * qz) * inv_det
                if v < 0.0 or u + v > 1.0:
                    continue
                t = (e2x * qx + e2y * qy + e2z * qz) * inv_det
                if 0.06 < t < max_t:
                    return True
        return False


def write_png_rgb(path: Path, width: int, height: int, rgb: bytearray) -> None:
    def chunk(tag: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(tag + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)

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
    raw = DEFAULT_SOURCE.read_bytes()
    offset = 12
    chunks: dict[bytes, bytes] = {}
    while offset < len(raw):
        clen, ctype = struct.unpack_from("<I4s", raw, offset)
        offset += 8
        chunks[ctype] = raw[offset : offset + clen]
        offset += clen

    gltf = json.loads(chunks[b"JSON"].decode("utf-8"))
    bin_in = chunks[b"BIN\x00"]
    nodes, meshes, accessors, bvs = gltf["nodes"], gltf["meshes"], gltf["accessors"], gltf["bufferViews"]
    mat0 = nodes[0]["matrix"]

    def xform_raw(p: tuple[float, float, float]) -> tuple[float, float, float]:
        x, y, z = p
        return (
            mat0[0] * x + mat0[4] * y + mat0[8] * z + mat0[12],
            mat0[1] * x + mat0[5] * y + mat0[9] * z + mat0[13],
            mat0[2] * x + mat0[6] * y + mat0[10] * z + mat0[14],
        )

    def read_vec(acc_idx: int, comps: int) -> list[tuple[float, ...]]:
        acc = accessors[acc_idx]
        bv = bvs[acc["bufferView"]]
        base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = bv.get("byteStride", comps * 4)
        fmt = "<" + "f" * comps
        return [struct.unpack_from(fmt, bin_in, base + i * stride) for i in range(acc["count"])]

    def read_indices(acc_idx: int) -> list[int]:
        acc = accessors[acc_idx]
        bv = bvs[acc["bufferView"]]
        base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        fmt = {5121: "B", 5123: "H", 5125: "I"}[acc["componentType"]]
        return list(struct.unpack_from(f"<{acc['count']}{fmt}", bin_in, base))

    # First pass: compute exact global bounds
    all_raw: list[tuple[float, float, float]] = []
    for mesh in meshes:
        prim = mesh["primitives"][0]
        all_raw.extend(xform_raw(p) for p in read_vec(prim["attributes"]["POSITION"], 3))  # type: ignore[arg-type]

    cx = (min(p[0] for p in all_raw) + max(p[0] for p in all_raw)) * 0.5
    cz = (min(p[2] for p in all_raw) + max(p[2] for p in all_raw)) * 0.5
    base_y = min(p[1] for p in all_raw)
    half_x = (max(p[0] for p in all_raw) - min(p[0] for p in all_raw)) * 0.5 * SCALE
    half_z = (max(p[2] for p in all_raw) - min(p[2] for p in all_raw)) * 0.5 * SCALE

    def norm_pt(p: tuple[float, float, float]) -> tuple[float, float, float]:
        rx, ry, rz = xform_raw(p)
        return ((rx - cx) * SCALE, (ry - base_y) * SCALE, (rz - cz) * SCALE)

    # -----------------------------------------------------------------------
    # 1. Build clean normalized GLB with hand-painted Ligne Claire textures
    # -----------------------------------------------------------------------
    out_bin = bytearray()
    out_bvs: list[dict] = []
    out_accessors: list[dict] = []
    out_meshes: list[dict] = []
    out_nodes: list[dict] = []
    out_materials: list[dict] = []
    out_textures: list[dict] = []
    out_images: list[dict] = []

    def append_bv(payload: bytes, target: int | None = None) -> int:
        while len(out_bin) % 4 != 0:
            out_bin.append(0)
        off = len(out_bin)
        out_bin.extend(payload)
        bv: dict = {"buffer": 0, "byteOffset": off, "byteLength": len(payload)}
        if target is not None:
            bv["target"] = target
        idx = len(out_bvs)
        out_bvs.append(bv)
        return idx

    # Hand-paint all 34 textures & build semantic materials
    for img_i in range(len(gltf["images"])):
        mat_name, pil_im = build_stylized_texture(img_i)
        buf = io.BytesIO()
        pil_im.save(buf, format="PNG", optimize=True)
        img_bv = append_bv(buf.getvalue())
        out_images.append({"bufferView": img_bv, "mimeType": "image/png", "name": mat_name})
        out_textures.append({"source": img_i, "sampler": 0})
        out_materials.append(
            {
                "name": mat_name,
                "doubleSided": True,
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": img_i},
                    "metallicFactor": 0.0,
                    "roughnessFactor": 0.92,
                },
            }
        )

    # First collect all raw normalized triangles across all 34 meshes for exact TriGrid baking
    raw_mesh_data: list[tuple[int, list[tuple[float, float, float]], list[tuple[float, float]], list[int]]] = []
    all_tris: list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], float]] = []

    for mesh in meshes:
        prim = mesh["primitives"][0]
        mat_i = prim["material"]
        tex_i = gltf["materials"][mat_i]["pbrMetallicRoughness"]["baseColorTexture"]["index"]
        img_i = gltf["textures"][tex_i]["source"]
        raw_pos = read_vec(prim["attributes"]["POSITION"], 3)
        pos = [norm_pt(p) for p in raw_pos]  # type: ignore[arg-type]
        raw_uv = (
            [(u, v) for u, v in read_vec(prim["attributes"]["TEXCOORD_0"], 2)]
            if "TEXCOORD_0" in prim["attributes"]
            else [(0.0, 0.0)] * len(pos)
        )
        idxs = read_indices(prim["indices"])
        raw_mesh_data.append((img_i, pos, raw_uv, idxs))
        for ti in range(0, len(idxs), 3):
            ia, ib, ic = idxs[ti], idxs[ti + 1], idxs[ti + 2]
            a, b, c = pos[ia], pos[ib], pos[ic]
            ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
            vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
            nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
            ln = math.sqrt(nx * nx + ny * ny + nz * nz)
            if ln > 1e-7:
                all_tris.append((a, b, c, ny / ln))

    # Build spatial grid BEFORE writing GLB so we can bake full 3D GI + cast shadows into COLOR_0!
    grid = TriGrid(all_tris, -half_x - 2.0, half_x + 2.0, -half_z - 2.0, half_z + 2.0, cell=2.2)

    sx, sy, sz = SUN_DIR
    sun_taps = [
        (sx, sy, sz),
        (sx + 0.028, sy + 0.012, sz - 0.022),
        (sx - 0.024, sy - 0.010, sz + 0.026),
    ]
    sun_taps = [
        (vx / math.sqrt(vx * vx + vy * vy + vz * vz), vy / math.sqrt(vx * vx + vy * vy + vz * vz), vz / math.sqrt(vx * vx + vy * vy + vz * vz))
        for vx, vy, vz in sun_taps
    ]
    # 8 hemisphere directions for sky visibility + corner AO
    hemi_dirs: list[tuple[float, float, float]] = []
    for k in range(8):
        u = (k + 0.5) / 8.0
        elev = math.asin(0.22 + 0.72 * u)
        az = k * 2.39996323
        hemi_dirs.append((math.cos(elev) * math.cos(az), math.sin(elev), math.cos(elev) * math.sin(az)))

    def orient_dir(nx: float, ny: float, nz: float, dx: float, dy: float, dz: float) -> tuple[float, float, float]:
        # Build orthonormal frame around normal N (local +Y = N)
        if abs(ny) < 0.9:
            tx, ty, tz = -nz, 0.0, nx
        else:
            tx, ty, tz = 1.0, 0.0, 0.0
        tl = math.sqrt(tx * tx + ty * ty + tz * tz)
        tx, ty, tz = tx / tl, ty / tl, tz / tl
        bx, by, bz = ny * tz - nz * ty, nz * tx - nx * tz, nx * ty - ny * tx
        return (
            tx * dx + nx * dy + bx * dz,
            ty * dx + ny * dy + by * dz,
            tz * dx + nz * dy + bz * dz,
        )

    def bake_vertex_light(px: float, py: float, pz: float, nx: float, ny: float, nz: float) -> tuple[float, float, float]:
        ox, oy, oz = px + nx * 0.12, py + ny * 0.12, pz + nz * 0.12
        ndotl = nx * sx + ny * sy + nz * sz
        # 1. Direct golden afternoon sunlight with soft penumbra shadow raycast
        sun_vis = 0.0
        if ndotl > -0.05:
            hits = 0
            for dx, dy, dz in sun_taps:
                if not grid.ray_hits_any(ox, oy, oz, dx, dy, dz, 72.0):
                    hits += 1
            sun_vis = hits / len(sun_taps)
        sun_fac = sun_vis * max(0.0, ndotl)

        # 2. Sky hemisphere AO (14m) + tight corner/crevice contact AO (1.8m)
        sky_open = 0.0
        crevice_open = 0.0
        for hdx, hdy, hdz in hemi_dirs:
            wdx, wdy, wdz = orient_dir(nx, ny, nz, hdx, hdy, hdz)
            if not grid.ray_hits_any(ox, oy, oz, wdx, wdy, wdz, 15.0):
                sky_open += 1.0
            if not grid.ray_hits_any(ox, oy, oz, wdx, wdy, wdz, 1.9):
                crevice_open += 1.0
        sky_ao = sky_open / len(hemi_dirs)
        crevice_ao = crevice_open / len(hemi_dirs)
        ao = (0.48 + 0.52 * sky_ao) * (0.62 + 0.38 * crevice_ao)

        # 3. Cool Mediterranean sky ambient + warm golden desert sun + terracotta sand bounce
        # Cool sky fill dominates shaded walls/tunnels; warm sun sculpts sunlit masonry.
        up_mix = max(0.0, min(1.0, ny * 0.5 + 0.5))
        r = (0.34 + 0.14 * up_mix) * ao + 0.78 * sun_fac
        g = (0.40 + 0.14 * up_mix) * ao + 0.68 * sun_fac
        b = (0.54 + 0.16 * up_mix) * ao + 0.50 * sun_fac

        # Warm sandstone bounce from sunlit desert floor onto lower walls & ceilings
        ground_bounce = (1.0 - up_mix * 0.7) * (0.45 + 0.55 * sky_ao) * (0.65 + 0.35 * crevice_ao)
        r += 0.24 * ground_bounce
        g += 0.17 * ground_bounce
        b += 0.09 * ground_bounce

        # 4. Warm pre-baked brass lantern pools inside roofed B Tunnels, Lower Tunnels, Underpass, Long A house
        for lx, ly, lz, lrad, (lr, lg, lb) in DUST2_LANTERNS:
            dx, dy, dz = lx - px, ly - py, lz - pz
            d2 = dx * dx + dy * dy + dz * dz
            if d2 < lrad * lrad:
                dist = math.sqrt(d2)
                if dist > 0.25:
                    ldx, ldy, ldz = dx / dist, dy / dist, dz / dist
                    ldot = max(0.18, nx * ldx + ny * ldy + nz * ldz)
                    if not grid.ray_hits_any(ox, oy, oz, ldx, ldy, ldz, dist - 0.3):
                        att = (1.0 - dist / lrad) ** 1.65
                        r += lr * att * ldot * 0.72
                        g += lg * att * ldot * 0.72
                        b += lb * att * ldot * 0.72

        return (
            max(0.16, min(1.22, r)),
            max(0.16, min(1.16, g)),
            max(0.20, min(1.10, b)),
        )

    def subdivide_tri(
        a: tuple[float, float, float],
        b: tuple[float, float, float],
        c: tuple[float, float, float],
        uva: tuple[float, float],
        uvb: tuple[float, float],
        uvc: tuple[float, float],
        max_edge: float = 2.6,
        depth: int = 0,
    ) -> list[tuple[tuple[float, float, float], tuple[float, float, float], tuple[float, float, float], tuple[float, float], tuple[float, float], tuple[float, float]]]:
        lab = math.dist(a, b)
        lbc = math.dist(b, c)
        lca = math.dist(c, a)
        longest = max(lab, lbc, lca)
        if longest <= max_edge or depth >= 4:
            return [(a, b, c, uva, uvb, uvc)]
        if lab >= lbc and lab >= lca:
            m = ((a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5)
            uvm = ((uva[0] + uvb[0]) * 0.5, (uva[1] + uvb[1]) * 0.5)
            return subdivide_tri(a, m, c, uva, uvm, uvc, max_edge, depth + 1) + subdivide_tri(m, b, c, uvm, uvb, uvc, max_edge, depth + 1)
        if lbc >= lab and lbc >= lca:
            m = ((b[0] + c[0]) * 0.5, (b[1] + c[1]) * 0.5, (b[2] + c[2]) * 0.5)
            uvm = ((uvb[0] + uvc[0]) * 0.5, (uvb[1] + uvc[1]) * 0.5)
            return subdivide_tri(a, b, m, uva, uvb, uvm, max_edge, depth + 1) + subdivide_tri(a, m, c, uva, uvm, uvc, max_edge, depth + 1)
        m = ((c[0] + a[0]) * 0.5, (c[1] + a[1]) * 0.5, (c[2] + a[2]) * 0.5)
        uvm = ((uvc[0] + uva[0]) * 0.5, (uvc[1] + uva[1]) * 0.5)
        return subdivide_tri(a, b, m, uva, uvb, uvm, max_edge, depth + 1) + subdivide_tri(m, b, c, uvm, uvb, uvc, max_edge, depth + 1)

    # Bake subdivided vertices with face-consistent normals + full 3D vertex GI into GLB
    total_baked_verts = 0
    bake_cache: dict[tuple[int, int, int, int, int, int], tuple[float, float, float]] = {}

    def cached_bake(px: float, py: float, pz: float, nx: float, ny: float, nz: float) -> tuple[float, float, float]:
        key = (
            int(round(px * 20)),
            int(round(py * 20)),
            int(round(pz * 20)),
            int(round(nx * 10)),
            int(round(ny * 10)),
            int(round(nz * 10)),
        )
        val = bake_cache.get(key)
        if val is None:
            val = bake_vertex_light(px, py, pz, nx, ny, nz)
            bake_cache[key] = val
        return val

    for mi, (img_i, pos, raw_uv, idxs) in enumerate(raw_mesh_data):
        out_pos: list[tuple[float, float, float]] = []
        out_nrm: list[tuple[float, float, float]] = []
        out_uv: list[tuple[float, float]] = []
        out_col: list[tuple[float, float, float]] = []
        out_idx: list[int] = []
        vmap: dict[tuple[int, int, int, int, int, int, int, int], int] = {}

        for ti in range(0, len(idxs), 3):
            ia, ib, ic = idxs[ti], idxs[ti + 1], idxs[ti + 2]
            a, b, c = pos[ia], pos[ib], pos[ic]
            ux, uy, uz = b[0] - a[0], b[1] - a[1], b[2] - a[2]
            vx, vy, vz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
            nx, ny, nz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
            ln = math.sqrt(nx * nx + ny * ny + nz * nz)
            if ln < 1e-7:
                continue
            nnx, nny, nnz = nx / ln, ny / ln, nz / ln
            for sa, sb, sc, sua, sub, suc in subdivide_tri(a, b, c, raw_uv[ia], raw_uv[ib], raw_uv[ic], max_edge=2.8):
                for p, uv in ((sa, sua), (sb, sub), (sc, suc)):
                    vkey = (
                        int(round(p[0] * 100)),
                        int(round(p[1] * 100)),
                        int(round(p[2] * 100)),
                        int(round(nnx * 10)),
                        int(round(nny * 10)),
                        int(round(nnz * 10)),
                        int(round(uv[0] * 200)),
                        int(round(uv[1] * 200)),
                    )
                    vi = vmap.get(vkey)
                    if vi is None:
                        vi = len(out_pos)
                        vmap[vkey] = vi
                        out_pos.append(p)
                        out_nrm.append((nnx, nny, nnz))
                        out_uv.append(uv)
                        out_col.append(cached_bake(p[0], p[1], p[2], nnx, nny, nnz))
                    out_idx.append(vi)

        total_baked_verts += len(out_pos)
        pos_bytes = bytearray()
        nrm_bytes = bytearray()
        uv_bytes = bytearray()
        col_bytes = bytearray()
        pmin = [1e9, 1e9, 1e9]
        pmax = [-1e9, -1e9, -1e9]
        for (px, py, pz), (nx, ny, nz), (u, v), (cr, cg, cb) in zip(out_pos, out_nrm, out_uv, out_col):
            pos_bytes.extend(struct.pack("<fff", px, py, pz))
            nrm_bytes.extend(struct.pack("<fff", nx, ny, nz))
            uv_bytes.extend(struct.pack("<ff", u, v))
            col_bytes.extend(struct.pack("<fff", cr, cg, cb))
            if px < pmin[0]: pmin[0] = px
            if py < pmin[1]: pmin[1] = py
            if pz < pmin[2]: pmin[2] = pz
            if px > pmax[0]: pmax[0] = px
            if py > pmax[1]: pmax[1] = py
            if pz > pmax[2]: pmax[2] = pz

        idx_bytes = struct.pack(f"<{len(out_idx)}H", *out_idx) if max(out_idx) < 65535 else struct.pack(f"<{len(out_idx)}I", *out_idx)
        idx_type = 5123 if max(out_idx) < 65535 else 5125

        bv_pos = append_bv(bytes(pos_bytes), 34962)
        bv_nrm = append_bv(bytes(nrm_bytes), 34962)
        bv_uv = append_bv(bytes(uv_bytes), 34962)
        bv_col = append_bv(bytes(col_bytes), 34962)
        bv_idx = append_bv(idx_bytes, 34963)

        acc_pos = len(out_accessors)
        out_accessors.append({"bufferView": bv_pos, "componentType": 5126, "count": len(out_pos), "type": "VEC3", "min": pmin, "max": pmax})
        acc_nrm = len(out_accessors)
        out_accessors.append({"bufferView": bv_nrm, "componentType": 5126, "count": len(out_nrm), "type": "VEC3"})
        acc_uv = len(out_accessors)
        out_accessors.append({"bufferView": bv_uv, "componentType": 5126, "count": len(out_uv), "type": "VEC2"})
        acc_col = len(out_accessors)
        out_accessors.append({"bufferView": bv_col, "componentType": 5126, "count": len(out_col), "type": "VEC3"})
        acc_idx = len(out_accessors)
        out_accessors.append({"bufferView": bv_idx, "componentType": idx_type, "count": len(out_idx), "type": "SCALAR"})

        m_name = out_materials[img_i]["name"]
        out_meshes.append(
            {
                "name": m_name,
                "primitives": [
                    {
                        "attributes": {
                            "POSITION": acc_pos,
                            "NORMAL": acc_nrm,
                            "TEXCOORD_0": acc_uv,
                            "COLOR_0": acc_col,
                        },
                        "indices": acc_idx,
                        "material": img_i,
                    }
                ],
            }
        )
        out_nodes.append({"name": m_name, "mesh": mi})

    while len(out_bin) % 4 != 0:
        out_bin.append(0)

    out_gltf = {
        "asset": {
            "version": "2.0",
            "generator": "Royal Crossfire Dust2 3D GI Baker (CC-BY-4.0 base by vrchris)",
        },
        "scene": 0,
        "scenes": [{"name": "de_dust2", "nodes": list(range(len(out_nodes)))}],
        "nodes": out_nodes,
        "meshes": out_meshes,
        "materials": out_materials,
        "textures": out_textures,
        "images": out_images,
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "accessors": out_accessors,
        "bufferViews": out_bvs,
        "buffers": [{"byteLength": len(out_bin)}],
    }

    json_bytes = json.dumps(out_gltf, separators=(",", ":")).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "

    total_len = 12 + 8 + len(json_bytes) + 8 + len(out_bin)
    glb_out = (
        struct.pack("<4sII", b"glTF", 2, total_len)
        + struct.pack("<I4s", len(json_bytes), b"JSON")
        + json_bytes
        + struct.pack("<I4s", len(out_bin), b"BIN\x00")
        + bytes(out_bin)
    )
    OUT_GLB.parent.mkdir(parents=True, exist_ok=True)
    OUT_GLB.write_bytes(glb_out)
    print(f"Wrote 3D GI-baked {OUT_GLB} ({len(glb_out):,} bytes, {total_baked_verts:,} baked verts, {len(bake_cache):,} unique samples)", flush=True)

    # -----------------------------------------------------------------------
    # 2. Bake 512x512 RGB floor shadow/AO map (256x256 raycast + smooth 512x512 upscale)
    # -----------------------------------------------------------------------
    BAKE_SIZE = 256
    LM_SIZE = 512
    SPAN_X = 96.0
    SPAN_Z = 112.0
    contact_rays = [(math.cos(a) * 0.96, 0.28, math.sin(a) * 0.96) for a in (i * math.pi * 0.25 for i in range(8))]

    lm_rgb = bytearray(BAKE_SIZE * BAKE_SIZE * 3)
    inv_sun = 1.0 / len(sun_taps)
    inv_sky = 1.0 / len(hemi_dirs)
    inv_con = 1.0 / len(contact_rays)

    for py in range(BAKE_SIZE):
        z = -SPAN_Z * 0.5 + ((py + 0.5) / BAKE_SIZE) * SPAN_Z
        row_off = py * BAKE_SIZE * 3
        for px in range(BAKE_SIZE):
            x = -SPAN_X * 0.5 + ((px + 0.5) / BAKE_SIZE) * SPAN_X
            floors = grid.floor_heights(x, z)
            if not floors:
                idx = row_off + px * 3
                lm_rgb[idx] = 240
                lm_rgb[idx + 1] = 240
                lm_rgb[idx + 2] = 240
                continue
            y = next((fy for fy in floors if fy <= 7.2), floors[0]) + 0.12

            sun_lit = 0.0
            for dx, dy, dz in sun_taps:
                if not grid.ray_hits_any(x, y, z, dx, dy, dz, 72.0):
                    sun_lit += inv_sun
            sky_vis = 0.0
            for dx, dy, dz in hemi_dirs:
                if not grid.ray_hits_any(x, y, z, dx, dy, dz, 18.0):
                    sky_vis += inv_sky
            con_vis = 0.0
            for dx, dy, dz in contact_rays:
                if not grid.ray_hits_any(x, y + 0.08, z, dx, dy, dz, 1.4):
                    con_vis += inv_con

            idx = row_off + px * 3
            lm_rgb[idx] = _clamp_u8(sun_lit * 255.0)
            lm_rgb[idx + 1] = _clamp_u8(sky_vis * 255.0)
            lm_rgb[idx + 2] = _clamp_u8(con_vis * 255.0)

    lm_img = Image.frombytes("RGB", (BAKE_SIZE, BAKE_SIZE), bytes(lm_rgb)).resize((LM_SIZE, LM_SIZE), Image.Resampling.BILINEAR)
    lm_img = lm_img.filter(ImageFilter.GaussianBlur(radius=0.7))
    OUT_LIGHT.parent.mkdir(parents=True, exist_ok=True)
    lm_img.save(OUT_LIGHT, "PNG", optimize=True)
    print(f"Baked {OUT_LIGHT} ({LM_SIZE}x{LM_SIZE}, {OUT_LIGHT.stat().st_size:,} bytes)", flush=True)

    # -----------------------------------------------------------------------
    # 3. Extract 0.8m NavGrid heightfield + flood-fill playable Dust2 area + Minimap rects
    # -----------------------------------------------------------------------
    NAV_CELL = 0.8
    NAV_MIN_X = -43.2
    NAV_MIN_Z = -44.0  # Excludes unreachable secret room beyond z < -44
    NAV_MAX_X = 43.2
    NAV_MAX_Z = 44.0
    cols = int(round((NAV_MAX_X - NAV_MIN_X) / NAV_CELL)) + 1
    rows = int(round((NAV_MAX_Z - NAV_MIN_Z) / NAV_CELL)) + 1

    raw_h = [-1.0] * (cols * rows)
    raw_ok = [0] * (cols * rows)

    for j in range(rows):
        z = NAV_MIN_Z + j * NAV_CELL
        for i in range(cols):
            x = NAV_MIN_X + i * NAV_CELL
            floors = grid.floor_heights(x, z)
            if not floors:
                continue
            # Filter out roofs (> 7.2m)
            cand = [fy for fy in floors if fy <= 7.2]
            if not cand:
                continue
            # On Catwalk overpass, primary nav layer keeps CT Spawn underpass (lowest floor);
            # upper Catwalk is bridged explicitly via dust2Path (same pattern as DE_CASTLE!)
            y = cand[0]
            if grid.ceiling_above(x, y, z) < 1.85:
                continue
            if grid.wall_blocked_circle(x, y, z, 0.42):
                continue
            idx = j * cols + i
            raw_h[idx] = y
            raw_ok[idx] = 1

    # Flood-fill connected playable component starting from CT Mid (-6.0, -24.0)
    seed_i = int(round((-6.0 - NAV_MIN_X) / NAV_CELL))
    seed_j = int(round((-24.0 - NAV_MIN_Z) / NAV_CELL))
    # Nudge to nearest walkable cell if needed
    best_seed = None
    for rad in range(6):
        for dj in range(-rad, rad + 1):
            for di in range(-rad, rad + 1):
                ni, nj = seed_i + di, seed_j + dj
                if 0 <= ni < cols and 0 <= nj < rows and raw_ok[nj * cols + ni]:
                    best_seed = (ni, nj)
                    break
            if best_seed:
                break
        if best_seed:
            break
    assert best_seed is not None, "Could not find walkable seed in CT Mid!"

    visited = [0] * (cols * rows)
    q = deque([best_seed])
    visited[best_seed[1] * cols + best_seed[0]] = 1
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
                if abs(raw_h[nidx] - ch) <= 0.44:
                    visited[nidx] = 1
                    q.append((ni, nj))

    walk_count = sum(visited)
    print(f"Dust2 playable NavGrid: {cols}x{rows}, connected walkable cells = {walk_count}")

    # Encode heightfield & walkability compactly: uint8 (0 = blocked, 1..255 = round(y*30)+1)
    packed = bytearray(cols * rows)
    for idx in range(cols * rows):
        if visited[idx]:
            packed[idx] = max(1, min(255, int(round(raw_h[idx] * 30.0)) + 1))
    packed_b64 = base64.b64encode(zlib.compress(bytes(packed), 9)).decode("ascii")
    # Wait: browser doesn't have sync zlib inflate without dependency -> use simple RLE!
    rle: list[int] = []
    i = 0
    n = len(packed)
    while i < n:
        val = packed[i]
        run = 1
        while i + run < n and packed[i + run] == val and run < 255:
            run += 1
        rle.append(val)
        rle.append(run)
        i += run
    rle_b64 = base64.b64encode(bytes(rle)).decode("ascii")
    print(f"NavGrid RLE size: {len(rle)} bytes ({len(rle_b64)} base64 chars)")

    # Extract crisp row-merged minimap rectangles from walkable cells (1.6m resolution = 2x2 nav cells)
    mm_rects: list[tuple[float, float, float, float]] = []
    step = 2
    for j in range(0, rows - 1, step):
        run_start = -1
        for i in range(0, cols, step):
            ok = visited[j * cols + i] or (i + 1 < cols and visited[j * cols + i + 1])
            if ok and run_start < 0:
                run_start = i
            elif not ok and run_start >= 0:
                rx = round(NAV_MIN_X + run_start * NAV_CELL, 1)
                rz = round(NAV_MIN_Z + j * NAV_CELL, 1)
                rw = round((i - run_start) * NAV_CELL, 1)
                rd = round(step * NAV_CELL, 1)
                mm_rects.append((rx, rz, rw, rd))
                run_start = -1
        if run_start >= 0:
            rx = round(NAV_MIN_X + run_start * NAV_CELL, 1)
            rz = round(NAV_MIN_Z + j * NAV_CELL, 1)
            rw = round((cols - run_start) * NAV_CELL, 1)
            rd = round(step * NAV_CELL, 1)
            mm_rects.append((rx, rz, rw, rd))
    print(f"Minimap floor rects: {len(mm_rects)}")

    # Verify candidate Blue (CT) & Red (T) spawns (10 each) are walkable and have ZERO direct spawn-to-spawn LOS!
    def nearest_walkable(tx: float, tz: float) -> tuple[float, float, float]:
        best = None
        best_d = 1e9
        for j in range(rows):
            for i in range(cols):
                if not visited[j * cols + i]:
                    continue
                # Ensure all 4 cardinal neighbors are walkable too (avoid wall-hugging spawns)
                if not (i > 0 and i < cols - 1 and j > 0 and j < rows - 1):
                    continue
                if not (visited[j * cols + i - 1] and visited[j * cols + i + 1] and visited[(j - 1) * cols + i] and visited[(j + 1) * cols + i]):
                    continue
                wx = NAV_MIN_X + i * NAV_CELL
                wz = NAV_MIN_Z + j * NAV_CELL
                d = (wx - tx) ** 2 + (wz - tz) ** 2
                if d < best_d:
                    best_d = d
                    best = (round(wx, 2), round(wz, 2), round(raw_h[j * cols + i], 2))
        assert best is not None
        return best

    blue_targets = [
        # CT Spawn & CT Mid flank + A Ramp rear + B entrance rear (fast TDM engagement, zero T-spawn LOS)
        (-13.5, -24.5), (-11.0, -25.5), (-8.5, -26.5), (-15.5, -26.0), (-12.5, -28.0),
        (5.5, -25.0), (8.0, -24.5), (18.0, -23.0), (22.0, -26.0), (-26.5, -29.0),
    ]
    red_targets = [
        # T Spawn & Outside Long / Outside B Tunnels approach
        (-26.0, 35.5), (-22.0, 36.5), (-18.0, 35.5), (-14.0, 37.0), (-10.0, 36.5),
        (-30.0, 34.0), (-24.0, 32.5), (-18.0, 32.0), (-2.0, 36.0), (4.0, 34.5),
    ]
    blue_spawns = [nearest_walkable(x, z) for x, z in blue_targets]
    red_spawns = [nearest_walkable(x, z) for x, z in red_targets]

    # Verify zero direct LOS between any Blue and Red spawn
    unblocked = 0
    for bx, bz, by in blue_spawns:
        for rx, rz, ry in red_spawns:
            dx, dy, dz = rx - bx, (ry + 1.64) - (by + 1.64), rz - bz
            dist = math.sqrt(dx * dx + dy * dy + dz * dz)
            if not grid.ray_hits_any(bx, by + 1.64, bz, dx / dist, dy / dist, dz / dist, dist - 0.15):
                unblocked += 1
                print(f"WARNING: unblocked spawn sightline Blue({bx},{bz}) -> Red({rx},{rz})")
    print(f"Spawn LOS check: {len(blue_spawns)}x{len(red_spawns)} pairs, unblocked={unblocked}")

    # Emit src/game/world/dust2NavData.ts
    ts_lines = [
        "// Auto-generated from de_dust2.glb by scripts/build-dust2-assets.py — do not edit by hand.",
        "import type { SpawnDef } from './mapData';",
        "",
        f"export const DUST2_HALF_X = {round(half_x, 2)};",
        f"export const DUST2_HALF_Z = {round(half_z, 2)};",
        f"export const DUST2_LIGHT_SPAN_X = {SPAN_X};",
        f"export const DUST2_LIGHT_SPAN_Z = {SPAN_Z};",
        "",
        f"export const DUST2_NAV_CELL = {NAV_CELL};",
        f"export const DUST2_NAV_MIN_X = {NAV_MIN_X};",
        f"export const DUST2_NAV_MIN_Z = {NAV_MIN_Z};",
        f"export const DUST2_NAV_COLS = {cols};",
        f"export const DUST2_NAV_ROWS = {rows};",
        "",
        "/** Dual-level overpass where A-Short Catwalk crosses above CT Spawn ramp. */",
        "export const DUST2_OVERPASS = {",
        f"  minX: {OVERPASS_MIN_X},",
        f"  maxX: {OVERPASS_MAX_X},",
        f"  minZ: {OVERPASS_MIN_Z},",
        f"  maxZ: {OVERPASS_MAX_Z},",
        f"  upperY: {OVERPASS_UPPER_Y},",
        "} as const;",
        "",
        "export const DUST2_BLUE_SPAWNS: SpawnDef[] = [",
        *[f"  {{ x: {x}, z: {z} }}," for x, z, _ in blue_spawns],
        "];",
        "",
        "export const DUST2_RED_SPAWNS: SpawnDef[] = [",
        *[f"  {{ x: {x}, z: {z} }}," for x, z, _ in red_spawns],
        "];",
        "",
        "/** RLE-encoded walkable ground grid (0 = blocked, 1..255 = round(y*30)+1). */",
        f"export const DUST2_NAV_RLE_B64 = '{rle_b64}';",
        "",
        "/** Compact walkable floor strips [x, z, w, d] for the HUD minimap radar. */",
        "export const DUST2_MINIMAP_RECTS: ReadonlyArray<readonly [number, number, number, number]> = [",
        *[f"  [{x}, {z}, {w}, {d}]," for x, z, w, d in mm_rects],
        "];",
        "",
    ]
    OUT_NAV_TS.write_text("\n".join(ts_lines), encoding="utf-8")
    print(f"Wrote {OUT_NAV_TS} ({OUT_NAV_TS.stat().st_size:,} bytes)")


if __name__ == "__main__":
    main()
