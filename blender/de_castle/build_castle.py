"""Build the DE_CASTLE 65x65m asymmetric realistic castle map in Blender.

Run inside Blender via MCP:
    python3 blender/de_castle/bl_mcp.py exec blender/de_castle/build_castle.py
Coordinate convention: X = east, Y = north, Z = up. Origin = map centre.
"""
import bpy
import os
import sys
import math
import time
import json
import importlib

ROOT = os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else \
    "/Users/chrishe/orca/projects/Royal-Crossfire/blender/de_castle"
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)
import bl_geo
importlib.reload(bl_geo)
from bl_geo import (box, box_b, cyl, cyl_axis, uv_sphere, slab, prism_xz, prism_yz,
                    arch_wall_x, arch_wall_y, merlons_x, merlons_y, round_tower,
                    stairs_y, stairs_x, torch, crate, barrel, cart, scaffold, banner,
                    window_wall, portcullis, tree, bush, LIGHTS, ACCS,
                    beam, wall_box, plane_pt, arrow_slit, tower_slit,
                    heraldic_banner, shield_plaque, pennant, stained_window,
                    rose_window_glass, ivy_patch, ivy_tower, fence_row,
                    ladder, brazier, rock, rubble_pile, ruined_wall, col_bl)

T0 = time.time()


def log(msg):
    print("[castle %6.1fs] %s" % (time.time() - T0, msg), flush=True)


# ---------------------------------------------------------------------------
# 0. Reset scene
# ---------------------------------------------------------------------------
for obj in list(bpy.data.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
for coll in list(bpy.data.collections):
    bpy.data.collections.remove(coll)
for datablocks in (bpy.data.meshes, bpy.data.lights, bpy.data.cameras):
    for db in list(datablocks):
        datablocks.remove(db)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)
for w in list(bpy.data.worlds):
    if w.name.startswith("DE_"):
        bpy.data.worlds.remove(w)
bl_geo.ACCS.clear()
bl_geo.LIGHTS.clear()
bl_geo.COLLIDERS.clear()
bl_geo.CIRCLES.clear()

bl_geo.MAT_SPECS.update(
    bronze=dict(color=(.155,.204,.167,1),rough=.58),
    patina=dict(color=(.045,.081,.077,1),rough=.78),
    cascade=dict(color=(.32,.66,.65,1),rough=.35),
)
mats = bl_geo.make_materials()
log("materials ready")

# ---------------------------------------------------------------------------
# Layout constants
# ---------------------------------------------------------------------------
# The architectural plan uses 1.3m units horizontally; elevations remain in metres.
PLAN = bl_geo.PLAN


OUT = 18.5        # curtain wall outer face
INN = 17.0        # curtain wall inner face
WMID = 17.75      # curtain wall centreline
WT = 1.5          # curtain wall thickness
WALK_Z = 4.6      # north rampart walkway height
MOAT_FLOOR = -1.7
BANK = 21.0       # outer bank inner edge (moat outer edge)
MAP = 25.0

SPAWNS_CT = [(-22.4, 19.2), (-23.2, 20.6), (-22.0, 21.6), (-23.4, 22.8), (-22.6, 24.0),
             (-23.6, 19.8), (-24.2, 22.0), (-21.9, 18.2), (-23.8, 23.8), (-24.0, 21.0)]
SPAWNS_T = [(21.6, -22.4), (22.5, -21.5), (23.5, -20.8), (21.2, -24.0), (23.0, -23.4),
            (24.1, -22.2), (22.0, -20.0), (23.9, -23.6), (21.7, -19.3), (23.8, -19.5)]
BOMBSITE_A = (13.4, 10.6)
BOMBSITE_B = (-12.9, -9.0)

# ---------------------------------------------------------------------------
# 1. Ground, moat and outer banks
# ---------------------------------------------------------------------------
log("ground & moat")
# base slab (deep dirt under everything)
box_b(-MAP, MAP, -MAP, MAP, -2.4, MOAT_FLOOR - 0.02, "dirt")
# moat floor paving/dirt (U-shape around walls)
box_b(-BANK, -OUT, -BANK, OUT, MOAT_FLOOR - 0.02, MOAT_FLOOR, "dirt")
box_b(OUT, BANK, -BANK, OUT, MOAT_FLOOR - 0.02, MOAT_FLOOR, "dirt")
box_b(-OUT, OUT, -BANK, -OUT, MOAT_FLOOR - 0.02, MOAT_FLOOR, "dirt")

# outer banks: retaining stone + top surface
def bank(x0, x1, y0, y1, top_mat="dirt", top_z=0.0):
    box_b(x0, x1, y0, y1, MOAT_FLOOR, top_z - 0.14, "stone_dark")
    box_b(x0, x1, y0, y1, top_z - 0.14, top_z, top_mat)


# west / east banks full length, south bank, north grass bank
bank(-MAP, -BANK, -MAP, MAP, "dirt")
bank(BANK, MAP, -MAP, MAP, "dirt")
bank(-BANK, BANK, -MAP, -BANK, "dirt")
bank(-BANK, BANK, OUT, MAP, "grass")

# interior castle ground (cobblestone)
box_b(-OUT - 0.02, OUT + 0.02, -OUT - 0.02, OUT + 0.02, -0.4, 0.0, "ground_cobble")

# Cobbled paths / terraces on outer banks. Each terrace has a proper stone base,
# a raised border curb frame and an inset cobble field (no raw floating slab edge).
def paving(x0, x1, y0, y1, h=0.06, mat="ground_cobble", border=0.16):
    xa, xb = min(x0, x1), max(x0, x1)
    ya, yb = min(y0, y1), max(y0, y1)
    # Stone foundation / visible kerb side so the terrace reads as built, not pasted.
    box_b(xa, xb, ya, yb, -0.14, h - 0.018, "stone_dark")
    # Border frame: N/S full width, E/W fitted between them (no coplanar overlap).
    box_b(xa, xb, ya, ya + border, h - 0.018, h, "stone_trim")
    box_b(xa, xb, yb - border, yb, h - 0.018, h, "stone_trim")
    box_b(xa, xa + border, ya + border, yb - border, h - 0.018, h, "stone_trim")
    box_b(xb - border, xb, ya + border, yb - border, h - 0.018, h, "stone_trim")
    # Inset cobbles sit a few mm below the curb for a recessed shadow line.
    if xb - xa > border * 2.2 and yb - ya > border * 2.2:
        box_b(xa + border, xb - border, ya + border, yb - border, -0.02, h - 0.007, mat)
    else:
        box_b(xa + border * 0.5, xb - border * 0.5, ya + border * 0.5, yb - border * 0.5, -0.02, h - 0.007, mat)


paving(-24.8, -BANK, 13.4, 24.8)          # CT spawn terrace
paving(-22.8, -BANK, 12.2, 13.8)          # CT spawn -> bridge
paving(-22.8, -BANK, -10.2, 12.2)         # CT west-bank promenade -> Main Gate / B-hall postern
paving(20.6, 24.8, -24.8, -18.6)          # T spawn terrace
paving(20.7, 22.2, -18.6, 0.8)            # T spawn -> east bridge corridor
paving(2.4, 20.8, -23.0, -20.7)           # south bank path T -> gatehouse bridge
paving(0.2, 3.8, -24.0, -21.0)            # south bridge approach

# Wall base plinths: a slightly projecting dark stone course + light cap breaks the
# hard floor/wall seam all around the courtyard (gate openings are skipped).
def plinth(x0, x1, y0, y1, h=0.48):
    xa, xb = min(x0, x1), max(x0, x1)
    ya, yb = min(y0, y1), max(y0, y1)
    box_b(xa, xb, ya, yb, 0.0, h - 0.07, "stone_dark")
    cx0, cx1 = xa - 0.025, xb + 0.025
    cy0, cy1 = ya - 0.025, yb + 0.025
    box_b(cx0, cx1, cy0, cy1, h - 0.075, h, "stone_trim")

# north courtyard wall (inner face y=INN, projecting south)
plinth(-INN, INN, INN - 0.16, INN + 0.02)
# east inner wall, skipping crypt / east gate opening y[-3.2, 0.8]
plinth(INN - 0.15, INN + 0.02, -INN, -3.2)
plinth(INN - 0.15, INN + 0.02, 0.8, INN)
# west inner wall, skipping B hall range and the west gates
plinth(-INN - 0.02, -INN + 0.15, -0.2, 4.5)
plinth(-INN - 0.02, -INN + 0.15, 6.7, 11.5)
plinth(-INN - 0.02, -INN + 0.15, 13.7, INN)
# south inner wall, skipping B hall and the gatehouse passage
plinth(-8.9, -0.1, -INN - 0.02, -INN + 0.16)
plinth(4.1, INN, -INN - 0.02, -INN + 0.16)

# Interior dividing walls get the same projecting base course on both faces so the
# main playable rooms no longer read as a flat texture meet at the floor.
def wall_skirt_x(face_x, inward, y0, y1):
    xa, xb = sorted((face_x, face_x + inward * 0.15))
    plinth(xa, xb, y0, y1)

def wall_skirt_y(face_y, inward, x0, x1):
    ya, yb = sorted((face_y, face_y + inward * 0.15))
    plinth(x0, x1, ya, yb)

# divider x=-8.5 (bounds x[-8.9,-8.1]); doors y[3.6,6.4] and y[11.6,14.4]
for (y0, y1) in ((0.0, 3.55), (6.45, 11.55), (14.45, 17.0)):
    wall_skirt_x(-8.9, -1, y0, y1)
    wall_skirt_x(-8.1, 1, y0, y1)
# divider x=9.5 (bounds x[9.1,9.9]); doors centered cy -11/-4/12.4
for (y0, y1) in ((-17.0, -12.45), (-9.55, -5.45), (-2.55, 10.65), (14.15, 17.0)):
    wall_skirt_x(9.1, -1, y0, y1)
    wall_skirt_x(9.9, 1, y0, y1)
# well arch wall y=8.2 (bounds y[7.85,8.55]); arch opening x[-2.0,3.0]
for (x0, x1) in ((-8.5, -6.55), (-4.45, -2.15), (3.15, 5.75), (7.85, 9.5)):
    wall_skirt_y(7.85, -1, x0, x1)
    wall_skirt_y(8.55, 1, x0, x1)
# gatehouse inner wall y=-13.6 (bounds y[-14.05,-13.15]); arches x[0.2,3.8] and [6.65,8.45]
for (x0, x1) in ((-8.5, 0.05), (3.95, 6.5), (8.6, 9.5)):
    wall_skirt_y(-13.15, 1, x0, x1)
    wall_skirt_y(-14.05, -1, x0, x1)

# rubble ramps out of the dry moat (so nobody gets stuck down there)
slab([(-12.8, -OUT, MOAT_FLOOR), (-10.8, -OUT, MOAT_FLOOR), (-10.8, -BANK, 0.0), (-12.8, -BANK, 0.0)],
     0.28, "dirt")
slab([(-OUT, -15.0, MOAT_FLOOR), (-OUT, -13.0, MOAT_FLOOR), (-BANK, -13.0, 0.0), (-BANK, -15.0, 0.0)],
     0.28, "dirt")
slab([(OUT, 11.0, MOAT_FLOOR), (OUT, 13.0, MOAT_FLOOR), (BANK, 13.0, 0.0), (BANK, 11.0, 0.0)],
     0.28, "dirt")
# extra escape ramps from the large south / south-east moat section
slab([(10.0, -OUT, MOAT_FLOOR), (12.0, -OUT, MOAT_FLOOR), (12.0, -BANK, 0.0), (10.0, -BANK, 0.0)],
     0.28, "dirt")
slab([(OUT, -7.5, MOAT_FLOOR), (OUT, -5.5, MOAT_FLOOR), (BANK, -5.5, 0.0), (BANK, -7.5, 0.0)],
     0.28, "dirt")
