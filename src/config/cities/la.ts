import type { CityBlockSpec, CityConfig, LandmarkSpec, RoadEdge, RoadNode } from '../types';

/**
 * 洛杉矶 Downtown LA 拟合 3D 城市场景配置（广角高空全景版）
 * 坐标约定：相机位于 +Z 高空俯瞰 -Z（北/西北方向，远景为多层次圣盖博山脉 + 海岸线薄雾）
 * 视距设计：完整呈现整片 DTLA 天际线（不切边）+ 延伸到画幅四边的洛杉矶网格肌理 + 101/110 弧形高速
 */

const AVENUES = [
  { key: 'fig', x: -42, width: 4.8, tier: 'arterial' as const },
  { key: 'flower', x: -26, width: 4.0, tier: 'street' as const },
  { key: 'grand', x: -10, width: 4.8, tier: 'arterial' as const },
  { key: 'olive', x: 6, width: 4.2, tier: 'street' as const },
  { key: 'hill', x: 22, width: 4.6, tier: 'arterial' as const },
  { key: 'broad', x: 38, width: 4.4, tier: 'street' as const },
];

const STREETS = [
  { key: 's11', z: 96, width: 4.4, tier: 'arterial' as const },
  { key: 's10', z: 74, width: 3.8, tier: 'street' as const },
  { key: 's9', z: 54, width: 4.4, tier: 'arterial' as const },
  { key: 's8', z: 34, width: 3.8, tier: 'street' as const },
  { key: 's7', z: 14, width: 4.2, tier: 'street' as const },
  { key: 's6', z: -6, width: 4.8, tier: 'arterial' as const },
  { key: 's5', z: -26, width: 4.0, tier: 'street' as const },
  { key: 's4', z: -46, width: 4.0, tier: 'street' as const },
  { key: 's3', z: -66, width: 4.6, tier: 'arterial' as const },
  { key: 's2', z: -96, width: 4.0, tier: 'street' as const },
  { key: 's1', z: -132, width: 4.2, tier: 'arterial' as const },
  { key: 'fwy', z: -172, width: 4.0, tier: 'street' as const },
  { key: 'far1', z: -216, width: 4.2, tier: 'street' as const },
  { key: 'far2', z: -266, width: 4.2, tier: 'arterial' as const },
  { key: 'far3', z: -322, width: 4.4, tier: 'arterial' as const },
];

function buildNodesAndEdges(): { nodes: RoadNode[]; edges: RoadEdge[] } {
  const nodes: RoadNode[] = [];
  const edges: RoadEdge[] = [];

  for (let ri = 0; ri < STREETS.length; ri++) {
    const st = STREETS[ri];
    for (let ci = 0; ci < AVENUES.length; ci++) {
      const av = AVENUES[ci];
      const kind =
        ri === 0 ? 'entry' : ri === STREETS.length - 1 ? 'exit' : 'intersection';
      nodes.push({
        id: `${av.key}_${st.key}`,
        x: av.x,
        z: st.z,
        kind,
      });
    }
  }

  // 纵向主干道
  for (let ci = 0; ci < AVENUES.length; ci++) {
    const av = AVENUES[ci];
    for (let ri = 0; ri < STREETS.length - 1; ri++) {
      edges.push({
        from: `${av.key}_${STREETS[ri].key}`,
        to: `${av.key}_${STREETS[ri + 1].key}`,
        width: av.width,
        tier: av.tier,
      });
    }
  }

  // 横向街道
  for (let ri = 0; ri < STREETS.length; ri++) {
    const st = STREETS[ri];
    for (let ci = 0; ci < AVENUES.length - 1; ci++) {
      edges.push({
        from: `${AVENUES[ci].key}_${st.key}`,
        to: `${AVENUES[ci + 1].key}_${st.key}`,
        width: st.width,
        tier: st.tier,
      });
    }
  }

  return { nodes, edges };
}

