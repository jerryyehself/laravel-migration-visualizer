import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { analyzeProject, diffSchemas, emptySchema, orderMigrations, type MigrationFile, type SchemaState } from '../src/index.js';
// PHP inputs live in samples/ (shared with the web app); goldens stay with the tests.
const read = (name: string) => readFileSync(new URL(name.endsWith('.php') ? `../../../samples/project/${name}` : `./fixtures/project/${name}`, import.meta.url), 'utf8');
const fixture = (name: string): MigrationFile => ({ filename: name, source: read(name) });
const createName = '2026_01_01_000000_create_users.php';
const updateName = '2026_01_02_000000_update_users.php';
const reviseName = '2026_01_03_000000_revise_users.php';
const unsupportedName = '2026_01_02_000000_unsupported.php';
const wrap = (body: string) => `<?php return new class extends Migration { function up() { ${body} } };`;
const file = (name: string, body = ''): MigrationFile => ({ filename: `2026_01_01_000000_${name}.php`, source: wrap(body) });
const state = (nullable = false): SchemaState => ({ tables: { users: { name: 'users', indexes: {}, foreignKeys: {}, columns: { name: { name: 'name', type: 'string', nullable, length: 120 } } } } });

describe('filename ordering', () => {
  it('orders by basename, not folder or input position', () => {
    const files = [file('z'), file('a')].map((f, i) => ({ ...f, filename: `${i ? 'z' : 'a'}/${f.filename}` }));
    const original = structuredClone(files);
    expect(orderMigrations(files).files.map(f => f.filename)).toEqual([files[1].filename, files[0].filename]);
    expect(files).toEqual(original);
  });
  it('supports Windows paths, year 0001, and same timestamp suffix ordering', () => {
    const files = [file('b'), file('a'), { filename: 'C:\\migrations\\0001_01_01_000000_create_users.php', source: wrap('') }];
    const result = orderMigrations(files);
    expect(result.diagnostics).toEqual([]);
    expect(result.files.map(f => f.filename)).toEqual([files[2].filename, files[1].filename, files[0].filename]);
  });
  // Laravel's Migrator loads glob('*_*.php'): no date format, but an underscore and a .php suffix.
  it.each(['users.php', 'create-users.php', '2026_01_01_000000_users.txt', '2026_01_01_000000_users.PHP', '.hidden_users.php'])('reports a filename Laravel would not load: %s', filename => {
    expect(orderMigrations([{ filename, source: '' }]).diagnostics[0].code).toBe('INVALID_MIGRATION_FILENAME');
  });
  it.each([
    '001_users.php', '2026_1_01_000000_users.php', '2026_01_01_000000_.php', '_users.php',
    // Real names from the R9 corpus that Laravel runs: a 7-digit time (FreeScout) and hyphens (koel).
    '2019_12_10_0856000_add_before_reply_column_to_mailboxes_table.php', '2025_06_03_121538_modify_playlist-user_relationship.php',
  ])('accepts a filename Laravel loads: %s', filename => {
    expect(orderMigrations([{ filename, source: '' }]).diagnostics).toEqual([]);
  });
  it('orders accepted names by basename string, as Laravel does', () => {
    const names = ['2025_06_03_121538_modify_playlist-user_relationship.php', '2019_12_10_0856000_add_reply.php', '2019_12_10_085600_create_mailboxes.php'];
    expect(orderMigrations(names.map(filename => ({ filename, source: '' }))).files.map(f => f.filename))
      .toEqual(['2019_12_10_0856000_add_reply.php', '2019_12_10_085600_create_mailboxes.php', '2025_06_03_121538_modify_playlist-user_relationship.php']);
  });
  it('rejects duplicate names even across folders', () => {
    const f = file('users');
    const result = orderMigrations([f, { ...f, filename: `vendor/${f.filename}` }]);
    expect(result.diagnostics.map(d => d.code)).toEqual(['DUPLICATE_MIGRATION_NAME', 'DUPLICATE_MIGRATION_NAME']);
  });
});
describe('project golden tests', () => {
  it('compares all ordered operations, snapshots, structural diffs and final schema', () => {
    const result = analyzeProject([fixture(reviseName), fixture(createName), fixture(updateName)]);
    expect(JSON.parse(JSON.stringify(result))).toEqual(JSON.parse(read('success.golden.json')));
  });
  it('keeps replaying after an inferred migration and marks what is uncertain (R12, hand-derived)', () => {
    const result = analyzeProject([fixture(reviseName), fixture(unsupportedName), fixture(createName)]);
    // unsupported: bio applies, fullText is ignored. revise: both drops are skipped, the add applies.
    expect(result.migrations.map(m => m.status)).toEqual(['applied', 'inferred', 'inferred']);
    expect(result).toMatchObject({ complete: false, appliedCount: 1, inferredCount: 2, failedCount: 0, uncertainTables: ['users'] });
    expect(result.diagnostics.map(d => [d.phase, d.code, d.level, d.table, d.operationIndex])).toEqual([
      ['analysis', 'UNSUPPORTED_BLUEPRINT', 'inferred', 'users', undefined],
      ['replay', 'SCHEMA_REPLAY_SKIPPED', 'inferred', 'users', 0],
      ['replay', 'SCHEMA_REPLAY_SKIPPED', 'inferred', 'users', 1],
    ]);
    expect(result.migrations[1].diff!.changes).toMatchObject([{ kind: 'columnAdded', column: 'bio' }]);
    expect(Object.keys(result.finalSchema!.tables.users.columns)).toEqual(['id', 'name', 'bio', 'display_name']);
    expect(result.finalSchema!.tables.users.columns.display_name).toMatchObject({ length: 200, nullable: true });
    expect(result.lastValidSchema).toEqual(result.finalSchema);
  });
});
describe('batch analysis boundaries', () => {
  it('is deterministic under shuffled input', () => {
    const files = [fixture(createName), fixture(updateName), fixture(reviseName)];
    expect(analyzeProject(files)).toEqual(analyzeProject([...files].reverse()));
  });
  it('empty project is complete with an empty schema', () => {
    expect(analyzeProject([])).toMatchObject({ complete: true, migrations: [], diagnostics: [], appliedCount: 0, finalSchema: emptySchema() });
  });
  it('accepts an explicit initial schema without mutating it', () => {
    const initial = state();
    const original = structuredClone(initial);
    const result = analyzeProject([fixture(updateName)], { initialSchema: initial });
    expect(result.complete).toBe(true);
    expect(initial).toEqual(original);
    expect(result.migrations[0].schemaBefore).toEqual(initial);
    expect(result.finalSchema!.tables.users.columns.display_name).toBeDefined();
  });
  it('all snapshots, diffs, summaries and caller inputs are independent objects', () => {
    const initial = state();
    const files = [fixture(updateName), fixture(reviseName)];
    const input = structuredClone(files);
    const result = analyzeProject(files, { initialSchema: initial });
    result.migrations[0].schemaBefore!.tables.users.columns.name.length = 999;
    result.migrations[0].schemaAfter!.tables.users.columns.display_name.length = 999;
    result.finalSchema!.tables.users.columns.display_name.length = 999;
    expect(initial.tables.users.columns.name.length).toBe(120);
    expect(result.initialSchema.tables.users.columns.name.length).toBe(120);
    expect(result.migrations[1].schemaBefore!.tables.users.columns.display_name.length).toBe(120);
    expect(result.lastValidSchema.tables.users.columns.display_name.length).toBe(200);
    expect(files).toEqual(input);
    expect(result.migrations[0].diff!.changes).toContainEqual(expect.objectContaining({ kind: 'columnAdded', column: 'display_name', after: expect.objectContaining({ length: 120 }) }));
  });
  it('invalid project names block all replay, even the valid prefix', () => {
    const result = analyzeProject([fixture(createName), { filename: 'invalid.php', source: wrap('') }]);
    expect(result.complete).toBe(false);
    expect(result.appliedCount).toBe(0);
    expect(result.finalSchema).toBeNull();
    expect(result.migrations.every(m => m.status === 'blocked' && m.schemaBefore === null && m.schemaAfter === null && m.diff === null)).toBe(true);
  });
  it('duplicate migration identities never overwrite or replay silently', () => {
    const f = fixture(createName);
    const result = analyzeProject([f, { ...f, filename: `other/${f.filename}` }]);
    expect(result.migrations).toHaveLength(2);
    expect(result.appliedCount).toBe(0);
    expect(result.diagnostics.filter(d => d.code === 'DUPLICATE_MIGRATION_NAME')).toHaveLength(2);
  });
  it('identical duplicate paths have one local ordering diagnostic per entry', () => {
    const f = fixture(createName);
    const result = analyzeProject([f, f]);
    expect(result.migrations.every(m => m.diagnostics.filter(d => d.phase === 'ordering').length === 1)).toBe(true);
    expect(result.appliedCount).toBe(0);
  });
  it('a replay conflict skips only that operation and later files still replay', () => {
    const bad = {filename: updateName, source: wrap("Schema::table('users', function($t) { $t->text('bio'); $t->id(); });")};
    const result = analyzeProject([fixture(createName), bad, fixture(reviseName)]);
    expect(result.migrations.map(m => m.status)).toEqual(['applied', 'inferred', 'inferred']);
    expect(result.migrations[1].schemaAfter!.tables.users.columns.bio).toBeDefined();
    expect(result.migrations[1].diagnostics).toMatchObject([{ code: 'SCHEMA_REPLAY_SKIPPED', operationIndex: 1, message: expect.stringContaining('Column already exists: id') }]);
    expect(result.finalSchema).toEqual(result.lastValidSchema);
  });
  it('restores the table when a skipped operation fails and reports its exact source', () => {
    const bad = file('b', "Schema::table('users', function($t) { $t->text('bio'); $t->dropColumn('missing'); });");
    const initial = state();
    const result = analyzeProject([bad, file('c')], { initialSchema: initial });
    expect(result.migrations.map(m => m.status)).toEqual(['inferred', 'applied']);
    expect(result.migrations[0].schemaBefore).toEqual(initial);
    expect(Object.keys(result.migrations[0].schemaAfter!.tables.users.columns)).toEqual(['name', 'bio']);
    expect(result.diagnostics[0]).toMatchObject({ phase: 'replay', severity: 'warning', code: 'SCHEMA_REPLAY_SKIPPED', operationIndex: 1, source: result.migrations[0].analysis.operations[1].source });
  });
  it('a file that cannot be analyzed carries the schema over unchanged and does not stop replay', () => {
    const bad = { ...file('a'), source: '<?php return new class {' };
    const next = { ...file('b'), source: '<?php function {' };
    const after = file('c', "Schema::create('later', function($t) { $t->id(); });");
    const result = analyzeProject([next, bad, after]);
    expect(result.diagnostics.filter(d => d.code === 'PARSE_ERROR').map(d => [d.level, d.severity])).toEqual([['fatal', 'error'], ['fatal', 'error']]);
    expect(result.migrations.map(m => m.status)).toEqual(['failed', 'failed', 'applied']);
    expect(result.migrations[1]).toMatchObject({ schemaBefore: emptySchema(), schemaAfter: null, diff: null });
    expect(result).toMatchObject({ complete: false, appliedCount: 1, failedCount: 2, uncertainTables: [] });
    expect(Object.keys(result.finalSchema!.tables)).toEqual(['later']);
  });
  it('carries uncertain tables through renames and clears them on drop or a certain re-create', () => {
    const files = [
      { filename: '2026_02_01_000000_a.php', source: wrap("Schema::create('a', function($t) { $t->id(); if ($x) { $t->string('maybe'); } }); Schema::create('b', function($t) { $t->id(); });") },
      { filename: '2026_02_02_000000_b.php', source: wrap("Schema::rename('a', 'renamed');") },
      { filename: '2026_02_03_000000_c.php', source: wrap("Schema::drop('renamed'); Schema::create('renamed', function($t) { $t->id(); });") },
      { filename: '2026_02_04_000000_d.php', source: wrap("if ($y) { Schema::table('b', function($t) { $t->string('x'); }); }") },
    ];
    const result = analyzeProject(files);
    expect(result.migrations.map(m => [m.status, m.uncertainTables])).toEqual([
      ['inferred', ['a']], ['applied', ['renamed']], ['applied', []], ['inferred', ['b']],
    ]);
    expect(result.uncertainTables).toEqual(['b']);
  });
  it('valid no-op file has equal snapshots and empty diff', () => {
    const result = analyzeProject([file('noop')]);
    expect(result.complete).toBe(true);
    expect(result.migrations[0]).toMatchObject({status:'applied', schemaBefore: emptySchema(), schemaAfter: emptySchema(), diff:{changes:[]}});
  });
});
describe('structural schema diff', () => {
  it('includes whole tables on add/remove, without redundant column changes', () => {
    expect(diffSchemas(emptySchema(), state()).changes).toEqual([{ kind:'tableAdded',table:'users',after:state().tables.users }]);
    expect(diffSchemas(state(), emptySchema()).changes).toEqual([{ kind:'tableRemoved',table:'users',before:state().tables.users }]);
  });
  it('reports column attributes changing', () => {
    expect(diffSchemas(state(), state(true)).changes).toEqual([{kind:'columnChanged',table:'users',column:'name',before:state().tables.users.columns.name,after:state(true).tables.users.columns.name}]);
  });
  it('ignores object key insertion order', () => {
    const other = state();
    other.tables.users.columns.name = { length:120,nullable:false,type:'string',name:'name' };
    expect(diffSchemas(state(), other)).toEqual({changes:[]});
  });
  it('distinguishes absent defaults from explicit null', () => {
    const other = state(); other.tables.users.columns.name.default = null;
    expect(diffSchemas(state(), other).changes[0].kind).toBe('columnChanged');
  });
  it('represents explicit rename as removed + added without semantic inference', () => {
    const result = analyzeProject([fixture(createName),fixture(updateName)]);
    expect(result.migrations[1].diff!.changes.map(c => c.kind)).toEqual(['columnAdded','columnRemoved','columnAdded']);
    expect(result.migrations[1].analysis.operations[1].kind).toBe('renameColumn');
  });
  it('copies returned values and never mutates input', () => {
    const before = state(), after = state(true);
    const diff = diffSchemas(before, after);
    const change = diff.changes[0];
    if(change.kind !== 'columnChanged') throw new Error('Expected change');
    change.before.length = 1; change.after.length = 2;
    expect(before.tables.users.columns.name.length).toBe(120);
    expect(after.tables.users.columns.name.length).toBe(120);
  });
  it('compares net structure rather than listing intermediate operations', () => {
    const result = analyzeProject([file('temporary', "Schema::table('users', function($t) { $t->text('temp'); $t->dropColumn('temp'); });")], {initialSchema:state()});
    expect(result.migrations[0].analysis.operations).toHaveLength(2);
    expect(result.migrations[0].diff).toEqual({changes:[]});
  });
  it('handles prototype-like identifiers', () => {
    const unusual = JSON.parse('{"tables":{"__proto__":{"name":"__proto__","indexes":{},"foreignKeys":{},"columns":{"constructor":{"name":"constructor","type":"text","nullable":false}}}}}') as SchemaState;
    expect(diffSchemas(emptySchema(), unusual).changes[0]).toMatchObject({kind:'tableAdded',table:'__proto__'});
    expect(diffSchemas(unusual, structuredClone(unusual)).changes).toEqual([]);
  });
});
