// R9.4 / R12 coverage measurement over pinned public Laravel projects.
//   npm run build -w @lmv/migration-core
//   node scripts/coverage-report.mjs docs/research/r9-samples.json <sample-root> > docs/research/r9-coverage.json
// IO stays in this CLI; core receives only filenames and PHP strings, exactly as in the web app.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { analyzeMigration, analyzeProject, orderMigrations, parseSchemaDump } from '@lmv/migration-core';

const [manifestPath, root] = process.argv.slice(2);
if (!manifestPath || !root) throw new Error('Usage: node scripts/coverage-report.mjs <manifest.json> <sample-root>');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
const coreVersion = JSON.parse(readFileSync(new URL('../packages/migration-core/package.json', import.meta.url), 'utf8')).version;

/** `argument:expression:string` → `argument:expression`; named reasons keep their name. */
const family = reason => reason.split(':').slice(0, 2).join(':');
const tally = () => new Map();
const bump = (map, key, field, by = 1) => {
  const entry = map.get(key) ?? { diagnostics: 0, files: new Set(), projects: new Set(), soleBlockerFiles: 0, firstBlockerProjects: [] };
  if (field === 'diagnostics') entry.diagnostics += by; else if (field) entry[field].add(by);
  map.set(key, entry);
  return entry;
};
const byFamily = tally(), byReason = tally();

const results = manifest.samples.map(sample => {
  const dir = resolve(root, sample.id);
  const files = sample.migrations.map(({ path, sha256 }) => {
    const content = readFileSync(join(dir, path));
    assert.equal(createHash('sha256').update(content).digest('hex'), sha256, `Source changed: ${sample.id}/${path}`);
    return { filename: path, source: content.toString('utf8') };
  });

  // 1. The real project replay (R12): unrecognized syntax is marked inferred and never blocks later files.
  const project = analyzeProject(files);
  const counts = Object.fromEntries(['applied', 'inferred', 'failed', 'blocked'].map(s => [s, project.migrations.filter(m => m.status === s).length]));
  // Filename problems stop the whole replay before any file is analyzed.
  const ordering = orderMigrations(files).diagnostics.map(d => ({ code: d.code, file: d.source.file.split('/').at(-1), message: d.message }));
  const replaySkipped = project.migrations.flatMap(m => m.diagnostics).filter(d => d.code === 'SCHEMA_REPLAY_SKIPPED').length;
  const firstUncertain = project.migrations.find(m => m.status === 'inferred' || m.status === 'failed');
  const firstNotApplied = firstUncertain ? {
    filename: firstUncertain.filename,
    position: project.migrations.indexOf(firstUncertain) + 1,
    status: firstUncertain.status,
    reasons: [...new Set(firstUncertain.diagnostics.filter(d => d.phase === 'analysis').map(d => d.reason))],
    replay: firstUncertain.diagnostics.filter(d => d.phase === 'replay').map(d => ({ code: d.code, table: d.table ?? null, line: d.source.line })),
  } : null;
  if (firstNotApplied) for (const reason of firstNotApplied.reasons) {
    bump(byFamily, family(reason)).firstBlockerProjects.push(sample.id);
    bump(byReason, reason).firstBlockerProjects.push(sample.id);
  }

  // 1b. R12.5: with the project's own schema:dump, as Laravel would run it on an empty database.
  let withDump = null;
  for (const { path, sha256 } of sample.schemaDumps) {
    const content = readFileSync(join(dir, path));
    assert.equal(createHash('sha256').update(content).digest('hex'), sha256, `Source changed: ${sample.id}/${path}`);
    const dump = parseSchemaDump(content.toString('utf8'), path);
    const codes = [...new Set(dump.diagnostics.map(d => d.code))];
    if (codes.includes('SCHEMA_DUMP_DIALECT') || codes.includes('SCHEMA_DUMP_EMPTY')) { withDump = { dump: path, used: false, codes }; continue; }
    const included = new Set(dump.migrations);
    const pending = files.filter(file => !included.has(file.filename.split('/').at(-1).replace(/\.php$/, '')));
    const replay = analyzeProject(pending, { initialSchema: dump.schema, uncertainTables: dump.uncertainTables });
    withDump = { dump: path, used: true, codes, dumpTables: Object.keys(dump.schema.tables).length, skipped: files.length - pending.length,
      ...Object.fromEntries(['applied', 'inferred', 'failed', 'blocked'].map(s => [s, replay.migrations.filter(m => m.status === s).length])),
      finalTables: replay.finalSchema ? Object.keys(replay.finalSchema.tables).length : null, uncertainTables: replay.uncertainTables };
    break;
  }

  // 2. Each file on its own: what would block it even if earlier files succeeded.
  //    This is syntax analysis only; replay needs the preceding schema and is not attempted.
  let completeInIsolation = 0;
  const perFile = files.map(file => {
    const analysis = analyzeMigration(file.source, file.filename);
    if (analysis.complete) completeInIsolation++;
    const reasons = analysis.diagnostics.map(d => d.reason);
    for (const reason of reasons) {
      for (const [map, key] of [[byFamily, family(reason)], [byReason, reason]]) {
        bump(map, key, 'diagnostics'); bump(map, key, 'files', `${sample.id}/${file.filename}`); bump(map, key, 'projects', sample.id);
      }
    }
    const families = new Set(reasons.map(family));
    if (families.size === 1) byFamily.get([...families][0]).soleBlockerFiles++;
    const full = new Set(reasons);
    if (full.size === 1) byReason.get([...full][0]).soleBlockerFiles++;
    return { filename: file.filename, complete: analysis.complete, operations: analysis.operations.length, reasons: [...full] };
  });

  return {
    id: sample.id, repo: sample.repo, commit: sample.commit, laravel: sample.laravel.locked,
    migrations: files.length, schemaDumps: sample.schemaDumps.map(d => d.path),
    withDump,
    project: { status: project.status ?? (project.complete ? 'complete' : 'inferred'), ...counts, ordering, replaySkipped, finalSchemaKnown: project.finalSchema !== null, finalTables: project.finalSchema ? Object.keys(project.finalSchema.tables).length : null, uncertainTables: project.uncertainTables ?? [], firstNotApplied },
    isolated: { complete: completeInIsolation, incomplete: files.length - completeInIsolation, files: perFile },
  };
});