function buildCityBlocks(): CityBlockSpec[] {
  const blocks: CityBlockSpec[] = [];
  for (let ri = 0; ri < STREETS.length - 1; ri++) {
    const z0 = STREETS[ri].z;
    const z1 = STREETS[ri + 1].z;
    const zMid = (z0 + z1) / 2;
    const depth = Math.abs(z0 - z1) - Math.max(STREETS[ri].width, STREETS[ri + 1].width) - 1.6;

    for (let ci = 0; ci < AVENUES.length - 1; ci++) {
      const x0 = AVENUES[ci].x;
      const x1 = AVENUES[ci + 1].x;
      const xMid = (x0 + x1) / 2;
      const width = Math.abs(x1 - x0) - Math.max(AVENUES[ci].width, AVENUES[ci + 1].width) - 1.6;

      let zone: CityBlockSpec['zone'] = 'residential';
      if (zMid >= -56 && zMid <= 12 && xMid >= -40 && xMid <= 34) {
        zone = 'cbd';
      } else if (zMid > 12 && zMid <= 52 && xMid >= -48 && xMid <= 40) {
        // 严格对应实景图下方中段那一条标志性的白色平顶商业/仓库带
        zone = 'warehouse';
      } else if (zMid >= -94 && zMid <= 12 && xMid >= -50 && xMid <= 42) {
        zone = 'midtown';
      }
      blocks.push({ x: xMid, z: zMid, width, depth, zone });
    }
  }

  // 大范围外围延展街区（满屏城市延展直到最顶边与左右两侧）
  const extraX = [-206, -182, -160, -138, -118, -98, -78, -58, 54, 74, 94, 114, 134, 156, 178, 202];
  for (const ex of extraX) {
    for (let z = 118; z >= -360; z -= 24) {
      blocks.push({
        x: ex,
        z,
        width: 18.0,
        depth: 17.5,
        zone:
          z > 14 && z <= 48 && Math.abs(ex) < 92
            ? 'warehouse'
            : z > -55 && z < 15 && Math.abs(ex) < 62
              ? 'midtown'
              : 'residential',
      });
    }
  }

  // 远景中央向北延展的低层街区（一直铺到屏幕最顶端）
  for (let x = -44; x <= 44; x += 22) {
    for (let z = -340; z >= -400; z -= 24) {
      blocks.push({
        x,
        z,
        width: 17.5,
        depth: 17.5,
        zone: 'residential',
      });
    }
  }

  return blocks;
}

/**
 * 洛杉矶 DTLA 核心地标建筑群
 * 全部收拢在广角视框中央，呈现经典聚集式天际线（不再切边）
 */
