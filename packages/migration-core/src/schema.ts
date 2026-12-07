import type { AtomicOperation, SchemaGuard, SchemaGuardCheck, SchemaState, SourceLocation, SchemaIndex } from './types.js';
import { indexName } from './index-name.js';
export class SchemaReplayError extends Error {
  readonly source: SourceLocation;
  constructor(message: string, readonly operationIndex: number, operation: AtomicOperation) {
    super(message);
    this.name = 'SchemaReplayError';
    this.source = { ...operation.source };
  }
}
export const emptySchema = (): SchemaState => ({ tables: {} });
const owns = (object: object, key: string) => Object.prototype.hasOwnProperty.call(object, key);
function set<T>(record: Record<string, T>, key: string, value: T) {
  Object.defineProperty(record, key, { value, enumerable: true, writable: true, configurable: true });
}
export interface ReplayOptions {
  /** R12: leave a conflicting operation out, restore its table and continue, instead of throwing. */
  onSkip?: (error: SchemaReplayError) => void;
  /** R12.2: tables whose known shape may be wrong; a guard that reads one cannot be decided. */
  uncertain?: (table: string) => boolean;
  /** R12.2: an operation applied only because its guard could not be decided. */
  onUndecidedGuard?: (guard: SchemaGuard, operationIndex: number) => void;
  /** R12.2: an operation left out because its guard is false. */
  onGuardedOut?: (operationIndex: number) => void;
}

/** Laravel's Schema::has* against a known schema. Column names compare case-insensitively, as in Laravel. */
function holds(state: SchemaState, check: SchemaGuardCheck): boolean {
  const table = owns(state.tables, check.table) ? state.tables[check.table] : undefined;
  if (check.kind === 'hasTable' || !table) return !!table;
  if (check.kind === 'hasColumns') {
    const names = new Set(Object.keys(table.columns).map(name => name.toLowerCase()));
    return check.columns.every(column => names.has(column.toLowerCase()));
  }
  const { index, indexType } = check;
  return Object.values(table.indexes).some(candidate =>
    (typeof index === 'string' ? candidate.name === index : candidate.columns.length === index.length && candidate.columns.every((column, i) => column === index[i])) &&
    (!indexType || candidate.type === indexType || (indexType === 'unique' && candidate.type === 'primary')));
}

/**
 * Immutable replay. Indexes are authoritative; column.primary is derived.
 *
 * Without `onSkip` replay is all-or-nothing and the first conflict throws. With `onSkip` (R12)
 * a conflicting operation is left out, its table restored, and replay continues.
 *
 * Guarded operations (R12.2) apply only when their guards hold. Laravel evaluates an `if` once,
 * so every operation sharing a guard id shares the first evaluation. A guard that reads an
 * uncertain table is undecided: both branches apply and `onUndecidedGuard` reports it.
 */
export function applyOperations(initial: SchemaState, operations: readonly AtomicOperation[], options: ReplayOptions = {}): SchemaState {
  const state = structuredClone(initial);
  const decided = new Map<number, boolean | 'undecided'>();
  const allowed = (op: AtomicOperation, operationIndex: number) => (op.guards ?? []).every(guard => {
    let value = decided.get(guard.id);
    if (value === undefined) {
      value = guard.checks.some(check => options.uncertain?.(check.table)) ? 'undecided' : guard.checks.every(check => holds(state, check) === check.expect);
      decided.set(guard.id, value);
    }
    if (value !== 'undecided') return value === guard.holds;
    options.onUndecidedGuard?.(guard, operationIndex);
    return true;
  });
  for (const [operationIndex, op] of operations.entries()) {
    if (!allowed(op, operationIndex)) { options.onGuardedOut?.(operationIndex); continue; }
    if (!options.onSkip) { applyOne(state, op, operationIndex); continue; }
    // A failing operation has only touched its own table, so restoring that table undoes it.
    const backup = owns(state.tables, op.table) ? structuredClone(state.tables[op.table]) : undefined;
    try { applyOne(state, op, operationIndex); }
    catch (error) {
      if (!(error instanceof SchemaReplayError)) throw error;
      if (backup) set(state.tables, op.table, backup);
      options.onSkip(error);
    }
  }
  return state;
}

