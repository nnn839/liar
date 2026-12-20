import os; os.makedirs("/tmp/liar-shots", exist_ok=True)
import asyncio, time
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
URL = 'http://127.0.0.1:3100/offline.html'
SH = '/tmp/liar-shots/'
logs = []
async def st(pg):
    return await pg.evaluate("() => { const {S} = window.__hl; return {phase:S.phase, role:S.role, sym:S.sym, me:S.me, chars:S.chars.size, lobby: S.lobby && S.lobby.players.map(p=>p.name+(p.bot?'(bot)':''))} }")
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        ctx = await b.new_context(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True, device_scale_factor=1.5)
        pg = await ctx.new_page()
        pg.on('pageerror', lambda e: logs.append(('pageerror', str(e))))
        pg.on('console', lambda m: logs.append((m.type, m.text)) if m.type == 'error' else None)
        await pg.goto(URL); await pg.wait_for_timeout(2500)
        print('lobby', await st(pg))
        await pg.screenshot(path=SH+'50_off_lobby.png')
        await pg.evaluate("() => { const L = window.__hl.L; L.x = -3.5; L.z = 4.6; }"); await pg.wait_for_timeout(500)
        await pg.keyboard.press('KeyE'); await pg.wait_for_timeout(500)
        # マッチ設定：ボット 2→3、時間 4分→1分30秒（自動でカスタム）→ OK で決定
        await pg.click('.stp[data-k="bots"] button[data-d="1"]')
        for _ in range(5): await pg.click('.stp[data-k="time"] button[data-d="-1"]')
        print('draft', await pg.evaluate("[document.querySelector('#setPresetTabs .on').dataset.v, document.getElementById('setTimeV').textContent, document.getElementById('setBotsV').textContent, document.getElementById('setMode').textContent]"))
        await pg.click('#setOk'); await pg.wait_for_timeout(400)
        print('lobby2', (await st(pg))['lobby'], await pg.evaluate("JSON.stringify(window.__hl.S.lobby.settings)"))
        await pg.click('#barReady'); await pg.wait_for_timeout(5200)
        s = await st(pg); print('prep', s['phase'], s['role'])
        await pg.click('#reel0', force=True); await pg.click('#miniMap rect[data-b="hosp"]', force=True)
        await pg.wait_for_timeout(4000)
        s = await st(pg); print('game', s['phase'], s['role'], s['sym'], 'chars', s['chars'])
        await pg.screenshot(path=SH+'51_off_game.png')
        await pg.click('#dbgToggle'); await pg.wait_for_timeout(200)
        await pg.select_option('#dbgSym', 'breakdance'); await pg.wait_for_timeout(400)
        print('sym now', (await st(pg))['sym'])
        await pg.screenshot(path=SH+'52_off_dbg.png')
        await pg.click('#dbgBurst'); await pg.wait_for_timeout(3200)
        await pg.screenshot(path=SH+'53_off_burst.png')
        print('burst me', (await st(pg))['me'].get('burst'))
        t0=time.time()
        while time.time()-t0 < 120:
            s = await st(pg)
            if s['phase'] in ('result','lobby') : break
            await pg.wait_for_timeout(1500)
        print('end', s['phase'], await pg.evaluate("() => JSON.stringify(window.__hl.S.result)"))
        # 監視員でもう一回
        await pg.wait_for_function("() => window.__hl.S.phase === 'lobby'", timeout=30000)
        await pg.click('#barWatcher'); await pg.wait_for_timeout(300)
        await pg.click('#barReady'); await pg.wait_for_timeout(5200)
        await pg.click('#miniMap rect[data-b="party"]', force=True); await pg.wait_for_timeout(4500)
        s = await st(pg); print('as watcher', s['phase'], s['role'])
        await pg.screenshot(path=SH+'54_off_watcher.png')
        # ポートレート
        pctx = await b.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        pp = await pctx.new_page(); await pp.goto(URL); await pp.wait_for_timeout(1500)
        await pp.click('#rotateSkip'); await pp.wait_for_timeout(800)
        await pp.screenshot(path=SH+'55_off_portrait.png')
        print('errors', logs)
        await b.close()
asyncio.run(main())
