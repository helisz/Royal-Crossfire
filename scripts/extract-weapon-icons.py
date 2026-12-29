#!/usr/bin/env python3
"""
Extract the 6 Royal Crossfire steampunk weapon illustrations from a magenta-backed
sprite sheet into:
  - public/guns/{pistol,smg,shotgun,rifle,sniper,lmg}.png        (1024x512 RGBA, facing right, uniform scale)
  - public/guns/small/{pistol,smg,shotgun,rifle,sniper,lmg}.png  (512x256 RGBA, facing right, uniform scale)
  - public/guns/{...}.svg                                        (1024x512 #2B241E vector silhouette)
  - public/guns/small/{...}.svg                                  (512x256 #2B241E vector silhouette)

Uses uniform scaling across all 6 weapons so silhouettes and artwork preserve true
relative weapon proportions (pistol compact, SMG/shotgun mid, rifle/sniper/HMG full).
"""
from __future__ import annotations

import math
import os
import sys
from collections import deque
from pathlib import Path
from PIL import Image, ImageFilter

WEAPON_ORDER = ['pistol', 'smg', 'shotgun', 'rifle', 'sniper', 'lmg']
BG_R, BG_G, BG_B = 126.0, 0.0, 126.0
INK_HEX = '#2B241E'

FULL_W, FULL_H = 1024, 512
SMALL_W, SMALL_H = 512, 256
TARGET_MAX_W = 956  # leaves >=34px horizontal margin on 1024px canvas
TARGET_MAX_H = 420  # leaves >=46px vertical margin on 512px canvas


def purple_metric(r: int, g: int, b: int) -> int:
    """High (~126) on magenta background, <= 10 on warm wood/brass/steel/ink."""
    return min(r, b) - g


def find_weapon_bands(im: Image.Image) -> list[tuple[int, int, int, int]]:
    """Locate the 6 horizontal weapon bands and their tight bounding boxes."""
    w, h = im.size
    px = im.load()
    row_fg = [0] * h
    for y in range(h):
        c = 0
        for x in range(w):
            r, g, b = px[x, y]
            if purple_metric(r, g, b) < 70:
                c += 1
        row_fg[y] = c

    bands: list[tuple[int, int]] = []
    in_band = False
    start = 0
    for y, c in enumerate(row_fg):
        if c > 12 and not in_band:
            in_band = True
            start = y
        elif c <= 12 and in_band:
            in_band = False
            if y - start > 40:
                bands.append((start, y - 1))
    if in_band and h - start > 40:
        bands.append((start, h - 1))

    if len(bands) != len(WEAPON_ORDER):
        raise RuntimeError(f'Expected {len(WEAPON_ORDER)} weapon rows, found {len(bands)}: {bands}')

    boxes: list[tuple[int, int, int, int]] = []
    for y0, y1 in bands:
        x0, x1 = w, 0
        for y in range(y0, y1 + 1):
            for x in range(w):
                r, g, b = px[x, y]
                if purple_metric(r, g, b) < 70:
                    if x < x0:
                        x0 = x
                    if x > x1:
                        x1 = x
        # Add 6px padding around raw crop for clean edge anti-aliasing
        boxes.append((max(0, x0 - 6), max(0, y0 - 6), min(w, x1 + 7), min(h, y1 + 7)))
    return boxes


