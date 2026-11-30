import type { Column } from '../types.js';
import { arity, text, type Argument, type Call } from './arguments.js';

type Modifier = (column: Column, args: Argument[], name: string) => void;

const flag: Modifier = (column, args, name) => {
  arity(args, 0, 1);
  const value = args[0] === undefined ? true : args[0];
  if (typeof value !== 'boolean') throw new Error(`${name} expects a boolean.`);
  column[name as 'nullable' | 'unsigned'] = value;
};
const currentTime: Modifier = (column, args, name) => {
  arity(args, 0);
  if (!['timestamp', 'timestampTz', 'dateTime', 'dateTimeTz'].includes(column.type)) throw new Error(`${name} is supported only for timestamp, timestampTz, dateTime and dateTimeTz.`);
  if (name === 'useCurrent' && Object.hasOwn(column, 'default')) throw new Error('Combining useCurrent and default is unsupported.');
  column[name as 'useCurrent' | 'useCurrentOnUpdate'] = true;
};

const modifiers = new Map<string, Modifier>([
  ['nullable', flag], ['unsigned', flag],
  ['useCurrent', currentTime], ['useCurrentOnUpdate', currentTime],
  ['default', (column, args) => {
    if (column.useCurrent) throw new Error('Combining useCurrent and default is unsupported.');
    arity(args, 1); if (Array.isArray(args[0])) throw new Error('default expects a scalar.'); column.default = args[0];
  }],
  ['comment', (column, args) => { arity(args, 1); column.comment = text(args[0]); }],
]);

/** Apply one ColumnDefinition modifier in place. */
export function modify(column: Column, { name, args }: Call) {
  const modifier = modifiers.get(name);
  if (!modifier) throw new Error(`Unsupported column modifier: ${name}`);
  modifier(column, args, name);
}
