import { readdirSync,readFileSync } from 'node:fs';
import { describe,expect,it } from 'vitest';
import { analyzeProject,type MigrationFile } from '../src/index.js';
// PHP inputs live in samples/ (shared with the web app); the golden stays with the tests.
const root=new URL('../../../samples/commerce/',import.meta.url);
const files=()=>readdirSync(root).filter(n=>n.endsWith('.php')).map(filename=>({filename,source:readFileSync(new URL(filename,root),'utf8')}));
describe('v1 authored commerce acceptance',()=>{
  it('replays twelve reversed migrations into the independently authored schema',()=>{
    const r=analyzeProject(files().reverse());expect(r.complete).toBe(true);expect(r.appliedCount).toBe(12);expect(r.diagnostics).toEqual([]);
    expect(r.finalSchema).toEqual(JSON.parse(readFileSync(new URL('./fixtures/commerce/final.golden.json',import.meta.url),'utf8')));
    for(let i=1;i<r.migrations.length;i++)expect(r.migrations[i].schemaBefore).toEqual(r.migrations[i-1].schemaAfter);
  });
  // Hand-derived (R12): an extra conflicting or unknown statement in migration ten is only skipped,
  // so the final structure still equals the authored golden and only migration ten is inferred.
  const golden=()=>JSON.parse(readFileSync(new URL('./fixtures/commerce/final.golden.json',import.meta.url),'utf8'));
  it('skips a missing drop in migration ten and still reaches the authored schema',()=>{
    const input=files();input[9].source=input[9].source.replace("$t->dropMorphs('attachable');","$t->dropMorphs('attachable'); $t->dropColumn('missing');");
    const r=analyzeProject(input);expect(r).toMatchObject({appliedCount:11,inferredCount:1,uncertainTables:['attachments']});
    expect(r.migrations.slice(9).map(m=>m.status)).toEqual(['inferred','applied','applied']);
    expect(r.diagnostics).toMatchObject([{code:'SCHEMA_REPLAY_SKIPPED',operationIndex:3,table:'attachments'}]);
    expect(r.finalSchema).toEqual(golden());
  });
  it('ignores an unknown statement without contaminating input files',()=>{
    const input=files();input[9].source=input[9].source.replace("$t->dropMorphs('attachable');","$t->dropMorphs('attachable'); $t->unknownApi();");const original=structuredClone(input);
    const r=analyzeProject(input);expect(r.migrations[9].status).toBe('inferred');expect(input).toEqual(original);
    expect(r.diagnostics).toMatchObject([{phase:'analysis',level:'inferred',table:'attachments'}]);
    expect(r.finalSchema).toEqual(golden());
  });
  it('keeps final schema, snapshots and foreign-key diff payloads independent',()=>{
    const r=analyzeProject(files());r.migrations[3].schemaAfter!.tables.order_items.foreignKeys.order_items_order_id_foreign.columns[0]='mutated';
    expect(r.finalSchema!.tables.order_items.foreignKeys.order_items_order_id_foreign.columns).toEqual(['order_id']);
    expect(r.migrations[3].diff!.changes[0]).toMatchObject({after:{foreignKeys:{order_items_order_id_foreign:{columns:['order_id']}}}});
  });
  it.each([250,1000])('keeps every ordered snapshot in a %i-file synthetic project',count=>{
    const input:MigrationFile[]=Array.from({length:count},(_,i)=>({filename:`2026_10_04_${String(i).padStart(6,'0')}_scale.php`,source:`<?php return new class extends Migration { function up() { Schema::create('t${i}',function($t){$t->string('value');}); } };`}));
    const r=analyzeProject(input.reverse());expect(r.complete).toBe(true);expect(r.appliedCount).toBe(count);expect(Object.keys(r.finalSchema!.tables)).toHaveLength(count);expect(Object.keys(r.migrations[0].schemaAfter!.tables)).toHaveLength(1);expect(r.diagnostics).toEqual([]);
  },30000);
});
