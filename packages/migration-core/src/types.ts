export type Literal = string | number | boolean | null;
export interface SourceLocation { file: string; line: number; column: number }
export interface Column {
  name: string;
  type: string;
  nullable: boolean;
  unsigned?: boolean;
  autoIncrement?: boolean;
  primary?: boolean;
  length?: number;
  precision?: number;
  scale?: number;
  allowedValues?: string[];
  default?: Literal;
  /** Database current timestamp default; never an evaluated clock value. */
  useCurrent?: boolean;
  /** Database current timestamp on update intent; independent of the default. */
  useCurrentOnUpdate?: boolean;
  comment?: string;
}
export type IndexType = 'index' | 'unique' | 'primary';
export interface SchemaIndex { name: string; type: IndexType; columns: string[] }
export type ReferentialAction = 'cascade' | 'restrict' | 'set null' | 'no action';
export interface ForeignKey {
  name: string;
  columns: string[];
  referencedTable: string;
  referencedColumns: string[];
  onDelete?: ReferentialAction;
  onUpdate?: ReferentialAction;
}
export type AtomicOperation = ({ kind: 'createTable'; table: string }
  | { kind: 'renameTable'; table: string; to: string }
  | { kind: 'dropTable'; table: string; ifExists: boolean }
  | { kind: 'addColumn'; table: string; column: Column }
  | { kind: 'changeColumn'; table: string; column: Column }
  | { kind: 'dropColumn'; table: string; column: string }
  | { kind: 'renameColumn'; table: string; from: string; to: string }
  | { kind: 'addIndex'; table: string; index: SchemaIndex }
  | { kind: 'renameIndex'; table: string; from: string; to: string }
  | { kind: 'dropIndex'; table: string; name: string | null; indexType: IndexType }
  | { kind: 'addForeignKey'; table: string; foreignKey: ForeignKey }
  | { kind: 'dropForeignKey'; table: string; name: string }) & {
  source: SourceLocation;
  /** Set when the operation was extracted from code the analyzer ignored (R12); the result is an inference. */
  inferred?: true;
  /**
   * R12.2: `Schema::has*` conditions the operation sits under, outermost first. The operation
   * applies only when every guard holds against the schema at replay time.
   */
  guards?: SchemaGuard[];
};
/**
 * One `Schema::hasTable|hasColumn|hasColumns|hasIndex` call inside a guard condition.
 * `expect: false` means the call was negated with `!`.
 */
export type SchemaGuardCheck = { table: string; expect: boolean } & (
  | { kind: 'hasTable' }
  | { kind: 'hasColumns'; columns: string[] }
  | { kind: 'hasIndex'; index: string | string[]; indexType?: IndexType });
/**
 * An `if` condition made of checks joined by `&&`. The branch it guards runs when
 * (every check matches its `expect`) === `holds`; the else branch has `holds: false`.
 * Laravel evaluates the condition once, so operations sharing an `id` share one evaluation.
 */
export interface SchemaGuard { id: number; checks: SchemaGuardCheck[]; holds: boolean; source: SourceLocation }
export interface Diagnostic {
  code: string;
  /**
   * Stable reason code for statistics, e.g. `modifier:after`, `statement:db`,
   * `argument:expression:string`. Always set by analyzeMigration since core 0.16.0;
   * optional so earlier exported JSON remains readable. See docs/compatibility.zh-TW.md.
   */
  reason?: string;
  message: string;
  source: SourceLocation;
  /**
   * `fatal`: the file could not be analyzed at all. `inferred`: something was ignored and the
   * result is an inference for a person to judge. Always set since core 0.18.0 (R12).
   */
  level?: DiagnosticLevel;
  /** The table the diagnostic concerns, when it is known statically. */
  table?: string;
}
export type DiagnosticLevel = 'fatal' | 'inferred';
/**
 * `complete`: everything was understood. `inferred`: identifiable Schema syntax was kept and the
 * rest ignored. `failed`: nothing usable (parse error or no single migration class).
 */
export type AnalysisStatus = 'complete' | 'inferred' | 'failed';
export interface AnalysisResult {
  operations: AtomicOperation[];
  diagnostics: Diagnostic[];
  /** True only when there are no diagnostics at all. */
  complete: boolean;
  /** Always set since core 0.18.0. */
  status?: AnalysisStatus;
  /**
   * R12.3 (core 0.20.0): statements skipped because they cannot change structure, such as
   * `DB::table(...)` data operations. They are listed for reading, not reported as diagnostics,
   * and do not affect `complete` or `status`. Absent when nothing was skipped.
   */
  ignored?: IgnoredStatement[];
}
/** `reason` is a stable code: `statement:db-table` (R12.3) or `schema:connection-setting` (R12.4). */
export interface IgnoredStatement { reason: string; source: SourceLocation }
export interface SchemaState { tables: Record<string, { name: string; columns: Record<string, Column>; indexes: Record<string, SchemaIndex>; foreignKeys: Record<string, ForeignKey> }> }
