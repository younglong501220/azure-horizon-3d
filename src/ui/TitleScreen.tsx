// 標題畫面：繼續航海／新的航海／說明／音樂。用 CSS 畫海與帆船，不載入 3D，打開很快。
import { useState } from 'react';
import type { PlayerState } from '../types/game';
import { PORTS } from '../data/gameData';
import { TRACKS } from '../data/music';
import { useMusic } from './hooks';

interface Props {
  player: PlayerState;
  hasSave: boolean;
  muted: boolean;
  onToggleMute: () => void;
  onContinue: () => void;
  onNewGame: () => void;
  onOpenGuide: () => void;
  onOpenMenu: () => void;
}

export function TitleScreen(p: Props) {
  const [confirmNew, setConfirmNew] = useState(false);
  const m = useMusic();
  const where = p.player.isSailing && p.player.sailingInfo
    ? `航行中 → ${PORTS[p.player.sailingInfo.destination]?.name ?? ''}`
    : `停泊在 ${PORTS[p.player.currentPort]?.name ?? ''}`;
  const playing = m.playing ? TRACKS[m.playing] : null;

  return (
    <div className="ahz-title">
      <div className="ahz-title-sky" aria-hidden="true">
        <div className="sun" />
        <div className="cloud c1" />
        <div className="cloud c2" />
      </div>
      <div className="ahz-title-sea" aria-hidden="true">
        <svg className="ship" viewBox="0 0 120 110">
          <path d="M58 6 L58 74" stroke="#3b2a1a" strokeWidth="3" />
          <path d="M60 10 Q92 34 60 66 Z" fill="#f3ead6" />
          <path d="M56 18 Q30 40 56 66 Z" fill="#e6d7b5" />
          <path d="M58 6 L74 11 L58 15 Z" fill="#c0392b" />
          <path d="M14 74 L106 74 L94 92 L26 92 Z" fill="#6b4226" />
          <path d="M20 80 L100 80" stroke="#d6b26a" strokeWidth="2" />
        </svg>
        <div className="wave w1" />
        <div className="wave w2" />
        <div className="wave w3" />
      </div>

      <div className="ahz-title-main">
        <div className="ahz-kicker big">AZURE HORIZON · 1522</div>
        <h1>蔚藍航路 <span>3D</span></h1>
        <div className="ahz-title-sub">十六世紀遠洋貿易與艦隊冒險</div>

        <div className="ahz-title-menu">
          {p.hasSave && (
            <button className="ahz-btn primary big" onClick={p.onContinue} autoFocus>
              ⛵ 繼續航海
              <small>{where}・{p.player.date.year} 年 {p.player.date.month} 月 {p.player.date.day} 日・艦隊 {p.player.fleet.length} 艘・💰 {p.player.gold.toLocaleString()}</small>
            </button>
          )}
          {!confirmNew ? (
            <button className={`ahz-btn big ${p.hasSave ? '' : 'primary'}`} onClick={() => (p.hasSave ? setConfirmNew(true) : p.onNewGame())} autoFocus={!p.hasSave}>
              🧭 新的航海
              <small>從里斯本出發，一艘小帆船開始</small>
            </button>
          ) : (
            <div className="ahz-confirm" role="alertdialog" aria-label="確認重新開始">
              <div>確定要重新開始嗎？<b>目前的進度會被覆蓋。</b></div>
              <div className="row">
                <button className="ahz-btn danger" onClick={p.onNewGame}>重新開始</button>
                <button className="ahz-btn" onClick={() => setConfirmNew(false)}>取消</button>
              </div>
            </div>
          )}
          <div className="ahz-title-row">
            <button className="ahz-btn" onClick={p.onOpenGuide}>❓ 遊戲說明</button>
            <button className="ahz-btn" onClick={p.onOpenMenu}>⚙ 音樂・畫質</button>
            <button className="ahz-btn" onClick={p.onToggleMute} aria-label={p.muted ? '開啟聲音' : '全部靜音'}>{p.muted ? '🔇' : '🔊'}</button>
          </div>
        </div>

        <div className="ahz-title-foot">
          {p.muted ? '🔇 靜音中' : playing ? <>♪ {playing.region}・{playing.title}</> : '🎵 點一下畫面開始播放音樂'}
          <span className="ahz-rotate-tip">📱 直放、橫放都能玩，海戰建議橫放</span>
        </div>
      </div>
    </div>
  );
}
