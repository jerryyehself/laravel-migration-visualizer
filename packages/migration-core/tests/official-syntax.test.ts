import { describe, expect, it } from 'vitest';
import { analyzeMigration, analyzeProject } from '../src/index.js';
import { plural, snake } from '../src/normalize/conventions.js';

// R12.4: official Laravel syntax since 5.5. Expected values follow the Blueprint signatures and
// Laravel's naming conventions; anything that needs the model or app configuration is an inference.
const wrap = (body: string, method = 'table') => `<?php return new class extends Migration { function up() { Schema::${method}('items', function ($t) {\n${body}\n}); } };`;
const analyze = (body: string, method = 'table') => analyzeMigration(wrap(body, method));

describe('integer flags: integer($column, $autoIncrement = false, $unsigned = false)', () => {
  it('reads the unsigned and auto-increment flags of every integer size', () => {
    const result = analyze("$t->integer('a', false, true); $t->bigInteger('b', true); $t->tinyInteger('c', false, false); $t->unsignedSmallInteger('d', true); $t->mediumInteger('e', true, true);", 'create');
    expect(result.status).toBe('complete');
    expect(result.operations.slice(1).map(op => op.kind === 'addColumn' ? op.column : null)).toEqual([
      { name: 'a', type: 'integer', nullable: false, unsigned: true },
      { name: 'b', type: 'bigInteger', nullable: false, autoIncrement: true, primary: true },
      { name: 'c', type: 'tinyInteger', nullable: false },
      { name: 'd', type: 'smallInteger', nullable: false, unsigned: true, autoIncrement: true, primary: true },
      { name: 'e', type: 'mediumInteger', nullable: false, unsigned: true, autoIncrement: true, primary: true },
    ]);
  });

  it('replays integer($column, true, true) exactly like increments($column)', () => {
    const replay = (body: string) => analyzeProject([{ filename: '2026_01_01_000000_a.php', source: wrap(body, 'create') }]).finalSchema;
    expect(replay("$t->integer('id', true, true);")).toEqual(replay("$t->increments('id');"));
  });

  it('rejects non-boolean flags, extra arguments and changing an auto-increment column', () => {
    expect(analyze("$t->integer('a', 1);").diagnostics.map(d => d.reason)).toEqual(['argument:value:integer']);
    expect(analyze("$t->unsignedInteger('a', false, true);").diagnostics.map(d => d.reason)).toEqual(['argument:count:unsignedInteger']);
    expect(analyze("$t->integer('a', true)->change();").diagnostics.map(d => d.reason)).toEqual(['combination:change-unsupported-definition:integer']);
    expect(analyze("$t->integer('a', false, true)->change();").status).toBe('complete');
  });
});

describe('morphs(): Laravel default integer key, reported as an inference', () => {
  it('expands morphs/nullableMorphs like numericMorphs, marked inferred', () => {
    for (const [helper, numeric] of [['morphs', 'numericMorphs'], ['nullableMorphs', 'nullableNumericMorphs']]) {
      const result = analyze(`$t->${helper}('taggable');`);
      const expected = analyze(`$t->${numeric}('taggable');`).operations.map(op => ({ ...op, inferred: true }));
      expect(result.operations).toEqual(expected);
      expect(result.status).toBe('inferred');
      expect(result.diagnostics.map(d => [d.code, d.reason, d.level, d.table, d.source.line])).toEqual([['INFERRED_CONVENTION', 'inference:morph-key-type', 'inferred', 'items', 2]]);
    }
  });
});

