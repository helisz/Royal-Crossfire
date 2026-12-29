# Royal Crossfire

- **Touch action cluster:** FIRE/RELOAD/JUMP small buttons now orbit tightly around the big AIM button (cluster 1.33×AIM wide / 1.37×AIM tall; FIRE lower-left, RELOAD upper-left, JUMP above); FIRE gained a crosshair icon so every button shows icon + caption; captions enlarged from ~5px to ~7–9px visual.
- **Hard-surface weapon modeling pass:** all six steampunk weapons (M1 Regent, Rattler SMG, P-9, Longshot 90, Rustbore 12, M250 Butcher) were rebuilt in Blender via MCP with a shared hard-surface realism profile: single-segment chamfers at 0.62× previous width instead of multi-segment rounded bevels, sharp-edge clamping at 31° to keep machined edges crisp, squared-off loft superellipse sections for wood stocks/grips/fore-ends (n×2.3 along gun length, ×1.7 on grips), and stronger baked patina/edge-wear/wood-grain contrast. All high `.blend`s, low GLBs and clay menu icons were regenerated.
- **Hip pose & bot aim stance:** all six first-person hip poses bias the rear stock toward screen centre while keeping the barrel axis converged on the same crosshair point (ADS unchanged); TDM bots now keep their weapon shouldered in an aimed stance while patrolling and fighting.
- **Universal 3× headshots:** every weapon (`HEADSHOT_DAMAGE_MULT = 3`) now deals 3× damage on headshots for players, bots and zombies (previously per-weapon 1.5–2×).
- **M1 Regent rifle (TDM all-class primary):** steampunk M1 Garand built via Blender MCP (`blender/castle_weapons/build_rifle.py` → `rifle_castle.glb`, 95.3k high / 9.9k low tris, baked 1024 BaseColor; `rifle_bolt` + `rifle_clip` moving parts) with carved walnut stock, brass clockwork gears/gauges, copper pipes, raised peep sight and 8-round en-bloc clip. 80 dmg (3× headshot = 240), 8/32 ammo, 0.33s semi-auto cadence, 2.2s reload, 120m, ADS iron sights. Available to all three classes in the armoury and randomly equipped by bots; TDM only (excluded from Zombie). Touch FIRE holds to repeat fire while mouse/gamepad remain single-shot per press; the last round plays a crisp `rifle_ping` en-bloc clip “ding” and triggers a clip-eject reload animation.
- **Vitals frame & dark empty track:** health/shield bars now use the ammo plaque’s ink + brass double-border frame (`padding 2px`, inset brass ring + ink line, 1px ink drop shadow); depleted gauges show a deep ink-black (`#2B241E`) track instead of slate grey, so lost health/shield is obvious. Heights adjusted to keep fill thickness (desktop shield 14 / health 22; touch pre-scale 16 / 23).
- **Weapon color/lighting fix:** weapon GLB mesh materials are cloned per instance (`cloneMeshMaterials`) so FP sunlit and bot rim shaders no longer collide on shared template materials; removed the non-SMG `0.82` darken tint; rewrote the sunlit toon shader to be multiplicative (preserves painted albedo hue, brightens/warms sun side, darkens shadow side, small specular/rim) instead of adding unmodulated white light. Restores Pistol/Shotgun/SMG/Sniper/LMG and first-person arm colors with dynamic sun/shade response.
- **HMG ADS crosshair:** the heavy machine gun now keeps the complete hip-fire crosshair (center dot + four ink bars, same styles/sizes) throughout ADS instead of hiding it or showing only the dot during raise/reload; other ADS weapons keep their existing dot-only/3D-optic behavior.
- **HUD health bar:** shorter and taller — desktop bars 172→136px wide (`min-width` 186→152px), shield 10→12px, health 14→19px; touch bars min(300px,38vw)→min(280px,36vw), shield 7→13px, health 11→20px (live mobile combat 0.8×). Vitals are flat solid fills (desktop brass health / blue shield; touch solid red health / blue shield), no gradients.
- **Mobile combat UI scale:** touch battle HUD/controls default to 0.8× during live play; menus/pause/class/results unchanged.
- **Recon class art:** replaced with supplied 1344×756 artwork.

*Where crowns are forged in fire.*

A single-player browser FPS built with React, TypeScript, three.js, and Vite. Two modes, five maps, five steampunk guns, three TDM classes, throwables and skills, desktop and touch controls, and a compact mobile-first interface. Every mode and map uses the castle knight characters and the five castle steampunk weapon models.

**Live demo:** https://helisz.github.io/Royal-Crossfire/

**Android APK:** https://helisz.github.io/Royal-Crossfire/capacitor/royal-crossfire-android.apk

## 版本号发布约定

- 首页版本号由构建时的 Git 提交自动生成，使用 UTC+8 时间和短提交号，例如 `2026.12.29.0944-abcdef0`，每个提交都有对应标识。无 Git 元数据时显示 `development`。
- 主界面左下角显示的版本号用于确认设备实际加载的提交。

## Play

Desktop needs Chrome or Edge with WebGL 2 and a mouse and keyboard. Touch play is supported on landscape Chromium-based tablets and phones. Node.js 22.12+ is only required for local development.

The signed Android APK is a Capacitor shell around the live demo. It needs Android 7.0+ and an internet connection, and opens in immersive landscape fullscreen. Build and signing notes are in [capacitor/README.md](./capacitor/README.md).

```bash
npm install
npm run dev
# http://127.0.0.1:5173/
npm run build
npm run preview
# http://127.0.0.1:4173/
```

Other scripts: `npm run typecheck` and `npm test`.

Force a control mode or expose debug state with URL switches:

- `?touch=1` forces touch input; `?touch=0` forces desktop input.
- `?debug=1` exposes the game and store on `window` as `__royalCrossfire` / `__royalCrossfireStore`.

The production site is deployed by `.github/workflows/deploy.yml` on pushes to `main`. The Vite base is relative, so the build works from any subpath.

**Branding notes:** the game is Royal Crossfire everywhere — title/crest, favicons, social thumbnail, docs, package metadata, Android shell sources and storage keys. Preference keys use the `royal-crossfire:` prefix, so saved settings from pre-rebrand builds reset once. The committed Android APK has been rebuilt as a signed release with the Royal Crossfire app label, package id `io.github.helisz.royalcrossfire`, new parchment/brass launcher icons and splash screens (SHA-256 in `capacitor/README.md`).

## Match flow

