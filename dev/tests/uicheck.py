import os; os.makedirs("/tmp/liar-shots", exist_ok=True)
import asyncio, sys
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
SH = '/tmp/liar-shots/'
W, H = int(sys.argv[1]), int(sys.argv[2])
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        pg = await (await b.new_context(viewport={'width': W, 'height': H}, is_mobile=True, has_touch=True)).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:3100/offline.html'); await pg.wait_for_timeout(3000)
        await pg.screenshot(path=SH + f'ui_lobby_{W}.png')
        vis = await pg.evaluate("() => ({ lobby: !document.getElementById('lobby').classList.contains('hidden'), rec: !document.getElementById('recBtn').classList.contains('hidden'), act: getComputedStyle(document.getElementById('tbAct')).display })")
        print('lobby panel', vis)
        # 掲示板を見る
        await pg.evaluate("() => { window.__hl.freeCam = { pos: [-1.15, 2.6, 1.0], f: [0, 0.14, 0.99] }; }"); await pg.wait_for_timeout(1500)
        await pg.screenshot(path=SH + f'ui_led_{W}.png')
        await pg.evaluate("() => { window.__hl.freeCam = null; }")
        # タブレットの前へ
        await pg.evaluate("() => { const L = window.__hl.L; L.x = 6.6; L.z = 4.8; L.yaw = 0; }"); await pg.wait_for_timeout(1200)
        a = await pg.evaluate("() => [getComputedStyle(document.getElementById('tbAct')).display, document.querySelector('#tbAct small').textContent]")
        print('at tablet act', a)
        await pg.screenshot(path=SH + f'ui_tablet_{W}.png')
        await pg.click('#tbAct', force=True); await pg.wait_for_timeout(600)
        print('record open', await pg.evaluate("!document.getElementById('recScreen').classList.contains('hidden')"))
        await pg.click('#recX', force=True); await pg.wait_for_timeout(300)
        await pg.evaluate("() => { const L = window.__hl.L; L.x = -3.5; L.z = 2.0; }"); await pg.wait_for_timeout(400)
        # 試合へ（ブレイクダンス）
        await pg.click('#barReady', force=True); await pg.wait_for_timeout(5200)
        print('prep q buttons', await pg.evaluate("document.querySelectorAll('#symBox .q').length"))
        await pg.click('#reel0', force=True); await pg.click('#miniMap rect[data-b="hall"]', force=True)
        await pg.wait_for_timeout(5500)
        await pg.click('#dbgToggle', force=True); await pg.wait_for_timeout(200)
        await pg.select_option('#dbgSym', 'breakdance'); await pg.wait_for_timeout(300)
        await pg.click('#dbgToggle', force=True); await pg.wait_for_timeout(800)
        await pg.screenshot(path=SH + f'ui_game_{W}.png')
        lv = []
        for i in range(3):
            lv.append(await pg.evaluate("() => [document.querySelector('#tbLv small').textContent, document.querySelectorAll('#tbLv .lvdots i.on').length, document.querySelector('#tbRel small').textContent, !document.getElementById('lvMeter').classList.contains('hidden')]"))
            await pg.dispatch_event('#tbLv', 'pointerdown'); await pg.dispatch_event('#tbLv', 'pointerup'); await pg.wait_for_timeout(300)
        print('levels', lv)
        print('status rows', await pg.evaluate("document.querySelectorAll('#status .stRow').length"), 'act', await pg.evaluate("getComputedStyle(document.getElementById('tbAct')).display"))
        # 情報の大きさ 140%
        await pg.evaluate("() => { const e = document.getElementById('optHud'); e.value = '1.4'; e.dispatchEvent(new Event('input')); }"); await pg.wait_for_timeout(600)
        await pg.screenshot(path=SH + f'ui_hud140_{W}.png')
        r = await pg.evaluate("() => [document.getElementById('tlInfo').getBoundingClientRect().bottom, document.getElementById('status').getBoundingClientRect().top]")
        print('tl bottom / status top', r)
        await pg.evaluate("() => { const e = document.getElementById('optHud'); e.value = '1'; e.dispatchEvent(new Event('input')); }")
        # 暴発させて、真ん中の文が出ないこと
        await pg.click('#dbgToggle', force=True); await pg.click('#dbgBurst', force=True); await pg.click('#dbgToggle', force=True); await pg.wait_for_timeout(500)
        print('toasts', await pg.evaluate("document.getElementById('toast').children.length"), 'big', await pg.evaluate("document.getElementById('bigText').textContent"))
        # ボタンの位置
        rects = await pg.evaluate("() => [...document.querySelectorAll('#tbtns .tb')].map(e => { const r = e.getBoundingClientRect(); return [e.id, Math.round(r.left + r.width/2), Math.round(r.top + r.height/2), Math.round(r.width)]; })")
        print('buttons', rects)
        jr = await pg.evaluate("() => { const r = document.getElementById('joy').getBoundingClientRect(); return [Math.round(r.left + r.width/2), Math.round(r.top + r.height/2), Math.round(r.width)]; }")
        print('joy', jr)
        print('errors', errs)
        await b.close()
asyncio.run(main())
