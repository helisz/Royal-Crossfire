#!/usr/bin/env python3
"""Generate hand-painted 512px atlases for the first-person arms variants."""
import json, math, os, random
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
LAYOUT = json.load(open(os.path.join(HERE, 'atlas_layout.json')))
OUT_DIR = os.path.join(HERE, 'textures')
os.makedirs(OUT_DIR, exist_ok=True)

SIZE = LAYOUT['size']


def lerp(a, b, t):
    return tuple(int(round(a[i] + (b[i] - a[i]) * t)) for i in range(3))


def region_px(rect):
    u0, v0, u1, v1 = rect
    left = int(round(u0 * SIZE))
    right = int(round(u1 * SIZE))
    top = int(round((1.0 - v1) * SIZE))
    bottom = int(round((1.0 - v0) * SIZE))
    return left, top, right, bottom


def paint_region(region, pal, rng):
    l, t, r, b = region_px(LAYOUT['regions'][region])
    rw, rh = r - l, b - t
    base, hi, lo = pal['base'], pal['hi'], pal['lo']
    img = Image.new('RGB', (rw, rh), tuple(base))
    d = ImageDraw.Draw(img, 'RGBA')

    # Gradient wash (lighter upper-left, darker lower-right) to keep paint readable under toon bands.
    px = img.load()
    for yy in range(rh):
        fy = yy / max(1, rh - 1)
        for xx in range(rw):
            fx = xx / max(1, rw - 1)
            g = 0.5 + 0.5 * (1.0 - fy) - 0.35 * fx
            g = max(0.0, min(1.0, g))
            c = lerp(lo, base, min(1.0, g * 1.45)) if g < 0.68 else lerp(base, hi, (g - 0.68) / 0.32 * 0.55)
            px[xx, yy] = c

    # Broad painterly strokes.
    for _ in range(max(8, (rw * rh) // 2600)):
        x0 = rng.randint(-rw // 4, rw + rw // 4)
        y0 = rng.randint(-rh // 4, rh + rh // 4)
        length = rng.randint(max(10, rw // 7), max(16, rw // 2))
        angle = rng.choice([-0.35, -0.1, 0.0, 0.15, 0.45]) + rng.uniform(-0.18, 0.18)
        dx, dy = math.cos(angle) * length, math.sin(angle) * length
        col = hi if rng.random() < 0.52 else lo
        alpha = rng.randint(18, 46)
        width = rng.randint(2, max(4, rh // 22))
        d.line([(x0, y0), (x0 + dx, y0 + dy)], fill=(*col, alpha), width=width)

    # Region-specific hand-painted detail.
    if region in ('glove', 'panel', 'dark'):
        n = 2 if rw < 180 else 3
        for i in range(1, n + 1):
            y = int(rh * i / (n + 1)) + rng.randint(-4, 4)
            d.line([(4, y), (rw - 4, y + rng.randint(-3, 3))], fill=(*lo, 150), width=3)
            d.line([(4, y - 2), (rw - 4, y - 2)], fill=(*hi, 55), width=1)
            for sx in range(12, rw - 8, 18):
                d.line([(sx, y + 3), (sx + 7, y + 3)], fill=(*hi, 130), width=2)
        for _ in range(rw // 28):
            x = rng.randint(4, max(5, rw - 8)); y = rng.randint(4, max(5, rh - 4))
            d.line([(x, y), (x + rng.randint(4, 12), y + rng.randint(-4, 4))], fill=(*hi, 95), width=2)
    elif region in ('metal', 'plate'):
        for _ in range(rw // 3):
            y = rng.randint(0, rh - 1)
            x0 = rng.randint(-20, max(1, rw - 20))
            x1 = min(rw, x0 + rng.randint(18, max(30, rw // 2)))
            col = hi if rng.random() < 0.55 else lo
            d.line([(max(0, x0), y), (x1, y)], fill=(*col, rng.randint(20, 70)), width=rng.choice([1, 1, 2]))
        d.rectangle([0, 0, rw - 1, 5], fill=(*hi, 60))
        d.rectangle([0, rh - 8, rw - 1, rh - 1], fill=(*lo, 90))
        if region == 'metal':
            for cx, cy in [(rw * 0.18, rh * 0.28), (rw * 0.82, rh * 0.28),
                           (rw * 0.18, rh * 0.74), (rw * 0.82, rh * 0.74)]:
                cx, cy = int(cx), int(cy)
                d.ellipse([cx - 5, cy - 5, cx + 5, cy + 5], fill=(*lo, 210))
                d.ellipse([cx - 3, cy - 4, cx + 2, cy + 1], fill=(*hi, 190))
    elif region == 'accent':
        for _ in range(5):
            y = rng.randint(4, max(5, rh - 4))
            d.line([(0, y), (rw, y)], fill=(*lo, 45), width=rng.randint(2, 5))
        d.rectangle([0, int(rh * 0.3), rw, int(rh * 0.44)], fill=(*hi, 80))
        d.line([(0, 6), (rw, 6)], fill=(*hi, 100), width=3)
        d.line([(0, rh - 7), (rw, rh - 7)], fill=(*lo, 130), width=4)
    elif region == 'cloth':
        step = 9
        for x in range(3, rw, step):
            d.line([(x, 0), (x, rh)], fill=(*lo, 34), width=1)
        for y in range(3, rh, step):
            d.line([(0, y), (rw, y)], fill=(*hi, 26), width=1)
        for _ in range(6):
            x = rng.randint(6, max(7, rw - 6))
            d.line([(x, 2), (x + rng.randint(-10, 10), rh - 2)], fill=(*lo, 48), width=rng.randint(2, 4))
    elif region == 'wraps':
        band = max(10, rh // 7)
        for yy in range(-band, rh + band, band):
            d.line([(0, yy), (rw, yy + rng.randint(-3, 3))], fill=(*lo, 140), width=3)
            d.line([(0, yy + 3), (rw, yy + 3 + rng.randint(-2, 2))], fill=(*hi, 90), width=2)
        for _ in range(10):
            x = rng.randint(4, max(5, rw - 8)); y = rng.randint(4, max(5, rh - 4))
            d.line([(x, y), (x + rng.randint(6, 16), y + rng.randint(-2, 2))], fill=(*hi, 80), width=2)
    elif region == 'skin':
        for _ in range(rw // 22):
            x = rng.randint(4, max(5, rw - 4)); y = rng.randint(4, max(5, rh - 4))
            d.ellipse([x - 2, y - 2, x + 2, y + 2], fill=(*lo, 45))
        for _ in range(rw // 14):
            x = rng.randint(8, max(9, rw - 8)); y = rng.randint(8, max(9, rh - 8))
            d.line([(x, y), (x + rng.randint(8, 18), y + rng.randint(-5, 5))], fill=(*hi, 50), width=3)
        d.line([(0, rh // 3), (rw, rh // 3 + rng.randint(-4, 4))], fill=(*lo, 42), width=3)

    for _ in range((rw * rh) // 650):
        x = rng.randint(0, max(0, rw - 1)); y = rng.randint(0, max(0, rh - 1))
        pr, pg, pb = img.getpixel((x, y))
        k = 0.88 + rng.random() * 0.22
        img.putpixel((x, y), (max(0, min(255, int(pr * k))), max(0, min(255, int(pg * k))), max(0, min(255, int(pb * k)))))

    return img.filter(ImageFilter.SMOOTH)

def build(variant, palettes):
    rng = random.Random(hash(variant) & 0xffffffff ^ 0x5eed)
    img = Image.new('RGB', (SIZE, SIZE), (32, 36, 42))
    # Paint regions from largest to smallest so seams stay clean.
    order = sorted(LAYOUT['regions'].keys(), key=lambda k: -(LAYOUT['regions'][k][2] - LAYOUT['regions'][k][0]) * (LAYOUT['regions'][k][3] - LAYOUT['regions'][k][1]))
    for region in order:
        reg_img = paint_region(region, palettes[variant][region], rng)
        l, t, r, b = region_px(LAYOUT['regions'][region])
        img.paste(reg_img, (l, t))
    out = os.path.join(OUT_DIR, f'fp_arms_{variant}.png')
    img.save(out)
    print('wrote', out)


if __name__ == '__main__':
    for v in LAYOUT['variants']:
        build(v, LAYOUT['variants'])
