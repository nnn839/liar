import asyncio
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        ctx = await b.new_context(viewport={'width': 844, 'height': 390}, is_mobile=True, has_touch=True, user_agent=UA)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:3100/'); await pg.wait_for_timeout(2500)
        st = lambda: pg.evaluate("async () => (await import('./audio.js')).audioState()")
        print('before', await st())
        # ゲスチャーなしで作られた場合（自動で入り直したとき）
        await pg.evaluate("async () => (await import('./audio.js')).initAudio()")
        print('created without gesture', await st())
        await pg.touchscreen.tap(400, 200); await pg.wait_for_timeout(500)
        print('after tap', await st())
        # 裏に回って止まった場合
        await pg.evaluate("async () => { /* simulate */ }")
        print('errors', errs[:3])
        await b.close()
asyncio.run(main())
