import type { SchemaState, SourceLocation } from './types.js';

// Shared pieces of the schema dump parsers (R12.5 MySQL, R13.1 PostgreSQL).

export interface SchemaDumpDiagnostic { code: string; message: string; source: SourceLocation; table?: string }
export interface SchemaDump {
  /** Tables in the dump, without Laravel's own `migrations` table. */
  schema: SchemaState;
  /** Migration names (filename without .php) already contained in the dump, in their recorded order. */
  migrations: string[];
  /** Tables with definitions this parser did not understand; their shape is an inference. */
  uncertainTables: string[];
  diagnostics: SchemaDumpDiagnostic[];
}

export type Dialect = 'mysql' | 'pgsql';
export interface Statement { text: string; line: number }
export interface DumpContext {
  schema: SchemaState;
  migrations: string[];
  /** Records a diagnostic; with a table, that table becomes uncertain. */
  report(code: string, message: string, line: number, table?: string): void;
}

/**
 * Split on `;` outside quotes and comments. MySQL: backticks quote, backslash escapes, `#` comments
 * and versioned comments (`/*!40101 ... *\/`) are dropped. PostgreSQL: standard strings (no backslash
 * escapes) and dollar-quoted bodies (`$$ ... $$`, `$tag$ ... $tag$`).
 */
export function statements(sql: string, dialect: Dialect): Statement[] {
  const result: Statement[] = [];
  const quotes = dialect === 'mysql' ? "'\"`" : "'\"";
  let current = '', line = 1, start = 1, i = 0;
  const flush = () => { if (current.trim()) result.push({ text: current.trim(), line: start }); current = ''; };
  const take = (end: number) => {
    for (let j = i; j < end; j++) if (sql[j] === '\n') line++;
    current += sql.slice(i, end); i = end;
  };
  while (i < sql.length) {
    const char = sql[i], next = sql[i + 1];
    if (!current.trim()) start = line;
    if (char === '-' && next === '-' || dialect === 'mysql' && char === '#') { while (i < sql.length && sql[i] !== '\n') i++; continue; }
    if (char === '/' && next === '*') {
      const end = sql.indexOf('*/', i + 2), stop = end < 0 ? sql.length : end + 2;
      for (let j = i; j < stop; j++) if (sql[j] === '\n') line++;
      i = stop; continue;
    }
    if (quotes.includes(char)) {
      let j = i + 1;
      while (j < sql.length && sql[j] !== char) j += dialect === 'mysql' && sql[j] === '\\' ? 2 : 1;
      take(Math.min(j + 1, sql.length)); continue;
    }
    const dollar = dialect === 'pgsql' && char === '$' ? /^\$[A-Za-z_]*\$/.exec(sql.slice(i, i + 64)) : null;
    if (dollar) {
      const end = sql.indexOf(dollar[0], i + dollar[0].length);
      take(end < 0 ? sql.length : end + dollar[0].length); continue;
    }
    if (char === '\n') line++;
    if (char === ';') { flush(); i++; continue; }
    current += char; i++;
  }
  flush();
  return result;
}

/** Split on commas at depth 0, outside quotes. */
export function topLevel(text: string, escapes = true): string[] {
  const parts: string[] = [];
  let depth = 0, quote = '', current = '';
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) { current += char; if (escapes && char === '\\') current += text[++i] ?? ''; else if (char === quote) quote = ''; continue; }
    if (char === "'" || char === '"' || char === '`') quote = char;
    else if (char === '(' || char === '[') depth++;
    else if (char === ')' || char === ']') depth--;
    else if (char === ',' && depth === 0) { parts.push(current.trim()); current = ''; continue; }
    current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}
