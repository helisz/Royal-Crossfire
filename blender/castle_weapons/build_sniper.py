"""Steampunk scoped sniper rifle for the de-castle map (reference: sniper design sheet).
Blender axes: X=0 muzzle -> X~1.10 butt, Z=bore axis up, Y symmetric.
"""
import os
import sys
import math
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import cw_lib as C
from cw_lib import Builder, L, LOW

B = Builder('sniper_castle')
M = B.M

# ===========================================================================
# Muzzle brake / barrel / copper cooling coil / under-barrel rod
# ===========================================================================
# slotted muzzle brake: top & bottom bars bridged at rear
for z0, z1, tag in ((0.018, 0.034, 'top'), (-0.012, 0.004, 'bot')):
    B.sym_box(f'brake_bar_{tag}', 0.000, 0.070, 0.0215, z0, z1, M['steel_dark'], bevel=0.0026, segs=2)
B.sym_box('brake_bridge', 0.048, 0.072, 0.0215, -0.012, 0.034, M['steel_dark'], bevel=0.0024, segs=2)
B.sym_box('brake_brass_top', 0.004, 0.020, 0.0230, 0.033, 0.037, M['brass'], bevel=0.0012, segs=2)
B.cyl_x('brake_bore', 0.000, 0.05, 0, 0.004, 0.0102, M['black'], segs=28, bevel=0.0)
for sy in (-1, 1):
    B.screw(f'brake_screw_{sy}', 0.058, sy * 0.0215, 0.003, 0.0044, M['brass'], facing=sy, angle_deg=15)

# main barrel
B.cyl_x('barrel_rear', 0.060, 0.455, 0, 0, 0.0180, M['steel_dark'], segs=48, bevel=0.0008)
B.cyl_x('barrel_front', 0.300, 0.485, 0, 0, 0.0172, M['steel'], segs=48, bevel=0.0008)
# barrel bands
for i, (x0, x1, r0, r1) in enumerate([(0.062, 0.100, 0.0215, 0.0248), (0.304, 0.322, 0.0212, 0.0242),
                                      (0.365, 0.385, 0.0208, 0.0232), (0.474, 0.490, 0.0200, 0.0222)]):
    prof = [(x0, r0), (x0 + 0.0015, r1), (x0 + 0.004, r1 + 0.0004), (x1 - 0.004, r1 + 0.0004),
            (x1 - 0.0015, r1), (x1, r0), (x1, r0 - 0.003), (x0, r0 - 0.003)]
    B.revolve(f'barrel_band_{i}', prof, 'X', M['brass'], segs=56, closed=True, sharp_deg=34.0)
    for sy in (-1, 1):
        B.rivet(f'barrel_band_{i}_rivet_{sy}', (x0 + x1) * 0.5, sy * (r1 + 0.0004), 0.004, 0.0030, M['brass'], facing=sy)

# ribbed copper cooling coil between x=0.128..0.302
ribs = 9 if LOW else 25
coil_prof = [(0.128, 0.0182)]
span = 0.302 - 0.128
for k in range(ribs):
    xa = 0.128 + span * k / ribs
    xb = 0.128 + span * (k + 1) / ribs
    coil_prof.append((xa + (xb - xa) * 0.12, 0.0250))
    coil_prof.append((xa + (xb - xa) * 0.50, 0.0258))
    coil_prof.append((xa + (xb - xa) * 0.88, 0.0250))
    coil_prof.append((xb - 0.0002, 0.0195))
B.revolve('barrel_copper_coil', coil_prof, 'X', M['copper'], segs=(20 if LOW else 44), sharp_deg=46.0)

# under-barrel guide rod with brass end cap + mount
B.cyl_x('guide_rod', 0.066, 0.345, 0, -0.043, 0.0078, M['steel_dark'], segs=28, bevel=0.0005)
B.knurl('guide_rod_knob', 'X', 0.050, 0.070, (0, -0.043), 0.0105, M['steel_bare'], peaks_u=12, peaks_v=2, amp=0.0005, segs=64, rows=4)
B.revolve('guide_rod_cap', [(0.045, 0.0), (0.045, 0.0086), (0.048, 0.0100), (0.052, 0.0100),
                            (0.052, 0.0)], 'X', M['brass_dark'], segs=28, sharp_deg=36.0, loc=(0, 0, -0.043))
