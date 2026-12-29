"""Steampunk M1 Garand-style semi-auto rifle (reference: supplied M1 steampunk design).
Blender axes: X=0 muzzle -> X~1.15 butt, Z=bore axis up, Y symmetric.
Moving parts (split during bake): bolt_* -> rifle_bolt, clip_* -> rifle_clip.
"""
import os
import sys
import math
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import cw_lib as C
from cw_lib import Builder, L, LOW

B = Builder('rifle_castle')
M = B.M

# helper: small brass clockwork gear on the side (axis Y)
def gear(name, x, z, y_surf, r, teeth=10, thick=0.004, sy=1, mat=None):
    mat = mat or M['brass']
    y0 = sy * y_surf
    y1 = sy * (y_surf + thick)
    ya, yb = (min(y0, y1), max(y0, y1))
    B.cyl_y(f'{name}_disc', ya, yb, x, z, r * 0.78, mat, segs=28, bevel=0.0007)
    B.revolve(f'{name}_hub', [(ya, 0.0), (ya, r * 0.26), (yb, r * 0.26), (yb, 0.0)], 'Y', M['brass_dark'], segs=20, sharp_deg=36.0, loc=(x, 0, z))
    for i in range(teeth):
        a = 2 * math.pi * i / teeth
        cx = x + math.cos(a) * r
        cz = z + math.sin(a) * r
        # small rounded tooth box approximated with a tiny prism in XZ extruded in Y
        tw = r * 0.16
        tr = r * 0.20
        nx, nz = math.cos(a), math.sin(a)
        tx, tz = -nz, nx
        pts = [
            (cx - nx * tr - tx * tw, cz - nz * tr - tz * tw),
            (cx + nx * tr - tx * tw, cz + nz * tr - tz * tw),
            (cx + nx * tr + tx * tw, cz + nz * tr + tz * tw),
            (cx - nx * tr + tx * tw, cz - nz * tr + tz * tw),
        ]
        B.prism(f'gear_tooth_{name}_{i}', pts, ya, yb, mat, bevel=0.0004, segs=1)

# ===========================================================================
# 1. Muzzle, barrel, front sight, gas cylinder & copper coil
# ===========================================================================
# barrel core (blued steel, slight taper)
barrel_prof = [
    (0.030, 0.0168), (0.040, 0.0174), (0.100, 0.0168), (0.300, 0.0162),
    (0.520, 0.0152), (0.585, 0.0144),
]
B.revolve('barrel_main', barrel_prof, 'X', M['steel_dark'], segs=52, closed=False, sharp_deg=42.0)
B.cyl_x('barrel_bore', 0.001, 0.090, 0, 0, 0.0092, M['black'], segs=32, bevel=0.0)
# brass muzzle crown / ring
muzzle_prof = [
    (0.000, 0.0094), (0.000, 0.0200), (0.004, 0.0228), (0.014, 0.0232),
    (0.017, 0.0224), (0.021, 0.0228), (0.034, 0.0220), (0.040, 0.0202),
    (0.040, 0.0168), (0.020, 0.0168),
]
B.revolve('muzzle_crown', muzzle_prof, 'X', M['brass'], segs=56, closed=True, sharp_deg=34.0)
B.revolve('muzzle_rim', [(0.000, 0.0160), (0.002, 0.0190), (0.007, 0.0190), (0.009, 0.0178),
                         (0.009, 0.0160)], 'X', M['brass_dark'], segs=48, closed=True, sharp_deg=36.0)
# muzzle decorative slots (dark inlays)
for a in range(8):
    ang = 2 * math.pi * a / 8
    y = math.cos(ang) * 0.0228
    z = math.sin(ang) * 0.0228
    B.cyl_x(f'muzzle_slot_{a}', 0.008, 0.030, y, z, 0.0018, M['black'], segs=10, bevel=0.0) if not LOW else None

# front sight: brass base collar, steel blade with protective ears
B.revolve('front_sight_collar', [(0.042, 0.0156), (0.042, 0.0212), (0.046, 0.0222), (0.064, 0.0222),
                                 (0.068, 0.0210), (0.068, 0.0152)], 'X', M['brass'], segs=44, closed=True, sharp_deg=36.0)
B.sym_box('front_sight_base', 0.048, 0.064, 0.0120, 0.0180, 0.0300, M['brass'], bevel=0.0014, segs=2)
B.sym_prism('front_sight_ramp', [(0.047, 0.0280), (0.050, 0.0430), (0.062, 0.0430), (0.065, 0.0280)],
            0.0128, M['brass'], bevel=0.0010, segs=2)
B.sym_prism('front_sight_blade', [(0.0525, 0.0410), (0.0525, 0.0950), (0.0555, 0.0995), (0.0585, 0.0995),
                                  (0.0615, 0.0950), (0.0615, 0.0410)], 0.0022, M['steel_bare'], bevel=0.0004, segs=1)
