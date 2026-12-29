# de-castle 蒸汽朋克武器组（4 把新增 + SMG）

根据四张设计图（Pistol / Sniper Rifle / Shotgun / Heavy Machine Gun）在 Blender 5.3 中程序化建模，并与既有的蒸汽朋克 SMG 组成完整的城堡专属武器组。**仅在 `de-castle` 地图生效**，替换玩家第一人称的 P-9 / Longshot 90 / Rustbore 12 / M250 对应模型与动作；其它地图、Bot 手持武器和 Zombie/Destiny 武器保持原样。

![设计对应四把武器](renders/castle_weapons_sheet.jpg)

## 模型一览

| 武器 | GLB | 高模三角面 | 低模三角面 | 拆分活动件 | 文件大小 |
|---|---|---:|---:|---|---:|
| Steampunk Pistol（左轮/压力表重型手枪） | `pistol_castle.glb` | 45,236 | 6,764 | `pistol_slide`（弹巢/枪机）、`pistol_magazine`（握把弹匣匣体） | 426 KB |
| Steampunk Sniper（长管线圈狙击枪） | `sniper_castle.glb` | 68,528 | 8,098 | `sniper_magazine`（盒式弹匣）、`sniper_bolt`（双侧拉机柄） | 500 KB |
| Steampunk Shotgun（双管泵动/杠杆霰弹枪） | `shotgun_castle.glb` | 39,380 | 5,552 | `shotgun_pump`（胡桃木前护木+连杆）、`shotgun_shell`（可见 12 号红色霰弹） | 369 KB |
| Steampunk HMG（重机枪） | `lmg_castle.glb` | 62,384 | 9,508 | `lmg_magazine`（黄铜弹箱+侧露弹链）、`lmg_bolt`（双侧拉机柄） | 568 KB |
| Steampunk M1 Rifle（M1 Regent 半自动步枪） | `rifle_castle.glb` | 95,348 | 9,920 | `rifle_bolt`（右侧拉机柄/机件）、`rifle_clip`（8 发漏夹） | 626 KB |
| 既有 Steampunk SMG | `smg_castle.glb` | 140,516 | 21,130 | `smg_magazine`（弹鼓） | 1.30 MB |

四把新枪合计约 1.8 MB，仅在 `prepareMap('de-castle')` 与地图/角色资产并行加载；城堡完整武器组（含 SMG）约 3.1 MB。

### 外观设计还原

- **Pistol**：厚壁八边枪管 + 黄铜喇叭口/双箍 + 下挂柱塞杆；中置多槽大型弹巢/枪机、黄铜端环与中心轴；两颗黄铜压力表（弹巢侧 + 机匣侧）；铜管回路、铭牌叶片与黄铜护圈双扳机；胡桃木后倾握把（下半为可拆弹匣匣体，黄铜底盖与挂环）。
- **Sniper**：开槽方形枪口制退器、铜制散热线圈、下挂导杆/背带环；胡桃木前护木；带压力表/铜管/阀门的机匣、双侧拉机柄；大尺寸黄铜/发蓝钢瞄准镜（前后喇叭口、滚花调节环、顶/侧旋钮、双镜桥）；盒式弹匣；带贴腮木垫、嵌入式压力表、黄铜托底板/侧条的胡桃木枪托。
- **Shotgun**：上下双管（上枪管 + 下弹仓管）、黄铜双管卡箍、开槽散热护罩；胡桃木泵动前护木与钢连杆；机匣压力表、铜管、黄铜阀/旋钮、侧装填口与可见拉机柄；大型黄铜杠杆环、双扳机；胡桃木枪托、黄铜托底板/侧条/背带环。
- **HMG**：喇叭形枪口 + 准星、长枪管护筒、黄铜箍、密集散热片组；顶部带木质握把的提把；下挂支撑筒/导气管与折叠两脚架；机匣顶盖/表尺、侧装甲板、压力表、铜管与调节阀；侧面 5 发黄铜/铜弹链与大型黄铜弹箱；木质握把与枪托、黄铜托底板。
- **Rifle（M1 Regent）**：参考用户提供的蒸汽朋克 M1 加兰德图建模：雕花胡桃木枪托/护木、黄铜托底板与枪托表盘、机匣黄铜雕花侧板、齿轮/压力表/铜管/阀门、肋片铜制导气管、长枪管与黄铜枪口箍、抬高觇孔照门与护翼准星、右侧拉机柄/枪机、8 发漏夹（带可见弹药与黄铜徽章）。

## 建模 / 烘焙 / 导出管线

