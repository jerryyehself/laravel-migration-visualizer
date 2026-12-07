import { describe, expect, it } from 'vitest';
import { analyzeMigration } from '../src/index.js';

// R12.3: DB::table(...) data operations cannot change structure; they are skipped and listed,
// never reported as diagnostics. Hand-written SQL and other DB calls remain inferences.
const wrap = (body: string, use = '') => `<?php ${use} return new class extends Migration { function up() {\n${body}\n} };`;

describe('R12.3 data statements', () => {
  it.each([
    "DB::table('users')->insert(['name' => 'a']);",
    "DB::table('users')->where('id', 1)->update(['name' => 'b']);",
    "$rows = DB::table('users')->get();",
    "$count = DB::table('users')->where('active', true)?->count();",
    "\\Illuminate\\Support\\Facades\\DB::table('users')->delete();",
    "DB::TABLE('users')->truncate();",
  ])('skips %s without a diagnostic', statement => {
    const result = analyzeMigration(wrap(statement));
    expect(result.status).toBe('complete');
    expect(result.complete).toBe(true);
    expect(result.diagnostics).toEqual([]);
    expect(result.ignored).toEqual([{ reason: 'statement:db-table', source: { file: 'migration.php', line: 2, column: 0 } }]);
  });

  it.each([
    ["DB::statement('alter table users add x int');", 'statement:db'],
    ["DB::update('update users set a = 1');", 'statement:db'],
    ["DB::connection('other')->table('users')->delete();", 'statement:db'],
    ["$rows += DB::table('users')->count();", 'statement:assignment'],
    ["foreach (DB::table('users')->get() as $row) { DB::table('users')->delete(); }", 'statement:control-flow'],
    ["Other::table('users')->delete();", 'statement:static-call'],
  ])('keeps %s as an inference', (statement, reason) => {
    const result = analyzeMigration(wrap(statement));
    expect(result.status).toBe('inferred');
    expect(result.diagnostics.map(d => d.reason)).toEqual([reason]);
    expect(result.ignored).toBeUndefined();
  });

  it('lists every skipped statement next to understood Schema calls, including inside guards', () => {
    const result = analyzeMigration(wrap(`Schema::create('a', function ($t) { $t->id(); });
DB::table('a')->insert(['id' => 1]);
if (Schema::hasTable('a')) { DB::table('a')->delete(); }`));
    expect(result.status).toBe('complete');
    expect(result.ignored?.map(item => item.source.line)).toEqual([3, 4]);
    expect(result.operations.map(op => op.kind)).toEqual(['createTable', 'addColumn']);
  });

  it('does not skip a DB::table that is not the DB facade', () => {
    const result = analyzeMigration(wrap("DB::table('a')->delete();", 'use App\\Support\\DB;'));
    expect(result.diagnostics.map(d => d.reason)).toEqual(['statement:static-call']);
  });
});