function applyOne(state: SchemaState, op: AtomicOperation, operationIndex: number) {
  {
    const fail = (message: string): never => { throw new SchemaReplayError(message, operationIndex, op); };
    if (op.kind === 'createTable') {
      if (owns(state.tables, op.table)) fail(`Table already exists: ${op.table}`);
      set(state.tables, op.table, { name: op.table, columns: {}, indexes: {}, foreignKeys: {} });
      return;
    }
    if (!owns(state.tables, op.table)) {
      if (op.kind === 'dropTable' && op.ifExists) return;
      fail(`Unknown table: ${op.table}`);
    }
    if (op.kind === 'renameTable') {
      if (owns(state.tables, op.to)) fail(`Table already exists: ${op.to}`);
      const table = state.tables[op.table];
      table.name = op.to;
      set(state.tables, op.to, table);
      delete state.tables[op.table];
      for (const current of Object.values(state.tables)) for (const key of Object.values(current.foreignKeys)) {
        if (key.referencedTable === op.table) key.referencedTable = op.to;
      }
      return;
    }
    if (op.kind === 'dropTable') {
      if (Object.entries(state.tables).some(([name, table]) => name !== op.table &&
        Object.values(table.foreignKeys).some(key => key.referencedTable === op.table))) fail(`Drop incoming foreign keys before dropping table: ${op.table}`);
      delete state.tables[op.table];
      return;
    }
    const { columns, indexes, foreignKeys } = state.tables[op.table];
    const syncPrimary = () => {
      const primaryColumns = new Set(Object.values(indexes).filter(index => index.type === 'primary').flatMap(index => index.columns));
      for (const column of Object.values(columns)) {
        if (primaryColumns.has(column.name)) column.primary = true;
        else delete column.primary;
      }
    };
    const addIndex = (index: SchemaIndex) => {
      if (!index.name || !index.columns.length || new Set(index.columns).size !== index.columns.length) fail('Invalid index definition.');
      if (owns(indexes, index.name)) fail(`Index already exists: ${index.name}`);
      for (const name of index.columns) if (!owns(columns, name)) fail(`Unknown index column: ${name}`);
      if (index.type === 'primary' && Object.values(indexes).some(existing => existing.type === 'primary')) fail('Table already has a primary key.');
      set(indexes, index.name, structuredClone(index));
      syncPrimary();
    };
    if (op.kind === 'addColumn') {
      if (owns(columns, op.column.name)) fail(`Column already exists: ${op.column.name}`);
      set(columns, op.column.name, structuredClone(op.column));
      if (op.column.primary) addIndex({ name: indexName(op.table, [op.column.name], 'primary'), type: 'primary', columns: [op.column.name] });
      else syncPrimary();
    } else if (op.kind === 'changeColumn') {
      if (!owns(columns, op.column.name)) fail(`Unknown column: ${op.column.name}`);
      if (columns[op.column.name].autoIncrement || op.column.autoIncrement || op.column.primary) fail('Changing auto-increment definitions or supplying primary metadata is unsupported.');
      if (Object.values(foreignKeys).some(key => key.columns.includes(op.column.name)) ||
          Object.values(state.tables).some(table => Object.values(table.foreignKeys).some(key =>
            key.referencedTable === op.table && key.referencedColumns.includes(op.column.name)))) fail(`Drop foreign keys before changing referenced column: ${op.table}.${op.column.name}`);
      // Full replacement: omitted modifiers are removed, indexes retain their identity.
      set(columns, op.column.name, structuredClone(op.column));
      syncPrimary();
    } else if (op.kind === 'addIndex') {
      addIndex(op.index);
    } else if (op.kind === 'renameIndex') {
      if (typeof op.from !== 'string' || !op.from.length || typeof op.to !== 'string' || !op.to.length) fail('Index names must be non-empty strings.');
      if (!owns(indexes, op.from)) fail(`Unknown index: ${op.from}`);
      if (owns(indexes, op.to)) fail(`Index already exists: ${op.to}`);
      const target = indexes[op.from];
      if (target.type !== 'index' && target.type !== 'unique') fail('Renaming primary indexes is unsupported.');
      set(indexes, op.to, { ...target, name:op.to, columns:[...target.columns] });
      delete indexes[op.from];
      syncPrimary();
    } else if (op.kind === 'dropIndex') {
      const name = op.name ?? Object.values(indexes).find(index => index.type === 'primary')?.name;
      if (!name || !owns(indexes, name)) fail(`Unknown index: ${op.name ?? 'primary'}`);
      const target = indexes[name!];
      if (target.type !== op.indexType) fail(`Index type mismatch: ${name}`);
      delete indexes[name!];
      syncPrimary();
    } else if (op.kind === 'addForeignKey') {
      const key = op.foreignKey;
      if (!key.name || !key.columns.length || key.columns.length !== key.referencedColumns.length ||
          new Set(key.columns).size !== key.columns.length || new Set(key.referencedColumns).size !== key.referencedColumns.length) fail('Invalid foreign key definition.');
      if (owns(foreignKeys, key.name)) fail(`Foreign key already exists: ${key.name}`);
      for (const name of key.columns) if (!owns(columns, name)) fail(`Unknown foreign key column: ${name}`);
      if (!owns(state.tables, key.referencedTable)) fail(`Unknown referenced table: ${key.referencedTable}`);
      const target = state.tables[key.referencedTable];
      for (const name of key.referencedColumns) if (!owns(target.columns, name)) fail(`Unknown referenced column: ${key.referencedTable}.${name}`);
      if ((key.onDelete === 'set null' || key.onUpdate === 'set null') && key.columns.some(name => !columns[name].nullable)) fail('SET NULL requires nullable foreign key columns.');
      set(foreignKeys, key.name, structuredClone(key));
    } else if (op.kind === 'dropForeignKey') {
      if (!owns(foreignKeys, op.name)) fail(`Unknown foreign key: ${op.name}`);
      delete foreignKeys[op.name];
    } else if (op.kind === 'dropColumn') {
      if (!owns(columns, op.column)) fail(`Unknown column: ${op.column}`);
      if (Object.values(foreignKeys).some(key => key.columns.includes(op.column)) || Object.values(state.tables).some(table =>
        Object.values(table.foreignKeys).some(key => key.referencedTable === op.table && key.referencedColumns.includes(op.column)))) fail(`Drop foreign keys before dropping referenced column: ${op.table}.${op.column}`);
      if (Object.values(indexes).some(index => index.columns.includes(op.column))) fail(`Drop indexes before dropping referenced column: ${op.column}`);
      delete columns[op.column];
    } else if (op.kind === 'renameColumn') {
      if (!owns(columns, op.from)) fail(`Unknown column: ${op.from}`);
      if (owns(columns, op.to)) fail(`Column already exists: ${op.to}`);
      set(columns, op.to, { ...columns[op.from], name: op.to });
      delete columns[op.from];
      for (const index of Object.values(indexes)) index.columns = index.columns.map(name => name === op.from ? op.to : name);
      for (const key of Object.values(foreignKeys)) key.columns = key.columns.map(name => name === op.from ? op.to : name);
      for (const table of Object.values(state.tables)) for (const key of Object.values(table.foreignKeys)) {
        if (key.referencedTable === op.table) key.referencedColumns = key.referencedColumns.map(name => name === op.from ? op.to : name);
      }
      syncPrimary();
    }
  }
}
