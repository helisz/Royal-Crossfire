import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();
const read = (rel: string) => readFileSync(resolve(ROOT, rel), 'utf8');

function readGlbJson(rel: string): any {
  const buf = readFileSync(resolve(ROOT, rel));
  expect(buf.toString('ascii', 0, 4)).toBe('glTF');
  const jsonLength = buf.readUInt32LE(12);
  expect(buf.toString('ascii', 16, 20)).toBe('JSON');
  return JSON.parse(buf.subarray(20, 20 + jsonLength).toString('utf8'));
}

function readPngSize(rel: string): [number, number] {
  const buf = readFileSync(resolve(ROOT, rel));
  expect(buf.toString('ascii', 1, 4)).toBe('PNG');
  return [buf.readUInt32BE(16), buf.readUInt32BE(20)];
}

function stripCssComments(css: string) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

function expectNoBlurShadows(css: string, label: string) {
  const clean = stripCssComments(css);
  const decls = [...clean.matchAll(/(?:box-shadow|text-shadow)\s*:\s*([^;{}]+);/g)];
  for (const [, value] of decls) {
    for (const layer of value.split(/,(?![^(]*\))/)) {
      if (layer.includes('var(') && !/\d+px/.test(layer)) continue;
      const nums = [...layer.matchAll(/(-?\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
      if (nums.length >= 3) {
        expect(nums[2], `${label}: blurred shadow "${layer.trim()}"`).toBe(0);
      }
    }
  }
}

describe('Royal Crossfire locked UI palette & geometry spec', () => {
  const base = read('src/styles/base.css');
  const spec = read('src/styles/ui-spec.css');
  const fonts = read('src/styles/font-system.css');

  it('keeps the exact 8-token palette and maps legacy names to it', () => {
    const palette: Record<string, string> = {
      '--ink-line': '#2B241E',
      '--parchment-bg': '#EFE5CE',
      '--parchment-shade': '#D6BE96',
      '--brass-main': '#B89455',
      '--brass-dark': '#8C6C38',
      '--team-blue': '#3B608C',
      '--team-red': '#A63A32',
      '--slate-muted': '#6F7C88',
    };
    for (const [token, hex] of Object.entries(palette)) {
      expect(base).toMatch(new RegExp(`${token}\\s*:\\s*${hex}\\s*;`, 'i'));
    }
    expect(base).toMatch(/--ice-100\s*:\s*var\(--parchment-bg\)\s*;/);
    expect(base).toMatch(/--ink-outline\s*:\s*var\(--ink-line\)\s*;/);
    expect(base).toMatch(/--red\s*:\s*var\(--team-red\)\s*;/);
    expect(base).toMatch(/--blue\s*:\s*var\(--team-blue\)\s*;/);
  });

  it('locks CTA, secondary, icon, topbar, touch and typography sizes', () => {
    const tokens = [
      '--size-cta-h: clamp(44px, 6.8vh, 56px);',
      '--size-secondary-h: clamp(38px, 5.8vh, 48px);',
      '--size-icon: 44px;',
      '--size-topbar-h: clamp(44px, 7.5vh, 60px);',
      '--type-hero: clamp(1.75rem, 4.2vw, 3rem);',
      '--type-heading: clamp(1.125rem, 2.2vw, 1.5rem);',
      '--type-body: clamp(0.875rem, 1.6vw, 1rem);',
      '--type-button: clamp(0.8125rem, 1.5vw, 1rem);',
    ];
    for (const token of tokens) expect(base).toContain(token);
    expect(spec).toContain('--fire-size: clamp(86.4px, 16.8vw, 115.2px);');
    expect(spec).toContain('--btn-size: clamp(52px, 10vw, 68px);');
    expect(spec).toContain('--btn-gap: 10px;');
    for (const sel of ['.hud-plaque', '.slot-card', '.hud-btn-circle', '.hud-btn-fire', '.action-button']) {
      expect(spec).toContain(sel);
    }
  });

  it('never reintroduces neon colours, glass blur or blurred UI shadows', () => {
    const combined = stripCssComments(spec + '\n' + fonts);
    for (const neon of ['#00f0ff', '#e2ff00', '#ff2a85', '#0affff', '#ff00aa', '#f2fcff']) {
      expect(combined.toLowerCase()).not.toContain(neon);
    }
    for (const [, value] of combined.matchAll(/(?:-webkit-)?backdrop-filter\s*:\s*([^;{}]+);/g)) {
      expect(value.trim().toLowerCase().startsWith('none'), `backdrop-filter must be none (${value.trim()})`).toBe(true);
    }
    expectNoBlurShadows(spec, 'ui-spec.css');
    expectNoBlurShadows(fonts, 'font-system.css');
    // The only filter allowed on gun icons is none (artwork is authored in final colours).
    expect(read('src/styles/ui-spec.css')).not.toContain('brightness(0.32)');
    expect(read('src/styles/ink-ui.css')).not.toContain('brightness(0.32)');
  });

  it('ships model-based silhouette SVG + rendered PNG weapon icons for all 6 guns', () => {
    for (const weapon of ['pistol', 'smg', 'sniper', 'shotgun', 'lmg', 'rifle']) {
      const svgPath = `public/guns/${weapon}.svg`;
      const pngPath = `public/guns/${weapon}.png`;
      expect(existsSync(resolve(ROOT, svgPath)), `${svgPath} exists`).toBe(true);
      expect(existsSync(resolve(ROOT, pngPath)), `${pngPath} exists`).toBe(true);
      const svg = read(svgPath);
      expect(svg).toContain('#2B241E');
      expect(svg).toContain('<path');
      expect(svg).toMatch(/viewBox="[^"]+"/);
      expect(readPngSize(pngPath)).toEqual([1024, 512]);
      expect(readFileSync(resolve(ROOT, pngPath)).length).toBeGreaterThan(8000);
      const smallSvg = `public/guns/small/${weapon}.svg`;
      const smallPng = `public/guns/small/${weapon}.png`;
      expect(existsSync(resolve(ROOT, smallSvg))).toBe(true);
      expect(existsSync(resolve(ROOT, smallPng))).toBe(true);
      expect(readPngSize(smallPng)).toEqual([512, 256]);
    }
    expect(read('src/ui/icons.tsx')).toContain('small/');
  });

  it('keeps every GLB repainted with embedded WebP base-colour maps', () => {
    const expected: Record<string, string[]> = {
      'public/maps/de_castle.glb': ['T_DeCastle_StoneWall_BaseColor', 'T_DeCastle_Cobble_BaseColor', 'T_DeCastle_WoodPlanks_BaseColor', 'T_DeCastle_RoofShingles_BaseColor'],
      'public/maps/de_castle_mobile.glb': ['T_DeCastle_StoneWall_BaseColor', 'T_DeCastle_Cobble_BaseColor'],
      'src/assets/models/armor_castle.glb': ['T_Armor_BaseColor'],
      'src/assets/models/armor_castle_hi.glb': ['T_Armor_BaseColor'],
      'src/assets/models/weapons/pistol_castle.glb': ['T_Pistol_BaseColor'],
      'src/assets/models/weapons/smg_castle.glb': ['T_Rattler_BaseColor'],
      'src/assets/models/weapons/sniper_castle.glb': ['T_Sniper_BaseColor'],
      'src/assets/models/weapons/shotgun_castle.glb': ['T_Shotgun_BaseColor'],
      'src/assets/models/weapons/lmg_castle.glb': ['T_Lmg_BaseColor'],
      'src/assets/models/weapons/rifle_castle.glb': ['T_Rifle_BaseColor'],
    };
    for (const [rel, names] of Object.entries(expected)) {
      const gltf = readGlbJson(rel);
      const images = (gltf.images ?? []).filter((img: any) => names.includes(img.name));
      expect(images.map((img: any) => img.name).sort(), rel).toEqual([...names].sort());
      for (const img of images) expect(img.mimeType, `${rel}:${img.name}`).toBe('image/webp');
      // normal/ORM maps are stripped from runtime GLBs and textures no longer reference them.
      for (const img of gltf.images ?? []) {
        const name = String(img.name ?? '').toLowerCase();
        expect(name, `${rel} stale map ${img.name}`).not.toMatch(/normal|orm/);
      }
      for (const mat of gltf.materials ?? []) {
        expect(mat.normalTexture, `${rel} normalTexture`).toBeUndefined();
        expect(mat.occlusionTexture, `${rel} occlusionTexture`).toBeUndefined();
        expect(mat.pbrMetallicRoughness?.metallicRoughnessTexture, `${rel} ORM texture`).toBeUndefined();
      }
    }
    expect(readFileSync(resolve(ROOT, 'public/maps/de_castle_mobile.glb')).length).toBeLessThan(
      readFileSync(resolve(ROOT, 'public/maps/de_castle.glb')).length * 0.85,
    );
    expect(existsSync(resolve(ROOT, 'scripts/repaint-textures.py'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'scripts/finalize-glb-textures.py'))).toBe(true);
    const script = read('scripts/repaint-textures.py');
    expect(script).toContain('def repaint_glb');
    expect(script).toContain('class Preset');
    expect(script).toContain('repaint_armor');
    expect(script).toContain('repaint_smg');
  });

  it('uses the cluster-based ink-line cloud sky and keeps ShaderMaterial skies visible', () => {
    const world = read('src/game/world/World.ts');
    expect(world).toContain('cloudCluster(');
    expect(world).toContain('cloudInk');
    expect(world).toContain('lowSky');
    expect(world).toContain("sky.name = 'sky'");
    expect(read('src/game/world/buildItalianTown.ts')).toContain('cloudCluster(');
    expect(read('src/game/Game.ts')).toContain("this.touchMode || this.gfx.tier === 'low'");
    const batch = read('src/game/meshBatch.ts');
    expect(batch).toContain('isShaderMaterial');
    expect(batch).toMatch(/ShaderMaterial[\s\S]{0,220}continue/);
  });

  it('documents the art/UI/Android pipeline and matches the committed APK checksum', () => {
    const readme = read('README.md');
    expect(readme).toContain('scripts/repaint-textures.py');
    expect(readme).toContain('finalize-glb-textures.py');
    expect(readme).toContain('texture-pipeline.md');
    expect(readme).toContain('public/guns');
    expect(readme).toContain('ui-audit');
    expect(existsSync(resolve(ROOT, 'docs/texture-pipeline.md'))).toBe(true);
    const apk = resolve(ROOT, 'capacitor/royal-crossfire-android.apk');
    const sha = resolve(ROOT, 'capacitor/royal-crossfire-android.apk.sha256');
    expect(existsSync(apk)).toBe(true);
    expect(existsSync(sha)).toBe(true);
    const digest = createHash('sha256').update(readFileSync(apk)).digest('hex');
    expect(readFileSync(sha, 'utf8').trim().startsWith(digest)).toBe(true);
  });

  it('keeps the review UI/FX fixes wired in source', () => {
    const css = read('src/styles/ui-spec.css');
    const app = read('src/App.tsx');
    const effects = read('src/game/effects.ts');
    const model = read('src/game/characterModel.ts');
    expect(css).toContain('background: var(--team-red) !important;');
    expect(css).toMatch(/\.class-select-tab:not\(\.is-active\):hover[\s\S]{0,200}background: var\(--ink-line\) !important/);
    expect(css).toMatch(/\.toggle\.is-on::before[\s\S]{0,140}background: var\(--brass-dark\) !important/);
    expect(css).toMatch(/\.death-title[\s\S]{0,180}color: var\(--parchment-bg\) !important/);
    expect(app).toContain("phase === 'ended' && !classMenu && !snapshot.zombieResult && snapshot.result");
    expect(effects).toContain('spawnComicCallout');
    expect(effects).toContain('COMIC_WORDS');
    expect(effects).toContain('KA-BOOM!');
    expect(model).not.toContain('heraldicBanner');
    expect(read('src/game/world/buildItalianTown.ts')).toContain("ochre: '#ddb882'");
    // top/overlay titles: borderless logo-font headings, no underlines
    expect(css).toMatch(/\.ui-layer \.ui-mode-chip[\s\S]{0,260}font-family: var\(--font-display\) !important/);
    expect(css).toMatch(/\.ui-layer \.ui-page-title::after[\s\S]{0,80}display: none !important/);
    expect(css).toMatch(/\.ui-layer \.ui-topbar[\s\S]{0,140}border-bottom: 0 !important/);
    expect(css).toMatch(/\.ui-layer \.ui-modal-head[\s\S]{0,140}border-bottom: 0 !important/);
    // muzzle flash: hand-drawn comic sprite, brief, no lingering embers/smoke/heat
    const flash = read('src/game/muzzleFlash.js');
    expect(flash).toContain('getComicFlashTexture');
    expect(flash).not.toContain('AdditiveBlending');
    expect(flash).not.toContain('spawnEffects');
    expect(read('src/game/__tests__/muzzleFlash.test.ts')).toContain("0.045");
    // FOV 45..105, 120 removed, 45 preset added
    expect(read('src/game/config.ts')).toContain('fov: clamp(Math.round(num(raw.fov, DEFAULT_SETTINGS.fov) / 5) * 5, 45, 105)');
    expect(read('src/ui/SettingsFields.tsx')).toContain('const fovPresets = [45, 60, 75, 90, 105];');
    expect(read('src/ui/SettingsFields.tsx')).not.toContain('fovPresets = [60, 75, 90, 105, 120]');
    // pistol viewmodel 30% smaller + further forward + smaller ADS
    expect(read('src/game/viewmodel.ts')).toContain('hip: { pos: [0.171, -0.152, -0.68], rot: [0.02, 0.168, 0.03], scale: 0.826 }');
    // all hip poses bias the rear stock left while preserving the crosshair convergence point
    const vmHip = read('src/game/viewmodel.ts');
    expect(vmHip).toContain('hip: { pos: [0.166, -0.095, -0.52], rot: [0.02, 0.228, 0.04], scale: 1.04 }');
    expect(vmHip).toContain('hip: { pos: [0.18, -0.17, -0.66], rot: [0.02, 0.194, 0.03], scale: 1.0 }');
    expect(vmHip).toContain('hip: { pos: [0.18, -0.15, -0.6], rot: [0.02, 0.194, 0.03], scale: 1.05 }');
    expect(vmHip).toContain('hip: { pos: [0.18, -0.16, -0.68], rot: [0.02, 0.194, 0.03], scale: 0.98 }');
    expect(vmHip).toContain('hip: { pos: [0.176, -0.2, -0.72], rot: [0.02, 0.177, 0.03], scale: 1.0 }');
    // bots hold the weapon raised/aiming at all times (not low-ready)
    expect(read('src/game/bot.ts')).toContain('aiming: true,');
    expect(read('src/game/viewmodel.ts')).toContain('adsScale: 0.9');
    // sniper auto bolt-cycle after firing + sound
    const vm = read('src/game/viewmodel.ts');
    expect(vm).toContain('SNIPER_BOLT_CYCLE');
    expect(vm).toContain('w.boltTimer = SNIPER_BOLT_DURATION');
    expect(vm).toContain('w.parts.bolt.rotation.z += lift * SNIPER_BOLT_LIFT');
    expect(read('src/game/Game.ts')).toContain('setSniperBoltHandler');
    expect(read('src/game/audio.ts')).toContain('weaponBolt()');
    // medieval-steampunk sound bank: convolution reverb, distinct weapon specs, casing drops, explosive split
    const audio = read('src/game/audio.ts');
    expect(audio).toContain('function reverbBus(');
    expect(audio).toContain('function makeReverbImpulse(');
    expect(audio).toContain('casing_pistol');
    expect(audio).toContain('casing_smg');
    expect(audio).toContain('casing_shotgun');
    expect(audio).toContain('casing_lmg');
    expect(audio).toContain('casing_sniper');
    expect(audio).toContain('scheduleCasingDrop');
    expect(audio).toMatch(/weapon_pistol:[\s\S]*?duration: 0\.72/);
    expect(audio).toMatch(/weapon_shotgun:[\s\S]*?duration: 1\.25/);
    expect(audio).toMatch(/weapon_sniper:[\s\S]*?duration: 1\.8/);
    expect(audio).toMatch(/explosion:[\s\S]*?duration: 1\.9/);
    expect(audio).toMatch(/flashbang:[\s\S]*?duration: 1\.15/);
    // scene contrast lift + weapon sun-angle lighting/reflection/shadow
    const postfx = read('src/game/postfx.ts');
    const stylized = read('src/game/stylized.ts');
    const vmSun = read('src/game/viewmodel.ts');
    expect(postfx).toContain('uContrast');
    expect(postfx).toContain('col = max(vec3(0.0), (col - 0.18) * uContrast + 0.18);');
    expect(stylized).toContain('WEAPON_SUN_UNIFORMS');
    expect(stylized).toContain('sunlit = false');
    expect(stylized).toContain('sunSpec');
    expect(stylized).toContain('sunShade');
    expect(stylized).toContain('outgoingLight *= sunShade');
    expect(stylized).not.toContain('outgoingLight += skyReflect');
    expect(stylized).toContain('groundShade');
    expect(vmSun).toContain('updateViewSunLighting');
    expect(vmSun).toContain("'spooky-house': [-18, 26, -20]");
    expect(vmSun).toContain('finishWeapon(group, true)');
    expect(vmSun).not.toContain('sunlit: true');
    // aim-down-sights enemy silhouette highlight removed for all weapons
    const gameSrc = read('src/game/Game.ts');
    expect(gameSrc).not.toContain('updateHoloSightHighlight');
    expect(gameSrc).not.toContain('holoOutline');
    expect(gameSrc).not.toContain('holoHighlight');
    expect(read('src/game/bot.ts')).not.toContain('HoloHighlight');
    // heavier gait and -10% player/bot walk speeds
    const cfgSrc = read('src/game/config.ts');
    const charSrc = read('src/game/characterModel.ts');
    expect(cfgSrc).toContain('export const PLAYER_WALK_SPEED = 4.68;');
    expect(cfgSrc).toContain('export const BOT_WALK_SPEED = 3.825;');
    expect(charSrc).toContain('castle ? plateStride(speedMs, stance.strideScale) : 1.42 * stance.strideScale;');
    expect(charSrc).toContain('turnStepPhase = (turnStepPhase + dt * (4.2 + 4.0 * turnBlend))');
    expect(charSrc).toContain('castle ? 0.071 + load * 0.036 : 0.062 + 0.016 * Math.cos(phase * 2)');
    const gameGait = read('src/game/Game.ts');
    expect(gameGait).toContain('this.bobPhase += dt * (wantsSprint ? 12.4 : 7.9)');
    expect(gameGait).toContain('const stride = wantsSprint ? 2.65 : 2.1;');
    expect(read('src/game/viewmodel.ts')).toContain('0.021 * walkBob + 0.056 * sprintBob');
    // BF1-style kill feedback: smaller skull/text, horizontal independent skull row, cumulative streak score
    const hud = read('src/ui/Hud.tsx');
    const hudCss = read('src/styles/hud.css');
    expect(hud).toContain('kill-skull-row');
    expect(hud).toContain('KILL_SKULL_DISPLAY_MS');
    expect(hud).toContain('setKillSkulls');
    expect(hudCss).toContain('width: 42px;');
    expect(hudCss).toContain('killSkullPop');
    expect(read('src/styles/font-system.css')).toContain('font-size: clamp(15px, 1.8vw, 20px) !important;');
    expect(read('src/game/Game.ts')).toContain('applyKillToStreak');
    // compact top scoreboard, tighter side gaps and raised shield score numbers
    const uiCss = read('src/styles/ui-spec.css');
    expect(uiCss).toContain('width: min(404px, calc(var(--ui-vw, 100vw) - var(--safe-left) - var(--safe-right) - 238px)) !important;');
    expect(uiCss).toContain('justify-content: center !important;\n  gap: 8px !important;');
    expect(uiCss).toContain('transform: translateY(-3px);');
    // pistol ADS lowered so slide top meets reticle; LMG ADS stays lower-right/closer and converges
    const vmCfg = read('src/game/viewmodel.ts');
    expect(vmCfg).toContain('ads: { pos: [0.006, -0.072, -0.74], rot: [0.01, 0.0, 0.0] }');
    expect(vmCfg).toContain('ads: { pos: [0.165, -0.172, -0.58], rot: [0.09, 0.16, 0.02] }');
    expect(vmCfg).toContain('adsScale: 1.04,');
    // Touch HUD: top-left minimap, bottom-left FPS, narrower kill feed, radial half-size orbit buttons
    const hudSrc = read('src/ui/Hud.tsx');
    expect(hudSrc).toContain('{!zombieRun && <Minimap mapId={snapshot.mapId} blips={snapshot.radar} />}');
    expect(uiCss).toContain('.app.is-touch .ui-layer .hud-root .hud-minimap {');
    expect(uiCss).toContain('bottom: calc(var(--safe-bottom) + 8px) !important;');
    expect(uiCss).toContain('--sat-size: max(66px, calc(var(--aim-size) * 0.625));');
    expect(uiCss).toContain('--fire-size: clamp(86.4px, 16.8vw, 115.2px);');
    expect(uiCss).toContain('background-image: none !important;');
    expect(uiCss).toContain('.ui-layer .touch-controls .touch-btn::before,');
    expect(read('src/styles/ink.css')).not.toContain('linear-gradient(180deg, #9bb7e6');
    expect(uiCss).toContain('--sat-gap: 2px;');
    expect(uiCss).toContain('width: 24px !important;');
    // reference 4-button cluster: AIM bottom-right, JUMP above, RELOAD upper-left, FIRE lower-left
    expect(uiCss).toContain('width: calc(var(--aim-size) * 1.33 + var(--sat-size) / 2) !important;');
    expect(uiCss).toContain('height: calc(var(--aim-size) * 1.37 + var(--sat-size) / 2) !important;');
    expect(uiCss).toContain('right: calc(var(--aim-size) * 1.20 - var(--sat-size) / 2) !important;');
    expect(uiCss).toContain('bottom: calc(var(--aim-size) * 0.32 - var(--sat-size) / 2) !important;');
    expect(uiCss).toContain('bottom: calc(var(--aim-size) * 1.06 - var(--sat-size) / 2) !important;');
    // every action button keeps icon + caption; labels slightly enlarged
    expect(read('src/ui/TouchControls.tsx')).toContain('<CrosshairIcon size={22} />');
    expect(read('src/ui/TouchControls.tsx')).toContain('touch-btn-label touch-btn-label--fire');
    expect(uiCss).toContain('font-size: clamp(0.5rem, 1.05vw, 0.625rem) !important;');
    expect(uiCss).toContain('font-size: clamp(0.5625rem, 1.15vw, 0.6875rem) !important;');
    expect(read('src/game/touchLayout.ts')).toContain("return Math.max(66, touchAimSize(width) * 0.625);");
    // pause/death CHANGE CLASS is parchment, death buttons share width, RESPAWN NOW is taller
    expect(uiCss).toContain('.ui-layer .hud-root .death-overlay .death-actions .death-class-btn,');
    expect(uiCss).toContain('height: 44px !important;');
    expect(uiCss).toContain('height: 56px !important;');
    expect(uiCss).toContain('.ui-layer .ui-pause-panel .ui-pause-class-btn,');
    // cape pitches upward/back slightly at rest so its hem stays clear of legs/tabard
    expect(read('src/game/characterModel.ts')).toContain('// Slight upward/backward rest bias keeps the hem clear of the legs and tabard.');
    expect(read('src/game/characterModel.ts')).toContain('-0.13 -');
    // class-select backgrounds: preloaded/decoded art in assault→support→recon order, lightweight crossfade
    const classMenu = read('src/ui/ClassMenu.tsx');
    const bgModule = read('src/ui/classBackgrounds.ts');
    // simplified class menu: no tab taglines, header tagline or weapon blurb descriptions
    expect(classMenu).not.toContain('class-select-class-tagline');
    expect(classMenu).not.toContain('<em>{def.tagline}</em>');
    expect(classMenu).not.toContain('cs-weapon-blurb');
    expect(classMenu).toContain("import { CLASS_BACKGROUNDS } from './classBackgrounds';");
    expect(classMenu).toContain('<img');
    expect(classMenu).toContain('className={\'class-select-bg-img\'');
    expect(bgModule).toContain('export function preloadClassBackgrounds');
    expect(bgModule).toContain('assault: assaultBg,');
    expect(bgModule).toContain('support: supportBg,');
    expect(bgModule).toContain('recon: reconBg,');
    expect(read('src/main.tsx')).toContain('preloadClassBackgrounds()');
    expect(read('src/App.tsx')).toContain('preloadClassBackgrounds(),');
    // provided Recon class-select artwork (1344x756 same as assault/support)
    expect(bgModule).toContain("import reconBg from '../assets/characters/class_recon.webp?url';");
    expect(uiCss).toContain('filter: none !important;\n  mix-blend-mode: normal !important;');
    expect(uiCss).toContain('transition: opacity 0.16s linear !important;');
    // muffled weapons, crisper casings + distinct countdown/end bugle calls
    const audioSrc = read('src/game/audio.ts');
    expect(audioSrc).toContain('lowpass: 2250, lowShelf: 5');
    expect(audioSrc).toContain('lowpass: 1500, lowShelf: 8');
    expect(audioSrc).toContain('bugle_countdown: {');
    expect(audioSrc).toContain('bugle_end: {');
    expect(audioSrc).toContain('function bugleNote(');
    expect(audioSrc).toContain('bugleCountdown(): void');
    expect(audioSrc).toContain('this.bugleEnd(victory);');
    expect(read('src/game/Game.ts')).toContain('this.audio.bugleCountdown();');
    // UI scale: unzoomed title backdrop, scale-aware effective viewport units, scrollable title/modal
    expect(read('src/App.tsx')).toContain('<div className="title-backdrop" aria-hidden="true" />');
    expect(uiCss).toContain('--ui-vh: calc(100dvh / var(--ui-scale, 1));');
    // mobile combat UI defaults to 20% smaller while menus stay at normal scale
    expect(read('src/App.tsx')).toContain('touchBattleUiActive ? 0.8 : 1');
    expect(read('src/App.tsx')).toContain('const touchBattleUiActive =');
    // shorter + taller health bar: ammo-plaque ink/brass frame, dark ink empty track
    expect(uiCss).toContain('width: 136px !important;');
    expect(uiCss).toContain('height: 22px !important;');
    expect(uiCss).toContain('height: 14px !important;');
    expect(uiCss).toContain('min-width: 152px !important;');
    expect(uiCss).toContain('width: min(280px, 36vw) !important;');
    expect(uiCss).toContain('height: 23px !important;');
    expect(uiCss).toContain('height: 16px !important;');
    expect(uiCss).toContain('padding: 2px !important;');
    expect(uiCss).toContain('background: var(--ink-line) !important;');
    expect(uiCss).toContain('inset 0 0 0 1px var(--brass-main),');
    // weapons: cloned per-instance materials + multiplicative sunlit toon shading (no white washout)
    const weaponStylizedSrc = read('src/game/stylized.ts');
    expect(weaponStylizedSrc).not.toContain('outgoingLight += skyReflect');
    expect(weaponStylizedSrc).not.toContain('sunSpec * 1.05');
    expect(weaponStylizedSrc).toContain('outgoingLight *= sunShade');
    expect(read('src/game/weaponGlbModels.ts')).toContain('cloneMeshMaterials(scene);');
    expect(read('src/game/weaponGlbModels.ts')).not.toContain('mat.color.multiplyScalar(darken);');
    // M1 Regent: touch-only hold-to-fire, en-bloc clip ping on last round, all-class primary + bots
    const gameCombat = read('src/game/Game.ts');
    expect(gameCombat).toContain('const touchHoldToFire = def.mode === \'auto\' || def.id === \'rifle\';');
    expect(gameCombat).toContain('if (lastRifleRound) this.audio.clipPing();');
    expect(gameCombat).toContain('pickTdmPrimary()');
    expect(read('src/game/audio.ts')).toContain("rifle_ping");
    expect(read('src/game/audio.ts')).toContain('clipPing(spatial?: Spatial): void');
    // hard-surface realism profile shared by all six weapons
    const smgLibSrc = read('blender/smg/smg_lib.py');
    expect(smgLibSrc).toContain('BEVEL_SEGMENTS');
    expect(smgLibSrc).toContain('LOFT_X_N_SCALE');
    expect(smgLibSrc).toContain('SHARP_MAX');
    expect(read('scripts/finalize-glb-textures.py')).toContain('"rifle"');
    expect(read('src/ui/ClassMenu.tsx')).toContain('TDM_PRIMARY_WEAPONS.map');
    expect(uiCss).toContain('.app:has(.ui-menu--title) .title-backdrop');
    expect(uiCss).toContain('overflow-y: auto !important;\n  overflow-x: hidden !important;');
    expect(uiCss).toContain('max-height: calc(var(--ui-vh, 100dvh) - var(--safe-top) - var(--safe-bottom) - 16px) !important;');
    expect(uiCss).toContain('width: clamp(44px, min(18.9vmin, calc(var(--ui-vh) * 0.25)), 173px) !important;');
    // HMG hides the HUD crosshair when zoomed on every map (including de-castle)
    const hmgHudSrc = read('src/ui/Hud.tsx');
    expect(hmgHudSrc).toContain('const adsOpticWeapon =\n    player.weaponId === \'lmg\' ||');
    expect(hmgHudSrc).toContain("(player.weaponId === 'smg' || player.weaponId === 'pistol' || player.weaponId === 'shotgun')");
    // TDM dynamic respawns: fixed team pads only for the opening spawn; COD-style scorer afterwards
    expect(gameSrc).toContain('const playerSpawn = this.pickFreeSpawn(cfg.playerTeam, this.player.id);');
    expect(gameSrc).toContain('const spawn = this.pickFreeSpawn(team, id);');
    expect(gameSrc).toContain('this.pickTdmRespawn(this.player.team, this.player.id)');
    expect(gameSrc).toContain('this.pickTdmRespawn(bot.team, bot.id)');
    expect(gameSrc).toContain('hasLineOfSight: (enemy, candidate) => this.tdmSpawnVisibleTo(enemy, candidate)');
    expect(read('src/game/tdmSpawn.ts')).toContain('export function chooseTdmSpawn');
    // 3-2-1 countdown: red numeral, parchment title-font meta label
    expect(uiCss).toContain('.ui-layer .deploy-intro-meta {\n  color: var(--parchment-bg) !important;\n  font-family: var(--font-display) !important;');
    expect(uiCss).toContain('.ui-layer .deploy-intro-count {\n  color: var(--team-red) !important;');
    // background music: intro outside battle (no restart except main menu), battle in matches at half volume in overlays
    const musicSrc = read('src/game/music.ts');
    expect(musicSrc).toContain("from '../assets/audio/intro.mp3?url'");
    expect(musicSrc).toContain("from '../assets/audio/battle.mp3?url'");
    expect(musicSrc).toContain('export function planMusicState');
    expect(existsSync(resolve(ROOT, 'src/assets/audio/intro.mp3'))).toBe(true);
    expect(existsSync(resolve(ROOT, 'src/assets/audio/battle.mp3'))).toBe(true);
    const appMusicSrc = read('src/App.tsx');
    expect(appMusicSrc).toContain('musicEngine.sync(');
    expect(appMusicSrc).toContain('musicEngine.unlock();');
    expect(appMusicSrc).toContain('temporaryBattleUi');
    // bot pathfinding hardening: reachable goal planning, random fallback, unreachable-target & stuck recovery
    const botSrc = read('src/game/bot.ts');
    expect(botSrc).toContain('private recoverFromStuck(now: number): void');
    expect(botSrc).toContain('this.chaseBlockedUntil = now + 1.4');
    expect(botSrc).toContain('Global movement watchdog');
    expect(botSrc).toContain('planPathTo(cand.x, cand.z, now)');
    expect(read('src/game/nav.ts')).toContain('randomPoint(rng: () => number = Math.random)');
    // brighter castle foliage source + repaint ramp (edge trees were near-black)
    expect(read('blender/de_castle/gen_textures.py')).toContain('gen_foliage("foliage", base=(0.165, 0.285, 0.105)');
    expect(read('scripts/repaint-textures.py')).toContain('FOLIAGE = [(0.0, "#2B4226")');
  });
});
