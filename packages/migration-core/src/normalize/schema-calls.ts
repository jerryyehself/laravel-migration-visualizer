import type { AtomicOperation, SourceLocation } from '../types.js';
import { arity, literal, text, type Node } from './arguments.js';
import { blueprintExpression, canonicalMethod } from './blueprint.js';
import { reasonOf, reject, within } from './rejection.js';

/** What a Schema facade handler may do: emit operations and report per-statement diagnostics. */
export interface SchemaEnvironment {
  push: (...operations: AtomicOperation[]) => void;
  report: (code: string, reason: string, message: string, node?: Node) => void;
  location: (node?: Node) => SourceLocation;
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
const blueprint: SchemaCall = (call, statement, { push, report, location }, method) => {
  arity(call.arguments, 2);
  const table = text(literal(call.arguments[0]));
  const closure = call.arguments[1];
  if (closure.kind !== 'closure' || closure.arguments.length !== 1 || closure.body?.kind !== 'block') reject('schema:closure-shape', 'Expected a closure with one Blueprint parameter.');
  const receiver = closure.arguments[0].name.name;
  const deferred: AtomicOperation[] = [];
  if (method === 'create') push({ kind: 'createTable', table, source: location(statement) });
  const statements = (children: Node[], receiver: string) => {
    for (const body of children) {
      try {
        if (body.kind !== 'expressionstatement') reject('blueprint:control-flow', 'Blueprint control flow is unsupported.');
        const block = afterBlock(body.expression, receiver);
        if (block) { statements(block.children, block.receiver); continue; }
        const result = blueprintExpression(body.expression, receiver, { table, schemaMethod: method, source: () => location(body) });
        push(...result.operations);
        deferred.push(...result.deferred);
      } catch (error) { report('UNSUPPORTED_BLUEPRINT', reasonOf(error), (error as Error).message, body); }
    }
  };
  statements(closure.body.children, receiver);
  push(...deferred);
};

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

const schemaCalls = new Map<string, SchemaCall>([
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
