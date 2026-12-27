# de-castle 骑士角色（armor_castle.glb）

将提供的静态 `armor.glb`（中世纪骑士板甲，原始 7.5 MB、单网格 8,392 三角面、无骨骼无动画、3 张 2048² 贴图）绑定到游戏现有人形骨架并接入 `de-castle` 地图。

![蓝队骑士](renders/knight_blue_front.png)

## 需求范围

- 仅 **de-castle** 地图：蓝/红双方 Bot 角色 + 玩家第一人称手臂，全部替换为 `armor.glb` 骑士。
- 其它 TDM 地图、Shipment、Ice Arena、Zombie、Destiny 模式仍使用原 Exigent/其它角色，**不下载** `armor_castle.glb`。
- 第一张/其它地图的 SMG 与武器逻辑不改动。

## 骨架与蒙皮（重点：头不歪）

`armor.glb` 本身没有骨骼，原模型是 A-pose。本管线在 Blender 中按盔甲实际关节位置重新搭建一套与现有 Exigent **ValveBiped 同名骨骼**（`Bip01_Pelvis_`、`Bip01_Spine4_`、`Bip01_Neck1_`、`Bip01_Head1_`、四肢/锁骨，共 21 骨），因此可无缝复用游戏现有的 `applyPose` 重定位、IK、步态、受击、死亡与第一人称手臂系统。

蒙皮策略（`rig_armor.py`）：

- 849 个连通甲片逐件分析，按部件分配权重：
  - 独立硬甲片/肩甲/护臂/护腿 → 单骨刚性权重（不弯折）；
  - 链甲/袖子/裤腿 → 沿手臂/腿骨链平滑混合；
  - 披风、战袍与侧摆 → 沿脊柱链高度混合，下摆仅给少量大腿跟随，避免撕裂；
  - **头盔、面甲与羽饰 100% 绑定 `Bip01_Head1_`**，颈甲过渡到 `Neck1`，头骨枢轴落在颈部，所有动画/瞄准下头部保持端正（修正之前头歪的问题）。
- 过程中修过两个分类问题：手臂链甲被误判成披风导致袖子脱离、腿部后侧布料被误判成披风导致下摆飞散；已通过先判手臂、披风需满足高度/范围条件修正。

## 优化结果

| 指标 | 原始 armor.glb | 游戏版 armor_castle.glb |
|---|---|---|
| 大小 | 7.5 MB | **861 KB** |
| 网格 | 1 个静态网格（无骨骼） | 1 个骨架 + 2 个蒙皮网格：`armor_body`（8,392 tris，Bot 用）+ `armor_fp_arms`（2,183 tris，第一人称手臂） |
| 骨骼 | 无 | 21 根 ValveBiped 兼容骨骼 |
| 材质 | 1 材质 + 3×2048² WebP | 1 材质 + 3 张 WebP：BaseColor 1024²、Normal 512²、ORM 512² |
| 每 Bot 渲染 | — | 1 次 draw call（隐藏重复的 `armor_fp_arms`） |
| 队伍区分 | 仅蓝金配色 | 运行时按阵营重着色：蓝队保留原蓝色战袍/披风/羽饰，红队 HSV 旋转为深红色；微弱点阵边缘光 |
| 加载策略 | — | 仅 `prepareMap('de-castle')` 时与地图/SMG 并行懒加载，其它地图零额外下载 |
| 移动端实测 | — | 1280×720 触控模拟 60 FPS，无报错 |

> 注：原始贴图为金属度工作流（银甲金属度较高，平均亮度偏低），游戏内将材质金属度/粗糙度标量调整为 0.55 / 0.85，使银色板甲在无环境贴图的场景下仍能读清细节；第一人称手臂材质单独压暗以融入 viewmodel 光照。

## 游戏内改动（仅 5 个源码文件）

- `src/game/exigentCharacter.ts`
  - 新增 `CharacterVariant = 'exigent' | 'castle'` 与模板字典；`preloadCastleCharacter()` 懒加载 `armor_castle.glb`；
  - `convertArmorMaterials()`：蓝/红阵营材质（PBR 贴图 + 红队战袍 HSV 重着色 + 柔化边缘光）；
  - `createExigentCharacter(team, variant)` / `createExigentFirstPersonArms(team, variant)`：城堡版 Bot 只显示完整盔甲，第一人称只显示 `armor_fp_arms`；
  - 修正第一人称手臂的骨骼朝向推导：不再假设骨骼局部 +X 沿手臂，而是用肩→肘→腕子骨位置计算局部轴，兼容原 Exigent 与新骑士骨架（避免护手扭转/飘走）。