- **Title:** the illustrated Blue-vs-Red knight battle backdrop (`src/assets/main_menu_bg.webp`), a +35% Royal Crossfire crest, the two-line centered **ROYAL / CROSSFIRE** title, *"Where crowns are forged in fire."*, a centered red **PLAY** button, and top-right fullscreen, settings, and help icons.
- **Mode selection:** choose **TDM** or **ZOMBIE** from two mode cards.
- **Map selection:** the left column is headed **MAP LIST** and contains only maps for the selected mode; the right column is headed **GAME OPTIONS** and holds one dark-blue frosted panel. TDM shows Difficulty, team-size rows, squad presets, and kill/time limits; Zombie shows Difficulty. TDM defaults to Normal, 5v5, 60 kills, and 5 minutes; its kill limits are 15/30/45/60/90/120, and **RESET DEFAULTS** at the bottom restores Normal, 5v5, 60 kills, and 5 minutes without changing the selected map. All options are visible at once.
- **TDM class selection:** **DEPLOY**, **RESTART**, and **PLAY AGAIN** open the class picker before the countdown. It lists Assault, Support, and Recon with their guns, throwable, skill, cooldown, and a short description. Confirm to start the match; Back returns to the screen underneath. The chosen class is remembered.
- **Deploy:** confirming a TDM class, or pressing **DEPLOY** in Zombie, starts a three-second deep-blue fade showing the mode and map. Movement, weapons, bots, throwables, and objective clocks stay frozen; the normal HUD and touch controls appear when the fade ends.
- **In-game class change:** TDM has a class button just left of the pause button on touch, a `B` shortcut on desktop, and **CHANGE CLASS** in the pause menu. Opening the picker pauses the match. The selection is pending and only takes effect on the next respawn; the current life keeps its guns, throwable, and skill. The HUD shows **NEXT LIFE: CLASS** while a change is pending.
- **TDM death camera:** while down, the camera moves to a collision-safe third-person view behind the bot that scored the kill and follows that bot as it moves. Self-kills and Zombie deaths keep the body-fall camera. Respawning restores the first-person view.
- **Pause:** **RESUME** sits in the same action row as **RESTART** and **QUIT**, right-aligned. The pause panel also shows the current class and a **CHANGE CLASS** button. Settings are always visible.
- **Results:** TDM always shows the full scoreboard; Zombie runs show their run summary. TDM results put **MAP SELECT**, **MENU**, and **PLAY AGAIN** in one right-aligned row, with **PLAY AGAIN** rightmost; **RETRY** for Zombie stays fixed at the bottom-right, and **MENU** returns to the title screen. **MAP SELECT** reopens the map-selection/DEPLOY screen with the current mode, map, and match options still selected; Back goes to mode selection.

## Modes and maps

| Map | Mode | Size | Description |
|---|---|---:|---|
| Castle Defense | Team Death Match | 50×50m | A dry-moated stone castle links a vaulted B hall to a well courtyard and A-site ramparts. Listed first and selected by default and the visual centerpiece of the illustrated style. |
| Ice Arena | Team Death Match | 60×40m | A frozen rink funnels every fight around its central fountain. |
| Shipment | Team Death Match | 40×40m | A tight shipping-container arena built around a central four-container cross. |
| Italian Town | Team Death Match | 72×48m | A wide sunlit piazza connects the harbor quay to the castle ramps. |
| Spooky House | Zombie Survival Night | 24×18m | A dark manor hides narrow rooms, boarded windows and blind corners. |

### Team Death Match

Blue (you plus friendly bots) fights red bots. The default is 5v5; team sizes range from 1v1 to 10v10 with presets for 1v1, 3v3, 5v5, and 10v10. The match ends at the kill limit or when the timer expires, and the higher score at the end of the timer wins.

Each TDM life uses one class. Slot 1 is the pistol, slot 2 is a player-selected primary, the class throwable uses `G`, and slot 3 is the class skill. Bots retain their class's default primary:

| Class | Slot 1 | Slot 2 (spawn) | Throwable | Skill (cooldown) |
|---|---|---|---|---|
| Assault | P-9 Sidearm | Player choice | Frag Grenade ×1 | Adrenaline (15s) |
| Support | P-9 Sidearm | Player choice | Frag Grenade ×2 | Ammo Cache (15s) |
| Recon | P-9 Sidearm | Player choice | Flashbang ×1 | Mark (20s) |

Difficulty changes bot behaviour, not player health or damage. Bots are assigned a random class at spawn and again on respawn; a bot fields its class's slot-2 gun and uses that class's throwable and skill. Bots and the player use the castle knight models (blue/red) on every map; all five guns use the steampunk castle models.

### Characters

- **Blue team — castle knight:** blue-and-silver plate armor with a closed helmet, blue tabard and cape, and blue team rim lighting (`armor_castle.glb` / `armor_castle_hi.glb`).
- **Red team — castle knight:** the same knight armor recoloured to deep crimson cloth for the Red team. Used by TDM red bots and the Zombie player's first-person gauntlets.
- **Zombies:** **Walker** in a torn grey-brown work shirt with rope belt, mismatched hollow eyes and glowing shoulder/back pustules; **Runner** — visibly thinner, red `27` tank top, exposed ribs, glowing orange veins, bandages and sneakers; **Spitter** — bloated glowing green acid throat/chest sac over a stained yellow apron, dripping acid pustules; **Butcher / Brute** — a huge 2.9m boss with red eyes, blood-stained apron, chains, cleaver, spiked bracers and back pustules, who breaks in through the front door.

### First-person arms

Every mode now uses dedicated, fully articulated castle knight first-person gauntlets:

- **Blue TDM:** blue knight gauntlets (`fp_arms_knight_blue.glb`).
- **Red TDM / Zombie:** red knight gauntlets (`fp_arms_knight_red.glb`). The Zombie protagonist uses the red knight.

Hands have five fingers with three joints each, wrap every weapon's actual grip/fore-grip, and animate through ADS, trigger squeeze, magazine/shotgun/sniper/bolt reloads, per-shot shotgun pump and grenade pin-pull/throw. See [blender/fp_arms/README.md](./blender/fp_arms/README.md) for the full pipeline and measurements.

### Castle steampunk weapon set & firing FX

Every player and bot weapon in every mode (TDM and Zombie) uses the five castle steampunk GLBs built from the four design sheets (Pistol / Sniper / Shotgun / Heavy Machine Gun) plus the existing steampunk SMG:

- **Steampunk Pistol:** octagonal heavy barrel, brass muzzle/bands, under-barrel plunger, exposed revolver cylinder/slide, two pressure gauges, copper pipe loop, ornate trigger guard and walnut grip-magazine cassette.
- **Steampunk Sniper:** slotted muzzle brake, copper cooling coil, walnut fore-end, side-gauge/valve receiver, long brass-ringed scope and walnut stock with embedded gauge.
- **Steampunk Shotgun:** twin tubes, slotted heat shield, walnut pump fore-end, side loading port, lever loop, pressure gauge and visible red 12-gauge shell during shell-by-shell reloads.
- **Steampunk HMG:** flared muzzle, finned barrel jacket, wooden carry handle, folded bipod/support tube, brass ammo box with side belt cartridges, gauges/copper pipes and walnut stock.

The five guns (~1.8 MB total, 5.3k–21k tris each, one baked 1024² albedo atlas each) are preloaded for every match and replace the old procedural/imported weapon models for players and bots on all maps. Full pipeline, pivots, reload poses and stats: [blender/castle_weapons/README.md](./blender/castle_weapons/README.md).

**Muzzle flashes & firing FX:** firing effects live in `src/game/muzzleFlash.js` — additive star-flare/halo sprites, flying golden embers, drifting smoke wisps, a lingering muzzle heat glow, richer per-weapon light/intensity tuning and a warm amber castle palette (sniper included). The cel-shaded cone petals/ink outline, ADS behaviour and sniper scope-in flash are preserved. Preview at `/muzzle-flash-preview.html`.

### Zombie Survival Night

You are the only survivor in Spooky House and have one life. Eight windows and the boarded front entrance are entry points. Walkers, runners, spitters, and a brute every fifth wave attack the house, and the exterior graveyard is out of bounds.

Two seconds after the last zombie falls, a 1.5-second fade to dark shows **WAVE X COMPLETE**, then the shop opens. Spend points on weapons, reserve ammo, and health, then start the next wave; starting it plays a 1.5-second fade back in showing **WAVE X START**. Kills and wave clears pay points; the wave-clear bonus is 50 + 25 × wave. Spitter goo collides with walls and furniture along its arc, splashes there, and cannot damage the player through cover; the splash also checks line of sight to the player.

