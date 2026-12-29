export type TimeOfDay = 'day' | 'night';
export type WeatherMode = 'clear' | 'rain' | 'fog' | 'snow';
export type SuitId = 'gold' | 'cyan' | 'crimson' | 'violet';
export type HudHostProfile = 'douyin_feed' | 'standalone';

export interface SuitConfig {
  id: SuitId;
  label: string;
  swatch: string;
  coreColor: number;
  midColor: number;
  tailColor: number;
  arcColor: number;
  lightColor: number;
  sparkColor: number;
  ghostColor: number;
  trailSeconds: number;
  arcIntensity: number;
  lightIntensity: number;
}

export interface Vec2 {
  x: number;
  z: number;
}

export interface RoadNode {
  id: string;
  x: number;
  z: number;
  kind: 'entry' | 'intersection' | 'exit' | 'bridge';
}

export interface RoadEdge {
  from: string;
  to: string;
  width: number;
  elevation?: number;
  tier: 'arterial' | 'street' | 'freeway';
}

export interface LandmarkSpec {
  id: string;
  name: string;
  kind:
    | 'wilshire_grand'
    | 'us_bank'
    | 'aon_center'
    | 'gas_company'
    | 'fig_at_wilshire'
    | 'ca_plaza'
    | 'bofa_plaza'
    | 'setback_tower';
  x: number;
  z: number;
  width: number;
  depth: number;
  height: number;
  rotationY?: number;
  accentHex?: string;
}

export interface CityBlockSpec {
  x: number;
  z: number;
  width: number;
  depth: number;
  zone: 'cbd' | 'warehouse' | 'midtown' | 'residential';
}

export interface RecommendedRoute {
  id: string;
  name: string;
  desc: string;
  nodeIds: string[];
}

export interface CityConfig {
  id: string;
  name: string;
  subtitle: string;
  worldWidth: number;
  worldDepth: number;
  cameraPos: [number, number, number];
  cameraTarget: [number, number, number];
  cameraFov: number;
  nodes: RoadNode[];
  edges: RoadEdge[];
  landmarks: LandmarkSpec[];
  blocks: CityBlockSpec[];
  freewayCurves: Array<{
    points: Array<[number, number, number]>;
    width: number;
  }>;
  heroFallbackRoute: string[];
  recommendedRoutes?: RecommendedRoute[];
}
