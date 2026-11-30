import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { sampleDirectory, sampleFile, sampleSource } from '../src/sample-sources';

describe('built-in sample sources', () => {
  it('loads the twelve-file commerce corpus unordered and lets core order it', () => {
    const files = sampleDirectory('commerce');
    expect(files).toHaveLength(12);
    expect(files[0].filename > files[11].filename).toBe(true);
    const analysis = analyzeProject(files);
    expect(analysis.complete).toBe(true);
    expect(analysis.appliedCount).toBe(12);
  });

  it('returns raw PHP by fixture-relative path', () => {
    expect(sampleSource('001_create_users.php')).toContain('Schema::create');
    expect(sampleFile('laravel-12', '0001_01_01_000000_create_users_table.php').filename)
      .toBe('0001_01_01_000000_create_users_table.php');
  });

  it('fails loudly for a sample that is not bundled', () => {
    expect(() => sampleSource('project/missing.php')).toThrow('Missing built-in sample: project/missing.php');
  });
});