# front clamp band joining barrel + guide rod
for sy in (-1, 1):
    B.sym_prism(f'guide_clamp_plate_{sy}', [(0.070, 0.004), (0.096, 0.004), (0.096, -0.052), (0.070, -0.052)],
                0.0040, M['brass'], bevel=0.0010, segs=1) if sy == -1 else None
B.sym_box('guide_clamp_block', 0.070, 0.096, 0.0235, -0.052, 0.024, M['brass'], bevel=0.0020, segs=2)
B.sym_box('guide_clamp_under', 0.070, 0.096, 0.0140, -0.053, -0.030, M['brass_dark'], bevel=0.0016, segs=2)
for sy in (-1, 1):
    B.screw(f'guide_clamp_screw_{sy}', 0.083, sy * 0.0235, -0.030, 0.0045, M['brass'], facing=sy, angle_deg=20)
# sling swivel at fore-end front
sw = [(0.176, -0.064), (0.176, -0.080), (0.184, -0.088), (0.197, -0.088), (0.205, -0.079), (0.205, -0.064)]
B.bar('fore_sling_loop', sw, half_y=0.0028, half_n=0.0025, mat=M['brass'], samples=5)
B.cyl_x('fore_sling_stud', 0.183, 0.198, 0, -0.064, 0.0034, M['brass'], segs=18, bevel=0.0004)

# ===========================================================================
# Wood fore-end
# ===========================================================================
fore_sections = [
    (0.296, 0.006, -0.048, 0.020),
    (0.316, 0.008, -0.062, 0.026),
    (0.365, 0.008, -0.065, 0.0285),
    (0.450, 0.008, -0.065, 0.0285),
    (0.540, 0.008, -0.062, 0.0280),
    (0.598, 0.006, -0.058, 0.0270),
]
B.loft_x('fore_end_wood', fore_sections, M['wood'], n=2.65, samples=36, sharp_deg=56.0)
# thumb-groove dark inlays and brass screws
for sy in (-1, 1):
    y = sy * 0.0286
    B.prism(f'fore_groove_{sy}', [(0.405, -0.026), (0.430, -0.036), (0.500, -0.036), (0.525, -0.028),
                                  (0.520, -0.020), (0.500, -0.026), (0.430, -0.026), (0.410, -0.020)],
            y if sy > 0 else y - sy * 0.0016, y + sy * 0.0016 if sy > 0 else y, M['wood_dark'], bevel=0.0004, segs=1)
    B.screw(f'fore_screw_front_{sy}', 0.322, sy * 0.0268, -0.030, 0.0042, M['brass'], facing=sy, angle_deg=-25)
    B.screw(f'fore_screw_rear_{sy}', 0.575, sy * 0.0278, -0.032, 0.0042, M['brass'], facing=sy, angle_deg=15)
    # brass edge strips
    B.sym_box(f'fore_edge_trim_{sy}', 0.330, 0.570, 0.0001, 0, 0, M['brass']) if False else None
    y0, y1 = (sy * 0.0284, sy * 0.0298) if sy > 0 else (sy * 0.0298, sy * 0.0284)
    B.prism(f'fore_brass_strip_{sy}', [(0.330, -0.060), (0.565, -0.058), (0.565, -0.050), (0.330, -0.052)],
            y0, y1, M['brass_dark'], bevel=0.0007, segs=1)
# barrel band clamp over fore-end tip
B.sym_box('fore_tip_clamp', 0.300, 0.318, 0.0268, -0.064, 0.010, M['brass'], bevel=0.0018, segs=2)
B.screw_pair('fore_tip_clamp_screw', 0.309, 0.0268, -0.038, 0.0044, M['brass'], angle_deg=20)

# ===========================================================================
# Receiver + bolt assembly + gauge/pipes + magazine
# ===========================================================================
rec_pts = [
    (0.595, 0.026), (0.612, 0.038), (0.760, 0.040), (0.792, 0.034),
    (0.862, 0.020), (0.872, -0.008), (0.858, -0.038), (0.792, -0.050),
    (0.700, -0.052), (0.622, -0.042), (0.595, -0.026),
]
B.sym_prism('receiver_main', rec_pts, 0.0275, M['steel'], bevel=0.0032, segs=3)
# top rail (Picatinny-ish teeth)
B.sym_box('receiver_top_rail', 0.608, 0.806, 0.0125, 0.038, 0.046, M['steel_dark'], bevel=0.0016, segs=2)
for i in range(8):
    xx = 0.616 + i * 0.024
    B.sym_box(f'rail_tooth_{i}', xx, xx + 0.012, 0.0145, 0.045, 0.050, M['steel'], bevel=0.0009, segs=1)

