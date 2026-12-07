import { describe, expect, it } from 'vitest';
import { analyzeMigration, analyzeProject, applyOperations, emptySchema, type MigrationFile, type SchemaState } from '../src/index.js';

// R12.2: Schema::has* conditions are decided at replay time against the schema that exists then.
// Expected values follow Laravel: the condition is evaluated once when the `if` runs, and
// hasColumn/hasColumns compare names case-insensitively.
const wrap = (body: string) => `<?php use Illuminate\\Support\\Facades\\Schema; return new class extends Migration { function up() { ${body} } };`;
/** Files replay in the order given. */
const project = (...bodies: string[]) => analyzeProject(bodies.map((body, i): MigrationFile => ({ filename: `2026_01_01_${String(i).padStart(6, '0')}_m.php`, source: wrap(body) })));
const createUsers = "Schema::create('users', function ($table) { $table->string('name'); $table->string('email'); $table->unique('email'); });";
const columns = (schema: SchemaState | null, table: string) => Object.keys(schema!.tables[table].columns);

describe('R12.2 guard analysis', () => {
  it('keeps one guard id on every operation of a guarded Schema::create, without marking it inferred', () => {
    const result = analyzeMigration(wrap(`if (!Schema::hasTable('users')) { ${createUsers} }`));
    expect(result.status).toBe('complete');
    expect(result.diagnostics).toEqual([]);
    expect(result.operations.map(op => op.kind)).toEqual(['createTable', 'addColumn', 'addColumn', 'addIndex']);
    const ids = new Set(result.operations.map(op => op.guards?.map(guard => guard.id).join()));
    expect(ids.size).toBe(1);
    expect(result.operations[0].guards).toEqual([{ id: 1, holds: true, checks: [{ kind: 'hasTable', table: 'users', expect: false }], source: { file: 'migration.php', line: 1, column: expect.any(Number) } }]);
    expect(result.operations.some(op => op.inferred)).toBe(false);
  });

  it('reads &&, negation, elseif and else as PHP does', () => {
    const result = analyzeMigration(wrap(`
      if (Schema::hasColumn('users', 'nick') && !Schema::hasColumn('users', 'nickname')) { Schema::table('users', function ($t) { $t->renameColumn('nick', 'nickname'); }); }
      elseif (Schema::hasColumns('users', ['a', 'b'])) { Schema::drop('a'); }
      else { Schema::drop('b'); }`));
    expect(result.status).toBe('complete');
    const [rename, dropA, dropB] = result.operations;
    const first = [{ kind: 'hasColumns', table: 'users', columns: ['nick'], expect: true }, { kind: 'hasColumns', table: 'users', columns: ['nickname'], expect: false }];
    const second = [{ kind: 'hasColumns', table: 'users', columns: ['a', 'b'], expect: true }];
    expect(rename.guards!.map(({ id, holds, checks }) => ({ id, holds, checks }))).toEqual([{ id: 1, holds: true, checks: first }]);
    expect(dropA.guards!.map(({ id, holds }) => ({ id, holds }))).toEqual([{ id: 1, holds: false }, { id: 2, holds: true }]);
    expect(dropB.guards!.map(({ id, holds }) => ({ id, holds }))).toEqual([{ id: 1, holds: false }, { id: 2, holds: false }]);
  });

  it('understands guards inside a Blueprint closure, nested under an outer guard', () => {
    const result = analyzeMigration(wrap(`if (Schema::hasTable('users')) { Schema::table('users', function ($table) {
      if (!Schema::hasColumn('users', 'age')) { $table->integer('age'); } }); }`));
    expect(result.status).toBe('complete');
    expect(result.operations).toHaveLength(1);
    expect(result.operations[0].guards!.map(guard => [guard.id, guard.checks[0].kind])).toEqual([[1, 'hasTable'], [2, 'hasColumns']]);
  });

  it('leaves any other condition to the R12.1 inference path', () => {
    for (const condition of ["Schema::hasTable('a') || Schema::hasTable('b')", "!(Schema::hasTable('a') && Schema::hasTable('b'))", "config('x')", "Schema::hasColumn('users', $name)", "Schema::hasIndex('users', 'x', 'fulltext')"]) {
      const result = analyzeMigration(wrap(`if (${condition}) { Schema::drop('users'); }`));
      expect(result.status, condition).toBe('inferred');
      expect(result.diagnostics.map(d => d.reason), condition).toEqual(['statement:control-flow']);
      expect(result.operations[0].inferred, condition).toBe(true);
      expect(result.operations[0].guards, condition).toBeUndefined();
    }
  });
});

