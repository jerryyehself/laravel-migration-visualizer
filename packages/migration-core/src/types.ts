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
  | { kind: 'dropForeignKey'; table: string; name: string }) & { source: SourceLocation };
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
}
export interface AnalysisResult { operations: AtomicOperation[]; diagnostics: Diagnostic[]; complete: boolean }
export interface SchemaState { tables: Record<string, { name: string; columns: Record<string, Column>; indexes: Record<string, SchemaIndex>; foreignKeys: Record<string, ForeignKey> }> }