# receiver side plates / brass trim + ejection recess
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    plate = [(0.640, 0.026), (0.790, 0.028), (0.820, 0.012), (0.822, -0.028),
             (0.780, -0.044), (0.690, -0.043), (0.636, -0.032), (0.628, -0.004)]
    y0, y1 = (sy * 0.0275, sy * 0.0310) if sy > 0 else (sy * 0.0310, sy * 0.0275)
    B.prism(f'receiver_side_plate_{tag}', plate, y0, y1, M['steel_bare'], bevel=0.0014, segs=2)
    # dark bolt recess channel
    B.box(f'bolt_recess_{tag}', 0.688, 0.810, sy * 0.0310 - sy * 0.0012, sy * 0.0310 + sy * 0.0012,
          0.010, 0.032, M['black'], bevel=0.0, segs=1)
    # decorative brass side trim
    trim = [(0.646, 0.018), (0.676, 0.026), (0.690, 0.022), (0.686, -0.018), (0.654, -0.030), (0.638, -0.020)]
    y0t, y1t = (sy * 0.0310, sy * 0.0335) if sy > 0 else (sy * 0.0335, sy * 0.0310)
    B.prism(f'receiver_brass_trim_{tag}', trim, y0t, y1t, M['brass'], bevel=0.0010, segs=2)
    B.screw(f'receiver_screw_front_{tag}', 0.650, sy * 0.0310, -0.012, 0.0048, M['brass'], facing=sy, angle_deg=10)
    B.screw(f'receiver_screw_rear_{tag}', 0.800, sy * 0.0310, -0.022, 0.0048, M['brass'], facing=sy, angle_deg=-20)
    B.rivet(f'receiver_rivet_top_{tag}', 0.760, sy * 0.0310, 0.022, 0.0030, M['brass'], facing=sy)
    # copper pipe loop from valve to receiver front
    B.tube(f'receiver_pipe_{tag}', [
        (0.694, sy * 0.0335, -0.018), (0.676, sy * 0.0380, -0.034), (0.650, sy * 0.0360, -0.042),
        (0.626, sy * 0.0300, -0.034), (0.606, sy * 0.0250, -0.022),
    ], 0.0040, M['copper'], segs=12, samples=7)
    # side pressure valve cylinder
    B.cyl_x(f'valve_cyl_{tag}', 0.692, 0.744, sy * 0.0360, -0.026, 0.0092, M['steel_bare'], segs=28, bevel=0.0006)
    B.cyl_x(f'valve_stripe_{tag}', 0.710, 0.716, sy * 0.0360, -0.026, 0.0108, M['brass'], segs=28, bevel=0.0006)
    B.cyl_x(f'valve_cap_{tag}', 0.744, 0.762, sy * 0.0360, -0.026, 0.0068, M['brass_dark'], segs=24, bevel=0.0005)
    # valve knob
    B.cyl_y(f'valve_knob_{tag}', sy * 0.040, sy * 0.058, 0.724, -0.026, 0.0082, M['brass'], segs=24, bevel=0.0008)
    B.knurl(f'valve_knob_grip_{tag}', 'Y', min(sy * 0.052, sy * 0.060), max(sy * 0.052, sy * 0.060),
            (0.724, -0.026), 0.0100, M['steel_dark'], peaks_u=10, peaks_v=2, amp=0.0005, segs=54, rows=4)

# bolt assembly (both sides; exported as sniper_bolt)
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    B.cyl_x(f'bolt_body_{tag}', 0.688, 0.792, sy * 0.0330, 0.021, 0.0128, M['steel_bare'], segs=32, bevel=0.0008)
    B.revolve(f'bolt_front_ring_{tag}', [(0.686, 0.0), (0.686, 0.0152), (0.690, 0.0164), (0.698, 0.0164),
                                         (0.701, 0.0140), (0.701, 0.0)], 'X', M['brass'], segs=32,
              sharp_deg=36.0, loc=(0, sy * 0.0330, 0.021))
    B.revolve(f'bolt_rear_cap_{tag}', [(0.786, 0.0), (0.786, 0.0145), (0.790, 0.0165), (0.804, 0.0158),
                                       (0.812, 0.0110), (0.812, 0.0)], 'X', M['brass_dark'], segs=32,
              sharp_deg=36.0, loc=(0, sy * 0.0330, 0.021))
    # curved bolt handle arm + knob
    arm = [(0.760, sy * 0.0330, 0.021), (0.765, sy * 0.048, 0.010), (0.760, sy * 0.054, -0.008)]
    B.tube(f'bolt_handle_arm_{tag}', arm, 0.0062, M['steel_bare'], segs=12, samples=6)
    B.cyl_y(f'bolt_handle_knob_{tag}', sy * 0.052, sy * 0.067, 0.758, -0.014, 0.0105, M['brass'], segs=28, bevel=0.0010)
    B.knurl(f'bolt_handle_knurl_{tag}', 'Y', min(sy * 0.060, sy * 0.069), max(sy * 0.060, sy * 0.069),
            (0.758, -0.014), 0.0110, M['brass_dark'], peaks_u=12, peaks_v=2, amp=0.0005, segs=60, rows=4)

