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
                fragments = page.evaluate('''() => {
                    const ids = Array.from(document.querySelectorAll('[id]'), node => node.id);
                    const targets = Array.from(document.querySelectorAll('a[href^="#"]'), a => a.hash.slice(1));
                    return [...new Set(targets)].filter(id => ids.filter(found => found === id).length !== 1);
                }''')
                assert not fragments, (width, path, fragments)
        print('PASS: six pages at mobile/desktop widths; fragment links and no overflow')

        page.goto(base + '/')
        page.get_by_role('link', name='探索物理导图').click()
        assert page.url.endswith('/physics-map.html')
        catalog = json.loads(page.locator('#map-data').text_content())
        assert page.locator('#map-catalog .map-area:visible').count() == len(catalog['zones'])
        assert page.locator('#map-viewport').is_hidden()
        page.locator('#map-expand-catalog').click()
        assert page.locator('#map-catalog .map-node').count() == len(catalog['nodes'])
        assert page.locator('#map-viewport').is_hidden()
        page.locator('#map-expand-catalog').click()
        page.locator('#map-catalog [data-zone="light"]').click()
        assert page.locator('#map-catalog .map-node').count() == len(catalog['zones']['light']['nodes'])
        page.locator('#map-catalog [data-select="light-wavelength"]').click()
        assert page.locator('#map-selected-title').inner_text() == '光的波长'
        assert page.locator('#map-viewport').is_visible()
        page.go_back()
        page.locator('#map-catalog [data-zone="light"]').wait_for()
        assert page.url.endswith('/physics-map.html')

        page.locator('#map-query').fill('傅里叶变换')
        assert page.locator('#map-results button').first.get_attribute('data-select') == 'fourier-transform'
        page.locator('#map-query').fill('L=r×p')
        page.locator('#map-results [data-select="angular-momentum"]').click()
        assert page.url.endswith('#concept-angular-momentum')
        assert page.locator('#map-selected-title').inner_text() == '角动量'
        assert page.locator('#map-inspector .map-formula math annotation').text_content() == r'\mathbf L=\mathbf r\times\mathbf p'
        assert page.locator('#map-world [data-select="angular-momentum"] math').count() == 1
        assert '叉积' in page.locator('#map-inspector .map-explanation').inner_text()
        page.locator('[data-mode="trace"]').click()
        assert page.locator('#map-world [data-select="vector-axioms"]').count() == 1
        assert page.locator('#map-world [data-select="real-completeness"]').count() == 0
        page.locator('#map-depth').select_option('all')
        assert page.locator('#map-world [data-select="real-completeness"]').count() == 1
        page.locator('[data-mode="all"]').click()
        assert page.locator('#map-catalog .map-area:visible').count() == len(catalog['zones'])
        page.locator('#map-zone').select_option('solid')
        assert page.locator('#map-catalog .map-node').count() == len(catalog['zones']['solid']['nodes'])
        page.locator('#map-all-zones').click()
        assert page.locator('#map-catalog [data-zone="solid"]').is_visible()
        page.locator('#map-catalog [data-zone="solid"]').click()
        page.locator('#map-catalog [data-select="energy-band"]').click()
        assert page.locator('#map-selected-title').inner_text() == '能带色散'
        page.evaluate('() => new Promise(done => requestAnimationFrame(done))')
        scale = int(page.locator('#map-scale').inner_text().rstrip('%'))
        page.locator('#map-in').click()
        page.wait_for_function('(scale) => parseInt(document.querySelector("#map-scale").value) > scale', arg=scale)
        transform = page.locator('#map-world').evaluate('element => element.style.transform')
        page.locator('#map-viewport').press('ArrowRight')
        page.wait_for_function('(previous) => document.querySelector("#map-world").style.transform !== previous', arg=transform)
        page.go_back()
        assert page.url.endswith('#concept-angular-momentum')
        assert page.locator('#map-selected-title').inner_text() == '角动量'
        page.set_viewport_size({'width': 390, 'height': 844})
        page.goto(base + '/physics-map.html#concept-wavefunction')
        assert page.locator('#map-selected-title').inner_text() == '波函数'
        page.locator('[data-mode="trace"]').click()
        page.locator('#map-depth').select_option('2')
        assert page.locator('#map-world [data-select="hilbert-state"]').count() == 1
        assert not page.evaluate('document.documentElement.scrollWidth > innerWidth')
        page.set_viewport_size({'width': 1440, 'height': 900})
        page.goto(base + '/physics-map.html#topic-solid-state-physics')
        assert '能带' in page.locator('#map-selected-title').inner_text()
        page.locator('[data-mode="trace"]').click()
        page.locator('#map-depth').select_option('all')
        assert page.locator('#map-world [data-select="crystal-translation"]').count() == 1
        assert page.locator('#map-world [data-select="group-axioms"]').count() == 1
        plain_map = browser.new_context(java_script_enabled=False, reduced_motion='reduce')
        fallback = plain_map.new_page()
        fallback.goto(base + '/physics-map.html')
        fallback.locator('#index-light > summary').click()
        assert fallback.locator('#concept-double-slit .map-formula math').count() == 2
        assert fallback.locator('#concept-double-slit .concept-proof math').count() >= 1
        fallback.locator('#concept-double-slit summary').click()
        assert fallback.locator('#concept-double-slit a[href="#concept-fringe-phase"]').is_visible()
        plain_map.close()
        print('PASS: map atlas, zone navigation, formula search, trace depth, zoom, pan, history and no-JS reading')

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
