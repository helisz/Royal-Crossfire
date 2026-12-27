"""Steampunk twin-tube shotgun for the de-castle map (reference: shotgun design sheet).
Blender axes: X=0 muzzle -> X~0.95 butt, Z=bore axis up, Y symmetric.
"""
import os
import sys
import math
import bpy
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import cw_lib as C
from cw_lib import Builder, L, LOW

B = Builder('shotgun_castle')
M = B.M
M['shell_red'] = C.SM.mat_simple('shell_red', '#b02a1a', rough=0.45)
Z_UP = 0.008
Z_LO = -0.039

# ===========================================================================
# Loose 12-gauge shell (split as shotgun_shell for the shell-loading reload animation)
# ===========================================================================
SX, SZ = 0.520, 0.086
B.revolve('shell_hull', [(SX + 0.018, 0.0), (SX + 0.018, 0.0102), (SX + 0.020, 0.0108),
                         (SX + 0.058, 0.0108), (SX + 0.061, 0.0098), (SX + 0.062, 0.0072),
                         (SX + 0.062, 0.0)], 'X', M['shell_red'], segs=(10 if LOW else 28),
          sharp_deg=38.0, loc=(0, 0, SZ))
B.revolve('shell_base', [(SX + 0.006, 0.0), (SX + 0.006, 0.0118), (SX + 0.008, 0.0124),
                         (SX + 0.016, 0.0124), (SX + 0.018, 0.0112), (SX + 0.018, 0.0)], 'X',
          M['brass'], segs=(10 if LOW else 28), sharp_deg=36.0, loc=(0, 0, SZ))
B.revolve('shell_rim', [(SX + 0.003, 0.0), (SX + 0.003, 0.0128), (SX + 0.006, 0.0132),
                        (SX + 0.010, 0.0128), (SX + 0.010, 0.0)], 'X', M['brass_dark'],
          segs=(10 if LOW else 28), sharp_deg=36.0, loc=(0, 0, SZ))
B.cyl_x('shell_primer', SX + 0.002, SX + 0.005, 0, SZ, 0.0038, M['steel_bare'], segs=14, bevel=0.0)
# rolled crimp ring at the shell mouth
B.revolve('shell_crimp', [(SX + 0.056, 0.0108), (SX + 0.058, 0.0114), (SX + 0.062, 0.0104),
                          (SX + 0.062, 0.0088)], 'X', M['shell_red'], segs=(10 if LOW else 28),
          closed=False, sharp_deg=40.0, loc=(0, 0, SZ))

# ===========================================================================
# Twin tubes, muzzle caps, brass bands, slotted heat shield
# ===========================================================================
# upper barrel + brass muzzle ring
B.cyl_x('upper_barrel', 0.018, 0.455, 0, Z_UP, 0.0210, M['steel_dark'], segs=48, bevel=0.0008)
B.revolve('upper_muzzle_ring', [(0.000, 0.0200), (0.000, 0.0272), (0.004, 0.0292), (0.014, 0.0292),
                                (0.022, 0.0258), (0.026, 0.0238), (0.026, 0.0200)], 'X', M['brass'], segs=56,
          closed=True, sharp_deg=36.0, loc=(0, 0, Z_UP))
B.cyl_x('upper_bore', 0.002, 0.08, 0, Z_UP, 0.0195, M['black'], segs=32, bevel=0.0)
# lower magazine tube + brass front cap
B.cyl_x('lower_tube', 0.016, 0.448, 0, Z_LO, 0.0172, M['steel_dark'], segs=44, bevel=0.0007)
B.revolve('lower_cap', [(0.000, 0.0176), (0.000, 0.0208), (0.004, 0.0220), (0.018, 0.0220),
                        (0.024, 0.0196), (0.028, 0.0180), (0.028, 0.0)], 'X', M['brass_dark'], segs=44,
          sharp_deg=36.0, loc=(0, 0, Z_LO))
B.knurl('lower_cap_knurl', 'X', 0.006, 0.020, (0, Z_LO), 0.0226, M['steel_bare'], peaks_u=12, peaks_v=2, amp=0.0005, segs=64, rows=4)

