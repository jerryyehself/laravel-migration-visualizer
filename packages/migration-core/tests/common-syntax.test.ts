import { describe, expect, it } from 'vitest';
import { analyzeMigration, analyzeProject } from '../src/index.js';

// R11.1: syntax seen across the R9 real-project corpus, implemented from Laravel 12 Blueprint
// (framework 71cf667d43f9cd3f840b1733bb2b7bec65d72282). Expected values are read from that source.
const php = (body: string, method = 'table') => `<?php
use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Support\\Facades\\Schema;
return new class extends Migration { public function up(): void {
  Schema::${method}('users', function (Blueprint $table) { ${body} });
} };`;
const analyze = (body: string, method = 'table') => analyzeMigration(php(body, method), 'm.php');
const columns = (body: string, method = 'table') => analyze(body, method).operations.filter(o => o.kind === 'addColumn').map(o => o.kind === 'addColumn' ? o.column : null);

describe('R11.1 column position modifiers', () => {
  it('accepts ->after() and ->first() without modelling column order', () => {
    const result = analyze("$table->string('nickname')->nullable()->after('name'); $table->integer('rank')->first();");
    expect(result.complete).toBe(true);
    expect(result.operations.map(o => o.kind === 'addColumn' ? o.column : null)).toEqual([
      { name: 'nickname', type: 'string', nullable: true, length: 255 },
      { name: 'rank', type: 'integer', nullable: false },
    ]);
  });

  it('analyzes the columns inside Blueprint::after(column, callback)', () => {
    const result = analyze("$table->after('body', function (Blueprint $inner) { $inner->string('hero')->nullable(); $inner->string('caption')->unique(); });");
    expect(result.complete).toBe(true);
    expect(result.operations.map(o => o.kind)).toEqual(['addColumn', 'addColumn', 'addIndex']);
    expect(result.operations[2]).toMatchObject({ kind: 'addIndex', index: { name: 'users_caption_unique', type: 'unique', columns: ['caption'] } });
  });

  it('accepts a callback that captures the outer Blueprint instead of taking it (Laravel.io style)', () => {
    const result = analyze("$table->after('hero_image', function () use ($table) { $table->string('hero_image_url')->nullable(); });");
    expect(result.complete).toBe(true);
    expect(result.operations).toEqual([expect.objectContaining({ kind: 'addColumn', column: { name: 'hero_image_url', type: 'string', nullable: true, length: 255 } })]);
  });

  it('rejects a parameterless callback that does not capture the Blueprint', () => {
    expect(analyze("$table->after('body', function () use ($other) { $other->string('x'); });").diagnostics.map(d => d.reason)).toEqual(['blueprint-method:after']);
  });

  it('reports unsupported statements inside the callback at their own line', () => {
    const result = analyze("$table->after('body', function (Blueprint $inner) {\n $inner->morphs('owner');\n });");
    expect(result.complete).toBe(false);
    // R12.4: morphs() is an inference from Laravel's default key type, reported at its own line.
    expect(result.diagnostics).toEqual([expect.objectContaining({ code: 'INFERRED_CONVENTION', reason: 'inference:morph-key-type', source: expect.objectContaining({ line: 7 }) })]);
  });

  it.each([
    ["$table->after('body');", 'blueprint-method:after'],
    ["$table->after($column, function (Blueprint $t) { $t->string('x'); });", 'blueprint-method:after'],
    ["$table->after('body', fn (Blueprint $t) => $t->string('x'));", 'blueprint-method:after'],
    ["$table->string('x')->after();", 'argument:count:after'],
    ["$table->string('x')->first('y');", 'argument:count:first'],
  ])('rejects malformed position syntax %s', (body, reason) => {
    expect(analyze(body).diagnostics.map(d => d.reason)).toEqual([reason]);
  });
});

