import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { analyzeProject, type MigrationSnapshot } from '../../../packages/migration-core/src/index.js';
import { MigrationReading } from '../src/components/MigrationReading';
const file=(n:number,body:string)=>({filename:`2026_10_09_00000${n}_case.php`,source:`<?php return new class extends Migration {function up(){${body}}};`});
const render=(step:MigrationSnapshot)=>renderToStaticMarkup(createElement(MigrationReading,{step,index:0,onSource:()=>{},onObject:()=>{}}));
describe('migration reading presentation',()=>{
  it('distinguishes no-op, inferred, failed and blocked without fake empty diffs (R12)',()=>{
    const r=analyzeProject([file(1,"Schema::dropIfExists('missing');"),file(2,"Schema::drop('missing');"),{...file(3,''),source:'<?php return new class {'}]);
    expect(render(r.migrations[0])).toContain('這一份沒有改變資料表結構');
    expect(render(r.migrations[1])).toContain('step-status inferred');
    expect(render(r.migrations[2])).toContain('這一份無法分析，結構沿用前一份');
    expect(render(r.migrations[2])).toContain('無法列出變更');
    const blocked=analyzeProject([{...file(1,"Schema::drop('later');"),filename:'case.php'}]);
    expect(render(blocked.migrations[0])).toContain('因為檔名無法排序，這一份沒有套用');
    expect(render(blocked.migrations[0])).not.toContain('這一份沒有改變資料表結構');
  });
  it('shows rename and structural changes with unavailable-side reasons',()=>{
    const r=analyzeProject([file(1,"Schema::create('t',function($t){$t->string('a');});"),file(2,"Schema::table('t',function($t){$t->renameColumn('a','b');});")]);
    const html=render(r.migrations[1]);
    expect(html).toContain('renameColumn · t.a → b');expect(html).toContain('移除欄位 a');expect(html).toContain('新增欄位 b');
  });
  it('escapes names and disables missing PHP location',()=>{
    const r=analyzeProject([file(1,"Schema::create('<img>',function($t){});")]);
    r.migrations[0].analysis.operations[0].source=undefined;
    const html=render(r.migrations[0]);expect(html).toContain('&lt;img&gt;');expect(html).not.toContain('<img>');expect(html).toContain('disabled="">位置未知');
  });
});
