"""Functional checks using installed Python Playwright and system Chromium.
Run from repository root: python3 tests/browser.py
"""
import functools
import http.server
import json
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
KEY = 'illudew-life-physics-v1'

class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
threading.Thread(target=server.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{server.server_port}'

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path='/usr/bin/chromium', headless=True)
        context = browser.new_context(accept_downloads=True)
        page = context.new_page()
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        for width in [390, 1440]:
            page.set_viewport_size({'width': width, 'height': 900})
            for path in ['/', '/learn.html', '/journal.html', '/resources.html', '/blueprint.html', '/physics-map.html']:
                response = page.goto(base + path, wait_until='networkidle')
                assert response.status == 200, path
                assert not page.evaluate('document.documentElement.scrollWidth > innerWidth'), (width, path)
                for href in set(page.locator('a[href^="#"]').evaluate_all('(nodes) => nodes.map(n => n.getAttribute("href"))')):
                    assert page.locator(href).count() == 1, href
        print('PASS: six pages at mobile/desktop widths; fragment links and no overflow')

        page.goto(base + '/')
        page.get_by_role('link', name='探索物理导图').click()
        assert page.url.endswith('/physics-map.html')
        page.locator('#map-query').fill('傅里叶')
        assert page.locator('#topic-signals').is_visible()
        assert not page.locator('#topic-newtonian-mechanics').is_visible()
        page.locator('#map-group-filter').select_option('quantum')
        assert page.locator('#map-empty').is_visible()
        page.locator('#map-clear').click()
        assert page.locator('[data-topic]:visible').count() == 80
        page.locator('#topic-quantum-mechanics [data-select]').click()
        assert page.locator('#map-selected-title').inner_text() == '量子力学'
        page.locator('#map-relation-filter').select_option('prerequisite')
        assert page.locator('#map-network .map-kind:not(.prerequisite)').count() == 0
        page.locator('#map-network [data-select="linear-algebra"]').click()
        assert page.locator('#map-selected-title').inner_text() == '线性代数'
        page.locator('#map-query').fill('无匹配主题')
        page.locator('.map-network-center a').click()
        assert page.url.endswith('#topic-linear-algebra')
        assert page.locator('#topic-linear-algebra').is_visible()
        plain_map = browser.new_context(java_script_enabled=False, reduced_motion='reduce')
        fallback = plain_map.new_page()
        fallback.goto(base + '/physics-map.html#topic-oscillations')
        fallback.locator('#topic-oscillations summary').click()
        assert fallback.locator('#topic-oscillations a[href="#topic-quantum-optics"]').is_visible()
        plain_map.close()
        print('PASS: map home entry, search, filters, relationship traversal, deep links and no-JS reading')

        page.goto(base + '/learn.html', wait_until='networkidle')
        assert '9.809277602' in page.locator('#fit-summary').inner_text()
        assert page.locator('#fit-table tr').count() == 7
        page.locator('[name=cycle][value=half]').check()
        page.locator('[name=ratio][value=four]').check()
        page.locator('#diagnostic button').click()
        assert '完整往返' in page.locator('#diagnostic-result').inner_text()
        page.locator('#length').focus()
        page.locator('#length').press('Home')
        for _ in range(16):
            page.locator('#length').press('ArrowRight')
        assert '2.006' in page.locator('#period').inner_text()
        page.locator('#animate').click()
        assert page.locator('#animate').get_attribute('aria-pressed') == 'true'
        page.locator('#animate').click()
        assert page.locator('#animate').get_attribute('aria-pressed') == 'false'
        page.locator('#csv').fill('invalid')
        page.locator('#fit').click()
        assert '表头' in page.locator('#fit-status').inner_text()
        assert page.locator('#fit-results').is_hidden()
        page.once('dialog', lambda dialog: dialog.accept())
        page.locator('#reset-data').click()
        page.wait_for_function('document.querySelector("#fit-summary").textContent.includes("9.809277602") && !document.querySelector("#fit-results").hidden')
        print('PASS: diagnostic feedback, model controls, numerical fit and malformed-input recovery')

        page.locator('#observe [data-complete]').click()
        assert '请先' in page.locator('#observe [data-save]').inner_text()
        for step in ['observe', 'model', 'derive', 'evidence', 'transfer', 'reflect']:
            page.locator(f'#note-{step}').fill(f'{step}：我能解释条件，并用新情境检验。')
            page.locator(f'#{step} [data-complete]').click()
        page.reload(wait_until='networkidle')
        assert '我能解释' in page.locator('#note-reflect').input_value()
        assert '已自评完成' in page.locator('#reflect [data-state]').inner_text()
        page.goto(base + '/')
        assert '6 / 6' in page.locator('#resume-status').inner_text()
        assert page.locator('#resume-link').get_attribute('href') == 'journal.html'
        page.goto(base + '/journal.html')
        page.locator('#schedule-observe').select_option('3')
        assert page.locator('#review-list .review-row').count() == 6
        page.locator('#entry-title').fill('<img src=x onerror=alert(1)>')
        page.locator('#entry-body').fill('我改变了预测，但合成数据不能替代真实实验。')
        page.locator('#entry-form button').click()
        assert page.locator('#entries article').count() == 1
        assert page.locator('#entries img').count() == 0
        page.locator('#entries button.secondary').click()
        page.locator('#entry-title').fill('我的第一个问题')
        page.locator('#entry-form button').click()
        assert page.locator('#entries article').count() == 1
        with page.expect_download() as download:
            page.locator('#export-json').click()
        backup = json.loads(Path(download.value.path()).read_text())
        assert len(backup['lessons']) == 6 and backup['entries'][0]['title'] == '我的第一个问题'
        page.once('dialog', lambda dialog: dialog.dismiss())
        page.locator('#clear-data').click()
        assert page.locator('#entries article').count() == 1
        page.once('dialog', lambda dialog: dialog.accept())
        page.locator('#clear-data').click()
        assert page.locator('#entries article').count() == 0
        page.once('dialog', lambda dialog: dialog.accept())
        page.locator('#import-file').set_input_files({'name': 'backup.json', 'mimeType': 'application/json', 'buffer': json.dumps(backup).encode()})
        page.wait_for_function('document.querySelector("#data-status").textContent === "备份已恢复。"')
        assert page.locator('#entries article').count() == 1
        page.locator('#import-file').set_input_files({'name':'bad.json','mimeType':'application/json','buffer':b'{bad'})
        page.wait_for_function('document.querySelector("#data-status").textContent.startsWith("未导入")')
        assert page.locator('#entries article').count() == 1
        print('PASS: six-step persistence, review scheduling, safe rendering/editing, export/import and delete confirmation')

        page.goto(base + '/resources.html')
        page.locator('#resource-category').select_option('planned')
        assert page.locator('#resource-list article:visible').count() == 2
        page.locator('#resource-query').fill('不存在的关键词')
        assert page.locator('#resource-empty').is_visible()
        page.locator('#resource-query').fill('')
        page.locator('#resource-category').select_option('research')
        assert page.locator('#resource-list article:visible').count() == 2
        print('PASS: resource search, category filter, empty state and reset')

        blocked = browser.new_context()
        blocked.add_init_script("Storage.prototype.setItem=function(){throw new Error('storage denied')}")
        blocked_page = blocked.new_page()
        blocked_page.goto(base + '/learn.html')
        blocked_page.locator('#note-observe').fill('不能丢失的笔记')
        assert blocked_page.locator('#storage-warning').is_visible()
        assert '未保存' in blocked_page.locator('#observe [data-save]').inner_text()
        assert blocked_page.locator('#note-observe').input_value() == '不能丢失的笔记'
        blocked.close()
        plain = browser.new_context(java_script_enabled=False)
        plain_page = plain.new_page()
        plain_page.goto(base + '/learn.html')
        assert plain_page.locator('#derive').is_visible()
        plain_page.locator('#derive details').first.locator('summary').click()
        assert plain_page.locator('#derive details').first.get_attribute('open') is not None
        plain_page.goto(base + '/resources.html')
        assert plain_page.locator('.resource:visible').count() == 10
        plain.close()
        assert not errors, errors
        page.goto(base + '/')
        page.screenshot(path='/tmp/life-physics-home.png', full_page=True)
        print('PASS: storage failure preserves input, no-JS content readable, no browser page errors')
        browser.close()
finally:
    server.shutdown()
