import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import type { CityConfig, TimeOfDay, WeatherMode } from '../config/types';
import type { CityManifestEntry } from '../config/cities/registry';
import { buildCityScene } from './cityBuilder';

/**
 * 统一的城市运行句柄：无论来自内置程序化城市还是 Blender 导出的 `.glb`，
 * 对外接口完全一致（昼夜/天气切换、遮挡射线网格、调试路网、资源释放）。
 */
export interface LoadedCityHandle {
  config: CityConfig;
  group: THREE.Group;
  occluderMeshes: THREE.Object3D[];
  debugGroup: THREE.Group;
  source: 'procedural' | 'glb';
  applyAtmosphere: (time: TimeOfDay, weather: WeatherMode) => void;
  dispose: () => void;
}

const gltfLoader = new GLTFLoader();

function buildDebugRoadOverlay(city: CityConfig): THREE.Group {
  const nodeMap = new Map(city.nodes.map((n) => [n.id, n]));
  const debugGroup = new THREE.Group();
  debugGroup.visible = false;
  const lineMat = new THREE.LineBasicMaterial({ color: 0x00ffaa, transparent: true, opacity: 0.78 });
  for (const edge of city.edges) {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) continue;
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(a.x, 0.5, a.z),
      new THREE.Vector3(b.x, 0.5, b.z),
    ]);
    debugGroup.add(new THREE.Line(g, lineMat));
  }
  const nodeGeo = new THREE.SphereGeometry(0.6, 8, 8);
  const nodeMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  for (const n of city.nodes) {
    const m = new THREE.Mesh(nodeGeo, nodeMat);
    m.position.set(n.x, 0.65, n.z);
    debugGroup.add(m);
  }
  return debugGroup;
}

function disposeObjectTree(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh || obj instanceof THREE.Line || obj instanceof THREE.Points) {
      obj.geometry?.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => m?.dispose?.());
    }
  });
}

async function tryLoadJsonConfig(url: string): Promise<CityConfig | null> {
  try {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) return null;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('json')) return null;
    const data = (await res.json()) as CityConfig;
    if (!data?.nodes?.length || !data?.edges?.length) return null;
    return data;
  } catch {
    return null;
  }
}

