import { indexName } from '../index-name.js';
import { foreignActions, inferReferencedTable, isForeignKeyModifier } from '../foreign-key.js';
import type { AtomicOperation, Column, ForeignKey, IndexType, SourceLocation } from '../types.js';
import { arity, chain, explicitName, indexColumns, text, type Argument, type Call, type Node } from './arguments.js';
import { changeableTypes, columnMethodNames, columns, isColumnDefinition, timestampPairHelpers } from './columns.js';
import { isColumnModifier, modify } from './modifiers.js';
import { Rejection, reject, within } from './rejection.js';
import { plural, snake } from './conventions.js';

/** Where a Blueprint statement runs: the table, the enclosing Schema method and its source. */
export interface BlueprintContext {
  table: string;
  /** `create` or `table`: some commands are only meaningful when altering a table. */
  schemaMethod: string;
  /** A fresh location object for each emitted operation. */
  source: () => SourceLocation;
  /**
   * R12.4: report that a name or type came from a Laravel convention or default that depends on
   * information outside the migration. The statement's operations are then marked inferred.
   */
  infer?: (reason: string, message: string) => void;
  /** foreignIdFor(Model::class) knows the model's table, which constrained() uses by default. */
  referencedTable?: string;
}

/** Operations for this statement, plus fluent indexes Laravel applies after the closure's columns. */
export interface BlueprintStatement { operations: AtomicOperation[]; deferred: AtomicOperation[] }

/** A standalone Blueprint command such as `$table->dropColumn('x')`; `first` is the command call. */
type Command = (first: Call, modifiers: Call[], context: BlueprintContext) => AtomicOperation[];

const indexTypes = new Set<string>(['index', 'unique', 'primary']);
const dropIndexTypes = new Map<string, IndexType>([['dropIndex', 'index'], ['dropUnique', 'unique'], ['dropPrimary', 'primary']]);

function morphIndexName(table: string, names: string[], value: Argument | undefined): string {
  const name = explicitName(value);
  // Blueprint uses PHP ?:; the otherwise valid string '0' selects the convention.
  return name === undefined || name === '0' ? indexName(table, names, 'index') : name;
}

const foreign: Command = (first, modifiers, { table, source }) => {
  arity(first.args, 1, 2);
  const names = indexColumns(first.args[0]);
  const references = modifiers.filter(call => call.name === 'references');
  const targets = modifiers.filter(call => call.name === 'on');
  if (references.length !== 1 || targets.length !== 1) reject('combination:foreign-reference', 'foreign requires exactly one references() and on().');
  within('references', () => arity(references[0].args, 1)); within('on', () => arity(targets[0].args, 1));
  const key: ForeignKey = { name: explicitName(first.args[1]) ?? indexName(table, names, 'foreign'), columns: names,
    referencedTable: text(targets[0].args[0]), referencedColumns: indexColumns(references[0].args[0]) };
  if (key.columns.length !== key.referencedColumns.length) reject('argument:value', 'Foreign key column counts must match.');
  foreignActions(key, modifiers.filter(call => call.name !== 'references' && call.name !== 'on'));
  return [{ kind: 'addForeignKey', table, foreignKey: key, source: source() }];
};

/** `foreignId(...)->constrained(...)`: column modifiers before constrained(), key actions after it. */
const constrainedForeignId: Command = (first, modifiers, { table, source, infer, referencedTable }) => {
  const column = columns(first)[0];
  const position = modifiers.findIndex(call => call.name === 'constrained');
  for (const call of modifiers.slice(0, position)) modify(column, call);
  const constrained = modifiers[position];
  within('constrained', () => arity(constrained.args, 0, 3));
  const reference = explicitName(constrained.args[1]) ?? 'id';
  const target = within('constrained', () => explicitName(constrained.args[0]) ?? referencedTable ?? inferReferencedTable(column.name, reference, infer));
  const key: ForeignKey = { name: explicitName(constrained.args[2]) ?? indexName(table, [column.name], 'foreign'),
    columns: [column.name], referencedTable: target, referencedColumns: [reference] };
  foreignActions(key, modifiers.slice(position + 1));
  return [{ kind: 'addColumn', table, column, source: source() }, { kind: 'addForeignKey', table, foreignKey: key, source: source() }];
};