# brass double-tube bands
for i, (x0, x1) in enumerate([(0.040, 0.070), (0.352, 0.380), (0.418, 0.444)]):
    w = x1 - x0
    for (zc, r0, r1) in ((Z_UP, 0.0212, 0.0254), (Z_LO, 0.0175, 0.0212)):
        prof = [(x0, r0), (x0 + 0.0015, r1), (x0 + 0.004, r1 + 0.0004), (x1 - 0.004, r1 + 0.0004),
                (x1 - 0.0015, r1), (x1, r0), (x1, r0 - 0.0028), (x0, r0 - 0.0028)]
        B.revolve(f'tube_band_{i}_{"u" if zc == Z_UP else "l"}', prof, 'X', M['brass'], segs=52,
                  closed=True, sharp_deg=34.0, loc=(0, 0, zc))
    # connecting brass web between tubes
    B.sym_prism(f'tube_band_web_{i}', [(x0, Z_UP + 0.020), (x1, Z_UP + 0.020), (x1, Z_LO - 0.019), (x0, Z_LO - 0.019)],
                0.0155, M['brass'], bevel=0.0016, segs=2) if False else None
    B.sym_box(f'tube_band_web_{i}', x0 + 0.004, x1 - 0.004, 0.0142, Z_LO - 0.017, Z_UP + 0.017, M['brass'], bevel=0.0016, segs=2)
    for sy in (-1, 1):
        B.screw(f'tube_band_screw_{i}_{sy}', (x0 + x1) * 0.5, sy * 0.0210, Z_UP + 0.002, 0.0040, M['brass'], facing=sy, angle_deg=20)
        B.rivet(f'tube_band_rivet_{i}_{sy}', (x0 + x1) * 0.5, sy * 0.0188, Z_LO, 0.0030, M['brass'], facing=sy)

# front sight / rear sight
B.sym_prism('front_sight_base', [(0.008, 0.036), (0.008, 0.043), (0.016, 0.048), (0.032, 0.048),
                                 (0.037, 0.043), (0.035, 0.036)], 0.0090, M['brass'], bevel=0.0009, segs=2)
B.sym_prism('front_sight_blade', [(0.014, 0.046), (0.014, 0.055), (0.018, 0.059), (0.024, 0.057),
                                  (0.027, 0.051), (0.027, 0.046)], 0.0024, M['steel_bare'], bevel=0.0004, segs=1)
# sling stud under front band
sw = [(0.045, -0.060), (0.045, -0.078), (0.052, -0.086), (0.066, -0.086), (0.073, -0.077), (0.073, -0.060)]
B.bar('front_sling_loop', sw, half_y=0.0028, half_n=0.0025, mat=M['brass'], samples=5)
B.cyl_x('front_sling_stud', 0.052, 0.066, 0, -0.060, 0.0032, M['brass'], segs=16, bevel=0.0004)

# perforated / slotted heat shield over upper barrel
shield = L.box('heat_shield', 0.130, 0.330, -0.030, 0.030, Z_UP + 0.012, Z_UP + 0.041, M['steel_dark'], bevel=0.0035, segs=2)
B.reg(shield)
slot_count = 6
slot_w = 0.018
slot_gap = 0.0125
start_x = 0.148
for k in range(slot_count):
    xc = start_x + k * (slot_w + slot_gap)
    cut = L.box(f'slot_cut_{k}', xc, xc + slot_w, -0.045, 0.045, Z_UP + 0.004, Z_UP + 0.055, None, bevel=0.0)
    L.boolean_diff(shield, cut)
# brass end braces on shield
for xb in (0.126, 0.326):
    B.sym_box(f'shield_brace_{xb:.3f}', xb, xb + 0.010, 0.0315, Z_UP + 0.008, Z_UP + 0.044, M['brass'], bevel=0.0016, segs=2)
    for sy in (-1, 1):
        B.screw(f'shield_brace_screw_{xb:.3f}_{sy}', xb + 0.005, sy * 0.0315, Z_UP + 0.027, 0.0038, M['brass'], facing=sy, angle_deg=15)

