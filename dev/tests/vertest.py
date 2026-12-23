# ゲームの版（server.mjs の APP_VER・main.js の onVer）：ゲームを更新した（サーバーを新しい版で立ち上げ直した）とき、
#  前の版の画面を開いたままの人は、読み込み直して新しい版になる（1回だけ。タイトルの下に「ゲームが新しくなりました」）。
#  同じ版のサーバーにつなぎ直したときは読み込み直さない。部屋番号モードを 3250 で自分で立ち上げる（LIAR_VER_SALT で版だけ変える）
import asyncio, os, subprocess, time
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..')
PORT = 3250
def start(salt):
    env = dict(os.environ, PORT=str(PORT), LIAR_VER_SALT=salt)
    pr = subprocess.Popen(['node', 'server.mjs', '--rooms'], cwd=ROOT, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.5); return pr
async def main():
    ok = True
    def fail(m):
        nonlocal ok; ok = False; print('NG', m)
    srv = start('a')
    try:
        async with async_playwright() as p:
            b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
            pg = await (await b.new_context(viewport={'width': 844, 'height': 390})).new_page()
            errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
            loads = []; pg.on('load', lambda: loads.append(time.time()))
            await pg.goto(f'http://127.0.0.1:{PORT}/'); await pg.wait_for_timeout(2500)
            await pg.evaluate("() => { __hl.S.name = 'テスト'; }")
            await pg.click('#tCreate'); await pg.wait_for_function("() => __hl.S.welcomed && !document.body.classList.contains('titleOn')", timeout=20000)
            v0 = await pg.evaluate("__hl.S.ver")
            if not v0: fail('はじめの版がない')
            # 同じ版のサーバーに立ち上げ直す → 読み込み直さない（部屋は消えているので、タイトルに戻る）
            srv.terminate(); srv.wait(); srv = start('a')
            await pg.wait_for_timeout(4500)
            if len(loads) != 1: fail('同じ版なのに読み込み直した')
            # もう一度部屋を作って、新しい版で立ち上げ直す → 1回だけ読み込み直す
            await pg.evaluate("() => { __hl.S.name = 'テスト'; }")
            await pg.evaluate("() => document.getElementById('tCreate').click()"); await pg.wait_for_function("() => __hl.S.welcomed && !document.body.classList.contains('titleOn')", timeout=20000)
            srv.terminate(); srv.wait(); srv = start('b')
            await pg.wait_for_timeout(6000)
            print('loads', len(loads))
            if len(loads) != 2: fail('新しい版なのに読み込み直さない（または何度も）')
            v1 = await pg.evaluate("__hl.S.ver")
            if not v1 or v1 == v0: fail('読み込み直したあとの版 ' + str(v1))
            note = await pg.evaluate("[document.body.classList.contains('titleOn'), document.getElementById('tErr').textContent]")
            print('title', note)
            if not note[0] or ('新しく' not in note[1] and '部屋' not in note[1]): fail('タイトルに戻って知らせが出ない')
            await pg.wait_for_timeout(2500)
            if len(loads) != 2: fail('何度も読み込み直す')
            print('errors', errs)
            if errs: ok = False
            await b.close()
    finally:
        srv.terminate()
    print('all ok' if ok else 'NG')
asyncio.run(main())
