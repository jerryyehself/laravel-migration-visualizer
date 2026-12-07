import type { MigrationFile, SchemaDump, SchemaDumpDiagnostic, SchemaState } from '@lmv/migration-core';
// Type-only import: web tests run before core is built, so the parser is passed in by the caller.
export type DumpParser = (sql: string, file: string) => SchemaDump;

// R12.5: Laravel loads database/schema/<connection>-schema.sql into an empty database, then runs
// only the migrations its `migrations` rows do not list. The same happens here before analysis.

export interface DumpSummary {
  filename: string;
  /** False when the dump could not be used (unsupported dialect or nothing in it). */
  used: boolean;
  tables: number;
  /** Input migrations already contained in the dump, skipped like Laravel does. */
  skippedFiles: string[];
  uncertainTables: string[];
  diagnostics: SchemaDumpDiagnostic[];
}
export interface PreparedAnalysis {
  files: MigrationFile[];
  options: { initialSchema?: SchemaState; uncertainTables?: string[] };
  dump: DumpSummary | null;
}

const migrationName = (filename: string) => filename.split(/[\\/]/).pop()!.replace(/\.php$/i, '');

/** Whether a path looks like a Laravel schema dump: database/schema/*.sql. */
export const isSchemaDumpPath = (path: string) => /(^|[\\/])schema[\\/][^\\/]+\.sql$/i.test(path) || /-schema\.sql$/i.test(path);

export function prepareAnalysis(files: readonly MigrationFile[], dumpFile: MigrationFile | null, useDump: boolean, parseSchemaDump: DumpParser): PreparedAnalysis {
  if (!dumpFile || !useDump) return { files: [...files], options: {}, dump: null };
  const dump = parseSchemaDump(dumpFile.source, dumpFile.filename);
  const used = !dump.diagnostics.some(d => d.code === 'SCHEMA_DUMP_DIALECT' || d.code === 'SCHEMA_DUMP_EMPTY');
  const summary: DumpSummary = { filename: dumpFile.filename, used, tables: used ? Object.keys(dump.schema.tables).length : 0, skippedFiles: [], uncertainTables: used ? dump.uncertainTables : [], diagnostics: dump.diagnostics };
  if (!used) return { files: [...files], options: {}, dump: summary };
  const included = new Set(dump.migrations);
  const pending = files.filter(file => !included.has(migrationName(file.filename)));
  summary.skippedFiles = files.filter(file => included.has(migrationName(file.filename))).map(file => file.filename);
  return { files: pending, options: { initialSchema: dump.schema, uncertainTables: dump.uncertainTables }, dump: summary };
}
