// 3D 畫面的保護層：裝置或瀏覽器開不了 WebGL 時，不要整個遊戲變黑畫面，
// 只把 3D 區塊換成說明，上面的按鈕與介面照常可以用。
import { Component, type ReactNode } from 'react';

interface State { failed: boolean }

export class CanvasBoundary extends Component<{ children: ReactNode; onFail?: () => void }, State> {
  state: State = { failed: false };
  static getDerivedStateFromError(): State { return { failed: true }; }
  componentDidCatch(err: unknown) { console.warn('3D 畫面無法啟動', err); this.props.onFail?.(); }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="ahz-canvas ahz-nogl" role="note">
        <div className="ahz-nogl-box">
          <b>這台裝置暫時開不了 3D 畫面</b>
          <span>瀏覽器沒有提供 WebGL。可以試試：更新瀏覽器、關掉省電模式，或改用 Chrome／Safari 開啟。</span>
          <button className="ahz-btn" onClick={() => location.reload()}>重新整理</button>
        </div>
      </div>
    );
  }
}
