#!/usr/bin/env python3
"""Bake direct sun visibility (R), sky diffuse AO (G), and short-range contact AO (B)
for the 40m x 40m Royal Dock (mapId: 'shipment') arena into public/maps/shipment_light.png.

Matches the exact RGB channel contract of de_castle_light.png so royalDockArt.ts can
multiply the baked light wash onto the timber/stone dock floor via onBeforeCompile.
"""
import math
import struct
import zlib
from pathlib import Path

SIZE = 512  # Crisp ground lightmap matching DE_CASTLE detail.
SPAN = 48.0  # Covers [-24, +24] m (slightly wider than SHIPMENT_DECK_HALF = 23.2).
HALF = SPAN * 0.5

# Exact geometry mirrored from src/game/world/shipmentData.ts (x, z, w, d, h, rotDeg).
CONTAINERS = [
    # Central 2x2 towers (4 layers = 12m tall)
    (-5.0, -5.0, 7.3, 5.2, 12.0, 0.0),
    (5.9, -4.9, 7.0, 5.2, 12.0, 0.0),
    (-5.2, 4.5, 7.4, 5.3, 12.0, 0.0),
    (5.9, 4.8, 7.3, 5.4, 12.0, 0.0),
    # North & south pairs
    (0.0, -13.4, 7.4, 3.1, 3.0, 0.0),
    (0.9, -17.1, 7.2, 3.0, 3.14, 15.0),
    (0.6, 13.1, 7.4, 3.1, 3.0, 0.0),
    (0.9, 16.9, 7.2, 3.0, 3.14, -16.0),
    # West & east pairs
    (-18.5, -0.2, 7.6, 2.7, 3.0, 90.0),
    (-15.4, -0.2, 7.6, 2.6, 3.14, 86.0),
    (15.4, -0.2, 7.6, 2.6, 3.0, 90.0),
    (18.4, -0.2, 7.6, 2.7, 3.14, 94.0),
    # NE annex & crates
    (10.1, -6.5, 1.3, 1.3, 2.4, 0.0),
    (-12.7, -12.2, 1.8, 1.6, 1.0, 12.0),
    (-8.0, -12.8, 3.2, 1.2, 1.0, -50.0),
    (13.1, -12.6, 4.2, 1.3, 1.0, 36.0),
    (15.0, 8.0, 1.6, 1.5, 1.0, 14.0),
    (14.4, 13.6, 2.8, 1.2, 1.0, -18.0),
    (-13.3, 13.0, 3.2, 1.2, 1.0, -52.0),
    # Corner collidable debris crates
    (-18.3, -17.5, 1.1, 1.0, 0.9, 12.0),
    (-17.15, -18.55, 0.75, 0.75, 0.62, -18.0),
    (18.2, -17.8, 1.0, 0.9, 0.85, -10.0),
    (17.1, -18.6, 0.7, 0.7, 0.55, 22.0),
    (18.1, 17.8, 1.0, 0.9, 0.85, -12.0),
    (17.0, 18.55, 0.7, 0.7, 0.55, 20.0),
]

BARRELS = [
    (-9.6, -6.8, 0.45, 1.0),
    (-9.4, 3.3, 0.45, 1.0),
    (10.0, 7.5, 0.45, 1.0),
    (-16.35, -17.75, 0.32, 0.86),
    (16.3, -17.45, 0.32, 0.86),
    (16.3, 17.5, 0.32, 0.86),
]

# Precompute rotated OBB data for fast ray-box intersection in XZ + Y.
OBBS = []
for x, z, w, d, h, rot_deg in CONTAINERS:
    rad = math.radians(rot_deg)
    OBBS.append((x, z, w * 0.5, d * 0.5, h, math.cos(rad), math.sin(rad)))

# Irregular low stone seawalls (average height ~1.65m around [-20, 20]).
WALLS = [
    (-21.0, 0.0, 0.75, 22.0, 1.65, 1.0, 0.0),
    (21.0, 0.0, 0.75, 22.0, 1.65, 1.0, 0.0),
    (0.0, -21.0, 22.0, 0.75, 1.65, 1.0, 0.0),
    (0.0, 21.0, 22.0, 0.75, 1.65, 1.0, 0.0),
]
ALL_BOXES = OBBS + WALLS


def norm3(vx, vy, vz):
    inv = 1.0 / math.sqrt(vx * vx + vy * vy + vz * vz)
    return (vx * inv, vy * inv, vz * inv)


# Exact match to World.ts setupLights(): sun.position.set(26, 24, 28) -> target (0, 0, 0).
SUN = norm3(26.0, 24.0, 28.0)
SKY = [
    norm3(math.cos(i * math.pi / 4.0 + 0.28), 0.56 + (i % 2) * 0.57, math.sin(i * math.pi / 4.0 + 0.28))
    for i in range(8)
]


