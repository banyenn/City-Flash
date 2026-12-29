import * as THREE from 'three';

function createCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function makeTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1, isColor = true): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  if (isColor) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export interface BuildingTextureSet {
  glassMap: THREE.CanvasTexture;
  glassEmissive: THREE.CanvasTexture;
  silverGlassMap: THREE.CanvasTexture;
  silverGlassEmissive: THREE.CanvasTexture;
  bronzeMap: THREE.CanvasTexture;
  bronzeEmissive: THREE.CanvasTexture;
  stoneMap: THREE.CanvasTexture;
  stoneEmissive: THREE.CanvasTexture;
  darkGraniteMap: THREE.CanvasTexture;
  darkGraniteEmissive: THREE.CanvasTexture;
  roadMap: THREE.CanvasTexture;
  roofMap: THREE.CanvasTexture;
  whiteRoofMap: THREE.CanvasTexture;
  freewayMap: THREE.CanvasTexture;
  groundGridMap: THREE.CanvasTexture;
}

function pseudoRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildFacadePair(
  seed: number,
  bgColor: string,
  frameColor: string,
  cols: number,
  rows: number,
  glassBase: string,
  litRatio: number,
  litColors: string[],
  verticalFins = false,
): { map: THREE.CanvasTexture; emissive: THREE.CanvasTexture } {
  const w = 256;
  const h = 512;
  const [cMap, ctxM] = createCanvas(w, h);
  const [cEm, ctxE] = createCanvas(w, h);
  const rnd = pseudoRandom(seed);

  ctxM.fillStyle = bgColor;
  ctxM.fillRect(0, 0, w, h);
  ctxE.fillStyle = '#000000';
  ctxE.fillRect(0, 0, w, h);

  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    const bandShade = 0.88 + rnd() * 0.24;
    const isMechanical = r === Math.floor(rows * 0.48) || r === rows - 2;
    for (let c = 0; c < cols; c++) {
      const padX = verticalFins ? 2.4 : 1.5;
      const padY = isMechanical ? 2.8 : 2.1;
      const wx = c * cw + padX;
      const wy = r * rh + padY;
      const ww = cw - padX * 2;
      const wh = rh - padY * 2;

      if (isMechanical) {
        ctxM.fillStyle = frameColor;
        ctxM.fillRect(wx, wy, ww, wh);
        continue;
      }

      ctxM.globalAlpha = bandShade;
      ctxM.fillStyle = glassBase;
      ctxM.fillRect(wx, wy, ww, wh);
      ctxM.globalAlpha = 1;

      if (rnd() > 0.48) {
        ctxM.fillStyle = 'rgba(220,242,255,0.22)';
        ctxM.fillRect(wx, wy, ww, wh * 0.48);
      }

      const floorLitBoost = r % 5 === 0 ? 0.14 : 0;
      if (rnd() < litRatio + floorLitBoost) {
        const col = litColors[Math.floor(rnd() * litColors.length)];
        ctxE.globalAlpha = 0.55 + rnd() * 0.45;
        ctxE.fillStyle = col;
        ctxE.fillRect(wx, wy, ww, wh);
        ctxE.globalAlpha = 1;
      }
    }
  }

  if (verticalFins) {
    ctxM.fillStyle = frameColor;
    for (let c = 0; c <= cols; c++) {
      ctxM.fillRect(c * cw - 1.2, 0, 2.4, h);
    }
  } else {
    ctxM.fillStyle = 'rgba(18,28,40,0.32)';
    for (let r = 0; r <= rows; r++) {
      ctxM.fillRect(0, r * rh - 0.8, w, 1.6);
    }
  }

  return {
    map: makeTex(cMap, 1, 1, true),
    emissive: makeTex(cEm, 1, 1, true),
  };
}