# west-moat pocket between Main Gate and B-hall postern + east-moat pocket south of east postern
slab([(-OUT, -3.5, MOAT_FLOOR), (-OUT, -1.5, MOAT_FLOOR), (-BANK, -1.5, 0.0), (-BANK, -3.5, 0.0)],
     0.28, "dirt")
slab([(OUT, -12.4, MOAT_FLOOR), (OUT, -10.6, MOAT_FLOOR), (BANK, -10.6, 0.0), (BANK, -12.4, 0.0)],
     0.28, "dirt")
slab([(OUT, -15.6, MOAT_FLOOR), (OUT, -14.0, MOAT_FLOOR), (BANK, -14.0, 0.0), (BANK, -15.6, 0.0)],
     0.28, "dirt")
# Stone bridge shoulders close the toe traps between gate towers and bank.
for xa, xb in [(-.55,.4),(3.6,4.55)]:
    box_b(xa, xb, -BANK, -20.25, MOAT_FLOOR, 0, "stone_trim")
# Fill the two south moat corner slivers (beside the corner towers) as solid embankment.
for sx in (-1, 1):
    x0, x1 = sorted((sx * 19.0, sx * 21.0))
    box_b(x0, x1, -BANK, -15.6, MOAT_FLOOR, -0.08, "stone_dark")
    box_b(x0, x1, -BANK, -15.6, -0.08, 0.0, "dirt")

# ---------------------------------------------------------------------------
# 2. Curtain walls & battlements
# ---------------------------------------------------------------------------
log("curtain walls")
# North wall (walkway on top at WALK_Z)
box_b(-OUT, OUT, INN, 19.65, MOAT_FLOOR, WALK_Z, "stone_wall")
col_bl(-OUT, OUT, INN, 19.65, MOAT_FLOOR, WALK_Z, "wall", "solid", "north_wall")
# north wall top paving strip
box_b(-OUT + 0.15, OUT - 0.15, INN + 0.02, 19.61, WALK_Z, WALK_Z + 0.05, "stone_trim")
# outer merlons
merlons_x(-11.45, 11.45, 19.37, 0.42, WALK_Z, "stone_wall", h=1.1, w=0.88, gap=0.58, damage=0.20, seed=11)
# inner low parapet with gaps for the two rampart stairs
# Two projecting stair landings leave both east/west arch thresholds clear.
for xa, xb in [(-14.0, -5.5), (-3.5, 4.5), (6.5, 14.0)]:
    box_b(xa, xb, INN, INN + 0.24, WALK_Z, WALK_Z + 0.55, "stone_wall")
    box_b(xa, xb, INN - 0.02, INN + 0.28, WALK_Z + 0.55, WALK_Z + 0.66, "stone_trim")
    col_bl(xa, xb, INN, INN + 0.28, WALK_Z, WALK_Z + 0.66, "wall", "solid", "rampart_parapet")

# West wall: B-hall postern (y=-9, opens to B hall), Main Gate (y=5.6, now open)
# and CT gate (y=12.6).
box_b(-OUT, -INN, -OUT, -10.15, MOAT_FLOOR, 5.0, "stone_wall")
arch_wall_y(-WMID, -10.15, -7.85, WT, "stone_wall", cy=-9.0, ow=2.0, oh=3.0, z0=MOAT_FLOOR,
            floor=0.0, H=5.0, ring_mat="stone_trim", ring_t=0.28)
arch_wall_y(-WMID, -7.85, 9.0, WT, "stone_wall", cy=5.6, ow=3.0, oh=4.2, z0=MOAT_FLOOR,
            floor=0.0, H=5.0, ring_mat="stone_trim", ring_t=0.32)
box_b(-OUT, -INN, 9.0, 10.9, MOAT_FLOOR, 5.0, "stone_wall")
arch_wall_y(-WMID, 10.9, 14.6, WT, "stone_wall", cy=12.6, ow=2.2, oh=3.8, z0=MOAT_FLOOR,
            floor=0.0, H=5.0, ring_mat="stone_trim", ring_t=0.3)
box_b(-OUT, -INN, 14.6, OUT, MOAT_FLOOR, 5.0, "stone_wall")
merlons_y(-16.2, 16.2, -OUT + 0.28, 0.42, 5.0, "stone_wall", h=1.05, w=0.88, gap=0.58, damage=0.12, seed=12)
# west wall collision: openings at B-hall postern y[-10.15,-7.85], open Main Gate
# y[4.35,6.85] and CT gate y[11.5,13.7].
col_bl(-OUT, -INN, -OUT, -10.15, MOAT_FLOOR, 5.0, "wall", "solid", "west_wall")
col_bl(-OUT, -INN, -7.85, 4.35, MOAT_FLOOR, 5.0, "wall", "solid", "west_wall")
col_bl(-OUT, -INN, 6.85, 11.5, MOAT_FLOOR, 5.0, "wall", "solid", "west_wall")
col_bl(-OUT, -INN, 13.7, OUT, MOAT_FLOOR, 5.0, "wall", "solid", "west_wall")
col_bl(-OUT, -INN, -10.15, -7.85, 3.0, 5.0, "wall", "solid", "west_wall_header")
col_bl(-OUT, -INN, 4.35, 6.85, 3.8, 5.0, "wall", "solid", "west_wall_header")
col_bl(-OUT, -INN, 11.5, 13.7, 3.8, 5.0, "wall", "solid", "west_wall_header")

# East wall: south postern (y=-9, joins T east-bank corridor) + east gate (y=-1.0)
box_b(INN, OUT, -OUT, -10.15, MOAT_FLOOR, 5.0, "stone_wall")
arch_wall_y(WMID, -10.15, -7.85, WT, "stone_wall", cy=-9.0, ow=2.0, oh=3.0, z0=MOAT_FLOOR,
            floor=0.0, H=5.0, ring_mat="stone_trim", ring_t=0.28)
arch_wall_y(WMID, -7.85, OUT, WT, "stone_wall", cy=-1.0, ow=2.6, oh=3.8, z0=MOAT_FLOOR,
            floor=0.0, H=5.0, ring_mat="stone_trim", ring_t=0.3)
merlons_y(-16.2, 16.2, OUT - 0.28, 0.42, 5.0, "stone_wall", h=1.05, w=0.88, gap=0.58, damage=0.26, seed=13)
# east wall collision: openings at south postern y[-10.15,-7.85] and east gate y[-2.3,0.3]
col_bl(INN, OUT, -OUT, -10.15, MOAT_FLOOR, 5.0, "wall", "solid", "east_wall")
col_bl(INN, OUT, -7.85, -2.3, MOAT_FLOOR, 5.0, "wall", "solid", "east_wall")
col_bl(INN, OUT, 0.3, OUT, MOAT_FLOOR, 5.0, "wall", "solid", "east_wall")
col_bl(INN, OUT, -10.15, -7.85, 3.0, 5.0, "wall", "solid", "east_wall_header")
col_bl(INN, OUT, -2.3, 0.3, 3.8, 5.0, "wall", "solid", "east_wall_header")

# South wall (gatehouse opening at x=2.0)
arch_wall_x(-OUT, OUT, -WMID, WT, "stone_wall", cx=2.0, ow=3.2, oh=4.4, z0=MOAT_FLOOR,
            floor=0.0, H=5.4, ring_mat="stone_trim", ring_t=0.34)
merlons_x(-16.2, 16.2, -OUT + 0.28, 0.42, 5.4, "stone_wall", h=1.05, w=0.88, gap=0.58, damage=0.34, seed=14)
# south wall collision: solid except gatehouse opening x 0.4..3.6
col_bl(-OUT, 0.4, -OUT, -INN, MOAT_FLOOR, 5.4, "wall", "solid", "south_wall")
col_bl(3.6, OUT, -OUT, -INN, MOAT_FLOOR, 5.4, "wall", "solid", "south_wall")
col_bl(0.4, 3.6, -OUT, -INN, 4.4, 5.4, "wall", "solid", "south_wall_header")

# corner towers
for sx in (-1, 1):
    for sy in (-1, 1):
        round_tower(sx * OUT, sy * OUT, 2.55, MOAT_FLOOR, 7.7, merlon_n=16)

# west wall string course + buttresses (inside moat face)
for by in (-17.0, -11.0, -5.0, 1.0, 16.4):
    box_b(-OUT - 0.55, -OUT, by - 0.4, by + 0.4, MOAT_FLOOR, 4.2, "stone_dark")
    prism_yz([(-OUT - 0.55, 4.2), (-OUT, 4.2), (-OUT, 4.9)], -0.4 + by, 0.4 + by, "stone_dark")
    col_bl(-OUT - 0.55, -OUT, by - 0.4, by + 0.4, MOAT_FLOOR, 4.9, "wall", "solid", "buttress")

# ---------------------------------------------------------------------------
# 3. Gates, bridges and gatehouses
# ---------------------------------------------------------------------------
log("gates & bridges")

# --- CT gate (west wall, y=12.6) ---
round_tower(-19.2, 10.55, 1.32, MOAT_FLOOR, 7.3, merlon_n=12)
round_tower(-19.2, 14.65, 1.32, MOAT_FLOOR, 7.3, merlon_n=12)
# small bridge deck across west moat at y 11.5..13.7
box_b(-BANK, -OUT, 11.5, 13.7, -0.14, 0.02, "wood_planks")
for yy in (11.62, 13.58):
    for xx in (-20.8, -19.7, -18.65):
        box_b(xx - 0.07, xx + 0.07, yy - 0.07, yy + 0.07, 0.02, 1.08, "wood_planks")
    box_b(-BANK, -OUT, yy - 0.055, yy + 0.055, 1.0, 1.1, "wood_planks")
    box_b(-BANK, -OUT, yy - 0.045, yy + 0.045, 0.52, 0.6, "wood_planks")
for xx in (-20.55, -18.75):
    for yy in (11.65, 13.55):
        box_b(xx - 0.16, xx + 0.16, yy - 0.16, yy + 0.16, MOAT_FLOOR, -0.14, "stone_dark")
col_bl(-BANK, -OUT, 11.55, 11.69, 0.0, 1.1, "crate", "solid", "ct_bridge_rail")
col_bl(-BANK, -OUT, 13.51, 13.65, 0.0, 1.1, "crate", "solid", "ct_bridge_rail")

# --- Main Gate (west wall, y=5.6): now an open second CT route ---
round_tower(-19.2, 2.75, 1.9, MOAT_FLOOR, 8.7, merlon_n=14)
round_tower(-19.2, 8.45, 1.9, MOAT_FLOOR, 8.7, merlon_n=14)
# Open iron-bound timber gate leaves swung into the passage + raised portcullis hints.
for gy in (4.36, 6.84):
    box_b(-17.92, -17.86, gy - 0.05, gy + 0.05, 0.0, 3.3, "iron")
box_b(-17.95, -17.85, 4.20, 6.95, 3.55, 3.68, "iron")
for bx in (-18.52, -18.44):
    box_b(bx, bx + 0.08, 3.75, 7.35, 4.05, 4.28, "wood_planks")

# --- B-hall west postern bridge (x -21..-18.5, y -10.2..-7.8) ---
box_b(-BANK, -OUT, -10.2, -7.8, -0.14, 0.02, "wood_planks")
for yy in (-10.08, -7.92):
    for xx in (-20.8, -19.7, -18.65):
        box_b(xx - 0.07, xx + 0.07, yy - 0.07, yy + 0.07, 0.02, 1.08, "wood_planks")
    box_b(-BANK, -OUT, yy - 0.055, yy + 0.055, 1.0, 1.1, "wood_planks")
    box_b(-BANK, -OUT, yy - 0.045, yy + 0.045, 0.52, 0.6, "wood_planks")
for xx in (-20.55, -18.75):
    for yy in (-10.05, -7.95):
        box_b(xx - 0.16, xx + 0.16, yy - 0.16, yy + 0.16, MOAT_FLOOR, -0.14, "stone_dark")
