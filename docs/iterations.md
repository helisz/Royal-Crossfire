# Royal Crossfire — Iteration Plan & Delivery Status

Delivery followed the agreed order: **make it run → make it fun → make it look right → make it stable → make it mobile and shareable**. Each phase produced a runnable increment. This document records what was delivered and the verification status through **v1.1**.

| Phase | Scope | Status |
|---|---|---|
| 0 — Scaffold & UI shell | Vite/React/TS/three setup, docs, app shell, state bridge, main menu shell | ✅ Done |
| 1 — First-person movement & greybox map | Pointer lock, WASD/look/jump/sprint, collision, ramps, greybox arena, pause | ✅ Done |
| 2 — Weapons & feel | Three weapons, firing, switch, reload, recoil, bloom, scope, viewmodels, hit feedback, sounds | ✅ Done |
| 3 — Bot AI & full match loop | A*, bot state machines, difficulty, respawn, score/timer, feed, scoreboard, results, squad setup | ✅ Done |
| 4 — Cartoon art & map polish | Procedural world art, snow troopers, animations, gore, viewmodels, scope, UI styling, VFX | ✅ Done |
| 5 — Complete UX, performance & delivery (v1.0) | Menus, pre-game settings, persistence, results, QA, README, production build | ✅ Done |
| 6 — Touch, weapons & presentation update (v1.1) | Mobile joystick/buttons/fullscreen, SMG default + auto-switch, ADS, CS2 reloads, FOV presets, 3 s countdown, no-background loadout HUD, GitHub Pages | ✅ Done |

## Phase 0 — Foundation

- Created project scaffold, TypeScript/Vite configuration, docs and source layout.
- Defined shared types, weapon/difficulty data, initial snapshots and the external React store.
- Built the English menu shell, settings controls and design system.
- **Exit evidence:** project builds; menu and canvas render.

## Phase 1 — First-person movement and arena

- Pointer lock capture/release, explicit Esc pause, resume flow, pointer-lock error handling.
- WASD movement with acceleration/damping, sprint, jump, gravity, step-up allowance, collision pushing and arena bounds.
- Head-bob, landing kick, FOV change while sprinting, death camera.
- Final arena layout blockout: spawn pockets, ramps, plateau and ice bastion, left/right lanes, cover and spawn pads. Collision boxes are shared with the nav build.
- **Exit evidence:** automated headless checks for movement, collision stops, mouse look, ramp climb, jump and pause/resume; nav tests cover spawn connectivity and ramp access.

## Phase 2 — Weapons, hit model and sound

- Data-driven pistol/SMG/sniper; semi-auto, full-auto and bolt-action modes; unlimited reserve ammo; reloads and swaps.
- Head-sphere/body-box hits, world ray blocking against cover/plateau/ramps, damage, headshot multipliers, death handling.
- Recoil and bloom, movement/jump spread, scoped spread, scope FOV/look sensitivity, crosshair spread synced to cone.
- First-person weapon models with gloved arms, outlines, idle/bob/sway/recoil/sprint/switch animation, muzzle flashes.
- Procedural WebAudio for gunshots, bolt/reload clicks, footsteps, hit markers, kills, damage, ambience and match jingles.
- **Exit evidence:** controls QA confirms ammo decrement, auto-burst, reload, switch, scoping; combat QA confirms headshot and body hits and kill feed.

## Phase 3 — Bots and the match loop

- Walkable nav grid (0.8 m cells) over the real collision + height data, A* with diagonals, step checks, corner-cut prevention and string pulling.
- Bot roles and weapon mixes with capped sniper counts; lanes; advance goals, target memory, chase, strafing, hold positions, bursts/timed fire, reloads, reaction and accuracy by difficulty, distance-scaled accuracy.
- Scoring, 3 s respawns, kill feed, scoreboard rows, first blood, timer warnings, score/time end conditions, stats and MVP.
- Pre-deploy squad sizes, presets, difficulty, kill and time limits; 1v1/3v3/5v5/10v10 verified.
- **Exit evidence:** 1v1, 5v5 and 10v10 browser sessions; natural bot-only 5v5 matches run to the kill limit; kill-limit and time-expiry endings both observed; player headshot kill, player death overlay and respawn verified.

## Phase 4 — Art pass and gore

- Snowy toon arena: textured snow, icy plateau/paths, ramps with readable treads, central bastion, crates, snowbanks with ice inlays, crystal pillars, cliff walls with snow caps, banners, spawn pads, pines, mountains, snow and lighting/tonemapping pass.
- Procedural snow-trooper rigs with walk swing, bob, outlines and death fall; corpses stay until respawn.
- Particle system (instanced), tracers, impact puffs, blood bursts/chunks, blood pools, flash sprites.
- SVG screen blood splats + damage flash + low-health vignette; headshot and kill popups; death overlay copy and animation.
- UI pass: menu, panels, tabs, settings, HUD panels, score pill, kill feed, hitmarkers, scope, death, pause, results and responsive styles.
- **Exit evidence:** screenshots in `docs/screenshots/`; gore and live gore-off toggling verified.

## Phase 5 — Complete experience, performance, delivery (v1.0)

- English copy throughout; pre-game and in-pause settings; persistence; results stats.
- QA scripts (headless Chrome) for controls, combat, gore, pause, results, 1v1, 10v10, pointer-lock failure and production preview.
- Performance: DPR cap 1.5, instanced particles, one toon gradient texture, static scene geometry; measured headless FPS ~60 (5v5) and ~55 (10v10) at 1440×900.
- README, requirements and this delivery document; curated screenshots.
- **Exit evidence:** `npm test` 13/13, `npm run build` passes, production preview smoke passes, dev server running at `http://127.0.0.1:5173/`.

## Phase 6 — Post-v1 update (v1.1)

User feedback after v1.0 drove one combined iteration:

### 6A — Mobile touch adaptation
- Added `nipplejs@1.0.4`; `InputManager` now merges keyboard/mouse with virtual movement axes, virtual sprint, look-drag deltas, virtual mouse buttons and virtual key presses.
- `Game.setTouchMode()` bypasses pointer lock for touch: deploy does not request capture; resume works without capture; pointer-lock handlers are guarded; visibility loss auto-pauses. Touch detection uses `(pointer: coarse)` / hover-less touch and supports `?touch=1` / `?touch=0` overrides.
- New `TouchControls` overlay: left nipplejs stick (full tilt engages sprint), right-side pointer-captured look zone, hold FIRE, hold AIM/SCOPE, SWAP, RELOAD, JUMP, top-right pause, and a **centered bottom FULLSCREEN toggle** (Fullscreen API + WebKit fallback, hides when unsupported).
- Mobile layout: rotate-to-landscape prompt, compact touch HUD (health + no-background ammo readout top-left, scores/time center, kill feed and weapon slots hidden), compact landscape main menu and pause/results layouts, safe-area insets and `viewport-fit=cover`.
- How-to-play, deploy hints, pause copy and control hints are touch-aware and remain English.
- **Exit evidence:** headless Chrome mobile emulation (844×390, DPR 2, touch): auto-detection; joystick moved the player 3.47 m and auto-sprinted (FOV 92); drag look turned yaw; hold FIRE spent ammo; hold AIM gave FOV 78 with no scope overlay; empty SMG auto-switched to sniper; hold SCOPE gave FOV 26 + overlay; JUMP raised y; SWAP reached P-9; pause/resume worked without pointer lock; FULLSCREEN toggled on/off and relabeled; no console/page errors.

