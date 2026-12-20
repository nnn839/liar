import asyncio, sys, json
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
o = json.loads(sys.argv[1]); out = sys.argv[2]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        pg = await (await b.new_context(viewport={'width': 1024, 'height': 1024}, device_scale_factor=1)).new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.goto('http://127.0.0.1:3300/dev/tests/icon.html'); await pg.wait_for_function('window.ready', timeout=10000)
        await pg.evaluate("document.fonts.ready")
        for k,v in o.get('css',{}).items(): await pg.evaluate(f"document.documentElement.style.setProperty('{k}','{v}')")
        for bg,suf in (([0,0,0],'_k'),([1,1,1],'_w')):
            o['bg']=bg; await pg.evaluate(f"window.draw({json.dumps(o)})"); await pg.wait_for_timeout(150)
            await pg.locator('canvas').screenshot(path=out+suf+'.png')
        print('errors', errs)
        await b.close()
asyncio.run(main())
