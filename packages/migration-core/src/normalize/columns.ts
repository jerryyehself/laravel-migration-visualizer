import type { Column } from '../types.js';
import { arity, integer, text, type Argument, type Call } from './arguments.js';
import { Rejection, reject } from './rejection.js';

/** Helpers whose column names are fixed or optional (no required name argument). */
type HelperDefinition = (args: Argument[], method: string) => Column[];
/** Ordinary definitions whose first argument is the column name. */
type NamedDefinition = (name: string, args: Argument[], method: string) => Column[];

const timestampPair: HelperDefinition = (args, method) => {
  arity(args, 0, 1);
  return ['created_at', 'updated_at'].map(name => ({ name, type: method === 'timestampsTz' ? 'timestampTz' : 'timestamp', nullable: true, precision: integer(args[0], 0) }));
};
const autoIncrement: HelperDefinition = (args, method) => {
  arity(args, method === 'id' ? 0 : 1, 1);
  return [{ name: text(args[0] === undefined ? 'id' : args[0]), type: method === 'increments' ? 'integer' : 'bigInteger', nullable: false, unsigned: true, autoIncrement: true, primary: true }];
};
const softDeletes: HelperDefinition = (args, method) => {
  arity(args, 0, 2);
  return [{ name: text(args[0] === undefined ? 'deleted_at' : args[0]), type: method === 'softDeletesTz' ? 'timestampTz' : 'timestamp', nullable: true, precision: integer(args[1], 0) }];
};

/** Timestamp pair helpers expand to two columns and accept no chained modifiers. */
export const timestampPairHelpers = new Set(['timestamps', 'timestampsTz', 'nullableTimestamps']);

const helpers = new Map<string, HelperDefinition>([
  ...[...timestampPairHelpers].map(name => [name, timestampPair] as const),
  ['id', autoIncrement], ['increments', autoIncrement], ['bigIncrements', autoIncrement],
  ['rememberToken', args => { arity(args, 0); return [{ name: 'remember_token', type: 'string', length: 100, nullable: true }]; }],
  ['softDeletes', softDeletes], ['softDeletesTz', softDeletes],
  // Blueprint::ipAddress($column = 'ip_address')
  ['ipAddress', args => { arity(args, 0, 1); return [{ name: text(args[0] === undefined ? 'ip_address' : args[0]), type: 'ipAddress', nullable: false }]; }],
]);

const simpleTypes = ['text', 'longText', 'mediumText', 'boolean', 'date', 'json', 'jsonb', 'uuid'];
const integerTypes = ['integer', 'bigInteger', 'smallInteger', 'tinyInteger', 'mediumInteger', 'unsignedInteger', 'unsignedBigInteger', 'unsignedSmallInteger', 'unsignedTinyInteger', 'unsignedMediumInteger'];
const temporalTypes = ['timestamp', 'dateTime', 'time', 'timestampTz', 'dateTimeTz', 'timeTz'];

const simple: NamedDefinition = (name, args, method) => {
  // Optional integer flags are deliberately excluded.
  arity(args, 1);
  const unsigned = method.startsWith('unsigned');
  const type = unsigned ? method[8].toLowerCase() + method.slice(9) : method;
  return [{ name, type, nullable: false, ...(unsigned ? { unsigned: true } : {}) }];
};
/** A static boolean flag argument; omitted means false. */
function flag(value: Argument | undefined): boolean {
  if (value === undefined) return false;
  if (typeof value !== 'boolean') reject('argument:value', 'Expected a static boolean flag.');
  return value;
}
/**
 * Blueprint::integer($column, $autoIncrement = false, $unsigned = false), and the same for every
 * integer size; unsigned*($column, $autoIncrement = false). An auto-increment column is the
 * primary key, as increments() is (R12.4).
 */
