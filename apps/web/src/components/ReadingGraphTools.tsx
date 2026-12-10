import { useId, useState, type Dispatch, type SetStateAction } from 'react';
import type { SchemaState } from '@lmv/migration-core';
import type { GraphView } from '../comparison-layout';
import type { StructureQuery } from '../operation-sources';
import { matchingColumns, matchingTables } from '../graph-focus';
import { clampZoom, ZOOM_MAX, ZOOM_MIN } from '../schema-graph';

const LIMIT = 12;

/**
 * R14.3: one search box above the graph. Tables and columns of the structure shown now; picking a
 * result focuses it in the graph and opens it in the 資料表 tab. Results are a short list under the
 * box, never a block of buttons below the canvas.
 */
export function GraphSearch({ schema, comparison, searchSide, onSearchSide, query, onQuery, onLocate }: {
  schema: SchemaState | null; comparison: boolean; searchSide: 'before' | 'after'; onSearchSide: (side: 'before' | 'after') => void;
  query: string; onQuery: (text: string) => void; onLocate: (query: StructureQuery) => void;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const text = query.trim();
  const tables = text && schema ? matchingTables(Object.keys(schema.tables), text) : [];
  const columns = text && schema ? matchingColumns(schema, text) : [];
  const results: (StructureQuery & { key: string })[] = [
    ...tables.map(table => ({ key: `t:${table}`, table })),
    ...columns.map(match => ({ key: `c:${match.table}.${match.column}`, ...match })),
  ];
  const pick = (target: StructureQuery) => { onLocate(target); setOpen(false); };
  return <div className="graph-search-box" role="search" onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false); }}>
    <label htmlFor={`${id}-q`} className="visually-hidden">在圖中找表或欄位</label>
    <input id={`${id}-q`} type="search" value={query} disabled={schema === null} placeholder="在圖中找表或欄位"
      aria-controls={`${id}-results`} aria-expanded={open && text !== ''}
      onFocus={() => setOpen(true)} onChange={event => { onQuery(event.target.value); setOpen(true); }}
      onKeyDown={event => {
        if (event.key === 'Enter' && results[0]) { event.preventDefault(); pick(results[0]); }
        if (event.key === 'Escape') setOpen(false);
      }} />
    {comparison && <select aria-label="在哪一側搜尋" value={searchSide} onChange={event => onSearchSide(event.target.value as 'before' | 'after')}>
      <option value="before">套用前</option><option value="after">套用後</option>
    </select>}
    {open && text !== '' && <div id={`${id}-results`} className="search-results" role="listbox" aria-label="搜尋結果">
      {results.slice(0, LIMIT).map(result => <button type="button" role="option" aria-selected={false} key={result.key} onClick={() => pick(result)}>
        {result.column === undefined ? <><span className="result-kind">表</span>{result.table}</> : <><span className="result-kind">欄位</span>{result.table}.<strong>{result.column}</strong></>}
      </button>)}
      {results.length === 0 && <p className="muted">沒有符合的表或欄位。</p>}
      {results.length > LIMIT && <p className="muted">還有 {results.length - LIMIT} 筆，請輸入更完整的名稱。</p>}
    </div>}
  </div>;
}

/** Zoom and fit, floating at the bottom-right corner of the graph. `scale` converts the viewBox zoom to the size on screen. */
export function GraphZoom({ view, onViewChange, onFit, visible, scale = 1 }: { view: GraphView; onViewChange: Dispatch<SetStateAction<GraphView>>; onFit: () => void; visible: boolean; scale?: number }) {
  return <div className="graph-zoom" role="group" aria-label="縮放">
    <button type="button" aria-label="縮小 ERD" disabled={!visible || view.zoom <= ZOOM_MIN} onClick={() => onViewChange(v => ({ ...v, zoom: clampZoom(v.zoom / 1.2) }))}>−</button>
    <span role="status" aria-label="目前縮放" title="以螢幕上的實際大小計">{Math.round(view.zoom * scale * 100)}%</span>
    <button type="button" aria-label="放大 ERD" disabled={!visible || view.zoom >= ZOOM_MAX} onClick={() => onViewChange(v => ({ ...v, zoom: clampZoom(v.zoom * 1.2) }))}>＋</button>
    <button type="button" disabled={!visible} onClick={onFit}>符合畫面</button>
  </div>;
}

/** Colour key, floating at the bottom-left corner of the graph. */
export function GraphLegend() {
  return <ul className="graph-legend" aria-label="圖例">
    <li><span className="swatch added" />新增</li>
    <li><span className="swatch changed" />變更</li>
    <li><span className="swatch removed" />移除</li>
    <li><span className="swatch uncertain" />推定</li>
  </ul>;
}
