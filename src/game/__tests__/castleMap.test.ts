import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  CASTLE_BLUE_SPAWNS,
  CASTLE_HALF,
  CASTLE_MINIMAP,
  CASTLE_RED_SPAWNS,
  CASTLE_TEAM_SPAWNS,
  castleBotGoalRect,
  castlePath,
  CASTLE_NAV_CELL,
  castleClearOfTowerCircles,
  castleGroundHeightAt,
  castleNavExtraBlocked,
  resolveCastleTowerCircles,
} from '../world/castleData';
import { CASTLE_COLLIDERS, CASTLE_TOWER_CIRCLES } from '../world/castleColliders';
import { NavGrid } from '../nav';
import { World } from '../world/World';
import { MAPS } from '../config';
import { PLAYER_RADIUS } from '../config';

function buildCastleNav(): NavGrid {
  const blockers = CASTLE_COLLIDERS.filter((c) => c.mode === 'solid' && c.minY < 2.0 && c.name !== 'north_wall' && c.name !== 'garden_landing').map(
    (c) =>
      new THREE.Box3(
        new THREE.Vector3(c.minX, c.minY, c.minZ),
        new THREE.Vector3(c.maxX, c.maxY, c.maxZ),
      ),
  );
  return new NavGrid({
    blockers,
    groundHeight: castleGroundHeightAt,
    extraBlocked: castleNavExtraBlocked,
    bounds: { xMin: -32.3, zMin: -32.3, xMax: 32.3, zMax: 32.3, cell: CASTLE_NAV_CELL },
  });
}

