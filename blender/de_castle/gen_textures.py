"""Generate tileable PBR-ish textures for the DE_CASTLE map.

Run with system python3 (needs PIL + numpy):
    python3 blender/de_castle/gen_textures.py
Outputs base color + normal maps into blender/de_castle/textures/.
"""
import os
import math
import random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "textures")
os.makedirs(OUT, exist_ok=True)
RES = 1024
rng = np.random.default_rng(20261226)


def periodic_value_noise(res, cells, seed):
    """Tileable smooth value noise in [0, 1]."""
    r = np.random.default_rng(seed)
    grid = r.random((cells, cells))
    ys = np.linspace(0, cells, res, endpoint=False)
    xs = np.linspace(0, cells, res, endpoint=False)
    yi = np.floor(ys).astype(int)
    xi = np.floor(xs).astype(int)
    yf = ys - yi
    xf = xs - xi
    # smoothstep
    yf = yf * yf * (3 - 2 * yf)
    xf = xf * xf * (3 - 2 * xf)
    y0 = yi % cells
    y1 = (yi + 1) % cells
    x0 = xi % cells
    x1 = (xi + 1) % cells
    g00 = grid[np.ix_(y0, x0)]
    g01 = grid[np.ix_(y0, x1)]
    g10 = grid[np.ix_(y1, x0)]
    g11 = grid[np.ix_(y1, x1)]
    top = g00 * (1 - xf)[None, :] + g01 * xf[None, :]
    bot = g10 * (1 - xf)[None, :] + g11 * xf[None, :]
    return top * (1 - yf)[:, None] + bot * yf[:, None]


def fbm(res, base_cells=4, octaves=5, seed=1, gain=0.5):
    out = np.zeros((res, res))
    amp = 1.0
    cells = base_cells
    norm = 0.0
    for o in range(octaves):
        out += amp * periodic_value_noise(res, cells, seed + o * 101)
        norm += amp
        amp *= gain
        cells *= 2
        if cells > res:
            cells = res
    return out / norm


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a + 1e-9), 0, 1)
    return t * t * (3 - 2 * t)


def save_normal(name, height, strength=2.0):
    gy, gx = np.gradient(height)
    gx *= strength * RES / 256.0
    gy *= strength * RES / 256.0
    nx = -gx
    ny = -gy
    nz = np.ones_like(height)
    ln = np.sqrt(nx * nx + ny * ny + nz * nz)
    n = np.stack([nx / ln, ny / ln, nz / ln], axis=-1)
    img = ((n * 0.5 + 0.5) * 255).clip(0, 255).astype(np.uint8)
    Image.fromarray(img, "RGB").save(os.path.join(OUT, name))


def painterly_finish(rgb, seed=17):
    """Hand-painted stylized pass: broad brush patches, richer saturation and gentle
    6-step paint banding (keeps a clean illustrated read under toon shading)."""
    res = rgb.shape[0]
    col = np.array(rgb, dtype=np.float64)
    brush = fbm(res, 5, 3, 911 + seed)
    col *= (0.90 + 0.20 * brush)[..., None]
    luma = col @ np.array([0.299, 0.587, 0.114])
    col = luma[..., None] + (col - luma[..., None]) * 1.07
    col = (col - 0.5) * 1.09 + 0.53
    col = np.clip(col, 0, 1)
    q = np.round(col * 5.0) / 5.0
    col = col * 0.78 + q * 0.22
    return np.clip(col, 0, 1)


def save_color(name, rgb):
    out = rgb
    if not ("glass" in name or "window" in name):
        out = painterly_finish(rgb, sum(ord(c) for c in name) % 997)
    img = (np.clip(out, 0, 1) * 255).astype(np.uint8)
    Image.fromarray(img, "RGB").save(os.path.join(OUT, name))


def height_to_ao_like(h, radius=6):
    """Cheap directional cavity shading from height."""
    blur = h.copy()
    for _ in range(radius):
        blur = (blur + np.roll(blur, 1, 0) + np.roll(blur, -1, 0) + np.roll(blur, 1, 1) + np.roll(blur, -1, 1)) / 5.0
    return np.clip(h - blur, -1, 1)


