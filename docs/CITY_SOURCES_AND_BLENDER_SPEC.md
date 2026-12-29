# 城市原始参考来源与跨设备 Blender 建模交接规范

> 本清单用于另一台装有 Blender 的设备直接开工：包含 **已核验的高角度航拍参考入口（Wikimedia Commons）**、**真实 OSM/GPS 抓取范围（可直接粘贴进 Blosm / BlenderGIS）** 以及 **统一的 `.glb` 导出约定**。

---

## 1. 优先城市参考来源与 OSM 抓取范围

所有城市均对齐 **洛杉矶当前机位标准**：手机竖屏 `9:16`、高空陡俯视（约 `38°–52°` 俯角）、**满屏都是城市肌理（顶部少留或不留空天）**、地标簇聚拢在画面中部、道路从最底边一路连通到最顶边。

| 城市 | 本地/在线航拍参考入口 | Blosm / BlenderGIS 建议抓取范围（Lat/Lon 中心与覆盖） | 推荐镜头朝向 |
|---|---|---|---|
| **洛杉矶（LA）** | 本地已有：[ee00eb3dd39f6bff4d6d955cff15a057.jpg](file:///E:/boringcode/city-flash/ee00eb3dd39f6bff4d6d955cff15a057.jpg) | 中心 `34.0505, -118.2551`（东西 `~2.4km` × 南北 `~3.8km`） | 朝北/西北，完整覆盖 DTLA 岛状高楼 + I-10/110 弧线 |
| **上海（陆家嘴+外滩）** | [Category:Skylines of Lujiazui](https://commons.wikimedia.org/wiki/Category:Skylines_of_Lujiazui) / [Lujiazui Skyline from Bund.jpg](https://commons.wikimedia.org/wiki/File:Lujiazui_Skyline_from_Bund.jpg) / [Lujiazui night.jpg](https://commons.wikimedia.org/wiki/File:Lujiazui_skyline_by_night_from_Bund,_fully_illuminated.jpg) | 中心 `31.2397, 121.4998`（东西 `~2.6km` × 南北 `~3.6km`） | 朝东北或西南，把 **黄浦江 S 弯 + 三件套 + 东方明珠 + 外滩** 压进中段 |
| **纽约（曼哈顿）** | [Manhattan - Aerial view looking north.jpg](https://commons.wikimedia.org/wiki/File:Manhattan_-_Aerial_view_looking_north.jpg) / [Category:Aerial photographs of Manhattan](https://commons.wikimedia.org/wiki/Category:Aerial_photographs_of_Manhattan,_New_York_City) | 中城中心 `40.7549, -73.9840`（东西 `~2.2km` × 南北 `~4.0km`） | **正北俯瞰**，下部规整街道峡谷 + 中段帝国大厦/克莱斯勒 + 远景中央公园南缘 |
| **香港（维港·中环）** | [Category:Aerial photographs of Hong Kong](https://commons.wikimedia.org/wiki/Category:Aerial_photographs_of_Hong_Kong) / [Category:Views from Victoria Peak](https://commons.wikimedia.org/wiki/Category:Views_from_Victoria_Peak_(Victoria_Harbour)) | 中心 `22.2855, 114.1588`（东西 `~2.6km` × 南北 `~3.4km`） | 由太平山斜俯维港向北看，中环 IFC/中银在前中景，尖沙咀/九龙铺满远景 |
| **东京（新宿）** | [USAF aerial view of Shinjuku.jpg](https://commons.wikimedia.org/wiki/File:US_Air_Force_photo_170903-F-PM645-1558_An_aerial_view_of_Shinjuku%E2%80%99s_skyscraper_district_from_a_UH-1N_Iroquois.jpg) / [Shinjuku station aerial.jpg](https://commons.wikimedia.org/wiki/File:Shinjuku_station,_Tokyo,_Japan_--_aerial_photo,_2008-04-11.jpg) | 中心 `35.6915, 139.6960`（东西 `~2.4km` × 南北 `~3.4km`） | 朝东/东南或西南，西新宿高层簇居中，JR 铁路与首都高贯穿左右 |
| **伦敦（金融城+泰晤士河）** | [Category:Aerial photographs of London](https://commons.wikimedia.org/wiki/Category:Aerial_photographs_of_London) / [City of London skyline.jpg](https://commons.wikimedia.org/wiki/File:City_of_London_skyline_from_London_City_Hall_-_Oct_2008.jpg) | 中心 `51.5110, -0.0820`（东西 `~2.6km` × 南北 `~3.4km`） | 越过南岸碎片大厦向北俯瞰泰晤士河与金融城玻璃塔簇 |
| **重庆（渝中半岛）** | [Category:Raffles City Chongqing](https://commons.wikimedia.org/wiki/Category:Raffles_City_Chongqing) / [Category:Aerial photographs of Chongqing](https://commons.wikimedia.org/wiki/Category:Aerial_photographs_of_Chongqing) | 中心 `29.5630, 106.5800`（东西 `~2.4km` × 南北 `~3.2km`） | 沿渝中半岛向朝天门俯瞰，两江夹半岛 + 千厮门大桥 + 来福士居中 |
| **北京（国贸 CBD）** | [Category:Beijing CBD](https://commons.wikimedia.org/wiki/Category:Beijing_CBD) | 中心 `39.9130, 116.4610`（东西 `~2.8km` × 南北 `~3.6km`） | 沿长安街/建国路高空俯瞰，中国尊 + 央视大楼居中，笔直主轴线贯穿 |
| **广州（珠江新城）** | [Category:Zhujiang New Town](https://commons.wikimedia.org/wiki/Category:Zhujiang_New_Town) | 中心 `23.1167, 113.3210`（东西 `~2.6km` × 南北 `~3.6km`） | 越过广州塔向北俯瞰花城广场中轴线 + 东西塔对称群 + 猎德大桥 |
| **深圳（福田中心/后海）** | [Category:Skylines of Shenzhen](https://commons.wikimedia.org/wiki/Category:Skylines_of_Shenzhen) | 中心 `22.5345, 114.0558`（东西 `~2.6km` × 南北 `~3.4km`） | 朝北俯瞰深南大道 + 平安金融中心，玻璃幕墙密度极高 |
| **成都（金融城双塔）** | [Category:Skylines of Chengdu](https://commons.wikimedia.org/wiki/Category:Skylines_of_Chengdu) | 中心 `30.5775, 104.0648`（东西 `~2.4km` × 南北 `~3.4km`） | 天府大道中轴线直穿金融城双塔，适合高速直线+横向穿梭 |
| **杭州（钱江新城）** | [Category:Qianjiang New City](https://commons.wikimedia.org/wiki/Category:Qianjiang_New_City) | 中心 `30.2442, 120.2145`（东西 `~2.8km` × 南北 `~3.6km`） | 钱塘江宽阔江面 + 日月同辉（大金球/大剧院）+ 奥体大莲花 |
| **武汉（两江四岸）** | [Category:Skylines of Wuhan](https://commons.wikimedia.org/wiki/Category:Skylines_of_Wuhan) | 中心 `30.5480, 114.2940`（东西 `~3.2km` × 南北 `~3.8km`） | 长江大桥跨江直线冲刺 + 黄鹤楼/龟山电视塔对望 |
| **南京（新街口/紫峰）** | [Category:Skylines of Nanjing](https://commons.wikimedia.org/wiki/Category:Skylines_of_Nanjing) | 中心 `32.0620, 118.7790`（东西 `~2.6km` × 南北 `~3.6km`） | 紫峰大厦 + 鼓楼/玄武湖边际 + 新街口十字主轴 |
| **西安（钟楼/大雁塔）** | [Category:Skylines of Xi'an](https://commons.wikimedia.org/wiki/Category:Skylines_of_Xi'an) | 中心 `34.2594, 108.9470`（东西 `~2.6km` × 南北 `~3.4km`） | 规整方正城墙街格，极适合 S 弯穿梭与雪夜古今反差 |
| **天津（海河）** | [Category:Skylines of Tianjin](https://commons.wikimedia.org/wiki/Category:Skylines_of_Tianjin) | 中心 `39.1360, 117.1960`（东西 `~2.6km` × 南北 `~3.4km`） | 海河弯曲两岸 + 天津之眼/津塔，桥梁密集 |
| **苏州（金鸡湖）** | [Category:Gate to the East](https://commons.wikimedia.org/wiki/Category:Gate_to_the_East) | 中心 `31.3185, 120.6805`（东西 `~2.6km` × 南北 `~3.4km`） | 金鸡湖水面 + 东方之门（大秋裤）居中构图极醒目 |
| **长沙（五一/橘子洲）** | [Category:Skylines of Changsha](https://commons.wikimedia.org/wiki/Category:Skylines_of_Changsha) | 中心 `28.1945, 112.9765`（东西 `~2.6km` × 南北 `~3.6km`） | 湘江 + 橘子洲长条江心岛 + IFS 国金中心高楼群 |

> **说明**：当前工具环境无本地文件直下权限（且 Wikimedia 大图需按各页面授权署名使用），上述页面均为公开可下载的高清入口。用 **Blender + Blosm** 抓真实 OSM 地形与建筑后，以上航拍图主要用来**校验材质色调、屋顶细节、夜景亮灯分布和机位角度**。

---

## 2. 跨设备 Blender 统一导出规范（直接对接本仓库引擎）

为保证另一台设备导出的 `.glb` 能**零改代码热插拔**进当前 Three.js 闪电引擎，请遵守以下 4 条约定：

1. **坐标系与缩放**：
   - Blender 导出 glTF 2.0（勾选 **+Y Up**），北向对齐 **`-Z`**，单位 `1 Blender unit = 1m`（建议导出时统一按 `0.1` 缩放到引擎尺度，与当前 `la.ts` 保持一致量级）。
   - 平原城市的主路网层尽量贴齐 `y = 0`；跨江大桥/高架立交保留真实高度 `y > 0`。
2. **Collection / Mesh 命名分离**（便于引擎实时切换昼夜与天气）：
   - `roads`：主干道与支路柏油面（引擎会在雨天自动压低 `roughness` 做湿路反光）。
   - `freeways`：高架桥面与桥墩。
   - `buildings`：普通街区建筑（建议烘焙 **AO + 日间基底色**，夜间单独挂载窗口 `emissive` 贴图）。
   - `landmarks`：每座城市的 3–8 个高识别度地标（单独精细建模，例如 U.S. Bank、东方明珠、帝国大厦、中银大厦）。
   - `water`：江河湖海水面（上海黄浦江、香港维港、伦敦泰晤士河、重庆两江）。
   - `terrain`：山体/地形网格（如有）。
3. **贴图与包体预算（面向抖音小站 / 手机端）**：
   - 单城 `.glb` 建议控制在 **8–15 MB** 内，开启 **Draco** 网格压缩 + **KTX2 / WebP** 贴图。
   - 必交 2 张核心烘焙图：`baseColor + AO`（日间层次感核心）与 `windowEmissiveMask`（夜间窗灯核心）。
4. **配套路网 JSON**：
   - 导出同坐标系的 `nodes + edges`（结构同 [types.ts](file:///E:/boringcode/city-flash/src/config/types.ts) 中的 `CityConfig`），同时记录推荐的 `cameraPos`、`cameraTarget`、`cameraFov` 和一条验收兜底路线 `heroFallbackRoute`。

---

## 3. Blender 端快速开工步骤（推荐 Blosm 插件）

1. 在 Blender 安装 **Blosm**（或 BlenderGIS）。
2. 在插件中输入上表对应城市的中心经纬度范围，勾选 **Import Terrain + Buildings + Roads + Water**。
3. 单独精修 3–5 栋核心地标的轮廓和顶部发光细节（普通街区建筑直接用 OSM 高度挤出 + 统一程序化窗格/屋顶贴图）。
4. 烘焙一张 **Ambient Occlusion** 叠进建筑与街道底部（这是消除“塑料沙盘感”、接近电影真实感最关键的一步！）。
5. 按第 2 节命名导出 `public/models/<city_id>.glb`，放回本仓库即可直接接入现有闪电 VFX、昼夜切换、天气系统和抖音 HUD。

---

## 4. Blender 建模核心清单与预期效果

### 4.1 必须处理的内容
1. **真实建筑体块与背面完整度**：
   - 因引擎已支持 **`全景 / 追尾 / 仰拍`** 三种导演视角，高楼**四面立面、底层裙楼、屋顶设备**都需要完整建模，避免低空追尾视角穿帮或看到空白背面。
   - **优先精修每座城 3–6 个标志性地标**（例如洛杉矶 U.S. Bank Tower、Wilshire Grand、Aon Center；上海三件套、东方明珠、外滩建筑群）。
2. **道路与高架/桥梁结构**：
   - 主干道、支路、跨江大桥、立交桥必须严格独立命名（`roads` / `freeways`），桥面与地面留出真实高差与桥墩。
   - 保证所有可跑道路连续不断裂，方便导出同坐标系的 `nodes + edges` 路网 JSON。
3. **材质分层与烘焙（决定电影真实感的命门）**：
   - **日间层**：`baseColor` 叠加烘焙后的 **Ambient Occlusion（AO）**，重点压深楼根与街角暗缝。
   - **夜间层**：独立的 **`windowEmissiveMask`** 窗口亮灯贴图（主干道和核心办公楼较亮，远景暗窗保留层级）。
   - **高反光层**：玻璃幕墙与江海水面（`water`）保持清晰 `roughness / metalness` 分离，便于引擎接入 **PMREM 天空环境反射（IBL）** 与 **Bloom 泛光**。
4. **包体与性能控制（面向抖音小游戏 / 手机端）**：
   - 单城 `.glb` 建议控制在 **8–15 MB** 内，开启 **Draco** 压缩，贴图采用 `WebP` 或 `KTX2`（单张 ≤ `1024px–2048px`）。

### 4.2 预期视觉效果标准
- **空城静帧（无特效）**：无论白天还是夜晚，都能 0.5 秒一眼认出是哪座城市；楼底有真实阴影接地感（AO），屋顶细节丰富不光秃，告别“积木沙盘感”。
- **全景视角（9:16 竖屏）**：从底边到顶边铺满城市肌理，地标簇聚集在画面中段，无大片 wasted 空天或边缘断崖。
- **追尾 / 仰拍视角**：低空穿越摩天楼峡谷时无空白背墙、无穿模悬浮桥面，玻璃幕墙与湿路能清晰反射闪电动态点光源与 Bloom 泛光。

---

## 5. `.glb` 导出后对接开发的注意点

1. **文件路径与注册表对齐**：
   - 放入 `public/models/<city_id>.glb` 与 `public/models/<city_id>.json`（`<city_id>` 需与 [registry.ts](file:///E:/boringcode/city-flash/src/config/cities/registry.ts) 中一致，如 `la`、`shanghai`、`beijing`）。
   - 上线对应城市时，将 `registry.ts` 中该城市的 `ready` 改为 `true`。
2. **Mesh 命名关键词必须匹配 [cityLoader.ts](file:///E:/boringcode/city-flash/src/city/cityLoader.ts)**：
   - 包含 `road` / `street` / `freeway` → 自动识别为路面（雨天自动切换湿路高反光）。
   - 包含 `water` / `river` / `harbour` → 自动识别为水面（强天光/闪电反射）。
   - 包含 `building` / `landmark` / `tower` → 自动绑定夜间 `emissiveIntensity` 开关，并加入 **`occluderMeshes`**（用于 **3D 楼后声音低通闷音** 与 **追尾相机防穿楼抬升**）。
3. **JSON 路网坐标务必与 `.glb` 1:1 对应**：
   - `nodes` 的 `x, z` 必须落在 `.glb` 导出后的真实道路中心线上；如果 `.glb` 缩放了 `0.1`，JSON 坐标也要同步缩放 `0.1`。
   - 建议每个城市在 JSON 里至少配置 **3–4 条 `recommendedRoutes`**（如「地标穿心」「极限蛇形」「跨江冲刺」），路线弹窗的 `推荐` Tab 会自动读取。
4. **Draco 解码器提醒**：
   - 如果 Blender 导出了 Draco 压缩的 `.glb`，对接时需在 `cityLoader.ts` 中为 `GLTFLoader` 挂载 `DRACOLoader` 并拷贝解码器文件到 `public/draco/`。
5. **验收顺序（每次接入新城市必查）**：
   - ① 开启 `设定 → 路网参考线`，核对绿线和真实 `.glb` 道路是否完全重合；
   - ② 切换 `全景 / 追尾 / 仰拍` 三个视角检查有无穿楼、背面空白或边缘断崖；
   - ③ 切换 `昼/夜` 和 `晴/雨/雾/雪` 检查玻璃窗灯、湿路反光与 Bloom 泛光不过曝；
   - ④ 戴耳机实测钻进高楼背面时，音乐与破空声是否准确触发**低通闷音滤波**。