for sy in (-1, 1):
    # sight protective wings / ears
    B.prism(f'front_sight_ear_{sy}', [(0.049, 0.028), (0.049, 0.082), (0.053, 0.094), (0.059, 0.094),
                                      (0.063, 0.080), (0.063, 0.028)],
            sy * 0.0125 if sy > 0 else sy * 0.0125 - 0.0026,
            sy * 0.0125 + 0.0026 if sy > 0 else sy * 0.0125, M['brass'], bevel=0.0006, segs=1)
    B.screw(f'front_sight_ear_screw_{sy}', 0.056, sy * 0.0152, 0.050, 0.0028, M['brass'], facing=sy, angle_deg=10)

# under-barrel gas cylinder assembly
GZ = -0.034
B.cyl_x('gas_tube', 0.095, 0.465, 0, GZ, 0.0138, M['steel_dark'], segs=40, bevel=0.0008)
B.revolve('gas_front_cap', [(0.056, 0.0), (0.056, 0.0150), (0.060, 0.0182), (0.074, 0.0182),
                            (0.080, 0.0162), (0.080, 0.0132), (0.074, 0.0132)], 'X', M['brass'], segs=40,
          closed=True, sharp_deg=34.0, loc=(0, 0, GZ))
B.cyl_x('gas_front_bore', 0.048, 0.060, 0, GZ, 0.0100, M['black'], segs=24, bevel=0.0)
B.knurl('gas_front_knurl', 'X', 0.060, 0.075, (0, GZ), 0.0188, M['steel_bare'], peaks_u=14, peaks_v=2, amp=0.0005, segs=60, rows=4)
# ribbed copper coil / gas regulator sleeve around gas tube
ribs = 8 if LOW else 26
coil_prof = [(0.132, 0.0140)]
span = 0.300 - 0.132
for k in range(ribs):
    xa = 0.132 + span * k / ribs
    xb = 0.132 + span * (k + 1) / ribs
    coil_prof.extend([
        (xa + (xb - xa) * 0.10, 0.0182),
        (xa + (xb - xa) * 0.50, 0.0192),
        (xa + (xb - xa) * 0.90, 0.0182),
        (xb - 0.0002, 0.0142),
    ])
B.revolve('gas_copper_coil', coil_prof, 'X', M['copper'], segs=(22 if LOW else 46), sharp_deg=46.0, loc=(0, 0, GZ))
# gas cylinder brass bands
for i, (x0, x1, rr) in enumerate([(0.092, 0.132, 0.0202), (0.298, 0.326, 0.0206), (0.376, 0.400, 0.0198)]):
    prof = [(x0, 0.0140), (x0 + 0.002, rr), (x0 + 0.005, rr + 0.0005), (x1 - 0.005, rr + 0.0005),
            (x1 - 0.002, rr), (x1, 0.0140), (x1, 0.0128), (x0, 0.0128)]
    B.revolve(f'gas_band_{i}', prof, 'X', M['brass'], segs=48, closed=True, sharp_deg=34.0, loc=(0, 0, GZ))
    for sy in (-1, 1):
        B.rivet(f'gas_band_rivet_{i}_{sy}', (x0 + x1) * 0.5, sy * (rr + 0.0005), GZ + 0.004, 0.0028, M['brass'], facing=sy)
# gas block joining barrel + gas cylinder under handguard front
block_pts = [(0.330, 0.020), (0.352, 0.020), (0.368, -0.016), (0.368, -0.052), (0.342, -0.056), (0.326, -0.046)]
B.sym_prism('gas_block', block_pts, 0.0195, M['steel'], bevel=0.0022, segs=2)
for sy in (-1, 1):
    B.screw(f'gas_block_screw_{sy}', 0.346, sy * 0.0195, -0.042, 0.0042, M['brass'], facing=sy, angle_deg=15)
# under-barrel front sling swivel
sw_front = [(0.338, -0.056), (0.338, -0.074), (0.346, -0.084), (0.360, -0.084), (0.370, -0.073), (0.370, -0.056)]
B.bar('front_sling_loop', sw_front, half_y=0.0026, half_n=0.0024, mat=M['brass'], samples=5)
B.cyl_x('front_sling_stud', 0.346, 0.362, 0, -0.062, 0.0032, M['brass'], segs=16, bevel=0.0004)

