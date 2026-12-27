"""Steampunk heavy machine gun for the de-castle map (reference: HMG design sheet).
Blender axes: X=0 muzzle -> X~1.16 butt, Z=bore axis up, Y symmetric.
"""
import os
import sys
import math
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import cw_lib as C
from cw_lib import Builder, L, LOW

B = Builder('lmg_castle')
M = B.M

# ===========================================================================
# Muzzle bell / heavy barrel jacket / cooling fins / carry handle / bipod
# ===========================================================================
muzzle_prof = [
    (0.000, 0.000), (0.000, 0.0305), (0.006, 0.0368), (0.020, 0.0372), (0.034, 0.0332),
    (0.048, 0.0298), (0.062, 0.0308), (0.070, 0.0320), (0.070, 0.000),
]
B.revolve('muzzle_bell', muzzle_prof, 'X', M['steel_dark'], segs=56, sharp_deg=38.0)
B.cyl_x('muzzle_bore', 0.003, 0.09, 0, 0, 0.0258, M['black'], segs=36, bevel=0.0)
B.revolve('muzzle_rim', [(0.000, 0.0305), (0.003, 0.0330), (0.010, 0.0330), (0.012, 0.0312),
                         (0.012, 0.0298), (0.004, 0.0290)], 'X', M['brass'], segs=56, closed=True,
          sharp_deg=34.0, loc=(0, 0, 0))

# main barrel jacket
B.cyl_x('barrel_jacket', 0.085, 0.470, 0, 0, 0.0405, M['steel_dark'], segs=56, bevel=0.0010)
# brass jacket bands
for i, (x0, x1, r1) in enumerate([(0.066, 0.108, 0.0420), (0.112, 0.136, 0.0450),
                                  (0.432, 0.462, 0.0455), (0.464, 0.494, 0.0440)]):
    prof = [(x0, 0.0402), (x0 + 0.002, r1), (x0 + 0.006, r1 + 0.0006), (x1 - 0.006, r1 + 0.0006),
            (x1 - 0.002, r1), (x1, 0.0402), (x1, 0.0362), (x0, 0.0362)]
    B.revolve(f'jacket_band_{i}', prof, 'X', M['brass'], segs=60, closed=True, sharp_deg=34.0)
    for sy in (-1, 1):
        B.rivet(f'jacket_band_rivet_{i}_{sy}', (x0 + x1) * 0.5, sy * (r1 + 0.0006), 0.006, 0.0034, M['brass'], facing=sy)

# ribbed cooling fin section
fin_start, fin_end = 0.238, 0.355
fins = 6 if LOW else 12
fin_prof = [(fin_start, 0.0392)]
span = fin_end - fin_start
for k in range(fins):
    xa = fin_start + span * k / fins
    xb = fin_start + span * (k + 1) / fins
    fin_prof.extend([
        (xa + 0.0002, 0.0405),
        (xa + (xb - xa) * 0.18, 0.0512),
        (xa + (xb - xa) * 0.82, 0.0512),
        (xb - 0.0002, 0.0405),
    ])
B.revolve('barrel_fins', fin_prof, 'X', M['steel_dark'], segs=(24 if LOW else 52), sharp_deg=40.0)
B.revolve('fin_front_ring', [(0.230, 0.0400), (0.230, 0.0450), (0.233, 0.0460), (0.242, 0.0460),
                             (0.245, 0.0430), (0.245, 0.0400)], 'X', M['brass_dark'], segs=52,
          closed=False, sharp_deg=36.0)
B.revolve('fin_rear_ring', [(0.350, 0.0400), (0.350, 0.0430), (0.353, 0.0460), (0.362, 0.0460),
                            (0.365, 0.0450), (0.365, 0.0400)], 'X', M['brass_dark'], segs=52,
          closed=False, sharp_deg=36.0)

# front sight tower
B.sym_prism('front_sight_base', [(0.070, 0.042), (0.070, 0.053), (0.076, 0.060), (0.094, 0.060),
                                 (0.102, 0.052), (0.102, 0.042)], 0.0115, M['brass'], bevel=0.0010, segs=2)
B.sym_prism('front_sight_blade', [(0.078, 0.058), (0.078, 0.073), (0.082, 0.079), (0.089, 0.076),
                                  (0.092, 0.066), (0.092, 0.058)], 0.0026, M['steel_bare'], bevel=0.0004, segs=1)