def remove_magenta_bg(crop_rgb: Image.Image) -> Image.Image:
    """
    Remove solid magenta background (including interior holes like trigger guards
    and carry handles) with smooth edge alpha and background spill de-fringing.
    """
    w, h = crop_rgb.size
    src = crop_rgb.load()

    # Step 1: Identify definite background seeds (high purple metric & low green).
    bg_seed = bytearray(w * h)
    for y in range(h):
        row = y * w
        for x in range(w):
            r, g, b = src[x, y]
            m = purple_metric(r, g, b)
            if m >= 82 and g <= 48 and abs(r - b) <= 50:
                bg_seed[row + x] = 1

    # Step 2: Remove tiny isolated false background seeds (< 12 pixels) inside gun details.
    visited = bytearray(w * h)
    for idx in range(w * h):
        if not bg_seed[idx] or visited[idx]:
            continue
        q = deque([idx])
        visited[idx] = 1
        comp = [idx]
        touches_border = False
        while q:
            cur = q.popleft()
            cy, cx = divmod(cur, w)
            if cx == 0 or cy == 0 or cx == w - 1 or cy == h - 1:
                touches_border = True
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= nx < w and 0 <= ny < h:
                    nidx = ny * w + nx
                    if bg_seed[nidx] and not visited[nidx]:
                        visited[nidx] = 1
                        q.append(nidx)
                        comp.append(nidx)
        if not touches_border and len(comp) < 12:
            for cidx in comp:
                bg_seed[cidx] = 0

    # Step 3: Compute distance (up to 4px) from definite background seeds so
    # semi-transparent edge matting only touches real boundaries, never gun interiors.
    dist = bytearray([255] * (w * h))
    q = deque()
    for idx in range(w * h):
        if bg_seed[idx]:
            dist[idx] = 0
            q.append(idx)
    while q:
        cur = q.popleft()
        d = dist[cur]
        if d >= 4:
            continue
        cy, cx = divmod(cur, w)
        nd = d + 1
        for ny, nx in (
            (cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1),
            (cy - 1, cx - 1), (cy - 1, cx + 1), (cy + 1, cx - 1), (cy + 1, cx + 1),
        ):
            if 0 <= nx < w and 0 <= ny < h:
                nidx = ny * w + nx
                if dist[nidx] > nd:
                    dist[nidx] = nd
                    q.append(nidx)

    # Step 4: Build clean RGBA with un-premultiplied de-fringed RGB on boundary pixels.
    out = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    dst = out.load()
    m_low = 16.0
    m_high = 104.0

    for y in range(h):
        row = y * w
        for x in range(w):
            r, g, b = src[x, y]
            d = dist[row + x]
            m = float(purple_metric(r, g, b))

            if d == 0 and m >= 94.0:
                dst[x, y] = (0, 0, 0, 0)
                continue

            if d <= 3 and m > m_low:
                # Smooth alpha ramp from purple metric
                t = (m - m_low) / (m_high - m_low)
                t = max(0.0, min(1.0, t))
                alpha_f = 1.0 - t
                if alpha_f <= 0.04:
                    dst[x, y] = (0, 0, 0, 0)
                    continue

                # Unmix magenta background color: C = a*F + (1-a)*B => F = (C - (1-a)*B) / a
                inv_a = 1.0 - alpha_f
                fr = (r - inv_a * BG_R) / alpha_f
                fg = (g - inv_a * BG_G) / alpha_f
                fb = (b - inv_a * BG_B) / alpha_f

                # Additional magenta spill suppression along dark ink outline
                spill = max(0.0, min(fr, fb) - fg)
                if spill > 0.0:
                    fr -= spill * 0.92
                    fb -= spill * 0.92

                cr = int(max(0, min(255, round(fr))))
                cg = int(max(0, min(255, round(fg))))
                cb = int(max(0, min(255, round(fb))))
                ca = int(max(0, min(255, round(alpha_f * 255.0))))
                dst[x, y] = (cr, cg, cb, ca)
            else:
                # Solid foreground pixel; gently suppress any JPEG purple bleed on immediate edge
                if d <= 3 and m > 6.0:
                    spill = m - 4.0
                    r = int(max(0, r - spill * 0.85))
                    b = int(max(0, b - spill * 0.85))
                dst[x, y] = (r, g, b, 255)

    return out