# receiver gauge
B.gauge('receiver_gauge', 0.672, -0.010, 0.0215, 0.0310)

# box magazine (split as sniper_magazine)
mag_pts = [(0.662, -0.048), (0.758, -0.048), (0.756, -0.132), (0.672, -0.140), (0.666, -0.128)]
y0, y1 = (-0.0285, 0.0285)
B.prism('mag_body', mag_pts, y0, y1, M['steel_dark'], bevel=0.0028, segs=2)
B.prism('mag_front_rib', [(0.650, -0.052), (0.662, -0.052), (0.666, -0.128), (0.656, -0.122)],
        -0.0235, 0.0235, M['steel'], bevel=0.0016, segs=2)
B.prism('mag_base_plate', [(0.664, -0.136), (0.760, -0.128), (0.762, -0.142), (0.666, -0.150)],
        -0.0315, 0.0315, M['brass'], bevel=0.0020, segs=2)
for sy in (-1, 1):
    B.screw(f'mag_side_screw_{sy}', 0.706, sy * 0.0285, -0.108, 0.0042, M['brass'], facing=sy, angle_deg=20)
    B.rivet(f'mag_side_rivet_{sy}', 0.680, sy * 0.0285, -0.068, 0.0032, M['brass'], facing=sy)
    B.screw(f'mag_base_screw_{sy}', 0.712, sy * 0.0315, -0.138, 0.0040, M['brass'], facing=sy, angle_deg=-15)
B.tube('mag_front_seam', [(0.664, -0.024, -0.054), (0.668, -0.024, -0.118), (0.674, -0.024, -0.132)],
       0.0026, M['brass_dark'], segs=8, samples=4)
B.tube('mag_rear_seam', [(0.756, 0.024, -0.054), (0.753, 0.024, -0.118), (0.750, 0.024, -0.132)],
       0.0026, M['brass_dark'], segs=8, samples=4)

# trigger guard + trigger
guard = [(0.742, -0.052), (0.754, -0.070), (0.774, -0.086), (0.804, -0.095),
         (0.832, -0.092), (0.850, -0.074), (0.854, -0.052)]
B.bar('trigger_guard', guard, half_y=0.0048, half_n=0.0032, mat=M['steel_bare'], samples=7)
trig = [(0.796, -0.052), (0.792, -0.065), (0.797, -0.080), (0.806, -0.088), (0.813, -0.080),
        (0.806, -0.064), (0.805, -0.052)]
B.sym_prism('trigger_blade', trig, 0.0028, M['steel_bare'], bevel=0.0005, segs=1)

# ===========================================================================
# Scope + mounts
# ===========================================================================
sz = 0.088
# objective bell -> main tube -> eyepiece
sc_obj = [(0.512, 0.0), (0.514, 0.028), (0.520, 0.0345), (0.545, 0.0350), (0.575, 0.0338),
          (0.598, 0.0285), (0.608, 0.0240), (0.618, 0.0232)]
B.revolve('scope_front_bell', sc_obj, 'X', M['steel_dark'], segs=56, closed=False, sharp_deg=38.0, loc=(0, 0, sz))
B.revolve('scope_front_brass', [(0.508, 0.0), (0.508, 0.0290), (0.511, 0.0340), (0.519, 0.0345),
                                (0.521, 0.0332), (0.521, 0.0285)], 'X', M['brass'], segs=56,
          closed=True, sharp_deg=36.0, loc=(0, 0, sz))