col_bl(-BANK, -OUT, -10.14, -10.0, 0.0, 1.1, "crate", "solid", "west_postern_bridge_rail")
col_bl(-BANK, -OUT, -8.0, -7.86, 0.0, 1.1, "crate", "solid", "west_postern_bridge_rail")

# --- T-side east postern bridge (x 18.5..21, y -10.1..-7.9) ---
box_b(OUT, BANK, -10.1, -7.9, -0.14, 0.02, "wood_planks")
for yy in (-9.98, -8.02):
    for xx in (18.65, 19.7, 20.8):
        box_b(xx - 0.07, xx + 0.07, yy - 0.07, yy + 0.07, 0.02, 1.08, "wood_planks")
    box_b(OUT, BANK, yy - 0.055, yy + 0.055, 1.0, 1.1, "wood_planks")
    box_b(OUT, BANK, yy - 0.045, yy + 0.045, 0.52, 0.6, "wood_planks")
for xx in (18.75, 20.55):
    for yy in (-9.95, -8.05):
        box_b(xx - 0.16, xx + 0.16, yy - 0.16, yy + 0.16, MOAT_FLOOR, -0.14, "stone_dark")
col_bl(OUT, BANK, -10.04, -9.90, 0.0, 1.1, "crate", "solid", "east_postern_bridge_rail")
col_bl(OUT, BANK, -8.10, -7.96, 0.0, 1.1, "crate", "solid", "east_postern_bridge_rail")

# Fill the two dead west-moat pockets beside the CT gate with solid embankment so
# falling beside the spawn bridge can never trap the player (was sealed by towers).
box_b(-BANK, -OUT, 6.85, 11.5, MOAT_FLOOR, -0.08, "stone_dark")
box_b(-BANK, -OUT, 6.85, 11.5, -0.08, 0.0, "dirt")
box_b(-BANK, -OUT, 13.7, 18.5, MOAT_FLOOR, -0.08, "stone_dark")
box_b(-BANK, -OUT, 13.7, 18.5, -0.08, 0.0, "dirt")
# stone bridge stub across moat in front of Main Gate
box_b(-BANK, -OUT, 4.35, 6.85, -0.2, 0.0, "stone_dark")
for yy in (4.42, 6.78):
    box_b(-BANK + 0.1, -OUT, yy - 0.14, yy + 0.14, 0.0, 0.55, "stone_dark")
    box_b(-BANK + 0.1, -OUT, yy - 0.16, yy + 0.16, 0.55, 0.68, "stone_trim")
    col_bl(-BANK + 0.1, -OUT, yy - 0.16, yy + 0.16, 0.0, 0.68, "wall", "solid", "main_gate_stub_wall")

# --- South gatehouse (x=2.0, opening x 0.4..3.6) ---
round_tower(-1.2, -19.2, 1.75, MOAT_FLOOR, 8.2, merlon_n=14)
round_tower(5.2, -19.2, 1.75, MOAT_FLOOR, 8.2, merlon_n=14)
# bridge room over gate
box_b(-1.1, 5.1, -19.4, -18.35, 5.4, 7.25, "stone_wall")
box_b(-1.22, 5.22, -19.5, -18.25, 7.25, 7.42, "stone_trim")
box_b(-1.22, 5.22, -19.5, -18.25, 5.3, 5.48, "stone_trim")
merlons_x(-1.0, 5.0, -18.9, 0.42, 7.42, "stone_wall", h=0.85, w=0.72, gap=0.5, damage=0.20, seed=15)
col_bl(-1.1, 5.1, -19.4, -18.35, 5.4, 7.25, "wall", "solid", "gatehouse_bridge_room")
# arrow slits on south face of gatehouse bridge
for sx in (0.25, 3.75):
    box_b(sx - 0.09, sx + 0.09, -19.45, -19.37, 5.9, 6.7, "iron")
# wooden bridge over south moat (x 0.4..3.6)
box_b(0.4, 3.6, -BANK, -OUT, -0.14, 0.02, "wood_planks")
for xx in (0.52, 3.48):
    for yy in (-20.8, -19.7, -18.65):
        box_b(xx - 0.07, xx + 0.07, yy - 0.07, yy + 0.07, 0.02, 1.08, "wood_planks")
    box_b(xx - 0.055, xx + 0.055, -BANK, -OUT, 1.0, 1.1, "wood_planks")
    box_b(xx - 0.045, xx + 0.045, -BANK, -OUT, 0.52, 0.6, "wood_planks")
for xx in (0.6, 3.4):
    for yy in (-20.55, -18.75):
        box_b(xx - 0.16, xx + 0.16, yy - 0.16, yy + 0.16, MOAT_FLOOR, -0.14, "stone_dark")
col_bl(0.46, 0.60, -BANK, -OUT, 0.0, 1.1, "crate", "solid", "south_bridge_rail")
col_bl(3.40, 3.54, -BANK, -OUT, 0.0, 1.1, "crate", "solid", "south_bridge_rail")

# --- East gate (east wall, y=-1.0) ---
round_tower(19.2, -3.35, 1.25, MOAT_FLOOR, 7.1, merlon_n=12)
round_tower(19.2, 1.35, 1.25, MOAT_FLOOR, 7.1, merlon_n=12)
box_b(18.25, 20.15, -2.45, 0.45, 5.0, 6.7, "stone_wall")
box_b(18.15, 20.25, -2.55, 0.55, 6.7, 6.86, "stone_trim")
box_b(18.15, 20.25, -2.55, 0.55, 4.92, 5.08, "stone_trim")
merlons_x(18.5, 19.9, 0.0, 0.4, 6.86, "stone_wall", h=0.8, w=0.66, gap=0.46, damage=0.18, seed=16)
col_bl(18.25, 20.15, -2.45, 0.45, 5.0, 6.7, "wall", "solid", "east_gate_room")
# wooden bridge over east moat (y -2.3..0.3)
box_b(OUT, BANK, -2.3, 0.3, -0.14, 0.02, "wood_planks")
for yy in (-2.18, 0.18):
    for xx in (18.65, 19.7, 20.8):
        box_b(xx - 0.07, xx + 0.07, yy - 0.07, yy + 0.07, 0.02, 1.08, "wood_planks")
    box_b(OUT, BANK, yy - 0.055, yy + 0.055, 1.0, 1.1, "wood_planks")
    box_b(OUT, BANK, yy - 0.045, yy + 0.045, 0.52, 0.6, "wood_planks")
for xx in (18.75, 20.55):
    for yy in (-2.15, 0.15):
        box_b(xx - 0.16, xx + 0.16, yy - 0.16, yy + 0.16, MOAT_FLOOR, -0.14, "stone_dark")
col_bl(OUT, BANK, -2.24, -2.10, 0.0, 1.1, "crate", "solid", "east_bridge_rail")
col_bl(OUT, BANK, 0.10, 0.24, 0.0, 1.1, "crate", "solid", "east_bridge_rail")

# extra buttresses on south & east outer walls
for bx in (-14.0, -8.4, 8.2, 13.8):
    box_b(bx - 0.4, bx + 0.4, -OUT - 0.55, -OUT, MOAT_FLOOR, 4.4, "stone_dark")
    prism_xz([(-OUT - 0.55, 4.4), (-OUT, 4.4), (-OUT, 5.1)], bx - 0.4, bx + 0.4, "stone_dark")
    col_bl(bx - 0.4, bx + 0.4, -OUT - 0.55, -OUT, MOAT_FLOOR, 5.1, "wall", "solid", "buttress")
for by in (-13.0, 5.0, 9.5, 14.5):
    box_b(OUT, OUT + 0.55, by - 0.4, by + 0.4, MOAT_FLOOR, 4.4, "stone_dark")
    prism_yz([(OUT + 0.55, 4.4), (OUT, 4.4), (OUT, 5.1)], by - 0.4, by + 0.4, "stone_dark")
    col_bl(OUT, OUT + 0.55, by - 0.4, by + 0.4, MOAT_FLOOR, 5.1, "wall", "solid", "buttress")

# gate passage torches
torch(0.44, -17.75, 2.75, ox=1, oy=0, energy=70)
torch(3.56, -17.75, 2.75, ox=-1, oy=0, energy=70)
torch(18.0, -2.26, 2.6, ox=0, oy=1, energy=62)
torch(18.0, 0.26, 2.6, ox=0, oy=-1, energy=62)
torch(-17.75, 11.55, 2.7, ox=0, oy=1, energy=60)
torch(-17.75, 13.65, 2.7, ox=0, oy=-1, energy=60)

# ---------------------------------------------------------------------------
# 4. Interior dividing walls
# ---------------------------------------------------------------------------
log("interior walls")
# B hall walls (tall, vaulted hall 6.6 top)
arch_wall_y(-8.5, -17.0, -5.2, 0.8, "stone_wall", cy=-10.6, ow=2.8, oh=3.4,
            H=6.6, ring_mat="stone_trim", ring_t=0.3)
arch_wall_y(-8.5, -5.2, 0.0, 0.8, "stone_wall", cy=-3.3, ow=2.2, oh=3.2,
            H=6.6, ring_mat="stone_trim", ring_t=0.3)
arch_wall_x(-17.0, -8.5, 0.0, 0.8, "stone_wall", cx=-12.75, ow=2.8, oh=3.4,
            H=6.6, ring_mat="stone_trim", ring_t=0.3)
# B hall collision: east wall x[-8.9,-8.1] with door y[-12.0,-9.2]; north wall y[-0.4,0.4] with door x[-14.15,-11.35]
col_bl(-8.9, -8.1, -17.0, -12.0, 0.0, 6.6, "wall", "solid", "b_hall_east")
col_bl(-8.9, -8.1, -9.2, -4.4, 0.0, 6.6, "wall", "solid", "b_hall_east")
col_bl(-8.9, -8.1, -2.2, 0.0, 0.0, 6.6, "wall", "solid", "b_hall_east")
col_bl(-8.9, -8.1, -12.0, -9.2, 3.4, 6.6, "wall", "solid", "b_hall_east_header")
col_bl(-8.9, -8.1, -4.4, -2.2, 3.2, 6.6, "wall", "solid", "b_hall_east_header")
col_bl(-17.0, -14.15, -0.4, 0.4, 0.0, 6.6, "wall", "solid", "b_hall_north")
col_bl(-11.35, -8.5, -0.4, 0.4, 0.0, 6.6, "wall", "solid", "b_hall_north")
col_bl(-14.15, -11.35, -0.4, 0.4, 3.4, 6.6, "wall", "solid", "b_hall_north_header")
# top coping B hall walls
box_b(-17.0, -8.1, -0.42, 0.42, 6.6, 6.78, "stone_trim")
box_b(-8.92, -8.08, -17.0, 0.0, 6.6, 6.78, "stone_trim")

# dividing wall x=-8.5, north section (NW courtyard <-> middle / well courtyard)
arch_wall_y(-8.5, 0.0, 11.0, 0.8, "stone_wall", cy=5.0, ow=2.8, oh=3.4,
            H=4.6, ring_mat="stone_trim", ring_t=0.3)
arch_wall_y(-8.5, 11.0, 17.0, 0.8, "stone_wall", cy=13.0, ow=2.8, oh=3.4,
            H=4.6, ring_mat="stone_trim", ring_t=0.3)
box_b(-8.94, -8.06, 0.0, 17.0, 4.6, 4.77, "stone_trim")
# collision: doors y[3.6,6.4] and y[11.6,14.4]
col_bl(-8.9, -8.1, 0.0, 3.6, 0.0, 4.6, "wall", "solid", "divider_west")
col_bl(-8.9, -8.1, 6.4, 11.6, 0.0, 4.6, "wall", "solid", "divider_west")
col_bl(-8.9, -8.1, 14.4, 17.0, 0.0, 4.6, "wall", "solid", "divider_west")
col_bl(-8.9, -8.1, 3.6, 6.4, 3.4, 4.6, "wall", "solid", "divider_west_header")
col_bl(-8.9, -8.1, 11.6, 14.4, 3.4, 4.6, "wall", "solid", "divider_west_header")

