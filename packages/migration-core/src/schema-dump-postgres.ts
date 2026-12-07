import { indexName } from './index-name.js';
import { statements, topLevel, type DumpContext } from './schema-dump-sql.js';
import type { Column, ForeignKey, Literal, ReferentialAction, SchemaState } from './types.js';

type Table = SchemaState['tables'][string];

// R13.1: what `php artisan schema:dump` produces for PostgreSQL (plain-format pg_dump --schema-only,
// then the `migrations` rows from a data-only dump). Unlike mysqldump, pg_dump writes columns in
// CREATE TABLE and adds keys, unique constraints, foreign keys, sequence defaults and indexes
// afterwards with ALTER TABLE / CREATE INDEX. Column types are read back through Laravel's
// PostgresGrammar: string → character varying(n), increments → integer + sequence default,
// enum → character varying with a CHECK (... = ANY (ARRAY[...])) constraint.

const ID = String.raw`(?:"(?:[^"]|"")+"|[A-Za-z_][\w$]*)`;
/** Optionally schema-qualified name; the schema part is dropped. */
const QNAME = String.raw`(?:${ID}\.)?(${ID})`;
const ident = (raw: string) => raw.startsWith('"') ? raw.slice(1, -1).replace(/""/g, '"') : raw.toLowerCase();
const unquote = (value: string) => value.slice(1, -1).replace(/''/g, "'");

/** A plain column list; undefined when an element is an expression (e.g. `lower(email)`). */
function columnList(list: string): string[] | undefined {
  const columns: string[] = [];
  for (const part of topLevel(list, false)) {
    const match = new RegExp(String.raw`^(${ID})(?:\s+(?:ASC|DESC|NULLS\s+(?:FIRST|LAST)|[a-z_]+_ops))*$`, 'i').exec(part);
    if (!match) return undefined;
    columns.push(ident(match[1]));
  }
  return columns;
}

interface TypeRule { pattern: RegExp; map: (match: RegExpExecArray) => Partial<Column> }
const types: TypeRule[] = [
  { pattern: /^(?:character varying|varchar)(?:\((\d+)\))?/i, map: m => ({ type: 'string', ...(m[1] ? { length: Number(m[1]) } : {}) }) },
  { pattern: /^(?:character|char)\((\d+)\)/i, map: m => ({ type: 'char', length: Number(m[1]) }) },
  { pattern: /^(?:bigint|int8)\b/i, map: () => ({ type: 'bigInteger' }) },
  { pattern: /^(?:integer|int4|int)\b/i, map: () => ({ type: 'integer' }) },
  { pattern: /^(?:smallint|int2)\b/i, map: () => ({ type: 'smallInteger' }) },
  { pattern: /^(?:boolean|bool)\b/i, map: () => ({ type: 'boolean' }) },
  { pattern: /^uuid\b/i, map: () => ({ type: 'uuid' }) },
  { pattern: /^jsonb\b/i, map: () => ({ type: 'jsonb' }) },
  { pattern: /^json\b/i, map: () => ({ type: 'json' }) },
  { pattern: /^text\b/i, map: () => ({ type: 'text' }) },
  { pattern: /^date\b/i, map: () => ({ type: 'date' }) },
  { pattern: /^bytea\b/i, map: () => ({ type: 'binary' }) },
  { pattern: /^inet\b/i, map: () => ({ type: 'ipAddress' }) },
  { pattern: /^macaddr\b/i, map: () => ({ type: 'macAddress' }) },
  { pattern: /^double precision\b/i, map: () => ({ type: 'double' }) },
  { pattern: /^real\b/i, map: () => ({ type: 'float', precision: 24 }) },
  { pattern: /^numeric(?:\((\d+)(?:,\s*(\d+))?\))?/i, map: m => ({ type: 'decimal', ...(m[1] ? { precision: Number(m[1]), scale: Number(m[2] ?? 0) } : {}) }) },
  { pattern: /^timestamp(?:\((\d+)\))?(?:\s+with(out)?\s+time\s+zone)?/i, map: m => ({ type: m[0].toLowerCase().includes('with time zone') ? 'timestampTz' : 'timestamp', precision: Number(m[1] ?? 0) }) },
  { pattern: /^time(?:\((\d+)\))?(?:\s+with(out)?\s+time\s+zone)?/i, map: m => ({ type: m[0].toLowerCase().includes('with time zone') ? 'timeTz' : 'time', precision: Number(m[1] ?? 0) }) },
];

