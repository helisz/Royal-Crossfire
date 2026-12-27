"""Steampunk heavy revolver-pistol for the de-castle map (reference: pistol design sheet).
Blender axes: X=0 muzzle -> X~0.39 butt, Z=bore axis up, Y symmetric.
"""
import os
import sys
import math
import bmesh
HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import cw_lib as C
from cw_lib import Builder, L, LOW

B = Builder('pistol_castle')
M = B.M

# ===========================================================================
# Barrel / muzzle / under-barrel plunger
# ===========================================================================
# brass flared muzzle cap with dark bore
muzzle_prof = [
    (0.002, 0.0190), (0.000, 0.0280), (0.004, 0.0310), (0.016, 0.0312),
    (0.022, 0.0286), (0.026, 0.0270), (0.026, 0.0190),
]
B.revolve('muzzle_cap', muzzle_prof, 'X', M['brass'], segs=64, closed=True, sharp_deg=38.0)
B.cyl_x('muzzle_bore', 0.004, 0.06, 0, 0, 0.0185, M['black'], segs=32, bevel=0.0)
# muzzle cap rim + recessed front ring
B.revolve('muzzle_rim', [(0.000, 0.0290), (0.002, 0.0318), (0.007, 0.0318), (0.009, 0.0296),
                         (0.009, 0.0286), (0.002, 0.0280)], 'X', M['brass_dark'], segs=64, closed=True, sharp_deg=38.0)

# heavy octagonal barrel
barrel_sections = [
    (0.024, 0.0255, -0.0255, 0.0250),
    (0.050, 0.0260, -0.0260, 0.0255),
    (0.110, 0.0260, -0.0260, 0.0255),
    (0.175, 0.0265, -0.0265, 0.0260),
    (0.218, 0.0280, -0.0280, 0.0270),
]
B.loft_x('barrel_main', barrel_sections, M['steel'], n=2.9, samples=40, sharp_deg=50.0)
# top rib / sight base
B.sym_box('barrel_top_rib', 0.034, 0.210, 0.0075, 0.025, 0.0315, M['steel_dark'], bevel=0.0014, segs=2)
# front sight blade
B.sym_prism('front_sight_base', [(0.030, 0.030), (0.030, 0.037), (0.035, 0.040), (0.050, 0.040),
                                 (0.052, 0.036), (0.050, 0.030)], 0.0105, M['brass'], bevel=0.0009, segs=2)
B.sym_prism('front_sight_blade', [(0.036, 0.038), (0.036, 0.050), (0.038, 0.055), (0.043, 0.056),
                                  (0.047, 0.053), (0.047, 0.038)], 0.0026, M['steel_bare'], bevel=0.0005, segs=1)

# brass barrel bands
for i, (x0, x1) in enumerate([(0.078, 0.100), (0.148, 0.170)]):
    b = 0.0022
    prof = [(x0, 0.0262), (x0 + 0.0015, 0.0298), (x0 + 0.004, 0.0302), (x1 - 0.004, 0.0302),
            (x1 - 0.0015, 0.0298), (x1, 0.0262), (x1, 0.0235), (x0, 0.0235)]
    B.revolve(f'barrel_band_{i}', prof, 'X', M['brass'], segs=56, closed=True, sharp_deg=34.0)
    for sy in (-1, 1):
        B.rivet(f'barrel_band_{i}_rivet_{sy}', (x0 + x1) * 0.5, sy * 0.0302, 0.004, 0.0032, M['brass'], facing=sy)

# under-barrel plunger / guide tube
B.cyl_x('plunger_tube', 0.040, 0.168, 0, -0.047, 0.0105, M['steel_dark'], segs=32, bevel=0.0006)
B.knurl('plunger_knob', 'X', 0.018, 0.040, (0, -0.047), 0.0132, M['steel_bare'], peaks_u=14, peaks_v=3, amp=0.0006)
B.revolve('plunger_knob_cap', [(0.014, 0.0), (0.014, 0.0105), (0.016, 0.0122), (0.018, 0.0122),
                               (0.018, 0.0)], 'X', M['brass_dark'], segs=32, closed=False, sharp_deg=38.0, loc=(0, 0, -0.047))
