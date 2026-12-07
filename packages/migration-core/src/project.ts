import { analyzeMigration } from './normalize.js';
import { applyOperations, emptySchema } from './schema.js';
import { migrationName, orderMigrations } from './ordering.js';
import { diffSchemas } from './diff.js';
import type { AtomicOperation, SchemaState } from './types.js';
import type { MigrationFile, MigrationSnapshot, ProjectAnalysis, ProjectDiagnostic } from './project-types.js';

/**
 * Tables whose shape is an inference after `operations`, given those uncertain before.
 * `local` are tables this migration touched with ignored code or skipped operations.
 */
function carryUncertainty(before: ReadonlySet<string>, operations: readonly AtomicOperation[], local: ReadonlySet<string>, after: SchemaState): string[] {
  const uncertain = new Set(before), touched = new Set(local);
  for (const operation of operations) {
    if (operation.kind === 'createTable') {
      if (operation.inferred || touched.has(operation.table)) uncertain.add(operation.table); else uncertain.delete(operation.table);
    } else if (operation.kind === 'renameTable') {
      for (const set of [uncertain, touched]) if (set.has(operation.table)) { set.delete(operation.table); set.add(operation.to); }
    } else if (operation.kind === 'dropTable') {
      uncertain.delete(operation.table);
    } else if (operation.inferred) uncertain.add(operation.table);
  }
  for (const table of touched) uncertain.add(table);
  return [...uncertain].filter(table => Object.prototype.hasOwnProperty.call(after.tables, table)).sort();
}

/**
 * Pure project analysis. File IO belongs to the caller, not core or React hooks.
 *
 * R12: the goal is to show how tables evolve; full correctness is secondary. Inferred and failed
 * migrations do not stop replay. Uncertainty is recorded so a person can judge it: inferred
 * migrations, skipped operations and the tables they touched. Only invalid or ambiguous filenames
 * block replay, because the order itself is then unknown.
 */
export function analyzeProject(files: readonly MigrationFile[], options: {
  initialSchema?: SchemaState;
  /** R12.5: tables of initialSchema whose shape is already uncertain, e.g. from a partly understood schema dump. */
  uncertainTables?: readonly string[];
} = {}): ProjectAnalysis {
  const initialSchema = structuredClone(options.initialSchema ?? emptySchema());
  let current = structuredClone(initialSchema);
  let uncertain = new Set((options.uncertainTables ?? []).filter(table => Object.prototype.hasOwnProperty.call(initialSchema.tables, table)));
  const ordered = orderMigrations(files);
  const diagnostics: ProjectDiagnostic[] = [...ordered.diagnostics];
  const migrations: MigrationSnapshot[] = [];
  const counts = { applied: 0, inferred: 0, failed: 0 };
  const blocked = ordered.diagnostics.length > 0;
  for (const file of ordered.files) {
    const analysis = analyzeMigration(file.source, file.filename);
    const local: ProjectDiagnostic[] = [
      ...ordered.diagnostics.filter((d, index, all) => d.source.file === file.filename &&
        all.findIndex(other => other.source.file === d.source.file && other.code === d.code) === index),
      ...analysis.diagnostics.map(d => ({ ...d, phase: 'analysis' as const, severity: d.level === 'fatal' ? 'error' as const : 'warning' as const })),
    ];
    const entry: MigrationSnapshot = {
      filename: file.filename, migrationName: migrationName(file.filename),
      status: 'blocked', analysis, schemaBefore: null, schemaAfter: null, diff: null, diagnostics: local, uncertainTables: [],
    };
    if (blocked) {
      local.push({ phase: 'dependency', severity: 'error', level: 'fatal', code: 'SCHEMA_BLOCKED', message: 'Project filenames are invalid or ambiguous.', source: { file: file.filename, line: 1, column: 0 } });
    } else if (analysis.status === 'failed') {
      // Nothing usable: the schema carries over unchanged and the file is marked for a person to read.
      entry.status = 'failed';
      entry.schemaBefore = structuredClone(current);
      entry.uncertainTables = [...uncertain].sort();
      counts.failed++;
    } else {
      const touched = new Set(analysis.diagnostics.flatMap(d => d.table === undefined ? [] : [d.table]));
      const guardedOut = new Set<number>(), undecided = new Set<number>();
      const before = uncertain;
      const after = applyOperations(current, analysis.operations, {
        uncertain: table => before.has(table) || touched.has(table),
        onGuardedOut: index => { guardedOut.add(index); },
        onUndecidedGuard: (guard, index) => {
          const operation = analysis.operations[index];
          touched.add(operation.table);
          if (undecided.has(guard.id)) return;
          undecided.add(guard.id);
          const table = guard.checks.find(check => before.has(check.table) || touched.has(check.table))?.table ?? operation.table;
          local.push({ phase: 'replay', severity: 'warning', level: 'inferred', code: 'SCHEMA_GUARD_UNDECIDED',
            message: `Condition on ${table} cannot be decided because its structure is uncertain; every branch was applied.`,
            source: guard.source, operationIndex: index, table });
        },
        onSkip: error => {
          const operation = analysis.operations[error.operationIndex];
          touched.add(operation.table);
          local.push({ phase: 'replay', severity: 'warning', level: 'inferred', code: 'SCHEMA_REPLAY_SKIPPED', message: `Skipped: ${error.message}`,
            source: error.source, operationIndex: error.operationIndex, table: operation.table });
        },
      });
      const inferred = analysis.status === 'inferred' || local.some(d => d.phase === 'replay');
      entry.status = inferred ? 'inferred' : 'applied';
      entry.schemaBefore = structuredClone(current);
      entry.schemaAfter = structuredClone(after);
      entry.diff = diffSchemas(current, after);
      if (guardedOut.size) entry.guardedOut = [...guardedOut];
      entry.uncertainTables = carryUncertainty(uncertain, analysis.operations.filter((_, index) => !guardedOut.has(index)), touched, after);
      uncertain = new Set(entry.uncertainTables);
      current = after;
      counts[inferred ? 'inferred' : 'applied']++;
    }
    diagnostics.push(...local.filter(d => d.phase !== 'ordering'));
    migrations.push(entry);
  }
  return {
    complete: !blocked && counts.applied === migrations.length, migrations, diagnostics, initialSchema,
    finalSchema: blocked ? null : structuredClone(current),
    lastValidSchema: structuredClone(current),
    appliedCount: counts.applied, inferredCount: counts.inferred, failedCount: counts.failed,
    uncertainTables: blocked ? [] : [...uncertain].sort(),
  };
}
