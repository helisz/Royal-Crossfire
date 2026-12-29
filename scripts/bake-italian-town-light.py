#!/usr/bin/env python3
"""Bake direct sun visibility (R), sky diffuse AO (G), and short-range contact AO (B)
for the 72m x 48m Medieval Florence Italian Town arena into public/maps/italian_town_light.png.

Matches the exact RGB channel contract of de_castle_light.png and shipment_light.png,
with sun direction (+32, +26, +22) aligned to buildItalianTown.ts and viewmodel.ts.
North (-Z) is row 0, West (-X) is column 0 (flipY = false).
"""
import math
import struct
import zlib
from pathlib import Path

SIZE = 512
SPAN_X = 80.0  # Covers [-40, +40] m (playable [-36, +36])
SPAN_Z = 56.0  # Covers [-28, +28] m (playable [-24, +24])
HALF_X = SPAN_X * 0.5
HALF_Z = SPAN_Z * 0.5

ITALIAN_CASTLE_HEIGHT = 1.6
ITALIAN_LOGGIA_HEIGHT = 1.9
CASTLE_MIN_X = 15.6
CASTLE_MAX_Z = -9.6
LOGGIA = (1.8, 9.6, 8.0, 12.8)  # minX, maxX, minZ, maxZ


def ground_height_at(x: float, z: float) -> float:
    if x >= CASTLE_MIN_X and z <= CASTLE_MAX_Z:
        return ITALIAN_CASTLE_HEIGHT
    if LOGGIA[0] <= x <= LOGGIA[1] and LOGGIA[2] <= z <= LOGGIA[3]:
        return ITALIAN_LOGGIA_HEIGHT
    # Castle ramps: main, north, east
    if 8.4 <= x < 15.6 and -13.92 <= z <= -9.84:
        return max(0.0, min(ITALIAN_CASTLE_HEIGHT, ((x - 8.4) / 7.2) * ITALIAN_CASTLE_HEIGHT))
    if 7.2 <= x < 15.6 and -19.9 <= z <= -16.2:
        return max(0.0, min(ITALIAN_CASTLE_HEIGHT, ((x - 7.2) / 8.4) * ITALIAN_CASTLE_HEIGHT))
    if 20.4 <= x <= 24.72 and -9.6 < z <= -2.4:
        return max(0.0, min(ITALIAN_CASTLE_HEIGHT, ((-2.4 - z) / 7.2) * ITALIAN_CASTLE_HEIGHT))
    # Loggia staircases: west (x+) and east (x-)
    if -3.6 <= x < 1.8 and 9.2 <= z <= 11.8:
        return max(0.0, min(ITALIAN_LOGGIA_HEIGHT, ((x + 3.6) / 5.4) * ITALIAN_LOGGIA_HEIGHT))
    if 9.6 < x <= 15.0 and 9.2 <= z <= 11.8:
        return max(0.0, min(ITALIAN_LOGGIA_HEIGHT, ((15.0 - x) / 5.4) * ITALIAN_LOGGIA_HEIGHT))
    return 0.0


# Axis-aligned occluder boxes: (minX, maxX, minY, maxY, minZ, maxZ)
BOXES: list[tuple[float, float, float, float, float, float]] = []


def add_center_box(cx: float, base_y: float, cz: float, w: float, h: float, d: float) -> None:
    BOXES.append((cx - w * 0.5, cx + w * 0.5, base_y, base_y + h, cz - d * 0.5, cz + d * 0.5))


# 1. Florentine Palazzi (including pitched terracotta roof eaves mass)
HOUSES = [
    (-33.12, 2.16, 5.28, 13.44, 6.2, 0.0),
    (-26.64, -18.24, 10.56, 7.68, 6.4, 0.0),
    (-20.16, 3.84, 6.24, 7.2, 5.4, 0.0),
    (-21.12, -6.96, 7.2, 5.76, 5.6, 0.0),
    (-17.04, 13.68, 4.08, 6.72, 4.2, 0.0),
    (-6.3, -6.3, 5.0, 5.6, 6.0, 0.0),
    (2.6, -9.4, 4.8, 4.6, 5.8, 0.0),
    (-8.52, 11.04, 4.8, 5.52, 5.4, 0.0),
    (13.68, 3.36, 5.52, 6.72, 5.8, 0.0),
    (32.16, 2.88, 6.96, 12.72, 6.2, 0.0),
    (30.96, 15.12, 8.88, 7.44, 5.8, 0.0),
    (23.28, 19.2, 6.48, 6.0, 5.4, 0.0),
    (29.28, -18.0, 8.64, 7.44, 7.2, ITALIAN_CASTLE_HEIGHT),
]
for hx, hz, hw, hd, hh, by in HOUSES:
    add_center_box(hx, by, hz, hw, hh + 0.9, hd)

# Giotto Bell Tower shaft on NE Palazzo
add_center_box(29.28 - 8.64 * 0.26, ITALIAN_CASTLE_HEIGHT + 7.2, -18.0 + 7.44 * 0.12, 3.1, 11.5, 3.1)