- **建模**：`cw_lib.py` 复用 `blender/smg/smg_lib.py` 与 `smg_materials.py` 的旋转体、放样、管道扫掠、布尔、滚花与程序化发蓝钢/做旧黄铜/铜/胡桃木/表盘材质，并补充压力表、子弹、铆钉、低模清理等工具。高模全部保留真实几何细节（散热片、线圈、开槽护罩、气压表表盘刻度、螺钉/铆钉、背带环等）。
- **低模**：同一建模脚本在 `SMG_LOD=0.18` 下重建低模（约 5.3k–9.5k 三角面），自动移除微小紧固件/刻度/装饰；主要轮廓与活动件全部保留。
- **烘焙**：`bake_export_castle.py` 将高模与低模放入同一场景，低模 Smart UV 展开，Cycles Selected-to-Active 把高模 Base Color（含程序化做旧、边缘磨损和缝隙 AO）烘焙为 1024² 图集。
- **导出**：按顶点组拆分活动件并设置独立枢轴；整体平移到真实米制、原点居中、-Z 为枪口方向；单材质、单张 1024² sRGB BaseColor 图集内嵌为 WebP（~82 质量）。游戏运行时 `stylizeObject` 会统一转为 toon 材质，因此无需再携带运行时不会使用的 Normal/ORM 贴图，四把枪 GLB 控制在 0.37–0.57 MB。
- **枢轴约定**：所有活动件在 GLB 中保持独立节点变换（弹匣在弹匣口顶部、弹巢在旋转中心、拉机柄在枪机轴线、泵动护木在护木中心、霰弹在弹壳中心）。

### 复现命令

```bash
# 1) 生成高模 .blend（可选，仅用于检查/渲染；仓库已包含最终高模）
for w in pistol sniper shotgun lmg rifle; do
  SMG_LOD=1.0 CW_BLEND=blender/castle_weapons/$w.blend \
    /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python blender/castle_weapons/build_$w.py
done

# 2) 构建低模 + 烘焙 BaseColor + 拆分 + 导出 GLB（输出到 src/assets/models/weapons/）
for w in pistol sniper shotgun lmg rifle; do
  CW_WEAPON=$w /Applications/Blender.app/Contents/MacOS/Blender --background \
    --python blender/castle_weapons/bake_export_castle.py
done

# 3) 侧视预览渲染（可选）
CW_OUT=/tmp/pistol.jpg CW_SAMPLES=40 /Applications/Blender.app/Contents/MacOS/Blender \
  --background blender/castle_weapons/pistol.blend \
  --python blender/castle_weapons/render_preview.py
```

`bake_export_castle.py` 的环境变量：`CW_WEAPON`（`pistol|sniper|shotgun|lmg`）、`CW_LOD`（默认 `0.18`）、`CW_BAKE_SIZE`（默认 `1024`）。中间文件输出到 `blender/castle_weapons/game/`（不纳入版本控制）。

![游戏内效果](renders/game_castle_styles_sheet.jpg)

## 游戏内适配

- `src/game/weaponGlbModels.ts`：新增 4 个城堡 GLB URL、城堡锚点、`preloadCastleWeaponModels()`（并行预载全部 5 把，仅 `prepareMap('de-castle')` 调用）；`createWeaponGlbModel(weapon, mapId)` 在 `de-castle` 返回城堡变体，其它地图保持原版。城堡新枪着色乘以 0.82 以匹配 SMG 在城堡强光下的明度。
- `src/game/weaponModels.ts`：`buildGlbGunGroup` 识别 `sniper_bolt` / `shotgun_pump` / `shotgun_shell` / `lmg_bolt` 等节点；城堡变体不再叠加旧的全息瞄具（使用机械瞄具；狙击枪使用模型自带瞄准镜 + 原有 2D 镜内遮罩）。
- `src/game/fpGrips.ts`：新增 `pistol_castle / sniper_castle / shotgun_castle / lmg_castle` 握持与换弹定义（左右手接触点、朝向、握持预设、弹匣抓取点、拉机柄/上膛点、霰弹装填路径）。`getWeaponGripSpec` / `getReloadMotionHandGrab` 支持任意城堡变体。
- `src/game/viewmodel.ts`：
  - 将原城堡 SMG 专用逻辑泛化为 `CASTLE_WEAPON_CONFIG`（每把枪的腰射位姿、机瞄 ADS 位姿/缩放、换弹姿态与动作时间轴、真实尺寸下的枪机行程/后坐）。
  - 打开 `de-castle` 时重建全部五把基础武器（离开时切回原版）；若城堡资产尚未就绪会自动预载后重建。
  - 所有城堡枪械的机瞄 ADS 都让准星线落在屏幕中心，且枪托保持在镜头近裁剪面之前；狙击枪仍由 `sniperScoped` 切换 2D 镜内视图。
  - 霰弹枪逐发装填时，`shotgun_shell` 在左手掌前方显示并沿“弹袋 → 装填口 → 推入机匣”路径移动；每发开火后 `shotgun_pump` 前护木与左手同步后拉/复位。
  - 手枪弹巢/枪机、重机枪拉机柄、狙击枪拉机柄在开火/上膛时按真实尺寸的行程运动。
- `src/ui/Hud.tsx`：`de-castle` 的 SMG / 手枪 / 霰弹枪 / 重机枪均使用机械瞄具，ADS 时保留 2D 准星；狙击枪保留镜内 HUD。
- `src/game/Game.ts`：`prepareMap('de-castle')` 并行加载地图、角色、第一人称护手与全部 5 个城堡武器 GLB。
- `src/game/__tests__/fpArms.test.ts`：覆盖全部五把枪的城堡握持/换弹数据与霰弹壳路径字段。