# ---------------------------------------------------------------------------
# 1. Ashlar stone masonry (warm grey). Tile = 2.6m with 4 rows x ~3.5 blocks.
# ---------------------------------------------------------------------------
def gen_stone(name, base=(0.50, 0.47, 0.42), mortar=(0.30, 0.28, 0.25), moss=0.25,
              trim_mix=0.0, rows=4, seed=7, block_round=0.05):
    """Chunky hand-painted ashlar masonry: big blocks, two-tone painted bevels,
    dark cool joints and bold moss patches; micro-noise kept low for toon lighting."""
    res = RES
    y, x = np.mgrid[0:res, 0:res].astype(np.float64)
    yy = y / res
    xx = x / res
    row = np.floor(yy * rows).astype(int)
    local_y = yy * rows - row
    stagger = (row % 2) * 0.5
    ncols = max(4, rows)
    bx = xx * ncols + stagger
    col_i = np.floor(bx).astype(int) % ncols
    local_x = bx - np.floor(bx)
    bid = (row * 57 + col_i * 131 + seed * 17) % 997
    block_rand = (np.sin(bid * 12.9898) * 43758.5453) % 1.0
    block_rand2 = (np.sin((bid + 7) * 78.233) * 12543.21) % 1.0
    edge_x = np.minimum(local_x, 1 - local_x)
    edge_y = np.minimum(local_y, 1 - local_y)
    dx = edge_x / ncols
    dy = edge_y / rows
    dist = np.minimum(dx, dy)
    chip = (fbm(res, 16, 2, seed + 21) - 0.5) * 0.010
    dist_w = dist + chip * smoothstep(0.0, 0.05, dist) * 0.5
    height = smoothstep(0.0015, block_round * 0.66, dist_w)
    # broad chisel forms + a tiny painted grain
    n1 = fbm(res, 6, 4, seed + 1)
    n2 = fbm(res, 24, 3, seed + 2)
    height = height * (0.80 + 0.20 * n1) + 0.10 * (n2 - 0.5) * smoothstep(0.012, 0.05, dist)
    height = np.clip(height, 0, 1)

    base = np.array(base)
    mortar = np.array(mortar)
    # per-block warm/cool variation
    tint = 0.88 + 0.26 * block_rand
    warm = 0.93 + 0.16 * block_rand2
    block_col = base[None, None, :] * tint[..., None] * np.stack([warm, 0.96 + 0.08 * block_rand2, 1.05 - 0.12 * block_rand2], -1)
    block_col *= (0.86 + 0.28 * n1)[..., None]
    block_col *= (0.92 + 0.16 * n2)[..., None]
    # painted bevel light from top-left (local image coords: low x/low y = lit side)
    lit = 1.08 - 0.18 * local_x - 0.16 * local_y
    block_col *= lit[..., None]
    m = smoothstep(0.0015, 0.018, dist_w)
    joint_col = mortar[None, None, :] * (0.82 + 0.34 * n2)[..., None]
    col = joint_col * (1 - m[..., None]) + block_col * m[..., None]
    # crisp painted edge highlight / inner shade (gives illustrated relief)
    hi = smoothstep(0.010, 0.028, dist) * (1 - smoothstep(0.030, 0.060, dist))
    col *= 1.0 + 0.12 * hi[..., None] * (1 - 0.5 * np.minimum(local_x, local_y) * 2)[..., None]
    col *= 0.82 + 0.24 * height[..., None]
    # bold moss / weather patches
    patches = fbm(res, 3, 4, seed + 9)
    moss_mask = smoothstep(0.58, 0.80, patches) * moss
    moss_col = np.array([0.22, 0.34, 0.24])
    col = col * (1 - moss_mask[..., None] * 0.72) + moss_col * moss_mask[..., None] * 0.72
    if trim_mix > 0:
        light = np.array([0.66, 0.55, 0.38])
        col = col * (1 - trim_mix) + light[None, None, :] * (0.85 + 0.3 * n1)[..., None] * trim_mix
    save_color(name + "_base.png", col)
    save_normal(name + "_normal.png", height, 1.4)
    print("saved", name)


