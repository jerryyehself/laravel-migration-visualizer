import { explainDiagnostic } from '../diagnostic-text';
import { useState } from 'react';
import { analyzeMigration, applyOperations, emptySchema, type AnalysisResult } from '@lmv/migration-core';
import { sampleSource } from '../sample-sources';

const fixture = sampleSource('001_create_users.php');

function AnalysisView({ result }: { result: AnalysisResult }) {
  let stateText = '有無法分析的部分：以下只列出辨識到的操作，不套用成結構。';
  if (result.complete) {
    try { stateText = JSON.stringify(applyOperations(emptySchema(), result.operations), null, 2); }
    catch (error) { stateText = `無法套用到空白結構：${(error as Error).message}`; }
  }
  return <section aria-live="polite">
    <h2>{result.complete ? '語法分析完成' : '需要檢視'} · {result.operations.length} 個操作</h2>
    {result.diagnostics.map((item, index) => <p className="diagnostic" key={index}>第 {item.source.line} 行：{explainDiagnostic(item)}。<span className="review-raw"> <code>{item.code}</code> {item.message}</span></p>)}
    <div className="results"><article><h3>AtomicOperation JSON</h3><pre>{JSON.stringify(result.operations, null, 2)}</pre></article><article><h3>SchemaState</h3><pre>{stateText}</pre></article></div>
  </section>;
}

export function SingleWorkbench() {
  const [source, setSource] = useState(fixture);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  return <>
    <p>從空白結構開始分析單一檔案。只有 Schema::table 的檔案會因為缺少前面的 migration 而無法套用，這時請回到多檔閱讀。</p>
    <form onSubmit={event => { event.preventDefault(); setResult(analyzeMigration(source, 'input.php')); }}>
      <label htmlFor="source">Migration PHP</label>
      <textarea id="source" spellCheck={false} value={source} onChange={event => { setSource(event.target.value); setResult(null); }} />
      <button type="submit">分析 Migration</button>
    </form>
    {result && <AnalysisView result={result} />}
  </>;
}
