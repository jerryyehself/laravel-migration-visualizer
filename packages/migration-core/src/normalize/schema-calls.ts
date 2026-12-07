import type { AtomicOperation, SchemaGuard, SourceLocation } from '../types.js';
import type { GuardBranch } from './guards.js';
import { arity, literal, nested, text, type Node } from './arguments.js';
import { blueprintExpression, canonicalMethod } from './blueprint.js';
import { reasonOf, reject, within } from './rejection.js';

/** What a Schema facade handler may do: emit operations and report per-statement diagnostics. */
export interface SchemaEnvironment {
  push: (...operations: AtomicOperation[]) => void;
  report: (code: string, reason: string, message: string, node?: Node, table?: string) => void;
  location: (node?: Node) => SourceLocation;
  /** R12.3/R12.4: a statement skipped because it cannot change structure. */
  ignore?: (reason: string, node: Node) => void;
  /** Branches of a recognized `if (Schema::has*(...))` chain (R12.2), or undefined. */
  branches?: (node: Node) => GuardBranch[] | undefined;
}

/** A `Schema::method(...)` call; `statement` is the enclosing expression statement. */
type SchemaCall = (call: Node, statement: Node, environment: SchemaEnvironment, method: string) => void;

const rename: SchemaCall = (call, statement, { push, location }) => {
  arity(call.arguments, 2);
  const table = text(literal(call.arguments[0])), to = text(literal(call.arguments[1]));
  push({ kind: 'renameTable', table, to, source: location(statement) });
};

const drop: SchemaCall = (call, statement, { push, location }, method) => {
  arity(call.arguments, 1);
  const table = text(literal(call.arguments[0]));
  push({ kind: 'dropTable', table, ifExists: method === 'dropIfExists', source: location(statement) });
};

/** `Schema::create|table('name', function (Blueprint $table) { ... })`. */
const blueprint: SchemaCall = (call, statement, { push, report, location, branches }, method) => {
  arity(call.arguments, 2);
  const table = text(literal(call.arguments[0]));
  const closure = call.arguments[1];
  if (closure.kind !== 'closure' || closure.arguments.length !== 1 || closure.body?.kind !== 'block') reject('schema:closure-shape', 'Expected a closure with one Blueprint parameter.');
  const receiver = closure.arguments[0].name.name;
  const deferred: AtomicOperation[] = [];
  if (method === 'create') push({ kind: 'createTable', table, source: location(statement) });
  const mark = (operations: AtomicOperation[], inferred: boolean, guards: readonly SchemaGuard[]) => operations.map(operation => ({
    ...operation, ...(inferred ? { inferred: true as const } : {}), ...(guards.length ? { guards: [...guards] } : {}),
  }));
  const statements = (children: Node[], receiver: string, inferred: boolean, guards: readonly SchemaGuard[] = []) => {
    for (const body of children) {
      try {
        // R12.2: `if (!Schema::hasColumn(...)) { $table->... }` is understood; its branches are analyzed normally.
        const split = body.kind === 'if' ? branches?.(body) : undefined;
        if (split) { for (const branch of split) statements(branch.statements, receiver, inferred, [...guards, ...branch.guards]); continue; }
        if (body.kind !== 'expressionstatement') {
          // R12: ignore the wrapper, keep the Blueprint statements inside it as an inference.
          report('UNSUPPORTED_BLUEPRINT', 'blueprint:control-flow', 'Ignored Blueprint control flow; statements inside it were applied as an inference.', body, table);
          statements(blueprintStatements(body, receiver), receiver, true, guards);
          continue;
        }
        const block = afterBlock(body.expression, receiver);
        if (block) { statements(block.children, block.receiver, inferred, guards); continue; }
        // R12.4: a Laravel convention or default that needs information outside the migration.
        const inferences: { reason: string; message: string }[] = [];
        const result = blueprintExpression(body.expression, receiver, { table, schemaMethod: method, source: () => location(body),
          infer: (reason, message) => { inferences.push({ reason, message }); } });
        for (const { reason, message } of inferences) report('INFERRED_CONVENTION', reason, message, body, table);
        const guess = inferred || inferences.length > 0;
        push(...mark(result.operations, guess, guards));
        deferred.push(...mark(result.deferred, guess, guards));
      } catch (error) { report('UNSUPPORTED_BLUEPRINT', reasonOf(error), (error as Error).message, body, table); }
    }
  };
  statements(closure.body.children, receiver, false);
  push(...deferred);
};

/** Expression statements on the Blueprint receiver nested anywhere inside an ignored wrapper. */
function blueprintStatements(node: Node, receiver: string): Node[] {
  return [...nested(node, child => child.kind === 'expressionstatement' && usesReceiver(child.expression, receiver))];
}

/** Whether a fluent chain starts at `$receiver`. */
function usesReceiver(expression: Node | undefined, receiver: string): boolean {
  let root = expression;
  while (root && ['call', 'propertylookup', 'nullsafepropertylookup'].includes(root.kind)) root = root.what;
  return root?.kind === 'variable' && root.name === receiver;
}

/**
 * Blueprint::after($column, Closure $callback) only positions the columns the callback adds.
 * Column order is not modeled, so the callback's statements are analyzed as ordinary statements.
 * Anything but a static column name and a closure that receives or captures the Blueprint is rejected.
 */
function afterBlock(expression: Node, receiver: string): { receiver: string; children: Node[] } | undefined {
  const what = expression?.what;
  if (expression?.kind !== 'call' || what?.kind !== 'propertylookup' || what.what?.kind !== 'variable' || what.what.name !== receiver) return undefined;
  if (what.offset?.kind !== 'identifier' || canonicalMethod(what.offset.name) !== 'after' || expression.arguments.length !== 2) return undefined;
  const [column, callback] = expression.arguments;
  if (column?.kind !== 'string' || !column.value || callback?.kind !== 'closure' || callback.body?.kind !== 'block') return undefined;
  // Laravel calls $callback($this): either take that parameter, or ignore it and use the captured
  // outer Blueprint (`function () use ($table)`), which is the same object.
  if (callback.arguments.length === 1) return { receiver: callback.arguments[0].name.name, children: callback.body.children };
  const captured = callback.arguments.length === 0 && (callback.uses ?? []).some((use: Node) => use.kind === 'variable' && use.name === receiver);
  return captured ? { receiver, children: callback.body.children } : undefined;
}

/** Schema::disableForeignKeyConstraints() and friends only toggle a connection setting (R12.4). */
const connectionSetting: SchemaCall = (call, statement, { ignore }, method) => {
  arity(call.arguments, 0);
  if (!ignore) reject(`schema-method:${method}`, `Unsupported Schema API: ${method}`);
  ignore('schema:connection-setting', statement);
};

const schemaCalls = new Map<string, SchemaCall>([
  ['disableForeignKeyConstraints', connectionSetting], ['enableForeignKeyConstraints', connectionSetting],
  ['rename', rename],
  ['drop', drop], ['dropIfExists', drop],
  ['create', blueprint], ['table', blueprint],
]);

/** Normalize one supported `Schema::method(...)` statement; unsupported methods throw. */
export function schemaStatement(method: string, call: Node, statement: Node, environment: SchemaEnvironment) {
  const handler = schemaCalls.get(method);
  if (!handler) reject(`schema-method:${method}`, `Unsupported Schema API: ${method}`);
  within(`schema.${method}`, () => handler(call, statement, environment, method));
}
