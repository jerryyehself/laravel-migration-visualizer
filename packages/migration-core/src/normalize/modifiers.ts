import type { Column } from '../types.js';
import { arity, text, type Argument, type Call } from './arguments.js';
import { reject, within } from './rejection.js';

type Modifier = (column: Column, args: Argument[], name: string) => void;

const flag: Modifier = (column, args, name) => {
  arity(args, 0, 1);
  const value = args[0] === undefined ? true : args[0];
  if (typeof value !== 'boolean') reject('argument:value', `${name} expects a boolean.`);
  column[name as 'nullable' | 'unsigned'] = value;
};
const currentTime: Modifier = (column, args, name) => {
  arity(args, 0);
  if (!['timestamp', 'timestampTz', 'dateTime', 'dateTimeTz'].includes(column.type)) reject('combination:current-time-type', `${name} is supported only for timestamp, timestampTz, dateTime and dateTimeTz.`);
  if (name === 'useCurrent' && Object.hasOwn(column, 'default')) reject('combination:current-time-default', 'Combining useCurrent and default is unsupported.');
  column[name as 'useCurrent' | 'useCurrentOnUpdate'] = true;
};

const modifiers = new Map<string, Modifier>([
  ['nullable', flag], ['unsigned', flag],
  ['useCurrent', currentTime], ['useCurrentOnUpdate', currentTime],
  ['default', (column, args) => {
    if (column.useCurrent) reject('combination:current-time-default', 'Combining useCurrent and default is unsupported.');
    arity(args, 1); if (Array.isArray(args[0])) reject('argument:value', 'default expects a scalar.'); column.default = args[0];
  }],
  ['comment', (column, args) => { arity(args, 1); column.comment = text(args[0]); }],
  // Column position (MySQL only). The model does not represent column order, so these are accepted
  // without changing the column; the referenced column is not checked. See docs/compatibility.zh-TW.md.
  ['after', (_column, args) => { arity(args, 1); text(args[0]); }],
  ['first', (_column, args) => { arity(args, 0); }],
]);

export const isColumnModifier = (name: string) => modifiers.has(name);

/** Apply one ColumnDefinition modifier in place. */
export function modify(column: Column, { name, args }: Call) {
  const modifier = modifiers.get(name);
  if (!modifier) reject(`modifier:${name}`, `Unsupported column modifier: ${name}`);
  within(name, () => modifier(column, args, name));
}