const addIndex: Command = (first, modifiers, { table, source }) => {
  arity(first.args, 1, 2);
  if (modifiers.length) reject(`combination:command-modifiers`, 'Index commands cannot have modifiers.');
  const names = indexColumns(first.args[0]);
  const type = first.name as IndexType;
  return [{ kind: 'addIndex', table, index: { name: explicitName(first.args[1]) ?? indexName(table, names, type), type, columns: names }, source: source() }];
};

const dropIndex: Command = (first, modifiers, { table, source }) => {
  const type = dropIndexTypes.get(first.name)!;
  arity(first.args, type === 'primary' ? 0 : 1, 1);
  if (modifiers.length) reject('combination:command-modifiers', 'Drop index commands cannot have modifiers.');
  const value = first.args[0];
  const name = Array.isArray(value) ? indexName(table, indexColumns(value), type)
    : type === 'primary' && (value === undefined || value === null) ? null : text(value);
  return [{ kind: 'dropIndex', table, name, indexType: type, source: source() }];
};

const addMorphs: Command = (first, modifiers, { table, source }) => {
  arity(first.args, 1, 2);
  if (modifiers.length) reject('combination:command-modifiers', 'Morph helpers cannot have modifiers.');
  const name = text(first.args[0]), nullable = first.name.startsWith('nullable');
  const names = [`${name}_type`, `${name}_id`];
  const index = morphIndexName(table, names, first.args[1]);
  const id: Column = first.name.toLowerCase().includes('uuid')
    ? { name: names[1], type: 'uuid', nullable }
    : { name: names[1], type: 'bigInteger', unsigned: true, nullable };
  return [
    { kind: 'addColumn', table, column: { name: names[0], type: 'string', length: 255, nullable }, source: source() },
    { kind: 'addColumn', table, column: id, source: source() },
    { kind: 'addIndex', table, index: { name: index, type: 'index', columns: names }, source: source() },
  ];
};

const dropHelper: Command = (first, modifiers, { table, source }) => {
  const soft = first.name === 'dropSoftDeletes' || first.name === 'dropSoftDeletesTz';
  arity(first.args, 0, soft ? 1 : 0);
  if (modifiers.length) reject('combination:command-modifiers', 'Drop helpers cannot have modifiers.');
  const names = soft ? [text(first.args[0] === undefined ? 'deleted_at' : first.args[0])]
    : first.name === 'dropRememberToken' ? ['remember_token'] : ['created_at', 'updated_at'];
  return names.map(column => ({ kind: 'dropColumn', table, column, source: source() }));
};

/** Standalone Blueprint commands. Anything not listed here is treated as a column definition. */
const commands = new Map<string, Command>([
  ['foreign', foreign],
  ['dropForeign', (first, modifiers, { table, source }) => {
    arity(first.args, 1);
    if (modifiers.length) reject('combination:command-modifiers', 'dropForeign cannot have modifiers.');
    const value = first.args[0];
    return [{ kind: 'dropForeignKey', table, name: Array.isArray(value) ? indexName(table, indexColumns(value), 'foreign') : text(value), source: source() }];
  }],
  ...[...indexTypes].map(name => [name, addIndex] as const),
  ['renameIndex', (first, modifiers, { table, schemaMethod, source }) => {
    arity(first.args, 2);
    if (schemaMethod !== 'table' || modifiers.length) reject('combination:rename-index-context', 'renameIndex requires a standalone command in Schema::table.');
    return [{ kind: 'renameIndex', table, from: text(first.args[0]), to: text(first.args[1]), source: source() }];
  }],
  ...[...dropIndexTypes.keys()].map(name => [name, dropIndex] as const),
  ['dropMorphs', (first, modifiers, { table, source }) => {
    arity(first.args, 1, 2);
    if (modifiers.length) reject('combination:command-modifiers', 'dropMorphs cannot have modifiers.');
    const name = text(first.args[0]), names = [`${name}_type`, `${name}_id`];
    const index = morphIndexName(table, names, first.args[1]);
    return [
      { kind: 'dropIndex', table, name: index, indexType: 'index', source: source() },
      ...names.map(column => ({ kind: 'dropColumn' as const, table, column, source: source() })),
    ];
  }],
  ...['numericMorphs', 'nullableNumericMorphs', 'uuidMorphs', 'nullableUuidMorphs'].map(name => [name, addMorphs] as const),
  // R12.4: morphs()/nullableMorphs() follow Builder::$defaultMorphKeyType, 'int' unless the project changes it.
  ...['morphs', 'nullableMorphs'].map(name => [name, ((first, modifiers, context) => {
    context.infer?.('inference:morph-key-type', `${first.name}('${String(first.args[0])}') assumed Laravel's default integer morph key; a project can change it to uuid or ulid.`);
    if (!context.infer) reject(`blueprint-method:${first.name}`, 'morphs() depends on the configured morph key type.');
    return addMorphs({ ...first, name: first.name === 'morphs' ? 'numericMorphs' : 'nullableNumericMorphs' }, modifiers, context);
  }) as Command] as const),
  ['dropConstrainedForeignId', (first, modifiers, { table, source }) => {
    arity(first.args, 1);
    if (modifiers.length) reject('combination:command-modifiers', 'dropConstrainedForeignId cannot have modifiers.');
    const column = text(first.args[0]);
    return [
      { kind: 'dropForeignKey', table, name: indexName(table, [column], 'foreign'), source: source() },
      { kind: 'dropColumn', table, column, source: source() },
    ];
  }],
  ...['dropTimestamps', 'dropTimestampsTz', 'dropRememberToken', 'dropSoftDeletes', 'dropSoftDeletesTz'].map(name => [name, dropHelper] as const),
  ['dropColumn', (first, modifiers, { table, source }) => {
    arity(first.args, 1);
    if (modifiers.length) reject('combination:command-modifiers', 'dropColumn cannot have modifiers.');
    const value = first.args[0];
    const names = Array.isArray(value) ? value.map(text) : [text(value)];
    if (!names.length || new Set(names).size !== names.length) reject('argument:value', 'dropColumn names must be non-empty and distinct.');
    return names.map(column => ({ kind: 'dropColumn', table, column, source: source() }));
  }],
  ['renameColumn', (first, modifiers, { table, source }) => {
    arity(first.args, 2);
    if (modifiers.length) reject('combination:command-modifiers', 'renameColumn cannot have modifiers.');
    return [{ kind: 'renameColumn', table, from: text(first.args[0]), to: text(first.args[1]), source: source() }];
  }],
]);