### 6B — Weapons: default primary, auto-switch, spread, ADS, reloads
- **Default primary:** `DEFAULT_PRIMARY_WEAPON = 'smg'`; initial snapshot, player reset and weapon reset all use it. Player deploys with 30 Rattler rounds; sniper remains slot 3.
- **Empty-magazine auto-switch:** removed the old auto-reload timer. After a shot empties the active magazine (or firing is attempted at zero), the next loaded weapon in `pistol → smg → sniper → pistol` is drawn; if all are empty, the current weapon reloads. Manual reload and explicit switching are unchanged.
- **Spread:** reduced hip-fire/moving/jump/bloom values for all three weapons (e.g. Rattler standing 0.0065 rad, moving 0.011; P-9 0.0032/0.007; ADS 0.0038/0.0065 and 0.0018/0.004). Sniper unscoped spread stays wide (0.028/0.04) so it remains a scope-first weapon.
- **ADS:** right mouse / touch AIM now aims all three weapons. P-9 (FOV 80) and Rattler (FOV 78) raise into iron-sight poses and zoom relative to base FOV (base × 80/90, base × 78/90); Longshot keeps its fixed 26° scope. ADS tightens spread, scales look sensitivity (0.85/0.82/0.32), slows movement (0.90/0.87/0.56) and lowers viewmodel bob/sway. HUD collapses crosshair bars to a dot and shows AIMING; **only the Longshot shows the scope overlay**.
- **Reload animations:** weapon models expose tagged parts (`magazine`, hidden `magazineSpare`, `slide`, `bolt`, `leftArm`, `rightArm`). `ViewModel` runs per-weapon timelines (tilt/lower, old mag drops, spare rises/seats, support hand follows, slide/charging handle/bolt racks, settle) plus a raised reload pose so the action is visible. `reload.png` captures the SMG mid-insert; deterministic captures across 8 progress points confirmed part positions for all three weapons.
- **Exit evidence:** desktop QA: spawn weapon `smg` with 30 rounds; SMG ADS scoped=true, FOV 78, no scope overlay, `is-ads` crosshair, vModel visible; sniper scoped=true, FOV ~26, overlay present, vModel hidden; empty SMG → Longshot; reload bar and viewmodel frames verified. Mobile QA covered the same ADS/scope/auto-switch paths.

### 6C — Presentation, countdown, FOV, persistence, deployment
- **FOV:** option kept and expanded to **60–120°** with 75/90/105/120 presets. Saved with all settings in `royal-crossfire:prefs:v1`; applied live to the main camera, confirmed to survive reload (105° test).
- **localStorage:** settings and setup were already persisted; the note now explicitly states they are saved to localStorage; FOV preset change verified in storage and after page reload.
- **3-second countdown:** `countdownRemaining` in `Game`; tick freezes the clock, player movement/combat and bots; camera look is allowed; HUD shows "SQUADS DEPLOY IN" + 3/2/1 with pulse animation and WebAudio beeps; countdown end emits FIGHT! and starts the match. Applied at every match start. Bot aggro grace moved to 1.25 s after FIGHT and player start shield to 1 s.
- **Loadout HUD:** removed the bottom-right panel background/border/shadow/backdrop blur; increased text shadows, ammo size, weapon silhouette contrast and active slot styling. Touch uses a compact no-background version top-left.
- **GitHub Pages:** relative Vite base (`./`), relative favicon path, `public/.nojekyll`, and `.github/workflows/deploy.yml` (Node 22, `npm ci`, build, configure/upload/deploy Pages). Target repo: `https://github.com/helisz/dsh-fps-test1.git`; live URL `https://helisz.github.io/dsh-fps-test1/`.
- **Exit evidence:** countdown QA (movement/ammo unchanged during 3→2→1, bots static, timer 5:00; FIGHT! at 0; movement begins after GO); fullscreen QA; screenshot set regenerated; `npm test` 14/14; `npm run build` passes.

