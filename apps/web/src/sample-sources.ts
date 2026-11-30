import type { MigrationFile } from '@lmv/migration-core';

// Built-in examples reuse the core fixtures. This module is the only place in the
// web app that knows where they live, so relocating them later changes one path.
const root = '../../../packages/migration-core/tests/fixtures/';
const sources = import.meta.glob<string>([
  '../../../packages/migration-core/tests/fixtures/001_create_users.php',
  '../../../packages/migration-core/tests/fixtures/{project,indexes,foreign-keys,table-lifecycle,column-helpers,laravel-12,commerce}/*.php',
], { query: '?raw', import: 'default', eager: true });

/** Raw PHP of one fixture, addressed relative to the fixtures root. */
export function sampleSource(path: string): string {
  const source = sources[root + path];
  if (source === undefined) throw new Error(`Missing built-in sample: ${path}`);
  return source;
}

/** One fixture as a MigrationFile; the filename is the basename core sorts by. */
export function sampleFile(directory: string, filename: string): MigrationFile {
  return { filename, source: sampleSource(`${directory}/${filename}`) };
}

/** Every PHP fixture directly inside a directory, in reverse name order so core does the sorting. */
export function sampleDirectory(directory: string): MigrationFile[] {
  const prefix = `${root}${directory}/`;
  return Object.keys(sources)
    .filter(path => path.startsWith(prefix) && !path.slice(prefix.length).includes('/'))
    .sort().reverse()
    .map(path => ({ filename: path.slice(prefix.length), source: sources[path] }));
}