describe('R12.2 guard replay', () => {
  it('evaluates a guard once, so a guarded create keeps its columns and a repeated one is left out', () => {
    const guarded = `if (!Schema::hasTable('users')) { ${createUsers} }`;
    const result = project(guarded, guarded);
    expect(result.migrations.map(m => m.status)).toEqual(['applied', 'applied']);
    expect(result.diagnostics).toEqual([]);
    expect(result.migrations[0].guardedOut).toBeUndefined();
    expect(result.migrations[1].guardedOut).toEqual([0, 1, 2, 3]);
    expect(columns(result.finalSchema, 'users')).toEqual(['name', 'email']);
    expect(result.migrations[1].schemaAfter).toEqual(result.migrations[1].schemaBefore);
    expect(result.uncertainTables).toEqual([]);
    expect(result.complete).toBe(true);
  });

  it('takes the else branch when the condition is false, comparing column names case-insensitively', () => {
    const body = (column: string) => `Schema::table('users', function ($t) { if (Schema::hasColumn('users', '${column}')) { $t->renameColumn('name', 'full_name'); } else { $t->string('nickname'); } });`;
    const taken = project(createUsers, body('NAME'));
    expect(columns(taken.finalSchema, 'users').sort()).toEqual(['email', 'full_name']);
    expect(taken.migrations[1].guardedOut).toEqual([1]);
    const other = project(createUsers, body('missing'));
    expect(columns(other.finalSchema, 'users')).toEqual(['name', 'email', 'nickname']);
    expect(other.migrations[1].guardedOut).toEqual([0]);
    expect(other.migrations.map(m => m.status)).toEqual(['applied', 'applied']);
  });

  it('matches hasIndex by name or by ordered columns, and a primary index counts as unique', () => {
    const drop = (args: string) => `if (Schema::hasIndex('users', ${args})) { Schema::drop('users'); }`;
    const withPrimary = "Schema::table('users', function ($t) { $t->primary('name'); });";
    const dropped = (args: string, extra: string[] = []) => !project(createUsers, ...extra, drop(args)).finalSchema!.tables.users;
    expect(dropped("'users_email_unique'")).toBe(true);
    expect(dropped("['email']")).toBe(true);
    expect(dropped("['email'], 'unique'")).toBe(true);
    expect(dropped("['email'], 'primary'")).toBe(false);
    expect(dropped("['name'], 'unique'", [withPrimary])).toBe(true);
    expect(dropped("'other_name'")).toBe(false);
    expect(dropped("['email', 'name']")).toBe(false);
  });

  it('applies every branch when the guard reads an uncertain table, and says so', () => {
    const uncertain = ("foreach ([1] as $i) { Schema::table('users', function ($t) { $t->string('age'); }); }");
    const guarded = (`Schema::table('users', function ($t) {
      if (!Schema::hasColumn('users', 'age')) { $t->string('age'); } else { $t->string('age_note'); } });`);
    const result = project(createUsers, uncertain, guarded);
    const step = result.migrations[2];
    expect(step.status).toBe('inferred');
    expect(step.guardedOut).toBeUndefined();
    expect(step.diagnostics.map(d => [d.phase, d.code, d.level, d.table, d.source.line])).toEqual([
      ['replay', 'SCHEMA_GUARD_UNDECIDED', 'inferred', 'users', 2],
      ['replay', 'SCHEMA_REPLAY_SKIPPED', 'inferred', 'users', 2],
    ]);
    expect(step.diagnostics.filter(d => d.code === 'SCHEMA_GUARD_UNDECIDED')).toHaveLength(1);
    expect(columns(result.finalSchema, 'users')).toEqual(['name', 'email', 'age', 'age_note']);
    expect(result.uncertainTables).toEqual(['users']);
  });

  it('decides guards against the initial schema when applyOperations is called directly', () => {
    const { operations } = analyzeMigration(wrap(`if (!Schema::hasTable('users')) { ${createUsers} }`));
    expect(Object.keys(applyOperations(emptySchema(), operations).tables)).toEqual(['users']);
    const existing: SchemaState = { tables: { users: { name: 'users', columns: {}, indexes: {}, foreignKeys: {} } } };
    expect(applyOperations(existing, operations)).toEqual(existing);
  });
});
