"""R7/R14 workbench reading regression in real Chromium. Start Vite; run from the repo root."""
import json
import sys
from pathlib import Path
from playwright.sync_api import expect
sys.path.insert(0, str(Path(__file__).parent))
from lmv_ui import browser_page  # noqa: E402

checks = []
with browser_page(1440, 900) as (page, ui, errors):
    def inspector():
        return page.locator('.inspector')
    ui.example(1)
    assert ui.title().startswith('最終結構')
    assert page.locator('select[id$="snapshot"], [aria-label="結構圖"] > select').count() == 0
    assert page.evaluate('document.documentElement.scrollHeight <= innerHeight'), 'workbench must fit the window'
    checks.append('analysis opens on the final structure; one fixed layout fits 1440×900 without page scroll')

    ui.step(1)
    expect(page.locator('.step-title')).to_contain_text('第 2／3 份')
    ui.node('users').click()
    table = ui.panel('資料表')
    expect(table).to_be_visible()
    expect(table.locator('.details-title')).to_have_text('users')
    assert 'nickname' in table.locator('.table-inspector').inner_text()
    ui.control('下一份 migration').click()
    expect(page.locator('.step-title')).to_contain_text('第 3／3 份')
    expect(table.locator('.details-title')).to_have_text('users')
    expect(table.locator('.table-inspector')).not_to_contain_text('nickname')
    ui.control('下一份 migration').click()
    expect(page.locator('.step-title')).to_contain_text('最終結構')
    expect(ui.control('下一份 migration')).to_be_disabled()
    checks.append('graph click opens the table tab; next step keeps the table with its own columns; ▶ ends at the final structure')

    ui.step(2)
    ui.control('套用前').click()
    expect(table.locator('.table-inspector')).to_contain_text('nickname')
    ui.control('前後比較').click()
    assert page.locator('.schema-graph').count() == 2
    before = table.locator('section[aria-label="套用前的資料表"]')
    after = table.locator('section[aria-label="套用後的資料表"]')
    assert 'nickname' in before.inner_text() and 'nickname' not in after.inner_text()
    checks.append('comparison shows each side on its own; a removed column only before')

    ui.control('套用後').click()
    page.locator('#result-query').fill('create_users')
    expect(page.locator('.stage-note')).to_contain_text('不在篩選結果中')
    expect(page.locator('.step-title')).to_contain_text('第 3／3 份')
    ui.control('前一份 migration').click()
    expect(page.locator('.step-title')).to_contain_text('第 1／3 份')
    page.locator('.filter-status').get_by_role('button', name='清除篩選').click()
    checks.append('filtering keeps the reading point; ◀ follows the filtered list')

    # Keyboard: ← / → move between migrations; graph nodes keep arrows for moving.
    ui.step(0)
    # focus stays on the clicked timeline button inside the workbench
    page.keyboard.press('ArrowRight')
    expect(page.locator('.step-title')).to_contain_text('第 2／3 份')
    page.keyboard.press('ArrowLeft')
    expect(page.locator('.step-title')).to_contain_text('第 1／3 份')
    node = ui.node('users')
    node.focus(); node.press('Space')
    expect(table.locator('.details-title')).to_have_text('users')
    moved = node.get_attribute('transform')
    node.press('ArrowRight')
    assert node.get_attribute('transform') != moved
    expect(page.locator('.step-title')).to_contain_text('第 1／3 份')
    checks.append('←/→ step through migrations; Space selects a table and arrows on a table move it, not the step')

    # Source preview from another migration, then return to the same tab, step and focus.
    ui.step(1)
    ui.node('users').click()
    table.locator('.workspace-sources > summary').click()
    origin = table.locator('[aria-label="操作來源 users"] button').first.element_handle()
    title = ui.title(); graph = ui.view()
    origin.click()
    expect(page.get_by_label('結構操作原始碼', exact=True)).to_be_visible()
    assert ui.title() == title
    page.get_by_label('結構操作原始碼', exact=True).get_by_role('button', name='返回', exact=True).click()
    expect(table).to_be_visible()
    assert origin.evaluate('(e)=>e===document.activeElement')
    assert ui.title() == title and ui.view() == graph
    checks.append('PHP preview of another migration and 返回 keep step, side, view and focus')

    ui.boundary('初始結構')
    expect(table).to_contain_text('這個時點沒有資料表 users')
    ui.boundary('最終結構')
    expect(table).to_contain_text('users 的欄位、索引與外鍵')
    checks.append('initial/final keep the selected name without substituting tables')

    ui.example(7, 0)
    ui.node('users').click()
    ui.control('全部表').click()
    posts = ui.node('posts')
    box = posts.bounding_box(); old = posts.get_attribute('transform')
    page.mouse.move(box['x'] + 20, box['y'] + 15); page.mouse.down(); page.mouse.move(box['x'] + 70, box['y'] + 40, steps=8); page.mouse.up()
    assert posts.get_attribute('transform') != old
    expect(table.locator('.details-title')).to_have_text('users')
    checks.append('dragging another table moves it without changing the selection')
    ui.control('下一份 migration').click()
    expect(table).to_contain_text('這個時點沒有資料表 users')
    ui.control('套用前').click()
    expect(table).to_contain_text('users 的欄位、索引與外鍵')
    checks.append('a rename keeps the old name selected and says it is absent after')

    ui.example(3, 1)
    expect(page.locator('.step-title')).to_contain_text('推定')
    expect(ui.panel('變更')).to_contain_text('部分寫法無法分析而略過')
    assert page.locator('.schema-graph').count() == 1
    review = ui.tab('待確認')
    expect(review.locator('.review-item').first).to_contain_text('已略過')
    expect(review.locator('.code-excerpt .highlighted')).to_have_count(1)
    review.get_by_role('button', name='在輸入區修改此檔').click()
    expect(page.locator('#project-source')).to_be_focused()
    ui.manage(False)
    checks.append('an inferred step is drawn; 待確認 explains it with the PHP line and opens the editor')

    # Status chips filter the timeline.
    chip = page.locator('.status-chips button.inferred')
    inferred = int(chip.inner_text().split()[0])
    chip.click()
    expect(ui.timeline_items()).to_have_count(inferred)
    chip.click()
    expect(ui.timeline_items()).to_have_count(3)
    checks.append('status chips toggle a timeline filter')

    ui.example(1, 1)
    ui.search('display', 'users.display_name')
    expect(table.locator('.column-detail[data-selected=true]')).to_contain_text('display_name')
    ui.control('前後比較').click()
    page.get_by_label('在哪一側搜尋', exact=True).select_option('after')
    ui.search('display', 'users.display_name')
    expect(table.locator('section[aria-label="套用前的資料表"]')).to_contain_text('這個時點沒有欄位 display_name')
    expect(table.locator('section[aria-label="套用後的資料表"] .column-detail[data-selected=true]')).to_contain_text('display_name')
    checks.append('column search selects the column; comparison reads each side on its own')

    page.set_viewport_size({'width': 390, 'height': 844})
    ui.control('下一份 migration').click()
    expect(page.locator('.step-title')).to_contain_text('第 3／3 份')
    assert ui.no_horizontal_overflow()
    Path('artifacts').mkdir(exist_ok=True)
    page.screenshot(path='artifacts/r14-workspace-narrow.png', full_page=True)
    checks.append('390px reading without horizontal overflow')
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.screenshot(path='artifacts/r14-workspace.png')

    ui.manage()
    page.locator('#project-source').fill(page.locator('#project-source').input_value() + '\n// copy changed')
    expect(ui.workbench()).to_have_count(0)
    checks.append('editing an input copy clears the result')

    for sample, count, first in [('laravelio', 9, 2), ('bookstack', 103, 2)]:
        paths = sorted(Path('artifacts/research-inputs', sample, 'database/migrations').glob('*.php'))
        assert len(paths) == count
        page.locator('#migration-files').set_input_files([str(path.resolve()) for path in paths])
        ui.analyze()
        expect(page.locator('.step-title')).to_contain_text('最終結構')
        assert page.locator('.schema-graph').count() == 1
        ui.step(first)
        expect(page.locator('.step-title')).to_contain_text('推定')
        ui.control('下一份 migration').click()
        assert '已阻擋' not in ui.title()
        checks.append(f'{sample}: {count} original files continue past inferred steps with a drawn final structure')
    assert not errors, errors
report = {'passed': checks, 'consoleErrors': errors}
Path('artifacts/r7-browser.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(report, ensure_ascii=False, indent=2))