B.sym_box('front_sight_rib', 0.092, 0.128, 0.0070, 0.036, 0.046, M['steel_dark'], bevel=0.0012, segs=2)

# top carry handle: vertical brass post + wood grip
B.box('carry_post', 0.398, 0.422, -0.011, 0.011, 0.036, 0.100, M['brass'], bevel=0.0022, segs=2)
B.revolve('carry_post_base', [(0.395, 0.0), (0.395, 0.0140), (0.399, 0.0180), (0.418, 0.0180),
                              (0.424, 0.0140), (0.424, 0.0)], 'X', M['brass_dark'], segs=32,
          sharp_deg=36.0, loc=(0, 0, 0.043))
B.revolve('carry_post_cap', [(0.094, 0.0), (0.094, 0.0130), (0.098, 0.0168), (0.111, 0.0150),
                             (0.115, 0.0128), (0.115, 0.0)], 'Z', M['brass'], segs=32,
          sharp_deg=36.0, loc=(0.410, 0, 0))
# wood handle grip along X at z=0.108, x 0.414..0.548
grip_secs = [
    (0.412, 0.123, 0.091, 0.0125),
    (0.425, 0.127, 0.089, 0.0168),
    (0.455, 0.128, 0.088, 0.0176),
    (0.505, 0.129, 0.089, 0.0176),
    (0.538, 0.127, 0.091, 0.0165),
    (0.552, 0.122, 0.095, 0.0120),
]
B.loft_x('carry_grip_wood', grip_secs, M['wood_grip'], n=2.3, samples=28, sharp_deg=50.0)
B.revolve('carry_grip_front_ring', [(0.406, 0.0), (0.406, 0.0145), (0.409, 0.0178), (0.416, 0.0182),
                                    (0.420, 0.0160), (0.420, 0.0)], 'X', M['brass'], segs=32,
          sharp_deg=36.0, loc=(0, 0, 0.108))
B.revolve('carry_grip_rear_cap', [(0.546, 0.0), (0.546, 0.0150), (0.551, 0.0182), (0.560, 0.0168),
                                  (0.566, 0.0110), (0.566, 0.0)], 'X', M['brass'], segs=32,
          sharp_deg=36.0, loc=(0, 0, 0.108))
# carry handle rear brace to receiver top
B.bar('carry_rear_brace', [(0.545, 0.105), (0.540, 0.085), (0.540, 0.060)], half_y=0.0070, half_n=0.0045,
      mat=M['brass_dark'], samples=5, offset_y=0.0)

# under-barrel support tube + folded bipod/handle
B.cyl_x('support_tube', 0.118, 0.432, 0, -0.076, 0.0185, M['steel_dark'], segs=40, bevel=0.0008)
for i, (x0, x1, rr) in enumerate([(0.130, 0.155, 0.0230), (0.270, 0.300, 0.0220), (0.390, 0.415, 0.0215)]):
    B.revolve(f'support_ring_{i}', [(x0, 0.0185), (x0 + 0.002, rr), (x0 + 0.005, rr + 0.0005),
                                    (x1 - 0.005, rr + 0.0005), (x1 - 0.002, rr), (x1, 0.0185),
                                    (x1, 0.0160), (x0, 0.0160)], 'X', M['brass'], segs=40,
              closed=True, sharp_deg=34.0)
B.revolve('support_knurled_cap', [(0.100, 0.0), (0.100, 0.0140), (0.104, 0.0172), (0.112, 0.0172),
                                  (0.118, 0.0190), (0.118, 0.0)], 'X', M['steel_bare'], segs=36,
          sharp_deg=36.0, loc=(0, 0, -0.076))
B.knurl('support_cap_knurl', 'X', 0.103, 0.116, (0, -0.076), 0.0186, M['steel_bare'],
        peaks_u=14, peaks_v=2, amp=0.0005, segs=64, rows=4)
# clamp bracket joining support tube to jacket
for sy in (-1, 1):
    B.box(f'support_clamp_side_{sy}', 0.116, 0.142, sy * 0.0290, sy * 0.0365, -0.080, -0.030, M['brass'], bevel=0.0016, segs=2)
    B.screw(f'support_clamp_screw_{sy}', 0.129, sy * 0.0365, -0.055, 0.0042, M['brass'], facing=sy, angle_deg=15)