async function loadGlbCity(entry: CityManifestEntry, config: CityConfig): Promise<LoadedCityHandle> {
  const gltf = await gltfLoader.loadAsync(entry.glbUrl);
  const group = new THREE.Group();
  group.add(gltf.scene);

  // 基础环境光与主太阳光（与程序化城市保持一致天气响应）
  const hemiLight = new THREE.HemisphereLight(0xd9ebfc, 0x7a7264, 1.1);
  const ambientLight = new THREE.AmbientLight(0xe4edf7, 0.4);
  const sunLight = new THREE.DirectionalLight(0xfff4e2, 2.2);
  sunLight.position.set(110, 145, 86);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 25;
  sunLight.shadow.camera.far = 480;
  sunLight.shadow.camera.left = -190;
  sunLight.shadow.camera.right = 190;
  sunLight.shadow.camera.top = 190;
  sunLight.shadow.camera.bottom = -190;
  group.add(hemiLight, ambientLight, sunLight);

  // 按 docs/CITY_SOURCES_AND_BLENDER_SPEC.md 命名规则自动绑定角色材质与遮挡体
  const roadMaterials: THREE.MeshStandardMaterial[] = [];
  const facadeMaterials: THREE.MeshStandardMaterial[] = [];
  const waterMaterials: THREE.MeshStandardMaterial[] = [];
  const occluderMeshes: THREE.Object3D[] = [];

  gltf.scene.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const name = `${obj.parent?.name || ''}_${obj.name}`.toLowerCase();
    obj.castShadow = !name.includes('road') && !name.includes('water');
    obj.receiveShadow = true;

    const mat = obj.material instanceof THREE.MeshStandardMaterial ? obj.material : null;
    if (name.includes('road') || name.includes('street') || name.includes('freeway')) {
      if (mat) roadMaterials.push(mat);
    } else if (name.includes('water') || name.includes('river') || name.includes('harbour')) {
      if (mat) waterMaterials.push(mat);
    } else if (name.includes('landmark') || name.includes('building') || name.includes('tower')) {
      if (mat) facadeMaterials.push(mat);
      occluderMeshes.push(obj);
    }
  });

  const debugGroup = buildDebugRoadOverlay(config);
  group.add(debugGroup);

  const applyAtmosphere = (time: TimeOfDay, weather: WeatherMode) => {
    const isNight = time === 'night';
    if (isNight) {
      sunLight.color.setHex(0x7ca2dc);
      sunLight.intensity = weather === 'fog' ? 0.35 : 0.55;
      hemiLight.color.setHex(0x2b3e62);
      hemiLight.groundColor.setHex(0x1b191d);
      hemiLight.intensity = weather === 'snow' ? 0.68 : 0.46;
      ambientLight.intensity = weather === 'snow' ? 0.4 : 0.26;
    } else {
      sunLight.color.setHex(weather === 'rain' ? 0xd6e3f0 : 0xfff4e0);
      sunLight.intensity = weather === 'rain' ? 1.15 : weather === 'fog' ? 1.25 : 2.25;
      hemiLight.color.setHex(0xd9ebfc);
      hemiLight.groundColor.setHex(0x7a7264);
      hemiLight.intensity = weather === 'snow' ? 1.25 : 1.12;
      ambientLight.intensity = 0.42;
    }

    facadeMaterials.forEach((m) => {
      if (m.emissiveMap) m.emissiveIntensity = isNight ? 1.15 : 0.0;
    });
    roadMaterials.forEach((m) => {
      if (weather === 'rain') {
        m.roughness = isNight ? 0.14 : 0.22;
        m.metalness = isNight ? 0.68 : 0.45;
      } else {
        m.roughness = 0.84;
        m.metalness = 0.08;
      }
    });
    waterMaterials.forEach((m) => {
      m.roughness = weather === 'rain' ? 0.08 : 0.16;
      m.metalness = 0.82;
    });
  };

  return {
    config,
    group,
    occluderMeshes,
    debugGroup,
    source: 'glb',
    applyAtmosphere,
    dispose: () => disposeObjectTree(group),
  };
}

/**
 * 热插拔加载入口：
 * 1. 优先尝试加载 `public/models/<id>.glb` + `<id>.json`
 * 2. 若模型暂未放入且有 `builtinConfig`（例如当前洛杉矶），自动无缝回退到内置 3D 城
 * 3. 若两者都不存在，抛出可读错误提示供 UI 展示
 */
export async function loadCityHandle(entry: CityManifestEntry): Promise<LoadedCityHandle> {
  const externalConfig = await tryLoadJsonConfig(entry.configUrl);
  const configToUse = externalConfig ?? entry.builtinConfig ?? null;

  if (configToUse) {
    try {
      // 快速探测 .glb 是否真实存在（避免 Vite SPA 回退把 index.html 当成 glb）
      const head = await fetch(entry.glbUrl, { method: 'HEAD', cache: 'no-cache' });
      const ct = head.headers.get('content-type') || '';
      if (head.ok && !ct.includes('text/html')) {
        return await loadGlbCity(entry, configToUse);
      }
    } catch {
      // 忽略并走下方回退
    }
  }

  if (entry.builtinConfig) {
    const refs = buildCityScene(entry.builtinConfig);
    return {
      config: entry.builtinConfig,
      group: refs.group,
      occluderMeshes: refs.occluderMeshes,
      debugGroup: refs.debugGroup,
      source: 'procedural',
      applyAtmosphere: refs.applyAtmosphere,
      dispose: () => disposeObjectTree(refs.group),
    };
  }

  throw new Error(`尚未检测到 ${entry.name} 模型文件（${entry.glbUrl}）`);
}
