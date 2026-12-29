import './styles/main.css';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { CITY_REGISTRY, type CityManifestEntry } from './config/cities/registry';
import { LOS_ANGELES_CONFIG } from './config/cities/la';
import { SUITS } from './config/suits';
import type { CityConfig, SuitId, TimeOfDay, WeatherMode } from './config/types';
import { loadCityHandle, type LoadedCityHandle } from './city/cityLoader';
import { createCityEnvMaps } from './city/envMap';
import { analyzeRoute, buildSampledPath, pickRandomHeroRoute } from './core/routing';
import { RunnerVfxSystem } from './core/runnerVfx';
import { CloneSplitSystem } from './core/skillEffects';
import { WeatherSystem } from './core/weather';
import { SoundEngine } from './audio/soundEngine';
import { HUD_HOST_STORAGE_KEY, resolveHudHostProfile } from './platform/hudHost';
import { CrossPlatformRecorder } from './platform/recorder';
import { RoutePlannerModal } from './ui/routePlanner';

const stage = document.querySelector<HTMLElement>('#stage')!;
const canvas = document.querySelector<HTMLCanvasElement>('#scene-canvas')!;
const cityBadge = document.querySelector<HTMLElement>('#city-badge')!;
const hudRail = document.querySelector<HTMLElement>('#hud-rail')!;
const runCard = document.querySelector<HTMLElement>('#run-card')!;
const runTitleEl = document.querySelector<HTMLElement>('#run-title')!;
const runStatsEl = document.querySelector<HTMLElement>('#run-stats')!;
const roamPill = document.querySelector<HTMLElement>('#roam-pill')!;
const roamTextEl = document.querySelector<HTMLElement>('#roam-text')!;

// 应用 HUD 锚点模式（默认抖音小站态 douyin_feed，可用 ?hud=standalone 切换）
let storedHud: string | null = null;
try {
  storedHud = localStorage.getItem(HUD_HOST_STORAGE_KEY);
} catch {
  // 忽略存储不可用
}
const hudProfile = resolveHudHostProfile(window.location.search, storedHud);
hudRail.dataset.hudProfile = hudProfile;

// Three.js 场景初始化（preserveDrawingBuffer 供海报/录屏帧抓取）
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
let activeCity: CityConfig = LOS_ANGELES_CONFIG;
let activeEntry: CityManifestEntry = CITY_REGISTRY[0];
let cityHandle: LoadedCityHandle | null = null;

const camera = new THREE.PerspectiveCamera(activeCity.cameraFov, 9 / 16, 1.0, 1800);
const baseCamPos = new THREE.Vector3(...activeCity.cameraPos);
const baseCamTarget = new THREE.Vector3(...activeCity.cameraTarget);
camera.position.copy(baseCamPos);
camera.lookAt(baseCamTarget);

// 程序化天空 IBL 环境反射贴图（玻璃幕墙 / 雨夜湿路立刻通透真实）
const envMaps = createCityEnvMaps(renderer);
scene.environment = envMaps.night;

// 后期管线：选择性 UnrealBloomPass 泛光（电弧白芯 + 地标尖顶 + 湿路溢出映画级辉光）
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(stage.clientWidth || 390, stage.clientHeight || 844),
  0.54,
  0.65,
  0.62,
);
const outputPass = new OutputPass();
composer.addPass(renderPass);
composer.addPass(bloomPass);
composer.addPass(outputPass);

// 天气与空气透视
const weatherSys = new WeatherSystem(scene);
scene.add(weatherSys.group);

// 电影感分层闪电与人物系统
const vfx = new RunnerVfxSystem(SUITS.gold);
scene.add(vfx.group);

// 第二名极速者（追逐技能）与轻量多重残影分身系统（零额外 PointLight）
const rivalVfx = new RunnerVfxSystem(SUITS.crimson);
scene.add(rivalVfx.group);
const cloneSys = new CloneSplitSystem();
scene.add(cloneSys.group);

const CLONE_TIERS = [2, 4, 8];
let cloneTierIdx = 0;
let chaseClashFired = false;

// 跨平台录屏 / 海报导出适配层（抖音小游戏自动走原生录屏直发，H5 降级高清海报）
const recorder = new CrossPlatformRecorder();
const btnShareRun = document.querySelector<HTMLButtonElement>('#btn-share-run')!;
if (recorder.isDouyinNative()) {
  btnShareRun.textContent = '🎬 发抖音';
}