# ---------------------------------------------------------------------------
# 2. Cobblestone courtyard paving
# ---------------------------------------------------------------------------
def gen_cobble(name="cobble", seed=31):
    """Hand-painted courtyard cobbles: warm sandstone / slate / ochre stones with
    bold top-left highlights, cool shadow edges and deep blue-grey joints."""
    res = RES
    y, x = np.mgrid[0:res, 0:res].astype(np.float64)
    u = x / res
    v = y / res
    rows, cols = 8, 6
    warpx = fbm(res, 8, 3, seed + 1) - 0.5
    warpy = fbm(res, 8, 3, seed + 2) - 0.5
    uu = (u + 0.024 * warpx) % 1.0
    vv = (v + 0.024 * warpy) % 1.0
    row_f = vv * rows
    ri = np.floor(row_f).astype(int) % rows
    ly = row_f - np.floor(row_f)
    stag = (np.sin((ri + seed) * 12.9898) * 43758.5453) % 1.0
    bx = uu * cols + stag
    ci = np.floor(bx).astype(int) % cols
    lx = bx - np.floor(bx)
    bid = ri * cols + ci
    br = (np.sin(bid * 12.9898 + seed) * 43758.5453) % 1.0
    br2 = (np.sin(bid * 78.233 + seed) * 12543.21) % 1.0
    dx = np.minimum(lx, 1 - lx) / cols
    dy = np.minimum(ly, 1 - ly) / rows
    dist = np.minimum(dx, dy)
    n1 = fbm(res, 14, 3, seed + 3)
    n2 = fbm(res, 48, 2, seed + 4)
    height = smoothstep(0.0015, 0.013, dist)
    height = height * (0.86 + 0.14 * n1) + 0.06 * (n2 - 0.5) * smoothstep(0.01, 0.03, dist)
    # warm sand / ochre / terracotta / cool slate palette
    palettes = np.array([
        [0.52, 0.45, 0.36],
        [0.57, 0.48, 0.36],
        [0.47, 0.45, 0.41],
        [0.42, 0.44, 0.47],
        [0.51, 0.49, 0.44],
        [0.55, 0.43, 0.34],
        [0.45, 0.41, 0.35],
    ])
    pidx = (br * len(palettes)).astype(int) % len(palettes)
    stone_col = palettes[pidx]
    stone_col = stone_col * (0.91 + 0.18 * br2)[..., None] * (0.92 + 0.16 * n1)[..., None]
    lit = 1.07 - 0.20 * lx - 0.18 * ly
    stone_col = stone_col * lit[..., None]
    joint = np.array([0.16, 0.17, 0.19])[None, None, :] * (0.88 + 0.28 * n1)[..., None]
    m = smoothstep(0.0012, 0.015, dist)
    col = joint * (1 - m[..., None]) + stone_col * m[..., None]
    # crisp bevel highlight on the lit top-left edge
    wear = smoothstep(0.009, 0.024, dist) * (1 - smoothstep(0.026, 0.05, dist))
    col *= 1.0 + 0.10 * wear[..., None] * (1 - 0.6 * ly)[..., None]
    col *= 0.84 + 0.22 * height[..., None]
    # bold teal/olive moss and warm dust patches
    patches = fbm(res, 4, 4, seed + 11)
    moss = smoothstep(0.62, 0.84, patches) * 0.2 * (1 - m * 0.25)
    col = col * (1 - moss[..., None] * 0.55) + np.array([0.22, 0.34, 0.24]) * moss[..., None] * 0.55
    dust = smoothstep(0.64, 0.88, fbm(res, 5, 3, seed + 13)) * 0.22 * (1 - m * 0.5)
    col = col * (1 - dust[..., None] * 0.5) + np.array([0.58, 0.43, 0.28]) * dust[..., None] * 0.5
    save_color(name + "_base.png", col)
    save_normal(name + "_normal.png", height, 1.4)
    print("saved", name)


# ---------------------------------------------------------------------------
# 3. Wooden planks (vertical planks)
# ---------------------------------------------------------------------------
def gen_wood(name="wood_planks", base=(0.42, 0.29, 0.17), seed=51, planks=6, dark=(0.19, 0.12, 0.07)):
    res = RES
    y, x = np.mgrid[0:res, 0:res].astype(np.float64)
    u = x / res
    v = y / res
    bx = u * planks
    pi = np.floor(bx).astype(int) % planks
    lx = bx - np.floor(bx)
    r = np.random.default_rng(seed)
    prng = r.random(planks)
    prng2 = r.random(planks)
    prng3 = r.random(planks)
    gap = smoothstep(0.0, 0.045, np.minimum(lx, 1 - lx))
    # grain stretched along v
    grain = periodic_value_noise(res, 96, seed + 1)
    # build long streaks by sampling noise in stretched space
    yy2 = (v * 6.0) % 1.0
    r2 = np.random.default_rng(seed + 2)
    g = r2.random((24, 96))
    gy = np.floor(yy2 * 23).astype(int) % 24
    gx = np.floor(u * 95).astype(int) % 96
    streak = g[gy, gx]
    fine = fbm(res, 48, 3, seed + 4)
    height = gap * (0.75 + 0.25 * streak) * (0.9 + 0.1 * fine)
    # color
    base = np.array(base)
    dark = np.array(dark)
    tint = 0.75 + 0.5 * prng[pi]
    hue = prng2[pi]
    col = base[None, None, :] * tint[..., None]
    col[..., 0] *= 0.9 + 0.25 * hue
    col[..., 2] *= 0.85 + 0.2 * (1 - hue)
    col *= (0.74 + 0.46 * streak)[..., None] * (0.92 + 0.16 * fine)[..., None]
    # painted highlight on the left edge of each board + dark seam
    col *= (0.92 + 0.16 * smoothstep(0.0, 0.18, lx))[..., None]
    col *= (0.55 + 0.45 * gap)[..., None]
    # knots
    knots = ((prng3[pi] > 0.7).astype(float)) * 0.0  # keep simple, occasional dark spots
    col = dark[None, None, :] * (0.6 + 0.8 * fine)[..., None] * (1 - gap[..., None] * 0.85) + col * (gap[..., None] * 0.85)
    # nail dots near top/bottom every other plank
    nails = np.zeros((res, res))
    for p in range(planks):
        if prng3[p] > 0.35:
            for vv in (0.06, 0.94):
                cx = (p + 0.5) / planks * res
                cyy = vv * res
                nails += np.exp(-(((x - cx) ** 2 + (y - cyy) ** 2) / (2 * 5.0 ** 2)))
    nails = np.clip(nails, 0, 1)
    col = col * (1 - nails[..., None] * 0.75) + np.array([0.12, 0.11, 0.10]) * nails[..., None] * 0.75
    save_color(name + "_base.png", col)
    save_normal(name + "_normal.png", height, 1.4)
    print("saved", name)


