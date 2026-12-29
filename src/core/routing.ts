import * as THREE from 'three';
import type { CityConfig, RoadNode } from '../config/types';

export interface SampledPath {
  nodeIds: string[];
  points: THREE.Vector3[];
  cumLengths: number[];
  totalLength: number;
  turnIntensity: number[]; // 0~1 每个采样点附近的转弯急剧程度，用于甩出火星
}

export function buildAdjacency(city: CityConfig): Map<string, string[]> {
  const adj = new Map<string, string[]>();
  for (const n of city.nodes) adj.set(n.id, []);
  for (const e of city.edges) {
    adj.get(e.from)?.push(e.to);
    adj.get(e.to)?.push(e.from);
  }
  return adj;
}

export function findNearestNode(
  city: CityConfig,
  x: number,
  z: number,
  maxDist = Infinity,
): RoadNode | null {
  let best: RoadNode | null = null;
  let bestD = maxDist;
  for (const n of city.nodes) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

/**
 * A* 寻路：任意两路口之间算出合法街道路径。
 * 传入 jitter > 0 可为“换一条”提供带随机权重的不同合法路线。
 */
export function findPathBetweenNodes(
  city: CityConfig,
  startId: string,
  endId: string,
  jitter = 0,
): string[] | null {
  if (startId === endId) return [startId];
  const nodeMap = new Map(city.nodes.map((n) => [n.id, n]));
  const start = nodeMap.get(startId);
  const goal = nodeMap.get(endId);
  if (!start || !goal) return null;

  const adj = buildAdjacency(city);
  const open = new Set<string>([startId]);
  const cameFrom = new Map<string, string>();
  const gScore = new Map<string, number>([[startId, 0]]);
  const fScore = new Map<string, number>([
    [startId, Math.hypot(goal.x - start.x, goal.z - start.z)],
  ]);

  while (open.size > 0) {
    let current = '';
    let bestF = Infinity;
    for (const id of open) {
      const f = fScore.get(id) ?? Infinity;
      if (f < bestF) {
        bestF = f;
        current = id;
      }
    }
    if (current === endId) {
      const path: string[] = [current];
      while (cameFrom.has(current)) {
        current = cameFrom.get(current)!;
        path.push(current);
      }
      return path.reverse();
    }
    open.delete(current);
    const curNode = nodeMap.get(current)!;
    const curG = gScore.get(current) ?? Infinity;

    for (const nextId of adj.get(current) ?? []) {
      const nextNode = nodeMap.get(nextId)!;
      const dist = Math.hypot(nextNode.x - curNode.x, nextNode.z - curNode.z);
      const weight = jitter > 0 ? dist * (1 + Math.random() * jitter) : dist;
      const tentativeG = curG + weight;
      if (tentativeG < (gScore.get(nextId) ?? Infinity)) {
        cameFrom.set(nextId, current);
        gScore.set(nextId, tentativeG);
        fScore.set(nextId, tentativeG + Math.hypot(goal.x - nextNode.x, goal.z - nextNode.z));
        open.add(nextId);
      }
    }
  }
  return null;
}

/**
 * 在道路图上随机抽取一条从底部入口到顶部出口的“电影感穿越路线”：
 * - 支持一键起终点全随机
 * - 偏好向北（-Z）推进，允许横切街区穿过 CBD 高楼峡谷（触发真实 Z-Buffer 遮挡）
 * - 自动排除死胡同和原地折返
 */
export function pickRandomHeroRoute(city: CityConfig): string[] {
  const nodeMap = new Map(city.nodes.map((n) => [n.id, n]));
  const adj = new Map<string, string[]>();
  for (const n of city.nodes) adj.set(n.id, []);
  for (const e of city.edges) {
    adj.get(e.from)?.push(e.to);
    adj.get(e.to)?.push(e.from);
  }

  const entries = city.nodes.filter((n) => n.kind === 'entry');
  const exits = new Set(city.nodes.filter((n) => n.kind === 'exit').map((n) => n.id));

  for (let attempt = 0; attempt < 40; attempt++) {
    const start = entries[Math.floor(Math.random() * entries.length)];
    const route: string[] = [start.id];
    const visited = new Set<string>([start.id]);
    let current: RoadNode = start;
    let turns = 0;
    let straightStreak = 0;
    let sweepDir = start.x < 0 ? 1 : -1; // 当前横向蛇形穿梭趋势方向（+1 向右，-1 向左）
    let prevDir: { dx: number; dz: number } | null = null;
    let passedCbd = false;
    let minX = start.x;
    let maxX = start.x;

    for (let step = 0; step < 52; step++) {
      if (exits.has(current.id)) break;
      const neighbors = (adj.get(current.id) ?? [])
        .filter((id) => !visited.has(id))
        .map((id) => nodeMap.get(id)!)
        .filter((n) => n.z <= current.z + 0.5); // 整体向远方推进，不倒退

      if (!neighbors.length) break;

      // 强化横向左右穿梭：每走 1~2 段纵向就引导横跨 2~4 条大道，形成 S 形大跨度穿城路线
      const weighted = neighbors.map((next) => {
        const dx = Math.sign(next.x - current.x);
        const dz = Math.sign(next.z - current.z);
        let w = dz < 0 ? 1.0 : 2.35; // 明显提高横向选路权重
        if (dx !== 0 && dx === sweepDir) w *= 1.9; // 顺着当前 S 弯横向趋势拉长跨度
        if (prevDir && prevDir.dx === dx && prevDir.dz === dz) {
          // 防止走太久直线（尤其是上方开阔街区）
          w *= dz < 0 && straightStreak >= 1 ? 0.36 : 0.78;
        }
        if (prevDir && (prevDir.dx !== dx || prevDir.dz !== dz)) {
          w *= 1.35;
        }
        if (next.x >= -26 && next.x <= 22 && next.z >= -66 && next.z <= 14) {
          w *= 1.25;
        }
        return { next, w, dx, dz };
      });

      const sum = weighted.reduce((acc, it) => acc + it.w, 0);
      let r = Math.random() * sum;
      let picked = weighted[0];
      for (const it of weighted) {
        r -= it.w;
        if (r <= 0) {
          picked = it;
          break;
        }
      }

      if (prevDir && (prevDir.dx !== picked.dx || prevDir.dz !== picked.dz)) {
        turns++;
        straightStreak = 0;
      } else {
        straightStreak++;
      }
      prevDir = { dx: picked.dx, dz: picked.dz };
      current = picked.next;
      route.push(current.id);
      visited.add(current.id);
      minX = Math.min(minX, current.x);
      maxX = Math.max(maxX, current.x);

      // 抵达边缘时翻转横向穿梭趋势，自然形成左右来回 S 弯
      if (current.x >= 36) sweepDir = -1;
      else if (current.x <= -40) sweepDir = 1;
      else if (picked.dz < 0 && turns % 3 === 2) sweepDir = -sweepDir;

      if (current.x >= -22 && current.x <= 18 && current.z >= -48 && current.z <= 6) {
        passedCbd = true;
      }
    }

    const horizontalSpan = maxX - minX;
    if (
      exits.has(current.id) &&
      turns >= 7 &&
      horizontalSpan >= 44 &&
      (passedCbd || attempt > 24)
    ) {
      return route;
    }
  }

  return city.heroFallbackRoute;
}

/**
 * 将节点序列转换为平滑圆角（受限圆角半径避免切进楼角）并做等弧长重采样
 */
export function buildSampledPath(city: CityConfig, nodeIds: string[], yOffset = 0.25): SampledPath {
  const nodeMap = new Map(city.nodes.map((n) => [n.id, n]));
  const raw = nodeIds.map((id) => nodeMap.get(id)!).filter(Boolean);
  const rounded: THREE.Vector3[] = [];
  const cornerRadius = 2.0; // 严格小于半路宽，确保过弯贴街不穿墙

  for (let i = 0; i < raw.length; i++) {
    const p = new THREE.Vector3(raw[i].x, yOffset, raw[i].z);
    if (i === 0 || i === raw.length - 1) {
      rounded.push(p);
      continue;
    }
    const prev = new THREE.Vector3(raw[i - 1].x, yOffset, raw[i - 1].z);
    const next = new THREE.Vector3(raw[i + 1].x, yOffset, raw[i + 1].z);
    const v1 = prev.clone().sub(p);
    const v2 = next.clone().sub(p);
    const l1 = v1.length();
    const l2 = v2.length();
    v1.normalize();
    v2.normalize();
    const dot = v1.dot(v2);

    // 直线不倒角
    if (dot < -0.96) {
      rounded.push(p);
      continue;
    }

    const r = Math.min(cornerRadius, l1 * 0.35, l2 * 0.35);
    const pA = p.clone().addScaledVector(v1, r);
    const pB = p.clone().addScaledVector(v2, r);
    const segs = 6;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const omt = 1 - t;
      const q = new THREE.Vector3()
        .addScaledVector(pA, omt * omt)
        .addScaledVector(p, 2 * omt * t)
        .addScaledVector(pB, t * t);
      rounded.push(q);
    }
  }

  // 弧长采样
  const cumLengths: number[] = [0];
  let total = 0;
  for (let i = 1; i < rounded.length; i++) {
    total += rounded[i].distanceTo(rounded[i - 1]);
    cumLengths.push(total);
  }

  // 计算每点转角曲率
  const turnIntensity: number[] = new Array(rounded.length).fill(0);
  for (let i = 1; i < rounded.length - 1; i++) {
    const d1 = rounded[i].clone().sub(rounded[i - 1]).normalize();
    const d2 = rounded[i + 1].clone().sub(rounded[i]).normalize();
    const angle = Math.acos(THREE.MathUtils.clamp(d1.dot(d2), -1, 1));
    turnIntensity[i] = THREE.MathUtils.clamp(angle / 0.45, 0, 1);
  }

  return { nodeIds, points: rounded, cumLengths, totalLength: total, turnIntensity };
}