# 2. NE Palazzo Courtyard raised terrace & curtain walls
BOXES.append((CASTLE_MIN_X, 36.0, 0.0, ITALIAN_CASTLE_HEIGHT, -24.0, CASTLE_MAX_Z))
for cx, cz, cw, cd, ch in [
    (15.6, -21.84, 1.8, 3.84, 5.1),
    (15.6, -15.15, 2.88, 1.7, 6.1),
    (17.88, -9.24, 4.56, 1.8, 5.1),
    (30.24, -9.24, 10.56, 1.8, 5.3),
]:
    add_center_box(cx, 0.0, cz, cw, ch, cd)

# 3. Florentine Loggia Terrace podium, balustrades, piers, and overhead roof canopy
BOXES.append((LOGGIA[0], LOGGIA[1], 0.0, ITALIAN_LOGGIA_HEIGHT, LOGGIA[2], LOGGIA[3]))
add_center_box(5.7, ITALIAN_LOGGIA_HEIGHT, 8.2, 7.6, 0.95, 0.36)
add_center_box(5.7, ITALIAN_LOGGIA_HEIGHT, 12.6, 7.6, 0.95, 0.36)
# Overhead Loggia frieze & terracotta roof (casts realistic arcade shade onto the terrace!)
BOXES.append((LOGGIA[0] - 0.2, LOGGIA[1] + 0.2, ITALIAN_LOGGIA_HEIGHT + 3.35, ITALIAN_LOGGIA_HEIGHT + 5.2, LOGGIA[2] - 0.2, LOGGIA[3] + 0.2))

# 4. Two stone portal arches (pillars + lintels)
for cx, by, cz, clear_w, clear_h, pw, depth, lh, axis in [
    (15.6, ITALIAN_CASTLE_HEIGHT, -11.88, 4.08, 3.0, 0.9, 1.8, 1.4, "z"),
    (-16.8, 0.0, -13.68, 4.08, 2.9, 0.84, 1.08, 1.2, "x"),
]:
    off = clear_w * 0.5 + pw * 0.5
    for s in (-1.0, 1.0):
        px = cx + s * off if axis == "x" else cx
        pz = cz if axis == "x" else cz + s * off
        add_center_box(px, by, pz, pw if axis == "x" else depth, clear_h, depth if axis == "x" else pw)
    span = clear_w + pw * 2.0
    add_center_box(cx, by + clear_h, cz, span if axis == "x" else depth, lh, depth if axis == "x" else span)

# 5. Piazza fountain, North ruins, crates, barrels & road-end barricades
add_center_box(3.6, 0.0, 0.0, 3.2, 0.92, 3.2)
add_center_box(3.6, 0.92, 0.0, 0.75, 1.5, 0.75)
for rx, rz, rw, rd, rh in [
    (-2.64, -16.32, 5.28, 1.2, 1.85),
    (3.84, -19.44, 5.04, 1.2, 2.3),
    (-10.32, -20.16, 3.6, 2.64, 2.8),
    (-5.76, -20.16, 1.92, 1.32, 0.98),
    (-21.6, 12.24, 1.92, 1.68, 0.98),
    (-29.04, 13.68, 1.68, 2.16, 0.96),
    (-13.92, -5.04, 1.92, 1.92, 1.0),
    (-15.36, -9.36, 1.68, 1.68, 0.96),
    (-9.0, -12.8, 2.0, 1.4, 0.98),
    (-0.72, -2.16, 1.8, 1.8, 0.98),
    (7.92, 3.12, 1.8, 1.8, 0.96),
    (1.44, 5.04, 2.16, 1.44, 0.95),
    (19.2, 5.52, 1.8, 1.8, 1.0),
    (23.76, 10.32, 1.68, 1.68, 0.96),
    (-4.08, 20.16, 2.16, 1.44, 0.96),
    (9.84, 21.12, 1.8, 1.68, 0.96),
    (15.8, 16.2, 1.6, 1.6, 0.95),
    (-34.32, -10.32, 2.16, 4.08, 2.7),
    (30.2, 22.4, 4.32, 1.44, 2.7),
]:
    add_center_box(rx, 0.0, rz, rw, rh, rd)

# 6. Perimeter Florentine city walls (N/E 3.1m) & low Arno riverbank parapets (W/S 1.38m)
add_center_box(0.0, 0.0, -25.2, 76.8, 3.1, 2.4)
add_center_box(37.2, 0.0, 0.0, 2.4, 3.1, 52.8)
add_center_box(-37.2, 0.0, 0.0, 2.4, 1.38, 52.8)
add_center_box(0.0, 0.0, 25.2, 76.8, 1.38, 2.4)