# ---------------------------------------------------------------------------
# 3b. Straw / hay bale
# ---------------------------------------------------------------------------
def gen_straw(name="straw", seed=61):
    res = RES
    y, x = np.mgrid[0:res, 0:res].astype(np.float64)
    u = x / res
    v = y / res
    r = np.random.default_rng(seed)
    col = np.zeros((res, res, 3))
    height = np.zeros((res, res))
    pal = np.array([[0.52, 0.42, 0.20], [0.60, 0.49, 0.25], [0.44, 0.34, 0.16], [0.36, 0.28, 0.13]])
    for i in range(110):
        ang = (r.random() - 0.5) * 2.4 + (math.pi * 0.5 if i % 3 else 0.0)
        c0 = r.random() * 1.0, r.random() * 1.0
        length = 0.10 + r.random() * 0.35
        w = 1.0 + r.random() * 1.8
        dx = math.cos(ang) * length
        dy = math.sin(ang) * length
        d1 = np.abs((u - c0[0]) * dy - (v - c0[1]) * dx) / max(1e-4, math.hypot(dx, dy))
        d2 = ((u - c0[0]) * dx + (v - c0[1]) * dy) / max(1e-4, math.hypot(dx, dy))
        strand = (1 - smoothstep(0.0, w / res, d1)) * (1 - smoothstep(length * 0.42, length * 0.5, np.abs(d2)))
        c = pal[i % len(pal)]
        col = col * (1 - strand[..., None]) + c[None, None, :] * strand[..., None]
        height = np.maximum(height, strand * (0.6 + 0.4 * r.random()))
    fine = fbm(res, 64, 2, seed + 7)
    col *= (0.72 + 0.5 * fine)[..., None]
    height = height * 0.7 + fine * 0.3
    save_color(name + "_base.png", col)
    save_normal(name + "_normal.png", height, 1.2)
    print("saved", name)


