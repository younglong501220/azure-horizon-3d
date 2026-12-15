// 右上角系統按鈕（港口、航行、海戰共用）：靜音、說明、選單
interface Props {
  muted: boolean;
  onToggleMute: () => void;
  onOpenGuide: () => void;
  onOpenMenu: () => void;
  className?: string;
}

export function SystemBar({ muted, onToggleMute, onOpenGuide, onOpenMenu, className = '' }: Props) {
  return (
    <div className={`ahz-sysbar ${className}`}>
      <button className="ahz-icon" onClick={onToggleMute} aria-label={muted ? '開啟聲音' : '全部靜音'} title={muted ? '開啟聲音' : '全部靜音'}>
        {muted ? '🔇' : '🔊'}
      </button>
      <button className="ahz-icon" onClick={onOpenGuide} aria-label="遊戲說明" title="遊戲說明">❓</button>
      <button className="ahz-icon ahz-icon-menu" onClick={onOpenMenu} aria-label="選單" title="選單（音樂、畫質、存檔）">☰</button>
    </div>
  );
}