# ===========================================================================
# 2. Wood fore-end + upper handguard + brass barrel bands + carved inlays
# ===========================================================================
fore_sections = [
    (0.190, 0.019, -0.047, 0.0215),
    (0.215, 0.024, -0.055, 0.0252),
    (0.260, 0.028, -0.059, 0.0265),
    (0.340, 0.031, -0.061, 0.0272),
    (0.480, 0.032, -0.061, 0.0274),
    (0.590, 0.030, -0.057, 0.0266),
    (0.655, 0.028, -0.051, 0.0256),
]
B.loft_x('fore_end_wood', fore_sections, M['wood'], n=2.6, samples=34, sharp_deg=56.0)
# upper handguard over barrel
upper_sections = [
    (0.130, 0.036, 0.022, 0.0115),
    (0.160, 0.040, 0.021, 0.0150),
    (0.240, 0.043, 0.020, 0.0170),
    (0.330, 0.043, 0.019, 0.0170),
    (0.430, 0.041, 0.018, 0.0155),
    (0.498, 0.035, 0.017, 0.0130),
]
B.loft_x('upper_handguard', upper_sections, M['wood_dark'], n=2.4, samples=30, sharp_deg=54.0)
# brass end ferrules for upper handguard
for x0, x1 in ((0.126, 0.146), (0.486, 0.506)):
    B.loft_x(f'upper_ferrule_{x0:.3f}', [
        (x0, 0.036, 0.019, 0.0135), (x0 + 0.004, 0.0375, 0.0175, 0.0155),
        (x1 - 0.004, 0.0375, 0.0175, 0.0155), (x1, 0.036, 0.019, 0.0135),
    ], M['brass'], n=2.5, samples=22, sharp_deg=40.0)

# full wraparound brass barrel bands
for name, x0, x1 in (('band_front', 0.166, 0.200), ('band_mid', 0.384, 0.418), ('band_rear', 0.508, 0.542)):
    B.loft_x(name, [
        (x0, 0.038, -0.064, 0.0268),
        (x0 + 0.006, 0.043, -0.067, 0.0304),
        (x1 - 0.006, 0.043, -0.067, 0.0304),
        (x1, 0.038, -0.064, 0.0268),
    ], M['brass'], n=2.5, samples=28, sharp_deg=44.0)
    B.rivet_pair(f'{name}_rivet', (x0 + x1) * 0.5, 0.0304, -0.018, 0.0036, M['brass'])
    B.rivet_pair(f'{name}_rivet_low', (x0 + x1) * 0.5, 0.0292, -0.048, 0.0032, M['brass'])
    B.screw_pair(f'{name}_screw', (x0 + x1) * 0.5, 0.0304, 0.010, 0.0044, M['brass'], angle_deg=15)

# middle band sling swivel
sw_mid = [(0.392, -0.067), (0.392, -0.086), (0.400, -0.096), (0.414, -0.096), (0.422, -0.085), (0.422, -0.067)]
B.bar('mid_sling_loop', sw_mid, half_y=0.0026, half_n=0.0024, mat=M['brass'], samples=5)
B.cyl_x('mid_sling_stud', 0.400, 0.416, 0, -0.074, 0.0032, M['brass'], segs=16, bevel=0.0004)

# carved wood inlays / scroll relief on both sides of fore-end
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    ys = sy * 0.0272
    # flowing vine scroll in dark wood
    B.tube(f'fore_scroll_wood_{tag}', [
        (0.235, ys, -0.028), (0.268, ys + sy * 0.0010, -0.044), (0.305, ys + sy * 0.0010, -0.022),
        (0.340, ys, -0.046), (0.378, ys + sy * 0.0008, -0.024), (0.412, ys, -0.047),
    ], 0.0022, M['wood_dark'], segs=10, samples=7)
    B.tube(f'fore_scroll_wood_b_{tag}', [
        (0.440, ys, -0.040), (0.472, ys + sy * 0.001, -0.026), (0.505, ys, -0.048),
        (0.545, ys + sy * 0.001, -0.028), (0.580, ys, -0.044),
    ], 0.0020, M['wood_dark'], segs=10, samples=7)
    # brass filigree accents / tiny rivets
    B.tube(f'fore_scroll_brass_{tag}', [
        (0.256, sy * 0.0284, -0.036), (0.282, sy * 0.0286, -0.028), (0.300, sy * 0.0286, -0.040),
        (0.318, sy * 0.0284, -0.032),
    ], 0.0015, M['brass_dark'], segs=8, samples=6)
    B.tube(f'fore_scroll_brass_b_{tag}', [
        (0.548, sy * 0.0284, -0.034), (0.574, sy * 0.0284, -0.042), (0.596, sy * 0.0280, -0.032),
    ], 0.0014, M['brass_dark'], segs=8, samples=6)
    B.screw(f'fore_screw_front_{tag}', 0.232, sy * 0.0272, -0.012, 0.0040, M['brass'], facing=sy, angle_deg=-20)
    B.screw(f'fore_screw_back_{tag}', 0.612, sy * 0.0268, -0.020, 0.0040, M['brass'], facing=sy, angle_deg=15)

