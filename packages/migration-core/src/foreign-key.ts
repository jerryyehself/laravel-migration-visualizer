import type { ForeignKey, Literal, ReferentialAction } from './types.js';
import { reject, within } from './normalize/rejection.js';

type Call = { name: string; args: (Literal | string[])[] };
const actions = new Set<string>(['cascade', 'restrict', 'set null', 'no action']);
const shortcuts: Record<string, ReferentialAction> = { cascade:'cascade', restrict:'restrict', null:'set null', noAction:'no action' };

export const isForeignKeyModifier = (name: string) => name === 'onDelete' || name === 'onUpdate' || /^(cascade|restrict|null|noAction)On(Delete|Update)$/.test(name);

/** Apply only ForeignKeyDefinition modifiers, not ColumnDefinition modifiers. */
export function foreignActions(key: ForeignKey, calls: Call[]): void {
  const seen = new Set<string>();
  for (const call of calls) {
    let property: 'onDelete' | 'onUpdate';
    let action: ReferentialAction;
    if (call.name === 'onDelete' || call.name === 'onUpdate') {
      property = call.name;
      if (call.args.length !== 1 || typeof call.args[0] !== 'string' || !actions.has(call.args[0])) within(call.name, () => reject('argument:value', 'Expected a supported referential action.'));
      action = call.args[0] as ReferentialAction;
    } else {
      const match = /^(cascade|restrict|null|noAction)On(Delete|Update)$/.exec(call.name);
      if (!match || call.args.length !== 0) reject(`foreign-modifier:${call.name}`, `Unsupported foreign key modifier: ${call.name}`);
      property = match[2] === 'Delete' ? 'onDelete' : 'onUpdate';
      action = shortcuts[match[1]];
    }
    if (seen.has(property)) reject('combination:repeated-foreign-action', `Repeated foreign key action: ${property}`);
    seen.add(property);
    key[property] = action;
  }
}

// Deliberately bounded: do not pretend to implement Laravel's configurable inflector.
const conventionalTables = new Map(['user', 'post', 'account', 'team', 'role', 'product', 'order', 'comment'].map(noun => [`${noun}_id`, `${noun}s`]));
export function inferReferencedTable(column: string, reference: string): string {
  const table = reference === 'id' ? conventionalTables.get(column) : undefined;
  if (!table) reject('inference:referenced-table', 'Cannot safely infer referenced table; pass an explicit table to constrained().');
  return table;
}
