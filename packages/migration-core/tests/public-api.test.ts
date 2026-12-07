import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as core from '../src/index.js';
import type {
  AnalysisResult, AnalyzeProjectOptions, Column, Diagnostic, ForeignKey, IgnoredStatement, MigrationFile, MigrationSnapshot,
  ProjectAnalysis, ProjectDiagnostic, ReplayOptions, SchemaDump, SchemaDumpDiagnostic, SchemaGuard, SchemaIndex, SourceLocation, TableState,
} from '../src/index.js';

// R13.2: the 1.x contract, written out by hand (docs/core-api.zh-TW.md). Within 1.x, names and
// fields may be added but not renamed or removed. A failure here means the contract changed:
// update the document and the version deliberately, never just this list.

/** Compile-time: T has exactly the keys K (checked by `npm run typecheck`). */
type Exact<T, K extends PropertyKey> = [keyof T] extends [K] ? ([K] extends [keyof T] ? true : never) : never;
const exact = <T, K extends PropertyKey>(ok: Exact<T, K>): boolean => ok;
const fields = [
  exact<SourceLocation, 'file' | 'line' | 'column'>(true),
  exact<Column, 'name' | 'type' | 'nullable' | 'unsigned' | 'autoIncrement' | 'primary' | 'length' | 'precision' | 'scale' | 'allowedValues' | 'default' | 'useCurrent' | 'useCurrentOnUpdate' | 'comment'>(true),
  exact<SchemaIndex, 'name' | 'type' | 'columns'>(true),
  exact<ForeignKey, 'name' | 'columns' | 'referencedTable' | 'referencedColumns' | 'onDelete' | 'onUpdate'>(true),
  exact<TableState, 'name' | 'columns' | 'indexes' | 'foreignKeys'>(true),
  exact<SchemaGuard, 'id' | 'checks' | 'holds' | 'source'>(true),
  exact<Diagnostic, 'code' | 'reason' | 'message' | 'source' | 'level' | 'table'>(true),
  exact<IgnoredStatement, 'reason' | 'source'>(true),
  exact<AnalysisResult, 'operations' | 'diagnostics' | 'complete' | 'status' | 'ignored'>(true),
  exact<MigrationFile, 'filename' | 'source'>(true),
  exact<AnalyzeProjectOptions, 'initialSchema' | 'uncertainTables'>(true),
  exact<ProjectDiagnostic, 'phase' | 'severity' | 'level' | 'table' | 'code' | 'reason' | 'message' | 'source' | 'operationIndex'>(true),
  exact<MigrationSnapshot, 'filename' | 'migrationName' | 'status' | 'analysis' | 'schemaBefore' | 'schemaAfter' | 'diff' | 'diagnostics' | 'uncertainTables' | 'guardedOut'>(true),
  exact<ProjectAnalysis, 'complete' | 'migrations' | 'diagnostics' | 'initialSchema' | 'finalSchema' | 'lastValidSchema' | 'appliedCount' | 'inferredCount' | 'failedCount' | 'uncertainTables'>(true),
  exact<ReplayOptions, 'onSkip' | 'uncertain' | 'onUndecidedGuard' | 'onGuardedOut'>(true),
  exact<SchemaDump, 'schema' | 'migrations' | 'uncertainTables' | 'diagnostics'>(true),
  exact<SchemaDumpDiagnostic, 'code' | 'message' | 'source' | 'table'>(true),
];

describe('R13.2 core 1.x public contract', () => {
  it('exports exactly these runtime values', () => {
    expect(Object.keys(core).sort()).toEqual([
      'SchemaReplayError', 'analyzeMigration', 'analyzeProject', 'applyOperations', 'diffSchemas',
      'emptySchema', 'migrationName', 'orderMigrations', 'parseSchemaDump',
    ]);
    expect(fields.every(Boolean)).toBe(true);
  });

  it('uses only the documented diagnostic codes', () => {
    const dir = join(import.meta.dirname, '../src');
    const files = readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter(file => file.endsWith('.ts'));
    const codes = new Set(files.flatMap(file => [...readFileSync(join(dir, file), 'utf8').matchAll(/'([A-Z][A-Z_]{4,})'/g)].map(match => match[1])));
    expect([...codes].sort()).toEqual([
      'DUPLICATE_MIGRATION_NAME', 'INFERRED_CONVENTION', 'INVALID_MIGRATION_FILENAME', 'MIGRATION_COUNT', 'PARSE_ERROR',
      'SCHEMA_BLOCKED', 'SCHEMA_DUMP_DIALECT', 'SCHEMA_DUMP_EMPTY', 'SCHEMA_DUMP_IGNORED', 'SCHEMA_DUMP_UNSUPPORTED',
      'SCHEMA_GUARD_UNDECIDED', 'SCHEMA_REPLAY_SKIPPED', 'UNSUPPORTED_BLUEPRINT', 'UNSUPPORTED_SCHEMA', 'UNSUPPORTED_STATEMENT',
    ]);
  });
});