### 6D — Deployed-site verification & responsive polish
- Pushed commit `4d41ed6` to `main`; GitHub Actions run [49593832229](https://github.com/helisz/dsh-fps-test1/actions/runs/49593832229) completed successfully (build + deploy). Live site: https://helisz.github.io/dsh-fps-test1/.
- Production smoke across desktop 1440×900 / 1280×720 / 1920×1080 and touch 667×375 / 844×390 / 1024×768: no console, page, HTTP or failed-request errors; no horizontal overflow.
- Production DOM checks confirmed countdown, default SMG, hold-FIRE ammo drain, SMG ADS (`is-ads`, no scope overlay), SWAP → Longshot scope, FULLSCREEN toggle + label, pause/resume without pointer lock, SMG → Longshot auto-switch under fire, FOV 105 localStorage persistence after reload, and joystick movement via before/after frame diff.
- Layout audit found and fixed two small-screen issues: the touch ammo readout overlapped the bottom of the health card, and the touch banner could clip the scoreboard during its entrance animation. Ammo readout moved to `top: 78px` and touch banner to `top: 74px`; overlap checks now pass at 667×375, 844×390 and 1024×768. Mobile docs screenshots regenerated.
- **Exit evidence:** live site returns 200 with hashed assets and favicon loading; touch controls, fullscreen, ADS/scope, SWAP and pause/resume all function on the deployed production build; responsive overlap checks clean.

## Verification checklist (final v1.1)

- [x] 5v5 default creates 9 bots (4 blue allies + 5 red enemies) and includes the player on blue.
- [x] Team sizes can be changed in setup; 1v1 fields 1 enemy bot; 10v10 fields 19 bots.
- [x] WASD, mouse look, jump, sprint, collision, ramps and plateau.
- [x] Pistol, SMG and sniper fire modes; head/body damage; headshot popup/feed; reload; switch.
- [x] Default weapon is Rattler SMG; empty magazine auto-switches to the next loaded weapon; all-empty reloads.
- [x] Right-click/ADS: P-9 and Rattler iron sights + slight zoom + no scope overlay; Longshot scope overlay and zoom.
- [x] All three reload animations show magazine out/in and slide/charging-handle/bolt rack.
- [x] Touch: joystick, look drag, FIRE, AIM/SCOPE, RELOAD, JUMP, SWAP, pause, fullscreen; resume without pointer lock; portrait rotate prompt.
- [x] 3-second countdown gates movement, firing, bots and match clock; 3→2→1→FIGHT; no countdown on resume.
- [x] FOV 60–120 with presets; settings persist across reload in localStorage.
- [x] Bottom-right loadout background removed; content remains readable; mobile compact HUD.
- [x] Bot AI navigates, engages, respawns; natural match ends; scoreboard/stats consistent.
- [x] Time-expiry results, Play Again, pause Restart and Quit to menu.
- [x] Gore default on; toggle removes decals and blood UI.
- [x] English UI; desktop keyboard + mouse and mobile touch.
- [x] Production build (`base: './'`) passes; GitHub Pages workflow configured.
- [x] No runtime network calls; all assets procedural/bundled.

## Known follow-ups / tuning backlog

- Touch tested in headless Chromium mobile emulation at 667×375, 844×390 and 1024×768, plus desktop `?touch=1`; physical-device and iOS Safari testing still recommended. iPhone Safari hides the fullscreen button (no element fullscreen API).
- Visible weapon silhouettes, iron-sight frames and animations are stylised low-poly approximations of CS2-style choreography rather than weapon-specific frame-accurate copies.
- Fast 30-kill 5v5 rounds (roughly one minute of bot fighting). Lengthen with 45/60 kills, longer timer, lower difficulty or smaller squads; balance lives in `src/game/config.ts`.
- Bot tactics are intentionally light: no grenades, no squad commander, occasional clumping at chokepoints.
- No quality presets/performance toggle; DPR is capped, shadows use a fixed 2048 map.
- Safari/Firefox are not part of the acceptance baseline; no gamepad support.
- Additional maps, weapons, modes and networked play remain outside scope.

## Phase 7 — Royal Crossfire art pipeline, ink-line sky, icons & native rebuild

- **Repainted GLB textures (`scripts/repaint-textures.py`):** all castle base-colour atlases (desktop + mobile), knight armor atlases and the five steampunk weapon atlases were repainted with flat gouache ramps, ink contours, hatching and seamless paper grain, then re-packed as WebP inside the GLBs. Runtime castle colour grade was softened so the painted textures are not double-graded.
- **Flat ink-line cumulus sky:** deterministic overlapping-lobe cloud clusters with flat cream fills, cool under-shade and sepia ink outlines now render on castle, ice arena, shipment and Italian Town skies. `meshBatch` skips `ShaderMaterial` meshes so the sky sphere survives batching/tier culling (previously the ice sky was hidden).
- **Hand-drawn weapon icons:** five new ink/brass/steel/walnut SVG masters (`public/guns/*.svg`) rendered to 1024×512 transparent PNGs; old sepia image filters removed. Icons appear in the class loadout, HUD slots, kill feed, touch SWAP, results scoreboard and zombie shop.
- **Native Android rebuild:** JDK 21 + Android SDK 36 installed locally in `/tmp`; `npx capacitor-assets generate --android` regenerated launcher/splash resources from new parchment/brass masters; `npm run build:apk` produced a signed 8.53 MiB release (`io.github.helisz.royalcrossfire`, version 1.1.1 code 2, SHA-256 `6bcb41bc9e38302442d03a3073e28ffe42ce69f6bb52df052f7af4b6d2e47afa`), verified with `apksigner` (v2, CN=Royal Crossfire) and `aapt2 dump badging`; legacy `frostbite` strings absent.
- **Docs & automated regression:** README/capacitor/asset docs updated; `src/ui/__tests__/uiSpec.test.ts` added to Vitest; `scripts/ui-audit.mjs` + `npm run audit:ui` provide a repeatable headless-Chrome visual-contract audit (palette, shadows, filters, geometry, touch overlap/safe-area).
- **Polish:** compact two-column landscape deploy screen with sticky DEPLOY CTA and independently scrollable options/map columns; crest added to result panels and zombie shop; kill badge redrawn as a flat ink/brass/red medallion skull with crown.

## Phase 8 — Art-direction review pass, game feel & UI fixes

- **Texture pipeline v2:** hero repaint passes for knight armor (flat blue cloth, crisp lion, clean steel, muted leather) and SMG (walnut/brass/steel), warm-umber lower-weight ink on castle tiling maps, large-scale painted wash, mobile 512px texture budget; new `scripts/finalize-glb-textures.py` strips unused normal/ORM maps (45–62% of previous embedded texture bytes), repacks bufferViews safely, and normalises images to `T_*_BaseColor`. Docs: `docs/texture-pipeline.md`.
- **Sky v2:** flat ink-line cumulus clouds now have sun-azimuth two-tone shading (lit cream / warm sand shade), thinner darker ink contour, richer cool zenith; `lowSky` single-layer 3-lobe LOD for touch/Low-tier maps (~6× fewer cloud lobe evaluations). Italian Town sky included; cloud shader duplicated safely in World.ts / buildItalianTown.ts.
- **Icons v2:** deepened walnut and added unique red tells (sniper scope lens, pistol muzzle ring, shotgun shell); added simplified thick-line ≤48px glyphs under `public/guns/small/` and switched `WeaponIcon` automatically.
- **World/art direction:** stronger palette-derived team rim; Italian Town neon colours remapped to brass/team-blue/team-red; results/shop crests; larger contrast between warm stone and cooler blue sky. (Knight back banners from the first pass were removed in the follow-up polish below.)
- **Comic FX:** XIII-style onomatopoeia burst sprites (COMIC_WORDS / spawnComicCallout in effects.ts) at frag/flashbang blasts, palette blast spheres with ink rim shells, parchment core and umber/ink smoke.
- **UI/gameplay fixes:** bright ink-shadowed death-overlay copy; class-tab hover = ink fill + bright parchment; high-visibility team-red action buttons (PLAY/DEPLOY/RESUME/CHANGE CLASS/RESPAWN NOW/PLAY AGAIN); clean parchment-off / brass-dark-on toggle without outer brown box; results board closes when PLAY AGAIN opens the class picker.
- **Verification:** `npm test` 152 tests, `npm run audit:ui`, Blender MCP renders of finalized armor/SMG, desktop/touch screenshots, GitHub Pages deploy.


## Phase 9 — Playtest polish (muzzle flash, FOV, pistol viewmodel, HUD banner)

- **Muzzle flash redraw:** replaced layered cones + additive halo/embers/smoke/lingering heat with one brief hand-inked comic starburst sprite (parchment core, brass mid burst, team-red spikes, ink contour/creases/halftone); 45–75 ms durations; bot muzzle flashes share the same sprite; no lingering particles or additive glow.
- **Removed knight back banners** (the board + class glyph/arrow shape from the previous pass); bots keep clean cape/armor silhouettes with team rim.
- **FOV:** slider range and sanitizer now 45–105; presets `[45, 60, 75, 90, 105]` (120 removed, 45 added).
- **Pistol viewmodel:** hip scale 1.18 → 0.826 (≈30% smaller), moved forward from z -0.55 to -0.68, ADS position adjusted and ADS scale 1.25 → 0.9 (smaller while aiming).
- **HUD banners (`+75 HP` / `ADRENALINE` etc.):** smaller borderless bright parchment text with hard ink shadow; tone colours unified bright; small brass icon; no background plaque/border.
- **Tests/docs:** config + muzzle flash specs updated; `npm test` 152 passed; UI audit passed; screenshots verified in headless Chrome.


## Phase 10 — Main menu illustration backdrop

- Replaced the parchment title-screen backdrop with the Blue vs Red Ligne Claire knight battle illustration (`src/assets/main_menu_bg.webp`, 2688×1512 WebP, bundled via Vite).
- Main title split into two centered lines (**ROYAL** / **CROSSFIRE**) with ink/brass hard shadow; crest enlarged by 35% across desktop, landscape phone and portrait sizes.
- Verified at 1280×720, 667×375 and 390×844; layout centered, no clipping; `npm test`, build and UI audit pass.


## Phase 11 — Borderless logo-font top headings

- Removed the parchment chip border/background/shadow from the deploy `.ui-mode-chip` ("TEAM DEATH MATCH" / "ZOMBIE") and switched it to the Cinzel 900 logo face at double size (32px desktop / 24px compact) with the logo's brass hard shadow.
- Applied the same borderless logo-face double-size heading treatment to `.ui-page-title` ("MODE SELECTION"), modal headers ("SETTINGS" / "HOW TO PLAY"), pause panel title ("PAUSED") and zombie shop wave heading.
- Removed the underline below mode-selection titles (`.ui-page-title::after`) and the top-bar divider line (`.ui-topbar` border-bottom, `.ui-modal-head` border-bottom).
- Widened the desktop pause action column to 224px so the larger PAUSED heading fits cleanly.
- Verified 1280×720 mode/deploy/settings/pause and 667×375 mode/deploy; `npm test` 152 passed, build and UI audit pass.


## Phase 12 — CS-style sniper bolt action

- First-person Longshot sniper rifle now runs an automatic bolt cycle after every shot: 0.14 s recoil settle, then bolt handle lifts (`rotation.z += 0.95 rad`), bolt pulls back 0.09 m, pushes forward and locks down over 0.74 s (finishes inside the 1.08 s fire interval).
- The rifle lifts/rolls subtly to keep the bolt handle readable; bolt timer keeps advancing even while scoped or switching, and resets on weapon switch/reload/menu reset.
- Added two-part player bolt sound (`AudioManager.weaponBolt`, mechanical lift/pull + lock click) triggered once per cycle via `ViewModel.setSniperBoltHandler`.
- Bots already had sniper bolt animation + sound; first-person now matches.


## Phase 13 — Medieval-steampunk sound redesign

- Added offline-synthesis helpers: `metalRing` (inharmonic brass/steel partials), `makeReverbImpulse` + `reverbBus` (convolution reverb with sparse early reflections and filtered noise decay) and `steamChuff` (pressurized steam vent).
- All five weapon reports rebuilt with distinct character, layered transients, mechanical details and per-weapon reverb lengths/wet mix:
  - P-9: sharp brass hand-cannon crack, powder bark, brass cylinder ring, lock click, compact 0.85 s reverb
  - Rattler: lighter spring-repeater crack, ratchet click, valve tick, short 0.62 s tail
  - Rustbore 12: black-powder bombard with double sub-bass boom, vented smoke/steam, heavy recoil knock, 1.45 s courtyard tail
  - M250 Butcher: pneumatic steam-valve chuff + thick low thud + brass chain clank, 1.0 s tail
  - Longshot 90: supersonic crack + long rolling report with discrete slap-back echo layers inside a 2.2 s tail
- Added five distinct spent casing drop cues (`casing_pistol/smg/shotgun/lmg/sniper`) with 4–5 metallic bounces, per-shot random timing/pitch and quiet spatialized drops for nearby bots.
- Frag grenade and flashbang redesigned separately: frag = detonator snap + sub boom + steam hiss + shrapnel/masonry rain with long tail; flashbang = razor-bright high crack + canister ring/shimmer + airy hiss with minimal low end.
- Voice pools raised to 44 (2D) / 32 (3D) for long tails; browser prewarm verified all 12 new buffers render with no errors; `npm test` 152 passed; UI audit passed.


## Phase 14 — Higher scene contrast + sun-reactive weapon lighting

- Added `uContrast` to the color-grade shader (pivot 0.18 scene-linear) and set per-map contrast 1.08–1.10 for a slightly punchier, less washed-out frame; shadows stay lifted/readable.
- Generalised viewmodel lighting from de-castle-only to every map (`updateViewSunLighting`): each map has its real sun/moon direction (ice-arena 26,22,28; shipment 26,24,28; italian-town 32,26,22; de-castle −13,22,20; spooky-house −18,26,−20).
- View-space key light follows the sun with a much wider intensity swing (sun behind camera lights the visible gun face; facing sun drops the key and pushes rim light); key/rim/hemisphere intensities now scale from per-map base values.
- Added sunlit toon shader injection for first-person weapons and FP gauntlets: warm wrap/specular sun highlight, metallic fresnel highlight, sky/ground environment reflection tint, shadow-side and downward-facing darkening, using shared `WEAPON_SUN_UNIFORMS` updated every frame. Bot weapons remain world-lit.
- Verified in headless Chrome: gun-region mean luminance changed from ~114 (sun behind) to ~90 (facing sun), side angle ~118, with distinct highlight movement and no shader/console errors.


## Phase 15 — Removed ADS aim highlight for all weapons

- Deleted the holo/optic ADS enemy silhouette highlight across all weapons: removed `updateHoloSightHighlight` and its call from the game loop, `HoloOutlineRenderer` creation/warmup/resize/dispose/render hooks, per-bot `updateHoloHighlight()` / `clearHoloHighlight()` methods and `setHoloHighlight` rig API, `EXIGENT_HIGHLIGHT_LAYER` / `setHighlight` layer toggling, and `src/game/holoOutline.ts`.
- Aiming down sights now only changes FOV/spread/HUD without outlining or brightening hostile knights.
- Verified no residual holo/highlight references, typecheck, 152 tests, production build and UI audit all pass.


## Phase 16 — Heavier walk animation & −10% player/bot walk speed

- Config: `PLAYER_WALK_SPEED` 5.2 → 4.68 (−10%), `BOT_WALK_SPEED` 4.25 → 3.825 (−10%); player sprint remains 7.3.
- Player movement feel: ground acceleration 14 → 12.5, stop braking 22 → 19; walk camera bob cadence 9.6 → 7.9 (sprint 13.8 → 12.4), footstep spacing 1.9 → 2.1 m (sprint 2.45 → 2.65 m); camera bob now has deeper vertical stomp, walk lateral sway, roll and pitch; viewmodel walk bob amplitudes roughly +40% with added walk pitch/roll/cant.
- Bot/character animations: stride cycle 1.25 → 1.42× stance scale (slower cadence, feet still matched to ground travel), deeper stride crouch (0.048 → 0.062 + 0.016 cos), stronger hip support shift, torso sway/yaw, forward lean and head bob, heavier landing squash; planted turning steps slower (step phase 5.5+5.5 → 4.2+4.0, blend 9 → 7.2, lift 0.11 → 0.09).
- Updated regression checks and docs; typecheck, 152 tests, build and UI audit pass.


## Phase 17 — DE Castle courtyard pool, prop cleanup & indoor barricade removal

- Rebuilt `de_castle` (desktop + mobile GLBs) from `blender/de_castle/build_castle.py`:
  - Removed the indoor wooden barricade/railing (`b_barricade`) from B hall, including its collider; centre of the vaulted hall is open.
  - Relocated B-hall crates/barrels to wall corners/edges away from the north/east doorways.
  - Added a round stone-rimmed water pool in the centre of the Middle courtyard at Blender `(0.5, 0.25)` (game `(0.5, -0.25)`): outer radius 2.88 m / diameter 5.76 m ≈ 1/3 of the 17.2 m courtyard width, segmented stone ring with trim cap and dark water surface. Added circular collision (`pool`, radius 2.94, blocks players/bots/nav), a ray-only rim collider for bullets, and a minimap circle.
  - Hugged all Middle, Well and A courtyard crates/barrels to wall edges/corners (kept arches, stairs, well, basin, platform steps and scaffolds clear); moved Middle props away from the pool.
- Rebuilt mobile variant with `textures_mobile` + mobile geometry LOD, desktop with default 1K textures, then ran the deterministic texture repaint + finalize pass on both public GLBs; regenerated `src/game/world/castleColliders.ts` from Blender colliders (338 colliders, 13 circles).
- Updated nav test target out of the pool, added pool/barricade regression checks; verified in headless Chrome: pool visible/centred, courtyard props at walls, B hall open with no railing.


## Phase 18 — BF1-style kill confirmation

- Shrunk kill confirmation: skull SVG 68→42px desktop (34px touch), label max 38→20px / min 15px (touch 14px), thinner ink stroke/shadow.
- Replaced the single 1.25s popup with a BF1-style horizontal skull row: every `kill-popup` event appends a skull (`KillSkullState`); each skull has its own fixed `KILL_SKULL_DISPLAY_MS = 1900ms` timer and expires independently (later kills do not refresh earlier skulls). The score/label pops with its own fixed lifetime keyed to the latest kill.
- TDM multi-kill window shortened to `KILL_STREAK_WINDOW = 1.8s` (config) and scoring extracted to `src/game/killStreak.ts` (`applyKillToStreak`): base 100/kill (+50 headshot) accumulates across the streak (DOUBLE +200, TRIPLE +300 normal; headshot bonuses accumulate), resetting after the window or on player death.
- Added `src/game/__tests__/killStreak.test.ts` (3 tests) and UI regression checks; verified in headless Chrome with three simultaneous kills (3 horizontal skulls, 43px each, label 20px `TRIPLE KILL +300`) and independent expiry.


## Phase 19 — Top scoreboard spacing & score centering

- Narrowed top scoreboard pill from 478px max to 404px and middle timer column to 96–132px; side columns now center their contents with an 8px label→shield gap (was `space-between`, leaving large left/right dead gaps).
- Raised shield score digits by 3px (2px under 660px) to visually center them inside the tapered shield shape.
- FPS-aware narrow-screen scoreboard width updated to 404px; verified at 1280×720 (pill 404px, 8px gaps, score offset −3px) and with UI audit/tests.


## Phase 20 — Pistol ADS sight alignment & LMG lower-right ADS

- Pistol ADS lowered from `pos [0, -0.036, -0.74]` to `[0.006, -0.072, -0.74]` (scale 0.9 unchanged) so the top of the slide/rear sight sits on the centre reticle dot instead of floating above it.
- LMG (Butcher heavy machine gun) ADS changed from centring at `[0, -0.112, -0.76]` / scale 1.15 to staying in the lower-right: `pos [0.165, -0.172, -0.58]`, `rot [0.09, 0.16, 0.02]`, `adsScale 1.04` (≈25% closer than hip). The yaw/pitch keep the muzzle ray pointing through the screen centre (traced through ~center at 1–1.5m), while Game FOV zoom, ADS spread/accuracy, movement multipliers and HUD behavior are unchanged (ViewModel-only change).
- Verified in headless Chrome: pistol sight top aligns with centre (x≈center, y≈358 vs 360 at 1280×720); LMG stays lower-right, larger/closer, muzzle ray passes near centre; 155 tests + UI audit pass.


## Phase 21 — Narrower kill feed & touch HUD / radial touch controls

- Kill feed entries tightened on all layouts: padding 2px 5px, gap 4px, weapon icon 24×12, headshot 12×12, feed max-width min(34vw, 292px) (touch min(32vw, 220px)); touch feed stacks below the top-left minimap/fullscreen.
- Touch HUD now renders the minimap at top-left (`display:block`, 84×84, safe-left/top); fullscreen button moved under the map (top safe+90px); kill feed below it (safe+140px with fullscreen, safe+100px without); FPS plaque (`hud-fps-badge`, only when Show FPS is enabled) moved to bottom-left (safe-left, safe-bottom+8px, 32px high).
- Touch action cluster redesigned to a radial ring around AIM:
  - AIM (`.touch-btn--fire`) keeps full `--fire-size` (72–96px) and shifts left (~50px at 844×390: right edge 830→780).
  - FIRE (`.touch-btn--aim`), RELOAD and JUMP are half AIM's diameter (`max(44px, AIM/2)`), positioned left / top / right of AIM on an orbit of AIM/2 + satellite/2 + 2px; custom-layout defaults (`touchLayout.ts`) and tests updated to mirror CSS; `scripts/ui-audit.mjs` updated to validate minimap visibility, orbit geometry, half-size satellites and ≥44px targets.
- Verified touch 844×390 (AIM 96px, satellites 48px, orbit 74px; map 84px top-left; FPS 51×32 bottom-left; feed 130px wide) and desktop 1280×720 (feed 92px item); 156 tests + UI audit pass.


## Phase 22 — Pause/death CHANGE CLASS parchment & RESPAWN emphasis

- Both pause-menu and death-overlay CHANGE CLASS buttons now use the parchment secondary style (`--parchment-bg` / ink text / brass+ink hard ring) instead of the team-red primary fill; hover keeps parchment with a brass outline, active uses parchment-shade.
- Death overlay `.death-actions` column width `clamp(150px, 18vw, 220px)`; both CHANGE CLASS and RESPAWN NOW are forced to `width:100%` with no 160px min-width, so widths match exactly (220px at 1280×720).
- RESPAWN NOW is taller: 56px height/min-height vs CHANGE CLASS 44px (was both 38px), keeping it the clear primary action.
- Verified headless Chrome: pause CHANGE CLASS parchment 210×42; death CHANGE CLASS 220×44 parchment, RESPAWN NOW 220×56 red; 156 tests and UI audit pass.


## Phase 23 — Cape upward clearance

- Adjusted character cape rest swing bias in `characterModel.ts`: `capeSwingTarget` base `-0.055 → -0.13` rad (slight upward/backward pitch), clamp floor `-0.85 → -0.9`; the upper/lower cape bones now lift the hem cleanly away from the legs/tabard in idle/walk/landing states without changing gait or cape flutter.
- Verified via close-up behind-view render of a walking knight: hem clears boots/legs with no clipping patches; 156 tests + UI audit pass.


## Phase 24 — Class-select backgrounds & preload fix

- **Cause of class-select hitch:** the 3 background URLs were only referenced from inline `background-image` on unopened `ClassMenu` DOM, so they were fetched/decoded when the picker mounted, and the inactive art was lazily decoded on first tab switch. Full-screen layers also ran `filter: grayscale/sepia`, `mix-blend-mode: multiply`, and a scale transform transition, forcing heavy compositing on every switch.
- **Fix:**
  - Replaced assets with optimized 1344×756 WebP from the three supplied images (assault = attachment 1, support = attachment 2, recon = attachment 3; note attachments 2 & 3 are byte-identical, so support/recon share the same illustration until a distinct recon image is supplied).
  - New `src/ui/classBackgrounds.ts` exports the ordered URLs and `preloadClassBackgrounds()`, which creates `Image()` objects and awaits `decode()`; called eagerly from `main.tsx` and included in `ensureAssets` waiters. Confirmed resources load within ~3 ms after boot.
  - `ClassMenu` now renders eager `<img class="class-select-bg-img" loading="eager" decoding="async">` layers backed by the preloaded URLs; CSS uses an opacity-only 0.16s crossfade, no filter/blend/transform, and a light parchment scrim so the art stays clear on the left while keeping the parchment UI panel on the right.
  - Verified switching tabs takes one frame (~22–33 ms in headless Chrome) with all images already complete/decoded; 156 tests and UI audit pass.


## Phase 25 — Duller gunfire, crisper casings & bugle cues

- Weapon reports (`weapon_pistol/smg/shotgun/lmg/sniper`): added `lowpass` (2250/2000/1500/1800/2700Hz) + `lowShelf` (+4/+4/+8/+7/+7dB) shaping to `reverbBus`, lowered high-crack/ring levels, deepened sine thumps and darkened reverb damping; rebalanced peaks to stay ≤1 (pistol .86, smg .52, shotgun .95, lmg .77, sniper .92).
- Spent casings (`casing_pistol/smg/shotgun/lmg/sniper`): higher ring fundamentals (2600/3300/1180/1520/2200Hz), brighter upper partials, 3.9–6.2kHz transient ticks, shorter decays and less/darker reverb for a crisp brass tinkle.
- Added `bugleNote()` brass synth (scooped saw+triangle attack, low-pass brightness sweep, subtle 5.3Hz vibrato, breath noise) and two calls via reverb bus:
  - `bugle_countdown`: 4 rising notes C5-E5-G5-C6 (2.05s), triggered after the 3-2-1 countdown reaches zero (`Game.updateCountdown` → `audio.bugleCountdown()`, 0.22s after final beep).
  - `bugle_end`: 5 falling notes G5-E5-C5-E5-C5 (4.15s), replacing the old match-end jingle; victory at normal pitch, defeat at rate 0.94/detune −25; used by TDM `endMatch` and zombie run end via `matchEnd`.
- Browser prewarm verified all 12 buffers render with 0 errors and peaks ≤1; tests, build and UI audit pass.


## Phase 26 — UI scale viewport fit fix

- **Root cause:** `.ui-layer` uses `zoom: var(--ui-scale)`, so viewport-unit constraints (`100dvh`, `92vh`, `100vw`, …) resolved to physical viewport size and were then multiplied by the zoom (e.g. modal max-height became 2× screen at 200%, pushed off the bottom); the title menu's `background-image` lived inside the zoomed fixed layer and was cut off in mobile/WebView browsers; title content also overflowed and was clipped by `overflow: hidden`.
- **Fix:**
  - Added an unzoomed `.title-backdrop` outside `.ui-layer` (hides `.marathon-backdrop` while `.ui-menu--title` is present) so the main-menu illustration always covers the full viewport at every UI scale/browser.
  - Defined `--ui-vh: calc(100dvh / var(--ui-scale, 1))` and `--ui-vw` on `.ui-layer`; converted UI shell fit constraints (menus, modals, overlays, pause panel, class panel, results/shop/HUD/touch/zombie legacy panels) to use them, and ensured modal bodies/settings/pause columns/class details/overlays scroll when content exceeds the effective viewport.
  - `.ui-menu--title` now scrolls and places `.ui-version` in flow; logo/title/tagline/PLAY compact via `--ui-vh` so full title UI + version fits at 1264×560/200% (and 844×390/200%) with scroll fallback for extreme cases.
  - Verified headless Chrome at 140/150/200%: title fits (`brand` ends 369 ≤ 390, `version` 377 ≤ 390 at 844×390×2; 696 ≤ 720 at 1280×720×2), settings/how-to modals fit (480px tall, body scrolls to bottom), pause main scrolls to RESUME, results/class details/deploy scroll reach bottom; 156 tests + UI audit pass.


## Phase 27 — Remove ground railing/chevaux props from Castle Defense

- Removed from `blender/de_castle/build_castle.py`:
  - all 8 `cheval_de_frise` ground barricades (with their 8 `cheval` colliders),
  - both ground-level `fence_row` props on the outer banks (`z0=0.05`, with their 2 `fence` colliders),
  - the Main Gate bridgehead wooden barricade (`x≈-21.6, y≈4.45..6.75`, visual-only/no collider).
- Kept the north rampart `fence_row` at `z=WALK_Z=4.6` (wall-walk railing, not inside/ground clutter) and bridge rails.
- Rebuilt desktop (`de_castle.blend`) and mobile (`de_castle_mobile.blend`) scenes via Blender MCP, exported WebP GLBs, ran castle repaint (`repaint_glb`) + finalize (strip normal/ORM, 16 `T_DeCastle_*_BaseColor` images):
  - desktop `public/maps/de_castle.glb`: 9,599,308 bytes / 141,258 tris
  - mobile `public/maps/de_castle_mobile.glb`: 7,020,208 bytes / 99,762 tris
  - colliders 338 → 328; `colliders.json` and `src/game/world/castleColliders.ts` regenerated.
- Added `castleMap.test.ts` regressions: no `cheval` colliders, no ground-level `fence` colliders (only rampart fence remains). 156 tests + UI audit pass.


## Phase 28 — HMG zoom hides HUD crosshair

- `Hud.tsx`: removed `lmg` from the de-castle `ironSightsCastle` exception; `adsOpticWeapon` now includes `player.weaponId === 'lmg'` on all maps, so when the HMG ADS raise progress reaches `ADS_OPTIC_HIDE_CROSSHAIR_AT` (0.7) and the player is not reloading/switching, the 2D crosshair (bars + centre dot) is not rendered on de-castle either.
- De-castle SMG/pistol/shotgun iron sights and the sniper scope overlay are unchanged.
- Verified headless Chrome on de-castle with support class (LMG): at full ADS (`adsProgress=1`) `.crosshair` is removed from the DOM and HUD shows only FOV zoom + viewmodel; before 70% raise the crosshair remains. Added static regression check; 156 tests + UI audit pass.


## Phase 29 — COD-style dynamic TDM respawns

- **Rule change:** TDM red/blue spawn pads are now only the opening spawn positions (`startMatch` → `pickFreeSpawn`). All subsequent player and bot respawns use whole-map dynamic scoring instead of team spawn pads.
- **New `src/game/tdmSpawn.ts`:**
  - `scoreTdmSpawnCandidate`: teammate proximity reward (nearest mate + nearby count), strong enemy proximity/facing/visibility penalties (up to 34m LOS), openness reward, soft overlap penalty, 7s recent-spawn avoidance.
  - `chooseTdmSpawn`: hard separation from living actors (relaxed only if crowded), pass-1 cheap score, spatially spread shortlist of 64, pass-2 LOS re-score, random pick among top near-tied spots for variety.
- **Game wiring:**
  - Candidate pool built lazily per map from `world.nav.getWalkablePoints()`, centre-clear, flat (±0.65m), ≥3/8 open directions, openness from 8 dirs × (1.15m/2.2m) plus low-ceiling penalty (castle 1,905 / ice 3,130 / shipment 1,610 / italian 3,347 candidates; build 3–13ms, pick 1.3–3.3ms).
  - Enemy eye→torso LOS via `world.raycast`; dynamic yaw faces nearest living enemy, then teammate, then map center.
  - `respawnPlayer` and `respawnBot` use `pickTdmRespawn`; initial player/bots and zombie mode keep team pads/spooky spawn; spawn protection, respawn drop-in and respawn beacon preserved; recent-spawn memory resets per match/map.
- **Verification:** headless Chrome all 4 TDM maps — opening spawns on team pads; with blue mates at map centre and red enemies near blue spawn, six consecutive blue picks landed 2.5–8.6m from mates, 19.8–30.3m from enemies, openness 0.63–1.0, all distinct; actual player/bot respawns succeed with 0 errors. 164 tests pass (8 new `tdmSpawn.test.ts` cases) + UI audit pass.


## Phase 30 — Simplified class-selection menu

- `ClassMenu.tsx` cleanup per circled screenshot areas:
  - Removed per-tab tagline `<em>{def.tagline}</em>` from ASSAULT / SUPPORT / RECON tabs (icon + class name remain).
  - Removed the selected-class header tagline next to the class name; class blurb paragraph remains.
  - Removed `.cs-weapon-blurb` description paragraphs from both SHORT GUN and MAIN GUN cards (weapon icon, name, short name, DMG/MAG/RANGE stats remain).
- Verified desktop 1280×720: classes tab row and weapon cards are more compact; throwable/skill cards unchanged; all 3 tabs switch cleanly; 0 legacy tagline/weapon-blurb nodes rendered; UI audit passes; 164 tests pass.


## Phase 31 — Red 3-2-1 countdown + parchment title-font label

- `ui-spec.css` final countdown rules:
  - `.deploy-intro-count`: `color: var(--team-red)` with `3px 3px 0 var(--ink-line)` hard shadow (red countdown numeral).
  - `.deploy-intro-meta`, `.deploy-intro-sep`: `color: var(--parchment-bg)` (light paper), `font-family: var(--font-display)` (Cinzel title font), weight 700, wide tracking, `2px 2px 0 var(--ink-line)` hard shadow; separator opacity 0.9; crown/skull SVG parchment with 1px ink drop-shadow.
- Verified in-game at countdown 3: meta computed `rgb(239, 229, 206)` / Cinzel, numeral `rgb(166, 58, 50)` / red; palette-clean; 164 tests + UI audit pass.


## Phase 32 — Touch action cluster matches reference image + half-size labels

- Rebuilt `.touch-action-cluster` arrangement to match the supplied tactile reference:
  - AIM (`.touch-btn--fire`): full-size, anchored bottom-right safe corner.
  - JUMP: above AIM, horizontally centred on AIM (`right` offset `(aim-sat)/2`, `bottom` `1.74×aim − sat/2`).
  - RELOAD: upper-left of AIM (`right` `1.46×aim − sat/2`, `bottom` `1.37×aim − sat/2`).
  - FIRE: lower-left of AIM (`right` `1.677×aim − sat/2`, `bottom` `0.316×aim − sat/2`).
  - Cluster box anchored at safe corner +4px, size `(1.677×aim + sat/2)` × `(1.74×aim + sat/2)`; SWAP/dock unchanged.
- Halved touch action label font sizes (later ui-spec overrides win):
  - RELOAD / JUMP / FIRE: `clamp(0.3125rem, 0.6vw, 0.375rem)` (from 0.625–0.75rem).
  - AIM: `clamp(0.375rem, 0.75vw, 0.475rem)` (from 0.75–0.95rem).
- Updated `src/game/touchLayout.ts` default positions + `touchLayout.test.ts` formulas/arrangement checks; updated `scripts/ui-audit.mjs` from radial-orbit assertions to reference-arrangement assertions (AIM rightmost/bottom-right, JUMP above centred, RELOAD upper-left, FIRE lower-left) while keeping half-AIM satellite sizes and safe-margin checks.
- Verified 844×390: AIM 96×96 at (730,278); JUMP 48×48 at (754,183); RELOAD 48×48 at (662,218); FIRE 48×48 at (641,320); labels 6.33px / 5.06px / 5.70px; UI audit passes at 1024×438, 667×375, 844×390; 164 tests pass.


## Phase 33 — Intro & battle background music

- Added `src/assets/audio/intro.mp3` (61s, 192kbps) and `battle.mp3` (122s) from the supplied files; Vite `?url` imports bundled via `src/game/music.ts`.
- New `MusicEngine` + pure `planMusicState` state planner:
  - **Non-battle** (main menu views, pre-match class picker, results/ended, map loading): `intro.mp3` loops; keeps current position across UI screens and resumes from its paused position after a battle finishes; only seeks to 0 when (re)entering the main menu (`phase === 'menu'`).
  - **Battle** (`phase === 'playing' || 'paused'`): `battle.mp3` loops from 0 when entering a battle; intro pauses preserving position. Battle keeps playing during temporary overlays (pause, live class picker, zombie shop, wave curtain) at half volume (`volumeScale 0.5`); resumes full volume on close.
  - Battle end returns to intro (no restart); next battle restarts battle from 0.
  - Volume = master setting × `MUSIC_BASE_GAIN` (0.6). Both tracks preload at app boot (`preload="auto"`, `loop=true`) and unlock on the first pointer/key gesture via `musicEngine.unlock()` alongside `audioEngine.unlock()`; inactive track is muted-primed once for mobile autoplay compatibility.
- App sync effect drives `musicEngine.sync({ ready, inBattle, inMainMenu, temporaryBattleUi }, settings.volume)`; debug handle exposed as `__royalCrossfireMusic` when `?debug=1`.
- Added `music.test.ts` (5 planner cases) and static UI-spec checks; 169 tests + UI audit pass. Browser verification: gesture unlock starts intro (t advances, no reset on menu navigation), entering battle starts battle at 0 + pauses intro, pause halves battle volume while still playing, battle end resumes intro at preserved position, returning to main menu resets intro to 0.


## Phase 34 — Bot pathfinding hardening, castle collision fixes & brighter edge trees

- **Bot movement / pathfinding (`bot.ts`, `nav.ts`):**
  - `NavGrid.randomPoint()` for map-wide fallback; `planPathTo()` returns success and no longer resets stuck state.
  - `pickAdvanceGoal()` candidates validated with real nav paths (up to 4 lane goals, then 10 whole-map fallback points); failed goals are dropped so bots never retry an unreachable target forever.
  - Chase mode: path failure sets `chaseBlockedUntil` (1.4s) and falls back to advance/lane instead of freezing; investigate path failure falls back to advance.
  - `moveToward` perpendicular slide fallback around corners/covers.
  - Global movement watchdog for advance/investigate/chase/strafe: after 0.65s pinned, `recoverFromStuck` sidesteps to open ground (ground/distance/collision validated) and picks a fresh reachable goal; strafe stuck also relocates.
  - Goal-hold pauses shortened (normal 0.05–0.23s, sniper 0.35–0.9s).
  - Headless Chrome de-castle 5v5 12s run: all 9 bots moved 8.1–9.2m with 0s stationary streaks, active paths, 0 errors.
- **Castle collisions (`build_castle.py`, `bl_geo.py`, regenerated `colliders.json`/`circles.json`/`castleColliders.ts`):**
  - Added circle colliders (r 0.40, y 0–3.95) + ray boxes for all 6 B-hall pillars; added 6 solid `b_hall_pilaster` boxes matching the 0.28m wall pilasters (x −17..−16.72 / −9.18..−8.9 at z ±4/8/12).
  - A-site basin: square solid box → round circle collider (r 0.86, y 0–0.72) + ray-only box.
  - `ruined_wall`: single full-length collider → per-segment boxes following jagged top heights (skip <0.24m), removing invisible upper wall over crumbled ends.
  - Colliders 328→368; circles 13→69 (12 towers + pool + 6 pillars + basin + 31 barrels + 18 boulders). Verified in-game `collideMove` pushes out a pillar center 0.78m, blocks pilaster at x −16.34, and preserves round basin clearance.
- **Black edge trees (`gen_textures.py`, `repaint-textures.py`, rebuilt GLBs):**
  - Root cause: foliage base textures had mean sRGB luminance 17/24/7 for foliage/light/dark; repaint ramps kept output at mean lum 18–64 on material color white/AO 0.84, so all edge trees/bushes rendered near-black in shade.
  - Raised `gen_foliage` source colors and repaint `FOLIAGE` ramps/presets; regenerated source PNGs + mobile set, rebuilt desktop/mobile GLBs (141,258 / 99,762 tris, 9.62MB / 7.03MB) via repaint + finalize. Final foliage texture mean luminance: foliage 74.9, dark 62.6, light 88.0 (was 21.8 / 18.2 / 64.3). Edge tree screenshots now show textured mid-green canopies.
- Tests: added castle pillar/pilaster/basin/ruin assertions + bot/foliage static checks (169 tests pass), build + UI audit pass.


## Phase 35 — Compact/tall health bar, corrected Recon art & 20% smaller mobile combat UI

- **Health bar (`ui-spec.css`):** desktop `.vitals-bars` width 172→136px (`hud-health` min-width 186→152px, padding 8/10/9), shield height 10→12px, health height 14→19px. Touch stack width min(300px,38vw)→min(280px,36vw), shield 7→13px, health 11→20px, bottom offset clamp(84px,12.5vh,100px); under the 0.8× live mobile scale this renders ~224px wide ×16px health (vs 300×11 before).
- **Recon class-select art:** `src/assets/characters/class_recon.webp` replaced with the provided 1344×756 PNG converted to WebP (q86, 196KB, same dimensions as assault/support); verified in class-select preview.
- **Mobile combat UI 0.8× default:** `App.tsx` computes `touchBattleUiActive` (touch UI, phase playing, not countdown/classMenu/shop/wave curtain) and folds `0.8` into `effectiveUiScale`, shrinking the entire live combat HUD + touch controls 20% while menus, pause, class select and results keep 1× scale. Audit touch min target updated 44→34px and AIM min 88→70px to match the compact default (1024×438: AIM 77px, satellites 38px, minimap 67px, scoreboard 323×35; 844×390: health 224×30, ammo 108×45, dock 92×44).
- Verification: tsc clean, 169 tests pass, production build, UI audit all PASS across 1024×438 / 667×375 / 844×390 plus desktop/menus/class/pause/results; screenshots confirmed desktop/touch health proportions, Recon art and smaller mobile HUD.


## Phase 36 — Solid vitals & larger touch action cluster

- **Solid health/shield fills:** removed gradient backgrounds from vitals across desktop and touch (`ui-spec.css` + `ink.css`); added explicit `background-image: none !important`. Desktop: solid blue shield `#3B608C`, solid brass health `#B89455` (red `#A63A32` low/danger). Touch: solid blue shield and solid red health (no more blue/red gradients); low/danger remains solid red.
- **Touch bottom-right buttons:** hid the four-dot (top/bottom/left/right) `.hud-btn-circle::before` ornament on `.touch-controls .touch-btn`; AIM (`--fire-size`) 96→115.2px CSS (+20%, visual 76.8→92px); FIRE/RELOAD/JUMP (`--sat-size`) 48→72px CSS (+50%, visual 38.4→57.6px, ratio 0.625× AIM with 66px min); `touchLayout.ts` size functions, default positions, box sizes and clamping synced (168vw / 86.4–115.2 clamp; sat `max(66, aim*0.625)`). UI audit satellite ratio check updated to 0.625× AIM; 1024×438 / 667×375 / 844×390 all pass with no overlaps or reticle occlusion.
- Verification: 169 tests pass, tsc clean, build + UI audit PASS; computed styles confirmed `background-image: none` and solid RGB fills; mobile 844×390 measured AIM 92×92, satellites 58×58, no four-dot pseudo content.


## Phase 37 — HMG ADS keeps the complete crosshair

- **Change:** `ads.ts` now exports `keepsFullCrosshairInAds('lmg')` (true only for HMG). `Hud.tsx` uses it so the HMG crosshair is never hidden by `adsHideCrosshair` and never gets the `is-ads` class — in ADS it renders the exact non-ADS crosshair: 4 ink bars (`opacity 1`, 1.2×9 / 9×1.2 px) + 1.8px center dot, same ink/parchment colors. Spread-driven gap still tracks current accuracy.
- Other weapon ADS behavior unchanged (sniper scope reticle; SMG/pistol 3D optic hide; iron-sight dot-only).
- Verified in-browser with Support/HMG on de-castle: hip and full-ADS computed styles/geometry identical (`crosshair` class without `is-ads`, 4 bars opacity 1, 1.8px dot); tests 170 pass.


## Phase 38 — Ammo-plaque vitals frames & weapon albedo/lighting fix

- **Vitals (`ui-spec.css`):** `.vitals-frame` (desktop + touch) now mirrors the ammo plaque border: `2px ink` outer border, `padding: 2px`, inset `1px brass` + `2px ink` trim, `1px 1px 0 ink` drop shadow; empty track is deep ink-black `var(--ink-line)` `#2B241E` (was slate `#6F7C88`). Heights bumped to preserve fill thickness: desktop shield 14 / health 22, touch pre-scale shield 16 / health 23. Verified depleted-state screenshots: remaining blue/red fill pops against near-black track, framed consistently with bottom ammo plaque.
- **Weapon color whitening root cause:** (1) GLB template materials were shared across clones; the first `stylizeObject` call (bot third-person `botgun` plain shader for SMG/Sniper/LMG) locked the shared material, while Pistol/Shotgun (never bot primaries) got the FP `weapon` sunlit shader. (2) The sunlit shader added unmodulated `skyReflect` + `sunSpec * 1.05` + `uSunColor * sunWrap * 0.4` on top of outgoing light, washing painted textures to white/grey; (3) non-SMG weapons were additionally tinted by `mat.color.multiplyScalar(0.82)`. First-person arms shared the same washed-out sunlit shader.
- **Fix:** new `cloneMaterials.ts` (`cloneMeshMaterials`) called from `createWeaponGlbModel` gives every FP/bot weapon unique material instances (maps/geometry still shared); removed darken tint; `applyToonRim` sunlit branch now multiplies existing albedo lighting (`sunShade = mix(1 - 0.36*shadow, 1.04, sunFront)`, ground shade, warm sun tint, subtle specular 0.16/rim) — preserves hue while brightness follows sun angle. All five FP weapons now use `illustrated-toon-rim-weapon-...-sun` with `color ffffff`; browser verification shows Pistol/Shotgun/SMG/Sniper/LMG and blue FP arms restored to textured colors; sun-facing vs sun-away weapon crop luminance 79.6 vs 105.9.
- Tests: new `weaponMaterials.test.ts` (material clone isolation + FP/bot shader coexistence); total 172 tests pass, tsc clean, build + UI audit PASS.


## Phase 39 — Universal 3× headshot damage

- Added `HEADSHOT_DAMAGE_MULT = 3` in `config.ts` and set `headMult` to it for all five weapons (pistol/smg/sniper/shotgun/lmg); previously 2 / 1.5 / 1.8 / 1.5 / 1.6. All damage paths (player shots, bot shots, zombie hit resolution) already consume `def.headMult`.
- Updated config regression tests to assert every weapon has `headMult === 3` (including the shotgun).


## Phase 40 — Tight touch action cluster, FIRE icon, larger captions

- **Cluster geometry (`ui-spec.css`, `touchLayout.ts`):** small FIRE/RELOAD/JUMP buttons moved close to big AIM: cluster `width = aim*1.33 + sat/2`, `height = aim*1.37 + sat/2`; FIRE right `aim*1.33 - sat/2` / bottom `aim*0.32 - sat/2`; RELOAD right `aim*1.20 - sat/2` / bottom `aim*1.06 - sat/2`; JUMP right `(aim-sat)/2` / bottom `aim*1.37 - sat/2`. Audit JUMP-above-AIM threshold tightened accordingly (0.82×AIM); all 3 phone viewports pass no-overlap/reticle-clear/safe-margin checks.
- **Icons + captions:** added `CrosshairIcon` in `icons.tsx` and rendered it above the FIRE label in `TouchControls.tsx`; AIM/RELOAD/JUMP keep their icons above captions. Caption sizes raised: satellite/FIRE labels `clamp(0.5rem, 1.05vw, 0.625rem)` (~8.9px visual at 844×390), AIM label `clamp(0.5625rem, 1.15vw, 0.6875rem)` (~9.7px visual); previously ~4–5px.
- Verified 844×390 geometry: AIM 92×92 at (737,285), FIRE 58×58 at (678,319), RELOAD 58×58 at (690,251), JUMP 58×58 at (755,222); every button contains an SVG icon and label. Tests 172 pass, build + UI audit PASS.


## Phase 41 — M1 Regent steampunk semi-auto rifle (TDM all-class primary)

- **Model (Blender MCP):** new `blender/castle_weapons/build_rifle.py` executed in Blender via MCP; steampunk M1 Garand matching the supplied reference: carved walnut stock + comb, brass buttplate/medallions/filigree, receiver side plates with pressure gauges/clockwork gears/valves/copper pipe loops, ribbed copper gas coil, long blued barrel + brass muzzle crown, raised rear peep aperture + hooded front post, right-side op-rod/bolt, and an 8-round en-bloc clip with visible cartridges + medallion. High-poly 96,680 tris; baked/exported via `bake_export_castle.py` to `src/assets/models/weapons/rifle_castle.glb` (611KB, 9,876 tris, `Rifle_Castle` WebP atlas `rifle_base`, nodes `rifle_castle` / `rifle_bolt` / `rifle_clip`). New `render_gun_icon.py` renders clay icons to `public/guns/rifle.png` (1024×512) + `small/rifle.png` (512×256) and matching run-length silhouette SVGs.
- **Data/UI:** `WeaponId/WeaponType` add `rifle`; `WEAPONS.rifle` = M1 Regent, semi, 80 dmg, 3× headshot (240), 8-round mag, 4 reserve mags (32), 0.33s fireInterval, 2.2s reload, 120m, iron-sight ADS (FOV 58, 0.22s raise). `ALL_WEAPON_ORDER`/`MODEL_WEAPON_ORDER`/GLB maps/fpGrips/barrelTrim/viewmodel configs/haptics/muzzleFlash/audio updated. `TDM_PRIMARY_WEAPONS` lists all 5 primaries; the armoury shows 5 choices in one row for every class (Assault/Support/Recon). Zombie shop/order excludes rifle and `resetZombieWeaponState` guards against a saved rifle selection.
- **Bots:** `pickTdmPrimary()` gives bots random TDM primaries including rifle; `Bot.respawn/applyClass` accept a weapon override; Bot rig hold/kick/stance/rig parts support rifle; bot last-round triggers spatial clip ping.
- **Firing & ping:** touch mode only holds to repeat (`touchHoldToFire = mode==='auto' || id==='rifle'`), while desktop mouse and gamepad stay semi-auto per press/trigger pull. Last round (`mags===0`) calls `audio.clipPing()` (new high inharmonic `rifle_ping` synth) and triggers the auto-reload; new `reload_rifle` clip insert/bolt-slam sound; `weapon_rifle` report uses the M1 character. Reload choreography passes the clip upward out, brings the spare clip down from above, then racks the op-rod.
- **Verification:** headless browser checks — desktop hold 1s fired 1 shot; touch hold fired all 8 rounds automatically; empty clip triggered exactly 1 ping and reload reduced reserve 24→16; full ADS sight picture aligned with raised peep sight; armoury screenshot confirmed 5 primary buttons/all-class selection; 191 tests pass; tsc/build/UI audit PASS.


## Phase 42 — Hard-surface realism pass on all six weapons + rifle balance tweak

- **Modeling profile (`smg_lib.py` shared by SMG + all five castle weapons):**
  - `BEVEL_SCALE=0.62`, `BEVEL_SEGMENTS=1`, `SHARP_MAX=31°`: multi-segment soft fillets replaced by crisp single chamfers; machining edges are cut sharp while curved cylinders stay smooth.
  - `LOFT_X_N_SCALE=2.3`, `LOFT_N_SCALE=1.7`: lofted stocks/fore-ends/grips move from puffy superellipse (n≈2.5) to near-rectangular slab sections (n≈5.8 long axis, ≈4.2 grips) with tight corners, matching the harder wood silhouettes of the concept art.
  - `cylinder` bevel widths scaled down as well; `build_smg.py` resmooth angle clamped to the sharp limit.
- **Material realism (`smg_materials.py`, baked into BaseColor atlases):** stronger metal patina noise variation, wider/brighter edge wear band on pointiness, darker/contrastier wood grain lines, stronger blotch variation and edge wear — makes the low-poly baked weapons read as worn wood/brass/blued steel instead of flat toy colors.
- **Rebuilt assets via Blender MCP + bake/export:** all six high-poly models rebuilt via MCP (`pistol 43,940`, `sniper 67,412`, `shotgun 38,240`, `lmg 60,512`, `rifle 95,348`, `smg 137,160` tris), re-baked to 1024 BaseColor GLBs (`pistol 447KB / 6,764 tris`, `smg 1.11MB / 21,130`, `sniper 521KB / 8,098`, `shotgun 380KB / 5,552`, `lmg 615KB / 9,508`, `rifle 626KB / 9,920`), finalized to `T_*_BaseColor`, and all six clay menu icons + small PNG/SVG silhouettes regenerated (mean ~[75,75,74], fixed tall-pistol icon framing).
- **Rifle tuning:** `M1 Regent` fireInterval 0.22→0.33s, body damage 60→80, reserveMags 3→4 (8+32 total). 3× headshot = 240. Docs/tests updated; touch hold-fire cadence now 0.33s.
- **Verification:** tsc clean, 191 tests pass, build + UI audit PASS, in-game SMG/rifle hip + ADS screenshots verified (no errors).


## Phase 43 — Hip-fire rear-stock bias + bots hold aimed stance

- **First-person hip pose (all six weapons):** rear stock/butt moved left toward screen centre while preserving the bore-axis convergence point with the crosshair plane. Each `WEAPON_VIEW_CONFIG[*].hip` reduces yaw and compensates x with `x' = x * tan(ry') / tan(ry)` (same z/y/roll), so the barrel line still passes the exact same crosshair-plane point: e.g. rifle/shotgun/sniper hip x 0.205→0.180, yaw 0.22→0.194; SMG 0.19/0.26→0.166/0.228; LMG 0.2/0.2→0.176/0.177; pistol 0.205/0.2→0.171/0.168. Rear tail shifts roughly 3.7–3.9cm left in model space; muzzle shifts only ~1cm for long guns (~2.8cm pistol) and stays converged on crosshair. **ADS configs untouched**; transitions interpolate to the same ADS pose.
- **Bots hold aiming stance:** `Bot.update` now always passes `aiming: true` to the rig (previously only when a target was visible), so bots patrol/walk/idle with the weapon shouldered in aimed posture instead of low-ready. Target pitch/yaw layering still applies when engaging; reload still lowers/cants the gun; zombies keep their existing low-ready behavior.
- **Verification:** 191 tests, tsc, build, UI audit PASS; desktop screenshots of all six hip poses + ADS + a raised-aim bot verified with no runtime errors.
