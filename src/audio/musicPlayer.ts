// 背景音樂播放器（單例）：兩個 <audio> 交替淡入淡出。
// - 手機自動播放限制：第一次點擊／觸控／按鍵時才真正開始播放（之後每次互動都會檢查是否被系統暫停）。
// - iOS：設 navigator.audioSession.type = 'playback'，手機靜音鍵開著也能聽到音樂。
// - 音量用 Web Audio 的 GainNode 控制（iPhone 不能用 audio.volume 調音量）；不支援時退回 audio.volume。
// - 音樂不跟著遊戲內時間快慢變速（刻意設計）。
import { TRACKS, TRACK_ORDER, TrackId, TITLE_TRACK } from '../data/music';

export type MusicMode = 'region' | 'single' | 'shuffle' | 'off';
export interface MusicPrefs { mode: MusicMode; track: TrackId; volume: number }

export const PREF_BGM = 'azure-horizon-3d-save-v1:bgm';
const DEFAULT_PREFS: MusicPrefs = { mode: 'region', track: TITLE_TRACK, volume: 0.6 };
const FADE = 2.2; // 秒

function readPrefs(): MusicPrefs {
  try {
    const v = JSON.parse(localStorage.getItem(PREF_BGM) || 'null') as Partial<MusicPrefs> | null;
    if (!v) return { ...DEFAULT_PREFS };
    return {
      mode: v.mode === 'region' || v.mode === 'single' || v.mode === 'shuffle' || v.mode === 'off' ? v.mode : DEFAULT_PREFS.mode,
      track: v.track && v.track in TRACKS ? v.track : DEFAULT_PREFS.track,
      volume: typeof v.volume === 'number' && v.volume >= 0 && v.volume <= 1 ? v.volume : DEFAULT_PREFS.volume,
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

interface Deck { el: HTMLAudioElement; gain: GainNode | null; level: number; target: number; track: TrackId | null }

export interface MusicState extends MusicPrefs { muted: boolean; playing: TrackId | null; unlocked: boolean; scene: TrackId }

class MusicPlayer {
  prefs: MusicPrefs = readPrefs();
  muted = false;
  unlocked = false;
  /** 目前場景（所在地區）想播的曲子 */
  scene: TrackId = TITLE_TRACK;
  private decks: Deck[] = [];
  private active = 0;
  private ctx: AudioContext | null = null;
  private timer: number | undefined;
  private listeners = new Set<() => void>();
  private shuffleIdx = 0;
  private hidden = false;
  private snapshot: MusicState | null = null;

  init() {
    if (this.decks.length || typeof window === 'undefined') return;
    for (let i = 0; i < 2; i++) {
      const el = new Audio();
      el.preload = 'none';
      el.crossOrigin = 'anonymous';
      el.setAttribute('playsinline', '');
      el.addEventListener('ended', () => this.onEnded(i));
      this.decks.push({ el, gain: null, level: 0, target: 0, track: null });
    }
    const unlock = () => this.unlock();
    for (const ev of ['pointerup', 'touchend', 'click', 'keydown'] as const) window.addEventListener(ev, unlock, { passive: true });
    document.addEventListener('visibilitychange', () => {
      this.hidden = document.visibilityState === 'hidden';
      if (this.hidden) this.decks.forEach((d) => d.el.pause());
      else this.apply();
    });
    this.shuffleIdx = Math.max(0, TRACK_ORDER.indexOf(this.prefs.track));
  }

  /** 使用者第一次互動：建立音訊環境並開始播放（之後每次互動都會補救被系統暫停的情況） */
  unlock() {
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    try { if (nav.audioSession) nav.audioSession.type = 'playback'; } catch { /* 舊版瀏覽器 */ }
    if (!this.ctx) {
      try {
        const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (AC) {
          const ctx = new AC();
          for (const d of this.decks) {
            const src = ctx.createMediaElementSource(d.el);
            const g = ctx.createGain();
            g.gain.value = 0;
            src.connect(g).connect(ctx.destination);
            d.gain = g;
            d.el.volume = 1;
          }
          this.ctx = ctx;
        }
      } catch {
        this.ctx = null;
        this.decks.forEach((d) => { d.gain = null; });
      }
    }
    if (this.ctx && this.ctx.state !== 'running') this.ctx.resume().catch(() => undefined);
    const first = !this.unlocked;
    this.unlocked = true;
    if (first) this.emit();
    this.apply();
  }

  /** 場景（地區）改變：港口所在地區、航行時最近港口的地區 */
  setScene(track: TrackId) {
    if (this.scene === track) return;
    this.scene = track;
    this.apply();
    this.emit();
  }

  setMode(mode: MusicMode) { this.prefs = { ...this.prefs, mode }; this.save(); this.apply(); }
  setTrack(track: TrackId) {
    this.prefs = { ...this.prefs, track };
    this.shuffleIdx = TRACK_ORDER.indexOf(track);
    this.save();
    this.apply();
  }
  setVolume(v: number) { this.prefs = { ...this.prefs, volume: Math.max(0, Math.min(1, v)) }; this.save(); this.apply(true); }
  setMuted(m: boolean) { this.muted = m; this.apply(); this.emit(); }
  /** 輪播模式：跳下一首 */
  next() {
    if (this.prefs.mode !== 'shuffle') return;
    this.shuffleIdx = (this.shuffleIdx + 1) % TRACK_ORDER.length;
    this.apply();
  }

  /** 現在應該播哪一首（null = 不播） */
  wanted(): TrackId | null {
    if (this.muted || this.prefs.mode === 'off' || this.prefs.volume <= 0) return null;
    if (this.prefs.mode === 'single') return this.prefs.track;
    if (this.prefs.mode === 'shuffle') return TRACK_ORDER[this.shuffleIdx % TRACK_ORDER.length];
    return this.scene;
  }

  playing(): TrackId | null {
    const d = this.decks[this.active];
    return d && d.target > 0 ? d.track : null;
  }

  /** 測試用：兩個播放器的實際狀態 */
  debug() {
    return this.decks.map((d) => ({ track: d.track, paused: d.el.paused, t: Math.round(d.el.currentTime * 10) / 10, level: Math.round(d.level * 100) / 100, err: d.el.error ? d.el.error.code : 0 }));
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getState = (): MusicState => {
    if (!this.snapshot) this.snapshot = { ...this.prefs, muted: this.muted, playing: this.playing(), unlocked: this.unlocked, scene: this.scene };
    return this.snapshot;
  };

  private emit() { this.snapshot = null; this.listeners.forEach((f) => f()); }
  private save() {
    try { localStorage.setItem(PREF_BGM, JSON.stringify(this.prefs)); } catch { /* 無痕模式 */ }
    this.emit();
  }

  private onEnded(i: number) {
    if (i !== this.active) return;
    if (this.prefs.mode === 'shuffle') this.next();
  }

  /** 依目前設定決定要播的曲子，交叉淡入淡出 */
  private apply(volumeOnly = false) {
    this.init();
    const want = this.wanted();
    const cur = this.decks[this.active];
    if (!volumeOnly) {
      if (want && cur.track !== want) {
        // 換曲：舊的淡出，另一個 deck 載入新曲淡入
        cur.target = 0;
        this.active = 1 - this.active;
        const nd = this.decks[this.active];
        if (nd.track !== want) {
          nd.el.src = `./audio/${TRACKS[want].file}`;
          nd.track = want;
          nd.level = 0;
        }
        nd.el.loop = this.prefs.mode !== 'shuffle';
        nd.target = 1;
      } else if (want) {
        cur.el.loop = this.prefs.mode !== 'shuffle';
        cur.target = 1;
      } else {
        cur.target = 0;
      }
    }
    if (this.unlocked && !this.hidden) {
      for (const d of this.decks) {
        if (d.target > 0 && d.el.paused && d.track) d.el.play().catch(() => undefined);
      }
    }
    this.tickLoop();
    this.emit();
  }

  private tickLoop() {
    if (this.timer !== undefined) return;
    const step = 0.05;
    this.timer = window.setInterval(() => {
      let busy = false;
      for (const d of this.decks) {
        if (d.level !== d.target) {
          const delta = step / FADE;
          d.level = d.target > d.level ? Math.min(d.target, d.level + delta) : Math.max(d.target, d.level - delta);
          busy = true;
        }
        const v = d.level * d.level * this.prefs.volume; // 平方曲線聽起來比較平順
        if (d.gain && this.ctx) d.gain.gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
        else d.el.volume = Math.max(0, Math.min(1, v));
        if (d.level <= 0 && d.target <= 0 && !d.el.paused) d.el.pause();
      }
      if (!busy) { window.clearInterval(this.timer); this.timer = undefined; }
    }, step * 1000);
  }
}

export const music = new MusicPlayer();
