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
        # タイトル画面：部屋モードは「コードで参加・ルーム作成・遊び方・オプション」（参加する は出ない）
        print('A title', await A.evaluate("[!document.getElementById('titleScreen').classList.contains('hidden'), ...['tCode','tCreate','tJoin','tHowto','tOpt'].map(i => !document.getElementById(i).classList.contains('hidden')), [...document.querySelectorAll('#tMenu button:not(.hidden) i')].map(e => e.textContent).join(',')]"))
        await A.click('#tCreate'); await A.wait_for_timeout(400)   # 名前がまだない → 名前の画面
        print('A name panel', await A.evaluate("!document.getElementById('namePanel').classList.contains('hidden')"))
        await A.fill('#nameInput', 'ホストA'); await A.click('#nameGo'); await A.wait_for_timeout(2500)
        code = await A.evaluate("document.getElementById('roomCode').textContent")
        print('A room code', code, 'url', A.url, 'host', await A.evaluate("window.__hl.S.host"))
        # wrong code
        await Cp.goto(BASE); await Cp.wait_for_timeout(1200)
        await Cp.click('#tCode'); await Cp.fill('#roomInput', '0000' if code != '0000' else '1111'); await Cp.click('#codeGo'); await Cp.wait_for_timeout(300)
        await Cp.fill('#nameInput', 'C'); await Cp.click('#nameGo'); await Cp.wait_for_timeout(1500)
        print('C wrong code err:', await Cp.evaluate("[!document.getElementById('codePanel').classList.contains('hidden'), document.getElementById('codeHint').textContent]"))
        # B joins by link
        await Bp.goto(BASE + '?room=' + code)
        # 3Dを描くページがいくつも同時に動くと遅いので、決まった秒数ではなく「番号入りのパネルが出るまで」待つ
        await Bp.wait_for_function("!document.getElementById('codePanel').classList.contains('hidden')", timeout=20000)
        print('B prefilled', await Bp.evaluate("[!document.getElementById('codePanel').classList.contains('hidden'), document.getElementById('roomInput').value]"))
        await Bp.tap('#codeGo'); await Bp.wait_for_timeout(300)
        await Bp.fill('#nameInput', 'ゲストB'); await Bp.tap('#nameGo'); await Bp.wait_for_timeout(2500)
        print('B host', await Bp.evaluate("window.__hl.S.host"), 'lobby players', await Bp.evaluate("window.__hl.S.lobby && window.__hl.S.lobby.players.map(p => p.name)"))
        await A.screenshot(path='/tmp/liar-shots/rooms_A.png'); await Bp.screenshot(path='/tmp/liar-shots/rooms_B.png')
        # C creates 2nd room, then a 4th page tries a 3rd room (max 2)
        await Cp.click('#codeBack'); await Cp.click('#tCreate'); await Cp.wait_for_timeout(2000)
        code2 = await Cp.evaluate("document.getElementById('roomCode').textContent")
        D = await newpage(b); await D.goto(BASE); await D.wait_for_timeout(1200)
        await D.click('#tCreate'); await D.fill('#nameInput', 'D'); await D.click('#nameGo')
        # 「いっぱい」の返事を待つ（重いときは返事が届くまで「入っています…」が出ている）
        try: await D.wait_for_function("document.getElementById('tErr').textContent.includes('いっぱい')", timeout=15000)
        except Exception: pass
        print('C code2', code2, '| D busy err:', await D.evaluate("document.getElementById('tErr').textContent"))
        # reload B: should rejoin same room
        await Bp.reload()
        try: await Bp.wait_for_function("window.__hl && window.__hl.S.welcomed && window.__hl.S.lobby", timeout=20000)
        except Exception: pass
        print('B after reload room', await Bp.evaluate("[window.location.search, window.__hl.S.welcomed, window.__hl.S.lobby && window.__hl.S.lobby.players.length]"))
        # both ready -> prep
        await A.evaluate("document.getElementById('barReady').click()"); await Bp.evaluate("document.getElementById('barReady').click()"); await A.wait_for_timeout(6000)
        print('phases', await A.evaluate("window.__hl.S.phase"), await Bp.evaluate("window.__hl.S.phase"), '| C (other room)', await Cp.evaluate("window.__hl.S.phase"))
        # B leaves via menu
        await Bp.evaluate("document.getElementById('mLeave').click()"); await Bp.wait_for_timeout(800)
        print('B left: title', await Bp.evaluate("[!document.getElementById('titleScreen').classList.contains('hidden'), location.search]"))
        for nm, pg in [('A', A), ('B', Bp), ('C', Cp), ('D', D)]: print(nm, 'errors', pg.errs)
        await b.close()
asyncio.run(main())