function commandFor(first: Call, modifiers: Call[]): Command | undefined {
  // foreignId/foreignUuid are commands only with constrained(); otherwise ordinary column definitions.
  if (first.name === 'foreignId' || first.name === 'foreignUuid') return modifiers.some(call => call.name === 'constrained') ? constrainedForeignId : undefined;
  return commands.get(first.name);
}

// Blueprint methods are real PHP methods, so PHP resolves them case-insensitively ($table->datetime()
// is dateTime()). Chained ColumnDefinition modifiers are Fluent attributes and stay case-sensitive.
let canonicalNames: Map<string, string> | undefined;
export function canonicalMethod(name: string): string {
  canonicalNames ??= new Map([...commands.keys(), ...columnMethodNames(), 'after', 'foreignIdFor'].map(n => [n.toLowerCase(), n]));
  return canonicalNames.get(name.toLowerCase()) ?? name;
}

/** `change()` replaces one ordinary column definition inside Schema::table. */
function isChange(first: Call, allModifiers: Call[], schemaMethod: string): boolean {
  const changes = allModifiers.filter(call => call.name === 'change');
  if (!changes.length) return false;
  if (schemaMethod !== 'table') reject('combination:change-outside-table', 'change is supported only in Schema::table.');
  if (changes.length !== 1) reject('combination:repeated-change', 'Expected exactly one change modifier.');
  within('change', () => arity(changes[0].args, 0));
  if (!changeableTypes.has(first.name)) reject('combination:change-unsupported-definition', 'change supports only single ordinary column definitions, without helpers or auto-increment.');
  if (allModifiers.some(call => indexTypes.has(call.name))) reject('combination:change-with-index', 'Index modifiers combined with change are unsupported; use separate index commands.');
  return true;
}

