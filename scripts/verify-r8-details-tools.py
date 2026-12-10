"""R8.5/R14 table details, PHP sources, tabs and the 匯出與完整資料 drawer in real Chromium; no downloads.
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
    table = ui.panel('資料表')

    def sources():
        details = table.locator('.workspace-sources')
        if not details.evaluate('(e)=>e.open'):
            details.locator('> summary').click()
        return details

    ui.example(1, 1)
    ui.search('display', 'users.display_name')
    ui.control('前後比較').click()
    assert page.locator('.operation-source-list').count() == 1
    assert not table.locator('.workspace-sources').evaluate('(e)=>e.open')
    for side in ['套用前', '套用後']:
        part = table.locator(f'section[aria-label="{side}的資料表"]')
        for text in ['欄位 ·', '索引 ·', '外鍵 ·']:
            expect(part).to_contain_text(text)
        assert part.locator('.operation-source-list').count() == 0
    expect(table.locator('section[aria-label="套用前的資料表"]')).to_contain_text('這個時點沒有欄位 display_name')
    record('comparison: columns/indexes/foreign keys per side, own-side absence, one closed PHP list')

    tab = page.get_by_role('tab', name='資料表')
    tab.focus()
    page.keyboard.press('ArrowRight')
    expect(page.get_by_role('tab', name='PHP')).to_be_focused()
    expect(ui.panel('PHP')).to_be_visible()
    page.keyboard.press('Home')
    expect(page.get_by_role('tab', name='變更')).to_be_focused()
    assert '第 2／3 份' in ui.title()
    page.get_by_role('tab', name='資料表').click()
    record('inspector tabs: ←/→/Home move between tabs without changing the migration')

    s = sources()
    expect(s).to_contain_text('第 3 份')
    expect(s).to_contain_text('在目前這一份之後')
    record('PHP sources mark operations from later migrations')

    title = ui.title(); view = ui.view()
    origin = s.locator('.operation-source-list button').last.element_handle()
    origin.click()
    preview = page.get_by_label('結構操作原始碼', exact=True)
    expect(preview.get_by_label('結構操作 PHP 片段', exact=True)).to_be_visible()
    s.evaluate('(e)=>e.open=false')
    back = preview.get_by_role('button', name='返回', exact=True)
    back.focus(); back.press('Enter')
    assert s.evaluate('(e)=>e.open') and origin.evaluate('(e)=>e===document.activeElement')
    assert ui.title() == title and ui.view() == view
    record('the read-only preview returns through a collapsed list, keeping step, side, view and focus')

    ui.tab('變更')
    entry = ui.panel('變更').get_by_role('button', name='相關 PHP', exact=True).first
    entry.focus(); entry.press('Enter')
    expect(table).to_be_visible()
    expect(table.locator('.workspace-sources > summary')).to_be_focused()
    assert page.locator('.operation-source-list').count() == 1
    record('相關 PHP from the change list opens the same single source list with focus on it')

    expect(page.get_by_label('匯出與完整資料', exact=True)).to_be_hidden()
    drawer = ui.open_data()
    expect(drawer).to_contain_text('第 2 份的套用前／套用後表格')
    drawer.get_by_text('第 2 份的套用前／套用後表格', exact=True).click()
    expect(drawer).to_contain_text('套用前')
    expect(drawer).to_contain_text('套用後')
    expect(drawer.get_by_role('button', name='下載完整分析 JSON', exact=True)).to_be_enabled()
    expect(drawer.get_by_role('button', name='下載最終 Schema JSON', exact=True)).to_be_enabled()
    drawer.get_by_text('分析結果 JSON', exact=True).click()
    serialized = drawer.locator('details').filter(has=page.locator('summary', has_text='分析結果 JSON')).locator('pre').inner_text()
    page.keyboard.press('Escape')
    ui.search('no-match')
    page.get_by_role('button', name='縮小 ERD', exact=True).click()
    drawer = ui.open_data()
    assert drawer.locator('details').filter(has=page.locator('summary', has_text='分析結果 JSON')).locator('pre').inner_text() == serialized
    page.keyboard.press('Escape')
    record('the drawer is closed by default, holds the step tables and exports, and the JSON is unchanged by search/zoom')

    ui.example(3, 1)
    drawer = ui.open_data()
    expect(drawer.get_by_role('button', name='下載最終 Schema JSON', exact=True)).to_be_enabled()
    expect(drawer).to_contain_text('最終結構含推定部分')
    drawer.locator('.all-diagnostics > summary').click()
    expect(drawer.locator('.all-diagnostics .diagnostic').first).to_be_visible()
    page.keyboard.press('Escape')
    record('an inferred project keeps the final export and lists every item in the drawer')

    php = "<?php return new class extends Migration {function up(){Schema::create('users',function($t){$t->boolean('flag')->default(false);$t->integer('zero')->default(0);$t->string('nil')->nullable()->default(null);$t->string('plain');$t->enum('kind',['b','a']);});}};"
    page.locator('#migration-files').set_input_files([{'name': '2026_10_11_000001_values.php', 'mimeType': 'text/x-php', 'buffer': php.encode()}])
    ui.analyze()
    ui.node('users').click()
    inspector = table.locator('.table-inspector')
    def column(name):
        return inspector.locator('.column-detail').filter(has=page.locator('h6', has_text=name)).first
    expect(column('flag')).to_contain_text('否')
    expect(column('zero')).to_contain_text('0')
    expect(column('nil')).to_contain_text('NULL')
    expect(column('plain')).to_contain_text('未指定')
    expect(column('kind')).to_contain_text('b、a')
    for raw in ['false', 'true', '"']:
        assert raw not in inspector.inner_text(), raw
    record('column details read 否／0／NULL／未指定 and ordered allowed values without raw literals')

    page.set_viewport_size({'width': 390, 'height': 844})
    ui.search('flag', 'users.flag')
    s = sources()
    s.locator('> summary').focus(); s.locator('> summary').press('Enter'); s.locator('> summary').press('Enter')
    origin = s.locator('.operation-source-list button').first
    origin.focus(); origin.press('Enter')
    page.get_by_label('結構操作原始碼', exact=True).get_by_role('button', name='返回', exact=True).press('Enter')
    expect(origin).to_be_focused()
    assert ui.no_horizontal_overflow()
    Path('artifacts').mkdir(exist_ok=True)
    page.screenshot(path='artifacts/r8-5-narrow.png', full_page=True)
    record('390px keyboard reaches the sources and returns focus without horizontal overflow')
    page.set_viewport_size({'width': 1440, 'height': 900})
    page.screenshot(path='artifacts/r8-5-desktop.png')

    ui.manage()
    page.locator('#project-source').fill(php + '\n//changed')
    expect(ui.workbench()).to_have_count(0)
    expect(page.get_by_label('匯出與完整資料', exact=True)).to_have_count(0)
    ui.manage(False)
    record('editing the copy clears the reading, sources and drawer')

    page.evaluate("""async () => {
      const React=(await import('/node_modules/.vite/deps/react.js')).default;
      const {createRoot}=(await import('/node_modules/.vite/deps/react-dom_client.js')).default;
      const {OperationSourcePanel}=await import('/src/components/OperationSources.tsx');
      const host=document.createElement('div');host.id='source-boundary-probe';document.body.append(host);
      window.sourceBoundaryRoot=createRoot(host);
      window.renderSourceBoundary=(mode)=>{
        const file={filename:'probe.php',source:'<?php\\n// readonly opening'};
        const hit={migrationIndex:0,operationIndex:0,filename:'probe.php',status:'applied',operation:{kind:'createTable'},source:{file:mode==='missing'?'unknown.php':'probe.php',line:0,column:0}};
        window.sourceBoundaryRoot.render(React.createElement(OperationSourcePanel,{hit,files:mode==='ambiguous'?[file,file]:[file],onBack:()=>{}}));
      };
      window.renderSourceBoundary('ambiguous');return true;
    }""")
    host = page.locator('#source-boundary-probe')
    expect(host).to_contain_text('找不到唯一對應的輸入檔')
    assert host.get_by_label('結構操作 PHP 片段', exact=True).count() == 0
    page.evaluate("window.renderSourceBoundary('missing')")
    expect(host).to_contain_text('找不到唯一對應的輸入檔')
    record('the preview refuses ambiguous and missing files without guessing by basename')
    page.evaluate("window.renderSourceBoundary('line-unknown')")
    expect(host).to_contain_text('沒有行號，以下顯示檔案開頭')
    expect(host.get_by_label('結構操作 PHP 片段', exact=True)).to_be_visible()
    assert host.locator('.highlighted').count() == 0
    page.evaluate("window.sourceBoundaryRoot.unmount();document.querySelector('#source-boundary-probe').remove()")
    record('an unknown line shows the file opening with no highlighted line')
    assert not errors, errors
Path('artifacts/r8-5-browser.json').write_text(json.dumps({'commit': subprocess.check_output(['git', 'rev-parse', 'HEAD'], text=True).strip(), 'passed': checks, 'consoleErrors': errors}, ensure_ascii=False, indent=2) + '\n')