## 开火特效（火光）升级

`src/game/muzzleFlash.js` 在保留原卡通几何枪口焰（硬边锥形花瓣 + 白色焰心 + 墨线描边）的基础上重做：

- **附加混合火光**：程序化 DataTexture 生成的径向光晕、六角星芒火焰和余热光斑（additive，不依赖外部贴图/Canvas），随开火瞬间膨胀后快速衰减。
- **飞溅火星**：每发喷出 4–10 枚带拖尾的金色/白热火星（霰弹最多），受阻尼和重力影响，形成短促的抛射轨迹。
- **硝烟**：1–3 团半透明烟团从枪口前方涌出、膨胀并上飘淡出（霰弹最浓），ADS 时自动减弱。
- **枪口余热**：主火光消退后留下短暂橙色余热辉光，连续射击时保持枪口“发红”的节奏感。
- **配置强化**：各武器时长、光强（手枪 3.2 → 霰弹 8.0 → 狙击 8.5）、光晕/星芒尺寸与火星/烟团数量重新标定；城堡变体通过 `createMuzzleFlash(type, { variant: 'castle' })` 使用暖琥珀/黄铜火星配色（狙击枪不再是科幻青色），基础模式仍保留原配色。
- **原有行为保持**：ADS 时前推并缩小火光、霰弹/手枪上花瓣隐藏、狙击镜内隐藏 3D 火光并触发 2D 镜内闪光、`dispose()` 释放实例材质（共享贴图不重复释放）。

预览页：`muzzle-flash-preview.html`（`npm run dev` 后打开 `/muzzle-flash-preview.html`，按 1–5 切换武器、Space/点击开火、右键按住 ADS）。

## 验证结果

- `npm run typecheck`、`npm test`（全部 155 项，含手部/城堡握持与枪口焰配置测试）、`npm run build` 通过。
- 生产构建（1280×720 移动端触控模拟）：
  - `de-castle`：五把蒸汽朋克武器全部加载并切换正常；新模式/换弹/泵动/ADS/投掷均无运行时异常，稳定 60 FPS；仅进入城堡时请求 `*_castle.glb`，TDM / Zombie / Destiny 不下载这些资源。
  - TDM、Zombie、Destiny：基础武器与既有手部/换弹/投掷动作不受影响，新枪口焰在各模式正常播放。
- 实机截图见 `renders/`：`game_castle_pistol.jpg`、`game_castle_sniper.jpg`、`game_castle_shotgun.jpg`、`game_castle_lmg.jpg`、`game_castle_reload_shell.jpg`、`game_castle_fire_sheet.jpg`、`game_castle_styles_sheet.jpg`。


## 2026-12-29 M1 Regent 半自动步枪

- 新增 `build_rifle.py`（Blender MCP 建模）与 `rifle.blend` / `rifle_castle.glb`（高模 96,680 tris，低模 9,876 tris，1024² BaseColor 烘焙图集）；活动件 `rifle_bolt`（拉机柄/枪机）与 `rifle_clip`（8 发漏夹，含 8 发可见弹药）。
- `render_gun_icon.py` 生成 `public/guns/rifle.png`（1024×512）、`public/guns/small/rifle.png`（512×256）与对应轮廓 SVG；图标均值亮度与现有枪械一致。
- `bake_export_castle.py` 增加 `CW_WEAPON=rifle` 分支：`rifle` 分件 `BOLT/MAG`，枢轴 `rifle_bolt (0.72,0.042,-0.004)` / `rifle_clip (0.705,0,-0.086)`。
- 游戏内：TDM 全职业可选主武器；Bot 随机装备；触屏按住 FIRE 连发，桌面/手柄单发；第 8 发触发清脆 `rifle_ping` 漏夹“叮”声并自动换弹；专属 `weapon_rifle`/`reload_rifle` 音效与枪口焰。


## 2026-12-29 全部武器硬表面写实化改造

- 共享 `smg_lib.py` 新增硬表面写实配置：`BEVEL_SCALE=0.62`、`BEVEL_SEGMENTS=1`、`SHARP_MAX=31°`、`LOFT_X_N_SCALE=2.3`、`LOFT_N_SCALE=1.7`。原有柔和多段倒角改为单段硬倒角，木托/护木/握把由圆润超椭圆改为更接近原画枪托的方正截面与紧致棱角，圆柱曲面保持圆滑但棱线更锐利。
- `smg_materials.py` 增强做旧金属/黄铜边缘磨损与斑驳对比、加深木纹线并加强污渍变化，烘焙进 BaseColor 图集，使低模运行时贴图更接近原画真实枪械质感。
- 六把武器（P9/SMG/Sniper/Shotgun/LMG/Rifle）均通过 Blender MCP 重新生成高模、重新烘焙导出低模 GLB，并重渲染 `public/guns` 大小图标与轮廓 SVG。
- `render_gun_icon.py` 相机取景改为兼顾长宽比（修复高挑手枪图标裁切），并统一六把枪图标平均灰度约 75。
