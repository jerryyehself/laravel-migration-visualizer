import { useRef, useState } from 'react';
import { ProjectWorkbench } from './components/ProjectWorkbench';
import { SingleWorkbench } from './components/SingleWorkbench';
import { version } from '../package.json';

// App is the shell: brand, tools and help. R14 has one fixed layout.
export function App() {
  const tools = useRef<HTMLElement>(null);
  const [mode, setMode] = useState<'project' | 'single'>('project');
  return <div className="app-shell">
    <header className="app-bar">
      <h1 className="brand"><span className="brand-mark" aria-hidden="true">⇢</span>Laravel Migration Visualizer</h1>
      <div className="app-bar-spacer" />
      <nav className="mode-switch" aria-label="工作台工具">
        {mode === 'single' && <button type="button" onClick={() => { setMode('project'); tools.current?.focus({ preventScroll: true }); }}>返回多檔閱讀</button>}
        <details className="menu"><summary ref={tools}>更多</summary>
          <div className="menu-panel">
            <button type="button" aria-pressed={mode === 'single'} onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); setMode('single'); }}>單檔練習</button>
          </div>
        </details>
      </nav>
      <details className="menu help"><summary>說明</summary>
        <div className="menu-panel">
          <p><strong>怎麼看：</strong>左側時間軸依檔名順序列出每份 migration；中間是套用這一份後的資料表結構，這一份動到的表會被突顯（新增綠、變更黃、移除紅）；右側是這一份改了什麼、哪裡需要你確認，以及它的 PHP。用 ◀ ▶ 或鍵盤 ←／→ 逐份前進。</p>
          <p><strong>推定：</strong>看不懂的寫法（條件、迴圈、任意 PHP 與 SQL）會略過，其他能辨識的照樣套用，這一份標成「推定」，圖中以點狀外框標示。原因與行號在「待確認」分頁，是否可信由你判斷。</p>
          <p><strong>限制：</strong>只讀 up()，不執行 PHP，也不連資料庫，所以結果不等於實際資料庫。改名（rename）在結構差異中顯示為「移除＋新增」；表與欄位以名稱對應，不追蹤改名前後是否為同一個物件。</p>
          <p><strong>檔案：</strong>檔名規則同 Laravel，依檔名排序，匯入順序不影響結果。資料夾匯入包含子資料夾中的 .php，其他檔案會略過並列出。可附一份 schema dump（database/schema/*-schema.sql）作為初始結構。</p>
          <p><strong>隱私：</strong>所有處理都在你的瀏覽器中完成，重新整理就會清除。</p>
          <p className="muted">版本 {version}</p>
        </div>
      </details>
    </header>
    <main className="app-main">
      <div hidden={mode !== 'project'}><ProjectWorkbench /></div>
      {mode === 'single' && <SingleWorkbench />}
    </main>
  </div>;
}