const integerDefinition: NamedDefinition = (name, args, method) => {
  const unsignedMethod = method.startsWith('unsigned');
  arity(args, 1, unsignedMethod ? 2 : 3);
  const type = unsignedMethod ? method[8].toLowerCase() + method.slice(9) : method;
  const autoIncrement = flag(args[1]), unsigned = unsignedMethod || flag(args[2]);
  return [{ name, type, nullable: false, ...(unsigned ? { unsigned: true } : {}), ...(autoIncrement ? { autoIncrement: true, primary: true } : {}) }];
};
const sized: NamedDefinition = (name, args, method) => {
  arity(args, 1, 2);
  return [{ name, type: method, nullable: false, length: integer(args[1], 255, 1) }];
};
const temporal: NamedDefinition = (name, args, method) => {
  arity(args, 1, 2);
  return [{ name, type: method, nullable: false, precision: integer(args[1], 0) }];
};

const named = new Map<string, NamedDefinition>([
  ['enum', (name, args) => {
    arity(args, 2);
    const allowedValues = args[1];
    if (!Array.isArray(allowedValues) || !allowedValues.length || new Set(allowedValues).size !== allowedValues.length) reject('argument:value', 'enum requires a non-empty array of distinct static strings.');
    return [{ name, type: 'enum', nullable: false, allowedValues: [...allowedValues] }];
  }],
  ['foreignId', (name, args) => {
    arity(args, 1);
    return [{ name, type: 'bigInteger', nullable: false, unsigned: true, autoIncrement: false }];
  }],
  // Blueprint::foreignUuid($column): a uuid column that may be constrained() like foreignId.
  ['foreignUuid', (name, args) => { arity(args, 1); return [{ name, type: 'uuid', nullable: false }]; }],
  // Blueprint::float($column, $precision = 53) as of Laravel 11. Before 11 it was
  // float($column, $total = 8, $places = 2, $unsigned = false); three or four arguments can only
  // be that older form (R12.4). Two arguments keep the Laravel 11 reading.
  ['float', (name, args) => {
    arity(args, 1, 4);
    if (args.length <= 2) return [{ name, type: 'float', nullable: false, precision: integer(args[1], 53, 1) }];
    const precision = integer(args[1], 8, 1), scale = integer(args[2], 2), unsigned = flag(args[3]);
    if (scale > precision) reject('argument:value', 'Float places exceed total digits.');
    return [{ name, type: 'float', nullable: false, precision, scale, ...(unsigned ? { unsigned: true } : {}) }];
  }],
  ['year', (name, args) => { arity(args, 1); return [{ name, type: 'year', nullable: false }]; }],
  ['string', sized], ['char', sized],
  ['decimal', (name, args, method) => {
    arity(args, 1, 3);
    const precision = integer(args[1], 8, 1), scale = integer(args[2], 2);
    if (scale > precision) reject('argument:value', 'Decimal scale exceeds precision.');
    return [{ name, type: method, nullable: false, precision, scale }];
  }],
  ...temporalTypes.map(type => [type, temporal] as const),
  ...simpleTypes.map(type => [type, simple] as const),
  ...integerTypes.map(type => [type, integerDefinition] as const),
]);

/** Every column-defining Blueprint method name, for case-insensitive lookup. */
export const columnMethodNames = (): string[] => [...helpers.keys(), ...named.keys()];

/** Whether `method` declares columns, as a helper or an ordinary named definition. */
export const isColumnDefinition = (method: string) => helpers.has(method) || named.has(method);

/** Single ordinary definitions that `change()` may replace; helpers and auto-increment are excluded. */
export const changeableTypes = new Set([...simpleTypes, ...integerTypes, 'string', 'char', 'decimal', 'enum', ...temporalTypes]);

/** Expand one column definition call into the columns it declares. */
export function columns({ name: method, args }: Call): Column[] {
  const helper = helpers.get(method);
  if (helper) return helper(args, method);
  // The name is validated before the method is looked up, as Blueprint receives it first.
  // An unknown method is still the real reason, so it replaces the argument reason.
  const definition = named.get(method);
  let name: string;
  try { name = text(args[0]); }
  catch (error) {
    if (!definition && error instanceof Rejection) reject(`blueprint-method:${method}`, error.message);
    throw error;
  }
  if (!definition) reject(`blueprint-method:${method}`, `Unsupported Blueprint API: ${method}`);
  return definition(name, args, method);
}