# ===========================================================================
# Fore-end wood + pump action assembly (exported as shotgun_pump)
# ===========================================================================
pump_sections = [
    (0.180, -0.010, -0.050, 0.0200),
    (0.196, -0.005, -0.066, 0.0272),
    (0.230, -0.004, -0.071, 0.0292),
    (0.290, -0.004, -0.072, 0.0292),
    (0.340, -0.005, -0.068, 0.0286),
    (0.362, -0.008, -0.058, 0.0260),
]
B.loft_x('pump_forend_wood', pump_sections, M['wood'], n=2.6, samples=36, sharp_deg=56.0)
# pump brass collar around lower tube at front & rear
for xc in (0.176, 0.366):
    prof = [(xc - 0.009, 0.0180), (xc - 0.007, 0.0228), (xc - 0.003, 0.0236), (xc + 0.003, 0.0236),
            (xc + 0.007, 0.0228), (xc + 0.009, 0.0180), (xc + 0.009, 0.0150), (xc - 0.009, 0.0150)]
    B.revolve(f'pump_collar_{xc:.3f}', prof, 'X', M['brass'], segs=48, closed=True, sharp_deg=34.0, loc=(0, 0, Z_LO))
# steel action bars from forend to receiver
for sy in (-1, 1):
    B.sym_box(f'pump_action_bar_{sy}', 0.350, 0.462, 0.0001, 0, 0, M['steel_dark']) if False else None
    B.box(f'pump_action_bar_{sy}', 0.348, 0.462, sy * 0.0155, sy * 0.0235, -0.034, -0.014, M['steel_dark'], bevel=0.0016, segs=2)
    B.screw(f'pump_bar_screw_{sy}', 0.352, sy * 0.0235, -0.024, 0.0040, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'pump_forend_screw_{sy}', 0.205, sy * 0.0270, -0.036, 0.0044, M['brass'], facing=sy, angle_deg=-20)
# forend wood dark grip inlay strips (high detail)
for sy in (-1, 1):
    y0, y1 = (sy * 0.0292, sy * 0.0308) if sy > 0 else (sy * 0.0308, sy * 0.0292)
    B.prism(f'pump_inlay_{sy}', [(0.216, -0.030), (0.242, -0.038), (0.300, -0.038), (0.326, -0.030),
                                 (0.320, -0.024), (0.300, -0.031), (0.242, -0.031), (0.222, -0.024)],
            y0, y1, M['wood_dark'], bevel=0.0004, segs=1)

# ===========================================================================
# Receiver / side plates / gauge / copper pipe / valve / loading gate
# ===========================================================================
rec_pts = [
    (0.432, 0.025), (0.456, 0.041), (0.575, 0.043), (0.622, 0.035),
    (0.666, 0.018), (0.674, -0.018), (0.650, -0.048), (0.560, -0.055),
    (0.470, -0.052), (0.434, -0.032),
]
B.sym_prism('receiver_main', rec_pts, 0.0310, M['steel'], bevel=0.0034, segs=3)
# top rail & rear sight
B.sym_box('receiver_top_rail', 0.442, 0.586, 0.0105, 0.041, 0.049, M['steel_dark'], bevel=0.0016, segs=2)
for i in range(5):
    xx = 0.450 + i * 0.026
    B.sym_box(f'rail_tooth_{i}', xx, xx + 0.012, 0.0125, 0.048, 0.053, M['steel'], bevel=0.0009, segs=1)
rear_pts = [(0.548, 0.049), (0.548, 0.064), (0.556, 0.068), (0.572, 0.068), (0.580, 0.062), (0.580, 0.049)]
B.sym_prism('rear_sight_base', rear_pts, 0.0105, M['brass'], bevel=0.0010, segs=2)
for sy in (-1, 1):
    B.box(f'rear_sight_ear_{sy}', 0.554, 0.570, sy * 0.0032, sy * 0.0100, 0.064, 0.074, M['steel_bare'], bevel=0.0008, segs=1)
# hammer/lever spur on top rear
hammer_pts = [(0.612, 0.042), (0.622, 0.058), (0.638, 0.069), (0.652, 0.064), (0.646, 0.050), (0.630, 0.038)]
B.sym_prism('hammer_spur', hammer_pts, 0.0062, M['steel_dark'], bevel=0.0010, segs=2)

