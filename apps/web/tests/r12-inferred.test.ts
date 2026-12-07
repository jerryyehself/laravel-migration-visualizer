import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { SchemaGraph } from '../src/components/SchemaGraph';
import { primaryDiagnostic } from '../src/primary-diagnostic';
import { Diagnostics } from '../src/components/ProjectResults';
const file=(n:number,body:string)=>({filename:`2026_12_07_00000${n}_r12.php`,source:`<?php return new class extends Migration{function up(){${body}}};`});
const result=analyzeProject([
  file(1,"Schema::create('users',function($t){$t->id(); if ($x) { $t->string('maybe'); }}); Schema::create('posts',function($t){$t->id();});"),
  {...file(2,''),source:'<?php return new class {'},
]);
describe('R12 inferred presentation',()=>{
  it('draws inferred tables with the uncertain class and a 推定 badge, others unchanged',()=>{
    const html=renderToStaticMarkup(createElement(SchemaGraph,{schema:result.finalSchema!,uncertain:result.uncertainTables}));
    expect(result.uncertainTables).toEqual(['users']);
    expect(html.match(/class="erd-node  uncertain"/g)).toHaveLength(1);
    expect(html).toContain('>推定</text>');
    expect(html).toContain('users · 推定：結構可能不完整');
    // React 19 renders <title> only with a single string child; earlier tooltips were empty.
    expect(html).toContain('<title>posts</title>');
  });
  it('prefers a file that cannot be analyzed over an inference as the first problem',()=>{
    expect(primaryDiagnostic(result)).toMatchObject({code:'PARSE_ERROR',level:'fatal'});
    const onlyInferred=analyzeProject([result.migrations[0]].map(m=>file(1,'').filename===m.filename?{filename:m.filename,source:file(1,"Schema::create('users',function($t){ if ($x) { $t->id(); } });").source}:m as never));
    expect(primaryDiagnostic(onlyInferred)).toMatchObject({level:'inferred',table:'users'});
  });
  it('labels each diagnostic as 推定 or 無法分析 with its table and line',()=>{
    const html=renderToStaticMarkup(createElement(Diagnostics,{items:result.diagnostics}));
    expect(html).toContain('推定 · PHP 分析 · UNSUPPORTED_BLUEPRINT · users');
    expect(html).toContain('無法分析 · PHP 分析 · PARSE_ERROR');
    expect(html).toContain(`${result.migrations[0].filename}:1`);
  });
});
