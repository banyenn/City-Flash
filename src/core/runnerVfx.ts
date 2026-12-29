import * as THREE from 'three';
import type { SuitConfig, TimeOfDay, WeatherMode } from '../config/types';
import { samplePointOnPath, type SampledPath } from './routing';

interface TrailSample {
  pos: THREE.Vector3;
  tangent: THREE.Vector3;
  age: number;
  widthScale: number;
}

interface Spark {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  isSnowDust: boolean;
}

interface GhostState {
  mesh: THREE.Group;
  mat: THREE.MeshBasicMaterial;
}

const MAX_TRAIL = 96;
const MAX_SPARKS = 180;
const ARC_COUNT = 5; // 参考多缕并列电弧：白热细芯 + 多条贴身跳跃闪电丝
const ARC_SEGMENTS = 24;
const HERO_DURATION = 7.2; // 秒（蓄势 → 加速穿街 → CBD 高潮 → 远景纯闪电冲刺 → 余辉）

/**
 * 速度/紧张感非线性曲线（u ∈ [0, 1] → 路径进度 s ∈ [0, 1]）
 * - 起步蓄势（慢）→ 快速爆发 → CBD 峡谷高速紧迫 → 远景极限冲刺
 */
function tensionProgress(u: number): number {
  if (u <= 0.08) {
    // 蓄势阶段几乎停在起点聚能
    const t = u / 0.08;
    return 0.012 * t * t;
  }
  if (u >= 0.92) {
    return 1.0;
  }
  const t = (u - 0.08) / 0.84;
  // 平滑加速，在中后段（穿楼高潮与冲向远山）达到最高张力
  const eased = Math.pow(t, 1.32) * 0.72 + t * 0.28;
  return 0.012 + eased * 0.988;
}

/**
 * 构造前倾冲刺的人形剪影（用于近景清晰辨认奔跑姿态，中远景按距离自动淡出）
 */
function createRunnerSilhouette(mat: THREE.MeshBasicMaterial): {
  root: THREE.Group;
  leftLeg: THREE.Mesh;
  rightLeg: THREE.Mesh;
  leftArm: THREE.Mesh;
  rightArm: THREE.Mesh;
} {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  bodyPivot.rotation.x = 0.56; // 标志性极速前倾奔跑角
  root.add(bodyPivot);

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.18, 0.52, 4, 8), mat);
  torso.position.y = 0.98;
  bodyPivot.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 8), mat);
  head.position.set(0, 1.5, 0.06);
  bodyPivot.add(head);

  const limbGeo = new THREE.CapsuleGeometry(0.075, 0.42, 3, 6);
  const leftLeg = new THREE.Mesh(limbGeo, mat);
  leftLeg.position.set(-0.11, 0.42, 0);
  bodyPivot.add(leftLeg);

  const rightLeg = new THREE.Mesh(limbGeo, mat);
  rightLeg.position.set(0.11, 0.42, 0);
  bodyPivot.add(rightLeg);

  const armGeo = new THREE.CapsuleGeometry(0.06, 0.34, 3, 6);
  const leftArm = new THREE.Mesh(armGeo, mat);
  leftArm.position.set(-0.24, 1.02, 0.02);
  bodyPivot.add(leftArm);

  const rightArm = new THREE.Mesh(armGeo, mat);
  rightArm.position.set(0.24, 1.02, 0.02);
  bodyPivot.add(rightArm);

  root.scale.setScalar(1.38);
  return { root, leftLeg, rightLeg, leftArm, rightArm };
}

function createRibbonMesh(maxSamples: number, additive = true): {
  mesh: THREE.Mesh;
  geo: THREE.BufferGeometry;
  mat: THREE.MeshBasicMaterial;
} {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(maxSamples * 2 * 3);
  const colors = new Float32Array(maxSamples * 2 * 3);
  const indices: number[] = [];
  for (let i = 0; i < maxSamples - 1; i++) {
    const a = i * 2;
    const b = a + 1;
    const c = a + 2;
    const d = a + 3;
    indices.push(a, b, c, b, d, c);
  }
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.setDrawRange(0, 0);

  const mat = new THREE.MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.96,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  return { mesh, geo, mat };
}

function makeSoftGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.24, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class RunnerVfxSystem {
  public readonly group = new THREE.Group();
  private suit: SuitConfig;
  private timeOfDay: TimeOfDay = 'night';
  private weather: WeatherMode = 'clear';
  private path: SampledPath | null = null;
  private elapsed = 0;
  private baseDuration = HERO_DURATION; // 按路径真实弧长动态计算，横向穿梭越丰富体验越充分
  private speedMultiplier = 1.0; // 1.0x / 1.5x / 2.0x
  private running = false;
  private rewinding = false;
  private trail: TrailSample[] = [];
  private sparks: Spark[] = [];
  private lastSampleDist = -1;
  private runTime = 0;
  private shakeImpulse = 0; // 起步爆发 & 过弯时触发极轻微镜头震颤
  private currentProgress = 0;
  private currentSpeedNorm = 0;
  private currentTurn = 0;
  private currentHeadPos = new THREE.Vector3();
  private currentTangent = new THREE.Vector3(0, 0, -1);

  // 核心组件
  private runner: ReturnType<typeof createRunnerSilhouette>;
  private runnerMat: THREE.MeshBasicMaterial;
  private ghosts: GhostState[] = [];
  private streakMesh: THREE.Mesh;
  private streakMat: THREE.MeshBasicMaterial;
  private mainRibbon: ReturnType<typeof createRibbonMesh>;
  private coreRibbon: ReturnType<typeof createRibbonMesh>;
  private wetRibbon: ReturnType<typeof createRibbonMesh>;
  private arcLines: Array<{ line: THREE.Line; geo: THREE.BufferGeometry; mat: THREE.LineBasicMaterial }> = [];
  private sparkPoints: THREE.Points;
  private sparkGeo: THREE.BufferGeometry;
  private sparkMat: THREE.PointsMaterial;
  private pointLight: THREE.PointLight;
  private groundSplash: THREE.Mesh;
  private groundSplashMat: THREE.MeshBasicMaterial;
  private ignitionRing: THREE.Mesh;
  private ignitionRingMat: THREE.MeshBasicMaterial;
  private historyGroup = new THREE.Group(); // Does not Commute 启发：保留最近 3 趟的极淡残迹记忆
  private historyTrails: Array<{ line: THREE.Line; mat: THREE.LineBasicMaterial; age: number }> = [];
  private onCompleteCb: (() => void) | null = null;
  private completedFired = false;

  private cCore = new THREE.Color();
  private cMid = new THREE.Color();
  private cTail = new THREE.Color();
  private cTmp = new THREE.Color();

  constructor(suit: SuitConfig) {
    this.suit = suit;

    // 1. 近景前倾奔跑人形剪影
    this.runnerMat = new THREE.MeshBasicMaterial({
      color: suit.coreColor,
      transparent: true,
      opacity: 0.95,
    });
    this.runner = createRunnerSilhouette(this.runnerMat);
    this.runner.root.visible = false;
    this.group.add(this.runner.root);

    // 2. 近景人形残影（3 帧重影）
    for (let i = 0; i < 3; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: suit.ghostColor,
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const r = createRunnerSilhouette(mat);
      r.root.visible = false;
      this.group.add(r.root);
      this.ghosts.push({ mesh: r.root, mat });
    }

    // 3. 中景拉伸流线核心（替代大圆球）
    const streakGeo = new THREE.PlaneGeometry(0.46, 3.6);
    streakGeo.rotateX(-Math.PI / 2);
    this.streakMat = new THREE.MeshBasicMaterial({
      map: makeSoftGlowTexture(),
      color: suit.coreColor,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.streakMesh = new THREE.Mesh(streakGeo, this.streakMat);
    this.streakMesh.position.y = 0.65;
    this.group.add(this.streakMesh);

    // 4. 三层带状尾迹：热芯细带 + 金/主色辉光带 + 雨天湿路倒影带
    this.mainRibbon = createRibbonMesh(MAX_TRAIL, true);
    this.mainRibbon.mesh.renderOrder = 2;
    this.group.add(this.mainRibbon.mesh);

    this.coreRibbon = createRibbonMesh(MAX_TRAIL, true);
    this.coreRibbon.mesh.renderOrder = 3;
    this.group.add(this.coreRibbon.mesh);

    this.wetRibbon = createRibbonMesh(MAX_TRAIL, true);
    this.wetRibbon.mesh.renderOrder = 1;
    this.group.add(this.wetRibbon.mesh);

    // 5. 断续电弧（3 缕贴近主尾的跳跃闪电丝）
    for (let i = 0; i < ARC_COUNT; i++) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(ARC_SEGMENTS * 3), 3));
      geo.setDrawRange(0, 0);
      const mat = new THREE.LineBasicMaterial({
        color: i === 0 ? suit.coreColor : suit.arcColor,
        transparent: true,
        opacity: 0.9,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const line = new THREE.Line(geo, mat);
      line.frustumCulled = false;
      line.renderOrder = 4;
      this.group.add(line);
      this.arcLines.push({ line, geo, mat });
    }

    // 6. 转弯火星 / 雪粉粒子
    this.sparkGeo = new THREE.BufferGeometry();
    this.sparkGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
    this.sparkGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX_SPARKS * 3), 3));
    this.sparkGeo.setDrawRange(0, 0);
    this.sparkMat = new THREE.PointsMaterial({
      size: 0.55,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity: 0.95,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.sparkPoints = new THREE.Points(this.sparkGeo, this.sparkMat);
    this.sparkPoints.frustumCulled = false;
    this.group.add(this.sparkPoints);

    // 7. 动态实时点光源：真正照亮两侧玻璃幕墙与沥青路面
    this.pointLight = new THREE.PointLight(suit.lightColor, 0, 38, 1.45);
    this.group.add(this.pointLight);

    // 8. 地面接触受光光斑
    this.groundSplashMat = new THREE.MeshBasicMaterial({
      map: makeSoftGlowTexture(),
      color: suit.lightColor,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.groundSplash = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 7.5), this.groundSplashMat);
    this.groundSplash.rotation.x = -Math.PI / 2;
    this.groundSplash.position.y = 0.08;
    this.group.add(this.groundSplash);

    // 9. 起跑聚能冲击环
    this.ignitionRingMat = new THREE.MeshBasicMaterial({
      color: suit.arcColor,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ignitionRing = new THREE.Mesh(new THREE.RingGeometry(0.6, 1.25, 28), this.ignitionRingMat);
    this.ignitionRing.rotation.x = -Math.PI / 2;
    this.ignitionRing.position.y = 0.14;
    this.group.add(this.ignitionRing);

    this.group.add(this.historyGroup);

    this.applySuit(suit);
  }

  public applySuit(suit: SuitConfig): void {
    this.suit = suit;
    this.cCore.setHex(suit.coreColor);
    this.cMid.setHex(suit.midColor);
    this.cTail.setHex(suit.tailColor);
    this.runnerMat.color.setHex(suit.coreColor);
    this.ghosts.forEach((g) => g.mat.color.setHex(suit.ghostColor));
    this.streakMat.color.setHex(suit.coreColor);
    this.arcLines.forEach((a, i) => a.mat.color.setHex(i === 0 ? suit.coreColor : suit.arcColor));
    this.pointLight.color.setHex(suit.lightColor);
    this.groundSplashMat.color.setHex(suit.lightColor);
    this.ignitionRingMat.color.setHex(suit.arcColor);
  }

  public setEnvironment(timeOfDay: TimeOfDay, weather: WeatherMode): void {
    this.timeOfDay = timeOfDay;
    this.weather = weather;
  }

  public setSpeedMultiplier(mul: number): void {
    this.speedMultiplier = THREE.MathUtils.clamp(mul, 0.5, 3.0);
  }

  public getDurationSeconds(): number {
    return this.baseDuration / this.speedMultiplier;
  }

  public getShakeImpulse(): number {
    return this.shakeImpulse;
  }

  public getTelemetry(): {
    running: boolean;
    progress: number;
    speedNorm: number;
    turn: number;
    headPos: THREE.Vector3;
    tangent: THREE.Vector3;
  } {
    return {
      running: this.running,
      progress: this.currentProgress,
      speedNorm: this.currentSpeedNorm,
      turn: this.currentTurn,
      headPos: this.currentHeadPos,
      tangent: this.currentTangent,
    };
  }

  public setOnComplete(cb: () => void): void {
    this.onCompleteCb = cb;
  }

  public clearHistory(): void {
    for (const h of this.historyTrails) {
      this.historyGroup.remove(h.line);
      h.line.geometry.dispose();
      h.mat.dispose();
    }
    this.historyTrails = [];
  }

  private pushHistoryTrail(path: SampledPath): void {
    if (path.points.length < 2) return;
    const pts = path.points.map((p) => new THREE.Vector3(p.x, 0.34, p.z));
    const geo = new THREE.BufferGeometry().setFromPoints(pts);
    const mat = new THREE.LineBasicMaterial({
      color: this.suit.midColor,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const line = new THREE.Line(geo, mat);
    this.historyGroup.add(line);
    this.historyTrails.unshift({ line, mat, age: 0 });
    // 最多保留 3 条历史轨迹记忆，逐级淡化
    while (this.historyTrails.length > 3) {
      const old = this.historyTrails.pop()!;
      this.historyGroup.remove(old.line);
      old.line.geometry.dispose();
      old.mat.dispose();
    }
  }

  public start(path: SampledPath): void {
    // 开启新一趟前，把上一趟路径沉入极淡历史残迹
    if (this.path) {
      this.pushHistoryTrail(this.path);
    }
    this.path = path;
    // 按实际世界距离动态换算时长：基准 ~68m/s，横穿绕行越丰富视觉体验时间越充裕
    this.baseDuration = THREE.MathUtils.clamp(path.totalLength / 68, 7.2, 13.0);
    this.elapsed = 0;
    this.running = true;
    this.rewinding = false;
    this.completedFired = false;
    this.trail = [];
    this.sparks = [];
    this.lastSampleDist = -1;
    this.shakeImpulse = 0.72; // 起跑瞬间给一记微震爆发感
  }

  /** 时间逆转：沿当前路径从终点倒退回起跑点（零额外内存录制，复用确定性弧长参数） */
  public startRewind(): boolean {
    if (!this.path) return false;
    if (this.elapsed < 0.15) {
      this.elapsed = this.baseDuration / this.speedMultiplier;
    }
    this.rewinding = true;
    this.running = true;
    this.completedFired = false;
    this.trail = [];
    this.shakeImpulse = 0.58;
    return true;
  }

  public isRewinding(): boolean {
    return this.rewinding;
  }

  public isRunning(): boolean {
    return this.running;
  }

  public update(dt: number, camera: THREE.Camera): void {
    this.runTime += dt;
    const isNight = this.timeOfDay === 'night';
    const isRain = this.weather === 'rain';
    const isFog = this.weather === 'fog';
    const isSnow = this.weather === 'snow';

    // 更新粒子物理
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.age += dt;
      if (s.age >= s.life) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.pos.addScaledVector(s.vel, dt);
      s.vel.y -= (s.isSnowDust ? 3.5 : 11.5) * dt;
      if (s.pos.y < 0.08) {
        s.pos.y = 0.08;
        s.vel.y *= -0.25;
        s.vel.x *= 0.7;
        s.vel.z *= 0.7;
      }
    }

    // 老化历史尾迹
    for (let i = this.trail.length - 1; i >= 0; i--) {
      this.trail[i].age += dt;
      if (this.trail[i].age > this.suit.trailSeconds * 1.35) {
        this.trail.splice(i, 1);
      }
    }

    // 衰减镜头微震脉冲
    this.shakeImpulse = Math.max(0, this.shakeImpulse - dt * 2.4);

    // 缓慢淡化历史轨迹残迹（越久越微弱，点亮整座城市网络）
    this.historyTrails.forEach((h, idx) => {
      h.age += dt;
      const tierFade = idx === 0 ? 0.24 : idx === 1 ? 0.13 : 0.06;
      const timeFade = Math.max(0.25, 1 - h.age / 48);
      h.mat.opacity = tierFade * timeFade;
    });

    if (!this.path) return;

    const duration = this.baseDuration / this.speedMultiplier;
    if (this.running) {
      if (this.rewinding) {
        this.elapsed = Math.max(0, this.elapsed - dt * 1.35);
      } else {
        this.elapsed += dt;
      }
    }

    const u = THREE.MathUtils.clamp(this.elapsed / duration, 0, 1);
    const s = tensionProgress(u);
    const dist = s * this.path.totalLength;
    const activeHead = this.running && (this.rewinding ? u > 0.02 : u < 0.94);
    const sample = samplePointOnPath(this.path, dist);
    const headPos = sample.pos;
    const camDist = camera.position.distanceTo(headPos);
    this.currentProgress = u;
    this.currentSpeedNorm = THREE.MathUtils.clamp(
      (u < 0.08 ? 0.15 : 0.55 + u * 0.65) * this.speedMultiplier * 0.68,
      0,
      1.5,
    );
    this.currentTurn = sample.turn;
    this.currentHeadPos.copy(headPos);
    this.currentTangent.copy(sample.tangent);

    // 速度倍率越快，张力/电弧抖动/火星喷射越猛烈，避免只是单纯“倍速快进”
    const speedBoost = 1 + (this.speedMultiplier - 1) * 0.45;
    // 距离分级 LOD（适配满屏高空俯瞰机位 camPos=[0,146,174]，一路跑向远端 z=-322）：
    // 近景 < 200m 可辨冲刺人形与残影；中景 200~330m 渐变为拉伸流线；> 330m 只留纯闪电丝
    const nearFactor = THREE.MathUtils.clamp((225 - camDist) / 72, 0, 1);
    const midFactor = THREE.MathUtils.clamp(1 - Math.abs(camDist - 265) / 95, 0, 1);
    const tension = (u < 0.08 ? 0.45 : u < 0.74 ? 0.8 + u * 0.72 : 1.3) * speedBoost;

    // 采样历史尾迹（按距离细分插入，保证高速穿弯不出现折角空洞）
    if (activeHead && u > 0.06) {
      if (this.lastSampleDist < 0) {
        this.trail.push({
          pos: headPos.clone(),
          tangent: sample.tangent.clone(),
          age: 0,
          widthScale: THREE.MathUtils.clamp(220 / camDist, 0.68, 1.55),
        });
        this.lastSampleDist = dist;
      } else {
        const delta = dist - this.lastSampleDist;
        const steps = Math.min(12, Math.max(1, Math.ceil(delta / 1.4)));
        for (let k = 1; k <= steps; k++) {
          const dd = this.lastSampleDist + (delta * k) / steps;
          const sp = samplePointOnPath(this.path, dd);
          const cd = camera.position.distanceTo(sp.pos);
          this.trail.push({
            pos: sp.pos,
            tangent: sp.tangent,
            age: 0,
            widthScale: THREE.MathUtils.clamp(220 / cd, 0.65, 1.55),
          });
        }
        this.lastSampleDist = dist;
        if (this.trail.length > MAX_TRAIL) {
          this.trail.splice(0, this.trail.length - MAX_TRAIL);
        }
      }

      // 转弯甩火星 / 雪地扬起雪粉（高倍速下火星更密）+ 急弯轻微震颤
      if (sample.turn > 0.28) {
        this.shakeImpulse = Math.max(
          this.shakeImpulse,
          THREE.MathUtils.clamp(sample.turn * 0.45 * this.speedMultiplier, 0, 0.78),
        );
      }
      if (sample.turn > 0.22 || isSnow) {
        const spawnCount = sample.turn > 0.22 ? Math.ceil(sample.turn * 5 * this.speedMultiplier) : 1;
        for (let k = 0; k < spawnCount && this.sparks.length < MAX_SPARKS; k++) {
          const isSnowDust = isSnow && sample.turn <= 0.22;
          const speed = isSnowDust ? 2.5 + Math.random() * 3.5 : 8 + Math.random() * 11;
          const spread = (Math.random() - 0.5) * 5.2;
          const side = new THREE.Vector3(-sample.tangent.z, 0, sample.tangent.x);
          this.sparks.push({
            pos: headPos.clone().add(new THREE.Vector3(0, 0.25, 0)),
            vel: sample.tangent
              .clone()
              .multiplyScalar(speed * 0.55)
              .addScaledVector(side, spread)
              .add(new THREE.Vector3(0, 2.5 + Math.random() * (isSnowDust ? 2.0 : 5.5), 0)),
            age: 0,
            life: isSnowDust ? 0.5 + Math.random() * 0.35 : 0.24 + Math.random() * 0.26,
            isSnowDust,
          });
        }
      }
    }

    // 1. 起跑蓄势冲击环
    if (this.running && u < 0.14) {
      const p = u / 0.14;
      this.ignitionRing.visible = true;
      this.ignitionRing.position.set(headPos.x, 0.12, headPos.z);
      this.ignitionRing.scale.setScalar(0.55 + p * 4.2);
      this.ignitionRingMat.opacity = (1 - p) * (isNight ? 0.92 : 0.72);
    } else {
      this.ignitionRing.visible = false;
    }

    // 2. 近景前倾奔跑人形剪影 + 3 个半透明残影
    const yaw = Math.atan2(sample.tangent.x, sample.tangent.z);
    if (activeHead && nearFactor > 0.06) {
      this.runner.root.visible = true;
      this.runner.root.position.set(headPos.x, 0.05, headPos.z);
      this.runner.root.rotation.y = yaw;
      this.runnerMat.opacity = nearFactor * (u < 0.08 ? 0.95 : 0.88);
      // 高速迈腿摆臂动画
      const stride = Math.sin(this.runTime * 42);
      this.runner.leftLeg.rotation.x = stride * 0.95;
      this.runner.rightLeg.rotation.x = -stride * 0.95;
      this.runner.leftArm.rotation.x = -stride * 0.85;
      this.runner.rightArm.rotation.x = stride * 0.85;

      // 残影沿身后历史位置排布
      this.ghosts.forEach((g, idx) => {
        const backDist = Math.max(0, dist - (idx + 1) * 1.45);
        const gs = samplePointOnPath(this.path!, backDist);
        g.mesh.visible = u > 0.08 && nearFactor > 0.1;
        g.mesh.position.set(gs.pos.x, 0.05, gs.pos.z);
        g.mesh.rotation.y = Math.atan2(gs.tangent.x, gs.tangent.z);
        g.mat.opacity = nearFactor * (0.42 - idx * 0.12);
      });
    } else {
      this.runner.root.visible = false;
      this.ghosts.forEach((g) => (g.mesh.visible = false));
    }

    // 3. 中景拉伸运动模糊亮条（替代死板大圆球）
    if (activeHead && (midFactor > 0.08 || nearFactor > 0.1)) {
      this.streakMesh.visible = true;
      this.streakMesh.position.set(headPos.x, 0.72, headPos.z);
      this.streakMesh.rotation.y = yaw;
      const lenScale = 0.7 + tension * 1.35;
      this.streakMesh.scale.set(0.85 * THREE.MathUtils.clamp(110 / camDist, 0.4, 1.15), 1, lenScale);
      this.streakMat.opacity = (isFog ? 0.55 : 0.88) * Math.max(midFactor, nearFactor * 0.65);
    } else {
      this.streakMesh.visible = false;
    }

    // 4. 动态实时点光源（照亮周围玻璃幕墙与沥青路面）+ 地面接触光
    const lightPower = activeHead
      ? (isNight ? 48 : 20) * this.suit.lightIntensity * (0.9 + tension * 0.5) * (0.9 + Math.sin(this.runTime * 55) * 0.12)
      : Math.max(0, this.pointLight.intensity - dt * 60);
    this.pointLight.position.set(headPos.x, 4.0, headPos.z);
    this.pointLight.intensity = lightPower;

    if (activeHead) {
      this.groundSplash.visible = true;
      this.groundSplash.position.set(headPos.x, 0.09, headPos.z);
      const spScale = (isFog ? 1.85 : 1.0) * (isNight ? 1.5 : 1.05) * THREE.MathUtils.clamp(220 / camDist, 0.6, 1.45);
      this.groundSplash.scale.setScalar(spScale);
      this.groundSplashMat.opacity = (isNight ? 0.68 : 0.38) * (u < 0.08 ? 1.2 : 1.0);
    } else {
      this.groundSplash.visible = false;
    }

    // 5. 更新三层带状尾迹（主辉光带 / 热芯细带 / 雨天湿路倒影）
    this.updateRibbon(this.mainRibbon, 1.25 * tension, 0.62, 1.0, false);
    this.updateRibbon(this.coreRibbon, 0.44, 0.68, 0.65, true);
    this.updateRibbon(this.wetRibbon, isRain ? 2.65 : 0.0, 0.06, 0.9, false, isRain ? (isNight ? 0.55 : 0.3) : 0);

    // 6. 更新断续跳跃电弧（3 缕贴近主尾的闪电分叉）
    this.updateArcs(activeHead, tension);

    // 7. 更新火星 / 雪粉缓冲
    this.updateSparksBuffer();

    // 到达且尾迹完全消退 → 自动停稳并通知展示战绩卡 / 漫游续跑
    if (this.running && this.rewinding && u <= 0.005) {
      this.rewinding = false;
      this.running = false;
      this.trail = [];
      this.sparks = [];
    } else if (this.running && !this.rewinding && u >= 1 && this.trail.length === 0 && this.sparks.length === 0) {
      this.running = false;
      if (!this.completedFired) {
        this.completedFired = true;
        this.onCompleteCb?.();
      }
    }
  }

  private updateRibbon(
    ribbon: ReturnType<typeof createRibbonMesh>,
    baseWidth: number,
    yHeight: number,
    lifeScale: number,
    isCore: boolean,
    opacityOverride?: number,
  ): void {
    const count = this.trail.length;
    if (count < 2 || baseWidth <= 0.01) {
      ribbon.geo.setDrawRange(0, 0);
      return;
    }
    if (opacityOverride !== undefined) ribbon.mat.opacity = opacityOverride;
    else ribbon.mat.opacity = this.weather === 'fog' ? 0.72 : 0.95;

    const posArr = (ribbon.geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const colArr = (ribbon.geo.attributes.color as THREE.BufferAttribute).array as Float32Array;
    const maxLife = this.suit.trailSeconds * lifeScale;

    for (let i = 0; i < count; i++) {
      const s = this.trail[i];
      const lifeRatio = 1 - THREE.MathUtils.clamp(s.age / maxLife, 0, 1);
      const t = i / (count - 1);
      const halfW = baseWidth * s.widthScale * (0.18 + t * 0.82) * lifeRatio * 0.5;
      const rx = -s.tangent.z * halfW;
      const rz = s.tangent.x * halfW;
      const vi = i * 6;
      posArr[vi] = s.pos.x - rx;
      posArr[vi + 1] = yHeight;
      posArr[vi + 2] = s.pos.z - rz;
      posArr[vi + 3] = s.pos.x + rx;
      posArr[vi + 4] = yHeight;
      posArr[vi + 5] = s.pos.z + rz;

      // 颜色梯度：热芯偏白 → 近尾主色（金/青/红/紫）→ 远端暗红/深蓝衰减
      if (isCore) {
        this.cTmp.copy(this.cCore).multiplyScalar(lifeRatio * lifeRatio);
      } else if (t > 0.65) {
        this.cTmp.copy(this.cMid).lerp(this.cCore, (t - 0.65) / 0.35).multiplyScalar(lifeRatio);
      } else {
        this.cTmp.copy(this.cTail).lerp(this.cMid, t / 0.65).multiplyScalar(lifeRatio * 0.92);
      }
      colArr[vi] = this.cTmp.r;
      colArr[vi + 1] = this.cTmp.g;
      colArr[vi + 2] = this.cTmp.b;
      colArr[vi + 3] = this.cTmp.r;
      colArr[vi + 4] = this.cTmp.g;
      colArr[vi + 5] = this.cTmp.b;
    }

    (ribbon.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (ribbon.geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    ribbon.geo.setDrawRange(0, (count - 1) * 6);
  }

  private updateArcs(activeHead: boolean, tension: number): void {
    const tCount = this.trail.length;
    if (tCount < 3 || (!activeHead && tCount < 6)) {
      this.arcLines.forEach((a) => a.geo.setDrawRange(0, 0));
      return;
    }
    const seedTick = Math.floor(this.runTime * 28);
    this.arcLines.forEach((arc, aIdx) => {
      // 间歇闪烁效果，避免机械常亮
      const flicker = ((seedTick + aIdx * 7) % 5) === 0 ? 0.35 : 1.0;
      arc.mat.opacity = flicker * (aIdx === 0 ? 0.95 : 0.72) * (this.weather === 'fog' ? 0.78 : 1);
      const posArr = (arc.geo.attributes.position as THREE.BufferAttribute).array as Float32Array;
      const segs = Math.min(ARC_SEGMENTS, tCount);
      for (let i = 0; i < segs; i++) {
        const ti = Math.max(0, tCount - 1 - Math.floor((i * (tCount - 1)) / Math.max(1, segs - 1)));
        const s = this.trail[ti];
        const amp = (0.4 + tension * 0.85) * this.suit.arcIntensity * (aIdx === 0 ? 0.65 : 1.35);
        const h1 = Math.sin(seedTick * 12.9898 + i * 78.233 + aIdx * 37.7) * 43758.5453;
        const h2 = Math.sin(seedTick * 93.9898 + i * 19.13 + aIdx * 11.3) * 24634.6345;
        const jSide = ((h1 - Math.floor(h1)) - 0.5) * 2 * amp;
        const jUp = ((h2 - Math.floor(h2)) - 0.15) * amp * 0.85;
        const rx = -s.tangent.z * jSide;
        const rz = s.tangent.x * jSide;
        posArr[i * 3] = s.pos.x + rx;
        posArr[i * 3 + 1] = 0.75 + Math.max(0, jUp);
        posArr[i * 3 + 2] = s.pos.z + rz;
      }
      (arc.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      arc.geo.setDrawRange(0, segs);
    });
  }

  private updateSparksBuffer(): void {
    const n = this.sparks.length;
    if (n === 0) {
      this.sparkGeo.setDrawRange(0, 0);
      return;
    }
    const posArr = (this.sparkGeo.attributes.position as THREE.BufferAttribute).array as Float32Array;
    const colArr = (this.sparkGeo.attributes.color as THREE.BufferAttribute).array as Float32Array;
    const sc = new THREE.Color(this.suit.sparkColor);
    const snowCol = new THREE.Color(0xdbe8f5);
    for (let i = 0; i < n; i++) {
      const sp = this.sparks[i];
      const a = 1 - sp.age / sp.life;
      posArr[i * 3] = sp.pos.x;
      posArr[i * 3 + 1] = sp.pos.y;
      posArr[i * 3 + 2] = sp.pos.z;
      const base = sp.isSnowDust ? snowCol : sc;
      colArr[i * 3] = base.r * a;
      colArr[i * 3 + 1] = base.g * a;
      colArr[i * 3 + 2] = base.b * a;
    }
    (this.sparkGeo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.sparkGeo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
    this.sparkGeo.setDrawRange(0, n);
  }
}
