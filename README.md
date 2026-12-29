# City-Flash（城市穿越）

面向手机竖屏（抖音小站 / 抖音小游戏 / H5）的 3D 城市高速穿越交互体验：玩家在高空俯瞰熟悉的地标城市，通过 **推荐 / 点选 / 手绘** 规划路线，以 **全景 / 追尾 / 仰拍** 三种导演视角观看极速闪电穿越大楼峡谷，并支持昼夜、晴雨雾雪、战衣光色与一键生成战绩海报 / 抖音原生录屏分享。

## 已实现功能

- **3D 洛杉矶 DTLA 核心街区垂直切片**（`src/config/cities/la.ts`、`src/city/cityBuilder.ts`、`src/city/textures.ts`）
  - 完整收拢地标群（Wilshire Grand Center、U.S. Bank Tower、Aon Center、Gas Company Tower、Figueroa at Wilshire、One/Two California Plaza、Bank of America Plaza），搭配 101/110 弧形高速立交、明亮商业仓库带与满屏城市网格肌理。
- **电影感分层闪电与渲染管线**（`src/core/runnerVfx.ts`、`src/city/envMap.ts`、`src/core/weather.ts`）
  - 距离分级 LOD：近景前倾奔跑人形剪影与残影 → 中景拉伸白热流线 → 远景纯闪电脉络。
  - **5 缕并列跳跃电弧**、过弯甩火星、雨天湿路倒影带、动态实时点光源照亮两侧幕墙。
  - **PMREM 程序化天空/城市环境反射（IBL）** + 昼夜自适应 **`UnrealBloomPass` 选择性泛光** + 阻尼微震屏。
  - 保留最近 3 趟极淡历史轨迹记忆。
- **路线规划与玩法闭环**（`src/ui/routePlanner.ts`、`src/core/routing.ts`）
  - 弹窗支持 **`推荐 / 点选 / 手绘`**（含指尖上方 `2.35×` 放大镜、沿街吸附、A\* 自动补全、撤回/重画、闪电充能出发）。
  - 随机路径强化横向 S 弯穿梭，并按真实弧长动态计算观赏时长；支持 `1× / 1.5× / 2×` 速度档位与 **全城漫游（30s / 60s）**。
  - 跑完顶部轻浮战绩卡（路线称号、耗时、急弯数），支持 **`追尾重看`**、**`再来`** 与 **`导出海报 / 发抖音`**。
- **动态分轨声音引擎**（`src/audio/soundEngine.ts`）
  - `music / sfx / voice` 三轨架构，默认 **「混合定稿版」**（太鼓战鼓 + 弦乐断奏 + 铜管 + 16 分音符电子高频脉冲），可实时对比切换 `管弦战鼓` / `电子脉冲`。
  - 随速度倍率实时拉升 BPM（`144 → 172 → 200 BPM`）；**3D 射线检测高楼遮挡并同步触发低通闷音滤波**；抵达终点后延续 **2s 渐弱节奏尾奏**。
- **`.glb` 城市热插拔与跨平台适配**（`src/city/cityLoader.ts`、`src/config/cities/registry.ts`、`src/platform/`）
  - 已预置 **18 座城市注册表**（洛杉矶默认内置，另含上海、北京、广州、深圳、香港、重庆、成都、杭州、武汉、南京、西安、天津、苏州、长沙及纽约、东京、伦敦）。
  - 对齐抖音小站右上角 **5 颗黄金按钮 HUD**（`穿越 / 路线 / 视角 / 城市 / 设定`），子菜单向左展开，避开底部文案区与右下方原生互动栏。
  - 跨平台录屏适配：抖音小游戏自动调用 `tt.getGameRecorderManager()` + `tt.shareAppMessage`，H5 环境自动抓取高潮定格帧导出高清战绩海报 PNG。

## 本地运行与构建

```bash
pnpm install
pnpm dev      # 启动本地开发预览
pnpm build    # TypeScript 类型检查 + Vite 生产构建
```

## 相关文档

- **Blender 建模清单、预期效果、18 城 OSM 坐标与 `.glb` 对接注意点**：[docs/CITY_SOURCES_AND_BLENDER_SPEC.md](./docs/CITY_SOURCES_AND_BLENDER_SPEC.md)
- **产品需求讨论稿**：[城市穿越_PRD_v0.1.md](./城市穿越_PRD_v0.1.md)

## `.glb` 新城市接入速查

1. 将 Blender 导出的 `<city_id>.glb` 与 `<city_id>.json` 放入 `public/models/`。
2. 在 `src/config/cities/registry.ts` 中将对应城市的 `ready` 设为 `true`。
3. 确认 Mesh 命名包含 `road/street/freeway`、`water/river/harbour`、`building/landmark/tower`，并在游戏内开启 `设定 → 路网参考线` 核对对齐、三视角防穿楼与遮挡闷音效果。