B.cyl_x('scope_front_lens', 0.511, 0.513, 0, sz, 0.0290, M['black'], segs=40, bevel=0.0)
B.cyl_x('scope_main_tube', 0.616, 0.790, 0, sz, 0.0230, M['steel_dark'], segs=48, bevel=0.0007)
B.revolve('scope_rear_eyepiece', [(0.786, 0.0232), (0.798, 0.0244), (0.804, 0.0290), (0.826, 0.0310),
                                  (0.846, 0.0300), (0.852, 0.0276), (0.852, 0.0220)],
          'X', M['brass'], segs=56, closed=False, sharp_deg=38.0, loc=(0, 0, sz))
B.cyl_x('scope_rear_lens', 0.850, 0.8525, 0, sz, 0.0235, M['black'], segs=40, bevel=0.0)
for i, (x0, x1, rr) in enumerate([(0.614, 0.628, 0.0256), (0.662, 0.678, 0.0256), (0.742, 0.756, 0.0258),
                                  (0.776, 0.796, 0.0248)]):
    prof = [(x0, 0.0230), (x0 + 0.0015, rr), (x0 + 0.0035, rr + 0.0005), (x1 - 0.0035, rr + 0.0005),
            (x1 - 0.0015, rr), (x1, 0.0230), (x1, 0.0208), (x0, 0.0208)]
    B.revolve(f'scope_ring_{i}', prof, 'X', M['brass'], segs=52, closed=True, sharp_deg=34.0, loc=(0, 0, sz))
# knurled adjustment bands on scope
B.knurl('scope_band_knurl', 'X', 0.688, 0.735, (0, 0, sz), 0.0245, M['steel_bare'], peaks_u=28, peaks_v=3, amp=0.0006, segs=100, rows=8)
# top & side turrets
for tx, name in ((0.704, 'main'),):
    B.revolve(f'scope_turret_{name}', [(sz + 0.0220, 0.0), (sz + 0.0220, 0.0168), (sz + 0.0280, 0.0168),
                                       (sz + 0.0310, 0.0142), (sz + 0.0500, 0.0142), (sz + 0.0520, 0.0120),
                                       (sz + 0.0520, 0.0)], 'Z', M['brass'], segs=44, sharp_deg=36.0, loc=(tx, 0, 0))
    B.knurl(f'scope_turret_knurl_{name}', 'Z', sz + 0.028, sz + 0.048, (tx, 0), 0.0152, M['steel_dark'],
            peaks_u=20, peaks_v=2, amp=0.0005, segs=90, rows=6)
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    B.revolve(f'scope_side_turret_{tag}', [(sy * 0.0220, 0.0), (sy * 0.0220, 0.0140), (sy * 0.0280, 0.0140),
                                           (sy * 0.0305, 0.0116), (sy * 0.0440, 0.0116), (sy * 0.0460, 0.0095),
                                           (sy * 0.0460, 0.0)], 'Y', M['brass'], segs=36, sharp_deg=36.0, loc=(0.704, 0, sz))
    B.knurl(f'scope_side_turret_knurl_{tag}', 'Y', min(sy * 0.028, sy * 0.044), max(sy * 0.028, sy * 0.044),
            (0.704, sz), 0.0128, M['steel_dark'], peaks_u=16, peaks_v=2, amp=0.0005, segs=72, rows=6)

# scope mounts (two brass clamp rings + posts to rail)
for xm in (0.666, 0.748):
    # ring clamp around tube
    B.revolve(f'scope_mount_ring_{xm:.3f}', [(xm - 0.010, 0.0236), (xm - 0.008, 0.0288), (xm - 0.003, 0.0296),
                                             (xm + 0.003, 0.0296), (xm + 0.008, 0.0288), (xm + 0.010, 0.0236),
                                             (xm + 0.010, 0.0212), (xm - 0.010, 0.0212)],
              'X', M['brass'], segs=48, closed=True, sharp_deg=34.0, loc=(0, 0, sz))
    # post clamp to rail
    B.box(f'scope_mount_post_{xm:.3f}', xm - 0.012, xm + 0.012, -0.014, 0.014, 0.046, 0.071, M['brass_dark'], bevel=0.0020, segs=2)
    for sy in (-1, 1):
        B.screw(f'scope_mount_screw_{xm:.3f}_{sy}', xm, sy * 0.014, 0.056, 0.0044, M['brass'], facing=sy, angle_deg=10)

