import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { migrationReading, objectAvailability, operationLabel } from '../src/migration-reading';
const file=(order:number,body:string)=>({filename:`2026_10_09_${String(order).padStart(6,'0')}_read.php`,source:`<?php return new class extends Migration {function up(){${body}}};`});
describe('single migration reading contract',()=>{
  it('distinguishes known no-op, inferred, failed and blocked diffs (R12)',()=>{
    const r=analyzeProject([file(1,"Schema::dropIfExists('missing');"),file(2,"Schema::drop('missing');"),{...file(3,''),source:'<?php return new class {'},file(4,"Schema::dropIfExists('later');")]);
    expect(migrationReading(r.migrations[0],0).changes).toEqual([]);
    // The skipped drop leaves a known, empty change list; the file is still marked inferred.
    expect(migrationReading(r.migrations[1],1)).toMatchObject({status:'inferred',beforeKnown:true,afterKnown:true,changes:[]});
    expect(migrationReading(r.migrations[2],2)).toMatchObject({status:'failed',beforeKnown:true,afterKnown:false,changes:null});
    expect(migrationReading(r.migrations[3],3)).toMatchObject({status:'applied',beforeKnown:true,afterKnown:true,changes:[]});
    const blocked=analyzeProject([{...file(1,"Schema::dropIfExists('later');"),filename:'read.php'}]);
    expect(migrationReading(blocked.migrations[0],0)).toMatchObject({status:'blocked',beforeKnown:false,afterKnown:false,changes:null});
    expect(migrationReading(blocked.migrations[0],0).operations[0].status).toBe('blocked');
  });
  it('keeps explicit rename evidence separate from removed/added structural changes',()=>{
    const r=analyzeProject([file(1,"Schema::create('t',function($t){$t->string('a');});"),file(2,"Schema::table('t',function($t){$t->renameColumn('a','b');});")]);
    const reading=migrationReading(r.migrations[1],1);
    expect(operationLabel(reading.operations[0].operation)).toBe('renameColumn · t.a → b');
    expect(reading.changes?.map(c=>c.kind)).toEqual(['columnRemoved','columnAdded']);
    expect(reading.objects.find(o=>o.column==='a')).toMatchObject({before:'available',after:'object-absent'});
    expect(reading.objects.find(o=>o.column==='b')).toMatchObject({before:'object-absent',after:'available'});
  });
  it('supports each side of table rename without inventing identity',()=>{
    const r=analyzeProject([file(1,"Schema::create('a',function($t){});"),file(2,"Schema::rename('a','b');")]);
    const reading=migrationReading(r.migrations[1],1);
    expect(reading.objects).toContainEqual({table:'a',evidence:'structural',before:'available',after:'object-absent'});
    expect(reading.objects).toContainEqual({table:'b',evidence:'structural',before:'object-absent',after:'available'});
  });
  it('keeps the applied part of an inferred file and marks its operations inferred',()=>{
    const r=analyzeProject([file(1,"Schema::create('t',function($t){$t->string('a');});"),file(2,"Schema::table('t',function($t){$t->string('b');$t->dropColumn('missing');});")]);
    const reading=migrationReading(r.migrations[1],1);
    expect(reading.changes?.map(c=>c.kind)).toEqual(['columnAdded']);
    expect(reading.objects.find(o=>o.column==='b')).toMatchObject({before:'object-absent',after:'available'});
    expect(reading.objects.find(o=>o.column==='missing')).toMatchObject({before:'object-absent',after:'object-absent'});
    expect(reading.operations.every(op=>op.status==='inferred')).toBe(true);
  });
  it('preserves literal prototype names and excludes inherited properties',()=>{
    expect(objectAvailability({tables:{}},{table:'constructor'})).toBe('object-absent');
    const tables=Object.create(null);tables.__proto__={name:'__proto__',columns:{},indexes:{},foreignKeys:{}};
    expect(objectAvailability({tables},{table:'__proto__',column:'constructor'})).toBe('object-absent');
    expect(objectAvailability(null,{table:'anything'})).toBe('snapshot-unknown');
  });
  it('returns stable migration/operation positions and leaves snapshots untouched',()=>{
    const r=analyzeProject([file(1,"Schema::create('t',function($t){$t->integer('a');});")]);const original=JSON.stringify(r);
    const reading=migrationReading(r.migrations[0],0);
    expect(reading.operations.map(op=>[op.migrationIndex,op.operationIndex])).toEqual([[0,0],[0,1]]);
    expect(JSON.stringify(r)).toBe(original);
  });
});
