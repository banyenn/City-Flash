import * as THREE from 'three';
import type { TimeOfDay, WeatherMode } from '../config/types';

/**
 * 轻量实时天气粒子 + 空气透视雾效控制器
 */
export class WeatherSystem {
  public readonly group = new THREE.Group();
  private mode: WeatherMode = 'clear';
  private rainLines: THREE.LineSegments;
  private rainPos: Float32Array;
  private rainCount = 460;
  private snowPoints: THREE.Points;
  private snowPos: Float32Array;
  private snowCount = 520;
  private fog = new THREE.FogExp2(0xc4d2e0, 0.0028);

  constructor(scene: THREE.Scene) {
    scene.fog = this.fog;

    // 雨丝（斜向高速下落）
    this.rainPos = new Float32Array(this.rainCount * 2 * 3);
    for (let i = 0; i < this.rainCount; i++) {
      const x = (Math.random() - 0.5) * 140;
      const y = Math.random() * 80;
      const z = (Math.random() - 0.5) * 200 - 10;
      this.setRainDrop(i, x, y, z);
    }
    const rGeo = new THREE.BufferGeometry();
    rGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPos, 3));
    this.rainLines = new THREE.LineSegments(
      rGeo,
      new THREE.LineBasicMaterial({
        color: 0xaac4de,
        transparent: true,
        opacity: 0.42,
        depthWrite: false,
      }),
    );
    this.rainLines.visible = false;
    this.group.add(this.rainLines);

    // 雪花（轻柔飘落）
    this.snowPos = new Float32Array(this.snowCount * 3);
    for (let i = 0; i < this.snowCount; i++) {
      this.snowPos[i * 3] = (Math.random() - 0.5) * 140;
      this.snowPos[i * 3 + 1] = Math.random() * 75;
      this.snowPos[i * 3 + 2] = (Math.random() - 0.5) * 200 - 10;
    }
    const sGeo = new THREE.BufferGeometry();
    sGeo.setAttribute('position', new THREE.BufferAttribute(this.snowPos, 3));
    this.snowPoints = new THREE.Points(
      sGeo,
      new THREE.PointsMaterial({
        color: 0xeef5ff,
        size: 0.65,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
      }),
    );
    this.snowPoints.visible = false;
    this.group.add(this.snowPoints);
  }

  private setRainDrop(i: number, x: number, y: number, z: number): void {
    const idx = i * 6;
    this.rainPos[idx] = x;
    this.rainPos[idx + 1] = y;
    this.rainPos[idx + 2] = z;
    this.rainPos[idx + 3] = x - 0.65;
    this.rainPos[idx + 4] = y - 4.2;
    this.rainPos[idx + 5] = z + 0.35;
  }

  public apply(time: TimeOfDay, weather: WeatherMode): void {
    this.mode = weather;
    const isNight = time === 'night';
    this.rainLines.visible = weather === 'rain';
    this.snowPoints.visible = weather === 'snow';

    if (weather === 'fog') {
      this.fog.color.setHex(isNight ? 0x1d2636 : 0xcad3db);
      this.fog.density = isNight ? 0.0042 : 0.0046;
    } else if (weather === 'rain') {
      this.fog.color.setHex(isNight ? 0x141d2c : 0x7b8b98);
      this.fog.density = isNight ? 0.002 : 0.0024;
    } else if (weather === 'snow') {
      this.fog.color.setHex(isNight ? 0x243044 : 0xd4dfe8);
      this.fog.density = isNight ? 0.0026 : 0.0028;
    } else {
      this.fog.color.setHex(isNight ? 0x111a2c : 0xc5d5e3);
      this.fog.density = isNight ? 0.0012 : 0.0011;
    }
  }

  public update(dt: number, elapsed: number): void {
    if (this.mode === 'rain') {
      for (let i = 0; i < this.rainCount; i++) {
        const idx = i * 6;
        let x = this.rainPos[idx] - 11 * dt;
        let y = this.rainPos[idx + 1] - 72 * dt;
        let z = this.rainPos[idx + 2] + 5 * dt;
        if (y < 0) {
          x = (Math.random() - 0.5) * 140;
          y = 65 + Math.random() * 20;
          z = (Math.random() - 0.5) * 200 - 10;
        }
        this.setRainDrop(i, x, y, z);
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    } else if (this.mode === 'snow') {
      for (let i = 0; i < this.snowCount; i++) {
        const idx = i * 3;
        this.snowPos[idx] += Math.sin(elapsed * 0.9 + i) * 1.4 * dt;
        this.snowPos[idx + 1] -= (3.8 + (i % 5) * 0.45) * dt;
        if (this.snowPos[idx + 1] < 0) {
          this.snowPos[idx] = (Math.random() - 0.5) * 140;
          this.snowPos[idx + 1] = 65 + Math.random() * 15;
          this.snowPos[idx + 2] = (Math.random() - 0.5) * 200 - 10;
        }
      }
      (this.snowPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }
  }
}