- Shop order and prices: Rustbore 12 500, Rattler SMG 800, Longshot 90 1200, M250 Butcher 1800.
- Ammo refills: P-9 50, Rattler 90, Rustbore 125, Longshot 150, Butcher 200.
- Health refill: +100 for 100 points.
- Zombie difficulty scales wave size, enemy health, damage, and speed.
- Zombie does not use TDM classes, throwables, or skills; slots 1–5 are its five owned guns (P-9 start + four shop guns).
- Press F1 to draw bullet hitboxes, player colliders, and out-of-bounds walls.

## Classes and abilities

- **Adrenaline (Assault):** restores 75 health to the caster and 50 health to living allies within 10m, capped at 100.
- **Ammo Cache (Support):** refills the caster's class magazines, reserves, and throwables. Living allies within 10m refill their current magazine. If a Support bot casts it, a nearby player also gains one grenade (up to the player's class maximum).
- **Mark (Recon):** marks all enemies alive at cast for 5 seconds, then fades over 3 seconds. Marked enemies get a red overhead dot that renders through walls and appears on the minimap. Marks drop if the enemy dies; enemies that respawn afterward are not marked. Only blue-team marks are visible to the player.
- Ally radius is 10 world units (the character model is about 1.75m tall; 10m is roughly 5.7 body heights). Ally effects ignore walls.
- Cooldowns start on activation, freeze while the match is paused, and reset on respawn. A pending class gets a fresh skill cooldown and throwable inventory when it becomes active.
- Skills are usable while alive; healing and refills are capped, and using a skill at full health still starts its cooldown.
- Activating a skill shows a top-centre callout: the effect is the large headline (`+75 HP`, `AMMO REFILLED`, `ENEMIES MARKED`) and the skill name sits smaller beneath it.

## Throwables

Both throwables use a three-second fuse, ballistic flight with floor/wall bounces, and trigger line-of-sight cover checks from the blast to the target. Friendly units are excluded. The player can damage or blind themselves at half effect; bots are not hurt or blinded by their own throwables.

- **Frag Grenade:** within 5m the base damage is 100; from 5m to 10m it falls linearly to 0; beyond 10m it does nothing. Self-damage is ×0.5, so a full-health player takes 50 at the centre. A lethal blast credits a kill, score, and feed entry with a grenade cause; a self-kill counts as a death but awards no enemy score.
- **Flashbang:** if the target is facing the blast within a 60° half-angle cone and has line of sight, targets within 5m get a 3s whiteout plus a 2s fade; targets from 5m to 10m get 1s plus a 1s fade; beyond 10m there is no effect. Self-duration is ×0.5 for both phases. Enemy bots are blinded for the full-white phase (no targeting or firing) and can be flashed by the player or blue bots; the player's screen whites out from enemy or self flashbangs. Blue-team flashbangs do not flash the player. A player facing the blast takes the self-halved durations.
- Throwables are used directly: desktop `G` throws the current class throwable and `4` activates the skill; touch uses the **FRAG / FLASH** and **SKILL** buttons immediately left of the weapon strip.

## Weapons and ammunition

| Weapon | Role | Magazine | Reserve bullets (TDM / Zombie) |
|---|---|---:|---:|
| P-9 Sidearm | Semi-auto sidearm | 12 | 48 / 96 |
| Rattler SMG | Full-auto SMG | 30 | 90 / 180 |
| Longshot 90 | Bolt-action sniper | 5 | 10 / 20 |
| Rustbore 12 | Shotgun | 6 | 24 / 48 |
| M250 Butcher | Light machine gun | 80 | 160 / 320 |

TDM class loadouts are listed above; the TDM shotgun fires eight pellets per trigger. Zombie Survival starts with the P-9 and unlocks the other four weapons in the shop. All five weapons use the castle steampunk GLB models in every mode and map; the old procedural/cartoon and Destiny weapon models have been removed.

The five first-person/bot weapon models are `pistol_castle.glb`, `smg_castle.glb`, `sniper_castle.glb`, `shotgun_castle.glb` and `lmg_castle.glb`, loaded by `src/game/weaponGlbModels.ts` and built by `src/game/weaponModels.ts`. Reload parts: `pistol_slide`/`pistol_magazine`, `smg_magazine`, `sniper_magazine`/`sniper_bolt`, `shotgun_pump`/`shotgun_shell`, `lmg_magazine`/`lmg_bolt`.

## UI palette, geometry & touch system

`src/styles/base.css` + `src/styles/ui-spec.css` enforce a single locked design system across the title, mode/map select, class/loadout, match HUD, pause/settings, results, shop, modals and boot screens:

- **Strict palette (8 tokens only):** `--ink-line #2B241E`, `--parchment-bg #EFE5CE`, `--parchment-shade #D6BE96`, `--brass-main #B89455`, `--brass-dark #8C6C38`, `--team-blue #3B608C`, `--team-red #A63A32`, `--slate-muted #6F7C88`. Legacy theme variables alias these tokens; no neon colors, pure black/white fills, glassmorphism blur, or blurred drop shadows remain in the UI. Blue is always team-blue; red/damage/FIRE-accent is always team-red; disabled states are slate-muted at 55% opacity.
- **Comic ink surfaces:** every card, plaque, button and badge uses a 2px ink border, brass inner bevel (`inset 0 0 0 3px var(--brass-main), inset 0 0 0 4.5px var(--ink-line)` on round controls / `2px / 3.5px` on plaques), hard `2px 2px 0 var(--ink-line)` offset shadow and optional brass corner rivets (`.hud-plaque::before`). Pressed states shift `translate(2px, 2px)` and drop the offset; transitions only animate transform/opacity (`≤110ms`).
- **Locked geometry:** primary CTAs `.ui-play/.ui-cta/.ui-btn--primary` height `clamp(44px, 6.8vh, 56px)`, min-width `160px`, padding `0 24px`, radius `4px`; secondary/nav `.ui-btn/.ui-badge` height `clamp(38px, 5.8vh, 48px)`, padding `0 16px`; icon utilities `.ui-icon-btn` 44×44; topbar & scoreboard height `clamp(44px, 7.5vh, 60px)`; slot cards `.slot-card` 1:1 with 60% icon box and fixed corner key badge; circular touch controls `--fire-size: clamp(72px, 14vw, 96px)` for FIRE/AIM and `--btn-size: clamp(52px, 10vw, 68px)` for RELOAD/JUMP with a 10px gap.
- **Locked type scale:** Hero title Cinzel 900 `clamp(1.75rem, 4.2vw, 3rem)` (logo, victory/defeat banner, HUD event banners, death/wave banners); screen/section headings EB Garamond 700 `clamp(1.125rem, 2.2vw, 1.5rem)` (page, modal, pause, map/mode/class/shop titles); body EB Garamond 600 `clamp(0.875rem, 1.6vw, 1rem)` max `62ch`; button labels/tabs Barlow Condensed 700 `clamp(0.8125rem, 1.5vw, 1rem)` single-line ellipsis; telemetry Barlow Condensed 800 `tabular-nums`; comic SFX Bangers 400 with `paint-order: stroke fill` only on kill callouts outside interactive buttons.
- **Mobile-first & Capacitor ergonomics:** all HUD/menu layers respect `var(--safe-top/right/bottom/left)` (`max(12px/14px, env(safe-area-inset-*))`); touch HUD keeps top utilities clear of the centre reticle, bottom thumb clusters inside the bottom-right arc with ≥10px gaps, weapon/slot dock and SWAP flanking the centred ammo plaque, health track `--slate-muted` with `--brass-main` fill (turns `--team-red` below 30% HP), and coarse/touch controls enforce ≥44px hit targets. Modals and menus use `100dvh` bounds with internal scrolling; `touch-action: manipulation` and no hover-only critical actions.
- **Shared primitives:** `src/ui/primitives.tsx` exports `HudPlaque`, `ActionButton`, `SlotCard` and `TouchKnob` wrappers backed by the shared CSS primitives (`.hud-plaque`, `.slot-card`, `.hud-btn-circle`, `.hud-btn-fire` / `.action-button`). DOM colour/shadow audits are clean in headless Chrome (0 off-palette colours, 0 blurred UI shadows, 0 backdrop filters).

