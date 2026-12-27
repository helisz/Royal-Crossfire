#!/usr/bin/env python3
"""Royal Crossfire — Ligne Claire hand-painted GLB texture repaint pipeline.

Stage 1 (this script): repaint embedded base-colour maps with flat gouache
ramps, ink contours, hatched shadows, seamless paper grain, hero passes for the
knight armor and SMG atlases, and large-scale painted wash for tiling maps.
Stage 2: scripts/finalize-glb-textures.py strips unused normal/ORM maps,
normalises image names to T_<Asset>_BaseColor and re-packs the GLBs.

Usage:
  python3 scripts/repaint-textures.py [--backup-dir /tmp/rc-glb-original]
"""
from __future__ import annotations

import argparse
import io
import json
import shutil
import struct
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
INK = np.array([0x2B, 0x24, 0x1E], dtype=np.float32) / 255.0
TEXTURE_INK = np.array([0x46, 0x38, 0x2B], dtype=np.float32) / 255.0


def hex_rgb(hex_color: str) -> np.ndarray:
    return np.array([int(hex_color[i : i + 2], 16) for i in (1, 3, 5)], dtype=np.float32) / 255.0


def luma(rgb: np.ndarray) -> np.ndarray:
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def gaussian(arr: np.ndarray, radius: float) -> np.ndarray:
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="RGB")
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32) / 255.0


def median_blend(arr: np.ndarray, mix: float, size: int = 3) -> np.ndarray:
    if mix <= 0:
        return arr
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="RGB")
    med = np.asarray(img.filter(ImageFilter.MedianFilter(size=size)), dtype=np.float32) / 255.0
    return arr * (1 - mix) + med * mix


def sobel(lum: np.ndarray):
    p = np.pad(lum, 1, mode="edge")
    gx = ((p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])) / 8.0
    gy = ((p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])) / 8.0
    return gx, gy


def edge_ink(lum: np.ndarray, percentile: float, strength: float) -> np.ndarray:
    gx, gy = sobel(lum)
    mag = np.hypot(gx, gy)
    thr = np.percentile(mag, percentile)
    denom = max(1e-5, np.percentile(mag, 99.5) - thr)
    return np.clip((mag - thr) / denom, 0, 1) * strength


