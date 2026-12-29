import * as THREE from 'three';
import type { CityConfig, LandmarkSpec, TimeOfDay, WeatherMode } from '../config/types';
import { createCityTextures, type BuildingTextureSet } from './textures';

export interface CitySceneRefs {
  group: THREE.Group;
  textures: BuildingTextureSet;
  skyMesh: THREE.Mesh;
  skyMaterial: THREE.ShaderMaterial;
  sunLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  ambientLight: THREE.AmbientLight;
  roadMaterial: THREE.MeshStandardMaterial;
  groundMaterial: THREE.MeshStandardMaterial;
  facadeMaterials: THREE.MeshStandardMaterial[];
  landmarkSpireMaterials: THREE.MeshBasicMaterial[];
  roofMaterials: THREE.MeshStandardMaterial[];
  treeMaterial: THREE.MeshStandardMaterial;
  streetLightPoints: THREE.Points;
  streetLightMat: THREE.PointsMaterial;
  mountainMat: THREE.MeshStandardMaterial;
  occluderMeshes: THREE.Object3D[]; // 供音效射线检测高楼遮挡（触发低通闷音）
  debugGroup: THREE.Group;
  applyAtmosphere: (time: TimeOfDay, weather: WeatherMode) => void;
}

function pseudoRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createSkyDome(): { mesh: THREE.Mesh; mat: THREE.ShaderMaterial } {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      topColor: { value: new THREE.Color(0x4b7cb0) },
      horizonColor: { value: new THREE.Color(0xcfdce8) },
      bottomColor: { value: new THREE.Color(0x7c868e) },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;
      void main() {
        float h = normalize(vWorldPos).y;
        vec3 col = h >= 0.0
          ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.58))
          : mix(horizonColor, bottomColor, clamp(-h * 3.0, 0.0, 1.0));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(420, 24, 16), mat);
  return { mesh, mat };
}

function buildMountains(): { group: THREE.Group; mat: THREE.MeshStandardMaterial; backMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();

  const buildRidge = (
    width: number,
    depth: number,
    zPos: number,
    baseHeight: number,
    freqMul: number,
    seedPhase: number,
    color: number,
  ) => {
    const segX = 128;
    const segZ = 18;
    const geo = new THREE.PlaneGeometry(width, depth, segX, segZ);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const ridge = (z + depth / 2) / depth;
      const env = Math.pow(Math.sin(Math.PI * THREE.MathUtils.clamp(1 - ridge, 0, 1)), 0.72);
      // 模拟真实圣盖博山脉的多峰锯齿与峡谷褶皱（不再是光滑单峰馒头）
      const n1 = Math.abs(Math.sin(x * 0.011 * freqMul + seedPhase)) * 18;
      const n2 = Math.sin(x * 0.027 * freqMul + seedPhase * 1.7) * 11;
      const n3 = Math.abs(Math.cos(x * 0.058 * freqMul - seedPhase)) * 6.5;
      const n4 = Math.sin(x * 0.12 * freqMul + z * 0.04) * 3.2;
      const canyon = Math.sin(x * 0.0065 - 0.9) * 10;
      const h = env * Math.max(2, baseHeight + n1 + n2 + n3 + n4 + canyon);
      pos.setY(i, Math.max(0, h - 1.5));
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.98,
      metalness: 0.0,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(0, -1, zPos);
    group.add(mesh);
    return mat;
  };

  // 前层：靠近盆地北缘的低缓丘陵（推远到最顶边之外，作为极远缘收口，不占用可跑空间）
  const mat = buildRidge(1100, 110, -495, 16, 1.15, 0.8, 0x6f7e8a);
  // 后层：高远圣盖博主山脊
  const backMat = buildRidge(1320, 150, -610, 32, 0.82, 2.4, 0x8396a8);

  return { group, mat, backMat };
}

