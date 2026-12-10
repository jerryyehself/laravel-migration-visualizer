import type { MigrationSnapshot } from '@lmv/migration-core';
import { operationObjects } from './operation-sources';

// R14.2: how a migration reads in the timeline. Presentation only; order and data come from core.

/** Description part of a migration filename, without folders, timestamp prefix or `.php`. */
export function stepName(filename: string): string {
  const name = filename.replace(/\\/g, '/').split('/').at(-1)!.replace(/\.php$/, '');
  return name.replace(/^\d{4}_\d{2}_\d{2}_\d+_/, '') || name;
}

/** Readable name: underscores become spaces (`create_users_table` → `create users table`). */
export function readableName(filename: string): string {
  return stepName(filename).replace(/_+/g, ' ').trim() || filename;
}

/** `2024_03_01_…` → `2024-03-01`; Laravel's `0001_01_01_…` stubs and other names have no date. */
export function stepDate(filename: string): string | null {
  const match = /^(\d{4})_(\d{2})_(\d{2})_\d+_/.exec(filename.replace(/\\/g, '/').split('/').at(-1)!);
  if (!match || match[1] === '0001') return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export interface StepDelta { added: number; changed: number; removed: number }
/** Counts of structural changes in the step's diff; null when the diff is unknown. */
export function stepDelta(step: MigrationSnapshot): StepDelta | null {
  if (step.diff === null) return null;
  const delta = { added: 0, changed: 0, removed: 0 };
  for (const change of step.diff.changes) {
    if (change.kind.endsWith('Added')) delta.added++;
    else if (change.kind.endsWith('Removed')) delta.removed++;
    else delta.changed++;
  }
  return delta;
}

/**
 * Tables this migration touches: from the diff when known, otherwise from its operations, so a
 * step that could not be applied still points at the tables it names. Used to emphasise the graph.
 */
export function stepTables(step: MigrationSnapshot): string[] {
  const names = new Set<string>();
  for (const change of step.diff?.changes ?? []) names.add(change.table);
  if (names.size === 0) for (const operation of step.analysis.operations) for (const query of operationObjects(operation)) names.add(query.table);
  // A foreign key added here also concerns the table it references.
  for (const change of step.diff?.changes ?? []) {
    if (change.kind === 'foreignKeyAdded') names.add(change.after.referencedTable);
    if (change.kind === 'tableAdded') for (const key of Object.values(change.after.foreignKeys)) names.add(key.referencedTable);
  }
  return [...names];
}