export interface RouteStats {
  turns: number;
  horizontalSpan: number;
  passedCbd: boolean;
  title: string;
}

/**
 * 分析路线特征并给出有趣、适合截屏分享的路线称号
 */
export function analyzeRoute(city: CityConfig, nodeIds: string[]): RouteStats {
  const nodeMap = new Map(city.nodes.map((n) => [n.id, n]));
  const pts = nodeIds.map((id) => nodeMap.get(id)).filter((n): n is RoadNode => Boolean(n));
  let turns = 0;
  let prevDir: { dx: number; dz: number } | null = null;
  let minX = Infinity;
  let maxX = -Infinity;
  let passedCbd = false;

  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    if (p.x >= -24 && p.x <= 20 && p.z >= -52 && p.z <= 12) passedCbd = true;
    if (i > 0) {
      const dx = Math.sign(p.x - pts[i - 1].x);
      const dz = Math.sign(p.z - pts[i - 1].z);
      if (prevDir && (prevDir.dx !== dx || prevDir.dz !== dz)) turns++;
      prevDir = { dx, dz };
    }
  }
  const horizontalSpan = pts.length ? maxX - minX : 0;

  let title = '疾速穿城';
  if (turns >= 10 && horizontalSpan >= 52) title = '极限蛇形';
  else if (turns >= 7 && passedCbd) title = '峡谷折返';
  else if (turns >= 5) title = '横穿全城';
  else if (passedCbd && turns <= 3) title = '直穿心脏';
  else if (pts.length <= 6) title = '短距冲刺';

  return { turns, horizontalSpan, passedCbd, title };
}

export function samplePointOnPath(
  path: SampledPath,
  distance: number,
): { pos: THREE.Vector3; tangent: THREE.Vector3; turn: number } {
  const d = THREE.MathUtils.clamp(distance, 0, path.totalLength);
  const { points, cumLengths, turnIntensity } = path;
  let lo = 0;
  let hi = cumLengths.length - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (cumLengths[mid] <= d) lo = mid;
    else hi = mid;
  }
  const segLen = Math.max(1e-5, cumLengths[hi] - cumLengths[lo]);
  const t = (d - cumLengths[lo]) / segLen;
  const pos = points[lo].clone().lerp(points[hi], t);
  const tangent = points[hi].clone().sub(points[lo]).normalize();
  const turn = THREE.MathUtils.lerp(turnIntensity[lo], turnIntensity[hi], t);
  return { pos, tangent, turn };
}
