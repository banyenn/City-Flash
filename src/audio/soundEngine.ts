import type { WeatherMode } from '../config/types';

export type MusicStyle = 'hybrid' | 'synth' | 'orchestral';

export interface AudioTelemetry {
  running: boolean;
  progress: number; // 0..1
  speedNorm: number; // 0..1.5
  speedMultiplier: number; // 1.0 | 1.5 | 2.0
  turn: number; // 0..1
  occluded: boolean; // 是否处于高楼背面（触发低通闷音滤波）
  weather: WeatherMode;
}

// 原创英雄主题动机（D 小调 → 高潮升八度与五度推升，零版权风险，专为高速变奏设计）
const MOTIF_LOW = [146.83, 174.61, 220.0, 174.61, 233.08, 220.0, 174.61, 164.81]; // D3 F3 A3 F3 Bb3 A3 F3 E3
const MOTIF_CLIMAX = [293.66, 349.23, 440.0, 523.25, 440.0, 466.16, 440.0, 349.23]; // D4 F4 A4 C5 A4 Bb4 A4 F4
const BASS_ROOTS = [73.42, 73.42, 58.27, 65.41]; // D2 D2 Bb1 C2

/**
 * 分轨声音引擎（music / sfx / voice 三轨架构，对齐 PRD 第 3 节）
 * - 当前使用 Web Audio 实时合成：原创高速主题旋律变奏 + 密集脉冲鼓点 + 电影感 SFX
 * - 支持随 1× / 1.5× / 2× 速度倍率实时拉升 BPM（144 → 172 → 200 BPM）
 * - 钻进高楼背面时触发低通闷音滤波，冲出街口瞬间炸开恢复通透
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private sfxGain: GainNode | null = null;
  private voiceGain: GainNode | null = null;
  private occlusionFilter: BiquadFilterNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;

  // 持续风声/破空声与雨声节点
  private noiseBuffer: AudioBuffer | null = null;
  private rushGain: GainNode | null = null;
  private rushFilter: BiquadFilterNode | null = null;
  private rainGain: GainNode | null = null;

  // 实时鼓点 + 主题旋律高速变奏音序器状态
  private nextStepTime = 0;
  private stepIndex = 0;
  private arrivalTailUntil = 0; // 到达终点后延续 2s 节奏尾音并渐弱收尾

  private enabled = false;
  private musicStyle: MusicStyle = 'hybrid'; // 默认混合定稿版（战鼓弦乐底盘 + 电子高频脉冲）
  private wasRunning = false;
  private arrivedFired = false;
  private lastTurnZapAt = 0;

  public setMusicStyle(style: MusicStyle): void {
    this.musicStyle = style;
  }

  public getMusicStyle(): MusicStyle {
    return this.musicStyle;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public getAudioStream(): MediaStream | null {
    return this.recordDest?.stream ?? null;
  }

  public toggle(): boolean {
    if (!this.enabled) {
      this.enable();
    } else {
      this.disable();
    }
    return this.enabled;
  }

  public enable(): void {
    this.ensureContext();
    if (!this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.enabled = true;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.75, now, 0.08);
  }

  public disable(): void {
    this.enabled = false;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(0.0, now, 0.08);
  }

  private ensureContext(): void {
    if (this.ctx) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = 0;
    this.masterGain.connect(this.ctx.destination);
    // 并联录制输出节点（未来 H5 MediaRecorder 混音导出直接读取）
    if (typeof this.ctx.createMediaStreamDestination === 'function') {
      this.recordDest = this.ctx.createMediaStreamDestination();
      this.masterGain.connect(this.recordDest);
    }

    // 楼后低通闷音滤波器（高楼遮挡时瞬间把高频切掉，冲出后恢复通透）
    this.occlusionFilter = this.ctx.createBiquadFilter();
    this.occlusionFilter.type = 'lowpass';
    this.occlusionFilter.frequency.value = 14000;
    this.occlusionFilter.Q.value = 0.85;
    this.occlusionFilter.connect(this.masterGain);

    // 三条独立分轨总线
    this.musicFilter = this.ctx.createBiquadFilter();
    this.musicFilter.type = 'lowpass';
    this.musicFilter.frequency.value = 12000;
    this.musicFilter.connect(this.masterGain);

    this.musicGain = this.ctx.createGain();
    this.musicGain.gain.value = 0.42;
    this.musicGain.connect(this.musicFilter);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.gain.value = 0.9;
    this.sfxGain.connect(this.occlusionFilter);

    this.voiceGain = this.ctx.createGain();
    this.voiceGain.gain.value = 1.0;
    this.voiceGain.connect(this.masterGain);

    // 预生成 2 秒噪声缓冲（复用给破空声、雨声、电弧）
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, sr);
    const data = this.noiseBuffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      // 柔和粉红噪声，听感更高级不刺耳
      data[i] = (lastOut + 0.06 * white) / 1.06;
      lastOut = data[i];
      data[i] *= 2.8;
    }

    // 1. 持续极速破空声
    const rushSrc = this.ctx.createBufferSource();
    rushSrc.buffer = this.noiseBuffer;
    rushSrc.loop = true;
    this.rushFilter = this.ctx.createBiquadFilter();
    this.rushFilter.type = 'bandpass';
    this.rushFilter.frequency.value = 600;
    this.rushFilter.Q.value = 1.4;
    this.rushGain = this.ctx.createGain();
    this.rushGain.gain.value = 0;
    rushSrc.connect(this.rushFilter);
    this.rushFilter.connect(this.rushGain);
    this.rushGain.connect(this.sfxGain);
    rushSrc.start();

    // 2. 持续雨夜环境沙沙声
    const rainSrc = this.ctx.createBufferSource();
    rainSrc.buffer = this.noiseBuffer;
    rainSrc.loop = true;
    const rainFilter = this.ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 1100;
    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0;
    rainSrc.connect(rainFilter);
    rainFilter.connect(this.rainGain);
    this.rainGain.connect(this.musicGain);
    rainSrc.start();
  }

  /** 起跑蓄能爆发声 */
  public playIgnition(): void {
    if (!this.enabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(68, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.22);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.56);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420, now);
    lp.frequency.exponentialRampToValueAtTime(1800, now + 0.22);
    lp.frequency.exponentialRampToValueAtTime(180, now + 0.56);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  /** 急弯电弧噼啪声 */
  public playTurnZap(intensity = 0.7): void {
    if (!this.enabled || !this.ctx || !this.sfxGain || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    if (now - this.lastTurnZapAt < 0.22) return;
    this.lastTurnZapAt = now;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(1800 + Math.random() * 1400, now);
    bp.Q.value = 3.2;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.22 * intensity, now + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    src.connect(bp);
    bp.connect(g);
    g.connect(this.sfxGain);
    src.start(now, Math.random() * 1.2, 0.16);
  }

  /** 抵达终点低频余韵 */
  public playArrival(): void {
    if (!this.enabled || !this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(118, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.85);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.32, now + 0.03);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.9);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.92);
  }

  /** 合成一记紧实电影底鼓（Heartbeat / Taiko 感） */
  private triggerKick(time: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, time);
    osc.frequency.exponentialRampToValueAtTime(38, time + 0.14);
    g.gain.setValueAtTime(gainPeak, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.18);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.2);
  }

  /** 合成紧促十六分音符脉冲打击乐 */
  private triggerPulseHat(time: number, gainPeak: number, highpass = 5200): void {
    if (!this.ctx || !this.musicGain || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = highpass;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gainPeak, time);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
    src.connect(hp);
    hp.connect(g);
    g.connect(this.musicGain);
    src.start(time, Math.random() * 0.8, 0.055);
  }

  /** 合成原创主题动机高速音符（弦乐/合成脉冲感） */
  private triggerMotifNote(time: number, freq: number, dur: number, gainPeak: number, bright: boolean): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = bright ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright ? 2600 : 1200, time);
    lp.frequency.exponentialRampToValueAtTime(420, time + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    osc.connect(lp);
    lp.connect(g);
    g.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  /** 合成太鼓/战鼓（鼓皮闷击 + 深沉共振低频，用于管弦战鼓风格） */
  private triggerTaiko(time: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain) return;
    // 鼓腔深沉低频
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(108, time);
    osc.frequency.exponentialRampToValueAtTime(42, time + 0.24);
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak * 1.18, time + 0.014);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.42);
    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.44);

    // 鼓皮拍击瞬态
    if (this.noiseBuffer) {
      const slap = this.ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 340;
      bp.Q.value = 1.6;
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(gainPeak * 0.72, time);
      sg.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
      slap.connect(bp);
      bp.connect(sg);
      sg.connect(this.musicGain);
      slap.start(time, Math.random() * 0.6, 0.11);
    }
  }

  /** 合成管弦弦乐断奏脉冲（双失谐锯齿 + 温暖低通，模仿电影预告片紧迫弦乐） */
  private triggerStringStaccato(time: number, freq: number, dur: number, gainPeak: number, bright: boolean): void {
    if (!this.ctx || !this.musicGain) return;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(bright ? 2100 : 1250, time);
    lp.frequency.exponentialRampToValueAtTime(520, time + dur);
    lp.Q.value = 0.7;

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.022); // 弓弦擦击起音
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    lp.connect(g);
    g.connect(this.musicGain);

    for (const detune of [-7, 7]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, time);
      osc.detune.value = detune;
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + dur + 0.03);
    }
  }

  /** 合成低音铜管和弦长推力（IMAX 预告片厚重感） */
  private triggerBrassHit(time: number, rootFreq: number, dur: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(980, time);
    lp.frequency.exponentialRampToValueAtTime(280, time + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, time + dur);
    lp.connect(g);
    g.connect(this.musicGain);

    for (const mult of [1, 1.498]) {
      // 根音 + 纯五度
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(rootFreq * mult, time);
      osc.connect(lp);
      osc.start(time);
      osc.stop(time + dur + 0.04);
    }
  }

  /** 驱动高密鼓点 + 主题旋律高速变奏音序器（支持电子脉冲 / 管弦战鼓实时切换对比） */
  private scheduleMusicStep(t: AudioTelemetry, now: number): void {
    const inTail = now < this.arrivalTailUntil;
    if ((!t.running || t.progress >= 0.94) && !inTail) {
      this.nextStepTime = now + 0.05;
      return;
    }
    const tailFade = inTail && (!t.running || t.progress >= 0.94)
      ? Math.max(0, (this.arrivalTailUntil - now) / 2.0)
      : 1.0;

    const baseBpm = 144 + (t.speedMultiplier - 1) * 56;
    const stepDur = 60 / baseBpm / 4;

    if (this.nextStepTime < now - 0.12) {
      this.nextStepTime = now;
    }

    const isOrch = this.musicStyle === 'orchestral' || this.musicStyle === 'hybrid';
    const isSynth = this.musicStyle === 'synth' || this.musicStyle === 'hybrid';
    const isHybrid = this.musicStyle === 'hybrid';

    while (this.nextStepTime < now + 0.1) {
      const s = this.stepIndex;
      const inBar = s % 16;
      const bar = Math.floor(s / 16) % 4;
      const isCharge = t.running && t.progress < 0.08;
      const isClimax = t.progress >= 0.36;

      if (isCharge) {
        if (inBar % 4 === 0) {
          if (isOrch) this.triggerTaiko(this.nextStepTime, 0.42);
          else this.triggerKick(this.nextStepTime, 0.38);
        }
      } else {
        // 底鼓层：混合版用太鼓压厚低频 + 高潮双踩
        if (inBar % 4 === 0 || (isClimax && (inBar === 6 || inBar === 14))) {
          if (isOrch) this.triggerTaiko(this.nextStepTime, (isClimax ? 0.44 : 0.34) * tailFade);
          else this.triggerKick(this.nextStepTime, (isClimax ? 0.42 : 0.32) * tailFade);
        }

        // 高频速度脉冲层（电子脉冲 & 混合定稿版共享）
        if (isSynth) {
          const hatMul = isHybrid ? 0.78 : 1.0;
          const hatGain = (inBar % 2 === 0 ? 0.085 : 0.045) * tailFade * hatMul;
          this.triggerPulseHat(this.nextStepTime, isClimax ? hatGain * 1.45 : hatGain);
          if (isClimax && (inBar === 4 || inBar === 12)) {
            this.triggerPulseHat(this.nextStepTime, 0.16 * tailFade * hatMul, 1600);
          }
        }

        // 管弦史诗层（管弦战鼓 & 混合定稿版共享）
        if (isOrch) {
          if (isClimax && (inBar === 3 || inBar === 7 || inBar === 11 || inBar === 15)) {
            this.triggerTaiko(this.nextStepTime, (isHybrid ? 0.15 : 0.18) * tailFade);
          }
          if (inBar === 0) {
            this.triggerBrassHit(
              this.nextStepTime,
              BASS_ROOTS[bar],
              stepDur * 10,
              (isClimax ? 0.115 : 0.075) * tailFade,
            );
          }
        }

        // 主题旋律高速变奏层
        if (inBar % 2 === 0) {
          const idx = (inBar / 2) % 8;
          const note = isClimax ? MOTIF_CLIMAX[idx] : MOTIF_LOW[idx];
          if (isHybrid) {
            // 混合定稿版：弦乐断奏做主厚重感，高潮叠加极轻清亮电子音头锁住速度感
            this.triggerStringStaccato(
              this.nextStepTime,
              note,
              stepDur * 2.0,
              (isClimax ? 0.1 : 0.082) * tailFade,
              isClimax && tailFade > 0.35,
            );
            if (isClimax) {
              this.triggerMotifNote(this.nextStepTime, note * 2, stepDur * 0.9, 0.032 * tailFade, true);
            }
          } else if (isOrch) {
            this.triggerStringStaccato(
              this.nextStepTime,
              note,
              stepDur * 2.1,
              (isClimax ? 0.115 : 0.09) * tailFade,
              isClimax && tailFade > 0.35,
            );
          } else {
            this.triggerMotifNote(
              this.nextStepTime,
              note,
              stepDur * 1.85,
              (isClimax ? 0.14 : 0.11) * tailFade,
              isClimax && tailFade > 0.35,
            );
          }
        }

        // 仅纯电子版叠加单独合成低音脉冲
        if (!isOrch && inBar % 4 === 0) {
          this.triggerMotifNote(this.nextStepTime, BASS_ROOTS[bar], stepDur * 3.4, 0.16 * tailFade, false);
        }
      }

      this.stepIndex++;
      this.nextStepTime += stepDur;
    }
  }

  /** 每帧同步速度破空声、高密鼓点旋律变奏、雨声与高楼遮挡闷音 */
  public update(t: AudioTelemetry): void {
    if (!this.enabled || !this.ctx || !this.rushGain || !this.rushFilter || !this.rainGain || !this.occlusionFilter || !this.musicFilter) {
      this.wasRunning = t.running;
      return;
    }

    const now = this.ctx.currentTime;

    // 触发起跑蓄能并归零音序器节拍
    if (t.running && !this.wasRunning) {
      this.arrivedFired = false;
      this.arrivalTailUntil = 0;
      this.stepIndex = 0;
      this.nextStepTime = now;
      this.playIgnition();
    }
    this.wasRunning = t.running;

    // 触发抵达余韵，并延续 2s 节奏尾音平滑渐弱收尾
    if (t.running && t.progress >= 0.92 && !this.arrivedFired) {
      this.arrivedFired = true;
      this.arrivalTailUntil = now + 2.0;
      this.playArrival();
    }

    // 驱动密集鼓点 + 主题旋律变奏（含到达后 2s 渐弱尾奏）
    this.scheduleMusicStep(t, now);

    // 急弯电弧
    if (t.running && t.turn > 0.28) {
      this.playTurnZap(Math.min(1, t.turn * 1.2));
    }

    // 持续破空风声（随速度和紧张感曲线攀升）
    const activeRush = t.running && t.progress > 0.06 && t.progress < 0.94;
    const targetRushVol = activeRush ? 0.14 + t.speedNorm * 0.18 : 0.0;
    const targetRushFreq = 420 + t.speedNorm * 1400 + t.progress * 420;
    this.rushGain.gain.setTargetAtTime(targetRushVol, now, 0.07);
    this.rushFilter.frequency.setTargetAtTime(targetRushFreq, now, 0.08);

    // 楼后低通闷音滤波（音效和配乐同步发闷，冲出楼后瞬间炸开！）
    const cutoff = t.occluded ? 760 : 14000;
    this.occlusionFilter.frequency.setTargetAtTime(cutoff, now, 0.055);
    this.musicFilter.frequency.setTargetAtTime(t.occluded ? 1250 : 12000, now, 0.065);

    // 雨夜环境氛围
    const rainTarget = t.weather === 'rain' ? 0.18 : 0.0;
    this.rainGain.gain.setTargetAtTime(rainTarget, now, 0.25);
  }
}