function buildLandmark(
  spec: LandmarkSpec,
  mats: {
    glass: THREE.MeshStandardMaterial;
    glassBlue: THREE.MeshStandardMaterial;
    silverGlass: THREE.MeshStandardMaterial;
    darkGranite: THREE.MeshStandardMaterial;
    bronze: THREE.MeshStandardMaterial;
    stone: THREE.MeshStandardMaterial;
    roof: THREE.MeshStandardMaterial;
    spireMats: THREE.MeshBasicMaterial[];
  },
): THREE.Group {
  const g = new THREE.Group();
  g.position.set(spec.x, 0, spec.z);
  g.rotation.y = spec.rotationY ?? 0;

  const { width: w, depth: d, height: h } = spec;

  const addBox = (
    bw: number,
    bh: number,
    bd: number,
    yBase: number,
    mat: THREE.Material,
    ox = 0,
    oz = 0,
  ) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), mat);
    m.position.set(ox, yBase + bh / 2, oz);
    m.castShadow = true;
    m.receiveShadow = true;
    g.add(m);
    return m;
  };

  if (spec.kind === 'wilshire_grand') {
    // 标志性帆船弧面塔身 + 发光弧顶 + 细长尖顶
    const base = addBox(w * 1.06, 3.2, d * 1.04, 0, mats.stone);
    base.castShadow = true;
    const body = addBox(w * 0.9, h * 0.72, d * 0.76, 3.2, mats.glassBlue);
    body.castShadow = true;

    // 帆船弧形冠部（由多层渐收弧面切片构成）
    const sailGeo = new THREE.CylinderGeometry(w * 0.36, w * 0.48, h * 0.24, 16, 1, false, 0, Math.PI * 2);
    sailGeo.scale(1.0, 1.0, 0.74);
    const sail = new THREE.Mesh(sailGeo, mats.glassBlue);
    sail.position.y = h * 0.72 + 3.2 + h * 0.08;
    sail.rotation.z = -0.14;
    sail.castShadow = true;
    g.add(sail);

    // 顶部斜切发光“帆缘”灯带
    const crownMat = new THREE.MeshBasicMaterial({ color: 0x6ae2ff });
    mats.spireMats.push(crownMat);
    const crownBar = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.65, 0.45), crownMat);
    crownBar.position.set(-0.3, h * 0.88 + 2.8, 0);
    crownBar.rotation.z = 0.22;
    g.add(crownBar);

    // Wilshire Grand 尖顶
    const spireMat = new THREE.MeshBasicMaterial({ color: 0xd8f8ff });
    mats.spireMats.push(spireMat);
    const spire = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.24, 7.6, 8), spireMat);
    spire.position.set(0.6, h * 0.9 + 5.8, 0);
    g.add(spire);
  } else if (spec.kind === 'us_bank') {
    // 标志性圆柱逐级退台塔身 + 镂空发光玻璃冠环
    addBox(w * 1.05, 2.8, d * 1.05, 0, mats.stone);

    const tiers = [
      { r: w * 0.49, th: h * 0.44, y: 2.8 },
      { r: w * 0.43, th: h * 0.24, y: 2.8 + h * 0.44 },
      { r: w * 0.36, th: h * 0.16, y: 2.8 + h * 0.68 },
      { r: w * 0.28, th: h * 0.09, y: 2.8 + h * 0.84 },
    ];
    for (const t of tiers) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(t.r, t.r * 1.01, t.th, 16), mats.glass);
      m.position.y = t.y + t.th / 2;
      m.castShadow = true;
      m.receiveShadow = true;
      g.add(m);
    }

    // 标志性发光环形皇冠（更纤细利落，避免粗白圈感）
    const haloMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff });
    mats.spireMats.push(haloMat);
    const halo = new THREE.Mesh(new THREE.TorusGeometry(w * 0.25, 0.14, 8, 28), haloMat);
    halo.rotation.x = Math.PI / 2;
    halo.position.y = 2.8 + h * 0.93 + 0.25;
    g.add(halo);
  } else if (spec.kind === 'aon_center') {
    // 极细长深青铜色矩形塔楼 + 白色竖条
    addBox(w * 1.04, 2.4, d * 1.04, 0, mats.stone);
    addBox(w * 0.92, h - 2.4, d * 0.78, 2.4, mats.bronze);
    // 屋顶机械层 + 微小航空障碍灯
    addBox(w * 0.68, 1.3, d * 0.56, h, mats.roof);
    const beaconMat = new THREE.MeshBasicMaterial({ color: 0xff5a4a });
    mats.spireMats.push(beaconMat);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.28, 6, 6), beaconMat);
    beacon.position.set(0, h + 1.65, 0);
    g.add(beacon);
  } else if (spec.kind === 'gas_company') {
    addBox(w * 1.04, 2.6, d * 1.04, 0, mats.stone);
    addBox(w * 0.9, h * 0.76, d * 0.82, 2.6, mats.glassBlue);
    // 拱形冠顶
    const arch = new THREE.Mesh(
      new THREE.CylinderGeometry(d * 0.39, d * 0.39, w * 0.88, 16, 1, false, 0, Math.PI),
      mats.glassBlue,
    );
    arch.rotation.z = Math.PI / 2;
    arch.position.y = 2.6 + h * 0.76;
    arch.castShadow = true;
    g.add(arch);
    const archGlow = new THREE.MeshBasicMaterial({ color: 0x7ae2ff });
    mats.spireMats.push(archGlow);
    const trim = new THREE.Mesh(new THREE.BoxGeometry(w * 0.84, 0.35, 0.4), archGlow);
    trim.position.y = 2.6 + h * 0.76 + d * 0.38;
    g.add(trim);
  } else if (spec.kind === 'fig_at_wilshire') {
    addBox(w * 1.02, 2.5, d * 1.02, 0, mats.stone);
    addBox(w * 0.88, h * 0.78, d * 0.86, 2.5, mats.glass);
    // 斜切冠顶
    const capGeo = new THREE.CylinderGeometry(w * 0.36, w * 0.62, h * 0.16, 4);
    capGeo.rotateY(Math.PI / 4);
    const cap = new THREE.Mesh(capGeo, mats.glassBlue);
    cap.position.y = 2.5 + h * 0.78 + h * 0.08;
    cap.castShadow = true;
    g.add(cap);
  } else if (spec.kind === 'ca_plaza') {
    addBox(w, 2.2, d, 0, mats.stone);
    addBox(w * 0.88, h * 0.62, d * 0.82, 2.2, mats.glass);
    addBox(w * 0.72, h * 0.24, d * 0.7, 2.2 + h * 0.62, mats.glassBlue, -w * 0.06, 0);
    addBox(w * 0.56, 1.2, d * 0.46, 2.2 + h * 0.86, mats.roof, -w * 0.06, 0);
  } else if (spec.kind === 'bofa_plaza') {
    addBox(w * 1.02, 2.6, d * 1.02, 0, mats.stone);
    addBox(w * 0.9, h * 0.88, d * 0.88, 2.6, mats.darkGranite);
    addBox(w * 0.7, 1.4, d * 0.68, 2.6 + h * 0.88, mats.roof);
  } else {
    // 退台辅助摩天楼（蓝玻璃 / 银白玻璃 / 深炭灰 / 浅石材错落混排，拒绝千篇一律）
    const stylePool = [mats.glass, mats.silverGlass, mats.darkGranite, mats.stone, mats.bronze];
    const hash = spec.id.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
    const styleMat = stylePool[hash % stylePool.length];
    addBox(w, 2.4, d, 0, mats.stone);
    addBox(w * 0.88, h * 0.62, d * 0.86, 2.4, styleMat);
    addBox(w * 0.72, h * 0.26, d * 0.72, 2.4 + h * 0.62, styleMat);
    addBox(w * 0.48, 1.1, d * 0.44, 2.4 + h * 0.88, mats.roof);
  }

  return g;
}

