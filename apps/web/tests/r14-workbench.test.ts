import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
// App reaches components that value-import the package; CI runs tests before building core, so use its source.
vi.mock('@lmv/migration-core', () => import('../../../packages/migration-core/src/index.js'));
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { codeText, explainDiagnostic } from '../src/diagnostic-text';
import { readableName, stepDate, stepDelta, stepTables } from '../src/timeline';
import { layeredLayout } from '../src/graph-layout';
import { analysisLayout, fitTables } from '../src/reading-view';
import { NODE_WIDTH } from '../src/schema-graph';
import { workspaceReading } from '../src/workspace-reading';
import { ProjectResults } from '../src/components/ProjectResults';
import { ReviewList } from '../src/components/ReviewList';
import { MigrationReading } from '../src/components/MigrationReading';
import { WorkspaceDetails } from '../src/components/WorkspaceDetails';
import { RelatedChanges } from '../src/components/RelatedChanges';
import { OperationSourcePanel } from '../src/components/OperationSources';
import { operationSources } from '../src/operation-sources';
import { ProjectExports } from '../src/components/ProjectExports';
import { App } from '../src/App';

const doc = (path: string) => readFileSync(new URL(`../../../docs/${path}`, import.meta.url), 'utf8');
const file = (n: number, body: string) => ({ filename: `2026_12_10_00000${n}_case_${n}.php`, source: `<?php\nreturn new class extends Migration {\n  function up() {\n    ${body}\n  }\n};` });

// Generic fallbacks that mean "no specific explanation was found".
const FALLBACKS = ['這一行不是能辨識的 Schema 語法', '這一行的寫法無法分析', '參數無法讀成固定值', '這幾個方法不能這樣組合', '這個位置有無法確認的部分'];