// 分轨声音引擎（music / sfx / voice）+ 遮挡低通闷音检测
const sound = new SoundEngine();
const raycaster = new THREE.Raycaster();
const rayDir = new THREE.Vector3();
let lastOccludeCheck = 0;
let isRunnerOccluded = false;

// 当前状态
const SPEED_PRESETS = [
  { mul: 1.0, icon: '1×', label: '标准' },
  { mul: 1.5, icon: '1.5×', label: '疾速' },
  { mul: 2.0, icon: '2×', label: '神速' },
];
let speedIdx = 0;
type CamMode = 'aerial' | 'chase';
const CAM_MODES: Array<{ id: CamMode; label: string }> = [
  { id: 'aerial', label: '全景' },
  { id: 'chase', label: '追尾' },
];
let camModeIdx = 0;
const curCamPos = new THREE.Vector3(...LOS_ANGELES_CONFIG.cameraPos);
const curCamLook = new THREE.Vector3(...LOS_ANGELES_CONFIG.cameraTarget);
const desiredCamPos = new THREE.Vector3();
const desiredCamLook = new THREE.Vector3();
let curFov = LOS_ANGELES_CONFIG.cameraFov;
let timeOfDay: TimeOfDay = 'night';
let weather: WeatherMode = 'clear';
let suitId: SuitId = 'gold';
let debugRoads = false;
let safeGuides = false;
let roamRemainingSec = 0;
let runCardTimer = 0;

