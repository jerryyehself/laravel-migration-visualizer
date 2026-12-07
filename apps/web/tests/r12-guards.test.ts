import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { migrationReading } from '../src/migration-reading';
import { operationSources } from '../src/operation-sources';
// R12.2: an operation is syntax evidence; the list says when it did not plainly apply.
const file=(n:number,body:string)=>({filename:`2026_12_07_00000${n}_r12.php`,source:`<?php return new class extends Migration{function up(){${body}}};`});
const result=analyzeProject([
  file(1,"Schema::create('users',function($t){$t->string('name');});"),
  file(2,"if (!Schema::hasTable('users')) { Schema::create('users',function($t){$t->string('name');}); }"),
  file(3,"Schema::table('users',function($t){ foreach ($a as $b) { $t->string('extra'); } $t->dropColumn('missing'); });"),
]);
describe('R12.2 operation notes',()=>{
  it('marks guarded-out, inferred and skipped operations, and leaves applied ones plain',()=>{
    expect(result.migrations.map(m=>m.status)).toEqual(['applied','applied','inferred']);
    expect(migrationReading(result.migrations[0],0).operations.map(o=>o.note)).toEqual([undefined,undefined]);
    expect(migrationReading(result.migrations[1],1).operations.map(o=>o.note)).toEqual(['條件不成立，未套用','條件不成立，未套用']);
    expect(migrationReading(result.migrations[2],2).operations.map(o=>[o.operation.kind,o.note])).toEqual([['addColumn','推定'],['dropColumn','與當時結構衝突，已略過']]);
    expect(operationSources(result,{table:'users',column:'name'}).map(o=>[o.migrationIndex,o.note])).toEqual([[0,undefined],[1,'條件不成立，未套用']]);
  });
});