def place_on_canvas(
    rgba: Image.Image,
    scale: float,
    canvas_w: int,
    canvas_h: int,
) -> Image.Image:
    """Flip horizontally (face right), scale uniformly, and center on canvas."""
    bbox = rgba.getbbox()
    if bbox is None:
        raise RuntimeError('Empty weapon alpha after background removal')
    tight = rgba.crop(bbox).transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    tw, th = tight.size
    nw = max(1, int(round(tw * scale)))
    nh = max(1, int(round(th * scale)))
    resized = tight.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new('RGBA', (canvas_w, canvas_h), (0, 0, 0, 0))
    ox = (canvas_w - nw) // 2
    oy = (canvas_h - nh) // 2
    canvas.paste(resized, (ox, oy), resized)
    return canvas


def extract_marching_squares_loops(alpha_img: Image.Image, threshold: int = 128) -> list[list[tuple[float, float]]]:
    """
    Trace closed vector contours (outer boundaries + interior holes) from an alpha mask
    using Marching Squares on a 1px-padded binary grid.
    """
    w, h = alpha_img.size
    px = alpha_img.load()

    # Build 1px padded binary mask so contours never hit the canvas edge
    gw, gh = w + 2, h + 2
    grid = bytearray(gw * gh)
    for y in range(h):
        row = (y + 1) * gw + 1
        for x in range(w):
            if px[x, y] >= threshold:
                grid[row + x] = 1

    # Remove tiny interior speckles/holes (< 14 px) so silhouettes read cleanly at small sizes
    # 1) Small foreground islands
    vis = bytearray(gw * gh)
    for idx in range(gw * gh):
        if not grid[idx] or vis[idx]:
            continue
        q = deque([idx])
        vis[idx] = 1
        comp = [idx]
        while q:
            cur = q.popleft()
            cy, cx = divmod(cur, gw)
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= nx < gw and 0 <= ny < gh:
                    nidx = ny * gw + nx
                    if grid[nidx] and not vis[nidx]:
                        vis[nidx] = 1
                        q.append(nidx)
                        comp.append(nidx)
        if len(comp) < 20:
            for cidx in comp:
                grid[cidx] = 0

    # 2) Tiny interior holes (< 18 px)
    vis = bytearray(gw * gh)
    for idx in range(gw * gh):
        if grid[idx] or vis[idx]:
            continue
        q = deque([idx])
        vis[idx] = 1
        comp = [idx]
        touches_border = False
        while q:
            cur = q.popleft()
            cy, cx = divmod(cur, gw)
            if cx == 0 or cy == 0 or cx == gw - 1 or cy == gh - 1:
                touches_border = True
            for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                if 0 <= nx < gw and 0 <= ny < gh:
                    nidx = ny * gw + nx
                    if not grid[nidx] and not vis[nidx]:
                        vis[nidx] = 1
                        q.append(nidx)
                        comp.append(nidx)
        if not touches_border and len(comp) < 18:
            for cidx in comp:
                grid[cidx] = 1

    # Marching squares segments keyed by start half-grid integer coordinates (2x space)
    # Edges of cell (x, y) with corners TL=(x,y), TR=(x+1,y), BR=(x+1,y+1), BL=(x,y+1):
    # top:    (2x+1, 2y)
    # right:  (2x+2, 2y+1)
    # bottom: (2x+1, 2y+2)
    # left:   (2x,   2y+1)
    # Oriented consistently so foreground is on the right of each directed segment.
    adj: dict[tuple[int, int], list[tuple[int, int]]] = {}

    def add_seg(p0: tuple[int, int], p1: tuple[int, int]) -> None:
        adj.setdefault(p0, []).append(p1)

    for y in range(gh - 1):
        r0 = y * gw
        r1 = (y + 1) * gw
        for x in range(gw - 1):
            tl = grid[r0 + x]
            tr = grid[r0 + x + 1]
            br = grid[r1 + x + 1]
            bl = grid[r1 + x]
            case = (tl << 3) | (tr << 2) | (br << 1) | bl
            if case == 0 or case == 15:
                continue
            top = (2 * x + 1, 2 * y)
            right = (2 * x + 2, 2 * y + 1)
            bottom = (2 * x + 1, 2 * y + 2)
            left = (2 * x, 2 * y + 1)
            if case == 1:
                add_seg(left, bottom)
            elif case == 2:
                add_seg(bottom, right)
            elif case == 3:
                add_seg(left, right)
            elif case == 4:
                add_seg(right, top)
            elif case == 5:
                add_seg(left, top)
                add_seg(right, bottom)
            elif case == 6:
                add_seg(bottom, top)
            elif case == 7:
                add_seg(left, top)
            elif case == 8:
                add_seg(top, left)
            elif case == 9:
                add_seg(top, bottom)
            elif case == 10:
                add_seg(top, right)
                add_seg(bottom, left)
            elif case == 11:
                add_seg(top, right)
            elif case == 12:
                add_seg(right, left)
            elif case == 13:
                add_seg(right, bottom)
            elif case == 14:
                add_seg(bottom, left)

    # Stitch directed edges into closed loops
    loops: list[list[tuple[float, float]]] = []
    while adj:
        start = next(iter(adj))
        loop_raw = [start]
        cur = start
        while True:
            nbrs = adj.get(cur)
            if not nbrs:
                break
            nxt = nbrs.pop()
            if not nbrs:
                del adj[cur]
            if nxt == start:
                break
            loop_raw.append(nxt)
            cur = nxt
        if len(loop_raw) >= 4:
            # Convert from 2x padded coords back to original pixel coordinates
            loops.append([((px2 / 2.0) - 0.5, (py2 / 2.0) - 0.5) for px2, py2 in loop_raw])

    return loops