# ===========================================================================
# 3. Receiver, peep sight, bolt/op-rod, gauges, gears, copper pipe loops
# ===========================================================================
rec_pts = [
    (0.548, 0.028), (0.566, 0.050), (0.640, 0.056), (0.720, 0.059),
    (0.790, 0.052), (0.838, 0.038), (0.862, 0.010), (0.860, -0.036),
    (0.828, -0.056), (0.730, -0.062), (0.618, -0.056), (0.558, -0.040),
]
B.sym_prism('receiver_main', rec_pts, 0.0295, M['steel'], bevel=0.0032, segs=3)
# receiver front collar / barrel trunnion
B.revolve('receiver_front_collar', [(0.540, 0.0150), (0.540, 0.0238), (0.544, 0.0252), (0.563, 0.0252),
                                    (0.567, 0.0238), (0.567, 0.0150)], 'X', M['brass'], segs=48, closed=True,
          sharp_deg=36.0, loc=(0, 0, 0.006))
# top rear sight base + protective ear hump
B.sym_prism('rear_sight_base', [(0.612, 0.052), (0.612, 0.082), (0.626, 0.094), (0.700, 0.096),
                                (0.730, 0.086), (0.744, 0.066), (0.744, 0.048), (0.612, 0.048)],
            0.0210, M['steel_dark'], bevel=0.0018, segs=2)
# rear peep aperture: ring with sight line through X, centered z=0.098
B.revolve('rear_sight_ring', [(0.726, 0.0044), (0.726, 0.0118), (0.744, 0.0118), (0.744, 0.0044)],
          'X', M['brass'], segs=40, closed=True, sharp_deg=34.0, loc=(0, 0, 0.098))
B.revolve('rear_sight_ring_inner', [(0.725, 0.0040), (0.725, 0.0056), (0.745, 0.0056), (0.745, 0.0040)],
          'X', M['steel_bare'], segs=32, closed=True, sharp_deg=34.0, loc=(0, 0, 0.098))
B.sym_box('rear_sight_wing_base', 0.716, 0.754, 0.0150, 0.076, 0.088, M['steel'], bevel=0.0016, segs=2)
for sy in (-1, 1):
    B.prism(f'rear_sight_ear_{sy}', [(0.716, 0.084), (0.716, 0.104), (0.724, 0.112), (0.746, 0.110),
                                     (0.754, 0.098), (0.754, 0.084)],
            sy * 0.0142 if sy > 0 else sy * 0.0142 - 0.0030,
            sy * 0.0142 + 0.0030 if sy > 0 else sy * 0.0142, M['brass'], bevel=0.0007, segs=1)
    B.screw(f'rear_sight_ear_screw_{sy}', 0.736, sy * 0.0156, 0.092, 0.0028, M['brass'], facing=sy, angle_deg=15)
# elevation knob on right side of rear sight, windage on left
B.cyl_y('rear_sight_elev_knob', 0.0205, 0.036, 0.702, 0.088, 0.0102, M['brass'], segs=28, bevel=0.0010)
B.knurl('rear_sight_elev_knurl', 'Y', 0.028, 0.038, (0.702, 0.088), 0.0110, M['brass_dark'], peaks_u=14, peaks_v=2, amp=0.0005, segs=64, rows=4)
B.cyl_y('rear_sight_windage_knob', -0.0205, -0.032, 0.702, 0.088, 0.0086, M['steel_bare'], segs=24, bevel=0.0008)

