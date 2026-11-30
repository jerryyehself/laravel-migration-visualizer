import type { AtomicOperation, SourceLocation } from '../types.js';
import { arity, literal, text, type Node } from './arguments.js';
import { blueprintExpression } from './blueprint.js';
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
  for (const body of closure.body.children) {
    try {
      if (body.kind !== 'expressionstatement') reject('blueprint:control-flow', 'Blueprint control flow is unsupported.');
      const result = blueprintExpression(body.expression, receiver, { table, schemaMethod: method, source: () => location(body) });
      push(...result.operations);
      deferred.push(...result.deferred);
    } catch (error) { report('UNSUPPORTED_BLUEPRINT', reasonOf(error), (error as Error).message, body); }
  }
  push(...deferred);
};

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
