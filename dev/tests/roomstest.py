import os; os.makedirs("/tmp/liar-shots", exist_ok=True)
import asyncio
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
BASE = 'http://127.0.0.1:3200/'
async def newpage(b, mobile=False):
    ctx = await b.new_context(viewport={'width': 844, 'height': 390} if mobile else {'width': 1100, 'height': 650}, is_mobile=mobile, has_touch=mobile)
    pg = await ctx.new_page()
    pg.errs = []; pg.on('pageerror', lambda e: pg.errs.append(str(e)))
    return pg
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        A = await newpage(b); Bp = await newpage(b, True); Cp = await newpage(b)
        await A.goto(BASE); await A.wait_for_timeout(1500)
        print('A name screen', await A.evaluate("[!document.getElementById('nameScreen').classList.contains('hidden'), !document.getElementById('roomBox').classList.contains('hidden'), document.getElementById('joinBtn').classList.contains('hidden')]"))
        await A.fill('#nameInput', 'ホストA'); await A.click('#createBtn'); await A.wait_for_timeout(2500)
        code = await A.evaluate("document.getElementById('roomCode').textContent")
        print('A room code', code, 'url', A.url, 'host', await A.evaluate("window.__hl.S.host"))
        # wrong code
        await Cp.goto(BASE); await Cp.wait_for_timeout(1200)
        await Cp.fill('#nameInput', 'C'); await Cp.fill('#roomInput', '0000' if code != '0000' else '1111'); await Cp.click('#enterBtn'); await Cp.wait_for_timeout(1500)
        print('C wrong code err:', await Cp.evaluate("document.getElementById('nameErr').textContent"))
        # B joins by link
        await Bp.goto(BASE + '?room=' + code); await Bp.wait_for_timeout(3000)
        print('B prefilled', await Bp.evaluate("document.getElementById('roomInput').value"))
        await Bp.fill('#nameInput', 'ゲストB'); await Bp.click('#enterBtn'); await Bp.wait_for_timeout(2500)
        print('B host', await Bp.evaluate("window.__hl.S.host"), 'lobby players', await Bp.evaluate("window.__hl.S.lobby && window.__hl.S.lobby.players.map(p => p.name)"))
        await A.screenshot(path='/tmp/liar-shots/rooms_A.png'); await Bp.screenshot(path='/tmp/liar-shots/rooms_B.png')
        # C creates 2nd room, then a 4th page tries a 3rd room (max 2)
        await Cp.click('#createBtn'); await Cp.wait_for_timeout(2000)
        code2 = await Cp.evaluate("document.getElementById('roomCode').textContent")
        D = await newpage(b); await D.goto(BASE); await D.wait_for_timeout(1200)
        await D.fill('#nameInput', 'D'); await D.click('#createBtn'); await D.wait_for_timeout(1500)
        print('C code2', code2, '| D busy err:', await D.evaluate("document.getElementById('nameErr').textContent"))
        # reload B: should rejoin same room
        await Bp.reload(); await Bp.wait_for_timeout(7000)
        print('B after reload room', await Bp.evaluate("[window.location.search, window.__hl.S.welcomed, window.__hl.S.lobby && window.__hl.S.lobby.players.length]"))
        # both ready -> prep
        await A.evaluate("document.getElementById('barReady').click()"); await Bp.evaluate("document.getElementById('barReady').click()"); await A.wait_for_timeout(6000)
        print('phases', await A.evaluate("window.__hl.S.phase"), await Bp.evaluate("window.__hl.S.phase"), '| C (other room)', await Cp.evaluate("window.__hl.S.phase"))
        # B leaves via menu
        await Bp.evaluate("document.getElementById('mLeave').click()"); await Bp.wait_for_timeout(800)
        print('B left: name screen', await Bp.evaluate("!document.getElementById('nameScreen').classList.contains('hidden')"))
        for nm, pg in [('A', A), ('B', Bp), ('C', Cp), ('D', D)]: print(nm, 'errors', pg.errs)
        await b.close()
asyncio.run(main())