# receiver side plates, dark bolt channel, brass filigree scrolls, gauges, gears
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    ys = sy * 0.0295
    y0, y1 = (sy * 0.0295, sy * 0.0330) if sy > 0 else (sy * 0.0330, sy * 0.0295)
    plate = [(0.572, 0.030), (0.640, 0.044), (0.750, 0.046), (0.810, 0.032), (0.830, 0.002),
             (0.806, -0.040), (0.730, -0.050), (0.630, -0.046), (0.576, -0.032), (0.566, -0.004)]
    B.prism(f'receiver_side_plate_{tag}', plate, y0, y1, M['steel_bare'], bevel=0.0016, segs=2)
    # ejection / bolt slot
    B.box(f'receiver_slot_{tag}', 0.640, 0.798, sy * 0.0330 - sy * 0.0012, sy * 0.0330 + sy * 0.0012,
          0.004, 0.028, M['black'], bevel=0.0, segs=1)
    # brass border scrollwork
    B.tube(f'recv_scroll_top_{tag}', [
        (0.578, sy * 0.0334, 0.028), (0.600, sy * 0.0342, 0.036), (0.626, sy * 0.0342, 0.026),
        (0.652, sy * 0.0338, 0.038), (0.684, sy * 0.0338, 0.030),
    ], 0.0018, M['brass'], segs=9, samples=7)
    B.tube(f'recv_scroll_bottom_{tag}', [
        (0.576, sy * 0.0334, -0.028), (0.600, sy * 0.0342, -0.038), (0.632, sy * 0.0342, -0.028),
        (0.662, sy * 0.0338, -0.040), (0.692, sy * 0.0336, -0.030),
    ], 0.0018, M['brass'], segs=9, samples=7)
    B.tube(f'recv_scroll_rear_{tag}', [
        (0.786, sy * 0.0334, 0.030), (0.806, sy * 0.0338, 0.016), (0.816, sy * 0.0338, -0.002),
        (0.804, sy * 0.0338, -0.022), (0.784, sy * 0.0334, -0.032),
    ], 0.0018, M['brass'], segs=9, samples=7)
    # brass rivets & screws
    B.screw(f'recv_screw_front_{tag}', 0.590, sy * 0.0330, 0.000, 0.0046, M['brass'], facing=sy, angle_deg=15)
    B.screw(f'recv_screw_rear_{tag}', 0.818, sy * 0.0330, -0.020, 0.0044, M['brass'], facing=sy, angle_deg=-20)
    B.rivet(f'recv_rivet_top_{tag}', 0.700, sy * 0.0330, 0.038, 0.0032, M['brass'], facing=sy)
    B.rivet(f'recv_rivet_low_{tag}', 0.668, sy * 0.0330, -0.042, 0.0032, M['brass'], facing=sy)
    # ornate side gauge (pressure dial)
    B.gauge(f'receiver_gauge', 0.674, -0.006, 0.0215, 0.0330)
    # clockwork gear near rear of receiver
    gear(f'recv_gear', 0.792, -0.008, 0.0330, 0.0175, teeth=10, thick=0.0042, sy=sy, mat=M['brass'])
    # copper steam pipes along receiver lower edge
    B.tube(f'receiver_pipe_{tag}', [
        (0.560, sy * 0.0328, -0.040), (0.584, sy * 0.0372, -0.052), (0.612, sy * 0.0370, -0.044),
        (0.628, sy * 0.0340, -0.028), (0.612, sy * 0.0334, -0.014),
    ], 0.0038, M['copper'], segs=12, samples=7)
    B.tube(f'receiver_pipe_b_{tag}', [
        (0.566, sy * 0.0330, 0.032), (0.590, sy * 0.0370, 0.042), (0.616, sy * 0.0360, 0.030),
        (0.604, sy * 0.0334, 0.016),
    ], 0.0032, M['copper'], segs=12, samples=7)
    # small brass valve + handwheel on left side pipe
    B.cyl_y(f'receiver_valve_{tag}', sy * 0.036, sy * 0.048, 0.602, -0.046, 0.0068, M['brass'], segs=24, bevel=0.0008)
    B.knurl(f'receiver_valve_grip_{tag}', 'Y', min(sy * 0.044, sy * 0.054), max(sy * 0.044, sy * 0.054),
            (0.602, -0.046), 0.0082, M['steel_dark'], peaks_u=10, peaks_v=2, amp=0.0005, segs=56, rows=4)

# top receiver brass cover plate with decorative engraving
B.sym_box('receiver_top_plate', 0.564, 0.612, 0.0225, 0.052, 0.058, M['brass'], bevel=0.0018, segs=2)
B.sym_box('receiver_top_plate_rear', 0.760, 0.824, 0.0200, 0.045, 0.054, M['brass_dark'], bevel=0.0016, segs=2)
B.tube('receiver_top_scroll', [
    (0.572, 0.0145, 0.058), (0.588, 0.0160, 0.061), (0.604, 0.0140, 0.059), (0.612, 0.0110, 0.056),
], 0.0014, M['brass_dark'], segs=8, samples=6)

# ===========================================================================
# 4. Operating rod / bolt handle on right side (exported as rifle_bolt)
# ===========================================================================
BOY = 0.042
B.cyl_x('bolt_op_rod', 0.238, 0.802, BOY, -0.004, 0.0068, M['steel_bare'], segs=28, bevel=0.0006)
B.cyl_x('bolt_op_rod_sleeve', 0.300, 0.420, BOY, -0.004, 0.0092, M['steel_dark'], segs=28, bevel=0.0006)
for i, x0 in enumerate((0.244, 0.412, 0.560, 0.744)):
    B.revolve(f'bolt_rod_collar_{i}', [(x0, 0.0068), (x0 + 0.004, 0.0102), (x0 + 0.014, 0.0102), (x0 + 0.018, 0.0068)],
              'X', M['brass'], segs=28, sharp_deg=34.0, loc=(0, BOY, -0.004))
# bolt handle: arm curving out + brass knurled knob
B.tube('bolt_handle_arm', [(0.724, BOY, -0.004), (0.730, BOY + 0.016, -0.010), (0.724, BOY + 0.024, -0.024)],
       0.0056, M['steel_bare'], segs=12, samples=6)