- `src/game/characterModel.ts` / `src/game/bot.ts`：`createBotRig` 接收 `characterVariant`；Bot 按 `game.world.mapId === 'de-castle'` 使用 `'castle'`，其余地图保持 `'exigent'`；重生/换职业也保持该阵营模型。
- `src/game/viewmodel.ts`：地图切换时同步重建第一人称手臂（de-castle 用骑士护手，其它地图用 Exigent 手臂）。
- `src/game/Game.ts`：`prepareMap('de-castle')` 并行预载地图、城堡 SMG 与 `preloadCastleCharacter()`；加载遮罩期间 warmup 城堡角色材质。

## P1 动画与贴图升级（2026-12）

- **披风骨链**：骨架从 21 根扩展到 **27 根**，新增 3 条披风链（左/中/右 × Upper/Lower，共 6 根，父级 Spine4）；主披风与侧摆按高度/横向分配权重。`applyPose` 驱动完身体骨后，按 `CapeMotion`（swing / side / flare / twist / flutter）在父空间旋转披风骨；`characterModel.ts` 用弹簧阻尼驱动待机微风、行走后摆、转身/横移离心、落地/受击冲击。
- **贴图**：新增 `prep_textures.py`，从 `armor_source.glb` 提取 2048² 源贴图，输出 `game/`（base 1024 / normal+orm 512）与 `game_hd/`（base 2048 / normal+orm 1024）。原版法线几乎全平，脚本从 base 亮度高频细节合成细节法线，补足甲片接缝/布料褶皱。
- **双版本 GLB**：`rig_armor.py` 支持 `ARMOR_TEXDIR` / `ARMOR_OUT` 环境变量；基础版 `armor_castle.glb`（944KB，移动端）与高清版 `armor_castle_hi.glb`（1.4MB，桌面/高端触屏）。游戏内自适应选择。
- **动作**：待机改为错步宽站姿 + 微屈膝 + 重心横移（双脚 IK 反向补偿保持踩地）+ 分层呼吸/头部扫视；持枪从横抱改为低戒备斜持，瞄准时抬枪贴肩；行走加强骨盆起伏、躯干反向扭转、落脚缓冲与披风滞后。
- **头盔朝向修复**：`poseDelta` 原先直接改写传入的共享四元数临时变量，导致 `neck` 之后 `head` 复用了颈部目标四元数，两个竖直骨四元数相乘把头盔翻转 180°。改为独立 `tmpPoseQuat` 后头盔面罩/羽饰方向正确（正面见十字眼缝，羽饰在脑后）。
- **走姿收窄**：走路时双脚间距压缩到约 26% 的站立宽度（约 1–1.5cm 侧向偏移）、脚尖外八从 ~6° 降到 ~2°，并降低步行时的屈膝/前倾/头部起伏；站立与瞄准时才保留错步宽站姿。
- 动作实拍：`renders/anim_idle_low_ready.png`、`renders/anim_walk_cape.png`。

## 文件

| 文件 | 说明 |
|---|---|
| `armor_source.glb` | 用户提供的原始模型（7.5 MB，保留作源文件） |
| `rig_armor.py` | Blender 管线：导入源模型 → 建 ValveBiped 兼容骨架 → 连通件分析 + 蒙皮权重（含头部/披风/腿布修正）→ 导出 `armor_body` / `armor_fp_arms` → 导出 GLB |
| `armor_rigged.blend` | 绑定后的 Blender 工程（可继续改权重/骨架） |
| `game/armor_base.png` / `armor_normal.png` / `armor_orm.png` | 降采样后的烘焙贴图（1024 / 512 / 512） |
| `renders/` | 游戏内实拍：蓝/红骑士近景、红队小队、第一人称护手与城堡 SMG |

## 复现

```bash
# 在 Blender MCP 内执行 rig_armor.py（重新生成 src/assets/models/armor_castle.glb）
python3 blender/de_castle/bl_mcp.py exec /tmp/armor_rig_run.py 240
```

游戏内验证：`npm run typecheck && npm test && npm run build`；浏览器测试确认仅进入 de-castle 时请求 `armor_castle.glb`，前三张 TDM 地图及 Shipment 仍为原 Exigent 角色与旧 SMG。

> 2026-12 更新：第一人称手部现已改用独立重制的 `fp_arms_knight_blue.glb` / `fp_arms_knight_red.glb`（见 `blender/fp_arms/`），不再使用本 GLB 内的 `armor_fp_arms` 网格渲染第一人称；Bot 仍使用本 GLB 的完整骑士模型。