# ---------------------------------------------------------------------------
# 4. Wooden shingles / roof
# ---------------------------------------------------------------------------
def gen_shingles(name="roof_shingles", seed=71, rows=10, cols=8):
    res = RES
    y, x = np.mgrid[0:res, 0:res].astype(np.float64)
    u = x / res
    v = y / res
    row_f = v * rows
    ri = np.floor(row_f).astype(int) % rows
    ly = row_f - np.floor(row_f)  # 0 top .. 1 bottom of shingle
    # stagger every row
    bx = u * cols + (ri % 2) * 0.5
    ci = np.floor(bx).astype(int) % cols
    lx = bx - np.floor(bx)
    r = np.random.default_rng(seed)
    rr = r.random((rows, cols))
    rr2 = r.random((rows, cols))
    # shingle edge mask: rounded bottom with gaps between columns
    xgap = smoothstep(0.0, 0.05, np.minimum(lx, 1 - lx))
    # lower edge is rounded, top is shadowed by row above
    bottom_round = smoothstep(0.0, 0.18, 1 - ly - (np.abs(lx - 0.5) ** 2) * 0.25)
    mask = xgap * bottom_round
    # shadow near top of each row
    shadow = smoothstep(0.0, 0.16, ly)
    n1 = fbm(res, 24, 4, seed + 1)
    n2 = fbm(res, 64, 3, seed + 2)
    height = mask * (0.25 + 0.75 * (1 - ly * 0.5)) * shadow * (0.85 + 0.3 * n1)
    base_pal = np.array([
        [0.24, 0.19, 0.15],
        [0.30, 0.23, 0.17],
        [0.20, 0.18, 0.16],
        [0.33, 0.26, 0.19],
        [0.17, 0.16, 0.15],
    ])
    pidx = (rr[ri, ci] * len(base_pal)).astype(int) % len(base_pal)
    pal = base_pal[pidx] * (0.8 + 0.4 * rr2[ri, ci])[..., None]
    pal *= (0.8 + 0.35 * n1)[..., None] * (0.88 + 0.24 * n2)[..., None]
    dark = np.array([0.07, 0.06, 0.05])
    col = dark[None, None, :] * (1 - mask[..., None]) + pal * mask[..., None]
    col *= (0.55 + 0.45 * shadow)[..., None]
    # moss patches
    moss = smoothstep(0.62, 0.85, fbm(res, 5, 4, seed + 8)) * 0.35
    col = col * (1 - moss[..., None] * 0.5) + np.array([0.26, 0.31, 0.18]) * moss[..., None] * 0.5
    save_color(name + "_base.png", col)
    save_normal(name + "_normal.png", height, 1.7)
    print("saved", name)


# ---------------------------------------------------------------------------
# 5. Dirt / rugged ground
# ---------------------------------------------------------------------------
def gen_dirt(name="dirt", seed=91):
    res = RES
    n = fbm(res, 6, 5, seed)
    n2 = fbm(res, 24, 4, seed + 1)
    n3 = fbm(res, 96, 2, seed + 2)
    col = np.zeros((res, res, 3))
    a = np.array([0.30, 0.24, 0.17])
    b = np.array([0.43, 0.35, 0.25])
    c = np.array([0.22, 0.20, 0.16])
    t = np.clip(0.5 + (n - 0.5) * 2.0, 0, 1)
    col[:] = a[None, None, :] * (1 - t[..., None]) + b[None, None, :] * t[..., None]
    col *= (0.72 + 0.56 * n2)[..., None] * (0.88 + 0.24 * n3)[..., None]
    # pebbles
    y, x = np.mgrid[0:res, 0:res].astype(np.float64)
    r = np.random.default_rng(seed + 5)
    height = n2 * 0.6 + n3 * 0.4
    peb = np.zeros((res, res))
    for _ in range(140):
        px, py = r.random() * res, r.random() * res
        rad = 2 + r.random() * 8
        dx = np.minimum(np.abs(x - px), res - np.abs(x - px))
        dy = np.minimum(np.abs(y - py), res - np.abs(y - py))
        d = np.sqrt(dx * dx + dy * dy)
        peb = np.maximum(peb, np.clip(1 - d / rad, 0, 1))
    peb_col = np.array([0.48, 0.45, 0.40])
    col = col * (1 - peb[..., None] * 0.6) + peb_col * (0.75 + 0.4 * n3)[..., None] * peb[..., None] * 0.6
    # grass tufts
    grass = smoothstep(0.6, 0.8, fbm(res, 5, 4, seed + 7)) * 0.7
    gcol = np.array([0.26, 0.32, 0.16]) * (0.75 + 0.5 * n3)[..., None]
    col = col * (1 - grass[..., None] * 0.75) + gcol * grass[..., None] * 0.75
    save_color(name + "_base.png", col)
    save_normal(name + "_normal.png", height + peb * 0.5, 1.5)
    print("saved", name)


# ---------------------------------------------------------------------------
# 6. Grass / mossy bank
# ---------------------------------------------------------------------------
def gen_grass(name="grass", seed=111):
    res = RES
    n1 = fbm(res, 5, 5, seed)
    n2 = fbm(res, 20, 4, seed + 1)
    n3 = fbm(res, 90, 2, seed + 2)
    dirt = np.array([0.30, 0.25, 0.17])
    g1 = np.array([0.22, 0.30, 0.12])
    g2 = np.array([0.34, 0.40, 0.17])
    t = np.clip((n1 - 0.35) * 1.8, 0, 1)
    col = g1[None, None, :] * (1 - t[..., None]) + g2[None, None, :] * t[..., None]
    dt = smoothstep(0.55, 0.8, fbm(res, 4, 3, seed + 5))
    col = col * (1 - dt[..., None] * 0.6) + dirt * dt[..., None] * 0.6
    col *= (0.72 + 0.56 * n2)[..., None] * (0.86 + 0.28 * n3)[..., None]
    height = n2 * 0.5 + n3 * 0.5
    save_color(name + "_base.png", col)
    save_normal(name + "_normal.png", height, 2.0)
    print("saved", name)