def ray_hit_dist(ox, oy, oz, dx, dy, dz, max_t):
    best = max_t
    hit = False
    for cx, cz, hw, hd, h, c, s in ALL_BOXES:
        if oy > h and dy >= 0.0:
            continue
        # Slab Y first (cheapest reject)
        if abs(dy) > 1e-6:
            t1 = -oy / dy
            t2 = (h - oy) / dy
            if t1 > t2:
                t1, t2 = t2, t1
            tmin, tmax = t1, t2
        else:
            if oy < 0.0 or oy > h:
                continue
            tmin, tmax = 0.0, best
        if tmax < 0.0 or tmin > best:
            continue
        # Transform origin/dir into box local XZ
        rx = ox - cx
        rz = oz - cz
        lx = rx * c + rz * s
        lz = -rx * s + rz * c
        ldx = dx * c + dz * s
        ldz = -dx * s + dz * c

        if abs(ldx) > 1e-6:
            tx1 = (-hw - lx) / ldx
            tx2 = (hw - lx) / ldx
            if tx1 > tx2:
                tx1, tx2 = tx2, tx1
            if tx1 > tmin:
                tmin = tx1
            if tx2 < tmax:
                tmax = tx2
            if tmin > tmax or tmax < 0.0 or tmin > best:
                continue
        elif abs(lx) > hw:
            continue

        if abs(ldz) > 1e-6:
            tz1 = (-hd - lz) / ldz
            tz2 = (hd - lz) / ldz
            if tz1 > tz2:
                tz1, tz2 = tz2, tz1
            if tz1 > tmin:
                tmin = tz1
            if tz2 < tmax:
                tmax = tz2
            if tmin > tmax or tmax < 0.0 or tmin > best:
                continue
        elif abs(lz) > hd:
            continue

        if tmin >= 0.01 and tmin < best:
            best = tmin
            hit = True

    return best if hit else None


def blur_channel(grid, size, step):
    tmp = [0.0] * (size * size)
    # Horizontal tent filter
    for j in range(size):
        row = j * size
        for i in range(size):
            il = i - step if i >= step else 0
            ir = i + step if i + step < size else size - 1
            tmp[row + i] = (grid[row + il] + 2.0 * grid[row + i] + grid[row + ir]) * 0.25
    # Vertical tent filter
    out = [0.0] * (size * size)
    for j in range(size):
        jl = (j - step if j >= step else 0) * size
        jc = j * size
        jr = (j + step if j + step < size else size - 1) * size
        for i in range(size):
            out[jc + i] = (tmp[jl + i] + 2.0 * tmp[jc + i] + tmp[jr + i]) * 0.25
    return out


def main():
    n = SIZE * SIZE
    r_ch = [1.0] * n
    g_ch = [1.0] * n
    b_ch = [1.0] * n
    step_xz = SPAN / SIZE
    sun_x, sun_y, sun_z = SUN

    for j in range(SIZE):
        z = (j + 0.5) * step_xz - HALF
        row = j * SIZE
        for i in range(SIZE):
            x = (i + 0.5) * step_xz - HALF
            idx = row + i
            oy = 0.095
            r_ch[idx] = 0.0 if ray_hit_dist(x, oy, z, sun_x, sun_y, sun_z, 45.0) is not None else 1.0
            blocked = 0.0
            close = 0.0
            for dx, dy, dz in SKY:
                d = ray_hit_dist(x, oy, z, dx, dy, dz, 10.0)
                if d is not None:
                    blocked += 1.0 - d * 0.06
                    close += max(0.0, 1.0 - d * 0.72)
            # Soft contact darkening near barrels
            for bx, bz, br, _bh in BARRELS:
                dd = math.hypot(x - bx, z - bz) - br
                if dd < 0.9:
                    close = max(close, (1.0 - max(0.0, dd) / 0.9) * 3.8)
            g_ch[idx] = max(0.0, 1.0 - blocked / 8.0)
            b_ch[idx] = max(0.0, 1.0 - close / 8.0)

    r_ch = blur_channel(r_ch, SIZE, 1)
    for st in (1, 2, 4):
        g_ch = blur_channel(g_ch, SIZE, st)
    for st in (1, 2):
        b_ch = blur_channel(b_ch, SIZE, st)

    rows = bytearray()
    for j in range(SIZE):
        rows.append(0)
        row = j * SIZE
        for i in range(SIZE):
            idx = row + i
            rows.append(int(max(0, min(255, round(r_ch[idx] * 255.0)))))
            rows.append(int(max(0, min(255, round(g_ch[idx] * 255.0)))))
            rows.append(int(max(0, min(255, round(b_ch[idx] * 255.0)))))

    def chunk(tag, data):
        return struct.pack('>I', len(data)) + tag + data + struct.pack('>I', zlib.crc32(tag + data) & 0xFFFFFFFF)

    png = (
        b'\x89PNG\r\n\x1a\n'
        + chunk(b'IHDR', struct.pack('>IIBBBBB', SIZE, SIZE, 8, 2, 0, 0, 0))
        + chunk(b'IDAT', zlib.compress(bytes(rows), 9))
        + chunk(b'IEND', b'')
    )
    out = Path(__file__).resolve().parents[1] / 'public/maps/shipment_light.png'
    out.write_bytes(png)
    print(f'Baked {out} ({len(png)} bytes, {SIZE}x{SIZE})')


if __name__ == '__main__':
    main()