function syncEnvironment(): void {
  cityHandle?.applyAtmosphere(timeOfDay, weather);
  weatherSys.apply(timeOfDay, weather);
  vfx.setEnvironment(timeOfDay, weather);
  rivalVfx.setEnvironment(timeOfDay, weather);
  scene.environment = timeOfDay === 'night' ? envMaps.night : envMaps.day;
  renderer.toneMappingExposure = timeOfDay === 'night' ? 1.14 : 1.0;

  // 昼夜自适应泛光：夜景电弧/霓虹辉光饱满，日间克制通透不过曝
  if (timeOfDay === 'night') {
    bloomPass.strength = weather === 'fog' ? 0.62 : 0.54;
    bloomPass.threshold = 0.58;
    bloomPass.radius = 0.66;
  } else {
    bloomPass.strength = weather === 'fog' ? 0.28 : 0.22;
    bloomPass.threshold = 0.88;
    bloomPass.radius = 0.44;
  }

  // 同步设定面板内的所有选中态
  document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((el) => {
    el.classList.toggle('active', Number(el.dataset.speed) === speedIdx);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((el) => {
    el.classList.toggle('active', el.dataset.time === timeOfDay);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((el) => {
    el.classList.toggle('active', el.dataset.weather === weather);
  });
  document.querySelectorAll<HTMLButtonElement>('[data-suit]').forEach((el) => {
    el.classList.toggle('active', el.dataset.suit === suitId);
  });
  document.querySelector('#cam-label')!.textContent = CAM_MODES[camModeIdx].label;
  const dot = document.querySelector<HTMLElement>('#suit-dot')!;
  dot.style.background = SUITS[suitId].swatch;
  dot.style.boxShadow = `0 0 8px ${SUITS[suitId].swatch}`;
}

const toastEl = document.querySelector<HTMLElement>('#toast')!;
let toastTimer = 0;
function showToast(msg: string): void {
  toastEl.textContent = msg;
  toastEl.hidden = false;
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.hidden = true;
  }, 2600);
}

let currentRouteIds: string[] = [];

function hideRunCard(): void {
  runCard.hidden = true;
  window.clearTimeout(runCardTimer);
}

function stopRoam(): void {
  roamRemainingSec = 0;
  roamPill.hidden = true;
}

function launchRoute(routeIds: string[]): void {
  hideRunCard();
  currentRouteIds = routeIds;
  const sampled = buildSampledPath(activeCity, routeIds, 0.25);
  recorder.startRunRecording();
  vfx.start(sampled);
}

function triggerRandomRun(): void {
  launchRoute(pickRandomHeroRoute(activeCity));
}

// 跑完回调：漫游中自动接力下一趟；否则弹出轻浮战绩卡（支持一键追尾重看 / 分享海报）
vfx.setOnComplete(() => {
  recorder.stopRunRecording();
  if (roamRemainingSec > 0) {
    triggerRandomRun();
    return;
  }
  if (currentRouteIds.length < 2) return;
  const stats = analyzeRoute(activeCity, currentRouteIds);
  const dur = vfx.getDurationSeconds().toFixed(1);
  runTitleEl.textContent = stats.title;
  runStatsEl.textContent = `${dur}s · ${stats.turns} 处急弯`;
  runCard.hidden = false;
  window.clearTimeout(runCardTimer);
  runCardTimer = window.setTimeout(() => {
    runCard.hidden = true;
  }, 6500);
});

// 第二幕：点选 + 手绘路线规划弹窗
const planner = new RoutePlannerModal(activeCity, {
  onLaunch: (nodeIds) => launchRoute(nodeIds),
  getAccentHex: () => SUITS[suitId].swatch,
});

function resize(): void {
  const w = stage.clientWidth || window.innerWidth;
  const h = stage.clientHeight || window.innerHeight;
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  bloomPass.setSize(w, h);
  camera.aspect = w / h;
  // 宽屏略微收窄视场角保持竖屏城景张力
  camera.fov = w / h > 0.72 ? activeCity.cameraFov + 4 : activeCity.cameraFov;
  camera.updateProjectionMatrix();
}

// HUD 菜单开合逻辑（5 颗黄金按钮：穿越 / 路线 / 视角 / 城市 / 设定）
const menuCity = document.querySelector<HTMLElement>('#menu-city')!;
const menuSettings = document.querySelector<HTMLElement>('#menu-settings')!;
const btnCity = document.querySelector<HTMLButtonElement>('#btn-city')!;
const btnSettings = document.querySelector<HTMLButtonElement>('#btn-settings')!;

function closeMenus(): void {
  menuCity.hidden = true;
  menuSettings.hidden = true;
  btnCity.setAttribute('aria-expanded', 'false');
  btnSettings.setAttribute('aria-expanded', 'false');
}

function renderCityMenu(): void {
  menuCity.replaceChildren();
  for (const entry of CITY_REGISTRY) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'hud-more-item';
    btn.classList.toggle('active', entry.id === activeEntry.id);
    const label = document.createElement('span');
    label.textContent = entry.name;
    const tag = document.createElement('span');
    tag.className = `city-pill-tag${entry.ready ? ' ok' : ''}`;
    tag.textContent = entry.id === activeEntry.id ? '当前' : entry.ready ? '可用' : '待模型';
    btn.append(label, tag);
    btn.addEventListener('click', () => {
      closeMenus();
      void switchCity(entry);
    });
    menuCity.append(btn);
  }
}

async function switchCity(entry: CityManifestEntry): Promise<void> {
  try {
    const nextHandle = await loadCityHandle(entry);
    if (cityHandle) {
      scene.remove(cityHandle.group);
      cityHandle.dispose();
    }
    cityHandle = nextHandle;
    activeEntry = entry;
    activeCity = nextHandle.config;
    cityHandle.debugGroup.visible = debugRoads;
    scene.add(cityHandle.group);

    // 同步相机、城市标题、路线弹窗与环境
    baseCamPos.set(...activeCity.cameraPos);
    baseCamTarget.set(...activeCity.cameraTarget);
    camera.position.copy(baseCamPos);
    camera.lookAt(baseCamTarget);
    document.querySelector('#city-label')!.textContent = activeCity.name;
    document.querySelector('.city-name')!.textContent = activeCity.name;
    document.querySelector('.city-sub')!.textContent = activeCity.subtitle;
    cityBadge.classList.remove('is-faded');
    window.setTimeout(() => cityBadge.classList.add('is-faded'), 2400);

    planner.setCity(activeCity);
    vfx.clearHistory();
    renderCityMenu();
    syncEnvironment();
    resize();
    triggerRandomRun();
    if (nextHandle.source === 'glb') {
      showToast(`已热加载 ${activeCity.name} 3D 模型`);
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : '城市加载失败';
    showToast(msg);
  }
}

document.querySelector<HTMLButtonElement>('#btn-rerun')!.addEventListener('click', () => {
  closeMenus();
  stopRoam();
  triggerRandomRun();
});

document.querySelector<HTMLButtonElement>('#btn-route')!.addEventListener('click', () => {
  closeMenus();
  stopRoam();
  hideRunCard();
  planner.open(currentRouteIds);
});

const btnCam = document.querySelector<HTMLButtonElement>('#btn-cam')!;
btnCam.addEventListener('click', () => {
  camModeIdx = (camModeIdx + 1) % CAM_MODES.length;
  const mode = CAM_MODES[camModeIdx];
  document.querySelector('#cam-label')!.textContent = mode.label;
  showToast(`视角：${mode.label}`);
});

document.querySelector<HTMLButtonElement>('#btn-replay-chase')!.addEventListener('click', () => {
  if (currentRouteIds.length < 2) return;
  camModeIdx = 1; // 切换到无人机追尾视角重看刚才那条路
  syncEnvironment();
  launchRoute([...currentRouteIds]);
});

document.querySelector<HTMLButtonElement>('#btn-replay-random')!.addEventListener('click', () => {
  triggerRandomRun();
});

btnShareRun.addEventListener('click', () => {
  if (currentRouteIds.length < 2) return;
  const stats = analyzeRoute(activeCity, currentRouteIds);
  recorder.shareOrExportPoster(
    canvas,
    {
      cityName: activeCity.name,
      routeTitle: stats.title,
      durationText: `${vfx.getDurationSeconds().toFixed(1)}s`,
      turns: stats.turns,
    },
    (msg) => showToast(msg),
  );
});

document.querySelector<HTMLButtonElement>('#btn-roam-stop')!.addEventListener('click', () => {
  stopRoam();
  showToast('已退出全城漫游');
});

btnCity.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = menuCity.hidden;
  closeMenus();
  renderCityMenu();
  menuCity.hidden = !next;
  btnCity.setAttribute('aria-expanded', String(next));
});