B.sym_box('support_clamp_bridge', 0.116, 0.142, 0.0365, -0.080, 0.030, M['brass_dark'], bevel=0.0018, segs=2)
# folded bipod legs under support tube
for sy in (-1, 1):
    leg = [(0.160, sy * 0.020, -0.088), (0.190, sy * 0.026, -0.102), (0.260, sy * 0.027, -0.110),
           (0.330, sy * 0.022, -0.112), (0.378, sy * 0.015, -0.115)]
    B.tube(f'bipod_leg_{sy}', leg, 0.0072, M['steel_dark'], segs=12, samples=8)
    B.revolve(f'bipod_foot_{sy}', [(0.376, 0.0), (0.378, 0.0100), (0.388, 0.0115), (0.397, 0.0100),
                                   (0.400, 0.0)], 'X', M['steel_bare'], segs=24, sharp_deg=36.0,
              loc=(0, sy * 0.015, -0.115))
    B.revolve(f'bipod_hinge_{sy}', [(-0.011, 0.0), (-0.011, 0.0110), (-0.007, 0.0130), (0.007, 0.0130),
                                    (0.011, 0.0110), (0.011, 0.0)], 'Y', M['brass'], segs=24,
              sharp_deg=36.0, loc=(0.155, sy * 0.024, -0.088))
# top tube/bar above bipod (small gas piston)
B.cyl_x('gas_piston', 0.170, 0.360, 0, -0.058, 0.0120, M['steel'], segs=32, bevel=0.0006)
B.cyl_x('gas_piston_sleeve', 0.215, 0.320, 0, -0.058, 0.0165, M['steel_dark'], segs=32, bevel=0.0008)
for xx in (0.176, 0.352):
    B.revolve(f'gas_piston_cap_{xx:.3f}', [(xx - 0.006, 0.0), (xx - 0.006, 0.0150), (xx - 0.002, 0.0170),
                                           (xx + 0.004, 0.0170), (xx + 0.008, 0.0130), (xx + 0.008, 0.0)],
              'X', M['brass_dark'], segs=28, sharp_deg=36.0, loc=(0, 0, -0.058))

# long copper pressure pipes along both sides of jacket
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    B.tube(f'jacket_pipe_{tag}', [
        (0.470, sy * 0.042, 0.010), (0.420, sy * 0.048, 0.018), (0.350, sy * 0.049, 0.008),
        (0.260, sy * 0.049, 0.000), (0.160, sy * 0.047, 0.008), (0.112, sy * 0.041, 0.016),
    ], 0.0054, M['copper'], segs=12, samples=8)
    B.revolve(f'jacket_pipe_front_union_{tag}', [(0.100, 0.0), (0.100, 0.0100), (0.104, 0.0125), (0.118, 0.0125),
                                                 (0.122, 0.0098), (0.122, 0.0)], 'X', M['brass'], segs=28,
              sharp_deg=36.0, loc=(0, sy * 0.041, 0.016))
    B.revolve(f'jacket_pipe_T_{tag}', [(0.404, 0.0), (0.404, 0.0100), (0.408, 0.0130), (0.432, 0.0130),
                                       (0.436, 0.0100), (0.436, 0.0)], 'X', M['brass'], segs=28,
              sharp_deg=36.0, loc=(0, sy * 0.049, 0.014))
    B.cyl_y(f'jacket_pipe_valve_{tag}', sy * 0.045, sy * 0.066, 0.420, 0.014, 0.0088, M['brass'], segs=24, bevel=0.0008)
    B.knurl(f'jacket_pipe_valve_grip_{tag}', 'Y', min(sy * 0.060, sy * 0.068), max(sy * 0.060, sy * 0.068),
            (0.420, 0.014), 0.0105, M['steel_dark'], peaks_u=10, peaks_v=2, amp=0.0005, segs=54, rows=4)

