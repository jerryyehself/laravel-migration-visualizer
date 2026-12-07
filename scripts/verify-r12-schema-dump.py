"""R12.5 real-browser check: Laravel.io's pinned migrations with its MySQL schema:dump.
Start Vite first. Reads the pinned research copy; never downloads or changes anything.
"""
import hashlib
import json
import os
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

base = os.environ.get('LMV_TEST_URL', 'http://127.0.0.1:5202')
sample = json.loads(Path('docs/research/r9-samples.json').read_text())
laravelio = next(item for item in sample['samples'] if item['id'] == 'laravelio')
root = Path('artifacts/research-inputs/laravelio')
paths = []
for item in laravelio['migrations'] + laravelio['schemaDumps']:
    path = root / item['path']
    assert hashlib.sha256(path.read_bytes()).hexdigest() == item['sha256'], path
    paths.append(str(path.resolve()))
assert len(paths) == 10 and paths[-1].endswith('mysql-schema.sql')
checks = []
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('LMV_CHROMIUM', '/usr/bin/chromium'), headless=True, args=['--no-sandbox'])
    page = browser.new_page(viewport={'width': 1440, 'height': 1000})
    errors = []
    page.on('console', lambda msg: errors.append(msg.text) if msg.type in ['error', 'warning'] else None)
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(base)
    page.locator('#migration-files').set_input_files(paths)
    toggle = page.get_by_label('以 schema dump 作為初始結構：mysql-schema.sql')
    expect(toggle).to_be_checked()
    page.get_by_role('button', name='分析專案', exact=True).click()
    expect(page.locator('.schema-dump-status')).to_contain_text('已載入 schema dump mysql-schema.sql：17 張表；0 份 migration 已包含在 dump 中而略過')
    expect(page.get_by_role('heading', name='全部已套用', exact=True)).to_be_visible()
    badges = page.locator('.reading-workspace .migration-list .badge').all_text_contents()
    assert badges.count('已套用') == 9 and badges.count('推定') == 0, badges
    assert page.locator('.erd-node.uncertain').count() == 0
    checks.append('Laravel.io with its MySQL dump: 17 dump tables, 9/9 migrations applied, nothing uncertain')
    page.get_by_role('button', name='初始結構', exact=True).click()
    expect(page.get_by_role('button', name='選取或移動資料表 articles', exact=True)).to_be_visible()
    checks.append('initial structure shows the dump tables')
    toggle.uncheck()
    expect(page.locator('.reading-workspace')).to_have_count(0)
    page.get_by_role('button', name='分析專案', exact=True).click()
    expect(page.get_by_role('heading', name='含推定部分', exact=True)).to_be_visible()
    expect(page.locator('.schema-dump-status')).to_have_count(0)
    badges = page.locator('.reading-workspace .migration-list .badge').all_text_contents()
    assert badges.count('已套用') == 3 and badges.count('推定') == 6, badges
    checks.append('without the dump the same files fall back to 3 applied / 6 inferred')
    assert not errors, errors
    browser.close()
print(json.dumps({'passed': checks, 'consoleErrors': errors}, ensure_ascii=False, indent=2))