## Ligne Claire texture, cloud & weapon icon pipeline

- **GLB texture repaint (`scripts/repaint-textures.py` + `scripts/finalize-glb-textures.py`):** the first stage repaints base-colour maps with flat gouache ramps, warm-umber ink contours, restrained hatching, seamless paper grain and large-scale painted wash that breaks up tiling repetition, plus dedicated hero passes for the knight armor (flat team blue, crisp cream lion, clean steel, muted leather) and the SMG atlas (walnut, warm brass, cool steel). `armor_castle.glb` / `armor_castle_hi.glb` preserve the authored blue cloth hue for the red-team runtime hue-rotate. The second stage strips the now-unused normal/ORM maps (previously 45–62% of embedded texture bytes), sets flat hand-painted roughness/metallic factors, prunes orphaned textures/images/samplers/bufferViews and renames all base maps to `T_<Asset>_BaseColor`. `de_castle_mobile.glb` downsamples large tiling maps to a 512px mobile budget. Full naming, budgets, atlas notes and validation checklist: [docs/texture-pipeline.md](./docs/texture-pipeline.md). Requires Python 3 + Pillow + numpy and source GLBs with the original map names (restore source assets before re-running the repaint stage; `--backup-dir /tmp/rc-glb-orig` keeps the pre-repaint originals).
- **Flat ink-line cumulus sky:** `World.ts` (castle / ice arena / shipment) and `buildItalianTown.ts` draw deterministic overlapping-lobe cumulus clusters with flat cream/sand two-tone directional shading (sun-facing side lit from the actual sun azimuth), sepia ink contours, and cooler deeper-blue zeniths. Low-tier/touch maps (`lowSky` uniform) use a single-layer 3-lobe cloud LOD (about 6× fewer lobe evaluations) while desktop High/Balanced uses both cloud banks and all five lobes. The sky is a `ShaderMaterial`; `meshBatch.ts` skips shader materials so batching/tier culling cannot merge or hide the sky dome.
- **Weapon icons:** transparent side-view renders based on the five in-game GLB models are stored in `public/guns/{pistol,smg,sniper,shotgun,lmg}.png`. Matching monochrome outline SVGs and smaller PNG/SVG variants are provided under `public/guns/small/`. The HUD, loadout, kill feed, scoreboard and shop share these assets.
- **Gameplay art direction pass:** stronger team-coloured rim light makes factions readable at distance; Italian Town's neon accents were replaced by brass/team-blue/team-red, and heraldic crests decorate the results board and zombie shop. Class back banners were removed after playtest feedback (the knight silhouette stays clean).
- **Bot pathfinding & anti-stall:** `pickAdvanceGoal` now only accepts goals with a real nav path (with a whole-map `NavGrid.randomPoint` fallback), `planPathTo` reports failure so unreachable goals are dropped instead of retried forever, chase mode falls back to lane advance when a visible target can't be pathed, and a global movement watchdog (`recoverFromStuck`) sidesteps open space + repicks a reachable goal after ~0.65s of being pinned (strafe/chase/advance/investigate). `moveToward` also slides perpendicular around corners; base goal-hold pauses were shortened so bots keep moving.
- **Castle collision fixes:** added solid colliders for the 6 B-hall wall pilasters and smooth circle colliders (+ ray boxes for bullets) for the 6 B-hall pillars (players/bots can no longer walk through them); A-site basin replaced its square box blocker with a round circle collider (+ ray box); ruined-wall colliders are now segmented to follow the jagged ruin heights instead of forming a full-height invisible block above low crumbled ends. Colliders 328→368; circles 13→69 (12 towers + pool + 6 pillars + basin + 31 barrels + 18 boulders); barrels/boulders also switched from square boxes to smooth circles (+ ray boxes); towers/pool remain unchanged.
- **Castle foliage brightness:** edge trees looked near-black because the foliage source textures (mean sRGB luminance 17–24) and repaint ramps produced ~8% brightness albedo. Regenerated `foliage/foliage_light/foliage_dark` source textures and brightened the `FOLIAGE` repaint ramps/presets (final GLB foliage mean luminance ≈63–88, ~3× brighter), rebuilt desktop/mobile blends + GLBs through repaint/finalize (9.62MB / 7.03MB).
- **Background music:** added the supplied `intro.mp3` (61s) and `battle.mp3` (122s) as looping tracks in `src/game/music.ts` (`src/assets/audio/`). Intro plays on the main menu, pre-match class picker, results and any non-battle screen, and resumes from its paused position after a battle without restarting; it resets to 0 only when returning to the main menu. Battle track starts from 0 when a match begins, continues through pause/live class picker/zombie shop/wave curtain at half volume, and stops back to 0 at battle end. Music follows the Master volume (base gain 0.6 × master), preloads at boot, and unlocks on the first pointer/key gesture alongside SFX.
- **Touch action cluster reference layout:** the bottom-right touch buttons now follow the tactile reference image — AIM is the large bottom-right button, JUMP sits above AIM (centred), RELOAD is upper-left of AIM and FIRE is lower-left of AIM (offsets proportional to AIM: JUMP 1.24×AIM up; RELOAD 0.96×AIM left / 0.87×AIM up; FIRE 1.177×AIM left / 0.184×AIM down). The SWAP button stays beside the ammo plaque outside the cluster. All four action-button labels are halved: RELOAD/JUMP/FIRE ~5–6.5px and AIM ~6–7.6px at 844px width; touch editor defaults and audit geometry updated to match.
- **3-2-1 countdown styling:** the pre-match countdown numeral is now team red (`--team-red`) with a hard ink shadow, and the meta text above it (TDM / ZOMBIE · map name plus separator and crown/skull icon) uses light parchment (`--parchment-bg`) in the display title font (`--font-display`/Cinzel) with ink outline shadows for readability.
- **Class menu simplified:** removed the three tab taglines (CLOSE THE DISTANCE… / KEEP THE SQUAD… / SEE FIRST…), the selected-class header tagline next to the class name, and both weapon-card description paragraphs (short gun / main gun blurbs); icons, class names, weapon names/stats, throwable/skill cards and DEPLOY remain.
- **COD-style TDM respawns:** red/blue team pads are now used only for the initial opening spawn of a TDM match. Every later player/bot respawn uses `src/game/tdmSpawn.ts` over a whole-map walkable candidate pool (built from the nav grid, flat + 8-direction open-space scored), prioritizing near living teammates, strongly avoiding living enemies (distance + facing + line-of-sight raycast penalties), favoring open ground, enforcing separation from living actors, avoiding recently used spawn points for 7s, and facing the nearest enemy on spawn. Initial pads remain fixed per team; zombie respawns are unchanged.
- **HMG zoom crosshair:** the heavy machine gun (LMG/Butcher) now hides the HUD crosshair once ADS raise passes 70% on every map, including de-castle (previously the de-castle iron-sight exception kept the dot visible while zoomed); de-castle SMG/pistol/shotgun iron sights still keep the crosshair, and sniper behavior is unchanged.
- **Castle ground railings removed:** all 8 ground `cheval_de_frise` barricades, the 2 ground-level `fence_row` railings (west/east outer banks) and the non-colliding Main Gate bridgehead wooden barricade were deleted from `build_castle.py`; only the high north-rampart fence stays. Rebuilt desktop/mobile blends and GLBs (9.6MB/141.3k tris and 7.0MB/99.8k tris) through the repaint+finalize texture pipeline; colliders 338→328 and `castleColliders.ts` regenerated.
- **UI scale fit fix:** the title-screen background moved out of the zoomed `.ui-layer` into an unzoomed `.title-backdrop` so it always covers the full viewport at any UI scale (no blank band below the art). `.ui-layer` now derives `--ui-vh`/`--ui-vw` (viewport ÷ `--ui-scale`) and modals, pause panel, overlays, menus and legacy panels use them for max-height/width constraints so nothing extends past the screen; modal bodies/settings/pause mains/class details/overlays scroll when content exceeds the effective viewport. The title menu compacts its logo/title/CTA via `--ui-vh`, makes the version label part of the flow, and scrolls when needed so PLAY and the version stay visible at 140–200% scale.
- **Audio tuning & bugle calls:** all five weapon reports run through an added low-pass + low-shelf shaping bus (`lowpass` 1500–2700Hz, `lowShelf` +4–8dB) with stronger sub thumps and softened metallic rings for a duller, heavier black-powder character. Spent casing drops were raised in pitch with brighter partials and quick high-band ticks for a crisper brass tinkle. Added two distinct synthesized bugle calls (natural-harmonic C/E/G brass with scoop, breath, vibrato and courtyard reverb): a 4-note rising countdown call (`bugle_countdown`) after the 3-2-1 countdown completes, and a 5-note falling match-end call (`bugle_end`, slightly lower/tuned down on defeat) replacing the old match-end jingle.
- **Class-select art & preloading:** the three class picker backgrounds were replaced (in TDM_CLASS_ORDER: assault → support → recon) with the supplied Ligne Claire illustrations converted to ~190KB WebP (`class_assault/support/recon.webp`). All three are fetched and `Image.decode()`-d at app boot (`src/ui/classBackgrounds.ts`, invoked from `main.tsx` and awaited in `ensureAssets`) and rendered as eager `<img>` layers, so opening the picker and switching tabs only crossfades opacity without network/decode hitches. Removed the expensive full-screen `filter` / `mix-blend-mode` / scale-transform transition on the backdrop and replaced the dark scrim with a light parchment gradient so the artwork reads cleanly on the left. (Attachments 2 and 3 are byte-identical, so support and recon currently share the same image; see `docs/iterations.md`.)
- **Cape clearance:** character capes now carry a small upward/backward rest bias in their swing target (`capeSwingTarget` base `-0.055 → -0.13` rad, clamp floor `-0.9`) so the hem lifts a little away from the legs/tabard during idle, walking, aiming and landing instead of intersecting the body.
- **Pause / death action buttons:** CHANGE CLASS is now a parchment secondary button (ink text, brass/ink ring, never team-red) in both pause and death overlays; death-overlay CHANGE CLASS and RESPAWN NOW share the same column width (both 100% of the actions column), and RESPAWN NOW is taller (56px vs 44px) for clear primary emphasis.
- **Touch HUD & control layout:** touch mode now shows the radar minimap at top-left (fullscreen moved beneath it), shows the FPS plaque at bottom-left when enabled, stacks the narrower kill feed below the minimap/fullscreen, and uses a radial action cluster: AIM keeps its full size and shifts left (~50px), while FIRE / RELOAD / JUMP shrink to half of AIM's diameter (minimum 44px) and orbit AIM at radius AIM/2 + satellite/2 + 2px (FIRE left, RELOAD top, JUMP right). Kill-feed rows on all layouts use tighter padding/gaps and smaller weapon/headshot icons.
- **ADS viewmodel framing:** pistol ADS lowered (`ads.pos.y -0.036 → -0.072`, x `0.006`) so the top of the slide/sight meets the reticle centre; LMG ADS no longer centres — it stays lower-right (`[0.165, -0.172, -0.58]`, 25% closer than hip, scale 1.04) with yaw/pitch (`[0.09, 0.16, 0.02]`) converging the muzzle line through the centre dot, while camera zoom/ADS accuracy remain unchanged.
- **Scoreboard polish:** the top HUD score plaque narrowed from 478→404px with a 96–132px center timer column; BLUE/RED labels now sit 8px from their shields instead of being pushed to the far edges (`justify-content:center`); shield score digits are raised 3px (2px compact) so they visually centre in the tapered shields.
- **BF1-style kill confirmation:** the kill popup skull icon shrank from 68→42px (34px touch) and its Bangers label from 38px max to 20px max (15px min); each kill appends its own skull to a horizontal row (`kill-skull-row`) with an independent fixed 1.9s lifetime, so multi-kills show multiple skulls that expire one by one without refreshing older ones. Multi-kill streak window is 1.8s and the score shown after the streak label is cumulative across the streak (100 per kill, +50 per headshot; e.g. DOUBLE KILL +200, TRIPLE KILL +350 with a headshot), evaluated by `applyKillToStreak()` with unit tests.
- **Castle layout polish:** B-hall indoor wooden barricade/railing removed and its crates/barrels moved to wall corners; all crates/barrels in Middle, Well and A courtyards hug wall edges/corners; Middle courtyard now has a round stone-rimmed water pool in the centre (5.76m outer diameter ≈ 1/3 of the 17.2m courtyard width) with circular player/bot collision, bullet ray collider and minimap marker; B-hall props also relocated to wall corners.
- **Heavier gait & pace:** player walk speed 4.68 m/s (was 5.2) and bot walk speed 3.825 m/s (was 4.25), both −10%; player sprint remains 7.3 m/s. Camera/viewmodel walk bob is slower and heavier (lower step cadence, deeper vertical sway, lateral roll/cant, longer stride spacing), acceleration/braking slightly softer, and bots use a longer 1.42× stride cycle, deeper body compression, stronger torso/hip weight shift, head bob and slower planted turns.
- **No ADS aim highlight:** the old holosight enemy-silhouette highlight (screen-space outline pass + per-bot highlight layer) was removed entirely for every weapon; aiming only zooms/tights the reticle and never outlines enemies. `holoOutline.ts` and its render hook are gone.
- **Contrast & sun-reactive weapons:** the color-grade pass now applies a gentle mid-tone contrast lift (about +8–10%, pivot 0.18 linear) across every map; first-person weapons and gauntlets use a sunlit toon shader (`WEAPON_SUN_UNIFORMS`) driven by each map's real sun/moon direction in view space, adding angle-dependent warm key light, metallic specular/fresnel reflections, sky/ground bounce, and shadow-side/ground darkening so the gun visibly brightens when the sun is behind you and drops into rim-lit shadow when facing it.
- **Medieval-steampunk sound bank:** every weapon has a distinct layered black-powder / brass-mechanism report built in the offline synth: P-9 hand-cannon crack with brass cylinder ring, Rattler spring/ratchet repeater, Rustbore 12 bombard boom, M250 steam-valve repeater and Longshot rifle crack with long courtyard echoes. Each shot bakes a convolution reverb tail (generated impulse response with early reflections) with per-weapon decay/wet mix, plus a per-weapon spent-brass casing drop (five distinct multi-bounce tinkle buffers) scheduled shortly after firing; frag grenade and flashbang have completely separate multi-layer designs (deep debris boom + masonry rain vs sharp bright air crack + canister ring/shimmer).
- **Comic FX & onomatopoeia:** frag grenade and flashbang detonations spawn XIII-style hand-inked comic burst callouts (`KA-BOOM!`, `KRAK!`, `BLAM!`, `FLASH!`, `FZZT!`, `WHITE OUT!`) at the blast location with pop/fade animation; blast spheres use flat palette fills, ink rim shells, parchment cores, brass shockwave rings and ink/umber smoke. Muzzle flashes use one brief hand-inked starburst sprite (parchment core, brass mid burst, team-red spikes, ink outline/halftone) with no lingering glow, embers or smoke — 45–75 ms total; bot flashes share the same sprite.
- **UI review fixes:** death-overlay copy is bright parchment with hard ink shadows; PLAY AGAIN/PLAY/RETRY closes the results board before opening the class picker; class tabs hover with dark ink fill + bright parchment text; primary actions (PLAY, DEPLOY, RESUME, CHANGE CLASS, RESPAWN NOW, PLAY AGAIN) use a team-red highlight fill with brass outline; toggles are parchment when off, brass-dark brown when on, with the stray outer brown ring removed; center HUD banners (e.g. `+75 HP / ADRENALINE`) are smaller borderless bright parchment text with hard ink shadows; pistol first-person viewmodel is 30% smaller and held further forward, with a smaller ADS scale; top/overlay headings (mode chip, mode selection, settings/how-to-play modal, pause, shop wave) are borderless Cinzel 900 headings at double size with no underlines or top-bar dividers. Victory/defeat results close whenever the class menu opens.
- **Automated regression:**
  - `src/ui/__tests__/uiSpec.test.ts` runs in `npm test` and statically locks the 8 palette tokens, CTA/topbar/touch/type tokens, no-neon/no-blur rules, the five icon files, WebP repainted GLBs, ink-line cloud shader hooks, ShaderMaterial batching guard and the committed APK checksum/docs contract.
  - `npm run audit:ui` runs the headless-Chrome visual-contract audit (`scripts/ui-audit.mjs`): palette/shadow/filter DOM checks across title, mode, deploy, settings, class, HUD, pause and results; hero/CTA/topbar geometry checks; and touch HUD overlap, reticle-clearance, ≥44px target and safe-margin checks at 1024×438, 667×375 and 844×390. Requires a built `dist/` (the script starts or reuses `vite preview` and a local Chrome/Chromium, overridable with `UI_AUDIT_URL`, `UI_AUDIT_PORT` or `CHROME_PATH`).

