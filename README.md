# Royal Crossfire

*Where crowns are forged in fire.*

> **Play Online (Live Demo):** https://helisz.github.io/Royal-Crossfire/
>
> **Android APK:** https://helisz.github.io/Royal-Crossfire/capacitor/royal-crossfire-android.apk

A single-player **arena FPS** built for the browser and Android, pairing **Ligne Claire (illustrated ink & parchment)** visuals with **medieval plate-armor knights** and **steampunk firearms**. Fight AI squads across four Team Death Match arenas or hold the line against waves of undead in Spooky House—with desktop keyboard/mouse, landscape touch controls, and gamepad support.

---

## Highlights

- **Distinctive Visual & Audio Identity**
  - **Illustrated Ink & Parchment Style:** 3-band toon shading, sepia ink outlines, repainted flat-gouache textures, paper-grain hatching, and flat ink-line cumulus skies.
  - **Medieval Knights vs. Steampunk Arsenal:** Blue and Crimson plate-armor knights wielding six bespoke clockwork/brass weapons with articulated first-person gauntlets.
  - **Comic FX & Black-Powder Audio:** XIII-style blast callouts (`KA-BOOM!`, `FLASH!`), layered courtyard-reverb weapon reports, spent-brass casing tinkles, bugle calls, and looping intro/battle music.
- **Streamlined Loadout & Proportional Weapon Art**
  - Clean, non-redundant class picker showcasing **full-color weapon artwork** for the equipped primary and sidearm, paired with concise `[TYPE] Weapon Name` selectors.
  - **Proportional SVG silhouettes** (`public/guns/`) derived directly from the weapon illustrations—active weapons display real artwork while inactive slots, kill feed, and scoreboard render crisp, scale-safe vector silhouettes.
- **Play Anywhere**
  - Full desktop FPS controls, landscape mobile touch layout (radial action cluster + drag-look + virtual stick), and standard gamepad support.
  - **Synchronized responsive UI scaling** across resolutions and browser zoom levels, locked to an 8-color parchment/brass/ink design system.

---

## Game Modes & Maps

| Map | Mode | Size | Overview |
|---|---|---:|---|
| **Castle Defense** | Team Death Match | 65×65m | Dry-moated stone castle connecting a vaulted B hall, central well courtyard, and A-site ramparts. |
| **Ice Arena** | Team Death Match | 60×40m | Symmetrical frozen rink funneling fights around a central fountain. |
| **Royal Dock** | Team Death Match | 40×40m | Tight medieval supply quay built around a four-tower cargo cross. |
| **Italian Town** | Team Death Match | 72×48m | Wide sunlit coastal piazza linking the harbor quay to castle ramps. |
| **Spooky House** | Zombie Survival Night | 24×18m | Dark manor with boarded windows, narrow hallways, and blind corners. |

### Team Death Match (TDM)
- **Squads:** Blue (you + allied bots) vs. Red bots, configurable from **1v1 to 10v10** (default **5v5**).
- **Rules:** First to the kill limit (15–120, default 60) or higher score when time runs out (default 5:00). Difficulty adjusts bot reaction, accuracy, and movement without changing player damage or HP.
- **Respawns:** Dynamic COD-style respawn scoring near living teammates and away from enemy sightlines. Death camera smoothly tracks your killer.
- **Live Class Switch:** Press `B` (desktop), the class button (touch), or pause menu to switch classes for your next respawn.

### Zombie Survival Night
- Solo survival in **Spooky House** against **Walkers**, **Runners**, **Spitters** (line-of-sight acid splashes), and a **Brute/Butcher** boss every 5th wave.
- Earn points from kills and wave clears, then spend them between waves in the shop to unlock weapons, refill ammo, and restore health.

---

## Classes, Skills & Killstreaks (TDM)

Every class carries the **P-9 Sidearm** plus **your choice of primary weapon** in the armoury:

| Class | Throwable (`G`) | Skill (`3`) | Cooldown | Effect |
|---|---|---|---:|---|
| **Assault** | Frag Grenade ×1 | **Adrenaline** | 15s | +75 HP & full shield (+50 HP & shield to allies within 10m). |
| **Support** | Frag Grenade ×2 | **Ammo Cache** | 15s | Refill all ammo & grenades (nearby allies refill current mag). |
| **Recon** | Flashbang ×1 | **Mark** | 20s | Reveal all enemies through walls & on the minimap for 5s. |