B.revolve('plunger_rear_collar', [(0.158, 0.0), (0.158, 0.0130), (0.160, 0.0148), (0.174, 0.0148),
                                  (0.176, 0.0128), (0.176, 0.0)], 'X', M['brass'], segs=40, closed=False,
          sharp_deg=36.0, loc=(0, 0, -0.047))
# barrel / plunger clamps
for xc in (0.066, 0.140, 0.186):
    B.sym_box(f'plunger_clamp_{xc:.3f}', xc - 0.007, xc + 0.007, 0.0175, -0.040, -0.024, M['brass'], bevel=0.0016, segs=2)
    B.screw_pair(f'plunger_clamp_screw_{xc:.3f}', xc, 0.0175, -0.032, 0.0042, M['brass'], angle_deg=20)
B.cyl_x('plunger_ext_rod', 0.176, 0.286, 0, -0.047, 0.0068, M['steel_bare'], segs=24, bevel=0.0005)
B.revolve('plunger_union', [(0.282, 0.0), (0.282, 0.0096), (0.285, 0.0112), (0.298, 0.0112),
                            (0.301, 0.0092), (0.301, 0.0)], 'X', M['brass'], segs=36, closed=False,
          sharp_deg=36.0, loc=(0, 0, -0.047))

# ===========================================================================
# Frame (top strap, front post, lower rail, rear housing) + slide cylinder
# ===========================================================================
B.sym_box('frame_top_strap', 0.205, 0.338, 0.0248, 0.0395, 0.0525, M['steel'], bevel=0.0024, segs=3)
B.sym_box('frame_top_rear_step', 0.292, 0.340, 0.0262, 0.047, 0.057, M['steel'], bevel=0.0018, segs=2)
# front frame post with sweeping crane profile
front_pts = [(0.162, 0.030), (0.180, 0.040), (0.214, 0.041), (0.214, -0.044),
             (0.196, -0.067), (0.174, -0.060), (0.162, -0.046)]
B.sym_prism('frame_front_post', front_pts, 0.0268, M['steel'], bevel=0.0022, segs=3)
B.sym_box('frame_bottom_rail', 0.195, 0.326, 0.0258, -0.068, -0.050, M['steel'], bevel=0.0020, segs=2)
rear_pts = [(0.300, 0.036), (0.328, 0.038), (0.345, 0.026), (0.348, -0.038),
            (0.338, -0.062), (0.308, -0.066), (0.296, -0.048)]
B.sym_prism('frame_rear_block', rear_pts, 0.0268, M['steel'], bevel=0.0022, segs=3)
# brass side plates / ornate frame overlays
for sy in (-1, 1):
    y0, y1 = (sy * 0.0268, sy * 0.0306) if sy > 0 else (sy * 0.0306, sy * 0.0268)
    plate_pts = [(0.286, 0.002), (0.300, 0.010), (0.332, 0.012), (0.342, -0.010),
                 (0.334, -0.050), (0.308, -0.058), (0.291, -0.048), (0.283, -0.028)]
    B.prism(f'frame_side_plate_{"r" if sy > 0 else "l"}', plate_pts, y0, y1, M['brass'], bevel=0.0014, segs=2)
    B.screw(f'frame_side_screw_a_{"r" if sy > 0 else "l"}', 0.302, sy * 0.0306, 0.001, 0.0048, M['brass'], facing=sy, angle_deg=20)
    B.screw(f'frame_side_screw_b_{"r" if sy > 0 else "l"}', 0.319, sy * 0.0306, -0.044, 0.0046, M['brass'], facing=sy, angle_deg=-35)
    # front crane brass plate
    crane_pts = [(0.176, 0.018), (0.196, 0.024), (0.212, 0.016), (0.212, -0.032),
                 (0.198, -0.052), (0.180, -0.044), (0.171, -0.030)]
    B.prism(f'frame_crane_plate_{"r" if sy > 0 else "l"}', crane_pts, y0, y1, M['brass_dark'], bevel=0.0012, segs=2)
    B.screw(f'frame_crane_screw_{"r" if sy > 0 else "l"}', 0.193, sy * 0.0306, -0.024, 0.0044, M['brass'], facing=sy, angle_deg=15)

