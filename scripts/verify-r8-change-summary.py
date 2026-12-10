"""R8.2/R14 change list (變更 tab) in real Chromium; uses the existing environment, no downloads.
Start Vite first; run from the repository root."""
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
    def changes():
        return ui.panel('變更')

    def item(text):
        if not changes().is_visible():
            ui.tab('變更')
        return changes().locator('.summary-change').filter(has_text=text).first

    ui.example(2, 6)
    s = changes()
    for text in ['變更欄位 price', 'decimal(8,2)', 'decimal(10,2)', '允許 NULL', '否 → 是', '預設值', '未指定 → 0']:
        expect(s).to_contain_text(text)
    for raw in ['"', 'false', 'true', 'JSON', 'Before', 'After']:
        assert raw not in s.inner_text(), raw
    assert s.evaluate("s=>!!s.closest('.inspector')") and page.locator('.stage .schema-graph').count() == 1
    record('price: dimensions, nullable and default read as plain 否／是 and 未指定 → 0 beside the graph')

    show = item('price').get_by_role('button', name='在圖中看', exact=True)
    show.focus(); show.press('Enter')
    expect(ui.control('套用後')).to_have_attribute('aria-pressed', 'true')
    expect(ui.panel('資料表')).to_contain_text('price')
    record('在圖中看 opens the changed column on the side it exists')

    item('price').get_by_role('button', name='相關 PHP', exact=True).click()
    table = ui.panel('資料表')
    expect(table).to_be_visible()
    origin = table.locator('.workspace-sources button').last
    origin.click()
    expect(page.get_by_label('結構操作原始碼', exact=True)).to_be_visible()
    page.get_by_label('結構操作原始碼', exact=True).get_by_role('button', name='返回', exact=True).click()
    expect(origin).to_be_focused()
    record('相關 PHP lists the name-indexed sources and 返回 restores focus')

    ui.control('前後比較').click()
    ui.tab('變更')
    assert page.locator('.inspector .structural-summary').count() == 1
    Path('artifacts').mkdir(exist_ok=True)
    page.screenshot(path='artifacts/r8-2-desktop.png')
    record('comparison keeps one change list in the inspector')

    ui.example(5, 2)
    s = changes()
    for text in ['修改表 posts', '修改表 users', '新增外鍵 author_id → users.user_key', '移除外鍵 user_id → users.id', '新增欄位 author_id', '移除欄位 user_id']:
        expect(s).to_contain_text(text)
    item('移除外鍵').get_by_role('button', name='在圖中看', exact=True).click()
    expect(ui.control('套用前')).to_have_attribute('aria-pressed', 'true')
    item('新增外鍵').get_by_role('button', name='在圖中看', exact=True).click()
    expect(ui.control('套用後')).to_have_attribute('aria-pressed', 'true')
    record('foreign keys: removed ones open the before side, added ones the after side, grouped by owning table')

    php = ui.tab('PHP')
    expect(php).to_contain_text('renameColumn')
    expect(changes()).to_contain_text('移除欄位 user_id')
    record('explicit rename stays in the PHP while the change list shows the net removal/addition')

    ui.example(1, 2)
    expect(ui.tab('變更')).to_contain_text('變更欄位 display_name')
    expect(ui.panel('PHP')).to_contain_text('dropColumn')
    record('same-name drop/add reads as one changed column')

    ui.example(1, 0)
    s = changes()
    expect(s).to_contain_text('新增表 users')
    expect(s.locator('.table-contents')).to_contain_text('name')
    record('a new table lists its known contents')

    ui.example(7, 2)
    s = changes()
    expect(s).to_contain_text('移除表 articles')
    expect(s.locator('.table-contents')).to_contain_text('user_id')
    expect(item('移除表').get_by_role('button', name='在圖中看', exact=True)).to_be_enabled()
    item('移除表').get_by_role('button', name='在圖中看', exact=True).click()
    expect(ui.control('套用前')).to_have_attribute('aria-pressed', 'true')
    record('a removed table lists its contents and opens only on the before side')

    ui.example(3, 1)
    expect(changes()).to_contain_text('新增欄位 bio')
    expect(changes()).to_contain_text('略過的內容見「待確認」')
    expect(ui.tab('待確認').locator('.review-item')).to_have_count(1)
    record('an inferred step shows the applied part and points to 待確認')

    page.set_viewport_size({'width': 390, 'height': 844})
    ui.example(2, 6)
    button = item('price').get_by_role('button', name='在圖中看', exact=True)
    button.focus(); button.press('Enter')
    assert ui.no_horizontal_overflow()
    page.screenshot(path='artifacts/r8-2-narrow.png', full_page=True)
    record('390px change list and keyboard navigation have no horizontal overflow')
    page.set_viewport_size({'width': 1440, 'height': 900})

    ui.example(1)
    ui.edit_file('2026_01_01_000000_create_users.php', "<?php return new class extends Migration {function up(){Schema::dropIfExists('missing');}};")
    ui.analyze()
    ui.step(0)
    expect(changes()).to_contain_text('這一份沒有改變資料表結構')
    record('a known empty change stays distinct from an unknown one')
    assert not errors, errors
Path('artifacts/r8-2-browser.json').write_text(json.dumps({'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(), 'passed': checks, 'consoleErrors': errors}, ensure_ascii=False, indent=2) + '\n')
