import type { IndexType, SchemaGuard, SchemaGuardCheck, SourceLocation } from '../types.js';
import { argument, literal, text, type Node } from './arguments.js';

// R12.2: `if (Schema::hasTable(...))` and friends are a clear, recurring Laravel pattern. The
// condition cannot be decided while reading PHP, so it is kept on the operations and decided at
// replay time against the schema that exists then (see applyOperations).

/** One branch of a recognized `if` chain: the statements it runs and the guards they need. */
export interface GuardBranch { guards: SchemaGuard[]; statements: Node[] }

const statementsOf = (body: Node | null | undefined): Node[] => !body ? [] : body.kind === 'block' ? body.children : [body];

/**
 * Split `if (guard) {...} elseif (guard) {...} else {...}` into branches, or undefined when any
 * condition is not made only of `Schema::has*` calls joined by `&&` (each optionally negated).
 * Branch n runs when conditions 1..n-1 are false and condition n is true, as in PHP.
 */
export function guardBranches(node: Node, isSchema: (name: string | undefined) => boolean, nextId: () => number,
  location: (node?: Node) => SourceLocation): GuardBranch[] | undefined {
  const branches: GuardBranch[] = [];
  const failed: SchemaGuard[] = [];
  let current: Node | null | undefined = node;
  while (current?.kind === 'if') {
    const checks = condition(current.test, isSchema);
    if (!checks) return undefined;
    const guard = { id: nextId(), checks, source: location(current) };
    branches.push({ guards: [...failed, { ...guard, holds: true }], statements: statementsOf(current.body) });
    failed.push({ ...guard, holds: false });
    current = current.alternate;
  }
  if (current) branches.push({ guards: [...failed], statements: statementsOf(current) });
  return branches;
}

/** `a && !b && c`, where every operand is one Schema::has* call. */
function condition(node: Node, isSchema: (name: string | undefined) => boolean): SchemaGuardCheck[] | undefined {
  if (node?.kind === 'bin' && node.type === '&&') {
    const left = condition(node.left, isSchema), right = condition(node.right, isSchema);
    return left && right ? [...left, ...right] : undefined;
  }
  if (node?.kind === 'unary' && node.type === '!') {
    const inner = check(node.what, isSchema);
    return inner ? [{ ...inner, expect: !inner.expect }] : undefined;
  }
  const single = check(node, isSchema);
  return single ? [single] : undefined;
}

/** One `Schema::hasTable|hasColumn|hasColumns|hasIndex` call with static arguments. */
function check(node: Node, isSchema: (name: string | undefined) => boolean): SchemaGuardCheck | undefined {
  const lookup = node?.what;
  if (node?.kind !== 'call' || lookup?.kind !== 'staticlookup' || lookup.offset?.kind !== 'identifier' || !isSchema(lookup.what?.name)) return undefined;
  const args: Node[] = node.arguments;
  if (args.some(arg => arg?.kind === 'variadic' || arg?.kind === 'namedargument')) return undefined;
  try {
    const table = () => text(literal(args[0]));
    switch ((lookup.offset.name as string).toLowerCase()) {
      case 'hastable':
        return args.length === 1 ? { kind: 'hasTable', table: table(), expect: true } : undefined;
      case 'hascolumn':
        return args.length === 2 ? { kind: 'hasColumns', table: table(), columns: [text(literal(args[1]))], expect: true } : undefined;
      case 'hascolumns': {
        const columns = args.length === 2 ? argument(args[1]) : undefined;
        return Array.isArray(columns) && columns.length ? { kind: 'hasColumns', table: table(), columns, expect: true } : undefined;
      }
      case 'hasindex': {
        if (args.length < 2 || args.length > 3) return undefined;
        const index = argument(args[1]);
        if (!(typeof index === 'string' && index) && !(Array.isArray(index) && index.length)) return undefined;
        const type = args.length === 3 ? literal(args[2]) : null;
        // Laravel compares the type with the index metadata; only primary and unique map onto this model.
        const indexType = type === null ? undefined : typeof type === 'string' && ['primary', 'unique'].includes(type.toLowerCase()) ? type.toLowerCase() as IndexType : null;
        if (indexType === null) return undefined;
        return { kind: 'hasIndex', table: table(), index: index as string | string[], ...(indexType ? { indexType } : {}), expect: true };
      }
      default: return undefined;
    }
  } catch { return undefined; }
}
