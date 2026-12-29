import type { CityConfig, RoadNode } from '../config/types';
import { buildAdjacency, findNearestNode, findPathBetweenNodes } from '../core/routing';

export interface RoutePlannerCallbacks {
  onLaunch: (nodeIds: string[]) => void;
  getAccentHex: () => string;
}

/**
 * 第二幕核心交互：缩略俯视地图 + 点选起终点（A* 自动算路 / 换一条） + 沿街手绘吸附（含指尖放大镜）
 * 完全基于 CityConfig 路网图，未来切换任何 Blender .glb 城市均可直接复用。
 */
export class RoutePlannerModal {
  private dialog: HTMLDialogElement;
  private mapCanvas: HTMLCanvasElement;
  private mapCtx: CanvasRenderingContext2D;
  private loupeCanvas: HTMLCanvasElement;
  private loupeCtx: CanvasRenderingContext2D;
  private stepEl: HTMLElement;
  private btnBolt: HTMLButtonElement;
  private btnAlt: HTMLButtonElement;
  private btnUndo: HTMLButtonElement;
  private btnClear: HTMLButtonElement;
  private btnModeRec: HTMLButtonElement;
  private btnModeTap: HTMLButtonElement;
  private btnModeDraw: HTMLButtonElement;
  private recsEl: HTMLElement;

  private city: CityConfig;
  private nodeMap: Map<string, RoadNode>;
  private adj: Map<string, string[]>;
  private callbacks: RoutePlannerCallbacks;

  private mode: 'rec' | 'tap' | 'draw' = 'rec';
  private selectedRecId: string | null = null;
  private route: string[] = [];
  private originId: string | null = null;
  private destId: string | null = null;
  private drawing = false;
  private charging = false;
  private pointerCss: { x: number; y: number } | null = null;
  private snapNode: RoadNode | null = null;

  // 地图投影范围（完整包住城市可跑道路）
  private bounds = { minX: -54, maxX: 50, minZ: -340, maxZ: 112 };

  constructor(city: CityConfig, callbacks: RoutePlannerCallbacks) {
    this.city = city;
    this.callbacks = callbacks;
    this.nodeMap = new Map(city.nodes.map((n) => [n.id, n]));
    this.adj = buildAdjacency(city);
    this.computeBounds();

    this.dialog = document.querySelector('#planner')!;
    this.mapCanvas = document.querySelector('#planner-map')!;
    this.mapCtx = this.mapCanvas.getContext('2d')!;
    this.loupeCanvas = document.querySelector('#planner-loupe')!;
    this.loupeCtx = this.loupeCanvas.getContext('2d')!;
    this.stepEl = document.querySelector('#planner-step')!;
    this.btnBolt = document.querySelector('#planner-bolt')!;
    this.btnAlt = document.querySelector('#planner-alt')!;
    this.btnUndo = document.querySelector('#planner-undo')!;
    this.btnClear = document.querySelector('#planner-clear')!;
    this.btnModeRec = document.querySelector('#planner-mode-rec')!;
    this.btnModeTap = document.querySelector('#planner-mode-tap')!;
    this.btnModeDraw = document.querySelector('#planner-mode-draw')!;
    this.recsEl = document.querySelector('#planner-recs')!;

    this.bindEvents();
  }