# ---------------------------------------------------------------------------
# 7. Dark iron
# ---------------------------------------------------------------------------
def gen_iron(name="iron", seed=131):
    res = RES
    n1 = fbm(res, 8, 4, seed)
    n2 = fbm(res, 64, 3, seed + 1)
    base = np.array([0.15, 0.15, 0.16])
    col = base[None, None, :] * (0.65 + 0.8 * n1)[..., None] * (0.85 + 0.3 * n2)[..., None]
    # rust patches
    rust = smoothstep(0.58, 0.8, fbm(res, 7, 4, seed + 5)) * 0.55
    col = col * (1 - rust[..., None]) + np.array([0.36, 0.19, 0.09]) * (0.7 + 0.5 * n2)[..., None] * rust[..., None]
    save_color(name + "_base.png", col)
    save_normal(name + "_normal.png", n2 * 0.5 + n1 * 0.2, 1.0)
    print("saved", name)


# ---------------------------------------------------------------------------
# 8. Light limestone trim (smooth larger blocks)
# ---------------------------------------------------------------------------
def gen_trim(name="stone_trim"):
    gen_stone(name, base=(0.68, 0.58, 0.42), mortar=(0.22, 0.20, 0.18), moss=0.14,
              trim_mix=0.0, rows=2, seed=201, block_round=0.035)



# ---------------------------------------------------------------------------
# 9. Stained glass lancet window (514 x 1024) + rose window (512 x 512)
# ---------------------------------------------------------------------------
def _glass_finish(img, seed, grain=0.30, blur=0.5):
    arr = np.asarray(img).astype(np.float32) / 255.0
    h, w, _ = arr.shape
    n_full = periodic_value_noise(1024, 14, seed)
    n_hi = periodic_value_noise(1024, 96, seed + 3)
    n = n_full[:h, :w] * 0.6 + n_hi[:h, :w] * 0.4
    arr *= (0.78 + grain * 1.2 * n)[..., None]
    # subtle warm/cool mottling per area
    shade = periodic_value_noise(1024, 5, seed + 7)[:h, :w]
    arr[..., 0] *= 0.92 + 0.16 * shade
    arr[..., 2] *= 1.08 - 0.16 * shade
    out = Image.fromarray((np.clip(arr, 0, 1) * 255).astype(np.uint8), "RGB")
    if blur > 0:
        out = out.filter(ImageFilter.GaussianBlur(blur))
    return out


