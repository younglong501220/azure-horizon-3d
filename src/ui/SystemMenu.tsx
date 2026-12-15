// 選單：背景音樂、音效、畫質、存檔、回標題
import { music, MusicMode } from '../audio/musicPlayer';
import { TRACKS, TRACK_ORDER } from '../data/music';
import { settings, useSettings, QUALITY_INFO, Quality } from '../settings/settings';
import { useMusic, useModalFlag } from './hooks';

interface Props {
  where: 'port' | 'voyage' | 'battle';
  muted: boolean;
  onToggleMute: () => void;
  onClose: () => void;
  onOpenGuide: () => void;
  onOpenCaptain?: () => void;
  onSave?: () => void;
  onTitle?: () => void;
}

const MODES: Array<{ m: MusicMode; label: string; tip: string }> = [
  { m: 'region', label: '依海域', tip: '港口與海上依所在地區自動換曲' },
  { m: 'single', label: '固定一首', tip: '一直播你選的那首' },
  { m: 'shuffle', label: '輪播', tip: '7 首依序輪流播放' },
  { m: 'off', label: '關閉', tip: '不播背景音樂' },
];

export function SystemMenu(p: Props) {
  useModalFlag();
  const m = useMusic();
  const st = useSettings();
  const playing = m.playing ? TRACKS[m.playing] : null;
  const modeTip = MODES.find((x) => x.m === m.mode)?.tip;

  return (
    <div className="ahz-modal" onClick={p.onClose} role="dialog" aria-modal="true" aria-label="選單">
      <div className="ahz-sheet ahz-menu" onClick={(e) => e.stopPropagation()}>
        <header className="ahz-sheet-head">
          <div>
            <div className="ahz-kicker">MENU · 選單</div>
            <b>⚙ 設定與存檔</b>
          </div>
          <button className="ahz-icon" onClick={p.onClose} aria-label="關閉選單">✕</button>
        </header>
        <div className="ahz-sheet-body">
          {p.where !== 'port' && <p className="ahz-note">選單打開時，時間會暫停。</p>}

          <section className="ahz-sec">
            <h3>🎵 背景音樂</h3>
            <div className="ahz-now">
              {p.muted ? '🔇 目前全部靜音' : !m.unlocked ? '👆 點一下畫面任何地方就會開始播放' : playing ? <>♪ 正在播放：<b>{playing.region}</b><span className="ahz-dim">・{playing.title}</span></> : '（沒有播放音樂）'}
            </div>
            <div className="ahz-seg-row" role="group" aria-label="音樂模式">
              {MODES.map((x) => (
                <button key={x.m} className={m.mode === x.m ? 'on' : ''} onClick={() => music.setMode(x.m)}>{x.label}</button>
              ))}
            </div>
            <div className="ahz-dim ahz-tip">{modeTip}</div>
            {m.mode === 'single' && (
              <div className="ahz-tracks">
                {TRACK_ORDER.map((id) => (
                  <button key={id} className={m.track === id ? 'on' : ''} onClick={() => music.setTrack(id)}>
                    <b>{TRACKS[id].region}</b><span>{TRACKS[id].title}</span>
                  </button>
                ))}
              </div>
            )}
            {m.mode === 'shuffle' && (
              <button className="ahz-btn" onClick={() => music.next()}>⏭ 下一首</button>
            )}
            <label className="ahz-slider">
              <span>音量</span>
              <input
                type="range" min={0} max={100} step={5}
                value={Math.round(m.volume * 100)}
                onChange={(e) => music.setVolume(Number(e.target.value) / 100)}
                aria-label="音樂音量"
              />
              <b>{Math.round(m.volume * 100)}</b>
            </label>
          </section>

          <section className="ahz-sec">
            <h3>🔔 聲音</h3>
            <div className="ahz-toggles">
              <button className={!p.muted ? 'on' : ''} onClick={p.onToggleMute}>{p.muted ? '🔇 全部靜音中（點這裡開啟）' : '🔊 聲音開啟'}</button>
              <button className={st.sfx ? 'on' : ''} onClick={() => settings.set({ sfx: !st.sfx })}>💥 音效（砲聲、金幣） {st.sfx ? '開' : '關'}</button>
              <button className={st.ambient ? 'on' : ''} onClick={() => settings.set({ ambient: !st.ambient })}>🌊 海浪環境音 {st.ambient ? '開' : '關'}</button>
            </div>
          </section>

          <section className="ahz-sec">
            <h3>🖥 畫質</h3>
            <div className="ahz-seg-row" role="group" aria-label="畫質">
              {(Object.keys(QUALITY_INFO) as Quality[]).map((q) => (
                <button key={q} className={st.quality === q ? 'on' : ''} onClick={() => settings.set({ quality: q })}>
                  {QUALITY_INFO[q].label}<small>{QUALITY_INFO[q].note}</small>
                </button>
              ))}
            </div>
            <div className="ahz-dim ahz-tip">手機會卡就改成「低」。畫面跑不動時也會自動降低解析度。</div>
          </section>

          <section className="ahz-sec">
            <h3>📜 航海</h3>
            <div className="ahz-actions">
              <button className="ahz-btn" onClick={() => { p.onClose(); p.onOpenGuide(); }}>❓ 遊戲說明</button>
              {p.onOpenCaptain && <button className="ahz-btn" onClick={() => { p.onClose(); p.onOpenCaptain?.(); }}>🧭 提督資料・艦隊</button>}
              {p.onSave && <button className="ahz-btn" onClick={p.onSave}>💾 立即存檔</button>}
              {p.onTitle && <button className="ahz-btn" onClick={() => { p.onClose(); p.onTitle?.(); }}>🏠 回標題畫面</button>}
            </div>
            <div className="ahz-dim ahz-tip">遊戲會自動存檔（金幣、貨物、航行每過一天都會存）。{p.where === 'battle' ? '海戰中不能回標題。' : ''}</div>
          </section>
        </div>
      </div>
    </div>
  );
}
