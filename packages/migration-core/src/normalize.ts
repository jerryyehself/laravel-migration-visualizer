import { parseMigration } from './parser.js';
import type { AnalysisResult, SourceLocation } from './types.js';
import type { Node } from './normalize/arguments.js';
import { schemaStatement } from './normalize/schema-calls.js';

// The normalizer lowers Laravel's Schema/Blueprint DSL to AtomicOperation[]:
//   normalize.ts                 finds the migration class and dispatches each up() statement
//   normalize/schema-calls.ts    Schema::create|table|rename|drop|dropIfExists
//   normalize/blueprint.ts       standalone Blueprint commands and column definitions
//   normalize/columns.ts         column definition registry
//   normalize/modifiers.ts       column modifier registry
//   normalize/arguments.ts       static literal/argument reduction
// Supporting a new Laravel method means registering one handler; replay is unaffected.
const facade = 'Illuminate\\Support\\Facades\\Schema';
const migration = 'Illuminate\\Database\\Migrations\\Migration';
const clean = (name: string) => name.replace(/^\\/, '');

/** Analyze only a migration's up() method. Unsupported statements yield diagnostics. */
export function analyzeMigration(source: string, file = 'migration.php'): AnalysisResult {
  const result: AnalysisResult = { operations: [], diagnostics: [], complete: true };
  const location = (node?: Node): SourceLocation => ({ file, line: node?.loc?.start.line ?? 1, column: node?.loc?.start.column ?? 0 });
  const report = (code: string, message: string, node?: Node) => {
    result.complete = false; result.diagnostics.push({ code, message, source: location(node) });
  };
  const environment = { push: (...operations: AnalysisResult['operations']) => { result.operations.push(...operations); }, report, location };
  let ast: Node;
  try { ast = parseMigration(source, file) as Node; }
  catch (error) { report('PARSE_ERROR', error instanceof Error ? error.message : String(error)); return result; }
  let found = 0;
  function scope(nodes: Node[]) {
    const aliases = new Map<string, string>([['Schema', facade], ['Migration', migration]]);
    for (const node of nodes) if (node.kind === 'usegroup') {
      for (const item of node.items) {
        const full = clean([node.name, item.name].filter(Boolean).join('\\'));
        aliases.set(item.alias?.name ?? full.split('\\').at(-1)!, full);
      }
    }
    const resolves = (name: string | undefined, target: string) => !!name && (clean(name) === target || aliases.get(name) === target);
    for (const node of nodes) {
      if (node.kind === 'namespace') { scope(node.children); continue; }
      const cls = node.kind === 'class' ? node : node.kind === 'return' && node.expr?.kind === 'new' ? node.expr.what : undefined;
      if (cls?.kind !== 'class' || !resolves(cls.extends?.name, migration)) continue;
      const up = cls.body.find((member: Node) => member.kind === 'method' && member.name.name.toLowerCase() === 'up');
      if (!up?.body) continue;
      found++;
      for (const statement of up.body.children) {
        const call = statement.expression;
        const lookup = call?.what;
        if (statement.kind !== 'expressionstatement' || call?.kind !== 'call' || lookup?.kind !== 'staticlookup' || lookup.offset?.kind !== 'identifier' || !resolves(lookup.what?.name, facade)) {
          report('UNSUPPORTED_STATEMENT', 'Only direct Schema calls in up() are supported; control flow and helper calls are not evaluated.', statement); continue;
        }
        try { schemaStatement(lookup.offset.name, call, statement, environment); }
        catch (error) { report('UNSUPPORTED_SCHEMA', (error as Error).message, statement); }
      }
    }
  }
  scope(ast.children);
  if (found !== 1) report('MIGRATION_COUNT', `Expected one migration with up(); found ${found}.`);
  return result;
}