def gen_stained_glass(name="stained_glass"):
    W, H = 512, 1024
    img = Image.new("RGB", (W, H), (22, 19, 16))
    d = ImageDraw.Draw(img)
    lead = (17, 14, 12)
    pal = [(38, 74, 172), (168, 42, 34), (214, 160, 52), (40, 110, 66),
           (112, 52, 142), (206, 196, 170), (34, 96, 152), (190, 96, 30)]
    rnd = random.Random(77)
    bw = 40
    # border bands with alternating jewel blocks
    for y in range(0, H, 64):
        for x0, x1 in ((0, bw), (W - bw, W)):
            c = (214, 160, 52) if ((y // 64) % 2 == 0) else (168, 42, 34)
            d.rectangle([x0 + 4, y + 4, x1 - 4, y + 60], fill=c, outline=lead, width=4)
    for x in range(0, W, 64):
        for y0, y1 in ((0, bw), (H - bw, H)):
            c = (214, 160, 52) if ((x // 64) % 2 == 0) else (38, 74, 172)
            d.rectangle([x + 4, y0 + 4, x + 60, y1 - 4], fill=c, outline=lead, width=4)
    # inner dark field
    d.rectangle([bw, bw, W - bw, H - bw], fill=(24, 22, 20))
    # diamond quarry field
    cell = 62
    for yi in range(-2, 34):
        for xi in range(-2, 24):
            cx = xi * cell + (cell // 2 if yi % 2 else 0)
            cy = yi * cell // 2
            if cx < bw + 16 or cx > W - bw - 16 or cy < bw + 16 or cy > H - bw - 16:
                continue
            c = pal[rnd.randrange(len(pal))]
            pts = [(cx, cy - cell // 2 + 7), (cx + cell // 2 - 7, cy),
                   (cx, cy + cell // 2 - 7), (cx - cell // 2 + 7, cy)]
            d.polygon(pts, fill=c, outline=lead)
    # vertical stone/lead mullions
    for xx in (W // 2 - 82, W // 2 + 82):
        d.line([(xx, bw), (xx, H - bw)], fill=lead, width=9)
    # upper roundel: chevron crest on blue field
    ccx, ccy, cr = W // 2, int(H * 0.285), 112
    d.ellipse([ccx - cr - 14, ccy - cr - 14, ccx + cr + 14, ccy + cr + 14], fill=(214, 160, 52), outline=lead, width=7)
    d.ellipse([ccx - cr, ccy - cr, ccx + cr, ccy + cr], fill=(30, 64, 142), outline=lead, width=6)
    # chevron
    d.polygon([(ccx - 74, ccy + 22), (ccx, ccy - 58), (ccx + 74, ccy + 22),
               (ccx + 74, ccy + 56), (ccx, ccy - 24), (ccx - 74, ccy + 56)],
              fill=(224, 180, 70), outline=lead)
    for dx in (-52, 0, 52):
        d.ellipse([ccx + dx - 11, ccy - 94, ccx + dx + 11, ccy - 72], fill=(224, 180, 70), outline=lead)
    # lower roundel: castle tower crest on crimson field
    lcx, lcy, lr = W // 2, int(H * 0.71), 108
    d.ellipse([lcx - lr - 14, lcy - lr - 14, lcx + lr + 14, lcy + lr + 14], fill=(214, 160, 52), outline=lead, width=7)
    d.ellipse([lcx - lr, lcy - lr, lcx + lr, lcy + lr], fill=(136, 40, 32), outline=lead, width=6)
    d.rectangle([lcx - 38, lcy - 34, lcx + 38, lcy + 56], fill=(206, 164, 72), outline=lead, width=5)
    for tx in (-40, -14, 12, 38):
        d.rectangle([lcx + tx, lcy - 58, lcx + tx + 22, lcy - 28], fill=(206, 164, 72), outline=lead, width=5)
    d.rectangle([lcx - 13, lcy + 14, lcx + 13, lcy + 56], fill=(44, 34, 26), outline=lead, width=4)
    # horizontal lead bands
    for yy in (int(H * 0.47), int(H * 0.56)):
        d.rectangle([bw, yy - 4, W - bw, yy + 4], fill=lead)
    # inner border lines
    d.rectangle([bw - 3, bw - 3, W - bw + 3, H - bw + 3], outline=lead, width=8)
    out = _glass_finish(img, seed=301, grain=0.30, blur=0.45)
    out.save(os.path.join(OUT, name + "_base.png"))
    print("saved", name)


def gen_rose_window(name="rose_window"):
    S = 512
    cx = cy = S // 2
    img = Image.new("RGB", (S, S), (20, 18, 15))
    d = ImageDraw.Draw(img)
    lead = (16, 13, 11)
    pal = [(38, 74, 172), (168, 42, 34), (214, 160, 52), (40, 110, 66),
           (112, 52, 142), (34, 96, 152), (190, 96, 30)]
    # outer stone/lead rim
    d.ellipse([cx - 252, cy - 252, cx + 252, cy + 252], fill=(60, 56, 48), outline=lead, width=8)
    d.ellipse([cx - 240, cy - 240, cx + 240, cy + 240], fill=(24, 22, 20), outline=lead, width=8)
    # outer petal ring: 12 wedges between r=152..230
    n = 12
    for i in range(n):
        a0 = 2 * math.pi * i / n
        a1 = 2 * math.pi * (i + 1) / n
        am = (a0 + a1) * 0.5
        col = pal[i % len(pal)]
        pts = []
        for k in range(5):
            aa = a0 + (a1 - a0) * k / 4
            pts.append((cx + 226 * math.cos(aa), cy + 226 * math.sin(aa)))
        for k in range(4, -1, -1):
            aa = a0 + (a1 - a0) * k / 4
            pts.append((cx + 154 * math.cos(aa), cy + 154 * math.sin(aa)))
        d.polygon(pts, fill=col, outline=lead)
        # inner flame accent
        d.ellipse([cx + 184 * math.cos(am) - 16, cy + 184 * math.sin(am) - 16,
                   cx + 184 * math.cos(am) + 16, cy + 184 * math.sin(am) + 16], fill=(224, 180, 70))
    # mid ring: 8 petals between r=84..146
    n2 = 8
    for i in range(n2):
        a0 = 2 * math.pi * i / n2
        a1 = 2 * math.pi * (i + 1) / n2
        col = pal[(i * 3 + 1) % len(pal)]
        pts = [(cx + 142 * math.cos(a0), cy + 142 * math.sin(a0)),
               (cx + 142 * math.cos(a1), cy + 142 * math.sin(a1)),
               (cx + 86 * math.cos(a1), cy + 86 * math.sin(a1)),
               (cx + 86 * math.cos(a0), cy + 86 * math.sin(a0))]
        d.polygon(pts, fill=col, outline=lead)
        d.line([(cx + 86 * math.cos(a0), cy + 86 * math.sin(a0)),
                (cx + 146 * math.cos(a0), cy + 146 * math.sin(a0))], fill=lead, width=7)
    # rings
    for rr, wid in ((234, 8), (150, 8), (84, 7), (60, 6)):
        d.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=lead, width=wid)
    # central boss with gold chevron
    d.ellipse([cx - 74, cy - 74, cx + 74, cy + 74], fill=(214, 160, 52), outline=lead, width=6)
    d.ellipse([cx - 58, cy - 58, cx + 58, cy + 58], fill=(38, 74, 172), outline=lead, width=5)
    d.polygon([(cx - 36, cy + 18), (cx, cy - 34), (cx + 36, cy + 18),
               (cx + 36, cy + 38), (cx, cy - 14), (cx - 36, cy + 38)],
              fill=(224, 180, 70), outline=lead)
    # radial lead spokes
    for i in range(12):
        a = 2 * math.pi * i / 12
        d.line([(cx + 150 * math.cos(a), cy + 150 * math.sin(a)),
                (cx + 236 * math.cos(a), cy + 236 * math.sin(a))], fill=lead, width=6)
    out = _glass_finish(img, seed=411, grain=0.28, blur=0.45)
    out.save(os.path.join(OUT, name + "_base.png"))
    print("saved", name)



# ---------------------------------------------------------------------------
# 10. Foliage / leaf-clump textures (3 value variants)
# ---------------------------------------------------------------------------
def gen_foliage(name, base=(0.060, 0.115, 0.038), accent=(0.115, 0.19, 0.060),
                dark=(0.022, 0.042, 0.016), seed=501):
    res = 512
    n1 = fbm(res, 5, 4, seed)
    n2 = fbm(res, 14, 4, seed + 1)
    n3 = fbm(res, 40, 3, seed + 2)
    n4 = periodic_value_noise(res, 96, seed + 3)
    clump = smoothstep(0.36, 0.64, n2 * 0.62 + n3 * 0.38)
    leaf = smoothstep(0.42, 0.78, n4 * 0.45 + n3 * 0.55)
    base_a = np.array(base)
    acc_a = np.array(accent)
    dark_a = np.array(dark)
    col = dark_a[None, None, :] + (base_a - dark_a)[None, None, :] * clump[..., None]
    col = col + (acc_a - base_a)[None, None, :] * (leaf * clump)[..., None] * 0.85
    gaps = smoothstep(0.52, 0.78, fbm(res, 7, 3, seed + 7))
    col = col * (1 - gaps[..., None] * 0.45) + dark_a[None, None, :] * gaps[..., None] * 0.45
    col *= (0.62 + 0.72 * clump)[..., None] * (0.82 + 0.36 * n1)[..., None]
    height = clump * 0.6 + leaf * 0.35 + n4 * 0.15
    save_color(name + "_base.png", col)
    save_normal(name + "_normal.png", height, 1.3)
    print("saved", name)


if __name__ == "__main__":
    gen_stone("stone_wall", base=(0.54, 0.47, 0.37), mortar=(0.18, 0.19, 0.21), moss=0.28, rows=4, seed=7)
    gen_stone("stone_dark", base=(0.34, 0.38, 0.44), mortar=(0.12, 0.14, 0.18), moss=0.24, rows=4, seed=27)
    gen_cobble()
    gen_wood("wood_planks")
    gen_wood("wood_crate", base=(0.50, 0.34, 0.19), dark=(0.22, 0.14, 0.08), seed=57, planks=4)
    gen_straw()
    gen_shingles()
    gen_dirt()
    gen_grass()
    gen_iron()
    gen_trim()
    gen_stained_glass()
    gen_rose_window()
    gen_foliage("foliage", base=(0.165, 0.285, 0.105), accent=(0.255, 0.395, 0.155), dark=(0.070, 0.125, 0.045), seed=501)
    gen_foliage("foliage_light", base=(0.205, 0.335, 0.130), accent=(0.310, 0.450, 0.180), dark=(0.090, 0.150, 0.055), seed=511)
    gen_foliage("foliage_dark", base=(0.105, 0.195, 0.075), accent=(0.165, 0.280, 0.110), dark=(0.045, 0.085, 0.032), seed=521)
    print("ALL DONE ->", OUT)
