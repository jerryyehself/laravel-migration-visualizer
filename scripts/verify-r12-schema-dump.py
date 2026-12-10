"""R12.5 real-browser check: Laravel.io's pinned migrations with its MySQL schema:dump.
Start Vite first. Reads the pinned research copy; never downloads or changes anything.
"""
import hashlib
import json
from pathlib import Path
import sys
from playwright.sync_api import expect
sys.path.insert(0, str(Path(__file__).parent))
from lmv_ui import browser_page  # noqa: E402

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


def chips(page):
    return {button.get_attribute('class').split()[-1]: int(button.inner_text().split()[0])
            for button in page.locator('.status-chips button').all()}


with browser_page(1440, 900) as (page, ui, errors):
    page.locator('#migration-files').set_input_files(paths)
    toggle = page.get_by_label('以 mysql-schema.sql 作為初始結構')
    expect(toggle).to_be_checked()
    ui.analyze()
    expect(page.locator('.schema-dump-status')).to_contain_text('初始結構來自 mysql-schema.sql：17 張表；0 份 migration 已包含在其中而略過')
    assert chips(page) == {'applied': 9}, chips(page)
    assert page.locator('.timeline .badge').count() == 0
    assert page.locator('.erd-node.uncertain').count() == 0
    checks.append('Laravel.io with its MySQL dump: 17 dump tables, 9/9 migrations applied, nothing uncertain')
    ui.boundary('初始結構')
    expect(page.locator('.step-title')).to_contain_text('來自 schema dump')
    ui.control('全部表').click()
    expect(ui.node('articles')).to_be_visible()
    checks.append('initial structure shows the dump tables')
    toggle.uncheck()
    expect(ui.workbench()).to_have_count(0)
    ui.analyze()
    expect(page.locator('.schema-dump-status')).to_have_count(0)
    assert chips(page) == {'applied': 3, 'inferred': 6}, chips(page)
    checks.append('without the dump the same files fall back to 3 applied / 6 inferred')
    assert not errors, errors
print(json.dumps({'passed': checks, 'consoleErrors': errors}, ensure_ascii=False, indent=2))