export function buildCityScene(city: CityConfig): CitySceneRefs {
  const group = new THREE.Group();
  const textures = createCityTextures();
  const rnd = pseudoRandom(1337);

  // 1. 天空穹顶（扩大以适应远景广角机位）
  const sky = createSkyDome();
  sky.mesh.scale.setScalar(2.4);
  group.add(sky.mesh);

  // 2. 光照系统（更明亮通透的加州阳光）
  const hemiLight = new THREE.HemisphereLight(0xd9ebfc, 0x7a7264, 1.12);
  group.add(hemiLight);

  const ambientLight = new THREE.AmbientLight(0xe4edf7, 0.42);
  group.add(ambientLight);

  const sunLight = new THREE.DirectionalLight(0xfff4e2, 2.25);
  sunLight.position.set(110, 145, 86);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 25;
  sunLight.shadow.camera.far = 480;
  sunLight.shadow.camera.left = -190;
  sunLight.shadow.camera.right = 190;
  sunLight.shadow.camera.top = 190;
  sunLight.shadow.camera.bottom = -190;
  sunLight.shadow.bias = -0.0005;
  group.add(sunLight);

  // 3. 远景圣盖博山脉（多层锯齿山脊）+ 远端微弱海岸线带
  const mountains = buildMountains();
  group.add(mountains.group);

  const oceanMat = new THREE.MeshStandardMaterial({
    color: 0x5c8ab0,
    roughness: 0.25,
    metalness: 0.45,
  });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(520, 180), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.set(240, 0.05, -390);
  group.add(ocean);

  // 4. 延伸到地平线的洛杉矶盆地细密肌理地面
  const groundMat = new THREE.MeshStandardMaterial({
    map: textures.groundGridMap,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.03,
  });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1320, 1280), groundMat);
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.08, -180);
  ground.receiveShadow = true;
  group.add(ground);

  // 5. 真实路网（主干道 + 支路 + 交叉口）
  const roadMaterial = new THREE.MeshStandardMaterial({
    map: textures.roadMap,
    color: 0xbac0c8,
    roughness: 0.82,
    metalness: 0.08,
  });
  const nodeMap = new Map(city.nodes.map((n) => [n.id, n]));
  const streetLightPositions: number[] = [];

  for (const edge of city.edges) {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    const geo = new THREE.PlaneGeometry(edge.width, len);
    geo.rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(geo, roadMaterial);
    mesh.position.set((a.x + b.x) / 2, 0.02, (a.z + b.z) / 2);
    mesh.rotation.y = Math.atan2(dx, dz);
    mesh.receiveShadow = true;
    group.add(mesh);

    // 路灯点位（夜间发光层级）
    const steps = Math.max(1, Math.floor(len / 9));
    for (let s = 1; s < steps; s++) {
      const t = s / steps;
      const lx = a.x + dx * t;
      const lz = a.z + dz * t;
      const nx = (-dz / len) * (edge.width * 0.55);
      const nz = (dx / len) * (edge.width * 0.55);
      streetLightPositions.push(lx + nx, 0.9, lz + nz);
      streetLightPositions.push(lx - nx, 0.9, lz - nz);
    }
  }

  // 路灯粒子（白天关闭，夜晚形成清晰主干道灯带）
  const slGeo = new THREE.BufferGeometry();
  slGeo.setAttribute('position', new THREE.Float32BufferAttribute(streetLightPositions, 3));
  const streetLightMat = new THREE.PointsMaterial({
    color: 0xffd78c,
    size: 1.05,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const streetLightPoints = new THREE.Points(slGeo, streetLightMat);
  group.add(streetLightPoints);

  // 6. 建筑共享材质
  const glassMat = new THREE.MeshStandardMaterial({
    map: textures.glassMap,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: textures.glassEmissive,
    emissiveIntensity: 0.0,
    color: 0xc2d8eb,
    roughness: 0.28,
    metalness: 0.52,
  });
  const glassBlueMat = new THREE.MeshStandardMaterial({
    map: textures.glassMap,
    emissive: new THREE.Color(0xdcf0ff),
    emissiveMap: textures.glassEmissive,
    emissiveIntensity: 0.0,
    color: 0x82b4d6,
    roughness: 0.2,
    metalness: 0.65,
  });
  const bronzeMat = new THREE.MeshStandardMaterial({
    map: textures.bronzeMap,
    emissive: new THREE.Color(0xffdfa8),
    emissiveMap: textures.bronzeEmissive,
    emissiveIntensity: 0.0,
    color: 0xc8bbb0,
    roughness: 0.42,
    metalness: 0.35,
  });
  const silverGlassMat = new THREE.MeshStandardMaterial({
    map: textures.silverGlassMap,
    emissive: new THREE.Color(0xeef6ff),
    emissiveMap: textures.silverGlassEmissive,
    emissiveIntensity: 0.0,
    color: 0xd0dce6,
    roughness: 0.24,
    metalness: 0.58,
  });
  const darkGraniteMat = new THREE.MeshStandardMaterial({
    map: textures.darkGraniteMap,
    emissive: new THREE.Color(0xffdfa8),
    emissiveMap: textures.darkGraniteEmissive,
    emissiveIntensity: 0.0,
    color: 0x9aa2ab,
    roughness: 0.45,
    metalness: 0.32,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: textures.stoneMap,
    emissive: new THREE.Color(0xffe1ad),
    emissiveMap: textures.stoneEmissive,
    emissiveIntensity: 0.0,
    color: 0xd8d2c6,
    roughness: 0.78,
    metalness: 0.08,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    map: textures.roofMap,
    color: 0xd0ccc2,
    roughness: 0.9,
    metalness: 0.04,
  });
  const whiteRoofMat = new THREE.MeshStandardMaterial({
    map: textures.whiteRoofMap,
    color: 0xe6e3dc,
    roughness: 0.86,
    metalness: 0.04,
  });

  const facadeMaterials = [glassMat, glassBlueMat, silverGlassMat, darkGraniteMat, bronzeMat, stoneMat];
  const roofMaterials = [roofMat, whiteRoofMat];
  const landmarkSpireMaterials: THREE.MeshBasicMaterial[] = [];

  // 7. 构建标志性 DTLA 地标
  const landmarkFootprints: Array<{ x: number; z: number; r: number }> = [];
  const occluderMeshes: THREE.Object3D[] = [];
  for (const lm of city.landmarks) {
    const mesh = buildLandmark(lm, {
      glass: glassMat,
      glassBlue: glassBlueMat,
      silverGlass: silverGlassMat,
      darkGranite: darkGraniteMat,
      bronze: bronzeMat,
      stone: stoneMat,
      roof: roofMat,
      spireMats: landmarkSpireMaterials,
    });
    group.add(mesh);
    occluderMeshes.push(mesh);
    landmarkFootprints.push({ x: lm.x, z: lm.z, r: Math.max(lm.width, lm.depth) * 0.62 });
  }

  // 预先采样高速立交桥中心点，避免低层建筑与桥面穿模
  const freewayClearPoints: Array<{ x: number; z: number; r: number }> = [];
  for (const fwy of city.freewayCurves) {
    const curve = new THREE.CatmullRomCurve3(
      fwy.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    );
    const samples = curve.getPoints(48);
    const clearance = fwy.width * 0.65 + 4.2;
    for (const pt of samples) {
      freewayClearPoints.push({ x: pt.x, z: pt.z, r: clearance });
    }
  }
  const hitsFreeway = (bx: number, bz: number, halfSpan: number) =>
    freewayClearPoints.some((fp) => Math.hypot(bx - fp.x, bz - fp.z) < fp.r + halfSpan);

  // 8. 周边高低错落街区建筑（屋顶单独使用浅色砾石材质，避免黑盒子感！）
  const lowRiseGeo = new THREE.BoxGeometry(1, 1, 1);
  const lowRiseInstances: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    color: number;
  }> = [];
  const warehouseInstances: Array<{
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    color: number;
  }> = [];
  const treeMatrices: THREE.Matrix4[] = [];
  const dummy = new THREE.Object3D();

  const blockPalette = [0xe4ded2, 0xd4cec2, 0xc4beb2, 0xd9cbb8, 0xc6d0d6, 0xede8dd];
  const warehousePalette = [0xf0eee8, 0xe4e2dc, 0xdcdad4, 0xebe8e0];

  for (const block of city.blocks) {
    const coveredByLandmark = landmarkFootprints.some(
      (fp) => Math.hypot(block.x - fp.x, block.z - fp.z) < 7.2,
    );
    if (coveredByLandmark) continue;

    if (block.zone === 'cbd') {
      if (hitsFreeway(block.x, block.z, Math.max(block.width, block.depth) * 0.35)) continue;
      const h = 7.5 + rnd() * 10.5;
      lowRiseInstances.push({
        x: block.x,
        y: h / 2,
        z: block.z,
        sx: block.width * 0.8,
        sy: h,
        sz: block.depth * 0.8,
        color: blockPalette[Math.floor(rnd() * blockPalette.length)],
      });
      continue;
    }

    if (block.zone === 'warehouse') {
      // 洛杉矶实景中前景标志性扁平白色商业仓库群（面积大、高度低、屋顶明亮）
      const subX = 1 + (rnd() > 0.45 ? 1 : 0);
      const subZ = 1 + (rnd() > 0.55 ? 1 : 0);
      const cw = block.width / subX;
      const cd = block.depth / subZ;
      for (let ix = 0; ix < subX; ix++) {
        for (let iz = 0; iz < subZ; iz++) {
          const bx = block.x - block.width / 2 + (ix + 0.5) * cw;
          const bz = block.z - block.depth / 2 + (iz + 0.5) * cd;
          if (hitsFreeway(bx, bz, Math.max(cw, cd) * 0.44)) continue;
          const h = 1.45 + rnd() * 1.4;
          warehouseInstances.push({
            x: bx,
            y: h / 2,
            z: bz,
            sx: cw * (0.78 + rnd() * 0.14),
            sy: h,
            sz: cd * (0.76 + rnd() * 0.16),
            color: warehousePalette[Math.floor(rnd() * warehousePalette.length)],
          });
        }
      }
      continue;
    }

    const subX = block.zone === 'midtown' ? 2 : 3;
    const subZ = block.zone === 'midtown' ? 2 : 3;
    const cw = block.width / subX;
    const cd = block.depth / subZ;
    for (let ix = 0; ix < subX; ix++) {
      for (let iz = 0; iz < subZ; iz++) {
        const bx = block.x - block.width / 2 + (ix + 0.5) * cw;
        const bz = block.z - block.depth / 2 + (iz + 0.5) * cd;
        if (hitsFreeway(bx, bz, Math.max(cw, cd) * 0.42)) continue;
        if (rnd() < 0.18) {
          dummy.position.set(bx, 0.85, bz);
          const sc = 0.85 + rnd() * 0.55;
          dummy.scale.set(sc, sc * 0.72, sc);
          dummy.updateMatrix();
          treeMatrices.push(dummy.matrix.clone());
          continue;
        }
        const h =
          block.zone === 'midtown'
            ? 2.2 + rnd() * 5.2
            : 1.0 + rnd() * 2.2;
        lowRiseInstances.push({
          x: bx,
          y: h / 2,
          z: bz,
          sx: cw * (0.68 + rnd() * 0.22),
          sy: h,
          sz: cd * (0.68 + rnd() * 0.22),
          color: blockPalette[Math.floor(rnd() * blockPalette.length)],
        });
      }
    }

    // 街角树冠点缀
    for (let t = 0; t < 2; t++) {
      const tx = block.x + (rnd() - 0.5) * block.width * 0.92;
      const tz = block.z + (rnd() > 0.5 ? 1 : -1) * block.depth * 0.48;
      if (hitsFreeway(tx, tz, 1.2)) continue;
      dummy.position.set(tx, 0.85, tz);
      const s = 0.65 + rnd() * 0.55;
      dummy.scale.set(s, s * 0.68, s);
      dummy.updateMatrix();
      treeMatrices.push(dummy.matrix.clone());
    }
  }

  // 多材质数组：四周用明亮浅米石材窗格，顶面用阳光平屋顶贴图（彻底告别黑顶盒子！）
  const instLow = new THREE.InstancedMesh(
    lowRiseGeo,
    [stoneMat, stoneMat, roofMat, roofMat, stoneMat, stoneMat],
    lowRiseInstances.length,
  );
  instLow.castShadow = true;
  instLow.receiveShadow = true;
  const tmpCol = new THREE.Color();
  lowRiseInstances.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    instLow.setMatrixAt(i, dummy.matrix);
    tmpCol.setHex(b.color);
    instLow.setColorAt(i, tmpCol);
  });
  instLow.instanceMatrix.needsUpdate = true;
  if (instLow.instanceColor) instLow.instanceColor.needsUpdate = true;
  group.add(instLow);

  // 独立白色平顶商业仓库实例化层（匹配实景图前景白色亮带）
  const instWarehouse = new THREE.InstancedMesh(
    lowRiseGeo,
    [stoneMat, stoneMat, whiteRoofMat, whiteRoofMat, stoneMat, stoneMat],
    warehouseInstances.length,
  );
  instWarehouse.castShadow = true;
  instWarehouse.receiveShadow = true;
  warehouseInstances.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.scale.set(b.sx, b.sy, b.sz);
    dummy.rotation.set(0, 0, 0);
    dummy.updateMatrix();
    instWarehouse.setMatrixAt(i, dummy.matrix);
    tmpCol.setHex(b.color);
    instWarehouse.setColorAt(i, tmpCol);
  });
  instWarehouse.instanceMatrix.needsUpdate = true;
  if (instWarehouse.instanceColor) instWarehouse.instanceColor.needsUpdate = true;
  group.add(instWarehouse);

  const treeMaterial = new THREE.MeshStandardMaterial({
    color: 0x4f6642,
    roughness: 0.95,
    metalness: 0.0,
  });
  const treeGeo = new THREE.DodecahedronGeometry(1.0, 0);
  const instTrees = new THREE.InstancedMesh(treeGeo, treeMaterial, treeMatrices.length);
  instTrees.castShadow = true;
  instTrees.receiveShadow = true;
  treeMatrices.forEach((m, i) => instTrees.setMatrixAt(i, m));
  instTrees.instanceMatrix.needsUpdate = true;
  group.add(instTrees);

  // 9. 101 / 110 高速弧形立交桥（含桥墩与护栏）
  const fwyMat = new THREE.MeshStandardMaterial({
    map: textures.freewayMap,
    color: 0xb0aea8,
    roughness: 0.85,
    metalness: 0.05,
  });
  const pierMat = new THREE.MeshStandardMaterial({
    color: 0x7b7c79,
    roughness: 0.92,
  });

  for (const fwy of city.freewayCurves) {
    const curve = new THREE.CatmullRomCurve3(
      fwy.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    );
    const segs = 48;
    const pts = curve.getPoints(segs);
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const halfW = fwy.width / 2;

    for (let i = 0; i <= segs; i++) {
      const p = pts[i];
      const tan = curve.getTangent(i / segs);
      const right = new THREE.Vector3(-tan.z, 0, tan.x).normalize();
      const l = p.clone().addScaledVector(right, -halfW);
      const r = p.clone().addScaledVector(right, halfW);
      positions.push(l.x, l.y, l.z, r.x, r.y, r.z);
      const v = (i / segs) * 8;
      uvs.push(0, v, 1, v);
      if (i < segs) {
        const idx = i * 2;
        indices.push(idx, idx + 1, idx + 2, idx + 1, idx + 3, idx + 2);
      }
      // 桥墩
      if (i > 0 && i < segs && i % 6 === 0) {
        const pier = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, p.y, 8), pierMat);
        pier.position.set(p.x, p.y / 2, p.z);
        pier.castShadow = true;
        pier.receiveShadow = true;
        group.add(pier);
      }
    }
    const deckGeo = new THREE.BufferGeometry();
    deckGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    deckGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    deckGeo.setIndex(indices);
    deckGeo.computeVertexNormals();
    const deck = new THREE.Mesh(deckGeo, fwyMat);
    deck.castShadow = true;
    deck.receiveShadow = true;
    group.add(deck);
  }

  // 10. 调试路网叠加层（默认关闭）
  const debugGroup = new THREE.Group();
  debugGroup.visible = false;
  const dbgLineMat = new THREE.LineBasicMaterial({ color: 0x00ffaa, transparent: true, opacity: 0.75 });
  for (const edge of city.edges) {
    const a = nodeMap.get(edge.from);
    const b = nodeMap.get(edge.to);
    if (!a || !b) continue;
    const g = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(a.x, 0.45, a.z),
      new THREE.Vector3(b.x, 0.45, b.z),
    ]);
    debugGroup.add(new THREE.Line(g, dbgLineMat));
  }
  const dbgNodeGeo = new THREE.SphereGeometry(0.6, 8, 8);
  const dbgNodeMat = new THREE.MeshBasicMaterial({ color: 0xffe066 });
  for (const n of city.nodes) {
    const m = new THREE.Mesh(dbgNodeGeo, dbgNodeMat);
    m.position.set(n.x, 0.6, n.z);
    debugGroup.add(m);
  }
  group.add(debugGroup);

  // 实时昼夜 / 天气氛围切换
  const applyAtmosphere = (time: TimeOfDay, weather: WeatherMode) => {
    const isNight = time === 'night';

    // 天空渐变
    if (isNight) {
      if (weather === 'fog') {
        sky.mat.uniforms.topColor.value.setHex(0x141b28);
        sky.mat.uniforms.horizonColor.value.setHex(0x283244);
        sky.mat.uniforms.bottomColor.value.setHex(0x181f2a);
      } else if (weather === 'rain') {
        sky.mat.uniforms.topColor.value.setHex(0x0c1320);
        sky.mat.uniforms.horizonColor.value.setHex(0x1d293d);
        sky.mat.uniforms.bottomColor.value.setHex(0x101824);
      } else if (weather === 'snow') {
        sky.mat.uniforms.topColor.value.setHex(0x182236);
        sky.mat.uniforms.horizonColor.value.setHex(0x3a485e);
        sky.mat.uniforms.bottomColor.value.setHex(0x263142);
      } else {
        sky.mat.uniforms.topColor.value.setHex(0x091124);
        sky.mat.uniforms.horizonColor.value.setHex(0x1f2b45);
        sky.mat.uniforms.bottomColor.value.setHex(0x0c121e);
      }
    } else {
      if (weather === 'fog') {
        sky.mat.uniforms.topColor.value.setHex(0x8a99a8);
        sky.mat.uniforms.horizonColor.value.setHex(0xd4dce2);
        sky.mat.uniforms.bottomColor.value.setHex(0x9da6ae);
      } else if (weather === 'rain') {
        sky.mat.uniforms.topColor.value.setHex(0x4f6173);
        sky.mat.uniforms.horizonColor.value.setHex(0x8d9ca8);
        sky.mat.uniforms.bottomColor.value.setHex(0x5e6b76);
      } else if (weather === 'snow') {
        sky.mat.uniforms.topColor.value.setHex(0x96a7ba);
        sky.mat.uniforms.horizonColor.value.setHex(0xdde6ee);
        sky.mat.uniforms.bottomColor.value.setHex(0xbcc6cf);
      } else {
        sky.mat.uniforms.topColor.value.setHex(0x4c82b8);
        sky.mat.uniforms.horizonColor.value.setHex(0xcbdbe8);
        sky.mat.uniforms.bottomColor.value.setHex(0x7c868e);
      }
    }

    // 主光 / 环境光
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

    // 海岸线随昼夜色调变化
    oceanMat.color.setHex(isNight ? 0x16263b : weather === 'rain' ? 0x4f687d : 0x5c8ab0);

    // 窗户自发光 & 路灯
    const emPower = isNight ? 1.15 : 0.0;
    facadeMaterials.forEach((m) => {
      m.emissiveIntensity = emPower;
    });
    streetLightMat.opacity = isNight ? 0.88 : 0.0;

    // 地标尖顶与航空灯
    landmarkSpireMaterials.forEach((m) => {
      m.opacity = isNight ? 1 : 0.55;
    });

    // 路面湿滑反光 & 积雪色调
    if (weather === 'rain') {
      roadMaterial.roughness = isNight ? 0.14 : 0.22;
      roadMaterial.metalness = isNight ? 0.68 : 0.45;
      roadMaterial.color.setHex(isNight ? 0x6f7c8a : 0x8d97a1);
    } else if (weather === 'snow') {
      roadMaterial.roughness = 0.72;
      roadMaterial.metalness = 0.06;
      roadMaterial.color.setHex(isNight ? 0x7e8a9c : 0xcdd6de);
    } else {
      roadMaterial.roughness = 0.84;
      roadMaterial.metalness = 0.08;
      roadMaterial.color.setHex(isNight ? 0x7a808a : 0xbac0c8);
    }

    // 地面 / 屋顶 / 树木 / 远山积雪与色调响应
    if (weather === 'snow') {
      groundMat.color.setHex(isNight ? 0x8d99ac : 0xe4ebf2);
      roofMat.color.setHex(isNight ? 0x9aa6b8 : 0xeaf1f7);
      whiteRoofMat.color.setHex(isNight ? 0xb4bfd0 : 0xf6f9fc);
      treeMaterial.color.setHex(isNight ? 0x6b7c86 : 0xa5b4b8);
      mountains.mat.color.setHex(isNight ? 0x3b485c : 0xaec0cf);
      mountains.backMat.color.setHex(isNight ? 0x465468 : 0xc0d0de);
    } else {
      groundMat.color.setHex(isNight ? 0x5c626d : 0xffffff);
      roofMat.color.setHex(isNight ? 0x5c6068 : 0xd0ccc2);
      whiteRoofMat.color.setHex(isNight ? 0x6d7480 : 0xe6e3dc);
      treeMaterial.color.setHex(isNight ? 0x2a3826 : 0x4f6642);
      mountains.mat.color.setHex(isNight ? 0x1e283b : 0x6f7e8a);
      mountains.backMat.color.setHex(isNight ? 0x263248 : 0x8396a8);
    }
  };

  return {
    group,
    textures,
    skyMesh: sky.mesh,
    skyMaterial: sky.mat,
    sunLight,
    hemiLight,
    ambientLight,
    roadMaterial,
    groundMaterial: groundMat,
    facadeMaterials,
    landmarkSpireMaterials,
    roofMaterials,
    treeMaterial,
    streetLightPoints,
    streetLightMat,
    mountainMat: mountains.mat,
    occluderMeshes,
    debugGroup,
    applyAtmosphere,
  };
}
