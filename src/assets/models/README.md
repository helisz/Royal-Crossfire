# 3D models

All gameplay characters and weapons now come from the castle map asset set. Every mode and map (TDM: Ice Arena, Shipment, Italian Town, Castle Defense; Zombie: Spooky House) reuses these models.

## armor_castle*.glb & fp_arms_knight_*.glb

Castle knight characters used by every mode and map:

- `armor_castle.glb` / `armor_castle_hi.glb` — blue/red castle knight body armor for TDM bots (desktop uses the 2K `armor_castle_hi` variant; low-end/mobile uses the 1K variant). Red-team cloth is recoloured from the authored blue tabard/cape.
- `fp_arms_knight_blue.glb` / `fp_arms_knight_red.glb` — articulated knight gauntlets for first-person arms. Blue is used by TDM blue-side players; red is used by TDM red-side players and the Zombie protagonist.
- Source pipeline: `blender/armor_castle/` and `blender/fp_arms/`. In-game drivers: `src/game/exigentCharacter.ts`, `src/game/fpArms.ts`, `src/game/fpArmRig.ts`, `src/game/fpGrips.ts`.

## *_castle.glb

The five castle steampunk weapons used by players and bots in every mode and map (see `blender/castle_weapons/README.md` and `blender/smg/README.md`):

- `pistol_castle.glb` — steampunk heavy revolver-pistol (`pistol_slide`, `pistol_magazine`; 6,764 tris, ~426 KB)
- `sniper_castle.glb` — steampunk scoped sniper (`sniper_magazine`, `sniper_bolt`; 8,098 tris, ~500 KB)
- `shotgun_castle.glb` — steampunk twin-tube pump/lever shotgun (`shotgun_pump`, `shotgun_shell`; 5,552 tris, ~369 KB)
- `lmg_castle.glb` — steampunk heavy machine gun (`lmg_magazine`, `lmg_bolt`; 9,508 tris, ~568 KB)
- `smg_castle.glb` — steampunk SMG (`smg_magazine`; 21,130 tris, ~1.30 MB)

Each castle weapon GLB uses one baked 1024² BaseColor atlas (embedded WebP) and one material that the game converts to toon; moving parts are exported as separate named nodes with proper pivots. The old standard weapon GLBs, Hawkmoon, Exigent/Destiny character assets and procedural/cartoon weapon models were removed. In-game loaders: `src/game/weaponGlbModels.ts` and `src/game/weaponModels.ts`.

## Zombie models

Zombie enemies are built procedurally in `src/game/zombieModels.ts` and `src/game/realisticZombieModels.ts` using the shared PBR helper kit in `src/game/realisticKit.ts`.
