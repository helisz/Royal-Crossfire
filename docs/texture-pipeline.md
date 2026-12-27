# Royal Crossfire — texture & GLB pipeline

## Stages

1. **Repaint** — `python3 scripts/repaint-textures.py --backup-dir /tmp/rc-glb-orig`
   - Input: source GLBs with the original authored map names (`stone_wall_base`, `bake_base`, `armor_base`, ...).
   - Output: repainted WebP base-colour maps re-packed into the same GLBs; normal/ORM maps are still present at this stage (kept as source reference only).
   - Castle tiling materials use warm-umber ink (`#493B2D`-style) at reduced strength with large-scale periodic wash, so geometry inverted-hull outlines stay the strongest ink line.
   - Hero passes: knight armor (normalized-luminance flat team-blue cloth, crisp cream lion, clean steel ramp, muted leather, flat brass) and SMG atlas (walnut stock, warm brass, cool steel); ink and grain are restrained on metals so no PBR high-frequency noise survives.
   - Mobile castle maps: any base texture larger than 512px is downsampled to a 512px max dimension.
2. **Finalize** — `python3 scripts/finalize-glb-textures.py`
   - Removes `normalTexture`, `occlusionTexture` and `metallicRoughnessTexture` from every material and sets `metallicFactor = 0.0`, `roughnessFactor = 0.82` (flat hand-painted response).
   - Prunes orphaned textures/images/samplers/bufferViews and re-packs the binary chunk while preserving accessors, skins, animations and node hierarchy.
   - Renames base maps to `T_<Asset>_BaseColor` (`T_DeCastle_StoneWall_BaseColor`, `T_Armor_BaseColor`, `T_Rattler_BaseColor`, ...).
3. **Verify** — `npm test` (static JS contract) and Blender MCP / in-game visual checks.

## Map policy

| Role | Colour space | Runtime use | Notes |
|---|---|---|---|
| Base color | sRGB | Toon `map` | Hand-painted albedo; values/AO/highlight shapes painted into colour intentionally (comic ink cavities). |
| Normal | Linear | **Removed** | `toToonMaterial` dropped it; removed from runtime GLBs to save 45–62% texture bytes and keep Blender previews aligned with the game look. |
| ORM (AO/Roughness/Metallic) | Linear | **Removed** | Covered by flat material factors; no PBR micro-response in the stylised look. |
| Emissive | sRGB | Toon `emissiveMap` where authored | Kept if referenced by a surviving material. |

No AO is baked as a separate procedural multiply; edge ink is part of the authored hand-painted base colour (comic-book ink cavity workflow).

## Naming & resolutions

| Asset | Base map(s) | Runtime budget |
|---|---|---|
| `de_castle.glb` | `T_DeCastle_*_BaseColor` (16) | 1024px max |
| `de_castle_mobile.glb` | `T_DeCastle_*_BaseColor` (16) | 512px max |
| `armor_castle.glb` / `armor_castle_hi.glb` | `T_Armor_BaseColor` | 1024 / 2048px |
| `weapons/*_castle.glb` | `T_Pistol/Rattler/Sniper/Shotgun/Lmg_BaseColor` | 1024px |
| `fp_arms_knight_*.glb` | original 512px authored map (not repainted) | 512px |

Atlas regions are authored UV islands in the source GLBs: castle material atlas regions correspond to the `DE_*` material names; armor atlas holds metal/cloth/leather islands; weapon atlases are the five baked islands. Document any future manual UV-island repaint in this file.

## Validation checklist

- [ ] Base maps are sRGB WebP with the `T_*_BaseColor` name.
- [ ] No `normalTexture`, `occlusionTexture` or `metallicRoughnessTexture` remains in runtime GLBs.
- [ ] No image named `*normal*` / `*orm*` remains; `bufferViews` are re-packed and GLBs import in Blender + Three.js.
- [ ] `de_castle_mobile.glb` is smaller than desktop and max texture dimension ≤512.
- [ ] Knight cloth hue remains in the blue range so red-team runtime hue-rotate still hits it.
- [ ] Blender MCP preview looks like flat ink/gouache, not noisy PBR.
- [ ] `npm test` and `npm run audit:ui` pass.
