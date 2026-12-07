import type { ProjectAnalysis, ProjectDiagnostic } from '@lmv/migration-core';

// Select evidence already supplied by core; do not infer a new cause. Filename problems first,
// then the first file that could not be analyzed, then the first inference (R12).
export function primaryDiagnostic(result: ProjectAnalysis): ProjectDiagnostic | null {
  const inMigrations = (status: string) => result.migrations.find(item => item.status === status)?.diagnostics.find(item => item.phase === 'analysis' || item.phase === 'replay');
  return result.diagnostics.find(item => item.phase === 'ordering') ?? inMigrations('failed') ?? inMigrations('inferred') ?? null;
}