# dividing wall x=+9.5 (west zone <-> A courtyard / east lane)
arch_wall_y(9.5, -17.0, -7.6, 0.8, "stone_wall", cy=-11.0, ow=2.8, oh=3.4,
            H=4.6, ring_mat="stone_trim", ring_t=0.3)
arch_wall_y(9.5, -7.6, 3.0, 0.8, "stone_wall", cy=-4.0, ow=2.8, oh=3.4,
            H=4.6, ring_mat="stone_trim", ring_t=0.3)
arch_wall_y(9.5, 3.0, 17.0, 0.8, "stone_wall", cy=12.4, ow=3.4, oh=3.4,
            H=4.6, ring_mat="stone_trim", ring_t=0.3)
box_b(9.06, 9.94, -17.0, 17.0, 4.6, 4.77, "stone_trim")
# collision: doors y[-12.4,-9.6], y[-5.4,-2.6], y[10.7,14.1]
col_bl(9.1, 9.9, -17.0, -12.4, 0.0, 4.6, "wall", "solid", "divider_east")
col_bl(9.1, 9.9, -9.6, -5.4, 0.0, 4.6, "wall", "solid", "divider_east")
col_bl(9.1, 9.9, -2.6, 10.7, 0.0, 4.6, "wall", "solid", "divider_east")
col_bl(9.1, 9.9, 14.1, 17.0, 0.0, 4.6, "wall", "solid", "divider_east")
for yy0, yy1 in ((-12.4, -9.6), (-5.4, -2.6), (10.7, 14.1)):
    col_bl(9.1, 9.9, yy0, yy1, 3.4, 4.6, "wall", "solid", "divider_east_header")

# A courtyard south wall (x 9.5..14.5, y=3.0) with arch to east lane
arch_wall_x(9.5, 14.5, 3.0, 0.8, "stone_wall", cx=12.0, ow=3.2, oh=3.4,
            H=4.6, ring_mat="stone_trim", ring_t=0.3)
box_b(9.5, 14.5, 2.6, 3.4, 4.6, 4.77, "stone_trim")
col_bl(9.5, 10.4, 2.6, 3.4, 0.0, 4.6, "wall", "solid", "a_south_wall")
col_bl(13.6, 14.5, 2.6, 3.4, 0.0, 4.6, "wall", "solid", "a_south_wall")
col_bl(10.4, 13.6, 2.6, 3.4, 3.4, 4.6, "wall", "solid", "a_south_header")

# Crypt tunnel along the inside east wall (x 14.5..17.0, y -3.0..3.0)
box_b(14.0, 14.5, -3.0, 3.0, 0.0, 3.4, "stone_wall")      # tunnel west wall
col_bl(14.0, 14.5, -3.0, 3.0, 0.0, 3.4, "wall", "solid", "tunnel_west_wall")
box_b(13.92, 14.08, -3.0, 3.0, 3.4, 3.85, "stone_trim")  # coping
box_b(14.0, OUT, -3.0, 3.0, 3.4, 3.85, "stone_dark")      # tunnel roof
col_bl(14.0, OUT, -3.0, 3.0, 3.4, 3.85, "wall", "solid", "tunnel_roof")
box_b(14.0, INN, -3.05, -2.9, 3.85, 4.15, "stone_trim")   # south fascia
box_b(14.5, INN, 2.6, 3.4, 3.85, 4.6, "stone_wall")       # north header above portal
col_bl(14.5, INN, 2.6, 3.4, 3.85, 4.6, "wall", "solid", "tunnel_header")
box_b(14.42, INN, 2.52, 3.48, 4.6, 4.76, "stone_trim")
box_b(14.5, INN, -3.0, 3.0, 0.0, 0.03, "stone_dark")      # dark crypt floor
torch(14.52, 1.1, 2.25, ox=1, oy=0, energy=42)
torch(14.52, -1.3, 2.25, ox=1, oy=0, energy=42)

# Inner transverse gatehouse wall (y=-13.6)
arch_wall_x(-8.5, 5.6, -13.6, 0.9, "stone_wall", cx=2.0, ow=3.6, oh=4.2,
            H=5.2, ring_mat="stone_trim", ring_t=0.34)
arch_wall_x(5.6, 9.5, -13.6, 0.9, "stone_wall", cx=7.55, ow=1.8, oh=3.0,
            H=5.2, ring_mat="stone_trim", ring_t=0.28)
box_b(-8.5, 9.5, -14.12, -13.08, 5.2, 5.4, "stone_trim")
merlons_x(-8.2, 9.2, -13.6, 0.36, 5.4, "stone_wall", h=0.8, w=0.78, gap=0.52, damage=0.16, seed=17)
col_bl(-8.5, 0.2, -14.05, -13.15, 0.0, 5.2, "wall", "solid", "inner_gate")
col_bl(3.8, 6.65, -14.05, -13.15, 0.0, 5.2, "wall", "solid", "inner_gate")
col_bl(8.45, 9.5, -14.05, -13.15, 0.0, 5.2, "wall", "solid", "inner_gate")
col_bl(0.2, 3.8, -14.05, -13.15, 4.2, 5.2, "wall", "solid", "inner_gate_header")
col_bl(6.65, 8.45, -14.05, -13.15, 3.0, 5.2, "wall", "solid", "inner_gate_header")
torch(-1.5, -13.12, 2.75, ox=0, oy=1, energy=85)
torch(5.1, -13.12, 2.75, ox=0, oy=1, energy=85)

# Arch wall between Well Courtyard and Middle (y=8.2)
arch_wall_x(-8.5, -3.0, 8.2, 0.7, "stone_wall", cx=-5.5, ow=1.8, oh=3.2,
            H=4.6, ring_mat="stone_trim", ring_t=0.28)
arch_wall_x(-3.0, 4.0, 8.2, 0.7, "stone_wall", cx=0.5, ow=5.0, oh=4.2,
            H=4.6, ring_mat="stone_trim", ring_t=0.34)
arch_wall_x(4.0, 9.5, 8.2, 0.7, "stone_wall", cx=6.8, ow=1.8, oh=3.2,
            H=4.6, ring_mat="stone_trim", ring_t=0.28)
box_b(-8.5, 9.5, 7.82, 8.58, 4.6, 4.77, "stone_trim")
col_bl(-8.5, -6.4, 7.85, 8.55, 0.0, 4.6, "wall", "solid", "well_arch_wall")
col_bl(-4.6, -2.0, 7.85, 8.55, 0.0, 4.6, "wall", "solid", "well_arch_wall")
col_bl(3.0, 5.9, 7.85, 8.55, 0.0, 4.6, "wall", "solid", "well_arch_wall")
col_bl(7.7, 9.5, 7.85, 8.55, 0.0, 4.6, "wall", "solid", "well_arch_wall")
col_bl(-6.4, -4.6, 7.85, 8.55, 3.2, 4.6, "wall", "solid", "well_arch_header")
col_bl(-2.0, 3.0, 7.85, 8.55, 4.2, 4.6, "wall", "solid", "well_arch_header")
col_bl(5.9, 7.7, 7.85, 8.55, 3.2, 4.6, "wall", "solid", "well_arch_header")
torch(-3.6, 7.82, 2.55, ox=0, oy=-1, energy=85)
torch(4.6, 7.82, 2.55, ox=0, oy=-1, energy=85)

# ---------------------------------------------------------------------------
# 5. Rampart stairs
# ---------------------------------------------------------------------------
log("rampart stairs")
# Symmetric approaches flank the well, set back from both side doors.
for cx in [-4.5, 5.5]:
    stairs_y(cx-1, cx+1, 10, 17, 0, WALK_Z, 20, "stone_dark")
    for edge in [cx-1, cx+1]:
        prism_yz([(10,0), (17,0), (17,WALK_Z+.66), (10,.66)], edge-.09, edge+.09, "stone_trim")
        for i in range(10):
            col_bl(edge-.09, edge+.09, 10+i*.7, 10+(i+1)*.7, 0, (i+1)*.46+.66, name="stair_parapet")
    for i in range(20):
        col_bl(cx-1, cx+1, 10+i*.35, 10+(i+1)*.35, 0, (i+1)*.23, "wall", "ray", "stair_tread")

# Outer access from the garden. Each flight turns onto a level landing.
for side in [-1, 1]:
    def span(a, b):
        return sorted((side*a, side*b))
    for i in range(20):
        a, b = span(4.5+i*.35, 4.85+i*.35)
        h = WALK_Z*(i+1)/20
        box_b(a,b,19.65,21.65,0,h,"stone_dark")
        col_bl(a,b,19.65,21.65,0,h,"wall","ray","stair_tread")
        box_b(a,b,21.53,21.73,0,h+.65,"stone_wall")
        col_bl(a,b,21.53,21.73,0,h+.65,name="stair_parapet")
    a,b = span(11.5,14)
    box_b(a,b,19.65,21.65,0,WALK_Z,"stone_wall")
    col_bl(a,b,19.65,21.65,0,WALK_Z,name="garden_landing")
    for xa,xb,ya,yb in [(11.5,14,21.5,21.7),(13.85,14.05,19.4,21.6)]:
        a,b = span(xa,xb)
        box_b(a,b,ya,yb,WALK_Z,5.42,"stone_trim")
        col_bl(a,b,ya,yb,WALK_Z,5.42,name="landing_rail")

    # Cantilevered side galleries: the two western gate lanes remain open below.
    a,b = span(14,17)
    box_b(a,b,4,17,4.32,WALK_Z,"stone_trim")
    col_bl(a,b,4,17,4.32,WALK_Z,"wall","ray","gallery_deck")
    for y in [4.35,7.55,10.6,14.65,16.6]:
        prism_xz([(side*14.1,4.32),(side*17,4.32),(side*17,3.28)],y-.14,y+.14,"stone_dark")
    for xa,xb,ya,yb in [(14,14.18,4,17),(14,17,4,4.18),(16.82,17,4,17)]:
        a,b = span(xa,xb)
        box_b(a,b,ya,yb,5.23,5.36,"stone_trim")
        box_b(a,b,ya,yb,4.6,4.74,"stone_dark")
        col_bl(a,b,ya,yb,4.6,5.36,name="gallery_rail")
        n = round(max(xb-xa,yb-ya)/.5)
        for j in range(n+1):
            x = side*(xa+.09+(xb-xa-.18)*j/n)
            y = ya+.09+(yb-ya-.18)*j/n
            cyl(x,y,4.74,.09,.06,.26,"stone_trim",segs=6)
            cyl(x,y,5,.06,.1,.23,"stone_trim",segs=6)
    for py in [8.28,15.22]:
        heraldic_banner(side*14,py,5.31,w=.88,h=1.82,face="px" if side<0 else "nx",
                        cloth="cloth_blue" if side<0 else "cloth_red",style="tower")
    # Sheltered corner firing bay
    a,b = span(14.2,15.05)
    box_b(a,b,15.8,16.4,4.6,5.77,"stone_wall")
    box_b(a-.04,b+.04,15.75,16.45,5.77,5.88,"stone_trim")
    col_bl(a,b,15.8,16.4,4.6,5.88,name="gallery_cover")

torch(-1.15, 17.05, 3.1, ox=0, oy=1, energy=55)
torch(7.6, 17.05, 3.1, ox=0, oy=1, energy=55)
heraldic_banner(2.9, INN, 4.42, w=0.95, h=2.2, face="ny", cloth="cloth_blue", emblem="gold", trim="gold", style="cross")

# ---------------------------------------------------------------------------
# 6. B hall interior (vaulted bombsite B)
# ---------------------------------------------------------------------------
log("B hall interior")
HALL_X0, HALL_X1 = -17.0, -8.9
HALL_Y0, HALL_Y1 = -17.0, -0.4
HCX = (HALL_X0 + HALL_X1) * 0.5
HHALF = (HALL_X1 - HALL_X0) * 0.5
SPRING = 3.9
RISE = 2.3