# ===========================================================================
# Receiver / top cover / rear sight / side plates / pipes / gauge / trigger
# ===========================================================================
rec_pts = [
    (0.458, 0.032), (0.476, 0.052), (0.580, 0.058), (0.680, 0.056), (0.752, 0.042),
    (0.790, 0.020), (0.798, -0.012), (0.778, -0.048), (0.680, -0.058), (0.520, -0.055), (0.466, -0.038),
]
B.sym_prism('receiver_main', rec_pts, 0.0385, M['steel'], bevel=0.0036, segs=3)
# top feed cover + rear sight ladder
B.sym_box('feed_cover', 0.548, 0.648, 0.0310, 0.056, 0.070, M['brass_dark'], bevel=0.0028, segs=2)
B.sym_box('feed_cover_hinge', 0.520, 0.556, 0.0080, 0.054, 0.074, M['brass'], bevel=0.0016, segs=2)
ladder_pts = [(0.606, 0.060), (0.606, 0.102), (0.612, 0.108), (0.626, 0.108), (0.634, 0.100), (0.634, 0.060)]
B.sym_prism('rear_sight_ladder', ladder_pts, 0.0110, M['steel_bare'], bevel=0.0010, segs=2)
for zz in (0.073, 0.086, 0.098):
    B.sym_box(f'rear_sight_notch_{zz:.3f}', 0.610, 0.630, 0.0040, 0, 0, M['black']) if False else None
    B.box(f'rear_sight_notch_{zz:.3f}', 0.612, 0.628, -0.0040, 0.0040, zz - 0.0025, zz + 0.0025, M['black'], bevel=0.0, segs=1)
B.sym_box('rear_sight_base', 0.598, 0.642, 0.0155, 0.053, 0.064, M['steel'], bevel=0.0018, segs=2)
for sy in (-1, 1):
    B.screw(f'rear_sight_screw_{sy}', 0.620, sy * 0.0155, 0.058, 0.0040, M['brass'], facing=sy, angle_deg=15)
# top rear latch knob & small sight post
B.knurl('rear_latch_knob', 'X', 0.655, 0.678, (0, 0.054), 0.0150, M['brass'], peaks_u=16, peaks_v=2, amp=0.0005, segs=80, rows=6)
B.sym_box('rear_latch_mount', 0.642, 0.686, 0.0180, 0.044, 0.062, M['steel_dark'], bevel=0.0018, segs=2)

for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    # large side armor plates
    plate = [(0.470, 0.040), (0.570, 0.048), (0.676, 0.046), (0.734, 0.032), (0.752, 0.008),
             (0.736, -0.038), (0.672, -0.048), (0.548, -0.046), (0.476, -0.036), (0.462, -0.010)]
    y0, y1 = (sy * 0.0385, sy * 0.0422) if sy > 0 else (sy * 0.0422, sy * 0.0385)
    B.prism(f'receiver_side_plate_{tag}', plate, y0, y1, M['steel_bare'], bevel=0.0016, segs=2)
    # front brass trim & rear brass trim
    for (pts, xtag) in (
        ([(0.476, 0.028), (0.506, 0.036), (0.508, -0.030), (0.486, -0.038), (0.470, -0.020)], 'front'),
        ([(0.690, 0.032), (0.724, 0.024), (0.736, 0.000), (0.698, -0.020), (0.680, -0.008)], 'rear'),
    ):
        y0t, y1t = (sy * 0.0422, sy * 0.0448) if sy > 0 else (sy * 0.0448, sy * 0.0422)
        B.prism(f'receiver_trim_{xtag}_{tag}', pts, y0t, y1t, M['brass'], bevel=0.0010, segs=2)
    B.screw(f'receiver_screw_front_{tag}', 0.486, sy * 0.0422, 0.004, 0.0048, M['brass'], facing=sy, angle_deg=15)
    B.screw(f'receiver_screw_mid_{tag}', 0.704, sy * 0.0422, 0.008, 0.0048, M['brass'], facing=sy, angle_deg=-20)
    B.rivet(f'receiver_rivet_top_{tag}', 0.562, sy * 0.0422, 0.038, 0.0032, M['brass'], facing=sy)
    B.rivet(f'receiver_rivet_low_{tag}', 0.674, sy * 0.0422, -0.041, 0.0032, M['brass'], facing=sy)
    # feed window recess frame (static)
    B.box(f'feed_window_frame_{tag}', 0.508, 0.592, sy * 0.0422 - sy * 0.0014, sy * 0.0422 + sy * 0.0014,
          0.002, 0.044, M['steel_dark'], bevel=0.0010, segs=2)
    B.box(f'feed_window_dark_{tag}', 0.514, 0.586, sy * 0.0422 - sy * 0.0004, sy * 0.0422 + sy * 0.0004,
          0.006, 0.040, M['black'], bevel=0.0, segs=1)
    # brass belt guide rails around cartridges
    for zz, nm in ((0.045, 'top'), (-0.004, 'bot')):
        B.box(f'feed_rail_{nm}_{tag}', 0.508, 0.594, sy * 0.0430, sy * 0.0520, zz, zz + 0.007, M['brass_dark'], bevel=0.0012, segs=2)
    # copper feed pipe to receiver front
    B.tube(f'receiver_pipe_{tag}', [
        (0.678, sy * 0.0440, -0.018), (0.654, sy * 0.0490, -0.036), (0.620, sy * 0.0460, -0.040),
        (0.586, sy * 0.0430, -0.030), (0.570, sy * 0.0400, -0.014),
    ], 0.0042, M['copper'], segs=12, samples=7)
    # receiver valve / small piston
    B.cyl_x(f'receiver_valve_{tag}', 0.610, 0.672, sy * 0.0448, -0.024, 0.0088, M['steel_bare'], segs=26, bevel=0.0006)
    B.cyl_x(f'receiver_valve_ring_{tag}', 0.632, 0.638, sy * 0.0448, -0.024, 0.0104, M['brass'], segs=26, bevel=0.0006)
    B.cyl_y(f'receiver_valve_knob_{tag}', sy * 0.046, sy * 0.066, 0.650, -0.024, 0.0082, M['brass'], segs=24, bevel=0.0008)
    B.knurl(f'receiver_valve_knurl_{tag}', 'Y', min(sy * 0.060, sy * 0.068), max(sy * 0.060, sy * 0.068),
            (0.650, -0.024), 0.0100, M['steel_dark'], peaks_u=10, peaks_v=2, amp=0.0005, segs=54, rows=4)
