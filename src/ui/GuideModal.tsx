// 說明視窗：操作方式與玩法提示（含艦隊與海戰）
import { useState } from 'react';
import { useModalFlag } from './hooks';

type Tab = 'start' | 'port' | 'voyage' | 'fleet' | 'battle' | 'device';
const TABS: Array<{ t: Tab; icon: string; label: string }> = [
  { t: 'start', icon: '⚓', label: '開始' },
  { t: 'port', icon: '🏛', label: '港口' },
  { t: 'voyage', icon: '🧭', label: '航行' },
  { t: 'fleet', icon: '⛵', label: '艦隊' },
  { t: 'battle', icon: '💥', label: '海戰' },
  { t: 'device', icon: '📱', label: '手機・設定' },
];

const K = ({ children }: { children: React.ReactNode }) => <kbd className="ahz-kbd">{children}</kbd>;

function Body({ tab }: { tab: Tab }) {
  switch (tab) {
    case 'start':
      return (
        <>
          <p className="lead">1522 年，你是從里斯本出發的年輕提督。帶著艦隊跑遍歐洲、非洲、阿拉伯、印度到東亞的 18 個港口，靠貿易和冒險成為傳奇。</p>
          <h4>怎麼玩</h4>
          <ul>
            <li><b>低買高賣：</b>在交易所買下特產，運到別的地區賣。<span className="hi">運到越遠的地區，通常賣得越好。</span></li>
            <li><b>接委託：</b>總督府・公會有懸賞委託，完成可拿大筆賞金和聲望。</li>
            <li><b>壯大艦隊：</b>賺到錢就買船、聘航海士、改裝大砲，最多 5 艘船一起航行。</li>
            <li><b>探索奇蹟：</b>不少港口附近有地理奇蹟，到當地公會呈報可換獎金和聲望。</li>
          </ul>
          <h4>要注意</h4>
          <ul>
            <li>出港前補足<b>糧水</b>：每艘船每天吃 1 份，吃完了船員會一天天減少。</li>
            <li>船體破損要回造船廠修理；士氣太低時到酒館請大家喝一杯。</li>
            <li>遊戲會<b>自動存檔</b>，關掉網頁下次按「繼續航海」就能接著玩。</li>
          </ul>
        </>
      );
    case 'port':
      return (
        <>
          <p className="lead">進港後可以<b>點 3D 畫面裡的建築</b>，或按畫面下方的設施列。設施面板打開時，上面的分頁可以直接換到別的設施。</p>
          <ul>
            <li><b>🏛 交易所：</b>買賣貨物、投資港口（投資多了會解鎖新商品）。</li>
            <li><b>🍺 酒館：</b>招募水手、請全場喝酒提升士氣、聘請航海士、擲骰子小賭。</li>
            <li><b>🔨 造船廠：</b>修理、改裝（加砲、補強船體、擴大貨艙），以及「艦隊編成」。</li>
            <li><b>📜 公會：</b>接委託、交委託、呈報地理奇蹟。</li>
            <li><b>⚓ 出港：</b>買糧水、砲彈、木材，選目的地後起錨出港。</li>
            <li><b>🗺 海圖：</b>看全世界的航線和預估天數。</li>
          </ul>
          <h4>操作</h4>
          <ul>
            <li>電腦：滑鼠拖曳轉視角、滾輪縮放。</li>
            <li>手機：單指拖曳轉視角、雙指縮放。</li>
            <li>入港、出港動畫隨時可以按「略過 ⏭」。</li>
          </ul>
        </>
      );
    case 'voyage':
      return (
        <>
          <p className="lead">航行分成<b>自動航行</b>和<b>手動掌舵</b>兩種，隨時可以切換。</p>
          <ul>
            <li><b>🧭 自動航行：</b>點右上的小海圖（或海上的燈塔）選目的地，船會沿著避開陸地的航線自己開。</li>
            <li><b>☸ 手動掌舵：</b>自己轉舵、升降帆。開到任何港口旁邊都會出現「⚓ 入港」按鈕。</li>
            <li><b>時間：</b>暫停、0.2x、0.5x、1x、2x、4x，會記住你上次的選擇。</li>
            <li><b>天氣：</b>順風最快、逆風很慢、暴風雨會損傷船體；畫面有日夜變化。</li>
            <li><b>海上事件：</b>暴風、海豚、漂流物、鯊魚、海怪、海盜都會播動畫，可以按「略過 ⏭」。</li>
          </ul>
          <h4>按鍵（電腦）</h4>
          <table className="ahz-keys"><tbody>
            <tr><td><K>←</K><K>→</K> 或 <K>A</K><K>D</K></td><td>左右轉舵（會自動切到手動）</td></tr>
            <tr><td><K>↑</K><K>↓</K> 或 <K>W</K><K>S</K></td><td>升帆／降帆（收帆、半帆、滿帆）</td></tr>
            <tr><td><K>空白鍵</K></td><td>暫停／繼續</td></tr>
            <tr><td><K>M</K></td><td>切換自動航行／手動掌舵</td></tr>
          </tbody></table>
          <h4>手機</h4>
          <ul><li>手動掌舵時，按住畫面下方的「⟲ 左舵」「右舵 ⟳」轉向，中間選收帆／半帆／滿帆。</li></ul>
        </>
      );
    case 'fleet':
      return (
        <>
          <p className="lead">最多 <b>5 艘船</b>組成艦隊，航行時排成 V 字跟在旗艦後面。到<b>造船廠 → 艦隊編成</b>管理。</p>
          <ul>
            <li><b>買船：</b>新船直接加入艦隊。<b>賣船：</b>艦隊至少要留 1 艘。</li>
            <li><b>換旗艦：</b>旗艦由提督親自指揮，排在第一位。</li>
            <li><b>派船長：</b>把酒館聘來的航海士派到僚艦當船長：
              <ul>
                <li>砲術長：這艘船齊射傷害 +35%</li>
                <li>大副：這艘船接舷肉搏 +25%</li>
                <li>航海士：這艘船轉向更靈活</li>
                <li>沒有船長：由水手長代理，裝填稍慢</li>
              </ul>
            </li>
            <li>船員、貨艙、補給都是<b>全艦隊合計</b>；航速看<b>最慢的那艘</b>；每艘船每天吃 1 份糧水。</li>
            <li>修理和改裝要<b>一艘一艘</b>做，也可以一次修全艦隊。</li>
          </ul>
          <p className="ahz-dim">舊版只有一艘船的存檔會自動變成「一艘旗艦的艦隊」，不用重玩。</p>
        </>
      );
    case 'battle':
      return (
        <>
          <p className="lead">遇到海盜就進入<b>即時 3D 海戰</b>：雙方的船依指令自己操船，你可以<b>隨時暫停</b>慢慢下指令。指令套用到全艦隊。</p>
          <table className="ahz-keys"><tbody>
            <tr><td><K>1</K> 💥 齊射</td><td>轉到側舷對準敵艦，裝填好就自動開砲</td></tr>
            <tr><td><K>2</K> ⚔️ 接舷</td><td>全速貼近，跳幫肉搏；敵船員打光就奪下那艘船</td></tr>
            <tr><td><K>3</K> 🎯 搶風</td><td>繞到敵艦上風處，12 秒內砲擊更準、更快、傷害 +30%</td></tr>
            <tr><td><K>4</K> 💨 撤退</td><td>順風拉開距離，超過 80 碼就脫離戰場</td></tr>
            <tr><td><K>T</K> 或點敵船</td><td>指定集火目標（再點一次取消）</td></tr>
            <tr><td><K>空白鍵</K></td><td>暫停／繼續（另有 0.5x 慢動作）</td></tr>
          </tbody></table>
          <h4>小技巧</h4>
          <ul>
            <li>風向很重要：逆風很慢、橫風最快。畫面上的箭頭是風往哪裡吹。</li>
            <li>砲彈命中那一刻才扣血，會跳出傷害數字；船受重傷會冒煙。</li>
            <li>被擊沉的我方船會從艦隊移除（落水水手僚艦救起一半）；旗艦沉了由下一艘接任。</li>
            <li>奪下的敵船，艦隊有空位就會編入（船況很差，記得進港修理）。</li>
            <li>艦隊越強，遇到的海盜也越多、越兇。</li>
          </ul>
          <h4>畫面</h4>
          <ul>
            <li>指令和艦隊狀態都疊在 3D 畫面上，一個畫面看完，不用往下捲。</li>
            <li>手機<b>橫放</b>時，艦隊狀態移到右邊，左邊留給戰場。</li>
          </ul>
        </>
      );
    case 'device':
      return (
        <>
          <h4>📱 手機</h4>
          <ul>
            <li>直放、橫放都能玩；<b>海戰建議橫放</b>，戰場比較大。</li>
            <li>手機瀏覽器規定要先點一下畫面才能出聲音：<b>點任何地方，音樂就會開始</b>。</li>
            <li>iPhone 的靜音鍵打開時也聽得到音樂；不想出聲請按右上 🔊 全部靜音。</li>
            <li>覺得卡頓：右上 ☰ 選單 → 畫質選「低」。</li>
          </ul>
          <h4>🎵 背景音樂（☰ 選單裡調整）</h4>
          <ul>
            <li><b>依海域：</b>歐洲、地中海、非洲、阿拉伯、印度、東南亞、東亞各有一首，進港或航行到該海域會自動淡入換曲。</li>
            <li><b>固定一首／輪播／關閉</b>都可以選，音量也能調整，會記住你的設定。</li>
          </ul>
          <h4>右上角按鈕</h4>
          <ul>
            <li>🔊 全部靜音　❓ 這份說明　☰ 選單（音樂、音效、畫質、存檔、回標題）</li>
          </ul>
        </>
      );
  }
}

