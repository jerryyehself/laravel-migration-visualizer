import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeMigration, analyzeProject } from '../src/index.js';
const php=(body:string,method='table')=>`<?php return new class extends Migration { function up() { Schema::${method}('tags', function($t) { ${body} }); } };`;
const file=(day:number,body:string,method='table')=>({filename:`2026_10_0${day}_000000_tags.php`,source:php(body,method)});
describe('explicit numeric morph helpers',()=>{
  it.each(['numericMorphs','nullableNumericMorphs'])('expands %s in column/index order without inventing a foreign key',method=>{
    const r=analyzeMigration(php(`$t->${method}('taggable');`),'morph.php');
    expect(r.complete).toBe(true);
    expect(r.operations).toMatchObject([
      {kind:'addColumn',column:{name:'taggable_type',type:'string',length:255,nullable:method.startsWith('nullable')}},
      {kind:'addColumn',column:{name:'taggable_id',type:'bigInteger',unsigned:true,nullable:method.startsWith('nullable')}},
      {kind:'addIndex',index:{name:'tags_taggable_type_taggable_id_index',type:'index',columns:['taggable_type','taggable_id']}},
    ]);
    expect(r.operations.every(o=>JSON.stringify(o.source)===JSON.stringify(r.operations[0].source))).toBe(true);
  });
  it.each(["'taggable'","'taggable',null","'taggable','custom'"])('supports omitted/null/custom index name %s',args=>{
    const r=analyzeProject([file(1,`$t->numericMorphs(${args});`,'create')]);
    expect(r.complete).toBe(true);
    expect(Object.keys(r.finalSchema!.tables.tags.indexes)).toEqual([args.includes('custom')?'custom':'tags_taggable_type_taggable_id_index']);
    expect(r.finalSchema!.tables.tags.foreignKeys).toEqual({});
  });
  it.each(['',"''",'null',"['taggable']",'$name',"'taggable',false","'taggable',''","'taggable',null,'after'"])('rejects unsupported arguments %s',args=>{
    const r=analyzeMigration(php(`$t->numericMorphs(${args});`));expect(r.complete).toBe(false);expect(r.operations).toEqual([]);
  });
  it.each(["$t->numericMorphs('x')->nullable();","$t->nullableNumericMorphs('x')->index();","$t->numericMorphs('x')->change();","$t->morphs('x');","$t->nullableMorphs('x');"])('rejects modifiers and runtime-dependent helpers %s',body=>{
    const r=analyzeMigration(php(body));expect(r.complete).toBe(false);expect(r.operations).toEqual([]);
  });
  it('adds both columns but skips the index if the generated index name already exists (R12)',()=>{
    const initial=analyzeProject([file(1,"$t->string('keep')->index('tags_taggable_type_taggable_id_index');",'create')]).finalSchema!;
    const r=analyzeProject([file(2,"$t->numericMorphs('taggable');"),file(3,"$t->string('later');")],{initialSchema:initial});
    expect(r.migrations.map(m=>m.status)).toEqual(['inferred','applied']);
    expect(r.diagnostics).toMatchObject([{code:'SCHEMA_REPLAY_SKIPPED',operationIndex:2}]);
    expect(Object.keys(r.finalSchema!.tables.tags.columns)).toEqual(['keep','taggable_type','taggable_id','later']);
    expect(r.finalSchema!.tables.tags.indexes).toEqual(initial.tables.tags.indexes);
  });
  it('skips only the colliding second column; the index is built on the existing one',()=>{
    const initial=analyzeProject([file(1,"$t->integer('taggable_id');",'create')]).finalSchema!;
    const r=analyzeProject([file(2,"$t->numericMorphs('taggable');")],{initialSchema:initial});
    expect(r.diagnostics).toMatchObject([{code:'SCHEMA_REPLAY_SKIPPED',operationIndex:1}]);
    expect(r.finalSchema!.tables.tags.columns.taggable_id).toEqual(initial.tables.tags.columns.taggable_id);
    expect(r.finalSchema!.tables.tags.indexes.tags_taggable_type_taggable_id_index.columns).toEqual(['taggable_type','taggable_id']);
  });
  it('isolates successful snapshots and compound index arrays',()=>{
    const r=analyzeProject([file(1,"$t->string('keep');",'create'),file(2,"$t->numericMorphs('__proto__','constructor');")]);
    expect(r.complete).toBe(true);expect(Object.hasOwn(r.finalSchema!.tables.tags.indexes,'constructor')).toBe(true);
    const indexName:string='constructor';
    r.migrations[1].schemaAfter!.tables.tags.indexes[indexName].columns[0]='mutated';
    expect(r.finalSchema!.tables.tags.indexes[indexName].columns).toEqual(['__proto___type','__proto___id']);
    expect(r.migrations[1].schemaBefore!.tables.tags.columns).toEqual({keep:{name:'keep',type:'string',length:255,nullable:false}});
    expect(r.migrations[1].diff!.changes.find(c=>c.kind==='indexAdded')).toMatchObject({after:{columns:['__proto___type','__proto___id']}});
  });
  it('matches the independently authored success golden; a conflicting file replays partially',()=>{
    const root=new URL('./fixtures/numeric-morphs/',import.meta.url),read=(n:string)=>readFileSync(new URL(n,root),'utf8');
    const run=(middle:string)=>analyzeProject(['2026_10_03_000000_later.php',middle,'2026_10_01_000000_create.php'].map(filename=>({filename,source:read(filename)})));
    const view=(r:ReturnType<typeof analyzeProject>)=>({complete:r.complete,appliedCount:r.appliedCount,steps:r.migrations.map(m=>({status:m.status,before:m.schemaBefore,after:m.schemaAfter,diff:m.diff})),finalSchema:r.finalSchema,lastValidSchema:r.lastValidSchema,diagnosticCodes:r.diagnostics.map(d=>d.code)});
    expect(view(run('2026_10_02_000000_add.php'))).toEqual(JSON.parse(read('success.golden.json')));
    // Hand-derived (R12): the morph pair and its index are added, dropColumn('missing') is skipped.
    const partial=run('2026_10_02_000000_bad.php');
    expect(partial.migrations.map(m=>m.status)).toEqual(['applied','inferred','applied']);
    expect(partial.diagnostics.map(d=>[d.code,d.operationIndex])).toEqual([['SCHEMA_REPLAY_SKIPPED',3]]);
    expect(Object.keys(partial.finalSchema!.tables.tags.columns)).toEqual(['keep','taggable_type','taggable_id','later']);
    expect(Object.keys(partial.finalSchema!.tables.tags.indexes)).toEqual(['tags_taggable_type_taggable_id_index']);
  });
});
