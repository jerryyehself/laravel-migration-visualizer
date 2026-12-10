"""Shared helpers for the optional real-browser checks (R14 workbench layout).

Start Vite first; uses the environment's Playwright/Chromium, never downloads anything.
Run the scripts from the repository root.
"""
import os
import re
from contextlib import contextmanager
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('LMV_TEST_URL', 'http://127.0.0.1:5202')
CHROMIUM = os.environ.get('LMV_CHROMIUM', '/usr/bin/chromium')
ANALYZE = re.compile('^(分析專案|重新分析)$')
TABS = {'變更': 'changes', '待確認': 'review', '資料表': 'table', 'PHP': 'php'}


@contextmanager
def browser_page(width=1440, height=900):
    """Yield (page, ui, errors); console errors/warnings and page errors are collected."""
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROMIUM, headless=True, args=['--no-sandbox'])
        page = browser.new_page(viewport={'width': width, 'height': height})
        errors = []
        page.on('console', lambda msg: errors.append(msg.text) if msg.type in ['error', 'warning'] else None)
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.goto(BASE)
        yield page, UI(page), errors
        browser.close()


class UI:
    def __init__(self, page):
        self.page = page

    # Input bar
    def analyze(self):
        self.page.get_by_role('button', name=ANALYZE).click()
        expect(self.workbench()).to_be_visible()

    def example(self, value, step=None):
        """Load a built-in example by option value, analyze, optionally open migration `step`."""
        self.page.locator('#project-example').select_option(str(value))
        expect(self.workbench()).to_have_count(0)
        self.analyze()
        if step is not None:
            self.step(step)

    def manage(self, open_=True):
        button = self.page.get_by_role('button', name=re.compile('^(編輯檔案|收起檔案)$'))
        if (button.get_attribute('aria-expanded') == 'true') != open_:
            button.click()

    def edit_file(self, filename, source):
        """Open the input editor, replace one file's PHP, close the editor (the result is cleared)."""
        self.manage()
        self.page.get_by_label('輸入的檔案', exact=True).get_by_role('button', name=filename, exact=True).click()
        self.page.locator('#project-source').fill(source)
        self.manage(False)

    # Workbench regions
    def workbench(self):
        return self.page.get_by_label('Migration 閱讀工作區', exact=True)

    def timeline_items(self):
        return self.page.locator('.timeline .migration-item')

    def step(self, index):
        self.timeline_items().nth(index).click()

    def boundary(self, name):
        self.page.locator('.timeline').get_by_role('button', name=name, exact=True).click()

    def control(self, name):
        """Stage-bar buttons: 前一份 migration, 下一份 migration, 套用前, 套用後, 前後比較, 相關的表, 全部表."""
        return self.page.locator('.stage-bar').get_by_role('button', name=name, exact=True)

    def title(self):
        return self.page.locator('.step-title').inner_text()

    def tab(self, name):
        self.page.get_by_role('tab', name=re.compile(f'^{name}')).click()
        return self.panel(name)

    def panel(self, name):
        return self.page.locator(f'#panel-{TABS[name]}')

    def node(self, name):
        return self.page.get_by_role('button', name=f'選取或移動資料表 {name}', exact=True).first

    def view(self):
        return self.page.locator('.erd-canvas > g').evaluate_all('(es)=>es.map(e=>e.getAttribute("transform"))')

    def search(self, text, pick=None):
        """Type in the graph search box and pick the result whose text equals `pick` (table or table.column)."""
        box = self.page.get_by_placeholder('在圖中找表或欄位')
        box.fill(text)
        if pick is not None:
            results = self.page.locator('.search-results button')
            target = results.filter(has_text=re.compile(f'^(表|欄位){re.escape(pick)}$'))
            target.first.click()
        return box

    def open_data(self):
        drawer = self.page.get_by_label('匯出與完整資料', exact=True)
        if not drawer.is_visible():
            self.page.locator('.project-bar').get_by_role('button', name='匯出與完整資料', exact=True).click()
        return drawer

    def no_horizontal_overflow(self):
        return self.page.evaluate('document.documentElement.scrollWidth <= innerWidth')
