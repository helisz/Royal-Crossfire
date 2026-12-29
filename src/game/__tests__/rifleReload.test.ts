import { describe, expect, it } from 'vitest';
import { Group, Object3D } from 'three';
import { WEAPONS } from '../config';
import { getWeaponGripSpec } from '../fpGrips';
import { animateRifle, fitRifleAction, riflePose } from '../rifleReload';

describe('M1 top loading', () => {
  it('guides the clip straight down while rolled, then clears the glove before closing', () => {
    expect(WEAPONS.rifle.reloadTime).toBe(2.2);
    expect(WEAPONS.rifle.magSize).toBe(8);
    expect(getWeaponGripSpec('rifle').reload.kind).toBe('enBloc');
    const aligned = riflePose(.525);
    let previous = aligned.y;
    for (let i=53; i<=67; i++) {
      const pose = riflePose(i/100);
      expect(pose.x).toBeCloseTo(0);
      expect(pose.z).toBe(aligned.z);
      expect(pose.y).toBeLessThanOrEqual(previous);
      expect(pose.roll).toBe(1);
      expect(pose.open).toBe(1);
      previous = pose.y;
    }
    expect(previous).toBeLessThan(.03);
    expect(riflePose(.75).clear).toBe(1);
    expect(riflePose(.8).open).toBe(0);
    expect(riflePose(1).reach).toBe(0);
    expect(riflePose(1).roll).toBe(0);
  });

  it.each([true, false])('ejects once only on empty and resets on interruption (empty=%s)', empty => {
    const gun = new Group(), bolt = new Object3D();
    gun.add(bolt);
    const action = fitRifleAction(gun, bolt);
    let pops = 0;
    for (let i=0; i<=100; i++) {
      const wasVisible = action.empty.visible;
      bolt.position.z = 0;
      animateRifle(action, bolt, i/100, empty);
      if (!wasVisible && action.empty.visible) pops++;
      if (i === 53) expect(action.fresh.visible).toBe(true);
      if (i >= 67) expect(action.fresh.visible).toBe(false);
    }
    expect(pops).toBe(empty ? 1 : 0);
    expect(bolt.position.z).toBe(0);
    animateRifle(action, bolt, .52, empty);
    bolt.position.z = 0;
    animateRifle(action, bolt, 0, empty);
    expect(action.empty.visible || action.fresh.visible).toBe(false);
    expect(bolt.position.z).toBe(0);
  });
});