B.gauge('receiver_gauge', 0.693, -0.008, 0.0225, 0.0422)

# trigger guard + trigger
guard = [(0.664, -0.060), (0.666, -0.082), (0.682, -0.102), (0.710, -0.114),
         (0.742, -0.112), (0.762, -0.096), (0.772, -0.072), (0.772, -0.056)]
B.bar('trigger_guard', guard, half_y=0.0050, half_n=0.0036, mat=M['brass'], samples=7)
trig = [(0.708, -0.060), (0.704, -0.075), (0.709, -0.090), (0.718, -0.098), (0.725, -0.089),
        (0.718, -0.073), (0.717, -0.060)]
B.sym_prism('trigger_blade', trig, 0.0030, M['steel_bare'], bevel=0.0005, segs=1)
B.cyl_y('trigger_pin', -0.013, 0.013, 0.714, -0.054, 0.0032, M['brass'], segs=18, bevel=0.0004)

# ===========================================================================
# Side ammunition box + belt cartridges (split as lmg_magazine)
# ===========================================================================
box_y = 0.052
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    # brass feed cartridge row: 5 rounds, bullet forward (-X)
    for k in range(5):
        zc = 0.036 - k * 0.0185
        B.bullet(f'mag_bullet_{tag}_{k}', 0.512, sy * 0.0475, zc, 0.064, 0.0070, axis='X')
        # belt link clip
        B.box(f'mag_belt_link_{tag}_{k}', 0.560, 0.574, sy * 0.0410, sy * 0.0545, zc - 0.0050, zc + 0.0050,
              M['steel_dark'], bevel=0.0012, segs=1)
# box body below receiver
mag_box_pts = [(0.506, -0.058), (0.616, -0.058), (0.606, -0.200), (0.516, -0.200)]
B.prism('mag_box_body', mag_box_pts, -box_y, box_y, M['brass_dark'], bevel=0.0030, segs=2)
# front/rear reinforced panels, top chute, bottom plate, side embossed plates, handle
B.sym_box('mag_box_chute', 0.520, 0.600, 0.0430, -0.076, -0.052, M['brass'], bevel=0.0026, segs=2)
B.sym_box('mag_box_top_plate', 0.502, 0.620, 0.0545, -0.066, -0.056, M['brass'], bevel=0.0022, segs=2)
B.prism('mag_box_bottom', [(0.512, -0.208), (0.610, -0.208), (0.616, -0.194), (0.506, -0.194)],
        -0.0565, 0.0565, M['brass'], bevel=0.0022, segs=2)
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    y0, y1 = (sy * box_y, sy * (box_y + 0.004)) if sy > 0 else (sy * (box_y + 0.004), sy * box_y)
    panel = [(0.520, -0.070), (0.604, -0.070), (0.600, -0.150), (0.584, -0.176), (0.532, -0.176), (0.516, -0.150)]
    B.prism(f'mag_box_panel_{tag}', panel, y0, y1, M['brass'], bevel=0.0014, segs=2)
    inner = [(0.530, -0.080), (0.594, -0.080), (0.592, -0.146), (0.578, -0.166), (0.538, -0.166), (0.524, -0.146)]
    y0i, y1i = (sy * (box_y + 0.004), sy * (box_y + 0.0055)) if sy > 0 else (sy * (box_y + 0.0055), sy * (box_y + 0.004))
    B.prism(f'mag_box_emboss_{tag}', inner, y0i, y1i, M['brass_dark'], bevel=0.0010, segs=2)
    for xx, zz in ((0.524, -0.066), (0.600, -0.066), (0.524, -0.188), (0.604, -0.188)):
        B.rivet(f'mag_box_rivet_{tag}_{xx:.3f}_{zz:.3f}', xx, sy * (box_y + 0.004), zz, 0.0036, M['brass'], facing=sy)
    # latch / carrying handle bracket
    B.box(f'mag_side_latch_{tag}', 0.556, 0.576, sy * (box_y + 0.004), sy * (box_y + 0.012), -0.118, -0.094,
          M['steel_bare'], bevel=0.0016, segs=2)
    B.screw(f'mag_latch_screw_{tag}', 0.566, sy * (box_y + 0.012), -0.106, 0.0042, M['brass'], facing=sy, angle_deg=15)
