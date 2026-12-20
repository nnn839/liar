import asyncio
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        ctx = await b.new_context(viewport={'width': 667, 'height': 375}, is_mobile=True, has_touch=True, user_agent=UA)
        pg = await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        pg.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
        await pg.goto('http://127.0.0.1:3200/'); await pg.wait_for_timeout(2000)
        await pg.tap('#tCreate'); await pg.wait_for_timeout(300); await pg.fill('#nameInput', 'テスター'); await pg.tap('#nameGo')
        await pg.wait_for_function("window.__hl && window.__hl.S.welcomed && document.getElementById('roomCode').textContent.length===4", timeout=20000)
        await pg.wait_for_timeout(1500)
        await pg.tap('#qrMin'); await pg.wait_for_timeout(300)
        r = await pg.evaluate("(() => { const r = document.getElementById('qrBox').getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); })()")
        print('qr expanded rect', r, 'viewport 667x375')
        await pg.screenshot(path='/tmp/pr_qr_open.png')
        await pg.tap('#qrClose'); await pg.wait_for_timeout(300)
        print('qr hidden after close', await pg.evaluate("document.getElementById('qrBox').classList.contains('hidden')"))
        await pg.tap('#menuBtn'); await pg.wait_for_timeout(300)
        print('menu invite visible', await pg.evaluate("!document.getElementById('mInvite').classList.contains('hidden')"), 'quit visible', await pg.evaluate("!document.getElementById('mQuit').classList.contains('hidden')"))
        await pg.tap('#mInvite'); await pg.wait_for_timeout(300)
        print('qr back', await pg.evaluate("!document.getElementById('qrBox').classList.contains('hidden')"))
        await pg.tap('#qrClose'); await pg.wait_for_timeout(300)
        print('ready label', await pg.evaluate("document.getElementById('barReady').textContent"))
        await pg.screenshot(path='/tmp/pr_lobby.png')
        await pg.tap('#barReady'); await pg.wait_for_timeout(800)
        st = await pg.evaluate("({ph: __hl.S.phase, pr: __hl.S.practice, role: __hl.S.role, mode: document.querySelector('#loadScreen .lsMode').textContent})")
        print('after ready', st)
        await pg.screenshot(path='/tmp/pr_load.png')
        for i in range(80):
            ph = await pg.evaluate("__hl.S.phase")
            if ph == 'game': break
            await pg.wait_for_timeout(1000)
        print('phase', ph)
        await pg.wait_for_timeout(1500)
        await pg.tap('#menuBtn'); await pg.wait_for_timeout(300)
        print('quit label', await pg.evaluate("document.getElementById('mQuit').textContent"))
        await pg.screenshot(path='/tmp/pr_menu.png')
        await pg.tap('#mQuit'); await pg.wait_for_timeout(1200)
        print('result', await pg.evaluate("({ph: __hl.S.phase, t: document.getElementById('resultTitle').textContent, s: document.getElementById('resultSub').textContent})"))
        await pg.screenshot(path='/tmp/pr_result.png')
        print('errors', errs[:4])
        await b.close()
asyncio.run(main())