export function createCityTextures(): BuildingTextureSet {
  // 明亮阳光加州蓝银玻璃幕墙
  const glass = buildFacadePair(
    101,
    '#3f607d',
    '#6f90ab',
    12,
    28,
    '#78a9cc',
    0.26,
    ['#ffe7b0', '#c8e9ff', '#ffd68c', '#ffffff'],
    false,
  );

  const bronze = buildFacadePair(
    202,
    '#52453c',
    '#e4dfd8',
    14,
    30,
    '#3b332e',
    0.19,
    ['#ffdf9e', '#ffc970', '#d8eaff'],
    true,
  );

  // 更明亮温暖的洛杉矶浅米/灰白商业与住宅立面
  const stone = buildFacadePair(
    303,
    '#c8c1b4',
    '#9a9386',
    8,
    14,
    '#556978',
    0.14,
    ['#ffe4a8', '#ffd07d', '#c5e1ff'],
    false,
  );

  // 柏油路面贴图（双向多车道 + 中心双黄线 + 白色虚线）
  const [cRoad, ctxR] = createCanvas(256, 256);
  ctxR.fillStyle = '#43484e';
  ctxR.fillRect(0, 0, 256, 256);
  const rnd = pseudoRandom(404);
  for (let i = 0; i < 2400; i++) {
    const shade = Math.floor(54 + rnd() * 26);
    ctxR.fillStyle = `rgba(${shade},${shade + 2},${shade + 5},0.35)`;
    ctxR.fillRect(rnd() * 256, rnd() * 256, 2, 3);
  }
  ctxR.fillStyle = 'rgba(228,230,234,0.6)';
  ctxR.fillRect(10, 0, 4, 256);
  ctxR.fillRect(242, 0, 4, 256);
  ctxR.fillStyle = 'rgba(235,192,72,0.75)';
  ctxR.fillRect(123, 0, 3, 256);
  ctxR.fillRect(130, 0, 3, 256);
  ctxR.fillStyle = 'rgba(232,238,244,0.48)';
  for (let y = 8; y < 256; y += 36) {
    ctxR.fillRect(66, y, 3, 18);
    ctxR.fillRect(187, y, 3, 18);
  }

  // 银白/淡蓝反射玻璃幕墙（DTLA 中常见的浅色高塔）
  const silverGlass = buildFacadePair(
    155,
    '#7c94a8',
    '#b8cad9',
    10,
    26,
    '#b8d4e8',
    0.22,
    ['#fff0cc', '#ddf1ff', '#ffffff'],
    false,
  );

  // 深炭灰花岗岩塔楼（形成高低明暗层次对比）
  const darkGranite = buildFacadePair(
    255,
    '#34393f',
    '#5e656e',
    12,
    26,
    '#283440',
    0.21,
    ['#ffd88c', '#c8e5ff', '#ffe8b5'],
    false,
  );

  // 明亮阳光下的洛杉矶平坦屋顶（浅灰/米白砾石 + 女儿墙 + 空调机组）
  const [cRoof, ctxRf] = createCanvas(128, 128);
  ctxRf.fillStyle = '#b4b1a9';
  ctxRf.fillRect(0, 0, 128, 128);
  const rnd2 = pseudoRandom(505);
  for (let i = 0; i < 900; i++) {
    const g = Math.floor(162 + rnd2() * 34);
    ctxRf.fillStyle = `rgba(${g},${g - 2},${g - 6},0.32)`;
    ctxRf.fillRect(rnd2() * 128, rnd2() * 128, 2, 2);
  }
  // 屋顶设备小方块
  ctxRf.fillStyle = '#8b8d8a';
  ctxRf.fillRect(22, 22, 26, 20);
  ctxRf.fillRect(74, 62, 22, 28);
  ctxRf.fillStyle = '#737673';
  ctxRf.fillRect(26, 26, 18, 12);
  // 女儿墙边框
  ctxRf.strokeStyle = 'rgba(82,84,80,0.45)';
  ctxRf.lineWidth = 5;
  ctxRf.strokeRect(3, 3, 122, 122);

  // 洛杉矶实景中前景最具辨识度的明亮白色/浅银商业仓库平屋顶（带采光天窗与空调排风）
  const [cWRoof, ctxWR] = createCanvas(128, 128);
  ctxWR.fillStyle = '#dddad2';
  ctxWR.fillRect(0, 0, 128, 128);
  const rndWR = pseudoRandom(707);
  for (let i = 0; i < 650; i++) {
    const g = Math.floor(204 + rndWR() * 34);
    ctxWR.fillStyle = `rgba(${g},${g - 2},${g - 5},0.35)`;
    ctxWR.fillRect(rndWR() * 128, rndWR() * 128, 3, 2);
  }
  ctxWR.fillStyle = '#b4b5b2';
  ctxWR.fillRect(18, 20, 28, 18);
  ctxWR.fillRect(72, 24, 24, 22);
  ctxWR.fillRect(36, 74, 34, 22);
  ctxWR.fillStyle = '#8b9296';
  ctxWR.fillRect(22, 24, 20, 10);
  ctxWR.fillRect(42, 78, 22, 12);
  ctxWR.strokeStyle = 'rgba(110,112,108,0.45)';
  ctxWR.lineWidth = 4;
  ctxWR.strokeRect(2, 2, 124, 124);

  // 高速公路桥面贴图
  const [cFwy, ctxF] = createCanvas(256, 256);
  ctxF.fillStyle = '#7a7c7e';
  ctxF.fillRect(0, 0, 256, 256);
  ctxF.fillStyle = '#9e9c96';
  ctxF.fillRect(0, 0, 14, 256);
  ctxF.fillRect(242, 0, 14, 256);
  ctxF.fillRect(122, 0, 12, 256);
  ctxF.fillStyle = 'rgba(244,246,248,0.62)';
  for (let y = 6; y < 256; y += 32) {
    ctxF.fillRect(46, y, 3, 16);
    ctxF.fillRect(84, y, 3, 16);
    ctxF.fillRect(166, y, 3, 16);
    ctxF.fillRect(204, y, 3, 16);
  }

  // 远景洛杉矶盆地细密城市肌理（明亮屋顶 + 深色街格 + 橄榄绿树冠，模拟真实俯瞰航拍！）
  const [cGrd, ctxG] = createCanvas(512, 512);
  ctxG.fillStyle = '#7a7972';
  ctxG.fillRect(0, 0, 512, 512);
  const rnd3 = pseudoRandom(606);
  const cell = 32;
  for (let y = 0; y < 512; y += cell) {
    for (let x = 0; x < 512; x += cell) {
      const base = 104 + Math.floor(rnd3() * 34);
      ctxG.fillStyle = `rgb(${base + 6},${base + 3},${base - 2})`;
      ctxG.fillRect(x + 2, y + 2, cell - 4, cell - 4);
      for (let k = 0; k < 7; k++) {
        const bx = x + 3 + rnd3() * (cell - 10);
        const by = y + 3 + rnd3() * (cell - 10);
        const bw = 3 + rnd3() * 6.5;
        const bh = 3 + rnd3() * 6.5;
        const roll = rnd3();
        if (roll < 0.24) {
          ctxG.fillStyle = 'rgba(72,94,58,0.88)';
        } else if (roll < 0.45) {
          ctxG.fillStyle = `rgba(${182 + rnd3() * 44},${175 + rnd3() * 38},${162 + rnd3() * 34},0.9)`;
        } else {
          ctxG.fillStyle = `rgba(${132 + rnd3() * 48},${125 + rnd3() * 42},${116 + rnd3() * 38},0.85)`;
        }
        ctxG.fillRect(bx, by, bw, bh);
      }
    }
  }
  ctxG.strokeStyle = 'rgba(54,58,62,0.88)';
  ctxG.lineWidth = 2.4;
  for (let i = 0; i <= 512; i += cell) {
    ctxG.beginPath();
    ctxG.moveTo(i, 0);
    ctxG.lineTo(i, 512);
    ctxG.stroke();
    ctxG.beginPath();
    ctxG.moveTo(0, i);
    ctxG.lineTo(512, i);
    ctxG.stroke();
  }

  return {
    glassMap: glass.map,
    glassEmissive: glass.emissive,
    silverGlassMap: silverGlass.map,
    silverGlassEmissive: silverGlass.emissive,
    bronzeMap: bronze.map,
    bronzeEmissive: bronze.emissive,
    stoneMap: stone.map,
    stoneEmissive: stone.emissive,
    darkGraniteMap: darkGranite.map,
    darkGraniteEmissive: darkGranite.emissive,
    roadMap: makeTex(cRoad, 1, 6, true),
    roofMap: makeTex(cRoof, 1, 1, true),
    whiteRoofMap: makeTex(cWRoof, 1, 1, true),
    freewayMap: makeTex(cFwy, 1, 12, true),
    groundGridMap: makeTex(cGrd, 24, 24, true),
  };
}