B.bar('mag_box_handle', [(0.540, -0.165), (0.545, -0.188), (0.562, -0.198), (0.582, -0.188), (0.586, -0.165)],
      half_y=0.0060, half_n=0.0040, mat=M['steel_bare'], samples=5, offset_y=0.0)
B.tube('mag_box_handle_grip', [(0.540, 0.0, -0.194), (0.560, 0.0, -0.200), (0.586, 0.0, -0.194)], 0.0065,
       M['wood_grip'], segs=12, samples=6)

# bolt / charging handle assemblies (exported as lmg_bolt)
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    B.cyl_x(f'bolt_tube_{tag}', 0.636, 0.724, sy * 0.0440, 0.028, 0.0112, M['steel_bare'], segs=28, bevel=0.0007)
    B.revolve(f'bolt_collar_a_{tag}', [(0.632, 0.0), (0.632, 0.0132), (0.636, 0.0150), (0.648, 0.0150),
                                       (0.652, 0.0120), (0.652, 0.0)], 'X', M['brass'], segs=28,
              sharp_deg=36.0, loc=(0, sy * 0.0440, 0.028))
    B.revolve(f'bolt_collar_b_{tag}', [(0.712, 0.0), (0.712, 0.0120), (0.716, 0.0146), (0.730, 0.0142),
                                       (0.736, 0.0100), (0.736, 0.0)], 'X', M['brass_dark'], segs=28,
              sharp_deg=36.0, loc=(0, sy * 0.0440, 0.028))
    B.tube(f'bolt_arm_{tag}', [(0.700, sy * 0.0440, 0.028), (0.706, sy * 0.0600, 0.020),
                               (0.700, sy * 0.0660, 0.004)], 0.0060, M['steel_bare'], segs=12, samples=6)
    B.cyl_y(f'bolt_knob_{tag}', sy * 0.063, sy * 0.080, 0.698, -0.002, 0.0105, M['brass'], segs=28, bevel=0.0010)
    B.knurl(f'bolt_knob_grip_{tag}', 'Y', min(sy * 0.072, sy * 0.082), max(sy * 0.072, sy * 0.082),
            (0.698, -0.002), 0.0110, M['steel_dark'], peaks_u=12, peaks_v=2, amp=0.0005, segs=60, rows=4)

# ===========================================================================
# Wood pistol grip + stock + brass buttplate + swivel
# ===========================================================================
grip_sections = [
    (-0.052, 0.722, 0.790, 0.0215),
    (-0.062, 0.726, 0.800, 0.0232),
    (-0.080, 0.734, 0.812, 0.0244),
    (-0.100, 0.744, 0.824, 0.0248),
    (-0.124, 0.754, 0.836, 0.0248),
    (-0.148, 0.764, 0.848, 0.0244),
    (-0.166, 0.772, 0.856, 0.0234),
    (-0.176, 0.776, 0.860, 0.0215),
]
B.loft_z('grip_wood', grip_sections, M['wood_grip'], n=2.45, samples=36, sharp_deg=56.0)
for sy in (-1, 1):
    B.screw(f'grip_screw_top_{sy}', 0.760, sy * 0.0248, -0.102, 0.0054, M['brass'], facing=sy, angle_deg=30)
    B.screw(f'grip_screw_bot_{sy}', 0.800, sy * 0.0242, -0.154, 0.0052, M['brass'], facing=sy, angle_deg=-25)