## Font system (local Google Fonts, OFL)

Royal Crossfire uses one typography hierarchy sourced from Google Fonts and bundled locally — no runtime Google Fonts requests and no reliance on system fonts in the Capacitor shell:

| Role | Family | Weights | Used for |
|---|---|---|---|
| Hero title / inscriptions | **Cinzel** | 700, 900 | Game logo, result banners, map/class names, major screen titles |
| Subtitles / body / modal titles | **EB Garamond** | 600, 700 (+ 600 italic) | Tagline, mode and map descriptions, modal titles, rules, weapon blurbs |
| HUD numbers / labels / buttons | **Barlow Condensed** | 600, 700, 800 | Scores, timer, ammo, FPS, weapon labels, touch buttons, settings controls |
| Comic SFX | **Bangers** | 400 | Kill callouts only (`HEADSHOT`, `DOUBLE KILL`, etc.) |
| CJK fallback | **Noto Serif SC / TC**, **Noto Sans SC / TC** | 500, 700 | Local UI-vocabulary subsets in `src/assets/fonts/` (about 0.8 MB total) |

- Tokens live in `src/styles/base.css`: `--font-display`, `--font-body`, `--font-hud`, `--font-sfx`; legacy `--display` / `--body` / `--ink-serif` / `--ink-ui` alias the same tokens.
- Utility classes `.typo-title-hero`, `.typo-subtitle`, `.typo-hud-number`, `.typo-hud-label`, `.typo-comic-sfx` implement the hierarchy; `src/styles/font-system.css` (loaded last) enforces it across HUD, menus, overlays and touch controls.
- All dynamic numbers (score, timer, ammo, FPS, counting stats) use `font-variant-numeric: tabular-nums`; Cinzel is never used for countdown, FPS or touch keys. Bangers is restricted to comic SFX and always uses `-webkit-text-stroke` with `paint-order: stroke fill`.
- Latin fonts are imported from `@fontsource/*` in `src/main.tsx`; Chinese fallback subsets are `@font-face` rules in `src/styles/fonts.css`. If new Chinese UI strings are added, re-subset the Noto UI vocabulary file with `fonttools`.
- The Capacitor offline/error page bundles its own local Cinzel / EB Garamond / Barlow Condensed files and licenses in `capacitor/www/fonts/`.