describe('foreignIdFor(Model::class, $column = null)', () => {
  it('names the column snake(Model)_id and constrains to the model table, as an inference', () => {
    const result = analyze("$t->foreignIdFor(OrderItem::class)->constrained();");
    expect(result.status).toBe('inferred');
    expect(result.diagnostics.map(d => [d.code, d.reason])).toEqual([['INFERRED_CONVENTION', 'inference:model-key']]);
    expect(result.operations).toMatchObject([
      { kind: 'addColumn', column: { name: 'order_item_id', type: 'bigInteger', unsigned: true, nullable: false }, inferred: true },
      { kind: 'addForeignKey', foreignKey: { name: 'items_order_item_id_foreign', columns: ['order_item_id'], referencedTable: 'order_items', referencedColumns: ['id'] }, inferred: true },
    ]);
  });

  it('keeps an explicit column, explicit table, modifiers and actions', () => {
    const result = analyze("$t->foreignIdFor(\\App\\Models\\Customer::class, 'buyer_id')->nullable()->constrained('clients')->cascadeOnDelete();");
    expect(result.operations).toMatchObject([
      { kind: 'addColumn', column: { name: 'buyer_id', nullable: true }, inferred: true },
      { kind: 'addForeignKey', foreignKey: { columns: ['buyer_id'], referencedTable: 'clients', onDelete: 'cascade' }, inferred: true },
    ]);
    expect(analyze("$t->foreignIdFor(Category::class);").operations).toMatchObject([{ kind: 'addColumn', column: { name: 'category_id' }, inferred: true }]);
  });

  it('accepts ::class only as foreignIdFor\'s model argument', () => {
    expect(analyze("$t->foreignIdFor($model);").diagnostics.map(d => d.reason)).toEqual(['argument:expression:foreignIdFor']);
    expect(analyze("$t->string(User::class);").status).toBe('inferred');
    expect(analyze("$t->string(User::class);").operations).toEqual([]);
  });
});

describe('constrained() without a table follows Laravel\'s convention', () => {
  it.each([
    ["$t->foreignId('user_id')->constrained();", 'users', false],
    ["$t->foreignId('person_id')->constrained();", 'people', true],
    ["$t->foreignId('category_id')->constrained();", 'categories', true],
    ["$t->foreignId('parent_box_id')->constrained();", 'parent_boxes', true],
    // Str::beforeLast keeps the whole name when the reference suffix is absent.
    ["$t->foreignId('user_id')->constrained(null, 'key');", 'user_ids', true],
    ["$t->foreignId('owner_key')->constrained(null, 'key');", 'owners', true],
  ])('%s → %s', (body, table, inferred) => {
    const result = analyze(body);
    expect(result.operations[1]).toMatchObject({ kind: 'addForeignKey', foreignKey: { referencedTable: table } });
    expect(result.status).toBe(inferred ? 'inferred' : 'complete');
    expect(result.operations.every(op => !!op.inferred === inferred)).toBe(true);
  });
});

describe('Schema connection settings', () => {
  it('skips disable/enableForeignKeyConstraints as ignored statements', () => {
    const result = analyzeMigration("<?php return new class extends Migration { function up() {\nSchema::disableForeignKeyConstraints();\nSchema::drop('a');\nSchema::enableForeignKeyConstraints();\n} };");
    expect(result.status).toBe('complete');
    expect(result.ignored).toEqual([2, 4].map(line => ({ reason: 'schema:connection-setting', source: { file: 'migration.php', line, column: 0 } })));
    expect(result.operations.map(op => op.kind)).toEqual(['dropTable']);
    expect(analyzeMigration("<?php return new class extends Migration { function up() { Schema::disableForeignKeyConstraints(true); } };").diagnostics.map(d => d.reason)).toEqual(['argument:count:schema.disableForeignKeyConstraints']);
  });
});

describe('naming conventions', () => {
  it('snakes and pluralizes like Str::snake and Str::plural for common words', () => {
    expect(['OrderItem', 'User', 'HTMLPage', 'Customer2'].map(snake)).toEqual(['order_item', 'user', 'html_page', 'customer2']);
    expect(['user', 'category', 'day', 'box', 'church', 'person', 'order_item', 'equipment', 'bus'].map(plural))
      .toEqual(['users', 'categories', 'days', 'boxes', 'churches', 'people', 'order_items', 'equipment', 'buses']);
  });
});
