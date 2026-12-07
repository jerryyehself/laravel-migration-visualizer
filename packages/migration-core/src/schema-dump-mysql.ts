import { indexName } from './index-name.js';
import { topLevel, type DumpContext, type Statement } from './schema-dump-sql.js';
import type { Column, ForeignKey, Literal, ReferentialAction, SchemaIndex, SchemaState } from './types.js';

// R12.5: what `php artisan schema:dump` produces for MySQL/MariaDB (mysqldump): CREATE TABLE with
// columns, keys and foreign keys, and INSERT INTO `migrations`.

const identifiers = (list: string) => [...list.matchAll(/`((?:[^`]|``)*)`(?:\s*\(\d+\))?/g)].map(match => match[1].replace(/``/g, '`'));
const unquote = (value: string) => value.slice(1, -1).replace(/''/g, "'").replace(/\\(.)/g, '$1');

const integerTypes: Record<string, string> = { tinyint: 'tinyInteger', smallint: 'smallInteger', mediumint: 'mediumInteger', int: 'integer', integer: 'integer', bigint: 'bigInteger' };
const plainTypes: Record<string, string> = { text: 'text', tinytext: 'tinyText', mediumtext: 'mediumText', longtext: 'longText', json: 'json', date: 'date', year: 'year', blob: 'binary', binary: 'binary', double: 'double', geometry: 'geometry', point: 'point' };
const temporalTypes: Record<string, string> = { datetime: 'dateTime', timestamp: 'timestamp', time: 'time' };

/** One column line of a MySQL CREATE TABLE, mapped onto the Blueprint vocabulary used by the model. */
function column(definition: string): Column | undefined {
  const head = /^`((?:[^`]|``)+)`\s+([a-z]+)(?:\(([^)]*)\))?((?:\s+unsigned|\s+zerofill)*)/i.exec(definition);
  if (!head) return undefined;
  const [, rawName, rawType, rawArgs, flags] = head;
  const name = rawName.replace(/``/g, '`'), sqlType = rawType.toLowerCase();
  const args = rawArgs === undefined ? [] : topLevel(rawArgs);
  const rest = definition.slice(head[0].length);
  const col: Column = { name, type: '', nullable: !/\bNOT\s+NULL\b/i.test(rest) };
  if (/unsigned/i.test(flags)) col.unsigned = true;
  if (sqlType === 'tinyint' && args[0] === '1') col.type = 'boolean';
  else if (integerTypes[sqlType]) col.type = integerTypes[sqlType];
  else if (sqlType === 'varchar' || sqlType === 'char') { col.type = sqlType === 'varchar' ? 'string' : 'char'; col.length = Number(args[0]); }
  else if (sqlType === 'decimal' || sqlType === 'float') {
    col.type = sqlType;
    if (args.length) { col.precision = Number(args[0]); if (args[1] !== undefined) col.scale = Number(args[1]); }
    else if (sqlType === 'float') col.precision = 53;
  } else if (sqlType === 'enum') { col.type = 'enum'; col.allowedValues = args.map(unquote); }
  else if (temporalTypes[sqlType]) { col.type = temporalTypes[sqlType]; col.precision = args.length ? Number(args[0]) : 0; }
  else if (plainTypes[sqlType]) col.type = plainTypes[sqlType];
  else return undefined;
  if (/\bAUTO_INCREMENT\b/i.test(rest)) col.autoIncrement = true;
  const fallback = /\bDEFAULT\s+('(?:[^'\\]|''|\\.)*'|[-\w.()]+)/i.exec(rest);
  if (fallback) {
    const raw = fallback[1];
    if (/^current_timestamp(\(\d*\))?$/i.test(raw)) col.useCurrent = true;
    else if (!/^null$/i.test(raw)) col.default = literal(raw.startsWith("'") ? unquote(raw) : raw, col.type);
  }
  if (/\bON\s+UPDATE\s+current_timestamp/i.test(rest)) col.useCurrentOnUpdate = true;
  const comment = /\bCOMMENT\s+('(?:[^'\\]|''|\\.)*')/i.exec(rest);
  if (comment) col.comment = unquote(comment[1]);
  return col;
}

/** MySQL stores every default as text; read it back the way the Blueprint default would be written. */
function literal(value: string, type: string): Literal {
  if (type === 'boolean' && (value === '0' || value === '1')) return value === '1';
  if (/Integer$|^integer$|^decimal$|^float$|^double$/.test(type) && /^-?\d+(\.\d+)?$/.test(value)) {
    const number = Number(value);
    if (Number.isSafeInteger(number) || !Number.isInteger(number)) return number;
  }
  return value;
}