## Illustrated parchment & ink style

The whole game now shares one Ligne Claire / vintage picture-book direction across all five maps, both heroes and zombies, weapons, HUD, menus and overlays:

- **Rendering:** 3-band toon ramp (`src/game/stylized.ts`), repainted castle GLB base textures (`scripts/repaint-textures.py`) with a soft warm shader grade, procedural maps converted to toon with a shared albedo lift/desaturation, warm key light + cool slate hemisphere fill, pale cream/slate fog and **flat cream cumulus clouds with sepia ink outlines** (cluster-based `cloudCluster` shader; shared by castle, ice arena, shipment and Italian Town).
- **Ink outlines:** sepia inverted-hull outlines (`src/game/inkOutline.ts`) on castle architecture, props, all knights/bots, steampunk guns, first-person gauntlets, zombie rigs and non-castle map architecture/props with distance-compensated line thickness.
- **Parchment post pass:** runtime colour grade, hand-inked hatching/stipple/paper grain and warm-highlight / cool-shadow palette folded into the existing colour-grade pass (`src/game/postfx.ts`) on every map; no separate full-screen effect beyond the existing style/grade chain. Per-map presets: Castle warm sandstone, Ice Arena pale winter, Shipment muted industrial, Italian Town faded piazza, Spooky House sepia-night.
- **Comic onomatopoeia & FX:** see the Ligne Claire section for XIII-style world callouts and palette blast shells.
- **HUD & touch theme:** parchment-and-brass in-game HUD (`src/styles/ink.css`): scoreboard plaque, minimap cartography, ammo/health plates, wave banner/pill, circular brass touch buttons, crosshair and feed restyle, with bundled Cinzel + Barlow Condensed fonts.
- **Menus & overlays:** the same parchment/brass language now covers the title, mode select, map/deploy, settings/help modals, class picker (sepia-printed class art), pause, results, zombie shop, scoreboard and death/wave overlays (`src/styles/ink-ui.css`).
- **Graphic options:** **Ink outlines** (Auto/On/Off) and **Hatching & paper** (Auto/On/Off). Auto hides outlines on Low tier and keeps them on Balanced/High; hatching/paper remains on for every map unless explicitly disabled (reduced by 25% on Low).
- **Art backlog after the texture/icon/sky pass:** dedicated knight class-picker portraits (still sepia-treated legacy art), full hand-authored geometry/texture rebuilds for the four non-castle maps (they share repainted-style palettes, ink outlines, heraldic accents and flat ink-line clouds), and optional static-baked sky textures if a future device budget needs even less shader work than the mobile cloud LOD.

