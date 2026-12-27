# 第一人称手臂 / 手部重制（fp_arms_*.glb）

为所有模式的第一人称视角重新制作了带完整五指骨骼的专用手臂/手部模型与动画：

- TDM 蓝队 / Destiny：**Spec-Ops** 战术手套 + 蓝钢护臂（`fp_arms_specops.glb`）
- TDM 红队 / Zombie：**Desert Ranger** 露指手套 + 红布腕带 + 裸前臂（`fp_arms_ranger.glb`）
- de-castle 蓝/红队：**Knight Gauntlet** 板甲护手 + 皮革指腹 + 阵营纹章（`fp_arms_knight_blue.glb` / `fp_arms_knight_red.glb`）

![各模式实机效果](renders/styles_sheet.jpg)

## 模型规格

| 版本 | 三角面（双臂合计） | 骨骼 | 贴图 | 文件大小 |
|---|---:|---:|---|---:|
| `fp_arms_specops.glb` | 7,240 | 36 | 512² 手绘风格图集（WebP） | 341 KB |
| `fp_arms_ranger.glb` | 4,312 | 36 | 512² | 210 KB |
| `fp_arms_knight_blue.glb` | 8,136 | 36 | 512² | 382 KB |
| `fp_arms_knight_red.glb` | 8,136 | 36 | 512² | 382 KB |

- 每个版本只有一个 SkinnedMesh + 1 个 toon 材质（1 次 draw call），不投射阴影；只加载当前阵营/地图需要的版本。
- 骨骼（每侧 18 根，共 36 根）：`{R,L}_UpperArm`、`{R,L}_Forearm`、`{R,L}_Hand`、`{R,L}_Thumb1..3`、`{R,L}_Index1..3`、`{R,L}_Middle1..3`、`{R,L}_Ring1..3`、`{R,L}_Pinky1..3`。
- 掌心、手指、前臂、护臂、护手甲、袖口、绑带、铆钉全部为真实建模；手指有 3 段关节、指腹与指背甲片，握持时逐指弯曲。
- 掌面/掌心参数、手指关节位置与弯曲轴由 GLB 绑定姿态自动读取（`src/game/fpArms.ts`），不依赖手写骨骼轴假设。

## 骨骼与绑定约定

- 游戏空间：`+X` 右、`+Y` 上、`-Z` 前；绑定姿态双臂沿 `-Z` 伸展，手腕在 `(±0.55, 0, -0.53)`。
- 手部规范姿态：原点在腕关节，手指沿 `-Z`，手掌法线 `-Y`，右手拇指在 `-X`，左手镜像。
- 手掌接触点：`FP_PALM_CENTER_LOCAL = (0, -0.025, -0.060)`；武器握把以“掌心接触点 + 朝向”描述，腕部位置反推，保证手贴住握把而不是悬空/穿进枪体。
- 手指弯曲矩阵在 JS 中按关节链累积计算，并直接驱动骨骼世界矩阵；手臂使用双骨骼 IK（上臂/前臂长度来自绑定骨架），肩膀固定在镜头左右下角，不随换弹侧倾/翻滚而甩动。

## 手部动画（`viewmodel.ts` + `fpArms.ts` + `fpGrips.ts`）

- **待机/移动/冲刺/后坐**：双手锁定在武器握把上，随武器摆动；换枪、跳跃、后坐时保持贴合。
- **开火**：扳机食指额外弯曲（`triggerPulse`），后坐与枪口火光同步。
- **瞄准（ADS）**：手随武器缩放/位移保持握把，手部尺寸按枪械缩放平滑补偿。
- **弹匣换弹（手枪/SMG/狙击/LMG/城堡弹鼓/全部 Destiny 武器）**：
  - 左手离开护木 → 抓住弹匣 → 随旧弹匣抽出/抛下 → 等待新弹匣 → 扶住新弹匣推入 → 空仓挂机/上膛（握拉机柄/枪机）→ 回到护木；
  - 右手保持握把，换弹期间食指抬离扳机（`guard` 预设）；
  - 换弹过程中每帧手指预设平滑混合（张开/捏取/握持/拉栓）。
- **霰弹枪**：逐发从左侧弹袋取弹 → 捏弹 → 送入装填口 → 循环；换弹结束回到泵动护木，拉动泵杆并复位；开火后的每发泵动也会带动左手前后拉动。
- **拉栓狙击**：换弹结束后左手移动到枪机位置，后拉/前推上膛后回到护木。
- **投掷物**：右手从下方握持手雷/闪光弹，左手捏住拉环向左拔出；出手后双手平滑回到武器，投掷物略微推远镜头避免占满屏幕。
- **模式/队伍切换**：进入地图/切换阵营时重建对应手臂；进入 `de-castle` 时才懒加载骑士护手 GLB，其他地图不请求。

## 握持预设（`src/game/fpArmRig.ts`）

`FP_GRIP_PRESETS` 提供 14 种每指三关节角度预设：`open`、`relaxed`、`pistol`、`rifle`、`foregrip`、`mag`、`pump`、`bolt`、`pinch`、`trigger`、`guard`、`throwGrip`、`fist`、`brace`。`fpGrips.ts` 为全部 15 把武器 + 城堡 SMG 提供左右手握持点、朝向、手部缩放、弹匣抓取点与上膛路径，并为每把枪的换弹/泵动/枪机动作指定朝向。

## 文件

| 文件 | 说明 |
|---|---|
| `atlas_layout.json` | 512² 图集区域布局与四套版本配色 |
| `gen_textures.py` | 生成手绘风格 PBR 基色图集（PIL 程序化笔触/接缝/铆钉/磨损） |
| `build_fp_arms.py` | Blender 无头脚本：程序化建模手指/手掌/前臂/护甲、蒙皮权重、骨骼、导出 GLB |
| `textures/fp_arms_*.png` | 图集源文件（导出时内嵌为 WebP） |
| `fp_arms.blend` | 最近一次生成的 Blender 工程（可继续编辑模型/权重） |
| `renders/` | `blender_bind_pose.jpg` 绑定姿态预览 + 各模式游戏内实拍（`styles_sheet.jpg` 汇总） |

游戏内集成源码：

- `src/game/fpArmRig.ts`：手部姿态数学、手指弯曲预设、双骨骼 IK
- `src/game/fpArms.ts`：GLB 懒加载/转换 toon 材质/骨骼驱动/手指平滑
- `src/game/fpGrips.ts`：全部武器握持与换弹手部数据
- `src/game/viewmodel.ts`：换弹/泵动/拉栓/投掷手部编排
- `src/game/weaponModels.ts`：旧程序化手臂几何已移除，仅保留锚点组

## 复现与验证

```bash
python3 blender/fp_arms/gen_textures.py
/Applications/Blender.app/Contents/MacOS/Blender --background \
  --python blender/fp_arms/build_fp_arms.py
npm run typecheck
npm test
npm run build
```

游戏内验证结果（移动端 1280×720 模拟）：

- TDM（Ice Arena / 蓝队）、Zombie（Spooky House / 红队）、Destiny（Starfall Sanctum）、de-castle（蓝/红骑士）全部 60 FPS，无运行时异常。
- `de-castle` 额外加载 `fp_arms_knight_blue/red.glb`；非城堡模式只加载 `fp_arms_specops/ranger.glb`，不请求骑士护手或城堡资产。
- 自动化测试：`src/game/__tests__/fpArms.test.ts`（握持数据覆盖全部武器/模式、姿态基底、IK 长度约束、预设与混合）。