btnSettings.addEventListener('click', (e) => {
  e.stopPropagation();
  const next = menuSettings.hidden;
  closeMenus();
  menuSettings.hidden = !next;
  btnSettings.setAttribute('aria-expanded', String(next));
});

// 3 个一键电影氛围套餐
const PRESETS: Record<string, { time: TimeOfDay; weather: WeatherMode; suit: SuitId; cam: number; speed: number }> = {
  rain_gold_chase: { time: 'night', weather: 'rain', suit: 'gold', cam: 1, speed: 1 },
  fog_cyan_aerial: { time: 'night', weather: 'fog', suit: 'cyan', cam: 0, speed: 0 },
  snow_crimson_hero: { time: 'day', weather: 'snow', suit: 'crimson', cam: 1, speed: 2 },
};

document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const p = PRESETS[btn.dataset.preset || ''];
    if (!p) return;
    timeOfDay = p.time;
    weather = p.weather;
    suitId = p.suit;
    camModeIdx = p.cam;
    speedIdx = p.speed;
    vfx.applySuit(SUITS[suitId]);
    vfx.setSpeedMultiplier(SPEED_PRESETS[speedIdx].mul);
    syncEnvironment();
    closeMenus();
    triggerRandomRun();
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-speed]').forEach((btn) => {
  btn.addEventListener('click', () => {
    speedIdx = Number(btn.dataset.speed) || 0;
    vfx.setSpeedMultiplier(SPEED_PRESETS[speedIdx].mul);
    syncEnvironment();
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-time]').forEach((btn) => {
  btn.addEventListener('click', () => {
    timeOfDay = btn.dataset.time as TimeOfDay;
    syncEnvironment();
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-weather]').forEach((btn) => {
  btn.addEventListener('click', () => {
    weather = btn.dataset.weather as WeatherMode;
    syncEnvironment();
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-suit]').forEach((btn) => {
  btn.addEventListener('click', () => {
    suitId = btn.dataset.suit as SuitId;
    vfx.applySuit(SUITS[suitId]);
    syncEnvironment();
  });
});

document.querySelectorAll<HTMLButtonElement>('[data-roam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const sec = Number(btn.dataset.roam) || 30;
    roamRemainingSec = sec;
    roamPill.hidden = false;
    roamTextEl.textContent = `全城漫游 ${sec}s`;
    closeMenus();
    triggerRandomRun();
  });
});

const btnDebugRoads = document.querySelector<HTMLButtonElement>('#btn-debug-roads')!;
btnDebugRoads.addEventListener('click', () => {
  debugRoads = !debugRoads;
  if (cityHandle) cityHandle.debugGroup.visible = debugRoads;
  btnDebugRoads.textContent = `路网参考线：${debugRoads ? '开' : '关'}`;
  btnDebugRoads.classList.toggle('active', debugRoads);
});