# grip butt cap
cap_pts = [(0.770, -0.172), (0.774, -0.184), (0.788, -0.191), (0.842, -0.191), (0.858, -0.184),
           (0.864, -0.170), (0.858, -0.162), (0.786, -0.162)]
B.sym_prism('grip_cap', cap_pts, 0.0222, M['brass'], bevel=0.0020, segs=2)
for sy in (-1, 1):
    B.rivet(f'grip_cap_pin_{sy}', 0.816, sy * 0.0222, -0.180, 0.0030, M['brass'], facing=sy)

stock_sections = [
    (0.772, 0.030, -0.046, 0.0230),
    (0.796, 0.032, -0.058, 0.0245),
    (0.850, 0.038, -0.072, 0.0262),
    (0.920, 0.038, -0.086, 0.0270),
    (0.990, 0.032, -0.100, 0.0272),
    (1.060, 0.024, -0.114, 0.0270),
    (1.110, 0.016, -0.126, 0.0262),
    (1.140, 0.010, -0.134, 0.0252),
]
B.loft_x('stock_wood', stock_sections, M['wood'], n=2.55, samples=38, sharp_deg=56.0)
# raised comb
comb_sections = [
    (0.846, 0.045, 0.028, 0.0235),
    (0.900, 0.048, 0.030, 0.0245),
    (0.975, 0.042, 0.028, 0.0245),
    (1.030, 0.032, 0.022, 0.0230),
]
B.loft_x('stock_comb', comb_sections, M['wood_dark'], n=2.3, samples=30, sharp_deg=52.0)
# brass wrist band and side screws/plates
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    y0, y1 = (sy * 0.0248, sy * 0.0280) if sy > 0 else (sy * 0.0280, sy * 0.0248)
    B.prism(f'stock_wrist_plate_{tag}', [(0.786, 0.028), (0.832, 0.034), (0.842, -0.040), (0.804, -0.056), (0.778, -0.040)],
            y0, y1, M['brass_dark'], bevel=0.0012, segs=2)
    B.screw(f'stock_screw_a_{tag}', 0.804, sy * 0.0268, -0.012, 0.0048, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'stock_screw_b_{tag}', 1.060, sy * 0.0270, -0.076, 0.0046, M['brass'], facing=sy, angle_deg=-25)
    B.rivet(f'stock_rivet_{tag}', 0.985, sy * 0.0272, 0.010, 0.0032, M['brass'], facing=sy)
    B.prism(f'stock_edge_strip_{tag}', [(1.086, 0.016), (1.136, 0.006), (1.140, -0.130), (1.102, -0.120), (1.082, -0.104)],
            sy * 0.0262 - sy * 0.0015, sy * 0.0262 + sy * 0.0015, M['brass'], bevel=0.0008, segs=1)
# buttplate
butt_pts = [(1.136, 0.014), (1.148, 0.010), (1.160, 0.000), (1.162, -0.128), (1.152, -0.138),
            (1.136, -0.134), (1.130, -0.128), (1.134, -0.002)]
B.sym_prism('buttplate', butt_pts, 0.0272, M['brass'], bevel=0.0026, segs=2)
for sy in (-1, 1):
    B.screw(f'buttplate_screw_top_{sy}', 1.147, sy * 0.0272, -0.018, 0.0048, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'buttplate_screw_bot_{sy}', 1.150, sy * 0.0272, -0.114, 0.0048, M['brass'], facing=sy, angle_deg=-25)
# sling swivel under stock
sw = [(1.010, -0.106), (1.010, -0.126), (1.020, -0.136), (1.038, -0.136), (1.048, -0.124), (1.048, -0.106)]
B.bar('stock_sling_loop', sw, half_y=0.0028, half_n=0.0025, mat=M['brass'], samples=5)
B.cyl_x('stock_sling_stud', 1.020, 1.038, 0, -0.116, 0.0034, M['brass'], segs=18, bevel=0.0004)

B.prune_low(extra_patterns=('mag_box_emboss*', 'jacket_pipe_valve_grip*', 'feed_rail*',
                            'fin_front_ring', 'fin_rear_ring', 'support_ring*'))
B.save()