B.cyl_y('bolt_handle_knob', BOY + 0.021, BOY + 0.041, 0.722, -0.026, 0.0100, M['brass'], segs=28, bevel=0.0010)
B.knurl('bolt_handle_knurl', 'Y', BOY + 0.029, BOY + 0.043, (0.722, -0.026), 0.0107, M['brass_dark'], peaks_u=12, peaks_v=2, amp=0.0005, segs=60, rows=4)
# bolt head/lugs visible in slot
B.cyl_x('bolt_carrier', 0.650, 0.760, 0.0240, 0.015, 0.0092, M['steel_bare'], segs=24, bevel=0.0006)
for x0 in (0.666, 0.690):
    B.cyl_x(f'bolt_lug_{x0:.3f}', x0, x0 + 0.014, 0.0240, 0.015, 0.0112, M['steel_bare'], segs=20, bevel=0.0005)

# ===========================================================================
# 5. En-bloc clip (exported as rifle_clip) + trigger guard/trigger
# ===========================================================================
# clip lower housing hanging below receiver
clip_pts = [(0.654, -0.050), (0.754, -0.050), (0.750, -0.112), (0.736, -0.120), (0.672, -0.120), (0.660, -0.110)]
B.prism('clip_body', clip_pts, -0.0205, 0.0205, M['steel_dark'], bevel=0.0024, segs=2)
# side brass plates with embossed clockwork medallion
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    y0, y1 = (sy * 0.0205, sy * 0.0236) if sy > 0 else (sy * 0.0236, sy * 0.0205)
    plate = [(0.664, -0.056), (0.746, -0.056), (0.742, -0.108), (0.730, -0.114), (0.678, -0.114), (0.668, -0.106)]
    B.prism(f'clip_side_plate_{tag}', plate, y0, y1, M['brass'], bevel=0.0014, segs=2)
    # concentric medallion gear / dial on clip side
    B.cyl_y(f'clip_medallion_{tag}', sy * 0.0234, sy * 0.0262, 0.705, -0.084, 0.0195, M['brass'], segs=32, bevel=0.0008)
    B.cyl_y(f'clip_medallion_face_{tag}', sy * 0.0260, sy * 0.0272, 0.705, -0.084, 0.0138, M['dial'], segs=32, bevel=0.0)
    B.revolve(f'clip_medallion_ring_{tag}', [(sy * 0.0268, 0.0140), (sy * 0.0268, 0.0166), (sy * 0.0280, 0.0166), (sy * 0.0280, 0.0140)],
              'Y', M['brass_dark'], segs=32, closed=True, sharp_deg=34.0, loc=(0.705, 0, -0.084))
    B.cyl_y(f'clip_medallion_hub_{tag}', sy * 0.0272, sy * 0.0310, 0.705, -0.084, 0.0042, M['brass_dark'], segs=20, bevel=0.0004)
    B.screw(f'clip_screw_top_{tag}', 0.678, sy * 0.0236, -0.060, 0.0030, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'clip_screw_bot_{tag}', 0.730, sy * 0.0236, -0.106, 0.0030, M['brass'], facing=sy, angle_deg=-20)
# clip base plate
B.sym_box('clip_base', 0.658, 0.752, 0.0220, -0.126, -0.114, M['brass_dark'], bevel=0.0018, segs=2)
# eight en-bloc cartridges (two columns x four rows), visible at clip top / spare clip during reload
for ci, cy in enumerate((-0.0078, 0.0078)):
    for ri in range(4):
        cz = -0.100 + ri * 0.0132
        B.cyl_x(f'clip_round_case_{ci}_{ri}', 0.682, 0.744, cy, cz, 0.0046, M['brass'], segs=(10 if LOW else 18), bevel=0.0004)
        B.cyl_x(f'clip_round_bullet_{ci}_{ri}', 0.658, 0.682, cy, cz, 0.0038, M['copper'], segs=(10 if LOW else 18), bevel=0.0005)
# clip top feed lips
B.sym_box('clip_lip', 0.650, 0.758, 0.0215, -0.054, -0.048, M['brass'], bevel=0.0014, segs=2)

# trigger guard + trigger (brass loop, M1 style)
guard = [(0.792, -0.054), (0.802, -0.076), (0.824, -0.096), (0.856, -0.108),
         (0.888, -0.104), (0.912, -0.082), (0.920, -0.060)]
B.bar('trigger_guard', guard, half_y=0.0046, half_n=0.0034, mat=M['brass'], samples=8)
trig = [(0.836, -0.054), (0.834, -0.070), (0.840, -0.086), (0.850, -0.095), (0.857, -0.086),
        (0.850, -0.068), (0.849, -0.054)]