# barrel vault shell (faces downward into the hall)
NSEG_X = 14
NSEG_Y = 16
for j in range(NSEG_Y):
    ya = HALL_Y0 + (HALL_Y1 - HALL_Y0) * j / NSEG_Y
    yb = HALL_Y0 + (HALL_Y1 - HALL_Y0) * (j + 1) / NSEG_Y
    for i in range(NSEG_X):
        ta = math.pi * i / NSEG_X
        tb = math.pi * (i + 1) / NSEG_X
        xa = HCX - HHALF * math.cos(ta)
        xb = HCX - HHALF * math.cos(tb)
        za = SPRING + RISE * math.sin(ta)
        zb = SPRING + RISE * math.sin(tb)
        tm = (ta + tb) * 0.5
        out = (HCX - (xa + xb) * 0.5, 0.0, -1.0)
        bl_geo.emit("stone_dark", [(xa, ya, za), (xb, ya, zb), (xb, yb, zb), (xa, yb, za)],
                    outward=out, smooth=True)

# vault ribs (transverse arches)
def vault_rib(y, width=0.34, depth=0.15):
    n = NSEG_X
    profile = []
    for i in range(n + 1):
        t = math.pi * i / n
        profile.append((HCX - HHALF * math.cos(t), SPRING + RISE * math.sin(t), t))
    for i in range(n):
        x0, z0, t0 = profile[i]
        x1, z1, t1 = profile[i + 1]
        # inward normals (towards hall centre / below)
        n0 = (math.cos(t0), -math.sin(t0) )  # placeholder, compute below
        # normal to ellipse profile pointing into the room:
        # profile derivative (dx, dz) = (HHALF sin t, RISE cos t); inward = (RISE cos t, -HHALF sin t) normalized sign
        dx0, dz0 = HHALF * math.sin(t0), RISE * math.cos(t0)
        nx0, nz0 = -dz0, dx0  # for t=0: dx=0,dz=RISE -> (-RISE,0)? fix sign below
        # at t=0 (x=HALL_X0, z=SPRING) room is +x and below; desired inward ~ (+x, 0). (dz, -dx)? gives (RISE,0) good.
        nx0, nz0 = dz0, -dx0
        dx1, dz1 = HHALF * math.sin(t1), RISE * math.cos(t1)
        nx1, nz1 = dz1, -dx1
        ln0 = math.hypot(nx0, nz0) or 1.0
        ln1 = math.hypot(nx1, nz1) or 1.0
        nx0, nz0 = nx0 / ln0, nz0 / ln0
        nx1, nz1 = nx1 / ln1, nz1 / ln1
        # outer shell points (slightly above surface), inner points (below surface)
        a0 = (x0, y - width * 0.5, z0)
        a1 = (x1, y - width * 0.5, z1)
        b0 = (x0, y + width * 0.5, z0)
        b1 = (x1, y + width * 0.5, z1)
        c0 = (x0 + nx0 * depth, y - width * 0.5, z0 + nz0 * depth)
        c1 = (x1 + nx1 * depth, y - width * 0.5, z1 + nz1 * depth)
        d0 = (x0 + nx0 * depth, y + width * 0.5, z0 + nz0 * depth)
        d1 = (x1 + nx1 * depth, y + width * 0.5, z1 + nz1 * depth)
        # inner (room-facing) face
        bl_geo.emit("stone_trim", [c0, c1, d1, d0], outward=(nx0 + nx1, 0, nz0 + nz1))
        # side faces
        bl_geo.emit("stone_trim", [a0, a1, c1, c0], outward=(0, -1, 0))
        bl_geo.emit("stone_trim", [b0, b1, d1, d0], outward=(0, 1, 0))
        # outer face (against vault, hidden mostly)
        bl_geo.emit("stone_trim", [a0, a1, b1, b0], outward=(-nx0 - nx1, 0, -nz0 - nz1))


# angled end ribs + bay ribs
for ry in (-16.8, -12.0, -8.0, -4.0, -0.6):
    vault_rib(ry, width=0.36 if ry in (-16.8, -0.6) else 0.3, depth=0.16)

# pillars (2 rows x 3 bays) — player/bot collision uses smooth circles, bullets use ray boxes
for py in (-4.0, -8.0, -12.0):
    for px in (-14.5, -11.4):
        # plinth
        box_b(px - 0.42, px + 0.42, py - 0.42, py + 0.42, 0.0, 0.34, "stone_dark")
        box_b(px - 0.46, px + 0.46, py - 0.46, py + 0.46, 0.34, 0.46, "stone_trim")
        # shaft
        cyl(px, py, 0.46, 0.33, 0.31, 3.14, "stone_trim", segs=14, smooth=True, top=False)
        # capital
        box_b(px - 0.4, px + 0.4, py - 0.4, py + 0.4, 3.6, 3.8, "stone_trim")
        box_b(px - 0.48, px + 0.48, py - 0.48, py + 0.48, 3.8, 3.95, "stone_dark")
        # springer toward vault
        box_b(px - 0.34, px + 0.34, py - 0.34, py + 0.34, 3.95, SPRING + 0.25, "stone_trim")
        bl_geo.CIRCLES.append({
            "x": round(px, 3), "z": round(-py, 3), "r": 0.40,
            "minY": 0.0, "maxY": 3.95, "name": "pillar",
        })
        col_bl(px - 0.42, px + 0.42, py - 0.42, py + 0.42, 0.0, 3.95, "wall", "ray", "pillar")

# wall pilasters (west wall)
for py in (-4.0, -8.0, -12.0):
    box_b(HALL_X0, HALL_X0 + 0.28, py - 0.42, py + 0.42, 0.0, SPRING + 0.1, "stone_trim")
    col_bl(HALL_X0, HALL_X0 + 0.28, py - 0.42, py + 0.42, 0.0, SPRING + 0.1, "wall", "solid", "b_hall_pilaster")
# east wall pilasters
for py in (-4.0, -8.0, -12.0):
    box_b(HALL_X1 - 0.28, HALL_X1, py - 0.42, py + 0.42, 0.0, SPRING + 0.1, "stone_trim")
    col_bl(HALL_X1 - 0.28, HALL_X1, py - 0.42, py + 0.42, 0.0, SPRING + 0.1, "wall", "solid", "b_hall_pilaster")

# hall roof (gable shingle roof over the vault)
RIDGE_Z = 6.9
EAVE_Z = 4.55
slab([(HALL_X0 - 0.35, HALL_Y0 - 0.15, EAVE_Z), (HCX, HALL_Y0 - 0.15, RIDGE_Z),
      (HCX, HALL_Y1 + 0.15, RIDGE_Z), (HALL_X0 - 0.35, HALL_Y1 + 0.15, EAVE_Z)], 0.12, "roof_shingles")
slab([(HCX, HALL_Y0 - 0.15, RIDGE_Z), (HALL_X1 + 0.35, HALL_Y0 - 0.15, EAVE_Z),
      (HALL_X1 + 0.35, HALL_Y1 + 0.15, EAVE_Z), (HCX, HALL_Y1 + 0.15, RIDGE_Z)], 0.12, "roof_shingles")
# ridge beam
box_b(HCX - 0.09, HCX + 0.09, HALL_Y0 - 0.2, HALL_Y1 + 0.2, RIDGE_Z - 0.14, RIDGE_Z + 0.02, "wood_planks")
# gable ends
prism_xz([(HALL_X0 - 0.35, EAVE_Z), (HALL_X1 + 0.35, EAVE_Z), (HCX, RIDGE_Z)],
         HALL_Y0 - 0.15, HALL_Y0 - 0.02, "stone_wall")
prism_xz([(HALL_X0 - 0.35, EAVE_Z), (HALL_X1 + 0.35, EAVE_Z), (HCX, RIDGE_Z)],
         HALL_Y1 + 0.02, HALL_Y1 + 0.15, "stone_wall")

# stained-glass lancet windows on the west wall (between the pilasters)
for wy in (-2.3, -6.0, -10.0, -14.5):
    stained_window(HALL_X0, wy, 2.35, w=0.95, h=1.7, face="px")
# rose windows above the north door and the east door
rose_window_glass(-12.75, HALL_Y1, 5.15, r=0.92, face="ny")
rose_window_glass(HALL_X1, -10.6, 5.05, r=0.80, face="nx")
LIGHTS.append({"loc": (HALL_X0 + 1.4, -6.0, 2.9), "energy": 38.0, "color": (0.78, 0.84, 1.0)})
LIGHTS.append({"loc": (HALL_X0 + 1.4, -10.5, 2.9), "energy": 38.0, "color": (0.78, 0.84, 1.0)})

# torches in B hall
torch(HALL_X1 - 0.06, -5.6, 2.6, ox=-1, oy=0, energy=105)
torch(HALL_X1 - 0.06, -11.8, 2.6, ox=-1, oy=0, energy=105)
torch(HALL_X0 + 0.32, -6.0, 2.6, ox=1, oy=0, energy=70)
torch(HALL_X0 + 0.32, -11.0, 2.6, ox=1, oy=0, energy=70)

# heraldic tapestries inside B hall
heraldic_banner(-15.55, HALL_Y1, 5.35, w=1.12, h=2.5, face="ny", cloth="cloth_red", emblem="gold", trim="gold", style="tower")
heraldic_banner(-9.95, HALL_Y1, 5.35, w=1.12, h=2.5, face="ny", cloth="cloth_blue", emblem="gold", trim="gold", style="chevron")
heraldic_banner(-8.9, -2.2, 5.2, w=1.1, h=2.45, face="nx", cloth="cloth_red", emblem="gold", trim="gold", style="tower")
# two large bombsite-B wall hangings on the south curtain wall
heraldic_banner(-15.3, -17.0, 5.25, w=1.35, h=2.65, face="py", cloth="cloth_red", emblem="gold", trim="gold", style="cross")
heraldic_banner(-10.5, -17.0, 5.25, w=1.35, h=2.65, face="py", cloth="cloth_blue", emblem="gold", trim="gold", style="tower")

# B hall props hugged along wall corners/edges (centre cleared; indoor wooden barricade removed)
crate(-16.1, -16.15, s=1.05)
crate(-16.1, -16.15, z0=1.05, s=0.68)
barrel(-15.0, -16.2)
barrel(-16.2, -14.75)
crate(-9.85, -16.05, s=0.95)
barrel(-9.8, -14.85)
barrel(-14.85, -1.18)
crate(-9.85, -1.15, s=0.95)

# ---------------------------------------------------------------------------
# 7. Well Courtyard
# ---------------------------------------------------------------------------
log("well courtyard")
# covered stone well at (1.2, 13.4)
wx, wy = 1.2, 13.4
for i in range(14):
    a = 2 * math.pi * i / 14
    px = wx + 0.80 * math.cos(a)
    py = wy + 0.80 * math.sin(a)
    box((px, py, 0.44), (0.39, 0.44, 0.88), "stone_dark", rotz=a + math.pi * 0.5)
cyl(wx, wy, 0.0, 0.62, 0.62, 0.56, "stone_dark", segs=16, top=True)
col_bl(wx - 0.98, wx + 0.98, wy - 0.98, wy + 0.98, 0.0, 1.1, "wall", "solid", "well")
cyl(wx, wy, 0.56, 0.58, 0.58, 0.02, "water_dark", segs=16, top=True)
for ox in (-0.86, 0.86):
    for oy in (-0.66, 0.66):
        box_b(wx + ox - 0.07, wx + ox + 0.07, wy + oy - 0.07, wy + oy + 0.07, 0.0, 2.66, "wood_planks")
