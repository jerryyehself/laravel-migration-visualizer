import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { WorkspaceDetails } from '../src/components/WorkspaceDetails';
import { ProjectResults } from '../src/components/ProjectResults';
import { OperationSources, OperationSourcePanel } from '../src/components/OperationSources';
import { workspaceReading } from '../src/workspace-reading';
const files=[{filename:'2026_10_11_000001_a.php',source:"<?php return new class extends Migration{function up(){Schema::create('users',function($t){$t->string('name');});}};"},{filename:'2026_10_11_000002_b.php',source:"<?php return new class extends Migration{function up(){Schema::table('users',function($t){$t->string('nickname');});}};"}];
const result=analyzeProject(files);
describe('R8.5 discoverable details and advanced boundaries',()=>{
 it('lists complete sources exactly once in comparison, after both own-side structures',()=>{
  const r=workspaceReading(result,{kind:'migration',index:1,side:'diff'});
  const html=renderToStaticMarkup(createElement(WorkspaceDetails,{choice:r.choice,selection:{table:'users',column:'nickname'},request:0,analysis:result,step:r.step,currentIndex:1,onSource:()=>{}}));
  expect(html.match(/class="operation-source-list"/g)).toHaveLength(1);
  expect(html).toContain('這個時點沒有欄位 nickname');expect(html).toContain('<h6>nickname <span class="muted">string</span></h6>');
  expect(html.indexOf('外鍵 ·')).toBeLessThan(html.indexOf('workspace-sources'));
 });
 it('retains a source lookup for a name missing in the current known schema',()=>{
  const r=workspaceReading(result,{kind:'initial'});
  const html=renderToStaticMarkup(createElement(WorkspaceDetails,{choice:r.choice,selection:{table:'users',column:'nickname'},request:0,analysis:result,step:null,currentIndex:-1,onSource:()=>{}}));
  expect(html).toContain('這個時點沒有資料表 users');expect(html).toContain('操作來源 users.nickname');expect(html).toContain('在目前這一份之後');
 });
 it('marks future sources separately from static applied status without filtering order',()=>{
  const html=renderToStaticMarkup(createElement(OperationSources,{result,query:{table:'users'},currentIndex:0,onSource:()=>{}}));
  expect(html).toContain('第 1 份 · a · createTable · users</span>');expect(html).toContain('第 2 份 · b · addColumn · users.nickname (string) · 在目前這一份之後');
  expect(html.indexOf('第 1 份')).toBeLessThan(html.indexOf('第 2 份'));
 });
 it('preserves inferred and applied status even when sources are later than the current time',()=>{
  const r=analyzeProject([files[0],{filename:files[1].filename,source:"<?php return new class extends Migration{function up(){Schema::table('users',function($t){$t->dropColumn('missing');});}};"},{filename:'2026_10_11_000003_c.php',source:files[1].source}]);
  const html=renderToStaticMarkup(createElement(OperationSources,{result:r,query:{table:'users'},currentIndex:0,onSource:()=>{}}));
  expect(html).toContain('推定：已套用可識別的部分 · 與當時結構衝突，已略過 · 在目前這一份之後');expect(html).toContain('第 3 份 · c · addColumn · users.nickname (string) · 在目前這一份之後');expect(html.match(/在目前這一份之後/g)).toHaveLength(2);
 });
 it('keeps advanced closed, both exports and full DTO available, with explicit final table time',()=>{
  const html=renderToStaticMarkup(createElement(ProjectResults,{result,files,selected:0,onSelect:()=>{},onEdit:()=>{}}));
  expect(html).toContain('<section id="full-data" class="full-data" aria-label="匯出與完整資料" hidden="">');
  expect(html).toContain('下載完整分析 JSON');expect(html).toContain('下載最終 Schema JSON');expect(html).toContain('分析結果 JSON');
  expect(html).toContain('<details><summary>最終結構表格</summary>');
  // Nothing to confirm: the section is left out rather than shown with a zero count.
  expect(html).not.toContain('all-diagnostics');
 });
 it('keeps the inferred status primary and the final schema marked but downloadable (R12)',()=>{
  const inferred=analyzeProject([...files,{filename:'2026_10_11_000003_c.php',source:"<?php return new class extends Migration{function up(){Schema::drop('missing');}};"}]);
  const html=renderToStaticMarkup(createElement(ProjectResults,{result:inferred,files,selected:0,onSelect:()=>{},onEdit:()=>{}}));
  expect(html.indexOf('1 推定')).toBeLessThan(html.indexOf('full-data'));
  expect(html).toContain('2 已套用');expect(html).toContain('請自行判斷');
  expect(html).toContain('最終結構表格（含推定部分）');expect(html).not.toContain('disabled="">下載最終 Schema JSON');expect(html.match(/class="all-diagnostics"/g)).toHaveLength(1);
 });
 it('does not guess a source file when filenames are ambiguous',()=>{
  const hit={migrationIndex:0,operationIndex:0,filename:files[0].filename,status:'applied' as const,operation:result.migrations[0].analysis.operations[0],source:{file:files[0].filename,line:1,column:1}};
  const html=renderToStaticMarkup(createElement(OperationSourcePanel,{hit,files:[files[0],files[0]],onBack:()=>{}}));
  expect(html).toContain('找不到唯一對應的輸入檔');expect(html).not.toContain('結構操作 PHP 片段');
 });
});