def rdp_closed(pts: list[tuple[float, float]], eps: float) -> list[tuple[float, float]]:
    """Ramer-Douglas-Peucker simplification for a closed polygon."""
    if len(pts) <= 4:
        return pts

    def perp_dist(p: tuple[float, float], a: tuple[float, float], b: tuple[float, float]) -> float:
        dx, dy = b[0] - a[0], b[1] - a[1]
        if dx == 0.0 and dy == 0.0:
            return math.hypot(p[0] - a[0], p[1] - a[1])
        return abs(dy * p[0] - dx * p[1] + b[0] * a[1] - b[1] * a[0]) / math.hypot(dx, dy)

    def rdp(seq: list[tuple[float, float]]) -> list[tuple[float, float]]:
        if len(seq) <= 2:
            return seq
        a, b = seq[0], seq[-1]
        max_d = -1.0
        idx = 0
        for i in range(1, len(seq) - 1):
            d = perp_dist(seq[i], a, b)
            if d > max_d:
                max_d = d
                idx = i
        if max_d > eps:
            left = rdp(seq[:idx + 1])
            right = rdp(seq[idx:])
            return left[:-1] + right
        return [a, b]

    # Split at the two farthest points for stable closed simplification
    p0 = pts[0]
    far_idx = max(range(1, len(pts)), key=lambda i: (pts[i][0] - p0[0]) ** 2 + (pts[i][1] - p0[1]) ** 2)
    h1 = rdp(pts[:far_idx + 1])
    h2 = rdp(pts[far_idx:] + [pts[0]])
    merged = h1[:-1] + h2[:-1]
    return merged


def polygon_area(pts: list[tuple[float, float]]) -> float:
    a = 0.0
    n = len(pts)
    for i in range(n):
        x1, y1 = pts[i]
        x2, y2 = pts[(i + 1) % n]
        a += x1 * y2 - x2 * y1
    return abs(a) * 0.5


