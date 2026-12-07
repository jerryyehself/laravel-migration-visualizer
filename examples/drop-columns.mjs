import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { analyzeProject } from '@lmv/migration-core';
const root = new URL('../packages/migration-core/tests/fixtures/drop-columns/', import.meta.url);
const run = middle => analyzeProject(['2026_10_03_000000_add_later.php',middle,'2026_10_01_000000_create_users.php'].map(filename => ({ filename, source: readFileSync(new URL(filename,root),'utf8') })));
const success = run('2026_10_02_000000_drop_columns.php');
assert.equal(success.complete,true);
assert.deepEqual(Object.keys(success.finalSchema.tables.users.columns),['keep','later']);
assert.deepEqual(success.migrations[1].analysis.operations.map(op => op.column),['b','a']);
const blocked = run('2026_10_02_000000_bad_columns.php');
// R12: a conflict skips only that operation and is marked inferred; later files keep replaying.
assert.deepEqual(blocked.migrations.map(m => m.status),['applied','inferred','applied']);
assert.deepEqual(Object.keys(blocked.finalSchema.tables.users.columns),['b','keep','later']);
console.log(JSON.stringify({ success, blocked },null,2));