const ranking = map => [...map].map(([reason, e]) => ({
  reason, files: e.files.size, projects: e.projects.size, diagnostics: e.diagnostics,
  soleBlockerFiles: e.soleBlockerFiles, firstBlockerProjects: e.firstBlockerProjects,
})).sort((a, b) => b.files - a.files || b.projects - a.projects || a.reason.localeCompare(b.reason));

// Greedy what-if: repeatedly pick the reason family whose support would make the most
// additional files complete in isolation, given the families already picked.
const projectFiles = results.map(s => ({ id: s.id, ordering: s.project.ordering.length > 0, files: s.isolated.files.filter(f => !f.complete).map(f => new Set(f.reasons.map(family))) }));
const fileFamilies = projectFiles.flatMap(p => p.files);
// A project can only replay to the end when no filename is rejected and every file analyzes.
const analyzableProjects = () => projectFiles.filter(p => !p.ordering && p.files.every(families => [...families].every(f => picked.has(f)))).map(p => p.id);
const picked = new Set();
const whatIf = [];
const base = results.reduce((n, s) => n + s.isolated.complete, 0), total = results.reduce((n, s) => n + s.migrations, 0);
let covered = base;
while (true) {
  const gain = new Map();
  for (const families of fileFamilies) {
    const missing = [...families].filter(f => !picked.has(f));
    if (missing.length === 1) gain.set(missing[0], (gain.get(missing[0]) ?? 0) + 1);
  }
  const best = [...gain].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  if (!best || best[1] < 2) break;
  picked.add(best[0]); covered += best[1];
  whatIf.push({ family: best[0], newlyComplete: best[1], cumulativeComplete: covered, cumulativePercent: Math.round(1000 * covered / total) / 10, projectsWithEveryFileAnalyzable: analyzableProjects() });
}

console.log(JSON.stringify({
  coreVersion,
  method: {
    input: 'Unmodified database/migrations/*.php at pinned commits; empty initial schema. withDump (R12.5) replays again on top of the project\'s schema:dump (MySQL R12.5, PostgreSQL R13.1), skipping migrations it lists.',
    project: 'analyzeProject replay in filename order (R12): identifiable Schema syntax is applied and the file is marked inferred; outer statements that cannot be recognized are reported, never block later files. Replay conflicts skip only that operation (SCHEMA_REPLAY_SKIPPED) and mark the table uncertain. Only invalid or duplicate filenames (ordering) block the whole project.',
    isolated: 'analyzeMigration on each file alone, syntax only, to reveal blockers hidden behind the first failure.',
    ranking: 'firstBlockerProjects = projects whose first non-applied file has this reason; files = files with at least one diagnostic of the reason; soleBlockerFiles = files whose every diagnostic has this reason, so supporting it alone would make them analyzable.',
  },
  samples: results,
  totals: { migrations: total, completeInIsolation: base, percent: Math.round(1000 * base / total) / 10 },
  whatIf: { note: 'Isolated syntax analysis only. A file counted here still needs every earlier file and its replay to succeed in a real project. Families such as statement:control-flow are heterogeneous; see r9-patterns.json before treating one as a single feature.', projectsWithEveryFileAnalyzableNow: (() => { const keep = new Set(picked); picked.clear(); const now = analyzableProjects(); keep.forEach(f => picked.add(f)); return now; })(), steps: whatIf },
  rankingByFamily: ranking(byFamily),
  rankingByReason: ranking(byReason),
}, null, 2));
