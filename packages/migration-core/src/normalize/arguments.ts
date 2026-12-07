import type { Literal } from '../types.js';
import { reject, within } from './rejection.js';

// php-parser's heterogeneous AST stays private to the normalizer, never in the public model.
export type Node = { kind: string; [key: string]: any };

/** A static PHP scalar. Expressions, constants and variables are never evaluated. */
export function literal(node: Node): Literal {
  if (node?.kind === 'string' || node?.kind === 'boolean') return node.value;
  if (node?.kind === 'nullkeyword') return null;
  if (node?.kind === 'number') {
    const raw = node.value.replace(/_/g, '');
    // PHP legacy octal (010) differs from JavaScript Number('010'). Do not guess.
    if (!/^(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][+-]?[0-9]+)?$/.test(raw) && !/^\.[0-9]+(?:[eE][+-]?[0-9]+)?$/.test(raw)) reject('argument:numeric-format', 'Only decimal numeric literals are supported.');
    const value = Number(raw);
    if (Number.isFinite(value) && Math.abs(value) <= Number.MAX_SAFE_INTEGER) return value;
  }
  if (node?.kind === 'unary' && ['-', '+'].includes(node.type)) {
    const value = literal(node.what);
    if (typeof value === 'number') return node.type === '-' ? -value : value;
  }
  reject('argument:expression', 'Expected a static scalar literal; expressions are not evaluated.');
}

export type Argument = Literal | string[];

/** A static scalar, or an unkeyed array of static strings. */
export function argument(node: Node): Argument {
  if (node?.kind !== 'array') return literal(node);
  return node.items.map((item: Node) => {
    if (!item || item.key !== null || item.unpack || item.byRef) reject('argument:array-shape', 'Expected an unkeyed static string array.');
    const value = literal(item.value);
    if (typeof value !== 'string') reject('argument:array-shape', 'Expected a static string array.');
    return value;
  });
}

export function text(value: Argument | undefined): string {
  if (typeof value !== 'string' || !value.length) reject('argument:value', 'Expected a non-empty string.');
  return value;
}

export function integer(value: Argument | undefined, fallback: number, minimum = 0): number {
  if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < minimum) reject('argument:value', 'Expected a valid integer argument.');
  return value;
}

export function arity(args: unknown[], min: number, max = min) {
  if (args.length < min || args.length > max) reject('argument:count', `Expected ${min}–${max} arguments, received ${args.length}.`);
}

/** One method call in a fluent chain, with its arguments already reduced to static values. */
export interface Call { name: string; args: Argument[] }

/** Flatten `$table->a(...)->b(...)` into [a, b]; anything but a direct chain on the receiver is rejected. */
export function chain(node: Node, receiver: string): Call[] {
  if (node?.kind === 'variable' && node.name === receiver) return [];
  if (node?.kind !== 'call' || node.what.kind !== 'propertylookup' || node.what.offset.kind !== 'identifier') reject('blueprint:indirect-call', 'Expected a direct Blueprint method chain.');
  const name: string = node.what.offset.name;
  // R12.4: foreignIdFor(Model::class) names a class; `X::class` is a static string there only.
  const reduce = name.toLowerCase() === 'foreignidfor' ? (arg: Node) => classConstant(arg) ?? argument(arg) : argument;
  return [...chain(node.what.what, receiver), { name, args: within(name, () => node.arguments.map(reduce)) }];
}

/** `Order::class` → `Order` as written (namespace aliases are not resolved; only the basename is used). */
function classConstant(node: Node): string | undefined {
  return node?.kind === 'staticlookup' && node.offset?.kind === 'identifier' && String(node.offset.name).toLowerCase() === 'class' && node.what?.kind === 'name'
    ? String(node.what.name) : undefined;
}

export function indexColumns(value: Argument | undefined): string[] {
  const names = Array.isArray(value) ? value.map(text) : [text(value)];
  if (!names.length || new Set(names).size !== names.length) reject('argument:value', 'Index columns must be non-empty and distinct.');
  return names;
}

/** An optional explicit name; omitted and null both select Laravel's convention. */
export function explicitName(value: Argument | undefined): string | undefined {
  return value === undefined || value === null ? undefined : text(value);
}

/** Every node nested in `node`, depth first, without descending into nodes `stop` accepts. */
export function* nested(node: Node, stop: (node: Node) => boolean): Generator<Node> {
  for (const [key, value] of Object.entries(node)) {
    if (key === 'loc' || key === 'leadingComments' || key === 'trailingComments') continue;
    for (const child of Array.isArray(value) ? value : [value]) {
      if (!child || typeof child !== 'object' || typeof child.kind !== 'string') continue;
      if (stop(child)) yield child;
      else yield* nested(child, stop);
    }
  }
}