- **Steampunk Pistol:** octagonal heavy barrel, brass muzzle/bands, under-barrel plunger, exposed revolver cylinder/slide, pressure gauges, copper pipe loop, ornate trigger guard and walnut grip-magazine cassette.
- **Steampunk SMG:** steampunk drum-mag SMG with a compact receiver, iron sights and a vertical foregrip.
- **Steampunk Shotgun:** twin tubes, slotted heat shield, walnut pump fore-end, side loading port, lever loop, pressure gauge and a visible red 12-gauge shell during shell-by-shell reloads.
- **Steampunk Sniper:** slotted muzzle brake, copper cooling coil, walnut fore-end, side-gauge/valve receiver, long brass-ringed scope and walnut stock with embedded gauge.
- **Steampunk HMG:** flared muzzle, finned barrel jacket, wooden carry handle, folded bipod/support tube, brass ammo box with side belt cartridges, gauges/copper pipes and walnut stock.

Each castle GLB exposes separate muzzle and reload parts (`pistol_slide`/`pistol_magazine`, `smg_magazine`, `sniper_magazine`/`sniper_bolt`, `shotgun_pump`/`shotgun_shell`, `lmg_magazine`/`lmg_bolt`) so first-person recoil, reloads and bot muzzle anchors work with the existing game logic. The pistol, SMG, shotgun and sniper cant outward to the right when reloading; the HMG stays level with no side cant and only lifts its barrel 30°, with the box magazine sliding straight down and back up from below.

Reserve ammo is counted as exact bullets. Zombie Survival doubles reserve capacity compared with the table's TDM values; magazine sizes are unchanged. The HUD and shop display `magazine / reserve` counts.

When the active magazine is empty, the weapon reloads automatically if reserve ammo remains. Only when a weapon has no magazine rounds and no reserve ammo does the game switch to another weapon with ammunition. Manual reload with R is also available whenever the magazine is not full and reserve ammo remains.

Reloading loads only the rounds needed to fill the current magazine and subtracts exactly that number from reserve. Rounds left in the magazine are never discarded. The reload choreography is CS2-inspired: magazine release, fresh magazine, slide or bolt rack, and settle. The support hand is anchored to the live magazine (or pump) while it is thrown out, caught and seated, instead of following a fixed screen-space offset, so the glove stays attached to the magazine throughout the swap.

Pistol, shotgun and HMG aim down iron sights and pull the gun in toward the body; in ADS the top of the gun rests on the crosshair line and never rises above it. The SMG keeps its side-held hip pose in ADS, simply moving closer and zooming the view. The Longshot uses a full scope overlay and cycles its bolt (handle lift, pull back, push forward, lock down) with a mechanical two-part sound after every shot inside the 1.08 s follow-up window. Aiming tightens spread and slows movement, with one exception: the HMG takes 0.7s to raise and 0.7s to lower, and while it is still coming up its shots are heavily inaccurate (starting around 3× hip-fire spread and converging only at full aim). The HMG's hip-fire spread is also wider than the other guns. Gore effects are enabled by default and can be turned off in Settings.

## Minimap

- The minimap stays in the top-right of the desktop TDM HUD. By default it shows the player and friendly bots only; enemy blips are hidden.
- A Recon **Mark**, whether cast by the player or a blue bot, reveals the marked enemy blips on the minimap for the full 5s mark and its 3s fade.
- Through-wall red dots above marked enemies are rendered in the world, so they remain visible when the minimap is hidden. The mobile HUD has no minimap, but the red dots still appear.

## Controls

### Desktop

| Input | Action |
|---|---|
| `W A S D` | Move |
| Mouse | Look |
| Left click | Fire (hold for automatic weapons) |
| Right click | Aim down sights or scope |
| `Shift` | Sprint forward |
| `Space` | Jump |
| `C` | Cycle stance: stand → crouch → prone |
| `1` / `2` | Class guns: slot 1 short gun / slot 2 main gun |
| `G` | TDM: throw the class throwable; Zombie: unbound |
| `4` | Zombie: switch to slot 4 |
| `3` | TDM: use the class skill; Zombie: switch to slot 3 |
| `5` | Zombie: switch to slot 5 |
| Wheel | Cycle the current guns |
| `R` | Reload |
| `B` | Open the class picker (TDM, pauses the match) |
| `Tab` (hold) | Scoreboard |
| `Esc` | Pause |

### Gamepad (Xbox layout)

Enable **Gamepad support** (the first row in Options) to unlock the Controller options tab and browser
Gamepad API input. The Vibration slider also drives controller rumble.

| Input | Action |
|---|---|
| Left stick | Move |
| Right stick | Look |
| Right trigger (analog) | Fire |
| Left trigger (analog) | Aim down sights / scope |
| `A` | Jump |
| `B` | Cycle stance: stand → crouch → prone |
| `X` | Reload |
| `Y` | Cycle the current guns |
| `LB` | TDM: use the class skill |
| `RB` | TDM: throw the class throwable |
| Left stick click | Sprint forward |
| `Start` | Pause |

Mouse movement immediately switches back to keyboard/mouse control and silences aim assist. The Controller
tab tunes stick sensitivity, ADS sensitivity, move/look deadzones and the aim assist tier
(Weak / Medium / Strong / Lock; default Medium).

### Touch

| Control | Action |
|---|---|
| Left joystick | Move; full forward tilt sprints |
| Drag the right side of the screen | Look |
| **FIRE** | Fire |
| **AIM / SCOPE** | Iron sights or scope |
| **SWAP** | Cycle the current guns: TDM 1→2→1→2; Zombie cycles all owned guns. In touch mode it sits just right of the centred ammo readout |
| **RELOAD** | Reload |
| **JUMP** | Jump |
| **FRAG / FLASH** | Throw the class throwable (TDM only; disabled at zero) |
| **SKILL** | Use the class skill (TDM only; shows READY or cooldown) |
| Class button (top-right, left of pause) | Open the class picker (TDM; stays available while dead) |
| Pause button (top-right) | Pause |
| Fullscreen icon (top-left) | Toggle browser fullscreen when supported |

Touch controls are hidden until the deploy fade finishes. The top-right weapon readout and minimap are removed on touch. The bottom-center strip shows the current weapon name plus magazine and reserve bullets; the throwable and skill buttons sit immediately to its left in the same row, and **SWAP** sits immediately to its right. The right-hand action cluster is a 2×2 pad: RELOAD/AIM on top, JUMP/FIRE below. Touch mode has no pointer lock. Portrait phones show a rotate prompt; the class picker is scrollable in portrait.

## HUD

- **Desktop:** score, timer, and kill/time limit sit at the top center. Health is at bottom-left, the active weapon and ammo at bottom-right, and the loadout row shows 1 and 2 guns, G throwable and count, 4 skill and READY / cooldown. The minimap appears in TDM. The TDM kill feed sits at top-left, below the FPS counter.
- **Touch:** health sits at top-left with the FPS counter below it. The bottom-center weapon/ammo strip has the throwable and skill buttons attached on its left. The class button sits left of the pause button at top-right. The minimap, kill feed, and top-right weapon readout are hidden.
- **Pending class:** when an in-game class change is queued, the health area shows **NEXT LIFE: CLASS**, and the death card shows the respawn class.
- **Flashbang:** a full-screen white layer covers the world, HUD, and touch controls while the player is blinded; pause and class menus sit above it. The timeline is driven by game time, so pausing freezes it.
- **Actions:** the title **PLAY** button is centered. **DEPLOY**, **RETRY**, and **NEXT WAVE** stay fixed at the bottom-right; TDM results place **MAP SELECT**, **MENU**, and **PLAY AGAIN** in one right-aligned row inside the panel; **RESUME** is in the pause action row. Pause settings are always visible, and the results screen always includes the scoreboard.

