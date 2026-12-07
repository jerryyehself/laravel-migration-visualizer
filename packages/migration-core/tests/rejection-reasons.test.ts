import { describe, expect, it } from 'vitest';
import { analyzeMigration, analyzeProject } from '../src/index.js';

const migration = (up: string, imports = '') => `<?php
use Illuminate\\Database\\Migrations\\Migration;
use Illuminate\\Database\\Schema\\Blueprint;
use Illuminate\\Support\\Facades\\Schema;
${imports}
return new class extends Migration {
  public function up(): void {
    ${up}
  }
};`;
const inTable = (body: string, method = 'table') => migration(`Schema::${method}('users', function (Blueprint $table) {
      ${body}
    });`);
const reasons = (source: string) => analyzeMigration(source, 'r.php').diagnostics.map(d => d.reason);

describe('structured rejection reasons', () => {
  it.each([
    ['DB::update(\'update users set a = 1\');', 'statement:db'],
    ['\\Illuminate\\Support\\Facades\\DB::statement(\'x\');', 'statement:db'],
    ['if (app()->isLocal()) { Schema::drop(\'users\'); }', 'statement:control-flow'],
    ['Schema::connection(\'other\')->create(\'a\', function (Blueprint $t) { $t->id(); });', 'statement:schema-chain'],
    ['Artisan::call(\'db:seed\');', 'statement:static-call'],
    ['$this->seed();', 'statement:method-call'],
    ['seed_users();', 'statement:function-call'],
    ['$name = \'users\';', 'statement:assignment'],
    ['echo 1;', 'statement:other'],
  ])('classifies the up() statement %s', (statement, reason) => {
    expect(reasons(migration(statement))).toEqual([reason]);
  });

  it('resolves an aliased DB facade', () => {
    expect(reasons(migration('Database::statement(\'x\');', 'use Illuminate\\Support\\Facades\\DB as Database;'))).toEqual(['statement:db']);
    // R12.3: an aliased DB::table data operation is skipped, not counted as a blocker.
    expect(reasons(migration('Database::table(\'a\')->delete();', 'use Illuminate\\Support\\Facades\\DB as Database;'))).toEqual([]);
  });

  it.each([
    ['Schema::hasColumn(\'users\', \'id\');', 'schema-method:hasColumn'],
    ['Schema::create(\'users\', fn (Blueprint $t) => $t->id());', 'schema:closure-shape'],
    ['Schema::rename($from, \'b\');', 'argument:expression:schema.rename'],
    ['Schema::drop();', 'argument:count:schema.drop'],
  ])('classifies the Schema call %s', (statement, reason) => {
    expect(reasons(migration(statement))).toEqual([reason]);
  });

  it.each([
    ['$table->morphs(\'taggable\');', 'inference:morph-key-type'],
    ['$table->vector();', 'blueprint-method:vector'],
    ['$table->string(\'email\')->collation(\'utf8mb4_bin\');', 'modifier:collation'],
    ['$table->foreignId(\'user_id\')->constrained()->nullable();', 'foreign-modifier:nullable'],
    ['$table->string(\'code\', self::LENGTH);', 'argument:expression:string'],
    ['$table->string(\'code\')->default(PHP_EOL);', 'argument:expression:default'],
    ['$table->integer(\'n\')->default(010);', 'argument:numeric-format:default'],
    ['$table->index([\'k\' => \'a\']);', 'argument:array-shape:index'],
    ['$table->string(\'a\', 1, 2);', 'argument:count:string'],
    ['$table->decimal(\'p\', 2, 5);', 'argument:value:decimal'],
    ['$table->foreign(\'u\')->references(\'id\')->on(\'users\')->onDelete(\'explode\');', 'argument:value:onDelete'],
    ['$table->morphs(\'m\')->default($value);', 'argument:expression:default'],
    ['$table->string(\'a\')->charset($charset);', 'modifier:charset'],
    ['$table->string(\'a\')->default(DB::raw(\'NOW()\'));', 'argument:expression:default'],
    ['$table->dropColumn(\'a\')->nullable();', 'combination:command-modifiers:dropColumn'],
    ['$table->string(\'a\')->unique()->index();', 'combination:multiple-fluent-indexes:string'],
    ['$table->string(\'a\')->useCurrent();', 'combination:current-time-type:useCurrent'],
    ['$table->foreignId(\'owner_id\')->constrained();', 'inference:referenced-table:constrained'],
    ['if (true) { $table->id(); }', 'blueprint:control-flow'],
    ['$other->id();', 'blueprint:indirect-call'],
  ])('classifies the Blueprint statement %s', (statement, reason) => {
    expect(reasons(inTable(statement))).toEqual([reason]);
  });

  it('distinguishes change() restrictions', () => {
    expect(reasons(inTable('$table->string(\'a\')->change();', 'create'))).toEqual(['combination:change-outside-table:string']);
    expect(reasons(inTable('$table->id()->change();'))).toEqual(['combination:change-unsupported-definition:id']);
    expect(reasons(inTable('$table->string(\'a\')->unique()->change();'))).toEqual(['combination:change-with-index:string']);
  });

  it('keeps the unsupported method as the reason when its name argument is also invalid', () => {
    const [diagnostic] = analyzeMigration(inTable('$table->vector();'), 'r.php').diagnostics;
    // The message still reports the first failed check, as before reasons existed.
    expect(diagnostic).toMatchObject({ code: 'UNSUPPORTED_BLUEPRINT', reason: 'blueprint-method:vector', message: 'Expected a non-empty string.' });
  });

  it('labels file-level failures', () => {
    expect(reasons('<?php class {')).toEqual(['parse:error']);
    expect(reasons('<?php echo 1;')).toEqual(['migration:count']);
  });

  it('reproduces the first blockers recorded for the R1 real-project baseline', () => {
    // Laravel.io's Blueprint::after() callback is supported since R11.1; malformed forms keep the reason.
    expect(reasons(inTable('$table->after(\'body\', function (Blueprint $table) { $table->string(\'hero\'); });'))).toEqual([]);
    expect(reasons(inTable('$table->after(\'body\');'))).toEqual(['blueprint-method:after']);
    // BookStack: a data write in up(); skipped without a diagnostic since R12.3.
    expect(reasons(migration('DB::table(\'users\')->insert([\'name\' => \'Admin\']);'))).toEqual([]);
  });

  it('copies reasons into project diagnostics, but not into replay diagnostics', () => {
    const project = analyzeProject([
      { filename: '2026_01_01_000000_create.php', source: inTable('$table->id();', 'create') },
      { filename: '2026_01_02_000000_after.php', source: inTable('$table->string(\'x\')->charset(\'utf8\');') },
      { filename: '2026_01_03_000000_later.php', source: inTable('$table->string(\'y\');') },
    ]);
    expect(project.diagnostics.map(d => [d.phase, d.code, d.reason])).toEqual([
      ['analysis', 'UNSUPPORTED_BLUEPRINT', 'modifier:charset'],
    ]);
    const replay = analyzeProject([{ filename: '2026_01_01_000000_missing.php', source: inTable('$table->string(\'x\');') }]);
    expect(replay.diagnostics).toHaveLength(1);
    expect(replay.diagnostics[0]).toMatchObject({ phase: 'replay', code: 'SCHEMA_REPLAY_SKIPPED' });
    expect(replay.diagnostics[0]).not.toHaveProperty('reason');
  });

  it('gives every analysis diagnostic a reason in the category:detail form', () => {
    const sources = [
      inTable('$table->morphs(\'m\'); $table->string(\'a\')->charset(\'b\'); $table->string($x); if (1) {}'),
      migration('DB::statement(\'x\'); Schema::hasTable(\'a\'); helper();'),
    ];
    for (const source of sources) for (const diagnostic of analyzeMigration(source, 'r.php').diagnostics) {
      expect(diagnostic.reason).toMatch(/^[a-z-]+:[A-Za-z_.-]+(?::[A-Za-z_.]+)?$/);
    }
  });
});
