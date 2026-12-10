"""Optional real-browser regression; uses the environment's Playwright/Chromium.
Start Vite first. No download interaction or changes to project dependencies.
"""
import json
from pathlib import Path
import sys
sys.path.insert(0, str(Path(__file__).parent))
from lmv_ui import BASE as base, browser_page  # noqa: E402

checks = []
with browser_page(1440, 900) as (page, ui, errors):
    ui.example(1, 1)
    ui.search('display', 'users.display_name')
    table = ui.panel('資料表')
    table.locator('.workspace-sources').evaluate('(e)=>e.open=true')
    origin = table.locator('[aria-label="操作來源 users.display_name"] button').first.element_handle()
    back = page.get_by_label('結構操作原始碼', exact=True).get_by_role('button', name='返回', exact=True)
    for collapse in [False, True]:
        origin.click()
        if collapse:
            table.locator('.workspace-sources').evaluate('(e) => e.open = false')
        back.click()
        assert origin.is_visible() and origin.evaluate('(e) => e === document.activeElement')
        assert '第 2／3 份' in ui.title()
        checks.append('collapsed details restored with focus' if collapse else 'normal source return retains focus and step')
    Path('artifacts').mkdir(exist_ok=True)
    page.screenshot(path='artifacts/source-return-restored.png')
    origin.click()
    origin.evaluate('(e) => e.style.display = "none"')
    back.click()
    notice = page.get_by_role('status').filter(has_text='原本選取的位置已不在畫面上')
    assert notice.is_visible() and notice.evaluate('(e) => e === document.activeElement')
    checks.append('unfocusable origin has visible focused fallback notice')
    # Exercise actual browser DOM, including nested native details and disconnected nodes.
    cases = page.evaluate('''async () => {
      const { restoreSourceFocus } = await import('/src/source-return.ts');
      const host = document.createElement('div');
      host.innerHTML = '<details><summary>Outer</summary><details><summary>Inner</summary><button>Return target</button></details></details>';
      document.body.append(host);
      const button = host.querySelector('button');
      const nested = restoreSourceFocus(button) && [...host.querySelectorAll('details')].every(e => e.open) && document.activeElement === button;
      button.style.display = 'none'; const hidden = !restoreSourceFocus(button);
      button.remove(); const detached = !restoreSourceFocus(button);
      const nonfocus = document.createElement('div'); nonfocus.textContent='Not focusable'; host.append(nonfocus);
      const unfocusable = !restoreSourceFocus(nonfocus);
      const missing = !restoreSourceFocus(null); host.remove();
      return { nested, hidden, detached, unfocusable, missing };
    }''')
    assert all(cases.values()), cases
    checks.extend(cases)
    assert page.request.get(base + '/favicon.svg').status == 200
    assert not errors, errors
    checks.append('fresh-page console and favicon resource are clean')
report = {'passed': checks, 'consoleErrors': errors}
Path('artifacts/source-return-browser.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(report, ensure_ascii=False, indent=2))