# ===========================================================================
# Wood stock + cheek + gauge + brass buttplate
# ===========================================================================
stock_sections = [
    (0.842, 0.022, -0.052, 0.0205),
    (0.868, 0.018, -0.064, 0.0225),
    (0.902, 0.012, -0.072, 0.0240),
    (0.955, 0.012, -0.082, 0.0248),
    (1.008, 0.011, -0.096, 0.0252),
    (1.052, 0.008, -0.112, 0.0252),
    (1.084, 0.003, -0.126, 0.0245),
]
B.loft_x('stock_wood', stock_sections, M['wood'], n=2.55, samples=38, sharp_deg=56.0)
# raised comb / cheek rest wood
comb_sections = [
    (0.900, 0.020, 0.008, 0.0215),
    (0.945, 0.024, 0.008, 0.0225),
    (1.000, 0.022, 0.007, 0.0225),
    (1.034, 0.014, 0.006, 0.0210),
]
B.loft_x('stock_cheek_comb', comb_sections, M['wood_dark'], n=2.3, samples=30, sharp_deg=52.0)
# brass cheek plate edge strip
B.box('stock_cheek_trim', 0.902, 1.030, -0.0230, 0.0230, 0.017, 0.022, M['brass'], bevel=0.0012, segs=2)
# embedded stock gauge
B.gauge('stock_gauge', 1.006, -0.058, 0.0220, 0.0252)
# brass wrist inlay and screws
for sy in (-1, 1):
    tag = 'r' if sy > 0 else 'l'
    y0, y1 = (sy * 0.0225, sy * 0.0250) if sy > 0 else (sy * 0.0250, sy * 0.0225)
    B.prism(f'stock_wrist_plate_{tag}', [(0.855, 0.004), (0.892, 0.006), (0.898, -0.030), (0.870, -0.045), (0.850, -0.032)],
            y0, y1, M['brass'], bevel=0.0012, segs=2)
    B.screw(f'stock_screw_{tag}', 0.878, sy * 0.0245, -0.022, 0.0046, M['brass'], facing=sy, angle_deg=30)
    B.screw(f'stock_gauge_screw_a_{tag}', 0.962, sy * 0.0252, -0.038, 0.0038, M['brass'], facing=sy, angle_deg=10)
    B.screw(f'stock_gauge_screw_b_{tag}', 1.050, sy * 0.0252, -0.080, 0.0038, M['brass'], facing=sy, angle_deg=-20)
    # brass edge strip along butt
    B.prism(f'stock_edge_strip_{tag}', [(0.998, 0.006), (1.082, 0.001), (1.086, -0.124), (1.046, -0.108), (1.000, -0.092)],
            sy * 0.0252 - sy * 0.0015, sy * 0.0252 + sy * 0.0015, M['brass_dark'], bevel=0.0007, segs=1)

# buttplate
butt_pts = [(1.082, 0.006), (1.094, 0.004), (1.106, -0.006), (1.110, -0.124), (1.100, -0.132),
            (1.082, -0.128), (1.076, -0.124), (1.080, -0.004)]
B.sym_prism('buttplate', butt_pts, 0.0262, M['brass'], bevel=0.0024, segs=2)
for sy in (-1, 1):
    B.screw(f'buttplate_screw_top_{sy}', 1.093, sy * 0.0262, -0.018, 0.0046, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'buttplate_screw_bot_{sy}', 1.097, sy * 0.0262, -0.108, 0.0046, M['brass'], facing=sy, angle_deg=-25)
# sling swivel under butt
sw2 = [(1.010, -0.106), (1.010, -0.126), (1.020, -0.136), (1.038, -0.136), (1.048, -0.124), (1.048, -0.106)]
B.bar('stock_sling_loop', sw2, half_y=0.0028, half_n=0.0025, mat=M['brass'], samples=5)
B.cyl_x('stock_sling_stud', 1.020, 1.038, 0, -0.116, 0.0034, M['brass'], segs=18, bevel=0.0004)
# little copper pipe under receiver feeding fore-end
B.tube('under_receiver_pipe', [(0.640, -0.025, -0.044), (0.600, -0.025, -0.052), (0.560, -0.024, -0.056),
                               (0.520, -0.025, -0.054)], 0.0042, M['copper'], segs=12, samples=6)
B.tube('under_receiver_pipe_r', [(0.640, 0.025, -0.044), (0.600, 0.025, -0.052), (0.560, 0.024, -0.056),
                                 (0.520, 0.025, -0.054)], 0.0042, M['copper'], segs=12, samples=6)

B.prune_low(extra_patterns=('scope_band_knurl*', 'scope_turret_knurl*', 'scope_side_turret_knurl*',
                            'fore_groove*', 'stock_cheek_trim', 'rail_tooth*', 'mag_*_seam',
                            'scope_front_lens', 'scope_rear_lens'))
B.save()