describe('DE Castle map data', () => {
  it('registers Castle Defense as the first TDM map (65x65m)', () => {
    const tdm = MAPS.filter((m) => m.mode === 'tdm');
    expect(tdm).toHaveLength(7);
    const castle = MAPS.find((m) => m.id === 'de-castle');
    expect(castle).toBeDefined();
    expect(castle?.mode).toBe('tdm');
    expect(castle?.size).toBe('65×65m');
    expect(tdm[0].id).toBe('de-castle');
  });

  it('exports a non-trivial collider layer', () => {
    expect(CASTLE_COLLIDERS.length).toBeGreaterThan(250);
    const names = new Set(CASTLE_COLLIDERS.map((c) => c.name));
    for (const key of ['north_wall', 'west_wall', 'east_wall', 'south_wall', 'b_hall_east', 'divider_east', 'a_platform', 'well', 'tunnel_west_wall']) {
      expect(names.has(key)).toBe(true);
    }
    expect(CASTLE_COLLIDERS.every((c) => c.minX <= c.maxX && c.minY <= c.maxY && c.minZ <= c.maxZ)).toBe(true);
    // Indoor B-hall wooden barricade removed; central courtyard pool added.
    expect(names.has('b_barricade')).toBe(false);
    expect(names.has('courtyard_pool')).toBe(true);
    // All ground-level railings / chevaux-de-frise removed; only the high rampart fence remains.
    expect(names.has('cheval')).toBe(false);
    expect(CASTLE_COLLIDERS.some((c) => c.name === 'fence' && c.minY < 2)).toBe(false);
    expect(CASTLE_COLLIDERS.filter((c) => c.name === 'fence').every((c) => c.minY >= 4.6)).toBe(true);
    // B-hall pillars/pilasters block movement; A basin uses a round collider; ruins have segmented colliders.
    expect(names.has('pillar')).toBe(true);
    expect(names.has('b_hall_pilaster')).toBe(true);
    expect(CASTLE_COLLIDERS.filter((c) => c.name === 'b_hall_pilaster')).toHaveLength(6);
    expect(CASTLE_COLLIDERS.filter((c) => c.name === 'pillar').every((c) => c.mode === 'ray')).toBe(true);
    expect(names.has('a_basin')).toBe(true);
    expect(CASTLE_COLLIDERS.find((c) => c.name === 'a_basin')?.mode).toBe('ray');
    expect(CASTLE_COLLIDERS.filter((c) => c.name === 'ruin').length).toBeGreaterThan(3);
    // Round barrels and boulders use smooth circular blockers (ray boxes remain for bullets).
    expect(CASTLE_COLLIDERS.filter((c) => c.name === 'barrel').every((c) => c.mode === 'ray')).toBe(true);
    expect(CASTLE_COLLIDERS.filter((c) => c.name === 'rock').every((c) => c.mode === 'ray')).toBe(true);
    expect(CASTLE_TOWER_CIRCLES.filter((c) => c.name === 'barrel').length).toBeGreaterThan(20);
    expect(CASTLE_TOWER_CIRCLES.filter((c) => c.name === 'rock').length).toBeGreaterThan(10);
  });

  it('returns expected walkable heights (moat, bridges, ramps, rampart, stairs, A platform)', () => {
    // Ground & interiors
    expect(castleGroundHeightAt(-29.12, -24.96)).toBe(0);
    expect(castleGroundHeightAt(-16.77, 11.7)).toBe(0);
    expect(castleGroundHeightAt(20.41, 0)).toBe(0);
    // Dry moat floor (remaining open moat sections)
    expect(castleGroundHeightAt(-25.675, 15.6)).toBeCloseTo(-1.7, 5);
    expect(castleGroundHeightAt(25.675, 16.9)).toBeCloseTo(-1.7, 5);
    expect(castleGroundHeightAt(0, 25.675)).toBeCloseTo(-1.7, 5);
    // Bridges over the moat
    expect(castleGroundHeightAt(-25.675, -16.38)).toBe(0); // CT bridge
    expect(castleGroundHeightAt(-25.675, -7.28)).toBe(0); // open main gate
    expect(castleGroundHeightAt(-25.675, 11.7)).toBe(0); // B-hall west postern bridge
    expect(castleGroundHeightAt(2.6, 25.675)).toBe(0); // south gatehouse bridge
    expect(castleGroundHeightAt(25.675, 1.3)).toBe(0); // east wooden bridge
    expect(castleGroundHeightAt(25.675, 11.7)).toBe(0); // T-side east postern bridge
    // Filled embankment beside CT gate (formerly trapped moat pockets)
    expect(castleGroundHeightAt(-25.675, -20.15)).toBe(0);
    expect(castleGroundHeightAt(-25.675, -11.7)).toBe(0);
    // Rubble ramps from 0 (bank) to -1.7 (moat floor)
    expect(castleGroundHeightAt(-15.34, 27.3)).toBeCloseTo(0, 5);
    expect(castleGroundHeightAt(-15.34, 24.05)).toBeCloseTo(-1.7, 5);
    expect(castleGroundHeightAt(-27.3, 18.2)).toBeCloseTo(0, 5);
    expect(castleGroundHeightAt(-24.05, 18.2)).toBeCloseTo(-1.7, 5);
    expect(castleGroundHeightAt(27.3, -15.6)).toBeCloseTo(0, 5);
    expect(castleGroundHeightAt(24.05, -15.6)).toBeCloseTo(-1.7, 5);
    expect(castleGroundHeightAt(14.3, 27.3)).toBeCloseTo(0, 5);
    expect(castleGroundHeightAt(14.3, 24.05)).toBeCloseTo(-1.7, 5);
    expect(castleGroundHeightAt(27.3, 8.45)).toBeCloseTo(0, 5);
    expect(castleGroundHeightAt(24.05, 8.45)).toBeCloseTo(-1.7, 5);
    // North rampart walkway and stairs
    expect(castleGroundHeightAt(0, -23.075)).toBeCloseTo(4.6, 5);
    expect(castleGroundHeightAt(-5.85, -13)).toBeCloseTo(0, 5);
    expect(castleGroundHeightAt(-5.85, -22.1)).toBeCloseTo(4.6, 5);
    expect(castleGroundHeightAt(7.15, -17.55)).toBeCloseTo(2.302, 2);
    // A-site raised platform & two steps
    expect(castleGroundHeightAt(20.15, -19.5)).toBeCloseTo(0.95, 5);
    expect(castleGroundHeightAt(20.15, -16.445)).toBeCloseTo(0.62, 5);
    expect(castleGroundHeightAt(20.15, -16.055)).toBeCloseTo(0.3, 5);
    expect(castleGroundHeightAt(20.15, -15.47)).toBe(0);
  });

  it('keeps spawns clear of solids for both teams', () => {
    expect(CASTLE_BLUE_SPAWNS).toHaveLength(10);
    expect(CASTLE_RED_SPAWNS).toHaveLength(10);
    expect(CASTLE_TEAM_SPAWNS.blue).toBe(CASTLE_BLUE_SPAWNS);
    for (const spawn of [...CASTLE_BLUE_SPAWNS, ...CASTLE_RED_SPAWNS]) {
      expect(Math.abs(spawn.x)).toBeLessThan(CASTLE_HALF);
      expect(Math.abs(spawn.z)).toBeLessThan(CASTLE_HALF);
      expect(castleGroundHeightAt(spawn.x, spawn.z)).toBe(0);
      for (const c of CASTLE_COLLIDERS) {
        if (c.mode !== 'solid') continue;
        const dx = Math.max(c.minX - spawn.x, 0, spawn.x - c.maxX);
        const dz = Math.max(c.minZ - spawn.z, 0, spawn.z - c.maxZ);
        expect(Math.hypot(dx, dz)).toBeGreaterThanOrEqual(PLAYER_RADIUS + 0.14);
      }
      expect(castleClearOfTowerCircles(spawn.x, spawn.z, PLAYER_RADIUS + 0.14)).toBe(true);
    }
  });

  it('uses round tower collision so the CT terrace -> bridge diagonal stays open', () => {
    expect(CASTLE_TOWER_CIRCLES.filter((c) => c.name === 'tower')).toHaveLength(12);
    expect(CASTLE_TOWER_CIRCLES.filter((c) => c.name === 'pillar')).toHaveLength(6);
    expect(CASTLE_TOWER_CIRCLES.filter((c) => c.name === 'a_basin')).toHaveLength(1);
    // Pillars are solid round obstacles for players/bots.
    for (const p of CASTLE_TOWER_CIRCLES.filter((c) => c.name === 'pillar')) {
      expect(castleClearOfTowerCircles(p.x + 0.1, p.z, 0.38, 0)).toBe(false);
      const pushed = resolveCastleTowerCircles(p.x, p.z, 0.38, 0);
      expect(Math.hypot(pushed.x - p.x, pushed.z - p.z)).toBeCloseTo(p.r + 0.38, 4);
    }
    // Central courtyard pool is part of the circular collision layer and blocks movement/nav.
    expect(CASTLE_TOWER_CIRCLES.some((c) => c.name === 'pool')).toBe(true);
    expect(castleClearOfTowerCircles(0.65, -0.325, 0.38)).toBe(false);
    expect(castleClearOfTowerCircles(6.5, -6.5, 0.38)).toBe(true);
    const pool = CASTLE_TOWER_CIRCLES.find((c) => c.name === 'pool');
    expect(pool).toBeDefined();
    // Pool outer diameter 6.5m plus a rim clearance in the 22.36m Middle courtyard width.
    expect((pool?.r ?? 0) * 2).toBeCloseTo(6.656, 2);
    // The old square approximation corner blocked this point (~0.24m from the box corner).
    expect(castleClearOfTowerCircles(-27.69, -21.476, 0.42)).toBe(true);
    // Real tower surface still blocks and pushes the player out.
    expect(castleClearOfTowerCircles(-26.78, -24.05, 0.38)).toBe(false);
    const pushed = resolveCastleTowerCircles(-26.78, -24.05, 0.38);
    expect(Math.hypot(pushed.x + 24.05, pushed.z + 24.05)).toBeGreaterThanOrEqual(3.354 + 0.38 - 1e-6);
    // Tower colliders are ray-only boxes, so bullets still hit while player XZ collision uses circles.
    const towerBoxes = CASTLE_COLLIDERS.filter((c) => c.name === 'tower');
    expect(towerBoxes.every((c) => c.mode === 'ray')).toBe(true);
  });

  it('builds bot paths from both spawns to all lanes and does not path through the moat', () => {
    const nav = buildCastleNav();
    expect(nav.getWalkableCount()).toBeGreaterThan(400);
    const ct = CASTLE_BLUE_SPAWNS[0];
    const t = CASTLE_RED_SPAWNS[0];
    const targets: Array<[number, number]> = [
      [-16.64, 11.05], // B hall
      [3.9, -14.3], // Well courtyard
      [16.9, -10.4], // A courtyard
      [15.6, 10.4], // East lane
      [6.5, -6.5], // Middle (clear of central pool)
    ];
    for (const [tx, tz] of targets) {
      const fromCt = nav.findPath(ct.x, ct.z, tx, tz, 20000);
      const fromT = nav.findPath(t.x, t.z, tx, tz, 20000);
      expect(fromCt, `CT -> ${tx},${tz}`).not.toBeNull();
      expect(fromT, `T -> ${tx},${tz}`).not.toBeNull();
    }
    // The moat remains excluded while stairs and wall walks are connected
    expect(castleNavExtraBlocked(-25.675, 15.6)).toBe(true);
    expect(castleNavExtraBlocked(0, -23.075)).toBe(false);
    expect(castleNavExtraBlocked(-5.85, -18.2)).toBe(false);
    // Every bot goal rect has at least one reachable nav point for both teams/lanes
    for (const team of ['blue', 'red'] as const) {
      for (const lane of ['west', 'mid', 'east'] as const) {
        for (const sniper of [false, true]) {
          const rect = castleBotGoalRect(team, lane, sniper);
          const p = nav.randomPointInRect(rect.minX, rect.maxX, rect.minZ, rect.maxZ, () => 0.42);
          expect(p, `${team}/${lane}/${sniper}`).not.toBeNull();
          if (p) expect(Math.abs(castleGroundHeightAt(p.x, p.z))).toBeLessThan(0.6);
        }
      }
    }
  });

  it('breaks high sightlines at the monument but keeps shots clear to either side', () => {
    const world = new World('de-castle');
    try {
      const ray = (x: number, y: number) =>
        world.raycast(new THREE.Vector3(x, y, 4), new THREE.Vector3(0, 0, -1), 8);
      expect(ray(.65, 2.5)?.distance).toBeLessThan(4);
      expect(ray(.65, 1.5)).toBeNull();
      for (const x of [-1.55, 2.85]) expect(ray(x, 2.5)).toBeNull();
      const inside = CASTLE_COLLIDERS.filter(c => c.name === 'crate' &&
        Math.abs(c.minX) < 24.05 && Math.abs(c.minZ) < 24.05);
      expect(inside).toHaveLength(16);
    } finally { world.dispose(); }
  });

  it('keeps gates under the galleries open and routes both teams upstairs and back', () => {
    const world = new World('de-castle');
    try {
      for (const z of [-16.38, -7.28]) {
        expect(world.groundHeight(-20.2, z, 0)).toBe(0);
        expect(world.groundHeight(-20.2, z, 4.6)).toBe(4.6);
        expect(world.collideMove(-20.2, z, PLAYER_RADIUS, 0).moved).toBe(false);
      }
      for (const team of ['blue','red'] as const) {
        const start = { ...world.spawns[team][0], y: 0 };
        for (const x of [-20.2,20.2]) {
          const goal = { x, y: 4.6, z: -7 };
          for (const [a,b] of [[start,goal],[goal,start]]) {
            const path = castlePath(world.nav,a,b);
            expect(path, JSON.stringify([a,b])).not.toBeNull();
            let pos = a;
            for (const next of path!) {
              const n = Math.ceil(Math.hypot(next.x-pos.x,next.z-pos.z)/.12);
              const old = pos;
              for (let i=1;i<=n;i++) {
                const px = old.x+(next.x-old.x)*i/n, pz = old.z+(next.z-old.z)*i/n;
                const y = world.groundHeight(px,pz,pos.y);
                expect(Math.abs(y-pos.y)).toBeLessThan(.36);
                const resolved = world.collideMove(px,pz,.38,pos.y);
                expect(Math.hypot(px-resolved.x,pz-resolved.z), JSON.stringify({px,pz,y,path})).toBeLessThan(.12);
                pos = {x:px,z:pz,y};
              }
            }
            expect(pos.y).toBeCloseTo(b.y);
          }
        }
      }
    } finally { world.dispose(); }
  });

  it('exposes a minimap outline covering the moat, walls, towers, bridges and zones', () => {
    expect(CASTLE_MINIMAP.half).toBe(32.5);
    expect(CASTLE_MINIMAP.moat.length).toBe(3);
    expect(CASTLE_MINIMAP.bridges.length).toBe(6);
    expect(CASTLE_MINIMAP.walls.length).toBeGreaterThan(15);
    expect(CASTLE_MINIMAP.towers.length).toBe(12);
    expect(CASTLE_MINIMAP.zones.length).toBeGreaterThanOrEqual(9);
    expect(CASTLE_MINIMAP.circles).toHaveLength(3);
  });

  it('spawn facing lanes let a player hold forward ~20m without hitting a wall or falling in the moat', () => {
    const world = new World('de-castle');
    try {
      for (const team of ['blue', 'red'] as const) {
        for (const spawn of world.spawns[team]) {
          const yaw = world.spawnFacingYaw(team, spawn);
          const fx = -Math.sin(yaw);
          const fz = -Math.cos(yaw);
          let x = spawn.x;
          let z = spawn.z;
          const steps = team === 'blue' ? 195 : 234;
          for (let i = 0; i < steps; i++) {
            const next = world.collideMove(x + fx * 0.1, z + fz * 0.1, PLAYER_RADIUS, 0);
            x = next.x;
            z = next.z;
            // Never step off into the dry moat during the initial run along the terrace.
            expect(castleGroundHeightAt(x, z)).toBeGreaterThanOrEqual(0);
          }
          if (team === 'blue') expect(z).toBeGreaterThan(-12.35);
          else expect(z).toBeLessThan(14.3);
        }
      }
    } finally {
      world.dispose();
    }
  });

  it('World("de-castle") exposes collision, raycast, ground height and spawn helpers', () => {
    const world = new World('de-castle');
    try {
      expect(world.spawns.blue).toHaveLength(10);
      expect(world.spawns.red).toHaveLength(10);
      expect(world.groundHeight(0, -23.075)).toBeCloseTo(4.6, 5);
      expect(world.groundHeight(-25.675, 15.6)).toBeCloseTo(-1.7, 5);
      expect(world.groundHeight(-25.675, 11.7)).toBe(0);
      expect(world.groundHeight(25.675, 11.7)).toBe(0);
      expect(world.groundHeight(20.15, -19.5)).toBeCloseTo(0.95, 5);
      expect(world.isPointClear(-29.12, -24.96, PLAYER_RADIUS + 0.14)).toBe(true);
      expect(world.isPointClear(-33.02, 0, PLAYER_RADIUS)).toBe(false);

      // Ground-level player cannot walk into the north bound wall, but a rampart player can walk its top.
      const blocked = world.collideMove(-16.9, -22.425, 0.38, 0);
      expect(blocked.z).toBeGreaterThan(-21.8);
      const onRampart = world.collideMove(0, -23.075, 0.38, 4.6);
      expect(onRampart.z).toBeCloseTo(-23.075, 5);

      // Open CT gate lets a shot/body pass; the east divider wall at y=1.5 blocks a shot.
      const origin = new THREE.Vector3(-19.5, 1.5, -16.38);
      const westHit = world.raycast(origin, new THREE.Vector3(-1, 0, 0), 40);
      expect(westHit).not.toBeNull();
      expect(westHit!.point.x).toBeLessThan(-31);
      const midHit = world.raycast(new THREE.Vector3(0, 1.5, 0), new THREE.Vector3(1, 0, 0), 40);
      expect(midHit).not.toBeNull();
      expect(midHit!.distance).toBeCloseTo(11.83, 1);
      expect(midHit!.kind).toBe('wall');

      // Spawn facing & bot lanes are defined for the new map
      expect(Number.isFinite(world.spawnFacingYaw('blue', world.spawns.blue[0]))).toBe(true);
      const rect = world.pickBotGoalRect('blue', 'west', false);
      expect(rect.minX).toBeLessThan(rect.maxX);
    } finally {
      world.dispose();
    }
  });
});
