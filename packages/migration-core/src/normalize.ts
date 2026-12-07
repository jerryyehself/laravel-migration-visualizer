import { parseMigration } from './parser.js';
import type { AnalysisResult, AtomicOperation, DiagnosticLevel, SchemaGuard, SourceLocation } from './types.js';
import { nested, type Node } from './normalize/arguments.js';
import { schemaStatement, type SchemaEnvironment } from './normalize/schema-calls.js';
import { guardBranches } from './normalize/guards.js';
import { reasonOf } from './normalize/rejection.js';

// The normalizer lowers Laravel's Schema/Blueprint DSL to AtomicOperation[]:
//   normalize.ts                 finds the migration class and dispatches each up() statement
//   normalize/schema-calls.ts    Schema::create|table|rename|drop|dropIfExists
//   normalize/blueprint.ts       standalone Blueprint commands and column definitions
//   normalize/columns.ts         column definition registry
//   normalize/modifiers.ts       column modifier registry
//   normalize/arguments.ts       static literal/argument reduction
//   normalize/guards.ts          Schema::has* conditions decided at replay time (R12.2)
//   normalize/rejection.ts       stable reason codes for every rejection
// Supporting a new Laravel method means registering one handler; replay is unaffected.
const facade = 'Illuminate\\Support\\Facades\\Schema';
const migration = 'Illuminate\\Database\\Migrations\\Migration';
const database = 'Illuminate\\Support\\Facades\\DB';
const controlFlow = new Set(['if', 'for', 'foreach', 'while', 'do', 'switch', 'try']);

/** Classify an up() statement that is not a direct Schema call, so blockers can be counted. */
function statementReason(statement: Node, resolves: (name: string | undefined, target: string) => boolean): string {
  if (controlFlow.has(statement.kind)) return 'statement:control-flow';
  if (statement.kind !== 'expressionstatement') return 'statement:other';
  const expression = statement.expression;
  if (expression?.kind === 'assign') return 'statement:assignment';
  if (expression?.kind !== 'call') return 'statement:other';
  // Walk a fluent chain back to its receiver: DB::table(...)->insert(...) starts at DB.
  let root: Node | undefined = expression;
  while (root && ['call', 'propertylookup', 'nullsafepropertylookup'].includes(root.kind)) root = root.what;
  if (root?.kind === 'staticlookup') {
    if (resolves(root.what?.name, database)) return 'statement:db';
    if (resolves(root.what?.name, facade)) return 'statement:schema-chain';
    return 'statement:static-call';
  }
  return root?.kind === 'name' ? 'statement:function-call' : 'statement:method-call';
}
const clean = (name: string) => name.replace(/^\\/, '');

/**
 * R12.3: `DB::table(...)->...;` or `$x = DB::table(...)->...;` only reads or writes rows, so it
 * cannot change structure. Hand-written SQL such as `DB::statement` stays an inference.
 */
function dataStatement(statement: Node, resolves: (name: string | undefined, target: string) => boolean): boolean {
  if (statement.kind !== 'expressionstatement') return false;
  let node: Node | undefined = statement.expression?.kind === 'assign' && statement.expression.operator === '=' ? statement.expression.right : statement.expression;
  while (node && ['call', 'propertylookup', 'nullsafepropertylookup'].includes(node.kind)) {
    const lookup = node.what;
    if (node.kind === 'call' && lookup?.kind === 'staticlookup') {
      return lookup.offset?.kind === 'identifier' && String(lookup.offset.name).toLowerCase() === 'table' && resolves(lookup.what?.name, database);
    }
    node = lookup;
  }
  return false;
}

/**
 * Analyze only a migration's up() method.
 *
 * R12: the project shows how tables evolve; being fully correct is secondary. Code the analyzer
 * does not understand is ignored, Schema syntax that can be identified inside it is still applied
 * and marked `inferred`, and a diagnostic says what was ignored so a person can judge.
 */
