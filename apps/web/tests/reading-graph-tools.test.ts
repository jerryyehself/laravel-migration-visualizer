import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SchemaState } from '../../../packages/migration-core/src/index.js';
import { GraphSearch, GraphZoom, GraphLegend } from '../src/components/ReadingGraphTools';
import { initialGraphView } from '../src/comparison-layout';
const schema: SchemaState = { tables: { users: { name: 'users', columns: { nickname: { name: 'nickname', type: 'string', nullable: false } }, indexes: {}, foreignKeys: {} } } };
const search = (s: SchemaState | null, comparison = false) => renderToStaticMarkup(createElement(GraphSearch, { schema: s, comparison, searchSide: 'before', onSearchSide: () => {}, query: 'nick', onQuery: () => {}, onLocate: () => {} }));
describe('R14.3 graph tools', () => {
  it('is one search box with a plain placeholder; results stay closed until it is used', () => {
    const html = search(schema);
    expect(html).toContain('placeholder="在圖中找表或欄位"'); expect(html).toContain('value="nick"');
    expect(html).not.toContain('search-results'); expect(html).not.toContain('在哪一側搜尋');
  });
  it('offers a side choice only when comparing, labelled 套用前／套用後', () => {
    const html = search(schema, true);
    expect(html).toContain('在哪一側搜尋'); expect(html).toContain('<option value="before" selected="">套用前</option>');
    expect(html).not.toMatch(/Before|After/);
  });
  it('keeps the query but disables search when the structure is unknown', () => {
    const html = search(null);
    expect(html).toContain('value="nick"'); expect(html).toMatch(/disabled=""[^>]*placeholder="在圖中找表或欄位"|placeholder="在圖中找表或欄位"[^>]*disabled=""/);
  });
  it('floats one zoom group with fit, and a colour legend', () => {
    const view = initialGraphView({ width: 600, height: 300 });
    const zoom = renderToStaticMarkup(createElement(GraphZoom, { view, onViewChange: () => {}, onFit: () => {}, visible: true }));
    expect(zoom.match(/aria-label="放大 ERD"/g)).toHaveLength(1); expect(zoom).toContain('符合畫面'); expect(zoom).toContain('100%');
    expect(renderToStaticMarkup(createElement(GraphZoom, { view, onViewChange: () => {}, onFit: () => {}, visible: false })).match(/disabled=""/g)).toHaveLength(3);
    const legend = renderToStaticMarkup(createElement(GraphLegend));
    for (const label of ['新增', '變更', '移除', '推定']) expect(legend).toContain(label);
  });
});