box_b(wx - 1.02, wx + 1.02, wy - 0.74, wy - 0.58, 2.48, 2.64, "wood_planks")
box_b(wx - 1.02, wx + 1.02, wy + 0.58, wy + 0.74, 2.48, 2.64, "wood_planks")
box_b(wx - 0.74, wx - 0.58, wy - 0.80, wy + 0.80, 2.48, 2.64, "wood_planks")
box_b(wx + 0.58, wx + 0.74, wy - 0.80, wy + 0.80, 2.48, 2.64, "wood_planks")
# windlass
cyl_axis((wx, wy - 0.35, 2.2), 0.09, 1.2, "x", "wood_planks", segs=10)
box_b(wx - 0.04, wx + 0.04, wy - 0.35, wy - 0.05, 0.9, 2.2, "iron")
cyl(wx, wy - 0.32, 1.12, 0.13, 0.17, 0.24, "wood_crate", segs=10, top=False)
# pitched shingle canopy over the well
slab([(wx - 1.35, wy - 1.08, 2.68), (wx + 1.35, wy - 1.08, 2.68), (wx + 1.35, wy, 3.38), (wx - 1.35, wy, 3.38)],
     0.08, "roof_shingles")
slab([(wx - 1.35, wy, 3.38), (wx + 1.35, wy, 3.38), (wx + 1.35, wy + 1.08, 2.68), (wx - 1.35, wy + 1.08, 2.68)],
     0.08, "roof_shingles")
box_b(wx - 1.32, wx + 1.32, wy - 0.05, wy + 0.05, 3.36, 3.48, "wood_planks")

# props hugged along wall corners/edges (arches, well and stairs kept clear)
crate(8.35, 9.4, s=0.98)
crate(8.35, 9.4, z0=0.98, s=0.62)
barrel(-3.25, 9.15)
heraldic_banner(-8.1, 10.4, 4.14, w=0.86, h=2.05, face="px", cloth="cloth_blue", emblem="gold", trim="gold", style="chevron")
heraldic_banner(-8.1, 15.5, 4.14, w=0.86, h=2.05, face="px", cloth="cloth_blue", emblem="gold", trim="gold", style="tower")

# ---------------------------------------------------------------------------
# 8. A Courtyard (bombsite A)
# ---------------------------------------------------------------------------
log("A courtyard")
# raised stone platform NE corner (x 13.8..17.0, y 12.8..17.0) top at 0.95
box_b(13.8, INN, 12.8, INN, 0.0, 0.83, "stone_dark")
box_b(13.82, INN, 12.82, INN, 0.83, 0.95, "stone_trim")
# Nosing/cap trim with a small overhang so the platform edge reads as dressed stone.
box_b(13.72, 13.86, 12.74, INN, 0.80, 0.965, "stone_trim")
box_b(13.72, INN, 12.72, 12.86, 0.80, 0.965, "stone_trim")
# steps on south side
box_b(14.4, 16.4, 12.2, 12.5, 0.0, 0.30, "stone_dark")
box_b(14.4, 16.4, 12.5, 12.8, 0.0, 0.62, "stone_dark")
box_b(14.42, 16.38, 12.2, 12.52, 0.30, 0.34, "stone_trim")
box_b(14.42, 16.38, 12.5, 12.82, 0.62, 0.66, "stone_trim")
col_bl(13.8, INN, 12.8, INN, 0.0, 0.95, "platform", "ray", "a_platform")
col_bl(14.4, 16.4, 12.2, 12.5, 0.0, 0.30, "platform", "ray", "a_step1")
col_bl(14.4, 16.4, 12.5, 12.8, 0.0, 0.62, "platform", "ray", "a_step2")
crate(16.45, 16.45, z0=0.95, s=0.8)

# round stone basin / well in A
ax, ay = 13.2, 10.8
for i in range(12):
    a = 2 * math.pi * i / 12
    px = ax + 0.70 * math.cos(a)
    py = ay + 0.70 * math.sin(a)
    box((px, py, 0.34), (0.37, 0.40, 0.68), "stone_dark", rotz=a + math.pi * 0.5)
cyl(ax, ay, 0.0, 0.56, 0.56, 0.40, "stone_dark", segs=16, top=True)
cyl(ax, ay, 0.40, 0.52, 0.52, 0.02, "water_dark", segs=16, top=True)
col_bl(ax - 0.82, ax + 0.82, ay - 0.82, ay + 0.82, 0.0, 0.72, "wall", "ray", "a_basin")
bl_geo.CIRCLES.append({
    "x": round(ax, 3), "z": round(-ay, 3), "r": 0.86,
    "minY": 0.0, "maxY": 0.72, "name": "a_basin",
})

# props hugged along walls/corners (basin, platform steps and arches kept clear)
crate(16.3, 4.15, s=0.95)
crate(16.3, 8.2, s=0.86)
barrel(16.55, 7.2)
barrel(16.55, 10.8)
heraldic_banner(14.9, INN, 4.32, w=0.9, h=2.15, face="ny", cloth="cloth_blue", emblem="gold", trim="gold", style="chevron")
shield_plaque(12.0, 3.4, 4.12, w=0.5, h=0.6, face="py", cloth="cloth_blue", emblem="gold", trim="gold", style="tower")

# ---------------------------------------------------------------------------
# 9. Middle & south approach & vestibule
# ---------------------------------------------------------------------------
log("middle & south approach")
# low stone barrier near south end of middle
box_b(-1.2, 1.4, -6.5, -5.92, 0.0, 0.98, "stone_dark")
box_b(-1.28, 1.48, -6.56, -5.86, 0.98, 1.12, "stone_trim")
col_bl(-1.28, 1.48, -6.56, -5.86, 0.0, 1.12, "wall", "solid", "mid_barrier")

# Round courtyard pool centred in Middle: 6.5m diameter.
PCX, PCY, POOL_R = 0.5, 0.25, 2.5
cyl(PCX, PCY, 0.0, POOL_R, POOL_R, 0.14, "stone_dark", segs=32, top=True)
for i in range(24):
    a = 2 * math.pi * i / 24
    px = PCX + (POOL_R - 0.23) * math.cos(a)
    py = PCY + (POOL_R - 0.23) * math.sin(a)
    box((px, py, 0.30), (0.63, 0.46, 0.36), "stone_dark", rotz=a + math.pi * 0.5)
    box((px, py, 0.50), (0.68, 0.54, 0.06), "stone_trim", rotz=a + math.pi * 0.5)
cyl(PCX, PCY, 0.13, POOL_R - 0.42, POOL_R - 0.42, 0.17, "water_dark", segs=32, top=True)
# Low pool rim stops bullets; players/bots are kept out by the circular footprint below.
col_bl(PCX - POOL_R, PCX + POOL_R, PCY - POOL_R, PCY + POOL_R, 0.0, 0.54, "wall", "ray", "courtyard_pool")
bl_geo.CIRCLES.append({
    "x": round(PCX, 3), "z": round(-PCY, 3), "r": round(POOL_R + 0.06, 3),
    "minY": 0.0, "maxY": 1.0, "name": "pool",
})

from monument import monument
monument(PCX, PCY)

# Middle crates/barrels hugged to wall edges/corners around the central pool
crate(-7.55, 7.0, s=1.0)
crate(-7.55, 7.0, z0=1.0, s=0.68)
crate(8.55, -6.9, s=0.85)
barrel(-7.7, -7.1)
barrel(8.72, 1.35)
barrel(-3.3, 7.45)
barrel(4.5, 7.45)

# Sparse asymmetric defensive works. Leave cross-aisles and the fountain ring open.
def sandbags(cx,cy,count=3):
    for row in range(3):
        for j in range(count-row%2):
            xx = cx + (j-(count-row%2-1)*.5)*.57
            uv_sphere(xx,cy+.034*math.sin(11*j+row),.137+.253*row,.345,.264,.165,
                      "straw",segs=8,rings=4,jitter=.067,seed=11*j+row)
    col_bl(cx-count*.29,cx+count*.29,cy-.24,cy+.24,0,.79,"crate","solid","sandbags")

def bulwark(x,y,w):
    for level in range(3):
        for i in range(3):
            xx = x+(i-1)*w/3
            box((xx,y,level*.315+.16),(w/3-.008,.53,.309),"stone_dark")
    box((x,y,.985),(w+.08,.62,.11),"stone_trim")
    col_bl(x-w/2-.04,x+w/2+.04,y-.31,y+.31,0,1.04,name="breastwork")

cart(-5.7,-2.42,rotz=.22)
sandbags(4.42,-4.23)
bulwark(5.79,2.26,2.32)
bulwark(-3.94,3.09,1.72)
sandbags(-4.68,3.72,2)
# Wall-mounted armoury displays and paired lances in the knights' hall.
for xx in [-14.5,-11.5]:
    for tilt in [-1,1]:
        beam((xx-.55*tilt,-16.78,.8),(xx+.56*tilt,-16.78,3.33),.049,.055,"wood_planks")
        beam((xx+.56*tilt,-16.78,3.33),(xx+.7*tilt,-16.78,3.64),.094,.08,"iron")
    shield_plaque(xx,-16.74,2.22,.68,1.03,face="py",cloth="cloth_blue",style="chevron")

# south approach cover
crate(-5.5, -10.5, s=0.95)
barrel(-1.7, -11.8)
barrel(-6.9, -8.7)
heraldic_banner(-4.3, -13.15, 4.94, w=0.98, h=2.3, face="py", cloth="cloth_red", emblem="gold", trim="gold", style="tower")
heraldic_banner(7.5, -13.15, 4.94, w=0.98, h=2.3, face="py", cloth="cloth_red", emblem="gold", trim="gold", style="chevron")

# vestibule (south of transverse wall)
crate(-6.3, -15.6, s=0.9)
barrel(6.6, -16.2)
barrel(-7.2, -14.7)

# ---------------------------------------------------------------------------
# 10. East lane / crypt tunnel props
# ---------------------------------------------------------------------------
log("east lane")
crate(12.8, -6.4, s=0.95)
crate(11.2, -14.8, s=0.95)
barrel(10.5, -7.9)
barrel(16.0, -15.7)

# tunnel props


# ---------------------------------------------------------------------------
# 11. Exterior: CT terrace, T terrace, Blacksmith
# ---------------------------------------------------------------------------
log("exterior & blacksmith")
cart(-11.4, 15.35, rotz=-.14)
# Outer supply train, garden ruins, smith's fuel and southern field position.
cart(-23.85,-9.75,rotz=1.4)
barrel(-24.08,-11.11)
sandbags(-4.4,-23.35,4)
sandbags(8.6,-22.05,2)
bulwark(-10.3,-22.17,2.75)
for ax,ay in [(-5.9,23.99),(1.45,23.6),(2.22,23.88)]:
    cyl(ax,ay,0,.44,.42,.2,"stone_dark",segs=8)
    cyl(ax,ay,.2,.33,.28,.77,"stone_trim",segs=8)
    cyl(ax,ay,.97,.36,.36,.11,"stone_wall",segs=8)
    col_bl(ax-.33,ax+.33,ay-.33,ay+.33,0,1.08,name="garden_column")
for i in range(3):
    for j in range(4-i):
        cyl_axis((24.16-.28*j-.14*i,-11.03,.155+i*.267),.147,1.55,"y","bark",segs=8)
col_bl(23.17,24.32,-11.83,-10.23,0,.85,"crate","solid","timber")
# CT terrace props
crate(-24.0, 14.4, s=0.9)
crate(-24.35, 16.2, s=0.85)
barrel(-24.5, 17.4)

# Blacksmith building footprint x 22.2..24.9, y -8.8..-3.8
box_b(22.2, 24.9, -8.8, -3.8, 0.0, 0.14, "stone_dark")
box_b(24.6, 24.9, -8.8, -3.8, 0.14, 3.0, "stone_wall")
box_b(22.2, 24.9, -8.8, -8.5, 0.14, 1.55, "stone_wall")
box_b(22.2, 24.9, -4.1, -3.8, 0.14, 1.55, "stone_wall")
col_bl(24.6, 24.9, -8.8, -3.8, 0.0, 3.0, "wall", "solid", "smithy_back_wall")
col_bl(22.2, 24.9, -8.8, -8.5, 0.0, 1.55, "wall", "solid", "smithy_south_wall")
col_bl(22.2, 24.9, -4.1, -3.8, 0.0, 1.55, "wall", "solid", "smithy_north_wall")
# timber posts on open west side
for py in (-8.65, -6.3, -3.95):
    box_b(22.28, 22.44, py - 0.08, py + 0.08, 0.14, 2.86, "wood_planks")
    col_bl(22.26, 22.46, py - 0.10, py + 0.10, 0.0, 2.86, "crate", "solid", "smithy_post")