const btnSafeGuides = document.querySelector<HTMLButtonElement>('#btn-safe-guides')!;
const safeGuidesEl = document.querySelector<HTMLElement>('#safe-guides')!;
btnSafeGuides.addEventListener('click', () => {
  safeGuides = !safeGuides;
  safeGuidesEl.hidden = !safeGuides;
  btnSafeGuides.textContent = `抖音安全框：${safeGuides ? '开' : '关'}`;
  btnSafeGuides.classList.toggle('active', safeGuides);
});

// 抖音自带静音/开启按钮：首次任意轻触即自动解锁 Web Audio 声音引擎
const unlockAudioOnce = () => {
  sound.enable();
  window.removeEventListener('pointerdown', unlockAudioOnce);
};
window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });

const btnMusicStyle = document.querySelector<HTMLButtonElement>('#btn-music-style')!;
const MUSIC_STYLES = [
  { id: 'hybrid' as const, label: '混合定稿' },
  { id: 'orchestral' as const, label: '管弦战鼓' },
  { id: 'synth' as const, label: '电子脉冲' },
];
let musicStyleIdx = 0;
btnMusicStyle.addEventListener('click', () => {
  musicStyleIdx = (musicStyleIdx + 1) % MUSIC_STYLES.length;
  const st = MUSIC_STYLES[musicStyleIdx];
  sound.setMusicStyle(st.id);
  btnMusicStyle.textContent = `配乐：${st.label}`;
  btnMusicStyle.classList.toggle('active', st.id === 'hybrid');
});

// 左下角 3 个极速技能按钮（时间逆转 / 双雄追逐 / 多重分身）
const btnSkillRewind = document.querySelector<HTMLButtonElement>('#skill-rewind');
const btnSkillChase = document.querySelector<HTMLButtonElement>('#skill-chase');
const btnSkillClone = document.querySelector<HTMLButtonElement>('#skill-clone');
const labelSkillClone = document.querySelector<HTMLElement>('#skill-clone-label');

btnSkillRewind?.addEventListener('click', () => {
  closeMenus();
  hideRunCard();
  if (vfx.startRewind()) {
    showToast('⏪ 时间逆转：能量倒流回起点');
    sound.playTurnZap();
  } else {
    triggerRandomRun();
  }
});

btnSkillChase?.addEventListener('click', () => {
  closeMenus();
  hideRunCard();
  chaseClashFired = false;
  const goldIds = pickRandomHeroRoute(activeCity);
  const redIds = pickRandomHeroRoute(activeCity);
  launchRoute(goldIds);
  rivalVfx.setSpeedMultiplier(SPEED_PRESETS[speedIdx].mul * 1.02);
  rivalVfx.start(buildSampledPath(activeCity, redIds, 0.25));
  showToast('⚔ 极速者追逐：曜金 vs 绯红');
});

btnSkillClone?.addEventListener('click', () => {
  closeMenus();
  hideRunCard();
  const count = CLONE_TIERS[cloneTierIdx % CLONE_TIERS.length];
  cloneTierIdx = (cloneTierIdx + 1) % CLONE_TIERS.length;
  if (labelSkillClone) labelSkillClone.textContent = `${count}重`;
  cloneSys.start(activeCity, count);
  triggerRandomRun();
  showToast(`✦ ${count} 重残影分身已裂变`);
});

canvas.addEventListener('pointerdown', closeMenus);
window.addEventListener('resize', resize);

// 初始化并自动加载首城洛杉矶（优先尝试 public/models/la.glb，未放置则自动用内置 3D 城）
renderCityMenu();
resize();
void switchCity(CITY_REGISTRY[0]);

// 渲染循环
let lastTime = performance.now();
let totalTime = 0;