# cylinder assembly (split as pistol_slide)
cz = -0.006
slide_prof = [
    (0.206, 0.0), (0.206, 0.030), (0.208, 0.0385), (0.214, 0.0415),
    (0.229, 0.0415), (0.232, 0.0365), (0.236, 0.0415), (0.251, 0.0415),
    (0.254, 0.0365), (0.258, 0.0415), (0.272, 0.0415), (0.278, 0.0385),
    (0.281, 0.030), (0.281, 0.0),
]
B.revolve('slide_cyl_body', slide_prof, 'X', M['steel_dark'], segs=64, sharp_deg=40.0, loc=(0, 0, cz))
B.revolve('slide_cyl_core', [(0.178, 0.0), (0.178, 0.0105), (0.181, 0.0122), (0.300, 0.0122),
                             (0.304, 0.0100), (0.304, 0.0)], 'X', M['brass'], segs=36, sharp_deg=36.0, loc=(0, 0, cz))
for i, (x0, x1) in enumerate([(0.212, 0.222), (0.266, 0.276)]):
    prof = [(x0, 0.0360), (x0 + 0.0014, 0.0432), (x0 + 0.004, 0.0436), (x1 - 0.004, 0.0436),
            (x1 - 0.0014, 0.0432), (x1, 0.0360), (x1, 0.0300), (x0, 0.0300)]
    B.revolve(f'slide_cyl_band_{i}', prof, 'X', M['brass'], segs=64, closed=True, sharp_deg=34.0, loc=(0, 0, cz))
# front/rear protruding brass hub caps
B.revolve('slide_cyl_front_hub', [(0.280, 0.0), (0.280, 0.017), (0.287, 0.019), (0.296, 0.016),
                                  (0.299, 0.010), (0.299, 0.0)], 'X', M['brass_dark'], segs=40, sharp_deg=36.0, loc=(0, 0, cz))
B.revolve('slide_cyl_rear_hub', [(0.187, 0.0), (0.187, 0.010), (0.191, 0.016), (0.205, 0.017),
                                 (0.206, 0.0)], 'X', M['brass_dark'], segs=40, sharp_deg=36.0, loc=(0, 0, cz))
# cylinder decorative bolt heads on both end faces (high detail; baked onto low)
for xf, tag in ((0.2085, 'front'), (0.2785, 'rear')):
    for k in range(6):
        a = k * math.pi / 3 + 0.2
        ry = math.cos(a) * 0.024
        rz = cz + math.sin(a) * 0.024
        B.cyl_x(f'slide_bolt_detail_{tag}_{k}', xf - 0.003, xf + 0.003, ry, rz, 0.0042, M['brass_dark'], segs=12, bevel=0.0005)
# cylinder side gauge
B.gauge('slide_gauge', 0.246, cz - 0.001, 0.0165, 0.0375)
# frame rear gauge + side fittings
B.gauge('frame_gauge', 0.317, -0.030, 0.0130, 0.0268)
# side valve rods / pistons on frame
for sy in (-1, 1):
    y = sy * 0.0300
    B.cyl_x(f'valve_rod_{sy}', 0.205, 0.282, y * 0.92, 0.010, 0.0038, M['brass_bare'] if 'brass_bare' in M else M['steel_bare'], segs=20, bevel=0.0004)
    B.cyl_x(f'valve_rod_collar_{sy}', 0.236, 0.246, y * 0.94, 0.010, 0.0064, M['brass'], segs=24, bevel=0.0006)
    # copper pipe loop around cylinder/front
    B.tube(f'pipe_side_loop_{sy}', [
        (0.302, y, -0.044), (0.284, y * 1.02, -0.059), (0.248, y * 1.02, -0.062),
        (0.214, y, -0.052), (0.188, y * 0.92, -0.044), (0.170, y * 0.88, -0.046),
    ], 0.0044, M['copper'], segs=12, samples=7)
    B.revolve(f'pipe_union_front_{sy}', [(0.165, 0.0), (0.165, 0.0078), (0.168, 0.0092), (0.178, 0.0092),
                                         (0.181, 0.0072), (0.181, 0.0)], 'X', M['brass'], segs=28, sharp_deg=36.0,
              loc=(0, y * 0.88, -0.046))
    B.revolve(f'pipe_union_rear_{sy}', [(0.296, 0.0), (0.296, 0.0088), (0.299, 0.0102), (0.309, 0.0102),
                                        (0.312, 0.0082), (0.312, 0.0)], 'X', M['brass'], segs=28, sharp_deg=36.0,
              loc=(0, y, -0.044))
    # small valve knob
    B.cyl_y(f'valve_knob_{sy}', sy * 0.027, sy * 0.045, 0.214, -0.043, 0.0088, M['brass'], segs=24, bevel=0.0008)
    B.knurl(f'valve_knob_grip_{sy}', 'Y', min(sy * 0.041, sy * 0.047), max(sy * 0.041, sy * 0.047),
            (0.214, -0.043), 0.0105, M['steel_dark'], peaks_u=12, peaks_v=2, amp=0.0005, segs=60, rows=4)