const LA_LANDMARKS: LandmarkSpec[] = [
  // Wilshire Grand Center（335m）：流线型弧面帆船楼身 + 顶部发光尖顶
  {
    id: 'wilshire_grand',
    name: 'Wilshire Grand Center',
    kind: 'wilshire_grand',
    x: -18,
    z: -1,
    width: 9.0,
    depth: 8.4,
    height: 35.5,
    rotationY: 0.08,
    accentHex: '#66d9ff',
  },
  // U.S. Bank Tower（310m）：Bunker Hill 标志性圆柱阶梯退台 + 镂空发光冠顶
  {
    id: 'us_bank',
    name: 'U.S. Bank Tower',
    kind: 'us_bank',
    x: -2,
    z: -19,
    width: 8.8,
    depth: 8.8,
    height: 33.5,
    accentHex: '#e8f4ff',
  },
  // Aon Center（262m）：极细长深青铜色矩形塔楼 + 白色竖向线条
  {
    id: 'aon_center',
    name: 'Aon Center',
    kind: 'aon_center',
    x: -18,
    z: 17,
    width: 7.4,
    depth: 6.2,
    height: 27.0,
  },
  // Gas Company Tower：蓝绿玻璃拱形冠顶
  {
    id: 'gas_company',
    name: 'Gas Company Tower',
    kind: 'gas_company',
    x: 14,
    z: -19,
    width: 8.0,
    depth: 7.6,
    height: 25.5,
    accentHex: '#8ce6ff',
  },
  // Figueroa at Wilshire：斜切斜面冠顶
  {
    id: 'fig_at_wilshire',
    name: 'Figueroa at Wilshire',
    kind: 'fig_at_wilshire',
    x: -34,
    z: -1,
    width: 7.6,
    depth: 7.4,
    height: 25.2,
  },
  // One / Two California Plaza：错层后现代蓝银双塔
  {
    id: 'ca_plaza_1',
    name: 'One California Plaza',
    kind: 'ca_plaza',
    x: -2,
    z: -37,
    width: 7.8,
    depth: 7.2,
    height: 23.6,
  },
  {
    id: 'ca_plaza_2',
    name: 'Two California Plaza',
    kind: 'ca_plaza',
    x: 14,
    z: -37,
    width: 8.2,
    depth: 7.4,
    height: 24.8,
  },
  // Bank of America Plaza：深灰花岗岩方塔
  {
    id: 'bofa_plaza',
    name: 'Bank of America Plaza',
    kind: 'bofa_plaza',
    x: -18,
    z: -19,
    width: 7.6,
    depth: 7.6,
    height: 23.2,
  },
  // 辅楼天际线群体（围合出密集的 DTLA 摩天楼簇）
  {
    id: 'tower_777',
    name: '777 Tower',
    kind: 'setback_tower',
    x: -34,
    z: 17,
    width: 7.2,
    depth: 7.0,
    height: 22.0,
  },
  {
    id: 'tower_citigroup',
    name: 'City National Plaza',
    kind: 'setback_tower',
    x: -18,
    z: -37,
    width: 7.8,
    depth: 7.2,
    height: 21.2,
  },
  {
    id: 'tower_ey',
    name: 'EY Plaza',
    kind: 'setback_tower',
    x: -2,
    z: -1,
    width: 7.4,
    depth: 7.4,
    height: 20.0,
  },
  {
    id: 'tower_wells',
    name: 'Wells Fargo Center',
    kind: 'setback_tower',
    x: -2,
    z: -56,
    width: 8.0,
    depth: 7.0,
    height: 22.5,
  },
  {
    id: 'tower_kpmg',
    name: 'KPMG Tower',
    kind: 'setback_tower',
    x: 14,
    z: -1,
    width: 7.2,
    depth: 7.0,
    height: 18.2,
  },
  {
    id: 'tower_hill',
    name: 'Hill Street Tower',
    kind: 'setback_tower',
    x: 30,
    z: -19,
    width: 7.0,
    depth: 7.4,
    height: 17.5,
  },
  {
    id: 'tower_north',
    name: 'Bunker Hill North',
    kind: 'setback_tower',
    x: -18,
    z: -56,
    width: 7.4,
    depth: 7.2,
    height: 19.0,
  },
  {
    id: 'tower_west_1',
    name: 'Figueroa Tower',
    kind: 'setback_tower',
    x: -34,
    z: -19,
    width: 7.0,
    depth: 7.0,
    height: 18.8,
  },
  {
    id: 'tower_east_1',
    name: 'Grand East',
    kind: 'setback_tower',
    x: 14,
    z: 17,
    width: 7.0,
    depth: 6.8,
    height: 16.5,
  },
  {
    id: 'tower_east_2',
    name: 'Broadway Plaza',
    kind: 'setback_tower',
    x: 30,
    z: -37,
    width: 6.8,
    depth: 6.8,
    height: 15.8,
  },
  // 补齐 DTLA 中密外环塔楼（贴合实景图中央密集岛状高楼集群）
  {
    id: 'tower_south_1',
    name: 'Hope & 8th',
    kind: 'setback_tower',
    x: -18,
    z: 28,
    width: 6.4,
    depth: 6.0,
    height: 14.5,
  },
  {
    id: 'tower_south_2',
    name: 'Grand Hope',
    kind: 'setback_tower',
    x: -2,
    z: 26,
    width: 6.6,
    depth: 6.2,
    height: 13.8,
  },
  {
    id: 'tower_south_3',
    name: 'Flower Lofts',
    kind: 'setback_tower',
    x: -34,
    z: 28,
    width: 6.2,
    depth: 5.8,
    height: 12.8,
  },
  {
    id: 'tower_north_2',
    name: 'Bunker East',
    kind: 'setback_tower',
    x: 14,
    z: -56,
    width: 7.2,
    depth: 6.8,
    height: 16.4,
  },
  {
    id: 'tower_north_3',
    name: 'Bunker West',
    kind: 'setback_tower',
    x: -34,
    z: -37,
    width: 6.8,
    depth: 6.8,
    height: 15.6,
  },
  {
    id: 'tower_east_3',
    name: 'Spring Tower',
    kind: 'setback_tower',
    x: 30,
    z: -1,
    width: 6.8,
    depth: 6.6,
    height: 14.8,
  },
];

const { nodes, edges } = buildNodesAndEdges();