function animate(now: number): void {
  const dt = Math.min(0.05, (now - lastTime) / 1000);
  lastTime = now;
  totalTime += dt;

  vfx.update(dt, camera);
  rivalVfx.update(dt, camera);
  cloneSys.update(dt, totalTime);
  weatherSys.update(dt, totalTime);

  // 双雄追逐：两道极速闪电交汇瞬间触发微震爆发
  const rTel = rivalVfx.getTelemetry();
  if (!chaseClashFired && vfx.isRunning() && rTel.running) {
    const curHead = vfx.getTelemetry().headPos;
    if (curHead.distanceTo(rTel.headPos) < 10.5 && rTel.progress > 0.25 && rTel.progress < 0.85) {
      chaseClashFired = true;
      showToast('⚡ 双雄能量交汇！');
      sound.playTurnZap();
    }
  }

  // 更新全城漫游倒计时
  if (roamRemainingSec > 0) {
    roamRemainingSec = Math.max(0, roamRemainingSec - dt);
    roamTextEl.textContent = `全城漫游 ${Math.ceil(roamRemainingSec)}s`;
    if (roamRemainingSec === 0) {
      roamPill.hidden = true;
      showToast('漫游完成，点击「穿越」或「路线」继续');
    }
  }

  // 轻量高楼遮挡检测（~15Hz），触发楼后低通闷音滤波
  const tel = vfx.getTelemetry();
  if (sound.isEnabled() && tel.running && now - lastOccludeCheck > 65) {
    lastOccludeCheck = now;
    rayDir.copy(tel.headPos).sub(camera.position);
    const distToRunner = rayDir.length();
    if (distToRunner > 2) {
      rayDir.divideScalar(distToRunner);
      raycaster.set(camera.position, rayDir);
      raycaster.far = distToRunner - 1.5;
      const hits = cityHandle ? raycaster.intersectObjects(cityHandle.occluderMeshes, true) : [];
      isRunnerOccluded = hits.length > 0;
    } else {
      isRunnerOccluded = false;
    }
  } else if (!tel.running) {
    isRunnerOccluded = false;
  }

  sound.update({
    running: tel.running,
    progress: tel.progress,
    speedNorm: tel.speedNorm,
    speedMultiplier: SPEED_PRESETS[speedIdx].mul,
    turn: tel.turn,
    occluded: isRunnerOccluded,
    weather,
  });

  // 极轻微的阻尼微震屏（起跑爆发 + 急弯 + 高倍速），支持 全景 / 追尾 两种导演机位
  const camMode = CAM_MODES[camModeIdx].id;
  const aspectPad = (stage.clientWidth || 390) / (stage.clientHeight || 844) > 0.72 ? 4 : 0;
  let targetFov = activeCity.cameraFov + aspectPad;

  if (camMode === 'chase' && tel.running) {
    // 无人机追尾跟拍：斜后方低空高速追飞 + 速度动态拉大 FOV（广角冲刺感）
    desiredCamPos
      .copy(tel.headPos)
      .addScaledVector(tel.tangent, -20)
      .add(new THREE.Vector3(0, 9.2, 0));
    desiredCamLook
      .copy(tel.headPos)
      .addScaledVector(tel.tangent, 26)
      .add(new THREE.Vector3(0, 2.8, 0));

    // 防穿楼轻量避让（复用现有遮挡射线网格，撞楼自动抬升略过屋顶）
    if (cityHandle && cityHandle.occluderMeshes.length) {
      rayDir.copy(desiredCamPos).sub(tel.headPos);
      const len = rayDir.length();
      if (len > 0.5) {
        rayDir.divideScalar(len);
        raycaster.set(tel.headPos, rayDir);
        raycaster.far = len;
        if (raycaster.intersectObjects(cityHandle.occluderMeshes, true).length > 0) {
          desiredCamPos.y += 22;
        }
      }
    }
    targetFov = 50 + Math.min(14, tel.speedNorm * 10) + aspectPad;
  } else {
    desiredCamPos.copy(baseCamPos);
    desiredCamLook.copy(baseCamTarget);
  }

  const camLerp = 1 - Math.exp(-dt * (camMode === 'aerial' ? 6.0 : 5.2));
  curCamPos.lerp(desiredCamPos, camLerp);
  curCamLook.lerp(desiredCamLook, camLerp);
  curFov = THREE.MathUtils.lerp(curFov, targetFov, 1 - Math.exp(-dt * 4.5));
  if (Math.abs(camera.fov - curFov) > 0.05) {
    camera.fov = curFov;
    camera.updateProjectionMatrix();
  }

  const shake = vfx.getShakeImpulse();
  if (shake > 0.01) {
    const amp = shake * (camMode === 'chase' ? 0.42 : 0.75);
    camera.position.set(
      curCamPos.x + Math.sin(totalTime * 68) * amp,
      curCamPos.y + Math.cos(totalTime * 82) * amp * 0.65,
      curCamPos.z,
    );
  } else {
    camera.position.copy(curCamPos);
  }
  camera.lookAt(curCamLook);

  composer.render();
  // 在穿越高潮时刻（progress ≈ 0.42~0.58）静默抓取一帧带角色与闪电特效的高光定格供海报合成
  if (tel.running) {
    recorder.maybeCaptureHighlight(canvas, tel.progress);
  }
  requestAnimationFrame(animate);
}

requestAnimationFrame(animate);
