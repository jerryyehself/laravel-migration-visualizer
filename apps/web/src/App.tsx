import { useRef, useState } from 'react';
import { ProjectWorkbench } from './components/ProjectWorkbench';
import { SingleWorkbench } from './components/SingleWorkbench';
import type { WorkspaceLayout } from './workspace-layout';
import { version } from '../package.json';

// App is the shell: brand, layout switch and tools. The layout choice lives here so a new
// analysis (which remounts the results) keeps the reader's preferred arrangement.
export function App() {
  const tools = useRef<HTMLElement>(null);
  const [mode, setMode] = useState<'project' | 'single'>('project');
  const [layout, setLayout] = useState<WorkspaceLayout>('files');
  return <div className="app-shell">
    <header className="app-bar">
      <h1 className="brand"><span className="brand-mark" aria-hidden="true">⇢</span>Laravel Migration Visualizer</h1>
      <div className="app-bar-spacer" />
      {mode === 'project' && <div className="segmented" role="group" aria-label="版面">
        <button type="button" aria-pressed={layout === 'files'} onClick={() => setLayout('files')}>以檔案為主</button>
        <button type="button" aria-pressed={layout === 'canvas'} onClick={() => setLayout('canvas')}>畫布優先</button>
      </div>}
      <nav className="mode-switch" aria-label="工作台工具">
        {mode === 'single' && <button type="button" onClick={() => { setMode('project'); tools.current?.focus({ preventScroll: true }); }}>返回多檔閱讀</button>}
        <details className="menu"><summary ref={tools}>更多</summary>
          <div className="menu-panel">
            <button type="button" aria-pressed={mode === 'single'} onClick={() => setMode('single')}>單檔練習</button>
          </div>
        </details>
      </nav>
      <details className="menu help"><summary>說明</summary>
        <div className="menu-panel">
          <p>僅讀取 up()，不執行 PHP，也不連接資料庫。技術管線：PHP → AtomicOperation → SchemaState → SchemaDiff。</p>
          <p>目的是呈現資料表如何演變。看不懂的外層（條件、迴圈、任意 PHP 與 SQL）會忽略，裡面能辨識的 Schema 語法照樣套用並標成「推定」；推定的表在 ERD 以點狀外框顯示，原因與行號見診斷，是否可信由你判斷。</p>
          <p>檔名規則同 Laravel：符合 *_*.php 即可，依檔名排序；匯入順序不影響分析順序。資料夾匯入包含子資料夾中的 .php 並保留相對路徑，非 PHP 檔案會略過並列出。</p>
          <p>輸入、修改與分析結果只保留在目前頁面；重新整理會清除。JSON 下載不包含修改後的 PHP 原始檔。</p>
          <p className="muted">版本 {version}</p>
        </div>
      </details>
    </header>
    <main className={`app-main layout-${layout}`}>
      <div hidden={mode !== 'project'}><ProjectWorkbench layout={layout} /></div>
      {mode === 'single' && <SingleWorkbench />}
    </main>
  </div>;
}