const action = (value: string | undefined): ReferentialAction | undefined => value === undefined ? undefined : value.toLowerCase().replace(/\s+/g, ' ') as ReferentialAction;

export function parseMysqlDump(stmts: Statement[], { schema, migrations, report }: DumpContext): void {
  for (const { text, line } of stmts) {
    const create = /^CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?`((?:[^`]|``)+)`\s*\(([\s\S]*)\)[^)]*$/i.exec(text);
    if (create) {
      const name = create[1].replace(/``/g, '`');
      if (name === 'migrations') continue;
      const table: SchemaState['tables'][string] = { name, columns: {}, indexes: {}, foreignKeys: {} };
      const keys: { name: string; columns: string[] }[] = [];
      for (const part of topLevel(create[2])) {
        let match: RegExpExecArray | null;
        if (part.startsWith('`')) {
          const col = column(part);
          if (col) table.columns[col.name] = col;
          else report('SCHEMA_DUMP_UNSUPPORTED', `Unsupported column definition in ${name}: ${part.slice(0, 80)}`, line, name);
        } else if ((match = /^PRIMARY\s+KEY\s*\(([^)]*(?:\([^)]*\)[^)]*)*)\)/i.exec(part))) {
          const columns = identifiers(match[1]);
          table.indexes[indexName(name, columns, 'primary')] = { name: indexName(name, columns, 'primary'), type: 'primary', columns };
        } else if ((match = /^(UNIQUE\s+)?(?:KEY|INDEX)\s+`((?:[^`]|``)+)`\s*\((.*)\)/i.exec(part))) {
          keys.push({ name: match[2], columns: identifiers(match[3]) });
          if (match[1]) table.indexes[match[2]] = { name: match[2], type: 'unique', columns: identifiers(match[3]) };
        } else if ((match = /^CONSTRAINT\s+`((?:[^`]|``)+)`\s+FOREIGN\s+KEY\s*\(([^)]*)\)\s*REFERENCES\s+`((?:[^`]|``)+)`\s*\(([^)]*)\)(?:\s+ON\s+DELETE\s+(CASCADE|RESTRICT|SET\s+NULL|NO\s+ACTION))?(?:\s+ON\s+UPDATE\s+(CASCADE|RESTRICT|SET\s+NULL|NO\s+ACTION))?/i.exec(part))) {
          const key: ForeignKey = { name: match[1], columns: identifiers(match[2]), referencedTable: match[3], referencedColumns: identifiers(match[4]) };
          const onDelete = action(match[5]), onUpdate = action(match[6]);
          if (onDelete) key.onDelete = onDelete;
          if (onUpdate) key.onUpdate = onUpdate;
          table.foreignKeys[key.name] = key;
        } else if (/^(FULLTEXT|SPATIAL)\s+(KEY|INDEX)/i.test(part)) {
          report('SCHEMA_DUMP_UNSUPPORTED', `${part.split(/\s+/)[0]} index in ${name} is not modeled.`, line, name);
        } else if (!/^CONSTRAINT\s+`[^`]+`\s+CHECK\b/i.test(part)) {
          report('SCHEMA_DUMP_UNSUPPORTED', `Unsupported table element in ${name}: ${part.slice(0, 80)}`, line, name);
        }
      }
      // MySQL adds a plain KEY named after each foreign key; Laravel's foreign() never asked for it.
      for (const key of keys) if (!table.indexes[key.name] && !table.foreignKeys[key.name]) {
        table.indexes[key.name] = { name: key.name, type: 'index', columns: key.columns } satisfies SchemaIndex;
      }
      const primary = new Set(Object.values(table.indexes).filter(index => index.type === 'primary').flatMap(index => index.columns));
      for (const col of Object.values(table.columns)) if (primary.has(col.name)) col.primary = true;
      schema.tables[name] = table;
      continue;
    }
    if (/^INSERT\s+INTO\s+`migrations`/i.test(text)) {
      const values = text.slice(text.search(/\bVALUES\b/i) + 6);
      for (const tuple of values.matchAll(/\(([^()]*)\)/g)) {
        const fields = topLevel(tuple[1]);
        const nameField = fields.find(field => field.startsWith("'"));
        if (nameField) migrations.push(unquote(nameField));
      }
      continue;
    }
    if (/^(CREATE|ALTER)\s+(VIEW|TRIGGER|FUNCTION|PROCEDURE|ALGORITHM|DEFINER|SQL)/i.test(text)) report('SCHEMA_DUMP_IGNORED', `Ignored: ${text.split(/\s+/).slice(0, 3).join(' ')}`, line);
  }
}