# hammer / rear sight / top fittings
hammer_pts = [(0.318, 0.066), (0.326, 0.078), (0.342, 0.083), (0.356, 0.074), (0.352, 0.064),
              (0.338, 0.062), (0.332, 0.050), (0.318, 0.048)]
B.sym_prism('hammer_spur', hammer_pts, 0.0068, M['steel_dark'], bevel=0.0010, segs=2)
B.sym_box('hammer_base', 0.314, 0.330, 0.009, 0.036, 0.064, M['steel'], bevel=0.0018, segs=2)
B.screw_pair('hammer_pivot_screw', 0.322, 0.0268, 0.022, 0.0050, M['brass'], angle_deg=25)
# rear sight notch
rear_sight_pts = [(0.296, 0.052), (0.296, 0.061), (0.303, 0.064), (0.318, 0.064), (0.325, 0.060), (0.325, 0.052)]
B.sym_prism('rear_sight_base', rear_sight_pts, 0.0115, M['brass'], bevel=0.0010, segs=2)
for sy in (-1, 1):
    B.sym_box(f'rear_sight_ear_{sy}', 0.301, 0.317, 0, 0, 0, M['steel'], bevel=0) if False else None
# two sight ears forming notch
for sy in (-1, 1):
    B.box(f'rear_sight_ear_{sy}', 0.300, 0.316, sy * 0.0035, sy * 0.0110, 0.060, 0.070, M['steel_bare'], bevel=0.0008, segs=1)

# trigger guard ornate loop + trigger
guard_path = [
    (0.238, -0.062), (0.236, -0.082), (0.243, -0.105), (0.258, -0.122), (0.278, -0.131),
    (0.300, -0.130), (0.318, -0.116), (0.330, -0.094), (0.336, -0.070), (0.335, -0.056),
]
B.bar('trigger_guard_outer', guard_path, half_y=0.0052, half_n=0.0036, mat=M['brass'], samples=7)
inner_decor = [(0.252, -0.083), (0.248, -0.096), (0.255, -0.108), (0.268, -0.112), (0.280, -0.107)]
B.bar('trigger_guard_scroll', inner_decor, half_y=0.0034, half_n=0.0026, mat=M['brass_dark'], samples=5)
# trigger
trig_pts = [(0.270, -0.060), (0.274, -0.072), (0.278, -0.090), (0.283, -0.101),
            (0.290, -0.095), (0.286, -0.080), (0.282, -0.064), (0.276, -0.057)]
B.sym_prism('trigger_blade', trig_pts, 0.0030, M['steel_bare'], bevel=0.0006, segs=1)
B.cyl_y('trigger_pin', -0.012, 0.012, 0.278, -0.053, 0.0030, M['brass'], segs=18, bevel=0.0004)
# decorative brass leaf on frame above trigger
for sy in (-1, 1):
    y0, y1 = (sy * 0.0304, sy * 0.0324) if sy > 0 else (sy * 0.0324, sy * 0.0304)
    leaf = [(0.262, 0.040), (0.278, 0.043), (0.294, 0.040), (0.302, 0.031), (0.290, 0.030), (0.274, 0.035)]
    B.prism(f'frame_leaf_{sy}', leaf, y0, y1, M['brass'], bevel=0.0007, segs=1)

