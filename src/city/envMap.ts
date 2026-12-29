import * as THREE from 'three';
import type { TimeOfDay } from '../config/types';

export interface CityEnvMaps {
  day: THREE.Texture;
  night: THREE.Texture;
  dispose: () => void;
}

/**
 * 程序化 PMREM 天空/城市反射环境贴图（IBL）
 * 零外部 HDR 依赖，让所有玻璃幕墙、金属立面与雨天湿路真正映出天光与城市地平线暖辉
 * （未来所有 Blender 导出的 .glb 城市同样自动受益）。
 */
export function createCityEnvMaps(renderer: THREE.WebGLRenderer): CityEnvMaps {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const build = (mode: TimeOfDay): THREE.Texture => {
    const envScene = new THREE.Scene();

    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        topCol: { value: new THREE.Color(mode === 'day' ? 0x4f8bd4 : 0x0b1630) },
        horizonCol: { value: new THREE.Color(mode === 'day' ? 0xeaf2fa : 0x2c3c5c) },
        groundCol: { value: new THREE.Color(mode === 'day' ? 0x625d52 : 0x16141a) },
        warmGlowCol: { value: new THREE.Color(mode === 'day' ? 0xfff0cf : 0xffa64a) },
        warmStrength: { value: mode === 'day' ? 0.55 : 0.42 },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topCol;
        uniform vec3 horizonCol;
        uniform vec3 groundCol;
        uniform vec3 warmGlowCol;
        uniform float warmStrength;
        varying vec3 vDir;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(horizonCol, topCol, pow(clamp(y, 0.0, 1.0), 0.55))
            : mix(horizonCol, groundCol, clamp(-y * 2.5, 0.0, 1.0));
          // 模拟地平线城市暖光带 / 太阳方向高光反射
          float sunSide = max(0.0, dot(normalize(vDir), normalize(vec3(0.55, 0.35, 0.45))));
          col += warmGlowCol * pow(sunSide, 5.0) * warmStrength;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const dome = new THREE.Mesh(new THREE.SphereGeometry(40, 24, 16), mat);
    envScene.add(dome);

    // 添加几块高亮度反射软箱，让玻璃幕墙扫出清晰明暗条纹（模拟真实云层/天空折射）
    const panelColor = mode === 'day' ? 0xffffff : 0x99ccff;
    const panelMat = new THREE.MeshBasicMaterial({ color: panelColor });
    const panels: Array<[number, number, number, number, number]> = [
      [18, 22, 12, 14, 6],
      [-20, 16, 10, 10, 5],
      [6, 12, -24, 16, 4],
    ];
    for (const [x, y, z, w, h] of panels) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), panelMat);
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      envScene.add(m);
    }

    const rt = pmrem.fromScene(envScene, 0.04);
    dome.geometry.dispose();
    mat.dispose();
    panelMat.dispose();
    return rt.texture;
  };

  const day = build('day');
  const night = build('night');
  pmrem.dispose();

  return {
    day,
    night,
    dispose: () => {
      day.dispose();
      night.dispose();
    },
  };
}
