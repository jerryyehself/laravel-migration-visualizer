import type { AtomicOperation, MigrationSnapshot, ProjectAnalysis } from '@lmv/migration-core';

// Table-centred reading (R10.2). Names are literal labels, as in R8: a table recreated under the
// same name, or renamed, is not tracked as one object.

const namedTables = (operation: AtomicOperation): string[] =>
  operation.kind === 'renameTable' ? [operation.table, operation.to] : [operation.table];

/** Every table name the analysis knows of: in any known snapshot or named by any operation. */
export function analysisTables(result: ProjectAnalysis): string[] {
  const names = new Set(Object.keys(result.initialSchema.tables));
  for (const step of result.migrations) {
    for (const schema of [step.schemaBefore, step.schemaAfter]) if (schema) Object.keys(schema.tables).forEach(n => names.add(n));
    step.analysis.operations.forEach(op => namedTables(op).forEach(n => names.add(n)));
  }
  return [...names].sort();
}

/** Whether a migration's operations name the table (including either side of a rename). */
export function migrationNamesTable(step: MigrationSnapshot, table: string): boolean {
  return step.analysis.operations.some(op => namedTables(op).includes(table));
}

/**
 * Migrations shown while filtering by a table, in core order: those whose operations name it,
 * those with a diagnostic about it (R12: ignored code inside its Blueprint), and every migration
 * whose effect on tables is unknown: files that could not be analyzed, and ignored code that
 * names no table. Hiding those would make the table's history look complete when it may not be.
 */
export function tableFilterIndexes(result: ProjectAnalysis, table: string): number[] {
  return result.migrations.flatMap((step, index) => step.status === 'failed' || migrationNamesTable(step, table) ||
    step.diagnostics.some(d => d.phase !== 'ordering' && (d.table === table || (d.level === 'inferred' && d.table === undefined))) ? [index] : []);
}

/** Previous / next migration within the filtered set, relative to the current index. */
export function filteredNeighbours(indexes: readonly number[], current: number | null): { previous: number | null; next: number | null } {
  if (current === null) return { previous: null, next: indexes[0] ?? null };
  const previous = [...indexes].reverse().find(i => i < current) ?? null;
  const next = indexes.find(i => i > current) ?? null;
  return { previous, next };
}