# tie beams
box_b(22.2, 24.9, -8.72, -8.54, 2.72, 2.9, "wood_planks")
box_b(22.2, 24.9, -4.06, -3.88, 2.72, 2.9, "wood_planks")
box_b(22.22, 22.4, -8.7, -3.9, 2.74, 2.92, "wood_planks")
# gable roof (ridge along y at x=23.55)
slab([(21.95, -9.0, 2.9), (23.55, -9.0, 4.35), (23.55, -3.6, 4.35), (21.95, -3.6, 2.9)], 0.1, "roof_shingles")
slab([(23.55, -9.0, 4.35), (25.15, -9.0, 2.9), (25.15, -3.6, 2.9), (23.55, -3.6, 4.35)], 0.1, "roof_shingles")
prism_xz([(22.0, 2.9), (25.1, 2.9), (23.55, 4.35)], -4.02, -3.86, "stone_wall")
prism_xz([(22.0, 2.9), (25.1, 2.9), (23.55, 4.35)], -8.9, -8.74, "stone_wall")
box_b(23.47, 23.63, -9.0, -3.6, 4.29, 4.44, "wood_planks")
# forge + chimney
box_b(23.3, 24.55, -8.55, -7.05, 0.14, 1.0, "stone_dark")
box_b(23.45, 24.4, -8.4, -7.2, 1.0, 1.08, "forge_glow")
col_bl(23.3, 24.55, -8.6, -7.0, 0.0, 2.42, "wall", "solid", "forge")
for i in range(4):
    box((23.65 + i * 0.18, -7.75 + (i % 2) * 0.2, 1.12), (0.16, 0.16, 0.12), "coal")
box_b(23.35, 24.5, -8.6, -7.0, 2.05, 2.42, "stone_dark")
box_b(23.68, 24.22, -8.35, -7.1, 2.42, 5.15, "stone_dark")
col_bl(23.68, 24.22, -8.35, -7.1, 2.42, 5.15, "wall", "solid", "chimney")
box_b(23.6, 24.3, -8.43, -7.02, 5.15, 5.32, "stone_trim")
LIGHTS.append({"loc": (23.9, -7.75, 1.65), "energy": 140.0, "color": (1.0, 0.42, 0.12)})
# anvil on block
box_b(22.85, 23.35, -6.25, -5.75, 0.14, 0.68, "wood_crate")
col_bl(22.72, 23.5, -6.25, -5.75, 0.0, 0.96, "crate", "solid", "anvil")
box_b(22.98, 23.22, -6.16, -5.84, 0.68, 0.82, "iron")
box_b(22.72, 23.5, -6.1, -5.9, 0.82, 0.96, "iron")
box_b(22.52, 22.72, -6.06, -5.94, 0.85, 0.93, "iron")
# tool rack on back wall
box_b(24.55, 24.62, -6.8, -4.6, 1.5, 1.62, "wood_planks")
for py, hh in ((-6.6, 0.8), (-6.2, 0.65), (-5.8, 0.85), (-5.35, 0.6), (-4.95, 0.75)):
    box_b(24.5, 24.56, py - 0.035, py + 0.035, 1.35 - hh, 1.55, "iron")
# props around smithy
barrel(23.0, -4.45, r=0.3, h=0.8)
crate(24.35, -4.9, s=0.78)
crate(23.1, -9.45, s=0.85)
barrel(23.2, -9.8, r=0.29, h=0.78)
barrel(24.55, -2.95, r=0.3, h=0.8)

# T spawn cover
crate(24.45, -18.0, s=0.95)
crate(24.45, -18.0, z0=0.95, s=0.6)
barrel(24.5, -20.9)
barrel(24.45, -16.0)
crate(24.2, -15.0, s=0.95)
barrel(24.4, -12.4)
# south bank cover
crate(-7.9, -24.0, s=0.95)
barrel(-14.6, -23.8)
crate(12.6, -24.1, s=0.9)
barrel(15.6, -24.15)
crate(-18.6, -23.7, s=0.9)

# ---------------------------------------------------------------------------
# 11b. Art detail pass: slits, heraldry, ivy, barricades, ruins, braziers
# ---------------------------------------------------------------------------
log("art detail pass")

# ---- arrow slits on curtain walls (kept clear of buttresses/towers/openings) ----
for sy in (-14.6, -12.4, -8.2, -2.2):
    arrow_slit("nx", -OUT, sy, 3.05)
for sy in (-15.0, -10.8, -7.0, 3.4, 7.2, 11.6):
    arrow_slit("px", OUT, sy, 3.05)
for sx in (-12.4, -5.6, 7.2, 10.4):
    arrow_slit("ny", sx, -OUT, 3.15)
for sx in (-14.0, -9.5, -4.5, 1.0, 5.5, 10.5, 14.0):
    arrow_slit("py", sx, OUT, 3.05)

# ---- arrow slits on towers ----
corner_tower_slits = [(-OUT, OUT, (100, 140, 172)), (OUT, OUT, (8, 45, 80)),
                      (-OUT, -OUT, (190, 220, 252)), (OUT, -OUT, (288, 325, 352))]
for (tcx, tcy, angs) in corner_tower_slits:
    for adeg in angs:
        a = math.radians(adeg)
        tower_slit(tcx, tcy, 2.55, a, 3.5)
        tower_slit(tcx, tcy, 2.55, a, 5.55, h=1.15)
for (tcx, tcy, r, adeg) in [(-19.2, 2.75, 1.9, 180), (-19.2, 8.45, 1.9, 180),
                            (-19.2, 10.55, 1.32, 180), (-19.2, 14.65, 1.32, 180),
                            (-1.2, -19.2, 1.75, 270), (5.2, -19.2, 1.75, 270),
                            (19.2, -3.35, 1.25, 0), (19.2, 1.35, 1.25, 0)]:
    tower_slit(tcx, tcy, r, math.radians(adeg), 4.25)

# ---- heraldic banners on walls / gates ----
heraldic_banner(-17.0, 9.4, 4.5, w=0.92, h=2.45, face="px", cloth="cloth_blue", emblem="gold", trim="gold", style="chevron")
heraldic_banner(-17.0, 15.8, 4.5, w=0.92, h=2.45, face="px", cloth="cloth_blue", emblem="gold", trim="gold", style="tower")
heraldic_banner(-11.2, INN, 4.35, w=1.0, h=2.3, face="ny", cloth="cloth_blue", emblem="gold", trim="gold", style="chevron")
heraldic_banner(-4.2, 8.55, 4.3, w=0.85, h=2.05, face="py", cloth="cloth_blue", emblem="gold", trim="gold", style="tower")
heraldic_banner(5.2, 8.55, 4.3, w=0.85, h=2.05, face="py", cloth="cloth_blue", emblem="gold", trim="gold", style="chevron")
heraldic_banner(-5.3, 7.85, 4.2, w=0.85, h=2.0, face="ny", cloth="cloth_blue", emblem="gold", trim="gold", style="cross")
heraldic_banner(6.4, 7.85, 4.2, w=0.85, h=2.0, face="ny", cloth="cloth_blue", emblem="gold", trim="gold", style="chevron")
heraldic_banner(8.9, -15.4, 4.45, w=0.85, h=2.1, face="ny", cloth="cloth_blue", emblem="gold", trim="gold", style="tower")

# ---- heraldic shields ----
shield_plaque(2.0, -19.4, 6.05, w=0.78, h=0.95, face="ny", cloth="cloth_red", emblem="gold", trim="gold", style="tower")
shield_plaque(20.15, -1.0, 6.0, w=0.6, h=0.76, face="px", cloth="cloth_red", emblem="gold", trim="gold", style="tower")

# ---- tower-top pennants (blue = CT / castle, red = T side) ----
pennant_specs = [(-OUT, OUT, 7.85, "cloth_blue", 2.6, 1.6), (OUT, OUT, 7.85, "cloth_blue", 2.6, 1.6),
                 (-OUT, -OUT, 7.85, "cloth_blue", 2.6, 1.6), (OUT, -OUT, 7.85, "cloth_blue", 2.6, 1.6),
                 (-19.2, 2.75, 8.85, "cloth_blue", 2.7, 1.65), (-19.2, 8.45, 8.85, "cloth_blue", 2.7, 1.65),
                 (-19.2, 10.55, 7.45, "cloth_blue", 2.2, 1.35), (-19.2, 14.65, 7.45, "cloth_blue", 2.2, 1.35),
                 (-1.2, -19.2, 8.35, "cloth_red", 2.6, 1.55), (5.2, -19.2, 8.35, "cloth_red", 2.6, 1.55),
                 (19.2, -3.35, 7.25, "cloth_red", 2.4, 1.45), (19.2, 1.35, 7.25, "cloth_red", 2.4, 1.45)]
for (px, py, zb, cloth, ph, pl) in pennant_specs:
    pennant(px, py, zb, pole_h=ph, length=pl, height=ph * 0.32, cloth=cloth,
            axis="y" if px > 18.8 and abs(py) < 4 else "x", direction=1.0, emblem="gold")

# ---- ivy on walls, towers, ruins & smithy ----
ivy_patch("nx", -OUT, 3.2, -1.5, 4.3, 1.9, seed=31)
ivy_patch("nx", -OUT, -6.6, -1.5, 3.4, 1.7, seed=32)
ivy_patch("nx", -OUT, -2.0, -1.5, 3.2, 1.5, seed=30)
ivy_patch("nx", -OUT, -14.2, -1.5, 2.8, 1.5, seed=33)
ivy_patch("ny", -10.6, -OUT, -1.5, 3.6, 2.0, seed=34)
ivy_patch("ny", 9.0, -OUT, -1.5, 3.0, 1.8, seed=35)
ivy_patch("ny", 15.4, -OUT, -1.5, 2.4, 1.3, seed=36)
ivy_patch("px", OUT, 7.4, -1.5, 3.6, 1.8, seed=37)
ivy_patch("px", OUT, 13.0, -1.5, 2.6, 1.5, seed=38)
ivy_patch("px", OUT, -8.4, -1.5, 2.6, 1.4, seed=39)
ivy_patch("ny", -1.2, INN, 0.25, 2.7, 1.8, seed=40)
ivy_patch("ny", 16.2, INN, 1.0, 2.6, 1.0, seed=41)
ivy_patch("px", -8.1, -15.0, 0.2, 3.3, 1.6, seed=42)
ivy_patch("py", -16.1, 0.4, 0.2, 3.0, 1.5, seed=43)
ivy_patch("px", 24.9, -5.8, 0.0, 2.7, 1.6, seed=44)
ivy_patch("nx", 17.0, 5.0, 0.2, 3.4, 1.6, seed=45)      # A courtyard east wall
ivy_patch("px", -8.1, 1.2, 0.2, 2.8, 1.5, seed=46)      # Middle west wall
ivy_patch("nx", 9.1, -1.0, 0.2, 3.0, 1.4, seed=47)      # Middle east wall
ivy_patch("ny", -15.9, INN, 0.2, 3.2, 1.4, seed=48)     # NW courtyard north wall corner
ivy_patch("py", -9.6, 0.4, 0.2, 2.8, 1.2, seed=49)      # B hall north wall (NW courtyard side)
ivy_tower(-OUT, OUT, 2.55, math.radians(100), math.radians(172), -1.5, 3.0, seed=51, count=52)
ivy_tower(-OUT, -OUT, 2.55, math.radians(188), math.radians(260), -1.5, 2.8, seed=52, count=44)
ivy_tower(OUT, -OUT, 2.55, math.radians(288), math.radians(352), -1.5, 2.6, seed=53, count=40)
ivy_tower(19.2, 1.35, 1.25, math.radians(-30), math.radians(60), -1.5, 2.2, seed=54, count=20)