for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    # side plate
    plate = [(0.462, 0.032), (0.566, 0.034), (0.612, 0.020), (0.654, 0.006), (0.658, -0.020),
             (0.630, -0.042), (0.560, -0.048), (0.470, -0.045), (0.454, -0.028)]
    y0, y1 = (sy * 0.0310, sy * 0.0346) if sy > 0 else (sy * 0.0346, sy * 0.0310)
    B.prism(f'receiver_side_plate_{tag}', plate, y0, y1, M['steel_bare'], bevel=0.0015, segs=2)
    # loading gate / ejection port inset
    B.box(f'loading_port_{tag}', 0.505, 0.585, sy * 0.0346 - sy * 0.0012, sy * 0.0346 + sy * 0.0012,
          0.004, 0.026, M['steel_dark'], bevel=0.0010, segs=2)
    B.box(f'loading_port_dark_{tag}', 0.512, 0.574, sy * 0.0346 - sy * 0.0004, sy * 0.0346 + sy * 0.0004,
          0.008, 0.022, M['black'], bevel=0.0, segs=1)
    # bolt block peeking through the port
    B.cyl_x(f'bolt_visible_{tag}', 0.520, 0.580, sy * 0.0348, 0.015, 0.0082, M['steel_bare'], segs=26, bevel=0.0005)
    # brass trim strips & screws
    trim = [(0.470, 0.026), (0.496, 0.030), (0.498, -0.034), (0.474, -0.040), (0.462, -0.026)]
    y0t, y1t = (sy * 0.0346, sy * 0.0368) if sy > 0 else (sy * 0.0368, sy * 0.0346)
    B.prism(f'receiver_brass_trim_{tag}', trim, y0t, y1t, M['brass'], bevel=0.0010, segs=2)
    B.screw(f'receiver_screw_front_{tag}', 0.480, sy * 0.0346, 0.010, 0.0048, M['brass'], facing=sy, angle_deg=15)
    B.screw(f'receiver_screw_rear_{tag}', 0.634, sy * 0.0346, -0.014, 0.0048, M['brass'], facing=sy, angle_deg=-25)
    B.rivet(f'receiver_rivet_top_{tag}', 0.604, sy * 0.0346, 0.022, 0.0030, M['brass'], facing=sy)
    # copper pipe loop to receiver front
    B.tube(f'receiver_pipe_{tag}', [
        (0.510, sy * 0.0368, -0.018), (0.492, sy * 0.0400, -0.036), (0.470, sy * 0.0370, -0.042),
        (0.450, sy * 0.0315, -0.030), (0.438, sy * 0.0260, -0.016),
    ], 0.0040, M['copper'], segs=12, samples=7)
    # pressure valve cylinder
    B.cyl_x(f'valve_cyl_{tag}', 0.512, 0.568, sy * 0.0390, -0.024, 0.0088, M['steel_bare'], segs=26, bevel=0.0006)
    B.cyl_x(f'valve_ring_{tag}', 0.532, 0.538, sy * 0.0390, -0.024, 0.0104, M['brass'], segs=26, bevel=0.0006)
    B.cyl_x(f'valve_cap_{tag}', 0.568, 0.586, sy * 0.0390, -0.024, 0.0066, M['brass_dark'], segs=22, bevel=0.0005)
    B.cyl_y(f'valve_knob_{tag}', sy * 0.041, sy * 0.060, 0.548, -0.024, 0.0080, M['brass'], segs=24, bevel=0.0008)
    B.knurl(f'valve_knob_grip_{tag}', 'Y', min(sy * 0.054, sy * 0.062), max(sy * 0.054, sy * 0.062),
            (0.548, -0.024), 0.0098, M['steel_dark'], peaks_u=10, peaks_v=2, amp=0.0005, segs=54, rows=4)

B.gauge('receiver_gauge', 0.596, -0.010, 0.0218, 0.0346)