describe('R11.1 column types', () => {
  it('adds float with the Laravel 11+ precision default of 53', () => {
    expect(columns("$table->float('ratio'); $table->float('score', 24);")).toEqual([
      { name: 'ratio', type: 'float', nullable: false, precision: 53 },
      { name: 'score', type: 'float', nullable: false, precision: 24 },
    ]);
  });

  it('reads three or four arguments as the pre-Laravel-11 float(total, places, unsigned) form (R12.4)', () => {
    expect(columns("$table->float('amount', 8, 2); $table->float('rate', 5, 3, true);")).toEqual([
      { name: 'amount', type: 'float', nullable: false, precision: 8, scale: 2 },
      { name: 'rate', type: 'float', nullable: false, precision: 5, scale: 3, unsigned: true },
    ]);
    expect(analyze("$table->float('amount', 2, 8);").diagnostics.map(d => d.reason)).toEqual(['argument:value:float']);
    expect(analyze("$table->float('amount', 8, 2, 1);").diagnostics.map(d => d.reason)).toEqual(['argument:value:float']);
  });

  it('adds ipAddress with its default column name and year columns', () => {
    expect(columns("$table->ipAddress(); $table->ipAddress('last_ip')->nullable(); $table->year('born');")).toEqual([
      { name: 'ip_address', type: 'ipAddress', nullable: false },
      { name: 'last_ip', type: 'ipAddress', nullable: true },
      { name: 'born', type: 'year', nullable: false },
    ]);
  });

  it('adds foreignUuid as a uuid column, with an optional conventional constraint', () => {
    const result = analyze("$table->foreignUuid('team_id'); $table->foreignUuid('user_id')->constrained()->cascadeOnDelete();");
    expect(result.complete).toBe(true);
    expect(result.operations.map(o => o.kind)).toEqual(['addColumn', 'addColumn', 'addForeignKey']);
    expect(result.operations[1]).toMatchObject({ column: { name: 'user_id', type: 'uuid', nullable: false } });
    expect(result.operations[2]).toMatchObject({ foreignKey: { name: 'users_user_id_foreign', columns: ['user_id'], referencedTable: 'users', referencedColumns: ['id'], onDelete: 'cascade' } });
  });

  it('infers an unlisted foreignUuid table from Laravel\'s convention and marks it (R12.4)', () => {
    const result = analyze("$table->foreignUuid('owner_id')->constrained();");
    expect(result.diagnostics.map(d => [d.code, d.reason, d.level])).toEqual([['INFERRED_CONVENTION', 'inference:referenced-table:constrained', 'inferred']]);
    expect(result.operations).toMatchObject([{ kind: 'addColumn', inferred: true }, { kind: 'addForeignKey', foreignKey: { referencedTable: 'owners' }, inferred: true }]);
  });
});

describe('R11.1 case-insensitive Blueprint methods', () => {
  it('resolves Blueprint methods case-insensitively, as PHP does', () => {
    expect(columns("$table->datetime('seen_at')->nullable(); $table->STRING('code', 10);", 'create')).toEqual([
      { name: 'seen_at', type: 'dateTime', nullable: true, precision: 0 },
      { name: 'code', type: 'string', nullable: false, length: 10 },
    ]);
  });

  it('keeps Fluent modifiers case-sensitive, because Laravel stores them as attributes', () => {
    expect(analyze("$table->string('code')->Nullable();").diagnostics.map(d => d.reason)).toEqual(['modifier:Nullable']);
  });

  it('still rejects names that are not Laravel methods in any case', () => {
    expect(analyze("$table->string('slug')->indexed();").diagnostics.map(d => d.reason)).toEqual(['modifier:indexed']);
  });
});

describe('R11.1 across a project', () => {
  it('replays a Laravel.io-style after callback so later files are no longer blocked', () => {
    const project = analyzeProject([
      { filename: '2026_01_01_000000_create_users.php', source: php("$table->id(); $table->string('name');", 'create') },
      { filename: '2026_01_02_000000_add_hero.php', source: php("$table->after('name', function (Blueprint $t) { $t->string('hero')->nullable(); });") },
      { filename: '2026_01_03_000000_add_rank.php', source: php("$table->integer('rank')->after('hero');") },
    ]);
    expect(project.complete).toBe(true);
    expect(Object.keys(project.finalSchema!.tables.users.columns)).toEqual(['id', 'name', 'hero', 'rank']);
  });
});