**Killstreaks (`4`)** charge from single-life kill streaks (starting at 2 kills, full at 5 kills):
- **Cluster Strike:** Laser-designate a target zone for 3 lethal airstrike waves.
- **Cruise Missile:** 5s overhead tactical view with enemy framing and steerable impact.
- **Attacker:** Launch 8 converging rockets from the edges of your screen.

---

## Arsenal

All weapons deal **3× headshot damage**. The M1 Regent features an authentic 8-round en-bloc clip with a signature last-round *"ping"* on eject.

| Type | Weapon | Mode | DMG | MAG | Range | Availability |
|---|---|---|---:|---:|---:|---|
| `PISTOL` | **P-9 Sidearm** | Semi | 30 | 12 | 90m | TDM Sidearm / Zombie Start |
| `SMG` | **Rattler SMG** | Auto | 18 | 30 | 75m | TDM Primary / Zombie Shop |
| `SHOTGUN` | **Rustbore 12** | Semi | 30 | 6 | 40m | TDM Primary / Zombie Shop |
| `RIFLE` | **M1 Regent** | Semi | 80 | 8 | 120m | TDM Primary only |
| `SNIPER` | **Longshot 90** | Bolt | 190 | 5 | 170m | TDM Primary / Zombie Shop |
| `HMG` | **M250 Butcher** | Auto | 24 | 80 | 95m | TDM Primary / Zombie Shop |

---

## Controls

| Action | Desktop | Touch (Landscape) |
|---|---|---|
| Move / Sprint | `WASD` / `Shift` | Left joystick (full push to sprint) |
| Look | Mouse | Right-side drag |
| Fire / ADS | `Left Click` / `Right Click` | Radial `FIRE` / `AIM` buttons |
| Jump / Reload | `Space` / `R` | Radial `JUMP` / `RELOAD` buttons |
| Switch Weapon | `1`–`2` (TDM) / `1`–`5` (Zombie) / Wheel | `SWAP` button |
| Skill / Killstreak / Throwable | `3` / `4` / `G` | Docked HUD buttons |
| Change Class / Scoreboard / Pause | `B` / `Tab` (hold) / `Esc` | Top bar buttons |

---

## Tech Stack & Architecture

- **Frontend & Engine:** React 19, TypeScript, Vite 7, **three.js** (dedicated `Game` loop decoupled from React UI), `nipplejs` (virtual stick), WebAudio procedural synth, local OFL fonts (`Cinzel`, `EB Garamond`, `Barlow Condensed`, `Bangers`).
- **Asset Pipelines:**
  - Blender-authored steampunk weapons and castle knight rigs repainted into flat-gouache WebP GLB maps via `scripts/repaint-textures.py` and `scripts/finalize-glb-textures.py` (details in [docs/texture-pipeline.md](./docs/texture-pipeline.md)).
  - Weapon illustrations and proportional `#2B241E` vector silhouettes extracted into `public/guns/` via `scripts/extract-weapon-icons.py`.
- **Quality & Packaging:** Vitest unit/spec suite, headless Chrome visual audit (`npm run audit:ui` / `scripts/ui-audit.mjs`), GitHub Pages CI deployment, and a signed Capacitor Android shell ([capacitor/README.md](./capacitor/README.md)).

---

## Local Development

Requires **Node.js 22.12+**.

```bash
npm install
npm run dev          # Local dev server (http://127.0.0.1:5173/)
npm run typecheck    # TypeScript check
npm test             # Run Vitest unit & UI spec tests
npm run build        # Production build (dist/)
npm run audit:ui     # Headless Chrome visual & layout audit
```

Useful URL flags:
- `?touch=1` / `?touch=0` — Force touch or desktop controls.
- `?debug=1` — Expose `window.__royalCrossfire` and `window.__royalCrossfireStore`.

### Versioning
The main-menu version label (bottom-left) is auto-generated from the Git commit timestamp (UTC+8) and short SHA (e.g. `2026.12.29.0944-abcdef0`), or `development` when no Git metadata is present.