# ===========================================================================
# Grip: upper wood body + lower removable grip-magazine cassette (mag_)
# ===========================================================================
upper_grip_sections = [
    (-0.050, 0.286, 0.344, 0.0220),
    (-0.062, 0.292, 0.354, 0.0234),
    (-0.080, 0.300, 0.364, 0.0244),
    (-0.098, 0.308, 0.373, 0.0244),
    (-0.112, 0.313, 0.378, 0.0238),
]
B.loft_z('grip_upper_wood', upper_grip_sections, M['wood_grip'], n=2.45, samples=36, sharp_deg=56.0)
# brass band hiding the seam between body and magazine cassette
band_sec = [
    (-0.122, 0.315, 0.380, 0.0250),
    (-0.116, 0.313, 0.378, 0.0253),
    (-0.108, 0.311, 0.376, 0.0250),
]
B.loft_z('grip_brass_band', band_sec, M['brass'], n=2.45, samples=32, sharp_deg=45.0)
# grip medallion & side screws on upper wood
for sy in (-1, 1):
    B.screw(f'grip_medallion_{sy}', 0.322, sy * 0.0245, -0.084, 0.0095, M['brass'], facing=sy, angle_deg=15)
    B.screw(f'grip_upper_screw_{sy}', 0.335, sy * 0.0240, -0.101, 0.0044, M['brass'], facing=sy, angle_deg=-30)
    # thin brass wire inlay line on grip
    y = sy * 0.0246
    B.tube(f'grip_inlay_{sy}', [(0.300, y, -0.062), (0.308, y, -0.082), (0.318, y, -0.100), (0.326, y, -0.110)],
           0.0013, M['brass_dark'], segs=8, samples=4)

# lower grip cassette = removable magazine (pistol_magazine)
mag_sections = [
    (-0.119, 0.315, 0.380, 0.0235),
    (-0.132, 0.320, 0.385, 0.0232),
    (-0.148, 0.326, 0.389, 0.0225),
    (-0.162, 0.331, 0.392, 0.0212),
    (-0.170, 0.334, 0.392, 0.0192),
]
B.loft_z('mag_grip_wood', mag_sections, M['wood_grip'], n=2.45, samples=36, sharp_deg=56.0)
# brass butt cap on grip cassette
cap_pts = [(0.328, -0.170), (0.332, -0.181), (0.344, -0.187), (0.374, -0.187), (0.386, -0.181),
           (0.393, -0.168), (0.391, -0.158), (0.382, -0.165), (0.340, -0.165)]
B.prism('mag_grip_cap', cap_pts, -0.0212, 0.0212, M['brass'], bevel=0.0018, segs=2)
for sy in (-1, 1):
    B.screw(f'mag_grip_screw_{sy}', 0.344, sy * 0.0230, -0.142, 0.0052, M['brass'], facing=sy, angle_deg=35)
    B.screw(f'mag_grip_base_screw_{sy}', 0.360, sy * 0.0208, -0.181, 0.0038, M['brass'], facing=sy, angle_deg=-20)
    B.rivet(f'mag_grip_rivet_{sy}', 0.338, sy * 0.0228, -0.127, 0.0028, M['brass'], facing=sy)

# small front frame recessed screw / lanyard ring at butt bottom
ring_pts = [(0.342, -0.189), (0.342, -0.205), (0.350, -0.213), (0.364, -0.213),
            (0.372, -0.204), (0.372, -0.189)]
B.bar('lanyard_loop', ring_pts, half_y=0.0028, half_n=0.0026, mat=M['brass'], samples=5, closed=False, offset_y=0.0)
B.cyl_x('lanyard_eye', 0.350, 0.366, 0, -0.187, 0.0036, M['brass'], segs=18, bevel=0.0004)

B.prune_low(extra_patterns=('frame_leaf*', 'trigger_guard_scroll'))
B.save()