/** Column definitions with their modifiers; fluent index modifiers are deferred until after the closure. */
function columnDefinition(first: Call, modifiers: Call[], changing: boolean, { table, source }: BlueprintContext): BlueprintStatement {
  const definitions = columns(first);
  if (timestampPairHelpers.has(first.name) && modifiers.length) reject('combination:command-modifiers', 'Timestamp pair helpers do not support chained modifiers.');
  const operations: AtomicOperation[] = [], deferred: AtomicOperation[] = [];
  for (const column of definitions) {
    if (changing && column.autoIncrement) reject('combination:change-unsupported-definition', 'change supports only single ordinary column definitions, without helpers or auto-increment.');
    const indexes = modifiers.filter(modifier => indexTypes.has(modifier.name));
    if (indexes.length > 1) reject('combination:multiple-fluent-indexes', 'Multiple fluent index modifiers on one column are unsupported.');
    for (const modifier of modifiers.filter(modifier => !indexTypes.has(modifier.name))) modify(column, modifier);
    for (const modifier of indexes) {
      within(modifier.name, () => arity(modifier.args, 0, 1));
      const value = modifier.args[0];
      // Fluent stores explicit null; Blueprint's isset check skips it.
      // Omitting the argument instead stores true and creates an index.
      if (value === null) continue;
      if (column.autoIncrement && modifier.name === 'primary') reject('combination:auto-increment-primary', 'Auto-increment columns already have an implicit primary key.');
      const name = value === true ? undefined : within(modifier.name, () => explicitName(value));
      const type = modifier.name as IndexType;
      deferred.push({ kind: 'addIndex', table, index: { name: name ?? indexName(table, [column.name], type), type, columns: [column.name] }, source: source() });
    }
    operations.push({ kind: changing ? 'changeColumn' : 'addColumn', table, column, source: source() });
  }
  return { operations, deferred };
}

const isBlueprintMethod = (name: string) => commands.has(name) || isColumnDefinition(name) || name === 'foreignIdFor';
const chainKeywords = new Set(['change', 'constrained', 'references', 'on']);
const isChainedCall = (name: string) => indexTypes.has(name) || chainKeywords.has(name) || isColumnModifier(name) || isForeignKeyModifier(name);

/** The innermost method name of `$receiver->first(...)->...`, read without reducing arguments. */
function firstCallName(node: Node, receiver: string): string | undefined {
  while (node?.kind === 'call' && node.what?.kind === 'propertylookup') {
    if (node.what.what?.kind === 'variable' && node.what.what.name === receiver) return node.what.offset?.kind === 'identifier' ? node.what.offset.name : undefined;
    node = node.what.what;
  }
  return undefined;
}

/**
 * Normalize one `$table->...;` expression. Arguments are reduced before methods are looked up,
 * so an unsupported method with dynamic arguments keeps the original argument message, but its
 * reason names the unsupported method, which is what actually blocks the statement.
 */
export function blueprintExpression(expression: Node, receiver: string, context: BlueprintContext): BlueprintStatement {
  let calls: Call[];
  try { calls = chain(expression, receiver); }
  catch (error) {
    if (error instanceof Rejection && error.kind.startsWith('argument:')) {
      const named = firstCallName(expression, receiver), first = named === undefined ? undefined : canonicalMethod(named);
      if (first !== undefined && !isBlueprintMethod(first)) reject(`blueprint-method:${first}`, error.message);
      if (error.subject !== undefined && error.subject !== named && error.subject !== first && !isChainedCall(error.subject)) reject(`modifier:${error.subject}`, error.message);
    }
    throw error;
  }
  return blueprintStatement(calls, context);
}

/** Normalize one `$table->...;` statement. Throws on anything outside the supported subset. */
export function blueprintStatement(calls: Call[], context: BlueprintContext): BlueprintStatement {
  if (!calls.length) reject('blueprint:empty-statement', 'Expected a Blueprint call.');
  const [raw, ...allModifiers] = calls;
  let first = { ...raw, name: canonicalMethod(raw.name) };
  if (first.name === 'foreignIdFor') {
    // R12.4: Blueprint::foreignIdFor($model, $column = null). The key type and table come from the
    // model class, outside the migration: assume Laravel's defaults and report an inference.
    const [model, column] = within('foreignIdFor', () => { arity(raw.args, 1, 2); return [text(raw.args[0]), explicitName(raw.args[1])]; });
    const base = snake(model.split('\\').pop()!);
    const name = column ?? `${base}_id`, referencedTable = plural(base);
    if (!context.infer) reject('blueprint-method:foreignIdFor', 'foreignIdFor() depends on the model class.');
    context.infer('inference:model-key', `foreignIdFor(${model}) assumed an integer key: column ${name}, table ${referencedTable}.`);
    first = { name: 'foreignId', args: [name] };
    context = { ...context, referencedTable };
  }
  // Generic argument and combination reasons are attributed to the statement's Blueprint method.
  return within(first.name, () => {
    const changing = isChange(first, allModifiers, context.schemaMethod);
    const modifiers = allModifiers.filter(call => call.name !== 'change');
    const command = commandFor(first, modifiers);
    if (command) return { operations: command(first, modifiers, context), deferred: [] };
    return columnDefinition(first, modifiers, changing, context);
  });
}