def tile_noise(h: int, w: int, cells: int, rng: np.random.Generator) -> np.ndarray:
    grid = rng.uniform(-1, 1, size=(cells, cells)).astype(np.float32)
    ys = np.linspace(0, cells, h, endpoint=False, dtype=np.float32)
    xs = np.linspace(0, cells, w, endpoint=False, dtype=np.float32)
    y0 = np.floor(ys).astype(int) % cells
    x0 = np.floor(xs).astype(int) % cells
    y1 = (y0 + 1) % cells
    x1 = (x0 + 1) % cells
    fy = (ys - np.floor(ys))[:, None]
    fx = (xs - np.floor(xs))[None, :]
    fy = fy * fy * (3 - 2 * fy)
    fx = fx * fx * (3 - 2 * fx)
    a = grid[y0][:, x0]
    b = grid[y0][:, x1]
    c = grid[y1][:, x0]
    d = grid[y1][:, x1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def ramp_map(lum: np.ndarray, stops) -> np.ndarray:
    pts = [(p, hex_rgb(h)) for p, h in stops]
    out = np.broadcast_to(pts[0][1], lum.shape + (3,)).copy()
    for i in range(len(pts) - 1):
        p0, c0 = pts[i]
        p1, c1 = pts[i + 1]
        t = np.clip((lum - p0) / max(1e-5, p1 - p0), 0, 1)[..., None]
        out = np.where((lum >= p0)[..., None], c0 + (c1 - c0) * t, out)
    return out


def posterize_flat(rgb: np.ndarray, bands: int, mix: float) -> np.ndarray:
    if mix <= 0:
        return rgb
    lum = luma(rgb)
    lv = max(2, bands - 1)
    q = np.round(np.clip(lum, 0, 1) * lv) / lv
    flat = np.clip(rgb * ((q + 0.035) / (lum + 0.035))[..., None], 0, 1)
    return rgb * (1 - mix) + flat * mix


def hatch(h: int, w: int, shadow: np.ndarray, spacing: int, thickness: float, angle: int, rng) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    coord = xx + yy if angle == 1 else (xx - yy if angle == 2 else xx)
    wobble = tile_noise(h, w, max(8, w // 64), rng) * 3.0
    lines = (((coord + wobble * 6.0) % spacing) < thickness).astype(np.float32)
    breakup = tile_noise(h, w, max(24, w // 24), rng)
    return lines * np.clip(0.62 + breakup * 0.7, 0.25, 1.0) * shadow


def hsv_parts(rgb: np.ndarray):
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    mx = np.max(rgb, axis=-1)
    mn = np.min(rgb, axis=-1)
    delta = mx - mn
    sat = np.where(mx > 1e-5, delta / (mx + 1e-5), 0)
    hue = np.zeros_like(mx)
    m = delta > 1e-4
    with np.errstate(divide="ignore", invalid="ignore"):
        rdom = (mx == r) & m
        gdom = (mx == g) & m & ~rdom
        bdom = m & ~rdom & ~gdom
        hue[rdom] = ((((g - b) / delta) % 6) * 60)[rdom]
        hue[gdom] = (((b - r) / delta + 2) * 60)[gdom]
        hue[bdom] = (((r - g) / delta + 4) * 60)[bdom]
    hue = np.where(hue < 0, hue + 360, hue)
    return hue, sat, mx


def norm_lum(lum: np.ndarray, mask: np.ndarray, lo_pct: float = 6, hi_pct: float = 92) -> np.ndarray:
    vals = lum[mask]
    if vals.size < 16:
        return lum
    lo, hi = np.percentile(vals, [lo_pct, hi_pct])
    return np.clip((lum - lo) / max(1e-4, hi - lo), 0, 1)


class Preset:
    def __init__(
        self,
        *,
        sat=0.8,
        tint=(1.04, 0.99, 0.92),
        lift=(0.03, 0.025, 0.015),
        contrast=1.0,
        gamma=1.0,
        bands=4,
        flat_mix=0.42,
        edge_pct=84,
        ink=0.55,
        ink_radius=1.2,
        ink_hex="#2B241E",
        crevice=0.55,
        hatch_s=0.12,
        hatch2_s=0.06,
        grain=0.035,
        macro=0.0,
        ramp=None,
        keep_color=True,
        angle=1,
    ):
        self.sat = sat
        self.tint = np.array(tint, dtype=np.float32)
        self.lift = np.array(lift, dtype=np.float32)
        self.contrast = contrast
        self.gamma = gamma
        self.bands = bands
        self.flat_mix = flat_mix
        self.edge_pct = edge_pct
        self.ink = ink
        self.ink_radius = ink_radius
        self.ink_color = hex_rgb(ink_hex)
        self.crevice = crevice
        self.hatch_s = hatch_s
        self.hatch2_s = hatch2_s
        self.grain = grain
        self.macro = macro
        self.ramp = ramp
        self.keep_color = keep_color
        self.angle = angle

    def repaint(self, arr: np.ndarray, seed: int) -> np.ndarray:
        rng = np.random.default_rng(seed)
        h, w, _ = arr.shape
        lum = luma(arr)
        bl = luma(gaussian(arr, self.ink_radius))

        if self.ramp is not None:
            base = ramp_map(lum, self.ramp)
            if self.keep_color:
                base = base * 0.86 + arr * 0.14
        else:
            grey = lum[..., None]
            base = np.clip((grey + (arr - grey) * self.sat) * self.tint + self.lift, 0, 1)

        base = np.clip((base - 0.5) * self.contrast + 0.5, 0, 1)
        if self.gamma != 1.0:
            base = np.clip(base, 0, 1) ** self.gamma

        # Ink contours: local edges plus authored mortar/crevice lines.
        gx, gy = sobel(bl)
        mag = np.hypot(gx, gy)
        thr = np.percentile(mag, self.edge_pct)
        denom = max(1e-5, np.percentile(mag, 99.5) - thr)
        edge = np.clip((mag - thr) / denom, 0, 1)
        crev = np.clip((bl - lum - 0.012) * 9.0, 0, 1)
        ink_mask = np.clip(np.maximum(edge * 1.35, crev * self.crevice * 1.2), 0, 1)

        out = posterize_flat(base, self.bands, self.flat_mix)
        lum2 = luma(out)
        med = float(np.median(lum2))
        shadow = np.clip((med * 0.98 - lum2) / 0.38, 0, 1)
        shadow *= np.clip(0.7 + tile_noise(h, w, max(16, w // 40), rng) * 0.35, 0.25, 1.0)
        if self.hatch_s > 0:
            spacing = max(5, int(round(min(h, w) / 112)))
            lines = hatch(h, w, shadow, spacing, max(1.0, spacing * 0.24), self.angle, rng)
            out = out * (1 - lines[..., None] * self.hatch_s) + self.ink_color * lines[..., None] * self.hatch_s
        if self.hatch2_s > 0:
            spacing2 = max(4, int(round(min(h, w) / 148)))
            deep = np.clip((shadow - 0.45) / 0.55, 0, 1)
            lines2 = hatch(h, w, deep, spacing2, max(1.0, spacing2 * 0.22), -self.angle if self.angle else 2, rng)
            out = out * (1 - lines2[..., None] * self.hatch2_s) + self.ink_color * lines2[..., None] * self.hatch2_s

        # Large painted wash breaks up tiling repetition on walls/roofs.
        if self.macro > 0:
            wash = tile_noise(h, w, 4, rng) * self.macro
            warmth = tile_noise(h, w, 3, rng) * self.macro * 0.35
            tint = np.stack([warmth, warmth * 0.55, -warmth * 0.5], axis=-1) * 0.05
            out = np.clip(out * (1 + wash[..., None]) + tint, 0, 1)

        if self.grain > 0:
            low = tile_noise(h, w, max(24, w // 36), rng)
            fine = tile_noise(h, w, max(96, w // 10), rng)
            fibre = tile_noise(h, w, max(160, w // 5), rng) * 0.35
            g = (low * 0.55 + fine * 0.32 + fibre * 0.2) * self.grain
            out = np.clip(out * (1 + g[..., None]), 0, 1)

        dry = np.clip(0.78 + tile_noise(h, w, max(64, w // 12), rng) * 0.28, 0.45, 1.0)
        a = np.clip(ink_mask * self.ink * dry, 0, 0.94)
        out = out * (1 - a[..., None]) + self.ink_color * a[..., None]
        return np.clip(out, 0, 1)


# ---------------------------------------------------------------------------
# Hero atlas passes: armour knight & SMG — classify material islands by hue
# and repaint each as clean flat gouache shapes with minimal noise.
# ---------------------------------------------------------------------------


def hero_finish(base: np.ndarray, lum_smooth: np.ndarray, seed: int, *, ink_strength: float, grain: float, hatch_s: float) -> np.ndarray:
    rng = np.random.default_rng(seed)
    h, w, _ = base.shape
    ink = edge_ink(lum_smooth, 84, ink_strength)
    lum = luma(base)
    shadow = np.clip((float(np.median(lum)) * 0.96 - lum) / 0.32, 0, 1)
    if hatch_s > 0:
        spacing = max(5, int(round(min(h, w) / 120)))
        lines = hatch(h, w, shadow, spacing, max(1.0, spacing * 0.2), 1, rng)
        base = base * (1 - lines[..., None] * hatch_s) + INK * lines[..., None] * hatch_s
    if grain > 0:
        g = (tile_noise(h, w, max(24, w // 40), rng) * 0.5 + tile_noise(h, w, max(96, w // 12), rng) * 0.4 + tile_noise(h, w, max(160, w // 5), rng) * 0.25) * grain
        base = np.clip(base * (1 + g[..., None]), 0, 1)
    dry = np.clip(0.8 + tile_noise(h, w, max(64, w // 12), rng) * 0.25, 0.5, 1.0)
    a = np.clip(ink * dry, 0, 0.9)
    return np.clip(base * (1 - a[..., None]) + INK * a[..., None], 0, 1)


def repaint_armor(arr: np.ndarray, seed: int) -> np.ndarray:
    """Hand-painted knight pass: flat blue heraldry, crisp cream lion, clean steel, muted leather."""
    smooth = median_blend(arr, 0.6)
    lum = luma(smooth)
    hue, sat, val = hsv_parts(smooth)
    cloth = (hue >= 180) & (hue <= 285) & (sat > 0.16) & (val > 0.07)
    pale_cloth = cloth & (sat < 0.26) & (lum > 0.42)
    cloth_only = cloth & ~pale_cloth
    leather = (~cloth) & ((hue < 26) | (hue > 332)) & (sat > 0.22) & (val > 0.07)
    brass = (~cloth) & (~leather) & (hue >= 26) & (hue <= 72) & (sat > 0.2) & (val > 0.1)
    metal = ~cloth & ~leather & ~brass

    n_cloth = norm_lum(lum, cloth_only)
    n_pale = norm_lum(lum, pale_cloth, 8, 95)
    n_leather = norm_lum(lum, leather)
    n_brass = norm_lum(lum, brass)
    n_metal = norm_lum(lum, metal)

    blue = posterize_flat(
        ramp_map(n_cloth, [(0.0, "#223C5A"), (0.24, "#2D4E75"), (0.5, "#3B608C"), (0.72, "#557BA8"), (0.9, "#86A4C2"), (1.0, "#C5D4E0")]),
        3,
        0.62,
    )
    pale = posterize_flat(
        ramp_map(n_pale, [(0.0, "#B4A184"), (0.35, "#D6BE96"), (0.62, "#EFE5CE"), (1.0, "#F8F1DF")]),
        3,
        0.6,
    )
    leather_col = posterize_flat(
        ramp_map(n_leather, [(0.0, "#3A201A"), (0.35, "#5A2A22"), (0.62, "#77352B"), (0.85, "#934936"), (1.0, "#B3664D")]),
        3,
        0.65,
    )
    brass_col = posterize_flat(
        ramp_map(n_brass, [(0.0, "#45341D"), (0.32, "#6F552C"), (0.58, "#8C6C38"), (0.82, "#B89455"), (1.0, "#DFBD7C")]),
        3,
        0.65,
    )
    metal_col = posterize_flat(
        ramp_map(n_metal, [(0.0, "#485157"), (0.26, "#727E86"), (0.5, "#99A1A0"), (0.74, "#C1BDA9"), (0.92, "#DED3B8"), (1.0, "#EFE6D0")]),
        4,
        0.62,
    )

    out = metal_col
    out = np.where(brass[..., None], brass_col, out)
    out = np.where(leather[..., None], leather_col, out)
    out = np.where(cloth_only[..., None], blue, out)
    out = np.where(pale_cloth[..., None], pale, out)

    # crisp ink rim around the pale heraldry so the lion reads from range
    pm = pale_cloth.astype(np.float32)
    pb = np.asarray(Image.fromarray((pm * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0
    pe = np.clip((pm - pb) * 8.0, 0, 1) * 0.6
    out = out * (1 - pe[..., None]) + INK * pe[..., None]

    return hero_finish(out, lum, seed, ink_strength=0.58, grain=0.008, hatch_s=0.025)


def repaint_smg(arr: np.ndarray, seed: int) -> np.ndarray:
    """Steampunk SMG atlases: walnut stock, warm brass, cool steel, restrained ink."""
    smooth = median_blend(arr, 0.5)
    lum = luma(smooth)
    hue, sat, val = hsv_parts(smooth)
    warm = ((hue < 42) | (hue > 338)) & (sat > 0.2) & (val > 0.08)
    brass = (~warm) & (hue >= 30) & (hue <= 74) & (sat > 0.18) & (val > 0.1)
    steel = ~warm & ~brass
    n_warm = norm_lum(lum, warm)
    n_brass = norm_lum(lum, brass)
    n_steel = norm_lum(lum, steel)
    walnut = posterize_flat(
        ramp_map(n_warm, [(0.0, "#4E3320"), (0.26, "#6A4528"), (0.5, "#885731"), (0.72, "#A67242"), (0.9, "#C59460"), (1.0, "#DDB07B")]),
        3,
        0.62,
    )
    brass_col = posterize_flat(
        ramp_map(n_brass, [(0.0, "#4A3820"), (0.3, "#755A2E"), (0.56, "#96733C"), (0.8, "#B89455"), (1.0, "#E2C184")]),
        3,
        0.62,
    )
    steel_col = posterize_flat(
        ramp_map(n_steel, [(0.0, "#333A3F"), (0.26, "#566269"), (0.5, "#7D898B"), (0.72, "#A7ACA4"), (0.9, "#CFC7B2"), (1.0, "#E7DEC8")]),
        4,
        0.64,
    )
    out = np.where(warm[..., None], walnut, np.where(brass[..., None], brass_col, steel_col))
    return hero_finish(out, lum, seed, ink_strength=0.46, grain=0.006, hatch_s=0.02)


def repaint_fp_arms(arr: np.ndarray, seed: int) -> np.ndarray:
    smooth = median_blend(arr, 0.45)
    lum = luma(smooth)
    hue, sat, val = hsv_parts(smooth)
    blue = (hue >= 180) & (hue <= 285) & (sat > 0.16) & (val > 0.07)
    pale = blue & (sat < 0.26) & (lum > 0.42)
    blue_only = blue & ~pale
    metal = ~blue
    blue_col = posterize_flat(ramp_map(norm_lum(lum, blue_only), [(0.0, "#223C5A"), (0.25, "#2D4E75"), (0.5, "#3B608C"), (0.75, "#567CA9"), (1.0, "#B8CBDB")]), 3, 0.62)
    pale_col = posterize_flat(ramp_map(norm_lum(lum, pale), [(0.0, "#B4A184"), (0.4, "#D6BE96"), (0.68, "#EFE5CE"), (1.0, "#F8F1DF")]), 3, 0.6)
    metal_col = posterize_flat(ramp_map(norm_lum(lum, metal), [(0.0, "#485157"), (0.28, "#727E86"), (0.54, "#99A1A0"), (0.78, "#C1BDA9"), (1.0, "#EFE6D0")]), 4, 0.6)
    out = np.where(blue[..., None], blue_col, metal_col)
    out = np.where(pale[..., None], pale_col, out)
    return hero_finish(out, lum, seed, ink_strength=0.52, grain=0.008, hatch_s=0.025)


# ---------------------------------------------------------------------------
# Material presets (castle tiling/props + light generic atlases)
# ---------------------------------------------------------------------------

SANDSTONE = [(0.0, "#5E5142"), (0.25, "#8A7A63"), (0.5, "#B7A17E"), (0.72, "#D6BE96"), (0.88, "#EFE5CE"), (1.0, "#F7EFD9")]
STONE_DARK = [(0.0, "#34383B"), (0.28, "#545D63"), (0.55, "#727C84"), (0.8, "#9DA39F"), (1.0, "#BFB59F")]
ROOF = [(0.0, "#4A2B24"), (0.28, "#6B342B"), (0.52, "#934A39"), (0.76, "#B76C50"), (1.0, "#D69B73")]
WOOD = [(0.0, "#3A2417"), (0.3, "#5E3A23"), (0.55, "#875631"), (0.78, "#B27E4A"), (1.0, "#CDA069")]
IRON = [(0.0, "#2F3338"), (0.3, "#4D555C"), (0.56, "#6F7C88"), (0.8, "#9CA3A5"), (1.0, "#C7C2B2")]
COBBLE = [(0.0, "#574E44"), (0.26, "#807264"), (0.48, "#A69680"), (0.68, "#CDB894"), (0.86, "#E9D9BB"), (1.0, "#F4EAD5")]
DIRT = [(0.0, "#3F3428"), (0.35, "#6E5C45"), (0.65, "#9A8365"), (0.85, "#C4AD87"), (1.0, "#DDCBA8")]
GRASS = [(0.0, "#25301F"), (0.35, "#44553A"), (0.62, "#6B7B50"), (0.82, "#9AAA72"), (1.0, "#C9CE9A")]
STRAW = [(0.0, "#55401B"), (0.32, "#8B6B2D"), (0.6, "#BE9A48"), (0.84, "#DCC072"), (1.0, "#F0DDA0")]
FOLIAGE = [(0.0, "#152016"), (0.34, "#2C3D25"), (0.6, "#4B5E37"), (0.82, "#748450"), (1.0, "#A2AA6B")]

PRESETS = {
    "stone_wall_base": Preset(ramp=SANDSTONE, flat_mix=0.46, edge_pct=82, ink=0.46, ink_hex="#493B2D", crevice=0.58, hatch_s=0.07, hatch2_s=0.03, grain=0.036, macro=0.075, keep_color=False),
    "stone_trim_base": Preset(ramp=[(0.0, "#5A4B38"), (0.28, "#8D7A5C"), (0.58, "#C7AF84"), (0.82, "#E7D6B2"), (1.0, "#F6EDD8")], flat_mix=0.46, edge_pct=82, ink=0.42, ink_hex="#4A3C2E", crevice=0.55, hatch_s=0.06, hatch2_s=0.03, grain=0.036, macro=0.05),
    "stone_dark_base": Preset(ramp=STONE_DARK, flat_mix=0.46, edge_pct=82, ink=0.48, ink_hex="#3B3632", crevice=0.58, hatch_s=0.07, hatch2_s=0.035, grain=0.032, macro=0.06, keep_color=False),
    "cobble_base": Preset(ramp=COBBLE, flat_mix=0.48, edge_pct=78, ink=0.52, ink_hex="#4A3D31", crevice=0.64, hatch_s=0.08, hatch2_s=0.04, grain=0.04, macro=0.09, keep_color=False),
    "roof_shingles_base": Preset(ramp=ROOF, flat_mix=0.46, edge_pct=80, ink=0.5, ink_hex="#49332B", crevice=0.62, hatch_s=0.09, hatch2_s=0.04, grain=0.034, macro=0.08, keep_color=False),
    "wood_planks_base": Preset(ramp=WOOD, flat_mix=0.46, edge_pct=82, ink=0.52, ink_hex="#433020", crevice=0.62, hatch_s=0.08, hatch2_s=0.035, grain=0.036, macro=0.07, keep_color=False),
    "wood_crate_base": Preset(ramp=WOOD, flat_mix=0.46, edge_pct=80, ink=0.6, ink_hex="#3B2A1D", crevice=0.68, hatch_s=0.1, hatch2_s=0.05, grain=0.036, macro=0.05, keep_color=False),
    "iron_base": Preset(ramp=IRON, flat_mix=0.46, edge_pct=82, ink=0.54, ink_hex="#333940", crevice=0.58, hatch_s=0.08, hatch2_s=0.04, grain=0.032, macro=0.045, keep_color=False),
    "dirt_base": Preset(ramp=DIRT, flat_mix=0.4, edge_pct=88, ink=0.3, ink_hex="#4A3D2D", crevice=0.35, hatch_s=0.06, hatch2_s=0.025, grain=0.045, macro=0.08),
    "grass_base": Preset(ramp=GRASS, flat_mix=0.4, edge_pct=88, ink=0.26, ink_hex="#2E3B27", crevice=0.25, hatch_s=0.07, hatch2_s=0.025, grain=0.045, macro=0.08),
    "straw_base": Preset(ramp=STRAW, flat_mix=0.42, edge_pct=86, ink=0.36, ink_hex="#4D3D23", crevice=0.35, hatch_s=0.08, hatch2_s=0.03, grain=0.04, macro=0.05),
    "foliage_base": Preset(ramp=FOLIAGE, flat_mix=0.4, edge_pct=88, ink=0.3, ink_hex="#24301F", crevice=0.28, hatch_s=0.06, hatch2_s=0.03, grain=0.032, macro=0.07),
    "foliage_dark_base": Preset(ramp=[(0.0, "#141F15"), (0.35, "#253625"), (0.65, "#3C4E30"), (0.85, "#586A40"), (1.0, "#7A8452")], flat_mix=0.4, edge_pct=88, ink=0.32, ink_hex="#1E2A1D", crevice=0.28, hatch_s=0.06, hatch2_s=0.03, grain=0.032, macro=0.06),
    "foliage_light_base": Preset(ramp=[(0.0, "#2A3A22"), (0.35, "#455A30"), (0.62, "#657A41"), (0.84, "#899B5A"), (1.0, "#B3BC7D")], flat_mix=0.4, edge_pct=88, ink=0.3, ink_hex="#2A3522", crevice=0.28, hatch_s=0.06, hatch2_s=0.03, grain=0.032, macro=0.06),
    "rose_window_base": Preset(sat=1.2, tint=(1.03, 1.0, 0.96), lift=(0.02, 0.02, 0.02), contrast=1.06, flat_mix=0.5, bands=5, edge_pct=68, ink=0.86, ink_hex="#2B241E", ink_radius=1.0, crevice=0.85, hatch_s=0.03, hatch2_s=0.01, grain=0.02),
    "stained_glass_base": Preset(sat=1.2, tint=(1.03, 1.0, 0.96), lift=(0.02, 0.02, 0.02), contrast=1.06, flat_mix=0.5, bands=5, edge_pct=68, ink=0.86, ink_hex="#2B241E", ink_radius=1.0, crevice=0.85, hatch_s=0.03, hatch2_s=0.01, grain=0.02),
    "armor_base": Preset(ramp=None),
    "bake_base": Preset(ramp=None),
    "pistol_base": Preset(sat=1.02, tint=(1.04, 1.0, 0.94), lift=(0.02, 0.018, 0.012), contrast=1.05, bands=5, flat_mix=0.44, edge_pct=78, ink=0.52, ink_hex="#2B241E", ink_radius=1.0, crevice=0.45, hatch_s=0.06, hatch2_s=0.03, grain=0.02, macro=0.02),
    "sniper_base": Preset(sat=1.02, tint=(1.04, 1.0, 0.94), lift=(0.02, 0.018, 0.012), contrast=1.05, bands=5, flat_mix=0.44, edge_pct=78, ink=0.52, ink_hex="#2B241E", ink_radius=1.0, crevice=0.45, hatch_s=0.06, hatch2_s=0.03, grain=0.02, macro=0.02),
    "shotgun_base": Preset(sat=1.02, tint=(1.04, 1.0, 0.94), lift=(0.02, 0.018, 0.012), contrast=1.05, bands=5, flat_mix=0.44, edge_pct=78, ink=0.52, ink_hex="#2B241E", ink_radius=1.0, crevice=0.45, hatch_s=0.06, hatch2_s=0.03, grain=0.02, macro=0.02),
    "lmg_base": Preset(sat=1.02, tint=(1.04, 1.0, 0.94), lift=(0.02, 0.018, 0.012), contrast=1.05, bands=5, flat_mix=0.44, edge_pct=78, ink=0.52, ink_hex="#2B241E", ink_radius=1.0, crevice=0.45, hatch_s=0.06, hatch2_s=0.03, grain=0.02, macro=0.02),
    "fp_arms_knight_blue": Preset(ramp=None),
    "fp_arms_knight_red": Preset(ramp=None),
}


NAME_ALIASES = {
    "T_DeCastle_Dirt_BaseColor": "dirt_base",
    "T_DeCastle_FoliageDark_BaseColor": "foliage_dark_base",
    "T_DeCastle_FoliageLight_BaseColor": "foliage_light_base",
    "T_DeCastle_Foliage_BaseColor": "foliage_base",
    "T_DeCastle_Grass_BaseColor": "grass_base",
    "T_DeCastle_Cobble_BaseColor": "cobble_base",
    "T_DeCastle_Iron_BaseColor": "iron_base",
    "T_DeCastle_RoofShingles_BaseColor": "roof_shingles_base",
    "T_DeCastle_RoseWindow_BaseColor": "rose_window_base",
    "T_DeCastle_StainedGlass_BaseColor": "stained_glass_base",
    "T_DeCastle_StoneDark_BaseColor": "stone_dark_base",
    "T_DeCastle_StoneTrim_BaseColor": "stone_trim_base",
    "T_DeCastle_StoneWall_BaseColor": "stone_wall_base",
    "T_DeCastle_Straw_BaseColor": "straw_base",
    "T_DeCastle_WoodCrate_BaseColor": "wood_crate_base",
    "T_DeCastle_WoodPlanks_BaseColor": "wood_planks_base",
    "T_Armor_BaseColor": "armor_base",
    "T_Pistol_BaseColor": "pistol_base",
    "T_Rattler_BaseColor": "bake_base",
    "T_Sniper_BaseColor": "sniper_base",
    "T_Shotgun_BaseColor": "shotgun_base",
    "T_Lmg_BaseColor": "lmg_base",
}


def preset_for(name: str) -> Preset:
    name = NAME_ALIASES.get(name, name)
    if name in PRESETS:
        return PRESETS[name]
    for key, preset in PRESETS.items():
        base = key[:-5] if key.endswith("_base") else key
        if name == base or name.startswith(base):
            return preset
    return PRESETS["stone_wall_base"]


def paint_image(name: str, rgb: np.ndarray, seed: int, mobile: bool) -> np.ndarray:
    name = NAME_ALIASES.get(name, name)
    low = name.lower()
    if "armor" in low:
        return repaint_armor(rgb, seed)
    if "bake_base" in low or low.startswith("smg"):
        return repaint_smg(rgb, seed)
    if "fp_arms" in low:
        return repaint_fp_arms(rgb, seed)
    return preset_for(name).repaint(rgb, seed)


# ---------------------------------------------------------------------------
# GLB pack/unpack
# ---------------------------------------------------------------------------


def read_glb(path: Path):
    data = path.read_bytes()
    magic, version, length = struct.unpack_from("<4sII", data, 0)
    assert magic == b"glTF" and version == 2
    offset = 12
    chunks = []
    while offset < length:
        clen, ctype = struct.unpack_from("<I4s", data, offset)
        offset += 8
        chunks.append((ctype, data[offset : offset + clen]))
        offset += clen
    j = json.loads(chunks[0][1].decode("utf-8"))
    binary = next((c[1] for c in chunks if c[0] == b"BIN\x00"), b"")
    return j, binary


def write_glb(path: Path, j: dict, binary: bytes) -> None:
    while len(binary) % 4:
        binary += b"\x00"
    j["buffers"][0]["byteLength"] = len(binary)
    jb = json.dumps(j, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    while len(jb) % 4:
        jb += b" "
    total = 12 + 8 + len(jb) + 8 + len(binary)
    out = bytearray(struct.pack("<4sII", b"glTF", 2, total))
    out += struct.pack("<I4s", len(jb), b"JSON") + jb
    out += struct.pack("<I4s", len(binary), b"BIN\x00") + binary
    path.write_bytes(bytes(out))


def repaint_glb(path: Path, mobile: bool, backup_dir: Path | None, mobile_max_tex: int = 512) -> None:
    if backup_dir:
        dest = backup_dir / path.relative_to(ROOT)
        if not dest.exists():
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, dest)
    j, binary = read_glb(path)
    images = j.get("images", [])
    views = j.get("bufferViews", [])
    replaced = {}
    for idx, im in enumerate(images):
        name = im.get("name", f"image{idx}")
        if "normal" in name.lower() or "orm" in name.lower():
            continue
        bv_idx = im.get("bufferView")
        if bv_idx is None:
            continue
        bv = views[bv_idx]
        start = bv.get("byteOffset", 0)
        raw = binary[start : start + bv["byteLength"]]
        try:
            img = Image.open(io.BytesIO(raw))
        except Exception:
            continue
        alpha = img.mode == "RGBA" and int(np.asarray(img)[..., 3].min()) < 250
        rgb = np.asarray(img.convert("RGB"), dtype=np.float32) / 255.0
        seed = 1337 + sum(ord(c) * (i + 1) for i, c in enumerate(name)) + (77 if mobile else 0)
        out = paint_image(name, rgb, seed, mobile)
        out_img = Image.fromarray(np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8), mode="RGB")
        # Mobile castle tiling maps: downsample large textures to the mobile budget.
        if mobile and "castle" in path.name and max(out_img.size) > mobile_max_tex:
            scale = mobile_max_tex / max(out_img.size)
            out_img = out_img.resize((max(1, round(out_img.width * scale)), max(1, round(out_img.height * scale))), Image.LANCZOS)
        if alpha:
            out_img.putalpha(img.getchannel("A"))
        buf = io.BytesIO()
        out_img.save(buf, format="WEBP", quality=(82 if mobile else 88), method=4)
        data = buf.getvalue()
        im["mimeType"] = "image/webp"
        replaced[bv_idx] = data
        print(f"  {path.name}:{name} {img.size[0]}x{img.size[1]} -> {out_img.size[0]}x{out_img.size[1]} {len(raw)//1024}KB->{len(data)//1024}KB")

    if not replaced:
        return
    new_bin = bytearray()
    for bv_idx, bv in enumerate(views):
        while len(new_bin) % 4:
            new_bin.append(0)
        start = bv.get("byteOffset", 0)
        data = replaced.get(bv_idx, binary[start : start + bv["byteLength"]])
        bv["byteOffset"] = len(new_bin)
        bv["byteLength"] = len(data)
        new_bin += data
    write_glb(path, j, bytes(new_bin))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--backup-dir", type=Path, default=None)
    args = ap.parse_args()
    targets = [
        (ROOT / "public/maps/de_castle.glb", False),
        (ROOT / "public/maps/de_castle_mobile.glb", True),
        (ROOT / "src/assets/models/armor_castle.glb", False),
        (ROOT / "src/assets/models/armor_castle_hi.glb", False),
    ]
    for w in ("pistol", "smg", "sniper", "shotgun", "lmg"):
        targets.append((ROOT / f"src/assets/models/weapons/{w}_castle.glb", False))
    for path, mobile in targets:
        print(f"Repainting {path.relative_to(ROOT)}")
        repaint_glb(path, mobile, args.backup_dir)


if __name__ == "__main__":
    main()
