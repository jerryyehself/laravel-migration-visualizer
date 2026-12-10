"""R8.4/R14 reading context across steps, sides, search and view in real Chromium; no downloads.
R14 changes: each step frames its own tables (zoom/pan are no longer carried over), manual table
positions are kept; the 定位目前物件 tool is gone. Start Vite first; run from the repository root."""
import json
import subprocess
import sys
from pathlib import Path
from playwright.sync_api import expect
sys.path.insert(0, str(Path(__file__).parent))
from lmv_ui import browser_page  # noqa: E402

checks = []


def record(text):
    checks.append(text)
    print(text, flush=True)


with browser_page(1440, 900) as (page, ui, errors):
    table = ui.panel('資料表')
    selected = table.locator('.column-detail[data-selected=true]')
    search = page.get_by_placeholder('在圖中找表或欄位')

    ui.example(1, 1)
    ui.search('display', 'users.display_name')
    node = ui.node('users')
    node.focus(); node.press('ArrowRight'); node.press('ArrowDown')
    moved = node.get_attribute('transform')
    ui.control('下一份 migration').click()
    expect(selected).to_contain_text('display_name')
    assert node.get_attribute('transform') == moved
    ui.control('前一份 migration').click()
    expect(selected).to_contain_text('display_name')
    assert node.get_attribute('transform') == moved
    record('◀ ▶ keep the selected column and a table moved by hand')

    ui.control('套用前').click()
    expect(table).to_contain_text('這個時點沒有欄位 display_name')
    assert selected.count() == 0
    ui.control('套用後').click()
    expect(selected).to_contain_text('display_name')
    record('a column missing on one side is said to be missing, never replaced')

    nodes = page.locator('.erd-node').count()
    search.fill('nothing')
    expect(page.locator('.search-results')).to_contain_text('沒有符合的表或欄位')
    assert page.locator('.erd-node').count() == nodes
    search.press('Escape')
    record('a search with no match never hides tables')

    ui.control('前後比較').click()
    assert page.get_by_role('button', name='放大 ERD', exact=True).count() == 1
    page.get_by_label('在哪一側搜尋', exact=True).select_option('before')
    search.fill('display')
    expect(page.locator('.search-results')).not_to_contain_text('users.display_name')
    page.get_by_label('在哪一側搜尋', exact=True).select_option('after')
    ui.search('display', 'users.display_name')
    expect(table.locator('section[aria-label="套用前的資料表"]')).to_contain_text('這個時點沒有欄位 display_name')
    page.get_by_role('button', name='縮小 ERD', exact=True).click()
    views = ui.view()
    assert len(views) == 2 and views[0] == views[1]
    record('comparison searches one chosen side and both graphs share one zoom')

    ui.control('套用後').click()
    ui.search('nick', 'users.nickname')
    ui.control('下一份 migration').click()
    expect(table).to_contain_text('這個時點沒有欄位 nickname')
    ui.control('前一份 migration').click()
    expect(selected).to_contain_text('nickname')
    record('a removed column stays selected across steps and comes back on an earlier one')

    page.locator('#result-query').fill('no-file')
    expect(page.locator('.stage-note')).to_contain_text('不在篩選結果中')
    ui.control('下一份 migration').click()
    expect(page.locator('.step-title')).to_contain_text('最終結構')  # ▶ follows the (empty) filtered list
    page.locator('.filter-status').get_by_role('button', name='清除篩選').click()
    ui.boundary('初始結構')
    expect(table).to_contain_text('這個時點沒有資料表 users')
    ui.boundary('最終結構')
    expect(table.locator('.details-title')).to_have_text('users.nickname')
    record('▶ follows the filtered list; filters and the initial/final boundaries keep the selected name')

    ui.step(1)
    ui.node('users').click()
    node = ui.node('users')
    node.focus(); node.press('ArrowRight')
    moved = node.get_attribute('transform')
    page.get_by_role('button', name='符合畫面', exact=True).click()
    assert node.get_attribute('transform') != moved
    expect(table.locator('.details-title')).to_have_text('users')
    record('符合畫面 puts hand-moved tables back and keeps the selection')

    ui.example(3, 1)
    assert page.locator('.erd-canvas').count() == 1
    expect(page.locator('.erd-node.uncertain')).to_have_count(1)
    expect(search).to_be_enabled()
    record('an inferred step is drawn with the uncertain table outlined')

    ui.edit_file('2026_01_02_000000_unsupported.php', '<?php return new class {')
    ui.analyze()
    ui.step(1)
    expect(page.locator('.step-title')).to_contain_text('無法分析')
    assert page.locator('.erd-canvas').count() == 0
    expect(search).to_be_disabled()
    expect(ui.tab('待確認').locator('.review-item').first).to_be_visible()
    ui.control('前一份 migration').click()
    assert page.locator('.erd-canvas').count() == 1
    record('a file that cannot be analyzed draws nothing and disables search; the earlier step still draws')

    ui.control('下一份 migration').click()
    ui.control('前後比較').click()
    page.get_by_label('在哪一側搜尋', exact=True).select_option('after')
    expect(search).to_be_disabled()
    page.get_by_label('在哪一側搜尋', exact=True).select_option('before')
    expect(search).to_be_enabled()
    assert page.locator('.erd-canvas').count() <= 1
    record('an unknown side in comparison is never borrowed from the known side')

    ui.example(1, 1)
    ui.search('display', 'users.display_name')
    sources = table.locator('.workspace-sources')
    sources.evaluate('(e)=>e.open=true')
    sources.locator('.operation-source-list button').first.click()
    ui.analyze()
    assert page.get_by_label('結構操作原始碼', exact=True).count() == 0
    expect(search).to_have_value('')
    expect(table).to_contain_text('在圖中點一張表')
    record('a new analysis clears the reading, source, search and selection')

    page.set_viewport_size({'width': 390, 'height': 844})
    ui.step(1)
    ui.search('display', 'users.display_name')
    button = ui.control('下一份 migration')
    button.focus(); button.press('Enter')
    expect(page.locator('.step-title')).to_contain_text('第 3／3 份')
    assert ui.no_horizontal_overflow()
    Path('artifacts').mkdir(exist_ok=True)
    page.screenshot(path='artifacts/r8-4-narrow.png', full_page=True)
    record('390px keyboard step reading without horizontal overflow')
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.screenshot(path='artifacts/r8-4-desktop.png')

    ui.manage()
    page.locator('#project-source').fill(page.locator('#project-source').input_value() + '\n// modified')
    expect(ui.workbench()).to_have_count(0)
    record('editing an input clears the analysis and its reading context')
    assert not errors, errors
Path('artifacts/r8-4-browser.json').write_text(json.dumps({'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(), 'passed': checks, 'consoleErrors': errors}, ensure_ascii=False, indent=2) + '\n')
