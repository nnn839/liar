import os; os.makedirs("/tmp/liar-shots", exist_ok=True)
import asyncio, sys
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
URL = 'http://127.0.0.1:3100/offline.html?post'
SH = '/tmp/liar-shots/'
W, H = int(sys.argv[1]), int(sys.argv[2])
logs = []
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        ctx = await b.new_context(viewport={'width': W, 'height': H}, is_mobile=True, has_touch=True, device_scale_factor=2)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: logs.append(('pageerror', str(e))))
        pg.on('console', lambda m: logs.append((m.type, m.text)) if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(3000)
        await pg.screenshot(path=SH+f'90_{H}_lobby.png')
        await pg.click('#barReady'); await pg.wait_for_timeout(5200)
        await pg.click('#reel1', force=True); await pg.click('#miniMap rect[data-b="hosp"]', force=True)
        await pg.wait_for_function("() => window.__hl.S.phase === 'game'", timeout=30000)
        await pg.wait_for_timeout(2500)
        await pg.click('#dbgToggle'); await pg.wait_for_timeout(200)
        await pg.check('#dbgGod'); await pg.wait_for_timeout(200)
        for i, sym in enumerate(['breakdance', 'fart', 'drunk']):
            await pg.select_option('#dbgSym', sym); await pg.wait_for_timeout(500)
            await pg.click('#dbgToggle'); await pg.wait_for_timeout(300)
            if sym == 'drunk':
                print('before', await pg.evaluate("() => [window.__hl.S.me.g, window.__hl.S.me.relCd]"))
                await pg.dispatch_event('#tbRel', 'pointerdown', {'pointerId': 5}); await pg.wait_for_timeout(150)
                await pg.dispatch_event('#tbRel', 'pointerup', {'pointerId': 5}); await pg.wait_for_timeout(700)
                print('tap label', (await pg.inner_text('#tbRel')).replace('\n','/'), 'after', await pg.evaluate("() => [window.__hl.S.me.g, window.__hl.S.me.relCd]"))
            if sym == 'breakdance':
                bb = await pg.eval_on_selector('#tbRel', "e => { const r = e.getBoundingClientRect(); return [r.left + r.width/2, r.top + r.height/2]; }")
                await pg.dispatch_event('#tbLv', 'pointerdown', {'pointerId': 9}); await pg.dispatch_event('#tbLv', 'pointerup', {'pointerId': 9}); await pg.wait_for_timeout(200)
                await pg.dispatch_event('#tbLv', 'pointerdown', {'pointerId': 9}); await pg.dispatch_event('#tbLv', 'pointerup', {'pointerId': 9}); await pg.wait_for_timeout(200)
                print('level btn x2', await pg.evaluate("() => [window.__hl.L.selLv, document.querySelector('#tbLv small').textContent, document.querySelector('#tbRel small').textContent, document.querySelector('#lvMeter .on')?.innerText]"))
                await pg.dispatch_event('#tbLv', 'pointerdown', {'pointerId': 9}); await pg.dispatch_event('#tbLv', 'pointerup', {'pointerId': 9}); await pg.dispatch_event('#tbLv', 'pointerdown', {'pointerId': 9}); await pg.dispatch_event('#tbLv', 'pointerup', {'pointerId': 9}); await pg.dispatch_event('#tbLv', 'pointerdown', {'pointerId': 9}); await pg.dispatch_event('#tbLv', 'pointerup', {'pointerId': 9})
                print('meter rect', await pg.evaluate("() => { const e = document.getElementById('lvMeter'); const m = e.getBoundingClientRect(); return [e.classList.contains('hidden'), Math.round(m.left), Math.round(m.top), Math.round(m.width), Math.round(m.height)]; }"))
                print('meter overlaps buttons', await pg.evaluate("() => { const m = document.getElementById('lvMeter').getBoundingClientRect(); return [...document.querySelectorAll('#tbtns .tb')].filter(b => { const q = b.getBoundingClientRect(); return q.width && !(q.right <= m.left || q.left >= m.right || q.bottom <= m.top || q.top >= m.bottom); }).map(b => b.id || b.textContent.trim()); }"))
                await pg.screenshot(path=SH+f'9{i+1}_{H}_meter.png', timeout=60000)
                await pg.dispatch_event('#tbRel', 'pointerdown', {'pointerId': 6, 'clientX': bb[0], 'clientY': bb[1]}); await pg.wait_for_timeout(700)
                print('release at selected level', await pg.evaluate("() => [window.__hl.L.relHold, window.__hl.L.relLv]"))
                await pg.dispatch_event('#tbLv', 'pointerdown', {'pointerId': 9}); await pg.dispatch_event('#tbLv', 'pointerup', {'pointerId': 9}); await pg.wait_for_timeout(200)
                print('level btn during release (must not change)', await pg.evaluate("() => [window.__hl.L.selLv, window.__hl.L.relLv, document.getElementById('tbLv').className]"))
                await pg.screenshot(path=SH+f'9{i+1}_{H}_slide.png')
                print('hold on', await pg.evaluate("() => [window.__hl.L.relHold, document.getElementById('tbRel').className]"))
                await pg.dispatch_event('#tbRel', 'pointerup', {'pointerId': 6}); await pg.wait_for_timeout(200)
                print('hold off', await pg.evaluate("() => window.__hl.L.relHold"))
            if sym == 'fart':
                await pg.dispatch_event('#tbEnd', 'pointerdown', {'pointerId': 7}); await pg.wait_for_timeout(800)
                print('endure held', await pg.evaluate("() => [window.__hl.S.me.end, document.getElementById('tbEnd').innerText.replace(/\\n/g,'/')]"))
                await pg.dispatch_event('#tbEnd', 'pointerup', {'pointerId': 7}); await pg.wait_for_timeout(400)
                print('endure released', await pg.evaluate("() => [window.__hl.S.me.end, Math.round(window.__hl.S.me.endCd/1000), document.getElementById('tbEnd').innerText.replace(/\\n/g,'/')]"))
                await pg.dispatch_event('#tbRel', 'pointerdown', {'pointerId': 8}); await pg.wait_for_timeout(1200)
                await pg.screenshot(path=SH+f'9{i+1}_{H}_fart_hold.png')
                await pg.dispatch_event('#tbRel', 'pointerup', {'pointerId': 8}); await pg.wait_for_timeout(300)
                print('fart after', (await pg.inner_text('#tbRel')).replace('\n','/'))
            btns = await pg.evaluate("() => [...document.querySelectorAll('#tbtns .tb')].map(b => b.innerText.replace(/\\n/g,'/'))")
            print(sym, btns)
            await pg.screenshot(path=SH+f'9{i+1}_{H}_{sym}.png')
            await pg.click('#dbgToggle'); await pg.wait_for_timeout(200)
        # 重なりチェック
        ov = await pg.evaluate("""() => {
          const els = [...document.querySelectorAll('#tbtns .tb, #joy, #status, #tlInfo, #menuBtn, #recBtn, #dbgBox > button, #clockBox')].filter(e => e.offsetParent !== null || e.id === 'joy');
          const r = els.map(e => [e.id || e.className || e.innerText.slice(0,6), e.getBoundingClientRect()]);
          const out = [];
          for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) {
            const a = r[i][1], b = r[j][1];
            if (a.width && b.width && a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(r[i][0] + ' x ' + r[j][0]);
          }
          return out;
        }""")
        print('overlaps', ov)
        print('errors', logs)
        await b.close()
asyncio.run(main())
