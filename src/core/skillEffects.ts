import * as THREE from 'three';
import type { CityConfig } from '../config/types';
import { buildSampledPath, pickRandomHeroRoute, samplePointOnPath, type SampledPath } from './routing';

interface CloneTrack {
  path: SampledPath;
  line: THREE.Line;
  arcMat: THREE.LineBasicMaterial;
  head: THREE.Mesh;
  headMat: THREE.MeshBasicMaterial;
  color: number;
}

const CLONE_PALETTE = [
  0xffd25a, // 曜金
  0x45e3ff, // 冰青
  0xff4a42, // 绯红
  0xc98aff, // 紫电
  0x5effa2, // 翡翠
  0xff88d8, // 霓虹粉
  0xffa33b, // 烈焰橙
  0x7eb8ff, // 星蓝
];

/**
 * 轻量多重残影分身系统（零额外 PointLight，手机端 8 分身依然丝滑 60fps）
 */
export class CloneSplitSystem {
  public readonly group = new THREE.Group();
  private clones: CloneTrack[] = [];
  private active = false;
  private elapsed = 0;
  private duration = 5.4;
  private readonly TRAIL_SEGS = 28;

  public start(city: CityConfig, count: number): void {
    this.clear();
    const safeCount = Math.max(2, Math.min(8, count));
    for (let i = 0; i < safeCount; i++) {
      const ids = pickRandomHeroRoute(city);
      const path = buildSampledPath(city, ids, 0.25);
      const color = CLONE_PALETTE[i % CLONE_PALETTE.length];

      const positions = new Float32Array(this.TRAIL_SEGS * 3);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const arcMat = new THREE.LineBasicMaterial({
        color,
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, arcMat);
      line.frustumCulled = false;

      const headMat = new THREE.MeshBasicMaterial({
        color: 0xffffff,
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      });
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.95, 8, 8), headMat);

      this.group.add(line, head);
      this.clones.push({ path, line, arcMat, head, headMat, color });
    }
    this.elapsed = 0;
    this.active = true;
  }

  public isActive(): boolean {
    return this.active;
  }

  public clear(): void {
    for (const c of this.clones) {
      this.group.remove(c.line, c.head);
      c.line.geometry.dispose();
      c.arcMat.dispose();
      c.head.geometry.dispose();
      c.headMat.dispose();
    }
    this.clones = [];
    this.active = false;
  }

  public update(dt: number, time: number): void {
    if (!this.active || !this.clones.length) return;
    this.elapsed += dt;
    const u = Math.min(1, this.elapsed / this.duration);
    const tailSpan = 0.22;

    for (let ci = 0; ci < this.clones.length; ci++) {
      const c = this.clones[ci];
      const headDist = u * c.path.totalLength;
      const headSample = samplePointOnPath(c.path, headDist);
      c.head.position.set(headSample.pos.x, headSample.pos.y + 0.85, headSample.pos.z);

      const posAttr = c.line.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.TRAIL_SEGS; i++) {
        const f = i / (this.TRAIL_SEGS - 1);
        const uu = Math.max(0, u - (1 - f) * tailSpan);
        const sp = samplePointOnPath(c.path, uu * c.path.totalLength);
        const jitter = Math.sin(time * 38 + ci * 2.1 + i * 1.4) * 0.9 * (1 - f * 0.45);
        posAttr.setXYZ(i, sp.pos.x + jitter, sp.pos.y + 0.72 + Math.abs(jitter) * 0.25, sp.pos.z);
      }
      posAttr.needsUpdate = true;

      const fade = u > 0.86 ? (1 - u) / 0.14 : 1;
      c.arcMat.opacity = 0.92 * fade;
      c.headMat.opacity = 0.95 * fade;
    }

    if (u >= 1) {
      this.clear();
    }
  }
}