def build_silhouette_svg(rgba: Image.Image, canvas_w: int, canvas_h: int, eps: float = 1.0) -> str:
    """Create a crisp proportional vector silhouette SVG from the RGBA weapon mask."""
    alpha = rgba.getchannel('A')
    # Light 3x3 median/smooth pass removes single-pixel staircase jaggies before tracing
    smooth_alpha = alpha.filter(ImageFilter.GaussianBlur(radius=0.6))
    loops = extract_marching_squares_loops(smooth_alpha, threshold=120)

    path_parts: list[str] = []
    min_area = 16.0 * (canvas_w / 1024.0) ** 2
    for loop in loops:
        if polygon_area(loop) < min_area:
            continue
        simp = rdp_closed(loop, eps)
        if len(simp) < 3:
            continue
        coords = [f'{x:.1f},{y:.1f}' for x, y in simp]
        path_parts.append('M' + coords[0] + 'L' + 'L'.join(coords[1:]) + 'Z')

    d_attr = ''.join(path_parts)
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{canvas_w}" height="{canvas_h}" '
        f'viewBox="0 0 {canvas_w} {canvas_h}" preserveAspectRatio="xMidYMid meet">'
        f'<metadata>Proportional vector silhouette derived from Royal Crossfire steampunk weapon artwork</metadata>'
        f'<path fill="{INK_HEX}" fill-rule="evenodd" d="{d_attr}"/>'
        f'</svg>\n'
    )


def main() -> None:
    if len(sys.argv) < 2:
        print(f'Usage: {sys.argv[0]} <source-sheet.jpeg> [out-dir]', file=sys.stderr)
        sys.exit(1)

    src_path = Path(sys.argv[1])
    out_dir = Path(sys.argv[2]) if len(sys.argv) >= 3 else Path('public/guns')
    small_dir = out_dir / 'small'
    out_dir.mkdir(parents=True, exist_ok=True)
    small_dir.mkdir(parents=True, exist_ok=True)

    sheet = Image.open(src_path).convert('RGB')
    boxes = find_weapon_bands(sheet)

    # First pass: extract clean RGBA crops and measure tight widths/heights
    crops: dict[str, Image.Image] = {}
    max_w = 0
    max_h = 0
    for name, box in zip(WEAPON_ORDER, boxes):
        raw_crop = sheet.crop(box)
        rgba = remove_magenta_bg(raw_crop)
        bbox = rgba.getbbox()
        if not bbox:
            raise RuntimeError(f'Empty bbox for {name}')
        tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
        max_w = max(max_w, tw)
        max_h = max(max_h, th)
        crops[name] = rgba
        print(f'[extract] {name:8s}: tight={tw:4d}x{th:3d} (aspect={tw/th:.2f})')

    # Single uniform scale shared across all 6 weapons to preserve realistic proportions!
    full_scale = min(TARGET_MAX_W / max_w, TARGET_MAX_H / max_h)
    small_scale = full_scale * (SMALL_W / FULL_W)
    print(f'[scale]   full_scale={full_scale:.4f}, small_scale={small_scale:.4f}')

    for name in WEAPON_ORDER:
        rgba = crops[name]
        full_png = place_on_canvas(rgba, full_scale, FULL_W, FULL_H)
        small_png = place_on_canvas(rgba, small_scale, SMALL_W, SMALL_H)

        full_png_path = out_dir / f'{name}.png'
        small_png_path = small_dir / f'{name}.png'
        full_png.save(full_png_path, format='PNG', optimize=True)
        small_png.save(small_png_path, format='PNG', optimize=True)

        full_svg = build_silhouette_svg(full_png, FULL_W, FULL_H, eps=0.95)
        small_svg = build_silhouette_svg(small_png, SMALL_W, SMALL_H, eps=0.65)
        (out_dir / f'{name}.svg').write_text(full_svg, encoding='utf-8')
        (small_dir / f'{name}.svg').write_text(small_svg, encoding='utf-8')

        fb = full_png.getbbox()
        fw, fh = fb[2] - fb[0], fb[3] - fb[1]
        print(
            f'[wrote]   {name:8s}: placed={fw:3d}x{fh:3d} ({fw/FULL_W*100:4.1f}%W x {fh/FULL_H*100:4.1f}%H) '
            f'png={full_png_path.stat().st_size//1024}KB svg={len(full_svg)//1024}KB'
        )


if __name__ == '__main__':
    main()