# ---- ladders & rampart fence (all ground-level railings/chevaux removed) ----

ladder((-12.8, 16.15, 0.0), (-12.8, 16.97, 4.15), width=0.52, rungs=12)

# ---- braziers with warm light ----
brazier(-1.9, 17.48, z0=WALK_Z + 0.05, energy=58)
brazier(-7.4, 8.95, z0=0.0, energy=60)
brazier(8.15, 6.6, z0=0.0, energy=62)
brazier(14.35, 9.55, z0=0.0, energy=60)

# ---- rubble in the dry moat & fallen merlon stones ----
rubble_pile(-19.6, 0.2, z0=MOAT_FLOOR, s=1.0, seed=61, n=16)
rubble_pile(-8.0, -19.5, z0=MOAT_FLOOR, s=0.9, seed=62, n=14)
rubble_pile(19.6, 6.2, z0=MOAT_FLOOR, s=1.0, seed=63, n=15)
rubble_pile(2.0, 18.0, z0=WALK_Z + 0.06, s=0.32, seed=64, n=6)

# ---- ruined wall stubs on the outer banks ----
ruined_wall(-24.3, -22.3, -22.9, z0=0.0, thickness=0.65, max_h=1.7, seed=71)
ruined_wall(13.2, 16.2, 22.2, z0=0.0, thickness=0.65, max_h=2.2, seed=72)
ruined_wall(-17.8, -14.4, 22.6, z0=0.0, thickness=0.7, max_h=2.8, seed=78)
rubble_pile(-22.7, -23.0, z0=0.0, s=1.0, seed=73, n=16)
rubble_pile(14.8, 21.9, z0=0.0, s=0.9, seed=74, n=14)
rubble_pile(-21.2, -22.0, z0=0.0, s=0.6, seed=75, n=8)
rubble_pile(-16.1, 22.4, z0=0.0, s=1.05, seed=79, n=18)
ivy_patch("py", -23.2, -22.575, 0.1, 1.3, 1.1, seed=76)
ivy_patch("ny", 15.0, 21.875, 0.15, 1.6, 1.2, seed=77)
ivy_patch("ny", -16.0, 22.25, 0.2, 2.2, 1.5, seed=80)

# ---- boulders & hay ----
rock(-23.6, 7.5, 0.0, 0.8, seed=81)
rock(23.0, 16.6, 0.0, 0.9, seed=82)
rock(-13.5, 21.9, 0.0, 0.7, seed=83)
rock(18.6, 22.6, 0.0, 0.85, seed=84)
# Moat rocks moved onto the outer banks so they never seal a moat escape route.
rock(-23.8, -20.2, z0=0.0, s=0.8, seed=85)
rock(23.2, 14.6, z0=0.0, s=0.7, seed=86)
box((24.15, -9.72, 0.24), (1.05, 0.55, 0.48), "straw", rotz=0.08)
box((24.05, -9.66, 0.66), (0.86, 0.5, 0.4), "straw", rotz=-0.12)
col_bl(23.55, 24.7, -10.05, -9.4, 0.0, 0.9, "crate", "solid", "hay")

# ---------------------------------------------------------------------------
# 12. Trees, bushes, distant hills
# ---------------------------------------------------------------------------
log("foliage & backdrop")
box_b(-95, 95, -95, 95, -2.9, -2.06, "grass")
for (tx, ty, sc, sd, style) in [
        (-23.4, -1.2, 1.0, 1, "oak"), (-23.2, -13.5, 0.95, 2, "oak"),
        (-11.4, 23.5, 1.15, 3, "oak"), (8.5, 23.4, 1.0, 4, "oak"),
        (16.6, 23.2, 1.1, 5, "cypress"), (23.7, 9.5, 1.0, 6, "oak"),
        (23.8, 17.0, 1.1, 7, "cypress"), (13.6, -24.2, 0.9, 8, "oak"),
        (-19.5, -21.5, 0.9, 9, "oak"), (-24.1, 11.0, 0.8, 10, "cypress"),
        (23.9, 12.8, 0.85, 11, "cypress"), (23.9, -16.6, 0.85, 12, "cypress"),
        (-24.2, -6.4, 0.85, 13, "oak"), (-23.9, 9.6, 0.78, 14, "oak"),
        (-19.3, 23.3, 0.9, 15, "cypress"), (-24.55, 16.4, 0.8, 16, "cypress")]:
    tree(tx, ty, 0.0, sc, sd, style)
for (bx, by, bs, bsd) in [(-23.9, 3.4, 0.58, 1), (-22.8, -6.5, 0.8, 2), (6.5, 22.4, 0.9, 3),
                          (15.0, 22.0, 0.8, 4), (22.6, 13.0, 0.85, 5), (-10.5, 22.6, 0.8, 6),
                          (-21.6, 24.0, 0.9, 7), (20.5, -17.0, 0.7, 8), (-23.8, -3.0, 0.8, 9),
                          (23.6, 2.6, 0.7, 10), (-7.4, 23.8, 0.85, 11), (11.8, 23.6, 0.8, 12),
                          (-22.5, -22.2, 0.7, 13), (19.8, -16.8, 0.75, 14), (-24.2, 9.8, 0.75, 15),
                          (21.0, 22.4, 0.8, 16)]:
    bush(bx, by, 0.0, bs, seed=bsd)

# Tufts sprout in seams at wall feet, the broken parapets and cart wheels.
import random
rng = random.Random(314)
for cx,cy in [(-5.4,-3.13),(-7.88,-3.91),(6.25,1.92),(3.81,-4.52),
              (-4.83,2.74),(-2.9,7.61),(8.89,2.41),(-3.22,-7.58),(-15.33,7.0),
              (16.65,8.92),(13.3,22.63),(-17,22.1),(-9,-22.6),(6.5,-23.95),
              (-23.85,-10.45),(-22.52,4.35),(23.71,-9.36),(22.08,13.45)]:
    for i in range(rng.randint(6,16)):
        x,y = cx+rng.uniform(-.66,.66), cy+rng.uniform(-.14,.14)
        h = rng.uniform(.05,.205)
        for j in range(4):
            a = j*1.58+rng.random()
            u,v = .019*math.cos(a), .019*math.sin(a)
            bl_geo.emit("foliage_light" if j%3 else "foliage_dark",
                        [(x-u,y-v,.009),(x+u,y+v,.009),(x-v*4,y+u*4,h)])
# distant rolling hills beyond the map boundary (visual backdrop)
# Rolling hills stay fully outside the 50x50m playable footprint (|x|,|y| <= 25),
# so they never clip into map corners or block the sky/CT & T spawn views.
for (hx, hy, rx, ry, rz) in [(-48, 44, 20, 16, 7.0), (6, 64, 26, 18, 8.0), (52, 36, 18, 20, 7.5),
                              (-64, 0, 16, 26, 8.0), (64, -6, 16, 26, 7.5), (-48, -50, 20, 18, 7.0),
                              (28, -60, 22, 16, 7.0), (58, -44, 16, 16, 6.5)]:
    uv_sphere(hx, hy, -3.0, rx, ry, rz, "grass", segs=18, rings=10)

# ---------------------------------------------------------------------------
# 13. Build objects, lights, world, save
# ---------------------------------------------------------------------------
# Convert the plan once, before AO and export. Furniture keeps its authored
# dimensions (see bl_geo). Rendering, projectile boxes and circles share metres.
def metres(v):
    return round(v * PLAN, 5)

for acc in ACCS.values():
    acc.verts = [(x * PLAN, y * PLAN, z) for x, y, z in acc.verts]
for item in bl_geo.COLLIDERS + bl_geo.CIRCLES:
    for key in ("minX", "maxX", "minZ", "maxZ", "x", "z", "r"):
        if key in item:
            item[key] = metres(item[key])
for spec in LIGHTS:
    x, y, z = spec["loc"]
    spec["loc"] = (x * PLAN, y * PLAN, z)
log("building mesh objects")
coll, objs, tris = bl_geo.build_objects(mats)
if os.environ.get("DE_CASTLE_AO", "1") != "0":
    log("baking vertex AO")
    bl_geo.bake_vertex_ao(objs)
light_objs = bl_geo.add_lights(coll)
sun = bl_geo.setup_world_and_sun()
bl_geo.render_setup(samples=32)
log("objects=%d lights=%d tris=%d" % (len(objs), len(light_objs), tris))

# camera for preview renders
cam_data = bpy.data.cameras.new("DE_Cam")
cam_data.lens = 24
cam_obj = bpy.data.objects.new("DE_Cam", cam_data)
bpy.context.scene.collection.objects.link(cam_obj)
bpy.context.scene.camera = cam_obj
cam_obj.location = (-30, -30, 32)
cam_obj.rotation_euler = (math.radians(52), 0, math.radians(-45))

# layout metadata for later game integration
layout = {
    "name": "de-castle",
    "size": 50.0,
    "coordinateNote": "Blender X=east, Y=north; game x=x, z=-y, y=up",
    "spawns": {"ct": SPAWNS_CT, "t": SPAWNS_T},
    "bombsites": {"a": BOMBSITE_A, "b": BOMBSITE_B},
    "moat": {"outerEdge": BANK, "wallOuter": OUT, "floorZ": MOAT_FLOOR},
    "bridges": {"ctWest": {"x": [-21, -18.5], "y": [11.5, 13.7]},
                "mainGate": {"x": [-21, -18.5], "y": [4.35, 6.85]},
                "westPostern": {"x": [-21, -18.5], "y": [-10.2, -7.8]},
                "southGate": {"x": [0.4, 3.6], "y": [-21, -18.5]},
                "east": {"x": [18.5, 21], "y": [-2.3, 0.3]},
                "eastPostern": {"x": [18.5, 21], "y": [-10.1, -7.9]}},
    "rampart": {"z": WALK_Z, "y": [17.0, 19.65]},
}
layout["size"] = metres(MAP*2)
layout["spawns"] = {k: [list(map(metres, p)) for p in points] for k, points in layout["spawns"].items()}
layout["bombsites"] = {k: list(map(metres, v)) for k, v in layout["bombsites"].items()}
layout["moat"].update(outerEdge=metres(BANK), wallOuter=metres(OUT))
for bridge in layout["bridges"].values():
    for key in ("x", "y"):
        bridge[key] = list(map(metres, bridge[key]))
layout["rampart"]["y"] = list(map(metres, layout["rampart"]["y"]))
if os.getenv("DE_GLB_OUT") and bl_geo.MOBILE_GEO:
    ROOT = os.path.dirname(os.environ["DE_GLB_OUT"])
with open(os.path.join(ROOT, "layout.json"), "w") as f:
    json.dump(layout, f, indent=2)
# Overhead/header boxes only block bullets (never player XZ collision or clear-point checks).
ray_only_names = {"gatehouse_bridge_room", "east_gate_room", "tunnel_roof", "chimney"}
for col in bl_geo.COLLIDERS:
    if col["mode"] == "solid" and (col["name"].endswith("_header") or col["name"] in ray_only_names):
        col["mode"] = "ray"
with open(os.path.join(ROOT, "colliders.json"), "w") as f:
    json.dump(bl_geo.COLLIDERS, f, separators=(",", ":"))
with open(os.path.join(ROOT, "circles.json"), "w") as f:
    json.dump(bl_geo.CIRCLES, f, separators=(",", ":"))
print("COLLIDERS", len(bl_geo.COLLIDERS))

blend_path = os.path.join(ROOT, os.environ.get("DE_CASTLE_BLEND", "de_castle.blend"))
bpy.ops.wm.save_as_mainfile(filepath=blend_path)
log("saved blend -> " + blend_path)
print("BUILD_OK", json.dumps({"objects": len(objs), "lights": len(light_objs), "tris": tris}))