## Settings

Open settings from the title screen gear icon, or find them permanently expanded in the pause screen.

- Sensitivity, FOV (45–105°, with 45/60/75/90/105 presets), volume.
- Graphics quality: Auto, High, Balanced, or Low. Auto chooses a tier for the device. High enables post-processing.
- Auto fire and gore toggles. Auto fire is remembered separately for TDM and Zombie Survival under `royal-crossfire:autofire:v1`, so switching modes restores that mode's own choice instead of sharing one switch.

Preferences and match setup choices (mode, map, class, difficulty, team sizes, squad preset, kill limit, and time limit) persist in `localStorage` under `royal-crossfire:prefs:v1`.

## Technical overview

- **React 19** owns the menus, class picker, HUD, results, pause screen, flash overlay, and touch layer. A plain TypeScript **three.js** engine runs the match. A small external store pushes snapshots to React at about 20 Hz; hitmarkers, banners, and other transient feedback use an event bus.
- **Classes:** `classes.ts` holds the pure class, weapon-slot, throwable, and skill definitions. `Game` keeps the active and pending class, applies pending changes in `respawnPlayer`, resets class ammo and utility per life, and publishes class/ability cooldowns in the snapshot.
- **Throwables:** `Game` owns ballistic projectile state, bounce/floor collision, fuse timing, blast falloff, flashbang bands/facing/blinding, and the self-damage path. Cover checks use world raycasts from the blast to the target chest/eye; only world geometry blocks.
- **Recon marks:** blue-team marks create depth-test-disabled red sprites above marked bots and gate red blips in the radar snapshot; marks are removed on death or expiry. The minimap itself is unchanged and remains desktop-only.
- **Bots:** each bot has a class, throwable/skill scheduling, and blind state. After spawn or respawn a bot waits 2.5–6.5 seconds, then randomly throws its class throwable at an enemy or uses its class skill. Support and Assault bot skills also affect nearby blue units, including the player. On respawn a bot rerolls its class and rebuilds its weapon rig.
- **Rendering:** the world and first-person viewmodel use separate scenes. High quality adds half-resolution N8AO ambient occlusion, bloom, SMAA, and ACES output. Balanced and Low render directly with native MSAA. Bundled Poly Haven HDRI maps drive environment lighting, while weapons, characters, and world geometry are primarily procedural.
- **Zombie mode:** one engine handles both modes. `ZombieMode` owns wave queues, points, shop state, windows, enemy pathing, projectiles, and boss entry. The deploy countdown freezes the zombie clock, then resets the run timer when gameplay begins.
- **Ammo:** reserve counts are stored as exact bullets. Magazine reloads top up from that reserve and never discard the current magazine's remaining rounds.
- **Input:** keyboard/mouse and touch inputs feed the same engine. Touch mode is detected from the device or forced by URL and bypasses pointer lock. WebAudio synthesizes weapon, reload, hit, ambient, and zombie sounds.

## Project layout

```
src/
  App.tsx                    overlay routing, class-menu state, preferences, touch detection, debug handle
  game/
    Game.ts                  match loop, countdown, classes, throwables, flash, skills, marks, combat, ammo
    bot.ts                   bot state machine, classes, delayed class actions, blind state, navigation, firing
    characterModel.ts        castle knight bot rigs (blue/red) with held steampunk weapons, walk and death animation
    exigentCharacter.ts      castle knight armor loader (armor_castle*.glb), team recolour and pose retargeting
    weaponGlbModels.ts       preloads the five castle steampunk weapon GLBs, anchors and muzzle metadata
    weaponModels.ts          builds first-person/bot castle weapon groups with named reload parts
    realisticKit.ts          shared PBR helper kit used by the realistic zombie rigs
    zombieModels.ts          toon Walker, Runner, Spitter and Butcher/Brute rigs with attack, throw, slam, vault and death animation
    ads.ts                   per-weapon ADS raise times plus the HMG raise-accuracy penalty helpers
    autoFirePrefs.ts         per-mode auto-fire localStorage helpers (TDM vs Zombie)
    classes.ts               TDM classes, loadouts, throwables, skill and blast constants/helpers
    config.ts                weapons, maps, difficulty, settings, reserve helpers
    zombieData.ts            waves, enemy stats, shop prices, Zombie difficulty
    zombieGoo.ts             spitter goo arc, wall collision, and splash line-of-sight helpers
    zombieMode.ts            waves, enemy AI, doors, projectiles, scoring
    store.ts                 external snapshot and event store
    world/                   Ice Arena, Shipment, Italian Town, Castle Defense, Spooky House, collision geometry
    __tests__/               Vitest logic tests
  ui/                        MainMenu, ClassMenu, DeployIntro, Hud, FlashOverlay, TdmTouchLayer,
                             PauseMenu, ResultsScreen, ZombieShop, TouchControls, SettingsFields, HowToPlay,
                             WaveTransition
  styles/                    base, HUD, overlays, touch, zombie, legacy menu, minimal UI
docs/                        older design notes and earlier screenshots
capacitor/                   Capacitor Android shell, brand assets, build script and signed APK
.github/workflows/deploy.yml GitHub Pages deployment
```

## Verification

- `npm run typecheck` passes.
- `npm test` runs logic tests across navigation, physics, configuration, TDM class/ability helpers, per-mode auto-fire storage, ADS raise timing/spread, Zombie data, spitter goo wall/LOS collision, castle map geometry, and Ice Arena collision geometry.
- `npm run build` succeeds with the relative Vite base.
- Headless Chromium checks cover the class menus, Desktop/Mobile HUDs, G throwable and 4 skill keys, mobile SWAP/skill/throw buttons, minimap enemy hiding/reveal, through-wall red dots, castle weapon first-person hip/ADS/reload views, the HMG raise/spread penalty, skill callouts, per-mode auto-fire memory, Zombie wave/shop transitions, the five-weapon Zombie shop, castle knight bots and first-person gauntlets on every map, and all four zombie rigs.

## Known limits

- Single-player only: no online multiplayer, matchmaking, accounts, or backend.
- Four TDM maps and one Zombie Survival map; no Destiny mode, bomb mode, melee, vehicles, killcam, or spectator mode.
- TDM classes, throwables, and skills do not apply in Zombie Survival; its shop sells four of the five shared castle guns (P-9 is the starting weapon).
- Bots use their class's slot-2 gun and do not switch to the slot-1 gun during a life. They pick one random delayed throwable or skill action per life; they do not use class abilities in Zombie Survival.
- Touch testing targets Chromium-based mobile browsers. Safari and Firefox are not part of the acceptance baseline; the fullscreen button hides when the Fullscreen API is unavailable.
- The desktop TDM kill feed and minimap are not shown on touch. The kill feed is also hidden in Zombie Survival. Mobile has no minimap; Recon red dots still render.
- Desktop has no on-screen pause or class button: pause with `Esc`, open the class picker with `B`, or use **CHANGE CLASS** in the pause panel.
- Zombie runs are not saved between page loads; there is no co-op, barricade repair, or revive system.
- The Android APK is an online shell around the GitHub Pages build: there is no offline mode, and it is distributed by direct download rather than Google Play.
- The screenshots in `docs/screenshots` are from earlier UI builds and may not match the current interface.

## Credits

- three.js, React, Vite, TypeScript, Vitest, and nipplejs.
- Lilita One and Nunito via Fontsource (SIL Open Font License 1.1).
- Game design, code, procedural art, audio synthesis, and copy were built for this project.
