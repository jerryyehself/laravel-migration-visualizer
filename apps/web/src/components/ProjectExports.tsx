import { useState } from 'react';
import type { ProjectAnalysis } from '@lmv/migration-core';
import { downloadJson, prepareProjectExport, type ExportKind } from '../export-results';

export function ProjectExports({ result }: { result: ProjectAnalysis }) {
  const [error, setError] = useState<string | null>(null);
  function exportResult(kind: ExportKind) {
    setError(null);
    try { downloadJson(prepareProjectExport(result, kind)); }
    catch (cause) { setError(`無法啟動下載：${cause instanceof Error ? cause.message : String(cause)}`); }
  }
  const hasFinalSchema = result.finalSchema !== null;
  return <div className="export-panel">
    <div className="toolbar">
      <button type="button" className="secondary" onClick={() => exportResult('analysis')}>下載完整分析 JSON</button>
      <button type="button" className="secondary" disabled={!hasFinalSchema} onClick={() => exportResult('finalSchema')}>下載最終 Schema JSON</button>
    </div>
    <p className="muted">完整分析包含每一份 migration 的操作、套用前後的結構、差異與待確認項目；不包含 PHP 原始碼。檔案在你的瀏覽器中產生。</p>
    {!hasFinalSchema && <p className="unavailable">檔名無法排序，沒有最終 Schema 可下載。</p>}
    {hasFinalSchema && !result.complete && <p className="muted">最終結構含推定部分；這些表在 JSON 中列在 uncertainTables。</p>}
    {error && <p role="alert" className="diagnostic">{error}</p>}
  </div>;
}