export const LOS_ANGELES_CONFIG: CityConfig = {
  id: 'la',
  name: '洛杉矶',
  subtitle: 'Downtown LA · Bunker Hill',
  worldWidth: 640,
  worldDepth: 760,
  // 更陡峭的满屏俯瞰机位：去掉顶部多余天空/黑山浪费，整屏从底到顶全是洛杉矶街区，
  // 闪电可以从最底部一路穿越 DTLA 高楼群直冲到屏幕最顶端
  cameraPos: [0, 146, 174],
  cameraTarget: [0, 0, -58],
  cameraFov: 44,
  nodes,
  edges,
  landmarks: LA_LANDMARKS,
  blocks: buildCityBlocks(),
  // 101 / 110 弧形高速立交桥（沿 Downtown 外缘平滑绕过，building generator 会自动避让）
  freewayCurves: [
    {
      width: 5.8,
      points: [
        [-210, 4.2, -32],
        [-130, 4.5, -16],
        [-68, 4.6, 8],
        [-44, 4.2, 34],
        [-8, 4.1, 46],
        [34, 4.2, 48],
        [82, 4.4, 40],
        [142, 4.0, 22],
        [215, 3.6, 4],
      ],
    },
    {
      width: 4.8,
      points: [
        [-195, 3.2, -138],
        [-115, 3.6, -104],
        [-42, 3.5, -80],
        [24, 3.4, -74],
        [95, 3.2, -62],
        [185, 2.8, -36],
      ],
    },
  ],
  heroFallbackRoute: [
    'grand_s11',
    'grand_s10',
    'grand_s9',
    'olive_s9',
    'olive_s8',
    'olive_s7',
    'grand_s7',
    'grand_s6',
    'grand_s5',
    'hill_s5',
    'hill_s4',
    'hill_s3',
    'grand_s3',
    'grand_s2',
    'grand_s1',
    'olive_s1',
    'olive_fwy',
    'olive_far1',
    'grand_far1',
    'grand_far2',
    'grand_far3',
  ],
  recommendedRoutes: [
    {
      id: 'la_landmarks',
      name: '地标穿心',
      desc: '贴脸穿过 Wilshire Grand 与 U.S. Bank Tower 峡谷',
      nodeIds: [
        'grand_s11', 'grand_s10', 'flower_s10', 'flower_s9', 'flower_s8',
        'flower_s7', 'grand_s7', 'grand_s6', 'olive_s6', 'olive_s5',
        'olive_s4', 'grand_s4', 'grand_s3', 'hill_s3', 'hill_s2',
        'olive_s2', 'olive_s1', 'grand_s1', 'grand_fwy', 'grand_far1',
        'grand_far2', 'grand_far3',
      ],
    },
    {
      id: 'la_zigzag',
      name: '极限蛇形',
      desc: '横跨全部 6 条主干道的满幅度 S 弯',
      nodeIds: [
        'fig_s11', 'flower_s11', 'grand_s11', 'olive_s11', 'hill_s11', 'broad_s11',
        'broad_s10', 'hill_s10', 'olive_s10', 'grand_s10', 'flower_s10', 'fig_s10',
        'fig_s9', 'flower_s9', 'grand_s9', 'olive_s9', 'hill_s9', 'hill_s8',
        'olive_s8', 'grand_s8', 'flower_s8', 'fig_s8', 'fig_s7', 'flower_s7',
        'grand_s7', 'olive_s7', 'hill_s7', 'broad_s7', 'broad_s6', 'hill_s6',
        'olive_s6', 'grand_s6', 'flower_s6', 'fig_s6', 'fig_s5', 'flower_s5',
        'grand_s5', 'olive_s5', 'olive_s4', 'grand_s4', 'flower_s4', 'flower_s3',
        'grand_s3', 'olive_s3', 'hill_s3', 'hill_s2', 'olive_s2', 'grand_s2',
        'flower_s2', 'flower_s1', 'grand_s1', 'olive_s1', 'olive_fwy', 'grand_fwy',
        'flower_fwy', 'flower_far1', 'grand_far1', 'olive_far1', 'olive_far2',
        'grand_far2', 'grand_far3',
      ],
    },
    {
      id: 'la_freeway',
      name: '双桥夜驰',
      desc: '斜穿前后两座高速立交，视差层次最强',
      nodeIds: [
        'broad_s11', 'broad_s10', 'broad_s9', 'hill_s9', 'olive_s9',
        'olive_s8', 'olive_s7', 'grand_s7', 'flower_s7', 'flower_s6',
        'grand_s6', 'olive_s6', 'hill_s6', 'hill_s5', 'hill_s4',
        'olive_s4', 'grand_s4', 'flower_s4', 'fig_s4', 'fig_s3',
        'fig_s2', 'flower_s2', 'grand_s2', 'olive_s2', 'hill_s2',
        'hill_s1', 'hill_fwy', 'olive_fwy', 'olive_far1', 'grand_far1',
        'grand_far2', 'grand_far3',
      ],
    },
    {
      id: 'la_axis',
      name: '闪电中轴',
      desc: '沿 Grand 大道直线爆冲贯穿整座洛杉矶',
      nodeIds: [
        'grand_s11', 'grand_s10', 'grand_s9', 'grand_s8', 'grand_s7',
        'grand_s6', 'grand_s5', 'grand_s4', 'grand_s3', 'grand_s2',
        'grand_s1', 'grand_fwy', 'grand_far1', 'grand_far2', 'grand_far3',
      ],
    },
  ],
};
