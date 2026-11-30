// Pin or re-fetch the public Laravel projects used for R9 coverage research.
//   node scripts/coverage-samples.mjs pin <sample-root> <manifest.json> <id>...
//   node scripts/coverage-samples.mjs fetch <manifest.json> <sample-root>
// Sample trees are untrusted data: this script only reads them, never runs anything inside them.
// The manifest stores metadata and hashes only; no third-party PHP is copied into this repository.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const sha256 = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const sparse = ['/database/', '/composer.json', '/composer.lock', '/LICENSE*', '/COPYING*', '/license*'];
const safe = path => { assert(!path.startsWith('/') && !path.split('/').includes('..'), `Unsafe path: ${path}`); return path; };

function pin(root, out, ids) {
  const samples = ids.map(id => {
    const dir = resolve(root, id);
    const remote = git(dir, 'remote', 'get-url', 'origin');
    const repo = /^https:\/\/github\.com\/([^/]+\/[^/]+?)(?:\.git)?$/.exec(remote)?.[1];
    assert(repo, `Expected a GitHub remote for ${id}`);
    const composer = JSON.parse(readFileSync(join(dir, 'composer.json'), 'utf8'));
    const lock = JSON.parse(readFileSync(join(dir, 'composer.lock'), 'utf8'));
    const framework = lock.packages.find(p => p.name === 'laravel/framework');
    const license = readdirSync(dir).find(name => /^(license|copying)/i.test(name));
    assert(license, `No license file for ${id}`);
    const list = sub => existsSync(join(dir, sub)) ? readdirSync(join(dir, sub)).sort().map(name => `${sub}/${name}`) : [];
    return {
      id, repo, commit: git(dir, 'rev-parse', 'HEAD'),
      license: { file: license, sha256: sha256(join(dir, license)), composerLicense: composer.license ?? null },
      laravel: { required: composer.require?.['laravel/framework'] ?? null, locked: framework?.version ?? null },
      migrations: list('database/migrations').filter(p => p.endsWith('.php')).map(path => ({ path, sha256: sha256(join(dir, path)) })),
      schemaDumps: list('database/schema').map(path => ({ path, sha256: sha256(join(dir, path)) })),
    };
  });
  writeFileSync(out, JSON.stringify({ pinnedAt: new Date().toISOString().slice(0, 10), sparseCheckout: sparse, samples }, null, 2) + '\n');
  console.log(`Pinned ${samples.length} samples, ${samples.reduce((n, s) => n + s.migrations.length, 0)} migrations.`);
}

function fetch(manifestPath, root) {
  const { samples } = JSON.parse(readFileSync(manifestPath, 'utf8'));
  for (const sample of samples) {
    const dir = resolve(root, safe(sample.id));
    mkdirSync(dir, { recursive: true });
    if (!existsSync(join(dir, '.git'))) {
      git(dir, 'init', '-q');
      git(dir, 'remote', 'add', 'origin', `https://github.com/${sample.repo}`);
      git(dir, 'sparse-checkout', 'set', '--no-cone', ...sparse);
    }
    git(dir, 'fetch', '-q', '--depth', '1', 'origin', sample.commit);
    git(dir, 'checkout', '-q', '--force', 'FETCH_HEAD');
    assert.equal(git(dir, 'rev-parse', 'HEAD'), sample.commit);
    for (const file of [...sample.migrations, ...sample.schemaDumps, { path: sample.license.file, sha256: sample.license.sha256 }]) {
      assert.equal(sha256(join(dir, safe(file.path))), file.sha256, `Source mismatch: ${sample.id}/${file.path}`);
    }
    console.log(`${sample.id}: ${sample.commit} verified (${sample.migrations.length} migrations)`);
  }
}

const [mode, ...args] = process.argv.slice(2);
if (mode === 'pin' && args.length >= 3) pin(args[0], args[1], args.slice(2));
else if (mode === 'fetch' && args.length === 2) fetch(args[0], args[1]);
else throw new Error('Usage: coverage-samples.mjs pin <root> <manifest> <id>... | fetch <manifest> <root>');