  private computeBounds(): void {
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const n of this.city.nodes) {
      minX = Math.min(minX, n.x);
      maxX = Math.max(maxX, n.x);
      minZ = Math.min(minZ, n.z);
      maxZ = Math.max(maxZ, n.z);
    }
    const padX = 14;
    const padZ = 18;
    this.bounds = {
      minX: minX - padX,
      maxX: maxX + padX,
      minZ: minZ - padZ,
      maxZ: maxZ + padZ,
    };
  }

  private bindEvents(): void {
    document.querySelector('#planner-close')!.addEventListener('click', () => {
      if (!this.charging) this.dialog.close();
    });

    this.dialog.addEventListener('cancel', (e) => {
      if (this.charging) e.preventDefault();
    });

    this.btnModeRec.addEventListener('click', () => this.setMode('rec'));
    this.btnModeTap.addEventListener('click', () => this.setMode('tap'));
    this.btnModeDraw.addEventListener('click', () => this.setMode('draw'));

    this.btnAlt.addEventListener('click', () => {
      if (!this.originId || !this.destId) return;
      const alt = findPathBetweenNodes(this.city, this.originId, this.destId, 1.85);
      if (alt && alt.length >= 2) {
        this.route = alt;
        this.render();
      }
    });

    this.btnUndo.addEventListener('click', () => {
      if (this.route.length > 1) {
        this.route.pop();
        if (this.mode === 'draw') {
          this.originId = this.route[0] ?? null;
          this.destId = this.route.length >= 2 ? this.route[this.route.length - 1] : null;
        }
      } else {
        this.reset();
      }
      this.render();
    });

    this.btnClear.addEventListener('click', () => {
      this.reset();
      this.render();
    });

    this.btnBolt.addEventListener('click', () => {
      if (this.charging || this.route.length < 2) return;
      this.charging = true;
      this.btnBolt.disabled = true;
      this.btnBolt.classList.add('charging');
      const launchRoute = [...this.route];
      window.setTimeout(() => {
        this.dialog.close();
        this.charging = false;
        this.btnBolt.classList.remove('charging');
        this.callbacks.onLaunch(launchRoute);
      }, 240);
    });

    // 统一 pointer 事件：点选与手绘（含指尖上方放大镜）
    this.mapCanvas.addEventListener('pointerdown', (e) => this.handlePointerDown(e));
    this.mapCanvas.addEventListener('pointermove', (e) => this.handlePointerMove(e));
    const endDraw = () => this.handlePointerUp();
    this.mapCanvas.addEventListener('pointerup', endDraw);
    this.mapCanvas.addEventListener('pointercancel', endDraw);
    this.mapCanvas.addEventListener('pointerleave', endDraw);
  }

  public setCity(city: CityConfig): void {
    this.city = city;
    this.nodeMap = new Map(city.nodes.map((n) => [n.id, n]));
    this.adj = buildAdjacency(city);
    this.computeBounds();
    this.reset();
    if (this.dialog.open) this.render();
  }

  public open(currentRoute?: string[]): void {
    this.charging = false;
    this.btnBolt.classList.remove('charging');
    this.drawing = false;
    this.pointerCss = null;
    this.snapNode = null;
    this.renderRecommendedChips();

    const recs = this.city.recommendedRoutes ?? [];
    if (this.mode === 'rec' && recs.length > 0) {
      this.selectRecommended(recs[0].id, false);
    } else if (currentRoute && currentRoute.length >= 2) {
      this.route = [...currentRoute];
      this.originId = currentRoute[0];
      this.destId = currentRoute[currentRoute.length - 1];
    } else {
      this.reset();
    }
    this.dialog.showModal();
    this.resizeCanvas();
    this.render();
  }

  private renderRecommendedChips(): void {
    const recs = this.city.recommendedRoutes ?? [];
    this.recsEl.replaceChildren();
    this.recsEl.hidden = this.mode !== 'rec' || recs.length === 0;
    for (const rec of recs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rec-chip';
      btn.classList.toggle('active', rec.id === this.selectedRecId);
      btn.textContent = rec.name;
      btn.addEventListener('click', () => this.selectRecommended(rec.id, true));
      this.recsEl.append(btn);
    }
  }

  private selectRecommended(id: string, shouldRender: boolean): void {
    const rec = (this.city.recommendedRoutes ?? []).find((r) => r.id === id);
    if (!rec) return;
    this.selectedRecId = rec.id;
    this.route = [...rec.nodeIds];
    this.originId = this.route[0] ?? null;
    this.destId = this.route.length >= 2 ? this.route[this.route.length - 1] : null;
    this.recsEl.querySelectorAll<HTMLButtonElement>('.rec-chip').forEach((el, idx) => {
      const item = (this.city.recommendedRoutes ?? [])[idx];
      el.classList.toggle('active', item?.id === id);
    });
    if (shouldRender) this.render();
  }

  private setMode(next: 'rec' | 'tap' | 'draw'): void {
    this.mode = next;
    this.drawing = false;
    this.pointerCss = null;
    this.loupeCanvas.hidden = true;
    this.btnModeRec.classList.toggle('active', next === 'rec');
    this.btnModeTap.classList.toggle('active', next === 'tap');
    this.btnModeDraw.classList.toggle('active', next === 'draw');
    this.btnModeRec.setAttribute('aria-pressed', String(next === 'rec'));
    this.btnModeTap.setAttribute('aria-pressed', String(next === 'tap'));
    this.btnModeDraw.setAttribute('aria-pressed', String(next === 'draw'));
    this.renderRecommendedChips();
    if (next === 'rec') {
      const recs = this.city.recommendedRoutes ?? [];
      if (recs.length) {
        this.selectRecommended(this.selectedRecId ?? recs[0].id, false);
      }
    }
    this.render();
  }

  private reset(): void {
    this.route = [];
    this.originId = null;
    this.destId = null;
    this.snapNode = null;
    this.drawing = false;
    this.loupeCanvas.hidden = true;
  }

  private resizeCanvas(): void {
    const rect = this.mapCanvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.mapCanvas.width = Math.max(240, Math.round(rect.width * dpr));
    this.mapCanvas.height = Math.max(300, Math.round(rect.height * dpr));
    this.mapCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const lDpr = Math.min(window.devicePixelRatio || 1, 2);
    this.loupeCanvas.width = Math.round(104 * lDpr);
    this.loupeCanvas.height = Math.round(104 * lDpr);
    this.loupeCtx.setTransform(lDpr, 0, 0, lDpr, 0, 0);
  }

  private getMapTransform(): { sx: number; sy: number; ox: number; oy: number; w: number; h: number } {
    const w = this.mapCanvas.clientWidth || 300;
    const h = this.mapCanvas.clientHeight || 420;
    const bw = this.bounds.maxX - this.bounds.minX;
    const bh = this.bounds.maxZ - this.bounds.minZ;
    // 保持等比例缩放居中（不拉伸变形）
    const scale = Math.min((w - 16) / bw, (h - 16) / bh);
    const ox = (w - bw * scale) / 2 - this.bounds.minX * scale;
    const oy = (h - bh * scale) / 2 - this.bounds.minZ * scale;
    return { sx: scale, sy: scale, ox, oy, w, h };
  }

  private worldToMap(x: number, z: number): [number, number] {
    const t = this.getMapTransform();
    return [x * t.sx + t.ox, z * t.sy + t.oy];
  }

  private mapToWorld(mx: number, my: number): { x: number; z: number } {
    const t = this.getMapTransform();
    return { x: (mx - t.ox) / t.sx, z: (my - t.oy) / t.sy };
  }

  private handlePointerDown(e: PointerEvent): void {
    if (this.charging || this.mode === 'rec') return;
    const rect = this.mapCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const world = this.mapToWorld(mx, my);
    const nearest = findNearestNode(this.city, world.x, world.z, 22);
    if (!nearest) return;

    this.mapCanvas.setPointerCapture(e.pointerId);

    if (this.mode === 'tap') {
      if (!this.originId || (this.originId && this.destId)) {
        this.originId = nearest.id;
        this.destId = null;
        this.route = [nearest.id];
      } else if (nearest.id !== this.originId) {
        this.destId = nearest.id;
        const found = findPathBetweenNodes(this.city, this.originId, this.destId);
        this.route = found ?? [this.originId];
      }
      this.render();
      return;
    }

    // 手绘模式：从当前按下的路口开始（若已接近当前末尾则接着续画，否则新起笔）
    this.drawing = true;
    this.pointerCss = { x: mx, y: my };
    this.snapNode = nearest;
    const lastId = this.route[this.route.length - 1];
    if (!this.route.length || (lastId !== nearest.id && !this.adj.get(lastId)?.includes(nearest.id))) {
      this.route = [nearest.id];
      this.originId = nearest.id;
      this.destId = null;
    } else if (lastId !== nearest.id) {
      this.route.push(nearest.id);
      this.destId = nearest.id;
    }
    this.updateLoupePosition(mx, my);
    this.render();
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.mode !== 'draw' || !this.drawing || this.charging) return;
    const rect = this.mapCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const world = this.mapToWorld(mx, my);
    const nearest = findNearestNode(this.city, world.x, world.z, 26);

    this.pointerCss = { x: mx, y: my };
    if (nearest) {
      this.snapNode = nearest;
      const lastId = this.route[this.route.length - 1];
      if (nearest.id !== lastId) {
        // 允许回退一格撤销，也支持严格沿连通道路吸附延伸
        if (this.route.length >= 2 && this.route[this.route.length - 2] === nearest.id) {
          this.route.pop();
        } else if (this.adj.get(lastId)?.includes(nearest.id)) {
          this.route.push(nearest.id);
        } else {
          // 手指滑得快跳过一格时，自动用 A* 补齐合法连通中间路口（绝不穿楼）
          const bridge = findPathBetweenNodes(this.city, lastId, nearest.id);
          if (bridge && bridge.length <= 4) {
            for (let i = 1; i < bridge.length; i++) {
              this.route.push(bridge[i]);
            }
          }
        }
        this.originId = this.route[0] ?? null;
        this.destId = this.route.length >= 2 ? this.route[this.route.length - 1] : null;
      }
    }
    this.updateLoupePosition(mx, my);
    this.render();
  }

  private handlePointerUp(): void {
    if (!this.drawing) return;
    this.drawing = false;
    this.pointerCss = null;
    this.snapNode = null;
    this.loupeCanvas.hidden = true;
    this.render();
  }

  private updateLoupePosition(mx: number, my: number): void {
    const parentW = this.mapCanvas.clientWidth || 300;
    const left = Math.max(8, Math.min(parentW - 112, mx - 52));
    const top = Math.max(8, my - 120);
    this.loupeCanvas.style.left = `${left}px`;
    this.loupeCanvas.style.top = `${top}px`;
    this.loupeCanvas.hidden = false;
  }

  private drawScene(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    toXY: (x: number, z: number) => [number, number],
    accent: string,
    lineScale = 1,
  ): void {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0f1724';
    ctx.fillRect(0, 0, w, h);

    // 1. 高速弧线底纹
    ctx.strokeStyle = 'rgba(130, 150, 175, 0.34)';
    ctx.lineWidth = 3.2 * lineScale;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const fwy of this.city.freewayCurves) {
      ctx.beginPath();
      fwy.points.forEach(([x, , z], idx) => {
        const [px, py] = toXY(x, z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();
    }

    // 2. 地标建筑块轮廓（帮助用户瞬间定位 Wilshire Grand / U.S. Bank）
    for (const lm of this.city.landmarks) {
      const [x1, y1] = toXY(lm.x - lm.width / 2, lm.z - lm.depth / 2);
      const [x2, y2] = toXY(lm.x + lm.width / 2, lm.z + lm.depth / 2);
      const isHero = lm.id === 'us_bank' || lm.id === 'wilshire_grand';
      ctx.fillStyle = isHero ? 'rgba(98, 168, 224, 0.5)' : 'rgba(72, 108, 145, 0.32)';
      ctx.fillRect(x1, y1, Math.max(2, x2 - x1), Math.max(2, y2 - y1));
      if (isHero) {
        ctx.strokeStyle = 'rgba(170, 224, 255, 0.7)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x1, y1, Math.max(2, x2 - x1), Math.max(2, y2 - y1));
      }
    }

    // 3. 路网边
    for (const edge of this.city.edges) {
      const a = this.nodeMap.get(edge.from);
      const b = this.nodeMap.get(edge.to);
      if (!a || !b) continue;
      const [ax, ay] = toXY(a.x, a.z);
      const [bx, by] = toXY(b.x, b.z);
      ctx.strokeStyle =
        edge.tier === 'arterial' ? 'rgba(205, 220, 240, 0.42)' : 'rgba(145, 165, 190, 0.24)';
      ctx.lineWidth = (edge.tier === 'arterial' ? 2.2 : 1.2) * lineScale;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }

    // 4. 路口圆点
    for (const n of this.city.nodes) {
      const [px, py] = toXY(n.x, n.z);
      ctx.fillStyle =
        n.kind === 'entry' || n.kind === 'exit'
          ? 'rgba(255, 220, 128, 0.72)'
          : 'rgba(180, 200, 225, 0.34)';
      ctx.beginPath();
      ctx.arc(px, py, (n.kind === 'intersection' ? 2.0 : 2.8) * lineScale, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. 当前预览路线
    if (this.route.length >= 2) {
      ctx.save();
      ctx.strokeStyle = accent;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 7.5 * lineScale;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      this.route.forEach((id, idx) => {
        const n = this.nodeMap.get(id);
        if (!n) return;
        const [px, py] = toXY(n.x, n.z);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#fff9e6';
      ctx.lineWidth = 2.4 * lineScale;
      ctx.stroke();
      ctx.restore();
    }

    // 6. 吸附高亮环（手绘拖拽时显示）
    if (this.snapNode) {
      const [sx, sy] = toXY(this.snapNode.x, this.snapNode.z);
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1.6 * lineScale;
      ctx.beginPath();
      ctx.arc(sx, sy, 6.5 * lineScale, 0, Math.PI * 2);
      ctx.stroke();
    }

    // 7. 起点 / 终点图钉
    if (this.originId) {
      const n = this.nodeMap.get(this.originId);
      if (n) {
        const [px, py] = toXY(n.x, n.z);
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.arc(px, py, 5.2 * lineScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#111827';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    }
    if (this.destId && this.destId !== this.originId) {
      const n = this.nodeMap.get(this.destId);
      if (n) {
        const [px, py] = toXY(n.x, n.z);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(px, py, 5.0 * lineScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }
  }

  private render(): void {
    const t = this.getMapTransform();
    const accent = this.callbacks.getAccentHex();
    this.drawScene(this.mapCtx, t.w, t.h, (x, z) => this.worldToMap(x, z), accent, 1);

    // 渲染指尖上方局部放大镜
    if (this.drawing && this.pointerCss) {
      const focus = this.mapToWorld(this.pointerCss.x, this.pointerCss.y);
      const zoom = 2.35;
      const lSize = 104;
      const lScale = t.sx * zoom;
      this.drawScene(
        this.loupeCtx,
        lSize,
        lSize,
        (x, z) => [(x - focus.x) * lScale + lSize / 2, (z - focus.z) * lScale + lSize / 2],
        accent,
        1.15,
      );
    }

    // 状态文案与按钮启用状态
    const valid = this.route.length >= 2;
    this.btnBolt.disabled = !valid || this.charging;
    this.btnUndo.disabled = this.mode === 'rec' || this.route.length === 0;
    this.btnClear.disabled = this.mode === 'rec' || this.route.length === 0;
    this.btnAlt.disabled = !(this.originId && this.destId && this.mode === 'tap');

    if (this.mode === 'rec') {
      const rec = (this.city.recommendedRoutes ?? []).find((r) => r.id === this.selectedRecId);
      this.stepEl.textContent = rec ? `${rec.desc} · 轻触 ⚡ 出发` : '轻触 ⚡ 出发';
    } else if (this.mode === 'tap') {
      if (!this.originId) this.stepEl.textContent = '点任意路口设起点';
      else if (!this.destId) this.stepEl.textContent = '再点一个路口设终点';
      else this.stepEl.textContent = `已连通 ${this.route.length} 个路口 · 轻触 ⚡ 出发`;
    } else {
      if (!this.route.length) this.stepEl.textContent = '按住路口沿街道拖动绘制';
      else if (this.route.length < 2) this.stepEl.textContent = '继续拖动到下一个路口';
      else this.stepEl.textContent = `已手绘 ${this.route.length} 个路口 · 轻触 ⚡ 出发`;
    }
  }
}