# trigger guard / big lever loop
lever_path = [
    (0.510, -0.056), (0.498, -0.082), (0.510, -0.116), (0.540, -0.142),
    (0.580, -0.152), (0.618, -0.146), (0.640, -0.122), (0.648, -0.092),
    (0.640, -0.070), (0.626, -0.060),
]
B.bar('lever_loop_outer', lever_path, half_y=0.0050, half_n=0.0036, mat=M['brass'], samples=7)
inner_loop = [(0.535, -0.082), (0.548, -0.108), (0.578, -0.126), (0.610, -0.122), (0.624, -0.100)]
B.bar('lever_loop_inner', inner_loop, half_y=0.0032, half_n=0.0026, mat=M['brass_dark'], samples=5)
# trigger
trig = [(0.552, -0.055), (0.548, -0.070), (0.553, -0.086), (0.562, -0.094), (0.569, -0.085),
        (0.563, -0.070), (0.562, -0.055)]
B.sym_prism('trigger_blade', trig, 0.0030, M['steel_bare'], bevel=0.0005, segs=1)
B.cyl_y('trigger_pin', -0.012, 0.012, 0.558, -0.050, 0.0030, M['brass'], segs=18, bevel=0.0004)

# ===========================================================================
# Wood stock + brass buttplate + swivel
# ===========================================================================
stock_sections = [
    (0.664, 0.024, -0.046, 0.0220),
    (0.694, 0.028, -0.060, 0.0238),
    (0.742, 0.030, -0.074, 0.0250),
    (0.805, 0.026, -0.090, 0.0256),
    (0.862, 0.022, -0.106, 0.0256),
    (0.905, 0.016, -0.120, 0.0250),
    (0.925, 0.012, -0.127, 0.0242),
]
B.loft_x('stock_wood', stock_sections, M['wood'], n=2.55, samples=38, sharp_deg=56.0)
# brass wrist collar plate / side screws
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    y0, y1 = (sy * 0.0238, sy * 0.0262) if sy > 0 else (sy * 0.0262, sy * 0.0238)
    B.prism(f'stock_wrist_plate_{tag}', [(0.682, 0.018), (0.716, 0.020), (0.724, -0.036), (0.692, -0.052), (0.672, -0.040)],
            y0, y1, M['brass_dark'], bevel=0.0012, segs=2)
    B.screw(f'stock_screw_a_{tag}', 0.698, sy * 0.0252, -0.014, 0.0046, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'stock_screw_b_{tag}', 0.876, sy * 0.0256, -0.074, 0.0044, M['brass'], facing=sy, angle_deg=-25)
    # brass butt side strap
    B.prism(f'stock_edge_strip_{tag}', [(0.878, 0.008), (0.923, 0.002), (0.925, -0.124), (0.892, -0.112), (0.874, -0.090)],
            sy * 0.0256 - sy * 0.0015, sy * 0.0256 + sy * 0.0015, M['brass'], bevel=0.0008, segs=1)
# buttplate
butt_pts = [(0.922, 0.010), (0.934, 0.006), (0.946, -0.004), (0.948, -0.124), (0.938, -0.133),
            (0.922, -0.129), (0.916, -0.124), (0.920, -0.002)]
B.sym_prism('buttplate', butt_pts, 0.0260, M['brass'], bevel=0.0024, segs=2)
for sy in (-1, 1):
    B.screw(f'buttplate_screw_top_{sy}', 0.933, sy * 0.0260, -0.018, 0.0046, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'buttplate_screw_bot_{sy}', 0.936, sy * 0.0260, -0.110, 0.0046, M['brass'], facing=sy, angle_deg=-25)
# sling swivel under stock
sw2 = [(0.875, -0.101), (0.875, -0.120), (0.884, -0.129), (0.900, -0.129), (0.910, -0.118), (0.910, -0.101)]
B.bar('stock_sling_loop', sw2, half_y=0.0028, half_n=0.0025, mat=M['brass'], samples=5)
B.cyl_x('stock_sling_stud', 0.884, 0.900, 0, -0.109, 0.0034, M['brass'], segs=18, bevel=0.0004)
# small under-receiver copper feeder pipe
B.tube('under_receiver_pipe', [(0.470, 0.0, -0.052), (0.440, 0.0, -0.056), (0.400, 0.0, -0.058),
                               (0.376, 0.0, -0.052)], 0.0044, M['copper'], segs=12, samples=6)

B.prune_low(extra_patterns=('pump_inlay*', 'rail_tooth*', 'loading_port_dark*', 'stock_wrist_plate*', 'stock_edge_strip*'))
B.save()
