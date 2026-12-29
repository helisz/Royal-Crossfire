import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MAPS, sanitizeConfig } from '../config';
import { World } from '../world/World';
import { ROYAL_ARENA_LADDERS } from '../world/royalArenaData';
import { ROYAL_ASSAULT_LADDERS, ROYAL_ASSAULT_SEAL_BOXES } from '../world/royalAssaultData';
import { findTouchingLadder } from '../world/triMeshCollider';

describe('Classic TDM maps: Royal Arena & Royal Assault', () => {
  it('registers both Royal Arena and Royal Assault as classic TDM maps', () => {
    const arena = MAPS.find((m) => m.id === 'royal-arena');
    const assault = MAPS.find((m) => m.id === 'royal-assault');
    expect(arena?.name).toBe('Royal Arena');
    expect(arena?.mode).toBe('tdm');
    expect(arena?.classic).toBe(true);
    expect(assault?.name).toBe('Royal Assault');
    expect(assault?.mode).toBe('tdm');
    expect(assault?.classic).toBe(true);
    expect(sanitizeConfig({ mapId: 'royal-arena' }).mapId).toBe('royal-arena');
    expect(sanitizeConfig({ mapId: 'royal-assault' }).mapId).toBe('royal-assault');
  });

  it('ships stylized GLB, lightmap, and illustrated WebP cover thumbnails for both maps', () => {
    const files = [
      'public/maps/royal_arena.glb',
      'public/maps/royal_arena_light.png',
      'public/maps/royal_assault.glb',
      'public/arenas/royal-arena.webp',
      'public/arenas/royal-assault.webp',
    ];
    for (const rel of files) {
      const full = resolve(process.cwd(), rel);
      expect(existsSync(full), `${rel} should exist`).toBe(true);
      expect(readFileSync(full).byteLength, `${rel} should be non-empty`).toBeGreaterThan(8_000);
    }
  });

  it('connects Blue and Red spawns across Royal Arena NavGrid and exposes 2 side-tower ladders', () => {
    const world = new World('royal-arena');
    expect(world.spawns.blue).toHaveLength(10);
    expect(world.spawns.red).toHaveLength(10);
    expect(world.getLadders()).toHaveLength(2);
    const b0 = world.spawns.blue[0];
    const r0 = world.spawns.red[0];
    const path = world.nav.findPath(b0.x, b0.z, r0.x, r0.z);
    expect(path && path.length > 4).toBe(true);

    const lad = findTouchingLadder(ROYAL_ARENA_LADDERS, -14.1, 1.0, -14.8);
    expect(lad).not.toBeNull();
    expect(lad?.maxY).toBeGreaterThan(6.0);
  });

  it('connects Street and Warehouse spawns on Royal Assault while sealing vents and Hostage Room', () => {
    const world = new World('royal-assault');
    expect(world.spawns.blue).toHaveLength(10);
    expect(world.spawns.red).toHaveLength(10);
    expect(world.getLadders()).toHaveLength(6);
    expect(ROYAL_ASSAULT_SEAL_BOXES.length).toBeGreaterThanOrEqual(4);

    // Street Blue spawn must pathfind smoothly into Warehouse Red spawn through opened doors.
    const b0 = world.spawns.blue[0];
    const r0 = world.spawns.red[0];
    const path = world.nav.findPath(b0.x, b0.z, r0.x, r0.z);
    expect(path).not.toBeNull();
    expect(path!.length).toBeGreaterThanOrEqual(2);

    // Exterior & catwalk ladders are climbable, while the old vent shaft (x=13, z=-26) has NO active ladder.
    expect(findTouchingLadder(ROYAL_ASSAULT_LADDERS, 25.4, 2.0, 11.0)).not.toBeNull();
    expect(findTouchingLadder(ROYAL_ASSAULT_LADDERS, 13.0, 4.0, -26.0)).toBeNull();

    // Sealed upper Hostage Room (x=2.8, y=4.0, z=-27.0) blocks both movement and raycasts.
    const hostageMove = world.collideMove(2.8, -27.0, 0.38, 3.8);
    expect(hostageMove.moved).toBe(true);
    const hostageRay = world.raycast(
      new THREE.Vector3(-2.0, 4.5, -27.0),
      new THREE.Vector3(1, 0, 0),
      15,
    );
    expect(hostageRay).not.toBeNull();
    expect(hostageRay!.point.x).toBeLessThan(1.0);

    // Sealed roof air duct (x=13.0, y=9.0, z=-22.5) blocks movement and raycasts.
    const ventMove = world.collideMove(13.0, -22.5, 0.38, 8.2);
    expect(ventMove.moved).toBe(true);
    const ventRay = world.raycast(
      new THREE.Vector3(13.0, 9.0, -18.0),
      new THREE.Vector3(0, 0, -1),
      15,
    );
    expect(ventRay).not.toBeNull();
    expect(ventRay!.point.z).toBeGreaterThan(-22.0);
  });

  it('matches desktop and mobile health/shield bars and unifies the ClassMenu back button style', () => {
    const hudTsx = readFileSync(resolve(process.cwd(), 'src/ui/Hud.tsx'), 'utf8');
    const classMenuTsx = readFileSync(resolve(process.cwd(), 'src/ui/ClassMenu.tsx'), 'utf8');
    const uiCss = readFileSync(resolve(process.cwd(), 'src/styles/ui-spec.css'), 'utf8');
    const castleCss = readFileSync(resolve(process.cwd(), 'src/styles/castle.css'), 'utf8');

    expect(hudTsx).toContain('className="hud-health-class"');
    expect(hudTsx).not.toMatch(/touchMode\s*&&\s*\(\s*<span className="hud-health-class">/);
    expect(uiCss).toMatch(
      /\.ui-layer \.hud-root \.hud-health \{[\s\S]*?left: calc\(var\(--safe-left\) \+ 12px\) !important;[\s\S]*?width: min\(140px, 18vw\) !important;[\s\S]*?align-items: flex-start !important;[\s\S]*?background: transparent !important;/,
    );
    expect(uiCss).toMatch(
      /\.app\.is-touch \.ui-layer \.hud-root \.hud-health \{[\s\S]*?left: calc\(var\(--safe-left\) \+ 12px\) !important;[\s\S]*?width: min\(140px, 18vw\) !important;[\s\S]*?align-items: flex-start !important;/,
    );
    expect(uiCss).toMatch(
      /\.app\.is-touch \.ui-layer \.hud-root \.hud-health \.hud-health-class \{[\s\S]*?text-align: left !important;[\s\S]*?font-family: var\(--font-display\) !important;/,
    );
    expect(castleCss).toContain('width: min(140px, 18vw) !important;');
    expect(classMenuTsx).toContain('className="ui-icon-btn ui-back armoury-back"');
    expect(classMenuTsx).toContain('<BackIcon size={20} />');
  });

  it('splits TDM maps into half-height Orchestration (4) and Classic (3) tabs in MainMenu', () => {
    const tdm = MAPS.filter((m) => m.mode === 'tdm');
    const orchestration = tdm.filter((m) => !m.classic);
    const classic = tdm.filter((m) => !!m.classic);
    expect(orchestration.map((m) => m.id)).toEqual([
      'de-castle',
      'ice-arena',
      'shipment',
      'italian-town',
    ]);
    expect(classic.map((m) => m.id)).toEqual(['de-dust2', 'royal-arena', 'royal-assault']);

    const menuTsx = readFileSync(resolve(process.cwd(), 'src/ui/MainMenu.tsx'), 'utf8');
    const castleCss = readFileSync(resolve(process.cwd(), 'src/styles/castle.css'), 'utf8');
    expect(menuTsx).toContain('className="atlas-tabs"');
    expect(menuTsx).toContain('Orchestration');
    expect(menuTsx).toContain('Classic');
    // Map list buttons must NOT show a CLASSIC badge after map names
    const listSection = menuTsx.slice(menuTsx.indexOf('className="atlas-list"'), menuTsx.indexOf('className="orders"'));
    expect(listSection).not.toContain('CLASSIC');
    expect(castleCss).toContain('.atlas-tabs button {');
    expect(castleCss).toContain('height: 28px;');
    expect(castleCss).toContain('height: 20px;');
  });

  it('ships pre-baked 3D GI vertex lighting in Dust II & repainted medieval Royal Assault, detailed Royal Arena props, and no Italian Town spawn rings', () => {
    const dust2Glb = readFileSync(resolve(process.cwd(), 'public/maps/de_dust2.glb'));
    const dust2JsonLen = dust2Glb.readUInt32LE(12);
    const dust2Json = dust2Glb.subarray(20, 20 + dust2JsonLen).toString('utf8');
    expect(dust2Json).toContain('"COLOR_0"');

    const assaultGlb = readFileSync(resolve(process.cwd(), 'public/maps/royal_assault.glb'));
    const assaultJsonLen = assaultGlb.readUInt32LE(12);
    const assaultJson = assaultGlb.subarray(20, 20 + assaultJsonLen).toString('utf8');
    expect(assaultJson).toContain('"COLOR_0"');
    expect(assaultJson).toContain('mat_ext_cobble_warm');
    expect(assaultJson).toContain('mat_ext_facade_limestone');
    expect(assaultJson).toContain('mat_wh_riveted_plate');
    expect(assaultJson).toContain('mat_wh_plinth_masonry');
    expect(assaultJson).toContain('mat_wh_gate_timber_iron');
    expect(assaultJson).toContain('mat_int_floor_flagstone');
    expect(assaultJson).toContain('mat_int_wall_plaster_dado');
    expect(assaultJson).toContain('mat_int_truss_iron');
    expect(assaultJson).toContain('mat_int_catwalk_grate');
    expect(assaultJson).toContain('mat_prop_crate_oak');
    expect(assaultJson).toContain('mat_prop_cargo_steam');

    const assaultTs = readFileSync(resolve(process.cwd(), 'src/game/world/buildRoyalAssault.ts'), 'utf8');
    expect(assaultTs).toContain('PointLight');
    expect(assaultTs).toContain('chandelierSpecs');
    expect(assaultTs).toContain('mat_prop_sandbag_linen');
    expect(assaultTs).toContain('mat_prop_banner_trim');

    const arenaTs = readFileSync(resolve(process.cwd(), 'src/game/world/buildRoyalArena.ts'), 'utf8');
    expect(arenaTs).toContain('addMerlon');
    expect(arenaTs).toContain('addGarland');
    expect(arenaTs).toContain('addHoopedBarrel');
    expect(arenaTs).toContain('addWagonWheel');

    const italianTs = readFileSync(resolve(process.cwd(), 'src/game/world/buildItalianTown.ts'), 'utf8');
    expect(italianTs).not.toContain('RingGeometry(0.42, 0.56, 16)');
  });
});
