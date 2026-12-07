import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { analyzeProject } from '../../../packages/migration-core/src/index.js';
import { ProjectResults } from '../src/components/ProjectResults';

const files = [
  { filename: '2026_12_07_000001_users.php', source: "<?php return new class extends Migration{function up(){Schema::create('users',function($t){$t->id();$t->string('name');});}};" },
  { filename: '2026_12_07_000002_nickname.php', source: "<?php return new class extends Migration{function up(){Schema::table('users',function($t){$t->string('nickname');});}};" },
];
const result = analyzeProject(files);
const render = (workspaceLayout?: 'files' | 'canvas') => renderToStaticMarkup(createElement(ProjectResults, {
  result, files, selected: 0, onSelect: () => {}, onEdit: () => {}, workspaceLayout,
}));

describe('R10.1 workspace layouts', () => {
  it('defaults to the file-centric layout with details always beside the canvas', () => {
    const html = render();
    expect(html).toContain('reading-workspace layout-files');
    expect(html).not.toContain('details-toggle');
    expect(html).toMatch(/id="workspace-details-region" class="details-region">/);
  });

  it('puts details in a closed drawer for the canvas-first layout', () => {
    const html = render('canvas');
    expect(html).toContain('reading-workspace layout-canvas');
    expect(html).toMatch(/class="secondary details-toggle" aria-expanded="false" aria-controls="workspace-details-region"/);
    expect(html).toMatch(/id="workspace-details-region" class="details-region" hidden="">/);
  });

  it('renders the same reading content in both layouts, only arranged differently', () => {
    // Same components and the same migration list: switching layout must not drop any entry.
    const strip = (html: string) => html.replace(/layout-(files|canvas)/, 'layout-x')
      .replace(/<button[^>]*details-toggle[^>]*>明細<\/button>/, '').replace(/<button[^>]*drawer-close[^>]*>關閉明細<\/button>/, '')
      .replace(' hidden=""', '');
    expect(strip(render('canvas'))).toBe(strip(render('files')));
  });

  it('keeps the migration filters outside the list, so list buttons are only migrations', () => {
    const html = render();
    const list = html.slice(html.indexOf('<nav class="migration-list"'), html.indexOf('</nav>', html.indexOf('<nav class="migration-list"')));
    expect(list.match(/<button/g)).toHaveLength(files.length);
    expect(html.indexOf('result-filters')).toBeLessThan(html.indexOf('<nav class="migration-list"'));
  });
});
