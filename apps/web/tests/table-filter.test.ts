import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { analysisTables, filteredNeighbours, tableFilterIndexes } from '../src/table-filter';

const php = (body: string) => `<?php return new class extends Migration { function up() { ${body} } };`;
const file = (n: number, body: string) => ({ filename: `2026_12_07_00000${n}_m${n}.php`, source: php(body) });

describe('R10.2 table-centred filter', () => {
  const ok = analyzeProject([
    file(1, "Schema::create('users', function ($t) { $t->id(); });"),
    file(2, "Schema::create('posts', function ($t) { $t->id(); });"),
    file(3, "Schema::table('users', function ($t) { $t->string('nickname'); });"),
    file(4, "Schema::rename('posts', 'articles');"),
  ]);

  it('lists every known table name, including rename targets', () => {
    expect(analysisTables(ok)).toEqual(['articles', 'posts', 'users']);
  });

  it('keeps migrations whose operations name the table, in core order', () => {
    expect(tableFilterIndexes(ok, 'users')).toEqual([0, 2]);
    // A rename names both the old and the new table; names are labels, not identities.
    expect(tableFilterIndexes(ok, 'posts')).toEqual([1, 3]);
    expect(tableFilterIndexes(ok, 'articles')).toEqual([3]);
  });

  it('keeps migrations whose effect on the table is unknown or only inferred (R12)', () => {
    const result = analyzeProject([
      file(1, "Schema::create('users', function ($t) { $t->id(); });"),
      file(2, "Schema::table('users', function ($t) { $t->string('x')->charset('utf8'); });"),
      file(3, "Schema::table('users', function ($t) { $t->string('y'); });"),
      { ...file(4, ''), source: '<?php return new class {' },
      file(5, "DB::statement('ALTER TABLE something');"),
      file(6, "Schema::create('posts', function ($t) { $t->id(); });"),
    ]);
    expect(result.migrations.map(m => m.status)).toEqual(['applied', 'inferred', 'applied', 'failed', 'inferred', 'applied']);
    // 2 ignores a column of users only; 4 cannot be read; 5 ignores code that names no table.
    expect(result.migrations[1].analysis.operations).toEqual([]);
    expect(tableFilterIndexes(result, 'users')).toEqual([0, 1, 2, 3, 4]);
    expect(tableFilterIndexes(result, 'posts')).toEqual([3, 4, 5]);
  });

  it('moves to the previous and next migration within the filtered set', () => {
    expect(filteredNeighbours([0, 2, 5], 2)).toEqual({ previous: 0, next: 5 });
    expect(filteredNeighbours([0, 2, 5], 3)).toEqual({ previous: 2, next: 5 });
    expect(filteredNeighbours([0, 2, 5], 5)).toEqual({ previous: 2, next: null });
    expect(filteredNeighbours([0, 2, 5], null)).toEqual({ previous: null, next: 0 });
  });
});