export function analyzeMigration(source: string, file = 'migration.php'): AnalysisResult {
  const result: AnalysisResult = { operations: [], diagnostics: [], complete: true, status: 'complete' };
  const location = (node?: Node): SourceLocation => ({ file, line: node?.loc?.start.line ?? 1, column: node?.loc?.start.column ?? 0 });
  const report = (code: string, reason: string, message: string, node?: Node, extra: { table?: string; level?: DiagnosticLevel } = {}) => {
    const level = extra.level ?? 'inferred';
    result.complete = false;
    if (level === 'fatal') result.status = 'failed';
    else if (result.status === 'complete') result.status = 'inferred';
    result.diagnostics.push({ code, reason, message, source: location(node), level, ...(extra.table === undefined ? {} : { table: extra.table }) });
  };
  const fatal = (code: string, reason: string, message: string) => report(code, reason, message, undefined, { level: 'fatal' });
  let ast: Node;
  try { ast = parseMigration(source, file) as Node; }
  catch (error) { fatal('PARSE_ERROR', 'parse:error', error instanceof Error ? error.message : String(error)); return result; }
  let found = 0, guardId = 0;
  function scope(nodes: Node[]) {
    const aliases = new Map<string, string>([['Schema', facade], ['Migration', migration], ['DB', database]]);
    for (const node of nodes) if (node.kind === 'usegroup') {
      for (const item of node.items) {
        const full = clean([node.name, item.name].filter(Boolean).join('\\'));
        aliases.set(item.alias?.name ?? full.split('\\').at(-1)!, full);
      }
    }
    const resolves = (name: string | undefined, target: string) => !!name && (clean(name) === target || aliases.get(name) === target);
    const schemaCall = (statement: Node) => {
      const call = statement.expression, lookup = call?.what;
      return statement.kind === 'expressionstatement' && call?.kind === 'call' && lookup?.kind === 'staticlookup' &&
        lookup.offset?.kind === 'identifier' && resolves(lookup.what?.name, facade) ? { call, method: lookup.offset.name as string } : undefined;
    };
    const branches = (node: Node) => guardBranches(node, name => resolves(name, facade), () => ++guardId, location);
    const guarded = (operation: AtomicOperation, guards: readonly SchemaGuard[]): AtomicOperation =>
      guards.length ? { ...operation, guards: [...guards, ...(operation.guards ?? [])] } : operation;
    const apply = (statement: Node, found: { call: Node; method: string }, inferred: boolean, guards: readonly SchemaGuard[]) => {
      const environment: SchemaEnvironment = {
        push: (...operations) => {
          result.operations.push(...operations.map(operation => guarded(inferred ? { ...operation, inferred: true as const } : operation, guards)));
        },
        report: (code, reason, message, node, table) => report(code, reason, message, node, { table }),
        ignore: (reason, node) => { (result.ignored ??= []).push({ reason, source: location(node) }); },
        location, branches,
      };
      try { schemaStatement(found.method, found.call, statement, environment); }
      catch (error) { report('UNSUPPORTED_SCHEMA', reasonOf(error), (error as Error).message, statement); }
    };
    const statement = (node: Node, guards: readonly SchemaGuard[]) => {
      const direct = schemaCall(node);
      if (direct) { apply(node, direct, false, guards); return; }
      // R12.2: a Schema::has* condition is understood; its branches are analyzed normally.
      const split = node.kind === 'if' ? branches(node) : undefined;
      if (split) { for (const branch of split) for (const child of branch.statements) statement(child, [...guards, ...branch.guards]); return; }
      if (dataStatement(node, resolves)) { (result.ignored ??= []).push({ reason: 'statement:db-table', source: location(node) }); return; }
      const inside = [...nested(node, child => !!schemaCall(child))];
      report('UNSUPPORTED_STATEMENT', statementReason(node, resolves), inside.length
        ? `Ignored code around ${inside.length} Schema call(s); they were applied as an inference.`
        : 'Ignored: only Schema calls are analyzed; control flow and helper calls are not evaluated.', node);
      for (const child of inside) apply(child, schemaCall(child)!, true, guards);
    };
    for (const node of nodes) {
      if (node.kind === 'namespace') { scope(node.children); continue; }
      const cls = node.kind === 'class' ? node : node.kind === 'return' && node.expr?.kind === 'new' ? node.expr.what : undefined;
      if (cls?.kind !== 'class' || !resolves(cls.extends?.name, migration)) continue;
      const up = cls.body.find((member: Node) => member.kind === 'method' && member.name.name.toLowerCase() === 'up');
      if (!up?.body) continue;
      found++;
      for (const child of up.body.children) statement(child, []);
    }
  }
  scope(ast.children);
  if (found !== 1) fatal('MIGRATION_COUNT', 'migration:count', `Expected one migration with up(); found ${found}.`);
  return result;
}
