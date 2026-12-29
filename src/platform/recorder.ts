/**
 * 跨平台录屏与传播素材导出适配层（对齐 parcel-home 跨平台抽象风格）
 * - 抖音小游戏环境：自动调用 tt.getGameRecorderManager() + tt.shareAppMessage({ channel: 'video' })
 *   （含 Android 500ms 缓冲保护、空 videoPath 防降级校验）
 * - 浏览器 / 抖音小站 H5 环境：自动降级为生成高清定格战绩海报 PNG（带电影角标），100% 兼容移动端保存
 */

interface DouyinRecorder {
  start: (opts?: { duration?: number }) => void;
  stop: () => void;
  onStop: (cb: (res: { videoPath?: string }) => void) => void;
  onError?: (cb: (err: unknown) => void) => void;
}

interface DouyinTT {
  getGameRecorderManager?: () => DouyinRecorder;
  shareAppMessage?: (opts: {
    title: string;
    channel: 'video' | 'article';
    extra: {
      videoPath: string;
      videoTopics?: string[];
    };
    success?: () => void;
    fail?: (err: unknown) => void;
  }) => void;
}

function getTT(): DouyinTT | null {
  const w = window as unknown as { tt?: DouyinTT };
  return w.tt ?? null;
}

export interface ShareMeta {
  cityName: string;
  routeTitle: string;
  durationText: string;
  turns: number;
}

export class CrossPlatformRecorder {
  private ttRecorder: DouyinRecorder | null = null;
  private lastVideoPath = '';
  private lastStopAt = 0;
  private recording = false;
  private highlightCanvas: HTMLCanvasElement | null = null;
  private highlightCaptured = false;

  constructor() {
    const tt = getTT();
    if (tt?.getGameRecorderManager) {
      this.ttRecorder = tt.getGameRecorderManager();
      this.ttRecorder.onStop((res) => {
        this.recording = false;
        this.lastStopAt = Date.now();
        if (res?.videoPath) {
          this.lastVideoPath = res.videoPath;
        }
      });
      this.ttRecorder.onError?.(() => {
        this.recording = false;
        this.lastStopAt = Date.now();
      });
    }
  }

  public isDouyinNative(): boolean {
    return Boolean(this.ttRecorder && getTT()?.shareAppMessage);
  }

  public hasNativeVideo(): boolean {
    return Boolean(this.lastVideoPath);
  }

  /** 开始一趟录制（抖音小游戏原生录屏自动留 500ms Android 缓冲） */
  public startRunRecording(): void {
    this.highlightCaptured = false;
    if (!this.ttRecorder || this.recording) return;
    const elapsedSinceStop = Date.now() - this.lastStopAt;
    const begin = () => {
      try {
        this.lastVideoPath = '';
        this.recording = true;
        this.ttRecorder?.start({ duration: 30 });
      } catch {
        this.recording = false;
      }
    };
    if (this.lastStopAt > 0 && elapsedSinceStop < 500) {
      window.setTimeout(begin, 500 - elapsedSinceStop);
    } else {
      begin();
    }
  }

  /** 在穿越高潮帧（含角色、5 缕电弧与动态楼面受光）自动抓取高光定格用于海报合成 */
  public maybeCaptureHighlight(canvas: HTMLCanvasElement, progress: number): void {
    if (this.highlightCaptured || progress < 0.42 || progress > 0.58) return;
    if (!canvas.width || !canvas.height) return;
    try {
      if (!this.highlightCanvas) {
        this.highlightCanvas = document.createElement('canvas');
      }
      this.highlightCanvas.width = canvas.width;
      this.highlightCanvas.height = canvas.height;
      const ctx = this.highlightCanvas.getContext('2d');
      if (ctx) {
        ctx.drawImage(canvas, 0, 0);
        this.highlightCaptured = true;
      }
    } catch {
      // 忽略抓帧异常，导出时会回退当前画面
    }
  }

  /** 结束当前录制 */
  public stopRunRecording(): void {
    if (!this.ttRecorder || !this.recording) return;
    try {
      this.ttRecorder.stop();
    } catch {
      this.recording = false;
    }
  }

  /**
   * 必须在用户点击回调内同步触发：
   * - 抖音小游戏且已有有效 videoPath → 调起原生视频分享（带话题）
   * - 其余环境（H5 / 抖音小站 WebView）→ 合成高清战绩海报 PNG 并触发下载
   */
  public shareOrExportPoster(
    canvas: HTMLCanvasElement,
    meta: ShareMeta,
    onMessage: (msg: string) => void,
  ): void {
    const tt = getTT();
    if (tt?.shareAppMessage && this.lastVideoPath) {
      tt.shareAppMessage({
        title: `我在${meta.cityName}跑出了「${meta.routeTitle}」${meta.durationText}！`,
        channel: 'video',
        extra: {
          videoPath: this.lastVideoPath,
          videoTopics: ['城市穿越', meta.cityName, '闪电侠视角'],
        },
        success: () => onMessage('已调起抖音发布页'),
        fail: () => onMessage('视频分享未完成'),
      });
      return;
    }

    // H5 / WebView 降级：优先使用高光定格帧（含角色与闪电特效），无则回退当前画面
    try {
      const source =
        this.highlightCanvas && this.highlightCanvas.width > 0 ? this.highlightCanvas : canvas;
      const out = document.createElement('canvas');
      out.width = source.width;
      out.height = source.height;
      const ctx = out.getContext('2d');
      if (!ctx) {
        onMessage('当前环境不支持海报合成');
        return;
      }

      ctx.drawImage(source, 0, 0);

      // 底部电影感暗角渐变 + 战绩水印
      const barH = Math.max(96, Math.round(out.height * 0.14));
      const grad = ctx.createLinearGradient(0, out.height - barH, 0, out.height);
      grad.addColorStop(0, 'rgba(6, 10, 18, 0)');
      grad.addColorStop(1, 'rgba(6, 10, 18, 0.86)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, out.height - barH, out.width, barH);

      const padX = Math.round(out.width * 0.06);
      const baseY = out.height - Math.round(barH * 0.3);
      ctx.fillStyle = '#ffe28c';
      ctx.font = `700 ${Math.round(out.width * 0.048)}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(`城市穿越 · ${meta.cityName}`, padX, baseY - Math.round(out.width * 0.055));

      ctx.fillStyle = 'rgba(240, 246, 255, 0.9)';
      ctx.font = `600 ${Math.round(out.width * 0.036)}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(`${meta.routeTitle}  ｜  ${meta.durationText}  ｜  ${meta.turns} 处急弯`, padX, baseY);

      const link = document.createElement('a');
      link.download = `city-flash-${meta.cityName}-${meta.routeTitle}.png`;
      link.href = out.toDataURL('image/png');
      link.click();
      onMessage('已生成战绩海报 PNG');
    } catch {
      onMessage('当前环境限制导出，请使用系统截屏');
    }
  }
}