B.sym_prism('trigger_blade', trig, 0.0030, M['steel_bare'], bevel=0.0005, segs=1)
B.cyl_y('trigger_pin', -0.028, 0.028, 0.846, -0.056, 0.0038, M['brass'], segs=18, bevel=0.0004)
# safety lever on right side of trigger guard
B.cyl_y('safety_pivot', 0.024, 0.036, 0.876, -0.060, 0.0068, M['brass'], segs=20, bevel=0.0008)
B.bar('safety_lever', [(0.876, -0.060), (0.902, -0.046), (0.920, -0.036)], half_y=0.0034, half_n=0.0024, mat=M['brass'], samples=5, offset_y=0.031)

# ===========================================================================
# 6. Wood stock, wrist, brass accents, stock gauge, carved knotwork, buttplate
# ===========================================================================
stock_sections = [
    (0.840, 0.040, -0.062, 0.0255),
    (0.870, 0.030, -0.070, 0.0228),
    (0.900, 0.018, -0.084, 0.0212),
    (0.940, 0.022, -0.102, 0.0232),
    (0.995, 0.030, -0.126, 0.0262),
    (1.060, 0.040, -0.148, 0.0284),
    (1.110, 0.046, -0.158, 0.0290),
    (1.134, 0.045, -0.160, 0.0286),
]
B.loft_x('stock_wood', stock_sections, M['wood'], n=2.58, samples=38, sharp_deg=56.0)
# raised comb
comb_sections = [
    (0.920, 0.025, 0.014, 0.0208),
    (0.970, 0.032, 0.017, 0.0224),
    (1.030, 0.039, 0.019, 0.0232),
    (1.075, 0.044, 0.020, 0.0228),
    (1.090, 0.043, 0.019, 0.0208),
]
B.loft_x('stock_comb', comb_sections, M['wood_dark'], n=2.35, samples=30, sharp_deg=52.0)
# brass wrist reinforcement band
B.loft_x('stock_wrist_band', [
    (0.862, 0.030, -0.071, 0.0236),
    (0.868, 0.032, -0.074, 0.0248),
    (0.890, 0.023, -0.081, 0.0234),
    (0.898, 0.020, -0.083, 0.0222),
], M['brass'], n=2.5, samples=26, sharp_deg=42.0)
# side brass wrist plates + gauges + gears + carved scrollwork
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    ys = sy * 0.0240
    # brass wrist ornate plate
    y0, y1 = (sy * 0.0225, sy * 0.0256) if sy > 0 else (sy * 0.0256, sy * 0.0225)
    wrist_pts = [(0.868, 0.010), (0.892, 0.008), (0.902, -0.020), (0.892, -0.054), (0.872, -0.062), (0.858, -0.036)]
    B.prism(f'stock_wrist_plate_{tag}', wrist_pts, y0, y1, M['brass'], bevel=0.0012, segs=2)
    B.screw(f'stock_wrist_screw_a_{tag}', 0.882, sy * 0.0256, 0.000, 0.0042, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'stock_wrist_screw_b_{tag}', 0.886, sy * 0.0256, -0.044, 0.0042, M['brass'], facing=sy, angle_deg=-25)
    # dark carved knotwork grooves along stock side
    B.tube(f'stock_carve_top_{tag}', [
        (0.925, ys, -0.026), (0.948, ys + sy * 0.0008, -0.018), (0.972, ys + sy * 0.0010, -0.034),
        (0.998, ys + sy * 0.0010, -0.020), (1.020, ys + sy * 0.0008, -0.042),
        (1.046, ys, -0.026),
    ], 0.0024, M['wood_dark'], segs=10, samples=8)
    B.tube(f'stock_carve_mid_{tag}', [
        (0.932, ys, -0.060), (0.958, ys + sy * 0.0010, -0.074), (0.986, ys + sy * 0.0010, -0.058),
        (1.012, ys + sy * 0.0010, -0.080), (1.040, ys + sy * 0.0008, -0.064),
    ], 0.0024, M['wood_dark'], segs=10, samples=8)
    B.tube(f'stock_carve_low_{tag}', [
        (1.046, ys + sy * 0.0008, -0.104), (1.066, ys + sy * 0.0008, -0.086), (1.084, ys + sy * 0.0008, -0.108),
        (1.102, ys + sy * 0.0008, -0.090),
    ], 0.0022, M['wood_dark'], segs=10, samples=6)
    # brass filigree curling by buttstock
    B.tube(f'stock_brass_scroll_{tag}', [
        (0.932, sy * 0.0250, 0.006), (0.956, sy * 0.0264, -0.006), (0.976, sy * 0.0266, 0.010),
        (0.996, sy * 0.0266, -0.004),
    ], 0.0016, M['brass_dark'], segs=8, samples=6)
    # embedded stock gauge near butt (reference round dial)
    B.gauge(f'stock_gauge', 1.030, -0.083, 0.0235, 0.0268)
    # brass medallion & gear near butt
    gear(f'stock_gear', 1.082, -0.106, 0.0272, 0.0200, teeth=10, thick=0.0040, sy=sy, mat=M['brass'])
    B.screw(f'stock_screw_front_{tag}', 0.952, sy * 0.0264, -0.092, 0.0040, M['brass'], facing=sy, angle_deg=-15)
    B.screw(f'stock_screw_rear_{tag}', 1.086, sy * 0.0286, -0.058, 0.0042, M['brass'], facing=sy, angle_deg=25)
    # brass edge strip near butt
    B.prism(f'stock_edge_strip_{tag}', [(1.080, 0.054), (1.132, 0.052), (1.134, -0.154), (1.102, -0.146), (1.078, -0.122)],
            sy * 0.0286 - sy * 0.0014, sy * 0.0286 + sy * 0.0014, M['brass_dark'], bevel=0.0007, segs=1)