describe('R14.4 diagnostic explanations', () => {
  it('explains every reason code of the compatibility matrix specifically', () => {
    const section = doc('compatibility.zh-TW.md').split('## 拒絕原因代碼')[1].split('\n## ')[0];
    const codes = [...section.matchAll(/^\|[^|]*\| `([a-z-]+:[^`]+)`/gm)].map(match => match[1]);
    expect(codes.length).toBeGreaterThan(35);
    for (const code of codes) {
      // `schema-method:<方法>` and `argument:count[:對象]` become concrete examples.
      const samples = [code.replace(/<[^>]+>/, 'example').replace(/\[:對象\]$/, ''), ...(code.endsWith('[:對象]') ? [code.replace(/\[:對象\]$/, ':schema.create')] : [])];
      for (const reason of samples) {
        const text = explainDiagnostic({ code: 'UNSUPPORTED_BLUEPRINT', reason });
        expect(text, reason).not.toMatch(new RegExp(FALLBACKS.join('|')));
        expect(text, reason).not.toContain('undefined');
      }
    }
  });
  it('explains every reason observed in the public sample projects', () => {
    const coverage = JSON.parse(doc('research/r13-coverage.json')) as { rankingByReason: { reason: string }[] };
    for (const { reason } of coverage.rankingByReason) expect(explainDiagnostic({ code: 'X', reason }), reason).not.toMatch(new RegExp(FALLBACKS.join('|')));
  });
  it('explains every diagnostic code listed in the core API reference', () => {
    const section = doc('core-api.zh-TW.md').split('## 診斷代碼')[1].split('\n## ')[0];
    const codes = [...new Set([...section.matchAll(/`([A-Z_]{4,})`/g)].map(match => match[1]))];
    expect(codes.length).toBeGreaterThan(12);
    for (const code of codes) expect(codeText[code], code).toBeTruthy();
  });
  it('names the method or modifier and keeps unknown codes neutral', () => {
    expect(explainDiagnostic({ code: 'UNSUPPORTED_BLUEPRINT', reason: 'modifier:indexed' })).toContain('->indexed()');
    expect(explainDiagnostic({ code: 'UNSUPPORTED_SCHEMA', reason: 'schema-method:hasTable' })).toContain('Schema::hasTable()');
    expect(explainDiagnostic({ code: 'UNSUPPORTED_BLUEPRINT', reason: 'argument:count:schema.create' })).toContain('（schema.create）');
    expect(explainDiagnostic({ code: 'SOMETHING_NEW' })).toContain('請對照原始碼判斷');
  });
});

describe('R14.2 timeline entries', () => {
  it('reads names and dates from filenames', () => {
    expect(readableName('database/migrations/2015_08_30_125859_create_settings_table.php')).toBe('create settings table');
    expect(stepDate('2015_08_30_125859_create_settings_table.php')).toBe('2015-08-30');
    expect(stepDate('0001_01_01_000000_create_users_table.php')).toBeNull();
    expect(readableName('case.php')).toBe('case');
  });
  it('counts changes and lists the tables a migration touches', () => {
    const result = analyzeProject([
      file(1, "Schema::create('users', function ($t) { $t->id(); });"),
      file(2, "Schema::create('posts', function ($t) { $t->id(); $t->foreignId('user_id')->constrained(); $t->text('body'); });"),
      file(3, "Schema::table('posts', function ($t) { $t->string('title'); $t->dropColumn('body'); });"),
    ]);
    expect(stepDelta(result.migrations[0])).toEqual({ added: 1, changed: 0, removed: 0 });
    expect(stepTables(result.migrations[1]).sort()).toEqual(['posts', 'users']);
    expect(stepDelta(result.migrations[2])).toMatchObject({ added: 1, removed: 1 });
    expect(stepTables(result.migrations[2])).toEqual(['posts']);
  });
  it('falls back to named tables when a migration could not be analyzed', () => {
    const result = analyzeProject([{ ...file(1, ''), source: '<?php return new class {' }]);
    expect(stepDelta(result.migrations[0])).toBeNull();
    expect(stepTables(result.migrations[0])).toEqual([]);
  });
});

describe('R14.3 graph framing', () => {
  it('packs tables without foreign keys into rows instead of one tall column', () => {
    const nodes = Array.from({ length: 30 }, (_, i) => ({ name: `t${String(i).padStart(2, '0')}`, height: 120 }));
    const placed = layeredLayout(nodes, [{ from: 't00', to: 't01' }], NODE_WIDTH);
    expect(placed.width / placed.height).toBeGreaterThan(1);
    const xs = new Set([...placed.positions.values()].map(at => at.x));
    expect(xs.size).toBeGreaterThan(3);
    // Linked tables still keep the child-left-of-parent order inside their group.
    expect(placed.positions.get('t00')!.x).toBeLessThan(placed.positions.get('t01')!.x);
    expect(placed.routes.has(JSON.stringify(['t00', 't01']))).toBe(true);
  });
  it('is deterministic regardless of input order', () => {
    const nodes = Array.from({ length: 8 }, (_, i) => ({ name: `n${i}`, height: 60 + i * 10 }));
    const a = layeredLayout(nodes, [], NODE_WIDTH), b = layeredLayout([...nodes].reverse(), [], NODE_WIDTH);
    const sorted = (map: Map<string, unknown>) => [...map].sort((x, y) => x[0] < y[0] ? -1 : 1);
    expect(sorted(a.positions)).toEqual(sorted(b.positions));
  });
  it('frames the changed tables in the middle of the canvas', () => {
    const result = analyzeProject(Array.from({ length: 9 }, (_, i) => file(i + 1, `Schema::create('table_${i}', function ($t) { $t->id(); });`)));
    const layout = analysisLayout(result);
    const view = fitTables(layout, [result.finalSchema], ['table_4'], 600);
    const at = layout.positions.get('table_4')!;
    const centre = { x: (at.x + NODE_WIDTH / 2) * view.zoom + view.pan.x, y: view.pan.y + at.y * view.zoom };
    expect(Math.abs(centre.x - 600)).toBeLessThan(1);
    expect(centre.y).toBeGreaterThan(0); expect(centre.y).toBeLessThan(600);
    expect(view.zoom).toBeLessThanOrEqual(1.25);
    const all = fitTables(layout, [result.finalSchema], [], 600);
    expect(all.zoom).toBeLessThan(view.zoom);
  });
});

// R14.4: words people see must describe the structure, not the implementation.
const BANNED = /DTO|\bcore\b|literal|序列化|快照|Before|After|SchemaState|SchemaDiff|AtomicOperation|ProjectAnalysis|diff 未知|operations/;
const visibleText = (html: string) => html.replace(/<pre[\s\S]*?<\/pre>/g, ' ').replace(/<code>[\s\S]*?<\/code>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ');

describe('R14 one workbench layout and plain wording', () => {
  const files = [
    file(1, "Schema::create('users', function ($t) { $t->id(); $t->string('name'); });"),
    file(2, "Schema::table('users', function ($t) { $t->string('nickname'); if ($x) { $t->string('maybe'); } });"),
    file(3, "Schema::rename('users', 'members');"),
    { ...file(4, ''), source: '<?php return new class {' },
  ];
  const result = analyzeProject(files);
  const results = renderToStaticMarkup(createElement(ProjectResults, { result, files, selected: 0, onSelect: () => {}, onEdit: () => {} }));

  it('renders one three-column workbench with no layout switch', () => {
    expect(results).toContain('aria-label="時間軸"'); expect(results).toContain('aria-label="結構圖"'); expect(results).toContain('aria-label="這一份的內容"');
    expect(results).not.toContain('以檔案為主'); expect(results).not.toContain('畫布優先'); expect(results).not.toContain('首要問題');
    for (const tab of ['變更', '待確認', '資料表', 'PHP']) expect(results).toMatch(new RegExp(`role="tab"[^>]*>${tab}`));
    expect(results).toContain('aria-label="前一份 migration"'); expect(results).toContain('aria-label="下一份 migration"');
    expect(results).toContain('>相關的表</button>'); expect(results).toContain('>全部表</button>');
    // Initial and final structure are the first and last timeline entries.
    const list = results.slice(results.indexOf('aria-label="migration 時間軸"'));
    expect(list.indexOf('初始結構')).toBeLessThan(list.indexOf('case 1'));
    expect(list.indexOf('最終結構')).toBeGreaterThan(list.indexOf('case 4'));
  });

  it('shows status counts as filter chips instead of a banner', () => {
    expect(results).toMatch(/class="chip applied" aria-pressed="false">[^]*?2 已套用/);
    expect(results).toMatch(/class="chip inferred" aria-pressed="false">[^]*?1 推定/);
    expect(results).toMatch(/class="chip failed" aria-pressed="false">[^]*?1 無法分析/);
    expect(results).not.toContain('summary-card');
  });

  it('keeps developer terms out of the visible text', () => {
    const r = (index: number, side: 'before' | 'after' | 'diff') => workspaceReading(result, { kind: 'migration', index, side });
    const pieces = [
      results,
      renderToStaticMarkup(createElement(App)),
      renderToStaticMarkup(createElement(ReviewList, { items: result.diagnostics, files, result, onEdit: () => {}, onStep: () => {}, currentIndex: 0 })),
      ...result.migrations.map((step, index) => renderToStaticMarkup(createElement(MigrationReading, { step, index, analysis: result, onSource: () => {}, onObject: () => {}, onSources: () => {} }))),
      ...(['before', 'after', 'diff'] as const).flatMap(side => [1, 2, 3].map(index => renderToStaticMarkup(createElement(WorkspaceDetails, { choice: r(index, side).choice, selection: { table: 'users', column: 'nickname' }, request: 0, analysis: result, step: r(index, side).step, currentIndex: index, onSource: () => {}, onSources: () => {} })))),
      renderToStaticMarkup(createElement(RelatedChanges, { result, query: { table: 'users' }, onQuery: () => {}, onStep: () => {}, onSource: () => {} })),
      renderToStaticMarkup(createElement(OperationSourcePanel, { hit: operationSources(result, { table: 'users' })[0], files, onBack: () => {} })),
      renderToStaticMarkup(createElement(ProjectExports, { result })),
    ];
    for (const html of pieces) expect(visibleText(html)).not.toMatch(BANNED);
  });

  it('hides empty sections instead of showing a zero count', () => {
    const clean = analyzeProject([files[0]]);
    const html = renderToStaticMarkup(createElement(ProjectResults, { result: clean, files: [files[0]], selected: 0, onSelect: () => {}, onEdit: () => {} }));
    expect(html).not.toMatch(/· 0</); expect(html).not.toContain('all-diagnostics'); expect(html).not.toContain('tab-count');
  });

  it('explains a diagnostic in words with the PHP around it and the original code in small print', () => {
    const inferred = analyzeProject([file(1, "Schema::create('settings', function ($t) {\n      $t->string('key')->indexed();\n    });")]);
    const html = renderToStaticMarkup(createElement(ReviewList, { items: inferred.migrations[0].diagnostics, files: [file(1, "Schema::create('settings', function ($t) {\n      $t->string('key')->indexed();\n    });")], result: inferred }));
    expect(html).toContain('欄位後面接的 -&gt;indexed() 無法分析');
    expect(html).toContain('source-line highlighted');
    expect(html).toContain('<code>UNSUPPORTED_BLUEPRINT · modifier:indexed</code>');
  });
});
