// R9.4 supplement: count the statement shapes behind the largest up() reasons.
//   node scripts/coverage-patterns.mjs docs/research/r9-samples.json <sample-root>
// Prints counts only, never source text. Uses php-parser directly because these are
// research statistics about rejected statements, not part of the analysis contract.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
const { Engine } = createRequire(resolve('packages/migration-core/package.json'))('php-parser');
const [manifest, root] = process.argv.slice(2);
if (!manifest || !root) throw new Error('Usage: node scripts/coverage-patterns.mjs <manifest.json> <sample-root>');
const engine = new Engine({ parser: { suppressErrors: true }, ast: { withPositions: true } });
const counts = new Map();
const bump = key => counts.set(key, (counts.get(key) ?? 0) + 1);
const unwrap = node => { while (node && ['call', 'propertylookup', 'nullsafepropertylookup'].includes(node.kind)) node = node.what; return node; };
const describe = node => {
  if (node?.kind === 'unary') return `!${describe(node.what)}`;
  if (node?.kind === 'bin') return `${describe(node.left)} ${node.type} …`;
  if (node?.kind === 'call') {
    const what = node.what;
    if (what.kind === 'staticlookup') return `${what.what?.name}::${what.offset?.name}()`;
    if (what.kind === 'name') return `${what.name}()`;
    if (what.kind === 'propertylookup') return `->${what.offset?.name}()`;
  }
  return node?.kind ?? '?';
};
function classify(statement) {
  if (statement.kind === 'if') return `control-flow: if (${describe(statement.test)})`;
  if (['foreach', 'for', 'while', 'do', 'switch', 'try'].includes(statement.kind)) return `control-flow: ${statement.kind}`;
  const expression = statement.expression;
  if (statement.kind === 'expressionstatement' && expression?.kind === 'assign') return `assignment: = ${describe(expression.right)}`;
  if (statement.kind === 'expressionstatement' && expression?.kind === 'call') {
    const start = unwrap(expression);
    if (start?.kind === 'staticlookup' && start.what?.name === 'DB') return `db: DB::${start.offset?.name}(…)${expression.what?.kind === 'propertylookup' ? `->${expression.what.offset?.name}()` : ''}`;
  }
  return undefined;
}
for (const sample of JSON.parse(readFileSync(manifest, 'utf8')).samples) for (const migration of sample.migrations) {
  let ast;
  try { ast = engine.parseCode(readFileSync(join(root, sample.id, migration.path), 'utf8'), 'migration.php'); } catch { continue; }
  const visit = node => {
    if (!node || typeof node !== 'object') return;
    if (node.kind === 'method' && node.name?.name?.toLowerCase() === 'up') {
      for (const statement of node.body?.children ?? []) { const key = classify(statement); if (key) bump(key); }
      return;
    }
    for (const value of Object.values(node)) for (const child of Array.isArray(value) ? value : [value]) if (child?.kind) visit(child);
  };
  visit(ast);
}
console.log(JSON.stringify([...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([pattern, statements]) => ({ pattern, statements })), null, 2));
