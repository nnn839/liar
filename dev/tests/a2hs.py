import asyncio, json
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        for (W,H,tag,standalone) in [(844,390,'land',False),(390,844,'port',False),(667,297,'small',False),(844,390,'standalone',True)]:
            ctx = await b.new_context(viewport={'width': W, 'height': H}, is_mobile=True, has_touch=True, user_agent=UA)
            if standalone: await ctx.add_init_script("Object.defineProperty(navigator,'standalone',{get:()=>true})")
            pg = await ctx.new_page(); errs=[]
            pg.on('pageerror', lambda e: errs.append(str(e)))
            pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
            await pg.goto('http://127.0.0.1:3200/'); await pg.wait_for_timeout(2500)
            vis = await pg.evaluate("!document.getElementById('a2hsBtn').classList.contains('hidden')")
            rot = await pg.evaluate("getComputedStyle(document.getElementById('rotate')).display!=='none'")
            if vis and not rot:
                await pg.tap('#a2hsBtn'); await pg.wait_for_timeout(300)
            # タイトル画面の左の列（ロゴ・メニュー・ホーム画面に追加）が画面からはみ出していないか
            info = await pg.evaluate("""() => { const c = document.getElementById('tMain'); const r = c.getBoundingClientRect(); const h = document.getElementById('a2hsHelp');
              return {card:[Math.round(r.top),Math.round(r.bottom)], viewH: innerHeight, help: !h.classList.contains('hidden'), helpText: h.textContent.slice(0,30), body: document.body.className}; }""")
            await pg.screenshot(path=f'/tmp/a2hs_{tag}.png')
            print(tag, 'btn', vis, 'rotate', rot, info, 'errs', errs[:3])
            await ctx.close()
        # マニフェストのチェック（Chrome）
        ctx = await b.new_context(); pg = await ctx.new_page()
        await pg.goto('http://127.0.0.1:3200/'); await pg.wait_for_timeout(1500)
        cdp = await ctx.new_cdp_session(pg)
        m = await cdp.send('Page.getAppManifest')
        print('manifest errors', m.get('errors'), 'url', m.get('url'))
        try:
            ii = await cdp.send('Page.getInstallabilityErrors'); print('install', ii)
        except Exception as e: print('install?', e)
        await b.close()
asyncio.run(main())
