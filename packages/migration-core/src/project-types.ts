import type { AnalysisResult, Column, DiagnosticLevel, ForeignKey, SchemaIndex, SchemaState, SourceLocation } from './types.js';

export interface MigrationFile { filename: string; source: string }
export interface AnalyzeProjectOptions {
  /** Structure before the first migration, e.g. a parsed schema dump. Defaults to an empty schema. */
  initialSchema?: SchemaState;
  /** R12.5: tables of initialSchema whose shape is already uncertain, e.g. from a partly understood schema dump. */
  uncertainTables?: readonly string[];
}
export type TableState = SchemaState['tables'][string];
export type SchemaChange =
  | { kind: 'tableAdded'; table: string; after: TableState }
  | { kind: 'tableRemoved'; table: string; before: TableState }
  | { kind: 'columnAdded'; table: string; column: string; after: Column }
  | { kind: 'columnRemoved'; table: string; column: string; before: Column }
  | { kind: 'columnChanged'; table: string; column: string; before: Column; after: Column }
  | { kind: 'indexAdded'; table: string; index: string; after: SchemaIndex }
  | { kind: 'indexRemoved'; table: string; index: string; before: SchemaIndex }
  | { kind: 'indexChanged'; table: string; index: string; before: SchemaIndex; after: SchemaIndex }
  | { kind: 'foreignKeyAdded'; table: string; foreignKey: string; after: ForeignKey }
  | { kind: 'foreignKeyRemoved'; table: string; foreignKey: string; before: ForeignKey }
  | { kind: 'foreignKeyChanged'; table: string; foreignKey: string; before: ForeignKey; after: ForeignKey };
export interface SchemaDiff { changes: SchemaChange[] }
export interface ProjectDiagnostic {
  phase: 'ordering' | 'analysis' | 'replay' | 'dependency';
  /** `warning` for inferences a person should judge (R12), `error` for fatal problems. */
  severity: 'error' | 'warning';
  /** Since core 0.18.0; ordering diagnostics have none. */
  level?: DiagnosticLevel;
  /** The table concerned, when known. */
  table?: string;
  code: string;
  /** Copied from the analysis diagnostic; ordering, replay and dependency diagnostics have none. */
  reason?: string;
  message: string;
  source: SourceLocation;
  operationIndex?: number;
}
export interface MigrationSnapshot {
  filename: string;
  migrationName: string;
  /**
   * `applied`: fully understood. `inferred` (R12): applied, but something was ignored or skipped;
   * see diagnostics. `failed`: nothing usable, the schema carries over unchanged.
   * `blocked`: filenames are invalid or ambiguous, so the order is unknown.
   */
  status: 'applied' | 'inferred' | 'failed' | 'blocked';
  analysis: AnalysisResult;
  /** Null means unknown: blocked migrations, and schemaAfter/diff of failed ones. */
  schemaBefore: SchemaState | null;
  schemaAfter: SchemaState | null;
  diff: SchemaDiff | null;
  diagnostics: ProjectDiagnostic[];
  /** Tables whose shape is an inference after this migration (cumulative, sorted). Since core 0.18.0. */
  uncertainTables?: string[];
  /** R12.2: indexes into analysis.operations left out because their Schema::has* guard was false. */
  guardedOut?: number[];
}
export interface ProjectAnalysis {
  /** True when every migration was applied without inference. */
  complete: boolean;
  migrations: MigrationSnapshot[];
  diagnostics: ProjectDiagnostic[];
  initialSchema: SchemaState;
  /**
   * The replayed end state, including inferences (see uncertainTables). Null only when filenames
   * block replay. Before core 0.18.0 it was null whenever any migration failed.
   */
  finalSchema: SchemaState | null;
  /** Since core 0.18.0 the same as the replay end state; kept for older readers. */
  lastValidSchema: SchemaState;
  appliedCount: number;
  /** Since core 0.18.0. */
  inferredCount?: number;
  failedCount?: number;
  uncertainTables?: string[];
}
