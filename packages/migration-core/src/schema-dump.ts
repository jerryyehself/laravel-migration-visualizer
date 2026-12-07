import { parseMysqlDump } from './schema-dump-mysql.js';
import { parsePostgresDump } from './schema-dump-postgres.js';
import { statements, type Dialect, type SchemaDump, type SchemaDumpDiagnostic } from './schema-dump-sql.js';
import type { SchemaState } from './types.js';

export type { SchemaDump, SchemaDumpDiagnostic } from './schema-dump-sql.js';

// `php artisan schema:dump` writes the database structure and the `migrations` rows to
// database/schema/<connection>-schema.sql. Laravel loads it into an empty database, then runs only
// the migrations not listed there. Parsed dialects: MySQL/MariaDB (R12.5) and PostgreSQL plain-format
// pg_dump (R13.1). SQL inside migrations is never parsed (AGENTS: the SQL exception is limited to
// schema dumps).

function dialect(sql: string): Dialect | undefined {
  if (/^\s*CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`/im.test(sql)) return 'mysql';
  if (/PostgreSQL database dump|^\s*(?:SELECT\s+pg_catalog\.|ALTER\s+TABLE\s+ONLY\s|COPY\s+\S+\s*\([^)]*\)\s+FROM\s+stdin)/im.test(sql)) return 'pgsql';
  return /^\s*CREATE\s+TABLE\b/im.test(sql) ? undefined : 'mysql';
}

export function parseSchemaDump(sql: string, file = 'schema.sql'): SchemaDump {
  const schema: SchemaState = { tables: {} };
  const migrations: string[] = [], diagnostics: SchemaDumpDiagnostic[] = [], uncertain = new Set<string>();
  const report = (code: string, message: string, line: number, table?: string) => {
    diagnostics.push({ code, message, source: { file, line, column: 0 }, ...(table === undefined ? {} : { table }) });
    if (table !== undefined) uncertain.add(table);
  };
  const kind = dialect(sql);
  if (kind === undefined) {
    const line = sql.slice(0, sql.search(/^\s*CREATE\s+TABLE\b/im)).split('\n').length;
    report('SCHEMA_DUMP_DIALECT', 'Only MySQL/MariaDB and PostgreSQL schema dumps are supported; this dump was not used.', line);
    return { schema, migrations, uncertainTables: [], diagnostics };
  }
  const context = { schema, migrations, report };
  if (kind === 'mysql') parseMysqlDump(statements(sql, kind), context);
  else parsePostgresDump(sql, context);
  if (!Object.keys(schema.tables).length && !migrations.length && !diagnostics.length) report('SCHEMA_DUMP_EMPTY', 'No CREATE TABLE statements were found.', 1);
  return { schema, migrations, uncertainTables: [...uncertain].filter(table => table in schema.tables).sort(), diagnostics };
}