def ray_hits_any(ox: float, oy: float, oz: float, dx: float, dy: float, dz: float, max_t: float) -> bool:
    inv_x = 1.0 / dx if abs(dx) > 1e-8 else None
    inv_y = 1.0 / dy if abs(dy) > 1e-8 else None
    inv_z = 1.0 / dz if abs(dz) > 1e-8 else None
    for minx, maxx, miny, maxy, minz, maxz in BOXES:
        tmin = 0.05
        tmax = max_t
        if inv_x is None:
            if ox < minx or ox > maxx:
                continue
        else:
            t1 = (minx - ox) * inv_x
            t2 = (maxx - ox) * inv_x
            if t1 > t2:
                t1, t2 = t2, t1
            if t1 > tmin:
                tmin = t1
            if t2 < tmax:
                tmax = t2
            if tmin > tmax:
                continue

        if inv_y is None:
            if oy < miny or oy > maxy:
                continue
        else:
            t1 = (miny - oy) * inv_y
            t2 = (maxy - oy) * inv_y
            if t1 > t2:
                t1, t2 = t2, t1
            if t1 > tmin:
                tmin = t1
            if t2 < tmax:
                tmax = t2
            if tmin > tmax:
                continue

        if inv_z is None:
            if oz < minz or oz > maxz:
                continue
        else:
            t1 = (minz - oz) * inv_z
            t2 = (maxz - oz) * inv_z
            if t1 > t2:
                t1, t2 = t2, t1
            if t1 > tmin:
                tmin = t1
            if t2 < tmax:
                tmax = t2
            if tmin > tmax:
                continue

        return True
    return False


# Sun direction matching buildItalianTown.ts & viewmodel.ts: (+32, +26, +22)
SUN_LEN = math.sqrt(32.0 * 32.0 + 26.0 * 26.0 + 22.0 * 22.0)
SX, SY, SZ = 32.0 / SUN_LEN, 26.0 / SUN_LEN, 22.0 / SUN_LEN

# Soft penumbra sun disc jitter offsets (5 taps for crisp yet painterly shadow edges)
SUN_TAPS = [
    (SX, SY, SZ),
    (SX + 0.025, SY, SZ - 0.02),
    (SX - 0.025, SY, SZ + 0.02),
    (SX + 0.015, SY + 0.022, SZ + 0.015),
    (SX - 0.015, SY - 0.022, SZ - 0.015),
]
SUN_TAPS = [
    (vx / math.sqrt(vx * vx + vy * vy + vz * vz), vy / math.sqrt(vx * vx + vy * vy + vz * vz), vz / math.sqrt(vx * vx + vy * vy + vz * vz))
    for vx, vy, vz in SUN_TAPS
]

# Hemisphere sky AO directions (12 golden-spiral hemisphere rays)
SKY_RAYS: list[tuple[float, float, float]] = []
for k in range(12):
    u = (k + 0.5) / 12.0
    elev = math.asin(0.22 + 0.72 * u)
    az = k * 2.39996323
    SKY_RAYS.append((math.cos(elev) * math.cos(az), math.sin(elev), math.cos(elev) * math.sin(az)))

# Short-range contact AO ring (8 horizontal/low-angle rays, 1.45m reach)
CONTACT_RAYS = [
    (math.cos(a) * 0.96, 0.28, math.sin(a) * 0.96)
    for a in (i * math.pi * 0.25 for i in range(8))
]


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
    buf = bytearray(SIZE * SIZE * 3)
    inv_sky = 1.0 / len(SKY_RAYS)
    inv_sun = 1.0 / len(SUN_TAPS)
    inv_contact = 1.0 / len(CONTACT_RAYS)

    for py in range(SIZE):
        z = -HALF_Z + ((py + 0.5) / SIZE) * SPAN_Z
        row_off = py * SIZE * 3
        for px in range(SIZE):
            x = -HALF_X + ((px + 0.5) / SIZE) * SPAN_X
            y = ground_height_at(x, z) + 0.08

            # R: Direct sun visibility from (+32, +26, +22)
            sun_lit = 0.0
            for dx, dy, dz in SUN_TAPS:
                if not ray_hits_any(x, y, z, dx, dy, dz, 75.0):
                    sun_lit += inv_sun

            # G: Diffuse hemisphere sky AO
            sky_vis = 0.0
            for dx, dy, dz in SKY_RAYS:
                if not ray_hits_any(x, y, z, dx, dy, dz, 22.0):
                    sky_vis += inv_sky

            # B: Short-range contact occlusion along wall bases
            contact = 0.0
            for dx, dy, dz in CONTACT_RAYS:
                if not ray_hits_any(x, y + 0.06, z, dx, dy, dz, 1.45):
                    contact += inv_contact

            idx = row_off + px * 3
            buf[idx] = max(0, min(255, int(round(sun_lit * 255.0))))
            buf[idx + 1] = max(0, min(255, int(round(sky_vis * 255.0))))
            buf[idx + 2] = max(0, min(255, int(round(contact * 255.0))))

    out_path = Path(__file__).resolve().parent.parent / "public" / "maps" / "italian_town_light.png"
    write_png_rgb(out_path, SIZE, SIZE, buf)
    print(f"Baked {out_path} ({SIZE}x{SIZE}, {out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    main()
