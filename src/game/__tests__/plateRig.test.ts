import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { createBotRig } from '../characterModel';

describe('castle armour rig', () => {
  it.each(['pistol', 'smg', 'shotgun', 'lmg', 'sniper', 'rifle'] as const)('keeps boots apart and aim steady with %s', (id) => {
    const rig = createBotRig('blue', id, false, false, true);
    const left = new Vector3();
    const right = new Vector3();
    const barrel = new Vector3();
    let closest = Infinity;
    let worstPitch = 0;
    for (const [forwardRatio, strafeRatio] of [[1,0],[0,1],[0,-1],[-1,0]]) {
      for (let frame = 0; frame < 60; ++frame) {
        rig.update(1 / 60, { speedRatio: 1, speed: 3.825, forwardRatio, strafeRatio, aiming: true });
        rig.footL.getWorldPosition(left);
        rig.footR.getWorldPosition(right);
        closest = Math.min(closest, right.x - left.x);
        rig.gun.getWorldDirection(barrel);
        if (frame > 30) worstPitch = Math.max(worstPitch, Math.abs(barrel.y));
      }
    }
    expect(closest).toBeGreaterThan(0.12);
    expect(worstPitch).toBeLessThan(0.05);
  });
});
