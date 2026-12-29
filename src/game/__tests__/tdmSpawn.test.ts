import { describe, expect, it } from 'vitest';
import {
  chooseTdmSpawn,
  scoreTdmSpawnCandidate,
  TDM_SPAWN_MIN_SEPARATION,
  type RecentTdmSpawn,
  type TdmSpawnActor,
  type TdmSpawnCandidate,
} from '../tdmSpawn';

const cand = (x: number, z: number, openness = 0.5): TdmSpawnCandidate => ({
  x,
  z,
  y: 0,
  openness,
});
const actor = (
  id: string,
  team: 'blue' | 'red',
  x: number,
  z: number,
  yaw = 0,
): TdmSpawnActor => ({ id, team, x, z, y: 0, yaw });
const fixedRng = () => 0.5;

describe('TDM dynamic respawn selection', () => {
  it('does NOT prefer clustering next to teammates over a more open quiet area', () => {
    const mate = actor('m1', 'blue', 0, 0);
    const nearMate = cand(0, 4, 0.55);
    const openQuiet = cand(28, 28, 0.95);
    const chosen = chooseTdmSpawn({
      candidates: [nearMate, openQuiet],
      team: 'blue',
      excludeId: 'p1',
      actors: [mate],
      time: 20,
      recent: [],
      rng: fixedRng,
    });
    expect(chosen).toEqual(openQuiet);
  });

  it('strongly avoids spawning near or in line of sight of living enemies', () => {
    const mate = actor('m1', 'blue', -18, -18);
    const enemy = actor('e1', 'red', 8, 8, Math.PI);
    const nearEnemy = cand(10, 8, 0.95);
    const safeSpot = cand(-16, -14, 0.8);
    const chosen = chooseTdmSpawn({
      candidates: [nearEnemy, safeSpot],
      team: 'blue',
      excludeId: 'p1',
      actors: [mate, enemy],
      time: 25,
      recent: [],
      hasLineOfSight: () => true,
      rng: fixedRng,
    });
    expect(chosen).toEqual(safeSpot);
  });

  it('penalises an enemy line of sight even at longer range when the enemy is facing the spot', () => {
    const visible = cand(0, 0, 0.8);
    const hidden = cand(0, 6, 0.8);
    const enemyAimed = actor('e1', 'red', 0, 22, 0); // forward = (0,-1), facing both spots
    const scoreVisible = scoreTdmSpawnCandidate(
      visible,
      'blue',
      'p1',
      [enemyAimed],
      10,
      [],
      (_enemy, c) => c.x === visible.x && c.z === visible.z,
    );
    const scoreHidden = scoreTdmSpawnCandidate(
      hidden,
      'blue',
      'p1',
      [enemyAimed],
      10,
      [],
      (_enemy, c) => c.x === visible.x && c.z === visible.z,
    );
    expect(scoreHidden).toBeGreaterThan(scoreVisible);

    const chosen = chooseTdmSpawn({
      candidates: [visible, hidden],
      team: 'blue',
      excludeId: 'p1',
      actors: [enemyAimed],
      time: 10,
      recent: [],
      hasLineOfSight: (_enemy, c) => c.x === visible.x && c.z === visible.z,
      rng: fixedRng,
    });
    expect(chosen).toEqual(hidden);
  });

  it('prefers open space when enemy distances are equal', () => {
    const open = cand(0, 5, 1);
    const cramped = cand(0, -5, 0.05);
    const chosen = chooseTdmSpawn({
      candidates: [cramped, open],
      team: 'blue',
      excludeId: 'p1',
      actors: [],
      time: 15,
      recent: [],
      rng: fixedRng,
    });
    expect(chosen).toEqual(open);
  });

  it('never picks a candidate occupied by a living combatant', () => {
    const mate = actor('m1', 'blue', 0, 0);
    const occupied = cand(0, 0, 1);
    const free = cand(10, 10, 0.4);
    const chosen = chooseTdmSpawn({
      candidates: [occupied, free],
      team: 'blue',
      excludeId: 'p1',
      actors: [mate],
      time: 15,
      recent: [],
      rng: fixedRng,
    });
    expect(chosen).toEqual(free);
    expect(Math.hypot(chosen!.x - mate.x, chosen!.z - mate.z)).toBeGreaterThanOrEqual(
      TDM_SPAWN_MIN_SEPARATION,
    );
  });

  it('avoids reusing a spawn point that was just used', () => {
    const recentSpot = cand(0, 5, 0.8);
    const freshSpot = cand(0, -5, 0.8);
    const recent: RecentTdmSpawn[] = [{ x: recentSpot.x, z: recentSpot.z, at: 10 }];
    const chosen = chooseTdmSpawn({
      candidates: [recentSpot, freshSpot],
      team: 'blue',
      excludeId: 'p1',
      actors: [],
      time: 11,
      recent,
      rng: fixedRng,
    });
    expect(chosen).toEqual(freshSpot);
  });

  it('still picks an open safe spot when the player is the last teammate alive', () => {
    const enemy = actor('e1', 'red', 0, 0);
    const dangerous = cand(3, 0, 0.8);
    const safe = cand(20, 20, 0.9);
    const chosen = chooseTdmSpawn({
      candidates: [dangerous, safe],
      team: 'blue',
      excludeId: 'p1',
      actors: [enemy],
      time: 30,
      recent: [],
      hasLineOfSight: () => true,
      rng: fixedRng,
    });
    expect(chosen).toEqual(safe);
  });

  it('returns null only when there are no candidates', () => {
    expect(
      chooseTdmSpawn({
        candidates: [],
        team: 'blue',
        excludeId: 'p1',
        actors: [],
        time: 0,
        recent: [],
      }),
    ).toBeNull();
  });

  it('picks open non-combat area away from enemy on large maps even when a teammate is close to the enemy', () => {
    const candidates: TdmSpawnCandidate[] = [];
    for (let x = -38; x <= 38; x += 4) {
      for (let z = -38; z <= 38; z += 4) {
        candidates.push(cand(x, z, 0.85));
      }
    }
    const mateNearFight = actor('m1', 'blue', 2, 0);
    const enemy = actor('e1', 'red', 10, 0);
    const chosen = chooseTdmSpawn({
      candidates,
      team: 'blue',
      excludeId: 'p1',
      actors: [mateNearFight, enemy],
      time: 40,
      recent: [],
      hasLineOfSight: () => false,
      rng: fixedRng,
    });
    expect(chosen).not.toBeNull();
    // Should spawn cleanly away from the fight (distance from enemy > 20m)
    expect(Math.hypot(chosen!.x - enemy.x, chosen!.z - enemy.z)).toBeGreaterThan(20);
  });

  it('avoids active firefight hotspots recorded in recentCombat', () => {
    const quietSpot = cand(-12, 0, 0.85);
    const combatSpot = cand(12, 0, 0.85);
    const chosen = chooseTdmSpawn({
      candidates: [combatSpot, quietSpot],
      team: 'blue',
      excludeId: 'p1',
      actors: [],
      time: 50,
      recent: [],
      recentCombat: [{ x: 12, z: 1, at: 48 }],
      rng: fixedRng,
    });
    expect(chosen).toEqual(quietSpot);
  });
});
