"""R8.1/R14 input → analysis → reading flow in real Chromium; no downloads.
Start Vite first; run from the repository root."""
import hashlib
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
    status = page.locator('.input-status')

    def analyze():
        ui.analyze()
        expect(page.get_by_label('專案閱讀結果', exact=True)).to_be_focused()

    def example(index):
        page.locator('#project-example').select_option(str(index))
        expect(ui.workbench()).to_have_count(0)

    expect(page.locator('#project-source')).not_to_be_visible()
    expect(status).to_contain_text('範例 · 3 份 · 尚未分析')
    assert page.locator('#project-example option').count() == 12
    box = page.locator('.input-panel').bounding_box()
    assert box['height'] < 140, box
    analyze()
    expect(page.locator('#project-source')).not_to_be_visible()
    record('default example → 分析專案 → reading, with a one-row input bar and no editor')

    ui.step(1)
    ui.node('users').click()
    title = ui.title()
    ui.manage()
    original = page.locator('#project-source').input_value()
    ui.manage(False)
    assert ui.title() == title
    expect(ui.panel('資料表').locator('.details-title')).to_have_text('users')
    record('opening and closing 編輯檔案 keeps the result and the reading selection')

    menu = page.locator('nav[aria-label="工作台工具"] summary')
    menu.focus(); menu.press('Enter')
    page.get_by_role('button', name='單檔練習', exact=True).click()
    expect(ui.workbench()).not_to_be_visible()
    back = page.get_by_role('button', name='返回多檔閱讀', exact=True)
    back.focus(); back.press('Enter')
    expect(menu).to_be_focused()
    assert ui.title() == title
    expect(ui.panel('資料表').locator('.details-title')).to_have_text('users')
    record('keyboard 單檔練習 and back keep copies, result, step and table')

    ui.manage()
    page.locator('#project-source').fill(original + '\n// browser copy')
    expect(ui.workbench()).to_have_count(0)
    expect(status).to_contain_text('1 份已修改')
    page.get_by_role('button', name='還原此檔', exact=True).click()
    assert page.locator('#project-source').input_value() == original
    analyze()
    record('editing PHP clears the result; 還原此檔 restores the loaded text and needs a new analysis')

    ui.manage()
    filename = page.locator('#migration-filename').input_value()
    page.locator('#migration-filename').fill('invalid.php')
    expect(ui.workbench()).to_have_count(0)
    analyze()
    expect(ui.tab('待確認')).to_contain_text('檔名')
    assert page.locator('.schema-graph').count() == 0
    ui.manage()
    page.get_by_role('button', name='還原此檔', exact=True).click()
    assert page.locator('#migration-filename').input_value() == filename
    record('a filename that cannot be ordered is listed in 待確認 and nothing is drawn')

    for index, count in enumerate([3, 3, 12, 3, 3, 4, 4, 4, 4, 3, 3]):
        example(index)
        expect(status).to_contain_text(f'範例 · {count} 份')
        analyze()
        expect(ui.timeline_items()).to_have_count(count)
    record('all 11 examples load with their file counts and need 分析專案')

    example(3)
    analyze()
    ui.manage(False)
    ui.step(1)
    review = ui.tab('待確認')
    expect(review.locator('.review-item')).to_have_count(1)
    review.get_by_role('button', name='在輸入區修改此檔', exact=True).click()
    expect(page.locator('#project-source')).to_be_focused()
    assert 'unsupported' in page.locator('#migration-filename').input_value()
    assert page.locator('#project-source').evaluate('(e)=>e.value.slice(e.selectionStart,e.selectionEnd)').strip()
    assert ui.workbench().count() == 1
    drawer = ui.open_data()
    drawer.locator('.all-diagnostics > summary').click()
    assert drawer.locator('.all-diagnostics .diagnostic').count() >= 2
    record('待確認 opens the right file and line in the editor without clearing the result; all items stay in the drawer')

    expect(drawer.get_by_role('button', name='下載最終 Schema JSON', exact=True)).to_be_enabled()
    expect(drawer.locator('.export-panel')).to_contain_text('最終結構含推定部分')
    page.keyboard.press('Escape')
    expect(drawer).to_be_hidden()
    expect(page.locator('.project-bar').get_by_role('button', name='匯出與完整資料', exact=True)).to_be_focused()
    record('匯出與完整資料: an inferred final can be downloaded and says so; Escape closes the drawer back to its button')

    ui.manage(False)
    example(7)
    analyze()
    ui.boundary('最終結構')
    expect(page.locator('.boundary-summary')).to_be_visible()
    expect(page.locator('.stage-canvas')).to_contain_text('此時點還沒有任何資料表')
    record('a known empty final structure reads as empty, not unknown')

    path = Path('samples/project/2026_01_01_000000_create_users.php')
    raw = path.read_bytes(); digest = hashlib.sha256(raw).hexdigest()
    page.locator('#migration-files').set_input_files(str(path.resolve()))
    expect(ui.workbench()).to_have_count(0)
    expect(status).to_contain_text('已匯入 · 1 份')
    analyze()
    ui.manage()
    assert page.locator('#project-source').input_value() == raw.decode()
    page.locator('#project-source').fill(raw.decode() + '\n// copy only')
    assert hashlib.sha256(path.read_bytes()).hexdigest() == digest
    page.get_by_role('button', name='還原此檔', exact=True).click()
    analyze()
    record('an uploaded file replaces the list; editing the copy never touches the original')

    ui.manage()
    page.get_by_role('button', name='移除此檔', exact=True).click()
    expect(ui.workbench()).to_have_count(0)
    expect(page.get_by_role('button', name='分析專案', exact=True)).to_be_disabled()
    record('removing the last file clears the result and disables 分析專案')

    folder = Path('apps/web/tests/fixtures/folder-import/migrations').resolve()
    page.locator('#migration-folder').set_input_files(str(folder))
    expect(page.locator('.input-panel')).to_contain_text('已匯入 2 份 PHP，略過 1 份非 PHP')
    analyze()
    ui.manage()
    expect(page.get_by_label('輸入的檔案', exact=True)).to_contain_text('nested/')
    record('folder import keeps nested paths and reports the skipped non-PHP file')

    page.locator('#migration-files').set_input_files({'name': '2026_10_11_000000_bad.php', 'mimeType': 'text/plain', 'buffer': bytes([255])})
    expect(page.get_by_role('alert')).to_be_visible()
    expect(ui.workbench()).to_have_count(0)
    record('invalid UTF-8 is rejected without keeping the old analysis')

    ui.manage(False)
    page.set_viewport_size({'width': 390, 'height': 844})
    example(1)
    button = page.get_by_role('button', name='分析專案', exact=True)
    button.focus(); button.press('Enter')
    expect(ui.workbench()).to_be_visible()
    ui.step(1)
    ui.node('users').click()
    ui.control('下一份 migration').click()
    expect(page.locator('.step-title')).to_contain_text('第 3／3 份')
    assert ui.no_horizontal_overflow()
    Path('artifacts').mkdir(exist_ok=True)
    page.screenshot(path='artifacts/r8-1-narrow.png', full_page=True)
    record('390px keyboard analysis and step reading without horizontal overflow')
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.evaluate('scrollTo(0,0)')
    page.screenshot(path='artifacts/r8-1-desktop.png')
    assert not errors, errors
report = {'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(), 'passed': checks, 'consoleErrors': errors}
Path('artifacts/r8-1-browser.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