# copper pipe under receiver running into fore-end
for sy in (-1, 1):
    B.tube(f'under_receiver_pipe_{sy}', [
        (0.640, sy * 0.026, -0.044), (0.606, sy * 0.026, -0.052), (0.566, sy * 0.024, -0.056),
        (0.522, sy * 0.022, -0.054),
    ], 0.0038, M['copper'], segs=10, samples=6)
    B.revolve(f'under_receiver_union_{sy}', [(0.512, 0.0), (0.512, 0.0070), (0.516, 0.0086), (0.530, 0.0086),
                                             (0.534, 0.0070), (0.534, 0.0)], 'X', M['brass'], segs=24,
              sharp_deg=34.0, loc=(0, sy * 0.022, -0.054))

# brass buttplate with decorative embossed disc
butt_pts = [(1.130, 0.060), (1.140, 0.056), (1.152, 0.040), (1.156, -0.002), (1.156, -0.128),
            (1.150, -0.152), (1.138, -0.160), (1.126, -0.156), (1.128, -0.048)]
B.sym_prism('buttplate', butt_pts, 0.0300, M['brass'], bevel=0.0026, segs=2)
for sy in (-1, 1):
    B.screw(f'buttplate_screw_top_{sy}', 1.143, sy * 0.0300, 0.024, 0.0044, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'buttplate_screw_bot_{sy}', 1.146, sy * 0.0300, -0.142, 0.0044, M['brass'], facing=sy, angle_deg=-25)
    # decorative butt medallion
    B.cyl_y(f'butt_medallion_{sy}', sy * 0.0298, sy * 0.0328, 1.112, -0.112, 0.0248, M['brass'], segs=32, bevel=0.0008)
    B.revolve(f'butt_medallion_ring_{sy}', [(sy * 0.0324, 0.0160), (sy * 0.0324, 0.0208), (sy * 0.0338, 0.0208), (sy * 0.0338, 0.0160)],
              'Y', M['brass_dark'], segs=32, closed=True, sharp_deg=34.0, loc=(1.112, 0, -0.112))
    B.cyl_y(f'butt_medallion_hub_{sy}', sy * 0.0328, sy * 0.0370, 1.112, -0.112, 0.0060, M['brass_dark'], segs=22, bevel=0.0005)
    B.knurl(f'butt_medallion_knurl_{sy}', 'Y', min(sy * 0.0350, sy * 0.0372), max(sy * 0.0350, sy * 0.0372),
            (1.112, -0.112), 0.0068, M['steel_dark'], peaks_u=10, peaks_v=2, amp=0.0004, segs=50, rows=4)
# stock sling swivel under butt
sw_stock = [(1.020, -0.136), (1.020, -0.156), (1.028, -0.166), (1.044, -0.166), (1.052, -0.155), (1.052, -0.136)]
B.bar('stock_sling_loop', sw_stock, half_y=0.0026, half_n=0.0024, mat=M['brass'], samples=5)
B.cyl_x('stock_sling_stud', 1.028, 1.044, 0, -0.146, 0.0032, M['brass'], segs=16, bevel=0.0004)

B.prune_low(extra_patterns=(
    'gear_tooth*', 'gauge_tick*', 'gauge_hub*', 'gauge_glass*', 'gauge_needle*', 'gauge_inner_ring*',
    '*_knurl', 'muzzle_slot*', 'fore_scroll*', 'stock_carve*', 'stock_brass_scroll*',
    'recv_scroll*', 'receiver_top_scroll', 'front_sight_ear*', 'rear_sight_ear*',
    'butt_medallion_ring*', 'butt_medallion_hub*', 'butt_medallion_knurl*',
    'clip_medallion_ring*', 'clip_medallion_hub*', 'clip_side_plate*',
))
B.save()