export function GuideModal({ onClose, initial = 'start' }: { onClose: () => void; initial?: Tab }) {
  useModalFlag();
  const [tab, setTab] = useState<Tab>(initial);
  return (
    <div className="ahz-modal" onClick={onClose} role="dialog" aria-modal="true" aria-label="遊戲說明">
      <div className="ahz-sheet ahz-guide" onClick={(e) => e.stopPropagation()}>
        <header className="ahz-sheet-head">
          <div>
            <div className="ahz-kicker">GUIDE · 航海指南</div>
            <b>❓ 遊戲說明</b>
          </div>
          <button className="ahz-icon" onClick={onClose} aria-label="關閉說明">✕</button>
        </header>
        <nav className="ahz-tabs" role="tablist">
          {TABS.map((x) => (
            <button key={x.t} role="tab" aria-selected={tab === x.t} className={tab === x.t ? 'on' : ''} onClick={() => setTab(x.t)}>
              <span>{x.icon}</span>{x.label}
            </button>
          ))}
        </nav>
        <div className="ahz-sheet-body ahz-guide-body" key={tab}>
          <Body tab={tab} />
        </div>
        <footer className="ahz-sheet-foot">
          <button className="ahz-btn primary" onClick={onClose}>知道了，出航！</button>
        </footer>
      </div>
    </div>
  );
}

export type GuideTab = Tab;
