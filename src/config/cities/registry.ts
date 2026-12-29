import type { CityConfig } from '../types';
import { LOS_ANGELES_CONFIG } from './la';

export interface CityManifestEntry {
  id: string;
  name: string;
  subtitle: string;
  region: 'cn' | 'intl';
  glbUrl: string;
  configUrl: string;
  /** 若存在内置程序化回退配置，则没有 .glb 时也能直接运行 */
  builtinConfig?: CityConfig;
  ready: boolean;
}

/**
 * 国内超一线/一线/核心新一线 + 国际著名城市热插拔注册表
 * 只需把另一台 Blender 设备导出的 `<id>.glb` + `<id>.json` 放入 `public/models/`，
 * 引擎即可自动识别 roads / freeways / buildings / landmarks / water 并热切换！
 */
export const CITY_REGISTRY: CityManifestEntry[] = [
  // === 当前默认可用 ===
  {
    id: 'la',
    name: '洛杉矶',
    subtitle: 'Downtown LA · Bunker Hill',
    region: 'intl',
    glbUrl: './models/la.glb',
    configUrl: './models/la.json',
    builtinConfig: LOS_ANGELES_CONFIG,
    ready: true,
  },

  // === 国内超一线 / 一线城市 ===
  {
    id: 'shanghai',
    name: '上海',
    subtitle: '陆家嘴 · 外滩',
    region: 'cn',
    glbUrl: './models/shanghai.glb',
    configUrl: './models/shanghai.json',
    ready: false,
  },
  {
    id: 'beijing',
    name: '北京',
    subtitle: '国贸 CBD · 长安街',
    region: 'cn',
    glbUrl: './models/beijing.glb',
    configUrl: './models/beijing.json',
    ready: false,
  },
  {
    id: 'guangzhou',
    name: '广州',
    subtitle: '珠江新城 · 广州塔',
    region: 'cn',
    glbUrl: './models/guangzhou.glb',
    configUrl: './models/guangzhou.json',
    ready: false,
  },
  {
    id: 'shenzhen',
    name: '深圳',
    subtitle: '平安金融中心 · 人才公园',
    region: 'cn',
    glbUrl: './models/shenzhen.glb',
    configUrl: './models/shenzhen.json',
    ready: false,
  },
  {
    id: 'hongkong',
    name: '香港',
    subtitle: '维多利亚港 · 中环',
    region: 'cn',
    glbUrl: './models/hongkong.glb',
    configUrl: './models/hongkong.json',
    ready: false,
  },

  // === 国内核心新一线 / 高识别度城市 ===
  {
    id: 'chongqing',
    name: '重庆',
    subtitle: '渝中半岛 · 来福士',
    region: 'cn',
    glbUrl: './models/chongqing.glb',
    configUrl: './models/chongqing.json',
    ready: false,
  },
  {
    id: 'chengdu',
    name: '成都',
    subtitle: '金融城双塔 · 天府广场',
    region: 'cn',
    glbUrl: './models/chengdu.glb',
    configUrl: './models/chengdu.json',
    ready: false,
  },
  {
    id: 'hangzhou',
    name: '杭州',
    subtitle: '钱江新城 · 大莲花',
    region: 'cn',
    glbUrl: './models/hangzhou.glb',
    configUrl: './models/hangzhou.json',
    ready: false,
  },
  {
    id: 'wuhan',
    name: '武汉',
    subtitle: '长江大桥 · 黄鹤楼',
    region: 'cn',
    glbUrl: './models/wuhan.glb',
    configUrl: './models/wuhan.json',
    ready: false,
  },
  {
    id: 'nanjing',
    name: '南京',
    subtitle: '新街口 · 紫峰大厦',
    region: 'cn',
    glbUrl: './models/nanjing.glb',
    configUrl: './models/nanjing.json',
    ready: false,
  },
  {
    id: 'xian',
    name: '西安',
    subtitle: '钟楼 · 大雁塔',
    region: 'cn',
    glbUrl: './models/xian.glb',
    configUrl: './models/xian.json',
    ready: false,
  },
  {
    id: 'tianjin',
    name: '天津',
    subtitle: '海河 · 天津之眼',
    region: 'cn',
    glbUrl: './models/tianjin.glb',
    configUrl: './models/tianjin.json',
    ready: false,
  },
  {
    id: 'suzhou',
    name: '苏州',
    subtitle: '金鸡湖 · 东方之门',
    region: 'cn',
    glbUrl: './models/suzhou.glb',
    configUrl: './models/suzhou.json',
    ready: false,
  },
  {
    id: 'changsha',
    name: '长沙',
    subtitle: '湘江 · 橘子洲',
    region: 'cn',
    glbUrl: './models/changsha.glb',
    configUrl: './models/changsha.json',
    ready: false,
  },

  // === 国际著名城市 ===
  {
    id: 'newyork',
    name: '纽约',
    subtitle: '曼哈顿中城 · 下城',
    region: 'intl',
    glbUrl: './models/newyork.glb',
    configUrl: './models/newyork.json',
    ready: false,
  },
  {
    id: 'tokyo',
    name: '东京',
    subtitle: '新宿 · 首都高',
    region: 'intl',
    glbUrl: './models/tokyo.glb',
    configUrl: './models/tokyo.json',
    ready: false,
  },
  {
    id: 'london',
    name: '伦敦',
    subtitle: '金融城 · 泰晤士河',
    region: 'intl',
    glbUrl: './models/london.glb',
    configUrl: './models/london.json',
    ready: false,
  },
];
