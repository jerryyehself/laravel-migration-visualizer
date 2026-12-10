"""R8.3/R14 name history (資料表 tab → X 的歷史) in real Chromium; no downloads.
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
    def panel():
        return page.get_by_label('歷史', exact=True)

    def rows():
        return panel().locator('ol > li')

    def lookup(table, column=''):
        query = panel().locator('.history-query')
        if not query.evaluate('(e)=>e.open'):
            query.locator('summary').click()
        query.get_by_label('資料表名稱', exact=True).fill(table)
        query.get_by_label('欄位名稱（可留空）', exact=True).fill(column)
        query.get_by_role('button', name='查詢', exact=True).click()

    ui.example(1, 1)
    ui.search('nick', 'users.nickname')
    expect(panel()).to_contain_text('users.nickname 的歷史')
    assert rows().evaluate_all('(es)=>es.map(e=>e.dataset.migrationIndex)') == ['1', '2']
    expect(rows().nth(0)).to_contain_text('新增欄位 users.nickname')
    expect(rows().nth(1)).to_contain_text('移除欄位 users.nickname')
    record('picking a column lists only the migrations that add/remove it, at their original positions')

    title = ui.title()
    origin = rows().nth(1).get_by_role('button', name='PHP 第', exact=False).first
    origin.focus(); origin.press('Enter')
    expect(page.get_by_label('結構操作原始碼', exact=True)).to_be_visible()
    assert ui.title() == title
    page.get_by_label('結構操作原始碼', exact=True).get_by_role('button', name='返回', exact=True).click()
    expect(origin).to_be_focused()
    assert ui.title() == title
    expect(panel()).to_contain_text('users.nickname 的歷史')
    record('keyboard PHP preview from the history keeps the step and query and returns focus')

    rows().nth(1).locator('.history-step').click()
    expect(page.locator('.step-title')).to_contain_text('第 3／3 份')
    expect(ui.control('前後比較')).to_have_attribute('aria-pressed', 'true')
    expect(panel()).to_contain_text('users.nickname 的歷史')
    expect(ui.panel('資料表').locator('section[aria-label="套用後的資料表"]')).to_contain_text('這個時點沒有欄位 nickname')
    record('a history step opens that migration in comparison and keeps the removed column selected')

    lookup('users', 'display_name')
    expect(rows().nth(0)).to_contain_text('欄位改名：users.name → display_name')
    expect(rows().nth(0).get_by_role('button', name='改看舊名稱 name', exact=True)).to_be_visible()
    expect(rows().nth(1)).to_contain_text('變更欄位 users.display_name')
    record('display_name: the explicit rename stays separate from the later net change')

    lookup('users', 'name')
    assert rows().count() == 2
    rows().nth(1).get_by_role('button', name='改看新名稱 display_name', exact=True).click()
    expect(panel()).to_contain_text('users.display_name 的歷史')
    record('the new name of a rename is followed only on an explicit click')

    count = ui.timeline_items().count()
    title = ui.title()
    lookup('users', 'missing')
    assert rows().count() == 0
    expect(panel()).to_contain_text('沒有 migration 提到這個名稱')
    assert ui.title() == title and ui.timeline_items().count() == count
    record('a name with no history keeps the timeline and the reading step')

    ui.example(7, 0)
    ui.node('users').click()
    lookup('members', 'id')
    expect(panel()).to_contain_text('移除表')
    expect(panel()).to_contain_text('最終結構中已不存在')
    lookup('users', 'id')
    expect(panel()).to_contain_text('表改名：users → members')
    expect(panel()).not_to_contain_text('drop members')
    record('dropped tables can be looked up; rename names stay separate')

    ui.example(3, 1)
    ui.node('users').click()
    expect(panel()).to_contain_text('這份歷史可能不完整')
    rows().filter(has_text='推定').first.locator('.history-step').click()
    expect(page.locator('.step-title')).to_contain_text('推定')
    record('inferred steps stay navigable with an incomplete-history warning')

    lookup('unknown', 'nickname')
    expect(panel()).to_contain_text('這份歷史可能不完整')
    assert rows().count() == 0
    record('no history in an incomplete project never claims nothing changes')

    page.set_viewport_size({'width': 390, 'height': 844})
    ui.example(1, 1)
    ui.search('nick', 'users.nickname')
    button = rows().nth(1).locator('.history-step')
    button.focus(); button.press('Enter')
    expect(panel()).to_contain_text('users.nickname 的歷史')
    assert ui.no_horizontal_overflow()
    Path('artifacts').mkdir(exist_ok=True)
    page.screenshot(path='artifacts/r8-3-narrow.png', full_page=True)
    record('390px keyboard history navigation has no horizontal overflow')
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.screenshot(path='artifacts/r8-3-desktop.png')
    assert not errors, errors
Path('artifacts/r8-3-browser.json').write_text(json.dumps({'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(), 'passed': checks, 'consoleErrors': errors}, ensure_ascii=False, indent=2) + '\n')
