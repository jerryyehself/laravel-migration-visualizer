"""R8.6/R14 integration checks in real Chromium; no downloads. Start Vite first; run from the repository root.

R14 moved the reading checks this script used to repeat (change list, history, sources, reading context)
into verify-r8-change-summary.py, verify-r8-related-changes.py, verify-r8-details-tools.py and
verify-r8-reading-context.py. What stays here: the hash-checked real projects and the input-invalidation matrix.
"""
import datetime
import hashlib
import json
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import expect
sys.path.insert(0, str(Path(__file__).parent))
from lmv_ui import browser_page  # noqa: E402

out = Path('artifacts/r8-6'); out.mkdir(parents=True, exist_ok=True)
report = {'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(),
          'clean': not subprocess.check_output(['git', 'status', '--porcelain'], text=True).strip(),
          'startedAt': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'tasks': [], 'consoleErrors': []}


def save():
    (out / 'integration.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')


def record(id, expected, observed, screenshots=()):
    report['tasks'].append({'id': id, 'expected': expected, 'observed': observed, 'screenshots': list(screenshots)})
    save()
    print(id, flush=True)


def chips(page):
    return {button.get_attribute('class').split()[-1]: int(button.inner_text().split()[0])
            for button in page.locator('.status-chips button').all()}


with browser_page(1440, 900) as (page, ui, errors):
    inventory = json.loads(Path('docs/research/r1-samples.json').read_text())
    baselines = json.loads(Path('docs/research/r6-sample-results.json').read_text())['samples']
    observed = []
    for sample, count, applied, inferred, first in [('laravelio', 9, 3, 6, 2), ('bookstack', 103, 63, 40, 2)]:
        baseline = next(item for item in baselines if item['id'] == sample)
        inv = next(item for item in inventory if item['repo'] == baseline['repo'])
        php = [item for item in inv['files'] if item['path'].endswith('.php')]
        assert len(php) == count
        paths = []
        for file in php:
            path = Path('artifacts/research-inputs') / sample / file['path']
            assert hashlib.sha256(path.read_bytes()).hexdigest() == file['sha256']
            paths.append(str(path.resolve()))
        page.locator('#migration-files').set_input_files(paths)
        ui.analyze()
        counts = chips(page)
        assert counts == {'applied': applied, 'inferred': inferred}, counts
        ui.step(first)
        expect(page.locator('.step-title')).to_contain_text('推定')
        assert page.locator('.schema-graph').count() == 1
        reading = ui.panel('變更').inner_text()
        review = ui.tab('待確認').inner_text()
        assert '略過' in review
        drawer = ui.open_data()
        expect(drawer.get_by_role('button', name='下載最終 Schema JSON', exact=True)).to_be_enabled()
        expect(drawer).to_contain_text('最終結構含推定部分')
        page.keyboard.press('Escape')
        shot = f'desktop-{sample}.png'
        page.screenshot(path=str(out / shot))
        observed.append({'id': sample, 'repo': inv['repo'], 'upstreamCommit': inv['commit'], 'phpHashesMatched': len(paths),
                         'counts': counts, 'inferredReading': reading[:1800], 'review': review[:1800], 'finalExportEnabled': True, 'screenshot': shot})
    record('推定', 'Laravel.io 3/6、BookStack 63/40；推定步驟照樣畫圖，待確認說明略過的寫法，最終結構可下載並標示含推定部分', {'samples': observed})

    invalidated = []
    for mode in ['filename', 'php', 'remove', 'restore', 'import']:
        ui.example(1, 1)
        ui.search('nick', 'users.nickname')
        sources = ui.panel('資料表').locator('.workspace-sources')
        sources.evaluate('(e)=>e.open=true')
        sources.locator('.operation-source-list button').first.click()
        ui.manage()
        if mode == 'filename':
            page.locator('#migration-filename').fill('invalid.php')
        elif mode == 'php':
            page.locator('#project-source').fill(page.locator('#project-source').input_value() + '\n// actual edit')
        elif mode == 'remove':
            page.get_by_role('button', name='移除此檔', exact=True).click()
        elif mode == 'restore':
            page.locator('#project-source').fill(page.locator('#project-source').input_value() + '\n// changed')
            ui.analyze()
            ui.manage()
            page.get_by_role('button', name='還原此檔', exact=True).click()
        else:
            page.locator('#migration-files').set_input_files([{'name': '2026_10_11_000001_new.php', 'mimeType': 'text/x-php', 'buffer': b'<?php return new class extends Migration {function up(){}};'}])
        assert ui.workbench().count() == 0 and page.get_by_label('結構操作原始碼', exact=True).count() == 0
        assert page.get_by_label('匯出與完整資料', exact=True).count() == 0
        invalidated.append(mode)
        ui.manage(False)
    record('輸入失效', '改檔名／PHP、移除、還原、新匯入都清掉舊結果、來源與完整資料', {'invalidatedBy': invalidated})

    report['consoleErrors'] = errors
    assert not errors, errors
report['completedAt'] = datetime.datetime.now(datetime.timezone.utc).isoformat()
save()
