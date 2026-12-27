#!/usr/bin/env python3
"""Royal Crossfire — Ligne Claire hand-painted GLB texture repaint pipeline.

Repaints embedded base-colour textures (flat gouache palette, ink contours,
hatched shadows, seamless paper grain) and re-packs them into the GLB files,
keeping glTF indices/layout unchanged. Normal/ORM maps are left untouched.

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


def luma(rgb: np.ndarray) -> np.ndarray:
    return rgb[..., 0] * 0.299 + rgb[..., 1] * 0.587 + rgb[..., 2] * 0.114


def gaussian(arr: np.ndarray, radius: float) -> np.ndarray:
    img = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), mode="RGB")
    return np.asarray(img.filter(ImageFilter.GaussianBlur(radius)), dtype=np.float32) / 255.0


def sobel(lum: np.ndarray):
    p = np.pad(lum, 1, mode="edge")
    gx = ((p[:-2, 2:] + 2 * p[1:-1, 2:] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[1:-1, :-2] + p[2:, :-2])) / 8.0
    gy = ((p[2:, :-2] + 2 * p[2:, 1:-1] + p[2:, 2:]) - (p[:-2, :-2] + 2 * p[:-2, 1:-1] + p[:-2, 2:])) / 8.0
    return gx, gy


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
    pts = [(p, np.array([int(h[i : i + 2], 16) for i in (1, 3, 5)], dtype=np.float32) / 255.0) for p, h in stops]
    out = np.broadcast_to(pts[0][1], lum.shape + (3,)).copy()
    for i in range(len(pts) - 1):
        p0, c0 = pts[i]
        p1, c1 = pts[i + 1]
        t = np.clip((lum - p0) / max(1e-5, p1 - p0), 0, 1)[..., None]
        seg = c0 + (c1 - c0) * t
        out = np.where((lum >= p0)[..., None], seg, out)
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
        crevice=0.55,
        hatch_s=0.12,
        hatch2_s=0.06,
        grain=0.035,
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
        self.crevice = crevice
        self.hatch_s = hatch_s
        self.hatch2_s = hatch2_s
        self.grain = grain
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
            out = out * (1 - lines[..., None] * self.hatch_s) + INK * lines[..., None] * self.hatch_s
        if self.hatch2_s > 0:
            spacing2 = max(4, int(round(min(h, w) / 148)))
            deep = np.clip((shadow - 0.45) / 0.55, 0, 1)
            lines2 = hatch(h, w, deep, spacing2, max(1.0, spacing2 * 0.22), -self.angle if self.angle else 2, rng)
            out = out * (1 - lines2[..., None] * self.hatch2_s) + INK * lines2[..., None] * self.hatch2_s

        if self.grain > 0:
            low = tile_noise(h, w, max(24, w // 36), rng)
            fine = tile_noise(h, w, max(96, w // 10), rng)
            fibre = tile_noise(h, w, max(160, w // 5), rng) * 0.35
            g = (low * 0.55 + fine * 0.32 + fibre * 0.2) * self.grain
            out = np.clip(out * (1 + g[..., None]), 0, 1)

        dry = np.clip(0.78 + tile_noise(h, w, max(64, w // 12), rng) * 0.28, 0.45, 1.0)
        a = np.clip(ink_mask * self.ink * dry, 0, 0.94)
        out = out * (1 - a[..., None]) + INK * a[..., None]
        return np.clip(out, 0, 1)


SANDSTONE = [(0.0, "#3A332C"), (0.22, "#756A5B"), (0.46, "#AE9B7D"), (0.68, "#D6BE96"), (0.86, "#EFE5CE"), (1.0, "#F7EFD9")]
STONE_DARK = [(0.0, "#2B2C2E"), (0.28, "#4E565C"), (0.55, "#727C84"), (0.8, "#9DA39F"), (1.0, "#BFB59F")]
ROOF = [(0.0, "#3A211C"), (0.26, "#5E2E27"), (0.5, "#8E4838"), (0.74, "#B36A4E"), (1.0, "#D69B73")]
WOOD = [(0.0, "#3A2417"), (0.28, "#5E3A23"), (0.52, "#875631"), (0.76, "#B27E4A"), (1.0, "#D3A56B")]
IRON = [(0.0, "#24282C"), (0.3, "#454D54"), (0.56, "#6F7C88"), (0.8, "#9CA3A5"), (1.0, "#C7C2B2")]
COBBLE = [(0.0, "#302C28"), (0.24, "#665E54"), (0.46, "#9C8E78"), (0.68, "#CDB894"), (0.86, "#E9D9BB"), (1.0, "#F4EAD5")]
DIRT = [(0.0, "#3F3428"), (0.35, "#6E5C45"), (0.65, "#9A8365"), (0.85, "#C4AD87"), (1.0, "#DDCBA8")]
GRASS = [(0.0, "#25301F"), (0.35, "#44553A"), (0.62, "#6B7B50"), (0.82, "#9AAA72"), (1.0, "#C9CE9A")]
STRAW = [(0.0, "#55401B"), (0.32, "#8B6B2D"), (0.6, "#BE9A48"), (0.84, "#DCC072"), (1.0, "#F0DDA0")]
FOLIAGE = [(0.0, "#152016"), (0.34, "#2C3D25"), (0.6, "#4B5E37"), (0.82, "#748450"), (1.0, "#A2AA6B")]

PRESETS = {
    "stone_wall_base": Preset(ramp=SANDSTONE, flat_mix=0.5, edge_pct=76, ink=0.7, crevice=0.72, hatch_s=0.15, hatch2_s=0.08, grain=0.045, keep_color=False),
    "stone_trim_base": Preset(ramp=[(0.0, "#4A3F30"), (0.28, "#8D7A5C"), (0.58, "#C7AF84"), (0.82, "#E7D6B2"), (1.0, "#F6EDD8")], flat_mix=0.48, edge_pct=78, ink=0.66, crevice=0.7, hatch_s=0.12, hatch2_s=0.06, grain=0.045),
    "stone_dark_base": Preset(ramp=STONE_DARK, flat_mix=0.5, edge_pct=76, ink=0.72, crevice=0.75, hatch_s=0.14, hatch2_s=0.08, grain=0.04, keep_color=False),
    "cobble_base": Preset(ramp=COBBLE, flat_mix=0.52, edge_pct=72, ink=0.78, crevice=0.82, hatch_s=0.16, hatch2_s=0.09, grain=0.05, keep_color=False),
    "roof_shingles_base": Preset(ramp=ROOF, flat_mix=0.48, edge_pct=76, ink=0.72, crevice=0.78, hatch_s=0.16, hatch2_s=0.08, grain=0.04, keep_color=False),
    "wood_planks_base": Preset(ramp=WOOD, flat_mix=0.48, edge_pct=80, ink=0.66, crevice=0.72, hatch_s=0.1, hatch2_s=0.05, grain=0.045, keep_color=False),
    "wood_crate_base": Preset(ramp=WOOD, flat_mix=0.48, edge_pct=78, ink=0.7, crevice=0.74, hatch_s=0.12, hatch2_s=0.06, grain=0.045, keep_color=False),
    "iron_base": Preset(ramp=IRON, flat_mix=0.48, edge_pct=80, ink=0.68, crevice=0.65, hatch_s=0.12, hatch2_s=0.07, grain=0.04, keep_color=False),
    "dirt_base": Preset(ramp=DIRT, flat_mix=0.42, edge_pct=86, ink=0.42, crevice=0.45, hatch_s=0.09, hatch2_s=0.04, grain=0.055),
    "grass_base": Preset(ramp=GRASS, flat_mix=0.42, edge_pct=86, ink=0.35, crevice=0.3, hatch_s=0.1, hatch2_s=0.04, grain=0.055),
    "straw_base": Preset(ramp=STRAW, flat_mix=0.45, edge_pct=84, ink=0.5, crevice=0.45, hatch_s=0.12, hatch2_s=0.05, grain=0.05),
    "foliage_base": Preset(ramp=FOLIAGE, flat_mix=0.42, edge_pct=86, ink=0.4, crevice=0.35, hatch_s=0.08, hatch2_s=0.05, grain=0.04),
    "foliage_dark_base": Preset(ramp=[(0.0, "#0F1811"), (0.35, "#20311F"), (0.65, "#374A2A"), (0.85, "#55663C"), (1.0, "#7A8452")], flat_mix=0.42, edge_pct=86, ink=0.42, crevice=0.35, hatch_s=0.08, hatch2_s=0.05, grain=0.04),
    "foliage_light_base": Preset(ramp=[(0.0, "#24331E"), (0.35, "#40542D"), (0.62, "#61753D"), (0.84, "#879A58"), (1.0, "#B3BC7D")], flat_mix=0.42, edge_pct=86, ink=0.4, crevice=0.35, hatch_s=0.08, hatch2_s=0.05, grain=0.04),
    "rose_window_base": Preset(sat=1.22, tint=(1.03, 1.0, 0.96), lift=(0.02, 0.02, 0.02), contrast=1.06, flat_mix=0.5, bands=5, edge_pct=66, ink=0.9, ink_radius=1.0, crevice=0.9, hatch_s=0.05, hatch2_s=0.02, grain=0.025),
    "stained_glass_base": Preset(sat=1.22, tint=(1.03, 1.0, 0.96), lift=(0.02, 0.02, 0.02), contrast=1.06, flat_mix=0.5, bands=5, edge_pct=66, ink=0.9, ink_radius=1.0, crevice=0.9, hatch_s=0.05, hatch2_s=0.02, grain=0.025),
    "armor_base": Preset(sat=0.92, tint=(1.06, 1.02, 0.95), lift=(0.035, 0.03, 0.022), contrast=1.08, gamma=0.94, bands=5, flat_mix=0.42, edge_pct=72, ink=0.68, ink_radius=1.1, crevice=0.6, hatch_s=0.12, hatch2_s=0.06, grain=0.035),
    "pistol_base": Preset(sat=1.04, tint=(1.05, 1.0, 0.93), lift=(0.03, 0.025, 0.018), contrast=1.06, bands=5, flat_mix=0.4, edge_pct=74, ink=0.62, ink_radius=1.0, crevice=0.55, hatch_s=0.1, hatch2_s=0.05, grain=0.032),
    "sniper_base": Preset(sat=1.04, tint=(1.05, 1.0, 0.93), lift=(0.03, 0.025, 0.018), contrast=1.06, bands=5, flat_mix=0.4, edge_pct=74, ink=0.62, ink_radius=1.0, crevice=0.55, hatch_s=0.1, hatch2_s=0.05, grain=0.032),
    "shotgun_base": Preset(sat=1.04, tint=(1.05, 1.0, 0.93), lift=(0.03, 0.025, 0.018), contrast=1.06, bands=5, flat_mix=0.4, edge_pct=74, ink=0.62, ink_radius=1.0, crevice=0.55, hatch_s=0.1, hatch2_s=0.05, grain=0.032),
    "lmg_base": Preset(sat=1.04, tint=(1.05, 1.0, 0.93), lift=(0.03, 0.025, 0.018), contrast=1.06, bands=5, flat_mix=0.4, edge_pct=74, ink=0.62, ink_radius=1.0, crevice=0.55, hatch_s=0.1, hatch2_s=0.05, grain=0.032),
    "bake_base": Preset(sat=1.04, tint=(1.05, 1.0, 0.93), lift=(0.03, 0.025, 0.018), contrast=1.06, bands=5, flat_mix=0.4, edge_pct=78, ink=0.5, ink_radius=1.0, crevice=0.5, hatch_s=0.1, hatch2_s=0.05, grain=0.032),
}


def preset_for(name: str) -> Preset:
    if name in PRESETS:
        return PRESETS[name]
    for key, preset in PRESETS.items():
        base = key[:-5] if key.endswith("_base") else key
        if name == base or name.startswith(base):
            return preset
    return PRESETS["stone_wall_base"]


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


def repaint_glb(path: Path, mobile: bool, backup_dir: Path | None) -> None:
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
        out = preset_for(name).repaint(rgb, seed)
        out_img = Image.fromarray(np.clip(out * 255.0 + 0.5, 0, 255).astype(np.uint8), mode="RGB")
        if alpha:
            out_img.putalpha(img.getchannel("A"))
        buf = io.BytesIO()
        out_img.save(buf, format="WEBP", quality=(80 if mobile else 88), method=4)
        data = buf.getvalue()
        if len(data) < 64:
            buf = io.BytesIO()
            out_img.save(buf, format="PNG")
            data = buf.getvalue()
            im["mimeType"] = "image/png"
        else:
            im["mimeType"] = "image/webp"
        replaced[bv_idx] = data
        print(f"  {path.name}:{name} {img.size[0]}x{img.size[1]} {len(raw)//1024}KB -> {len(data)//1024}KB")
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
        (ROOT / "src/assets/models/armor_castle.glb", True),
        (ROOT / "src/assets/models/armor_castle_hi.glb", False),
    ]
    for w in ("pistol", "smg", "sniper", "shotgun", "lmg"):
        targets.append((ROOT / f"src/assets/models/weapons/{w}_castle.glb", False))
    for path, mobile in targets:
        print(f"Repainting {path.relative_to(ROOT)}")
        repaint_glb(path, mobile, args.backup_dir)


if __name__ == "__main__":
    main()