/** PostgreSQL writes defaults with explicit casts: `'abc'::character varying`, `'1.50'::numeric`, `false`. */
function defaultValue(raw: string, col: Column): void {
  const value = raw.trim().replace(/^\((.*)\)$/s, '$1');
  if (/^nextval\(/i.test(value)) { col.autoIncrement = true; return; }
  if (/^(CURRENT_TIMESTAMP|now\(\))(\(\d*\))?$/i.test(value)) { col.useCurrent = true; return; }
  if (/^NULL\b/i.test(value)) return;
  const quoted = /^('(?:[^']|'')*')(?:::[\w\s"]+(?:\(\d+\))?)?$/.exec(value);
  const text = quoted ? unquote(quoted[1]) : value;
  let literal: Literal = text;
  if (col.type === 'boolean' && /^(true|false)$/i.test(text)) literal = text.toLowerCase() === 'true';
  else if (/Integer$|^integer$|^decimal$|^float$|^double$/.test(col.type) && /^-?\d+(\.\d+)?$/.test(text)) {
    const number = Number(text);
    if (Number.isSafeInteger(number) || !Number.isInteger(number)) literal = number;
  }
  col.default = literal;
}

function column(definition: string): Column | undefined {
  const head = new RegExp(String.raw`^(${ID})\s+`).exec(definition);
  if (!head) return undefined;
  const afterName = definition.slice(head[0].length);
  for (const rule of types) {
    const match = rule.pattern.exec(afterName);
    if (!match) continue;
    const rest = afterName.slice(match[0].length);
    if (/^\s*\[\]/.test(rest) || /\bGENERATED\s+ALWAYS\s+AS\s+\(/i.test(rest)) return undefined;
    const col = { name: ident(head[1]), ...rule.map(match), nullable: !/\bNOT\s+NULL\b/i.test(rest) } as Column;
    if (/\bGENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY\b/i.test(rest)) col.autoIncrement = true;
    const fallback = /\bDEFAULT\s+([\s\S]+?)(?=\s+(?:NOT\s+NULL|NULL|COLLATE|CONSTRAINT|GENERATED)\b|$)/i.exec(rest);
    if (fallback) defaultValue(fallback[1], col);
    return col;
  }
  return undefined;
}

const action = (value: string | undefined): ReferentialAction | undefined => value === undefined ? undefined : value.toLowerCase().replace(/\s+/g, ' ') as ReferentialAction;
const ACTION = '(CASCADE|RESTRICT|SET\\s+NULL|SET\\s+DEFAULT|NO\\s+ACTION)';

export function parsePostgresDump(sql: string, { schema, migrations, report }: DumpContext): void {
  // COPY ... FROM stdin is followed by tab-separated rows up to `\.`; take the migrations rows out
  // before splitting statements, keeping line numbers.
  const copy = new RegExp(String.raw`^COPY\s+${QNAME}\s*\(([^)]*)\)\s+FROM\s+stdin;[^\n]*\n([\s\S]*?)^\\\.[ \t]*$`, 'gim');
  sql = sql.replace(copy, (block, table: string, list: string, rows: string) => {
    if (ident(table) === 'migrations') {
      const position = (columnList(list) ?? []).indexOf('migration');
      for (const row of rows.split('\n')) if (row && position >= 0) migrations.push(row.split('\t')[position]);
    }
    return block.replace(/[^\n]/g, ' ');
  });
  const tables = schema.tables;
  const known = (raw: string, line: number, what: string): Table | undefined => {
    const table = tables[ident(raw)];
    if (!table && ident(raw) !== 'migrations') report('SCHEMA_DUMP_UNSUPPORTED', `${what} refers to unknown table ${ident(raw)}.`, line);
    return table;
  };
  // Shared by ALTER TABLE ... ADD CONSTRAINT and constraints written inside CREATE TABLE.
  const constraint = (table: Table, text: string): boolean => {
    const named = new RegExp(String.raw`^CONSTRAINT\s+(${ID})\s+([\s\S]*)$`, 'i').exec(text);
    const name = named ? ident(named[1]) : undefined, body = named ? named[2] : text;
    let match: RegExpExecArray | null;
    if ((match = /^PRIMARY\s+KEY\s*\(([^)]*)\)$/i.exec(body))) {
      const columns = columnList(match[1]) ?? [];
      const key = indexName(table.name, columns, 'primary');
      table.indexes[key] = { name: key, type: 'primary', columns };
      for (const column of columns) if (table.columns[column]) table.columns[column].primary = true;
    } else if ((match = /^UNIQUE\s*\(([^)]*)\)$/i.exec(body))) {
      const columns = columnList(match[1]) ?? [];
      const key = name ?? indexName(table.name, columns, 'unique');
      table.indexes[key] = { name: key, type: 'unique', columns };
    } else if ((match = new RegExp(String.raw`^FOREIGN\s+KEY\s*\(([^)]*)\)\s*REFERENCES\s+${QNAME}\s*\(([^)]*)\)((?:\s+(?:ON\s+(?:DELETE|UPDATE)\s+${ACTION}|NOT\s+VALID|DEFERRABLE|NOT\s+DEFERRABLE|INITIALLY\s+\w+|MATCH\s+\w+))*)$`, 'i').exec(body))) {
      const columns = columnList(match[1]) ?? [];
      const key: ForeignKey = { name: name ?? indexName(table.name, columns, 'foreign'), columns, referencedTable: ident(match[2]), referencedColumns: columnList(match[3]) ?? [] };
      const onDelete = action(new RegExp(`ON\\s+DELETE\\s+${ACTION}`, 'i').exec(match[4])?.[1]);
      const onUpdate = action(new RegExp(`ON\\s+UPDATE\\s+${ACTION}`, 'i').exec(match[4])?.[1]);
      if (onDelete) key.onDelete = onDelete;
      if (onUpdate) key.onUpdate = onUpdate;
      table.foreignKeys[key.name] = key;
    } else if ((match = new RegExp(String.raw`^CHECK\s*\(\(\((${ID})\)::text\s*=\s*ANY\s*\(\(?ARRAY\[([\s\S]*)\]\)?::text\[\]\)\)\)$`, 'i').exec(body))) {
      // Laravel's PostgreSQL enum: a varchar column with an allowed-values CHECK.
      const col = table.columns[ident(match[1])];
      if (col && col.type === 'string') {
        col.type = 'enum'; delete col.length;
        col.allowedValues = topLevel(match[2], false).map(value => unquote(value.replace(/::[\w\s"]+$/, '')));
      }
    } else if (!/^CHECK\b/i.test(body)) return false;
    return true;
  };

  for (const { text, line } of statements(sql, 'pgsql')) {
    let match: RegExpExecArray | null;
    if ((match = new RegExp(String.raw`^CREATE\s+(?:UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?${QNAME}\s*\(([\s\S]*)\)[^)]*$`, 'i').exec(text))) {
      const name = ident(match[1]);
      if (name === 'migrations') continue;
      const table: Table = { name, columns: {}, indexes: {}, foreignKeys: {} };
      tables[name] = table;
      const later: string[] = [];
      for (const part of topLevel(match[2], false)) {
        if (/^(CONSTRAINT|PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK)\b/i.test(part)) { later.push(part); continue; }
        const col = column(part);
        if (col) table.columns[col.name] = col;
        else report('SCHEMA_DUMP_UNSUPPORTED', `Unsupported column definition in ${name}: ${part.slice(0, 80)}`, line, name);
      }
      for (const part of later) if (!constraint(table, part)) report('SCHEMA_DUMP_UNSUPPORTED', `Unsupported table element in ${name}: ${part.slice(0, 80)}`, line, name);
      continue;
    }
    if ((match = new RegExp(String.raw`^ALTER\s+TABLE\s+(?:ONLY\s+)?${QNAME}\s+([\s\S]*)$`, 'i').exec(text))) {
      const table = known(match[1], line, 'ALTER TABLE');
      if (!table) continue;
      const action = match[2];
      let sub: RegExpExecArray | null;
      if ((sub = /^ADD\s+([\s\S]*)$/i.exec(action)) && constraint(table, sub[1])) continue;
      if ((sub = new RegExp(String.raw`^ALTER\s+COLUMN\s+(${ID})\s+(?:SET\s+DEFAULT\s+nextval\(|ADD\s+GENERATED\s+(?:ALWAYS|BY\s+DEFAULT)\s+AS\s+IDENTITY\b)`, 'i').exec(action))) {
        const col = table.columns[ident(sub[1])];
        if (col) { col.autoIncrement = true; continue; }
      }
      if (/^OWNER\s+TO\b/i.test(action)) continue;
      report('SCHEMA_DUMP_UNSUPPORTED', `Unsupported ALTER TABLE on ${table.name}: ${action.slice(0, 80)}`, line, table.name);
      continue;
    }
    if ((match = new RegExp(String.raw`^CREATE\s+(UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?(${ID})\s+ON\s+(?:ONLY\s+)?${QNAME}\s+(?:USING\s+(\w+)\s*)?\(([\s\S]*?)\)(?:\s+INCLUDE\s*\([^)]*\))?(\s+WHERE\s+[\s\S]*)?$`, 'i').exec(text))) {
      const table = known(match[3], line, 'CREATE INDEX');
      if (!table) continue;
      const name = ident(match[2]), method = (match[4] ?? 'btree').toLowerCase(), columns = columnList(match[5]);
      if (method !== 'btree' || !columns) {
        const kind = method === 'gin' ? 'Full-text (gin)' : method === 'gist' ? 'Spatial (gist)' : method === 'btree' ? 'Expression' : method;
        report('SCHEMA_DUMP_UNSUPPORTED', `${kind} index ${name} on ${table.name} is not modeled.`, line, table.name);
        continue;
      }
      table.indexes[name] = { name, type: match[1] ? 'unique' : 'index', columns };
      if (match[6]) report('SCHEMA_DUMP_UNSUPPORTED', `Partial index ${name} on ${table.name}: the WHERE condition is not modeled.`, line, table.name);
      continue;
    }
    if ((match = new RegExp(String.raw`^COMMENT\s+ON\s+COLUMN\s+(?:${ID}\.)?(${ID})\.(${ID})\s+IS\s+('(?:[^']|'')*'|NULL)$`, 'i').exec(text))) {
      const col = tables[ident(match[1])]?.columns[ident(match[2])];
      if (col && match[3] !== 'NULL') col.comment = unquote(match[3]);
      continue;
    }
    if ((match = new RegExp(String.raw`^INSERT\s+INTO\s+${QNAME}\s*(?:\(([^)]*)\))?\s*VALUES\s*([\s\S]*)$`, 'i').exec(text))) {
      if (ident(match[1]) !== 'migrations') continue;
      const position = match[2] ? (columnList(match[2]) ?? []).indexOf('migration') : 1;
      for (const tuple of match[3].matchAll(/\(((?:[^()']|'(?:[^']|'')*')*)\)/g)) {
        const field = topLevel(tuple[1], false)[position];
        if (field?.startsWith("'")) migrations.push(unquote(field));
      }
      continue;
    }
    if (/^CREATE\s+(?:OR\s+REPLACE\s+)?(?:FUNCTION|PROCEDURE|TRIGGER|CONSTRAINT\s+TRIGGER|VIEW|MATERIALIZED\s+VIEW|TYPE|DOMAIN|RULE|POLICY|AGGREGATE)\b/i.test(text)) {
      report('SCHEMA_DUMP_IGNORED', `Ignored: ${text.split(/\s+/).slice(0, 3).join(' ')}`, line);
    }
    // SET, SELECT pg_catalog.*, sequences, extensions, schemas and comments on other objects carry no table structure.
  }
}
