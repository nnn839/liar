import os; os.makedirs("/tmp/liar-shots", exist_ok=True)
import asyncio, sys, json, math
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
SH = '/tmp/liar-shots/'
SPOTS = json.loads(sys.argv[1])
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        pg = await (await b.new_context(viewport={'width': 960, 'height': 540})).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto('http://127.0.0.1:3100/offline.html'); await pg.wait_for_timeout(2500)
        await pg.click('#barReady'); await pg.wait_for_timeout(5200)
        await pg.click('#reel0', force=True); await pg.click('#miniMap rect[data-b="hall"]', force=True)
        await pg.wait_for_timeout(5500)
        await pg.evaluate("() => { document.querySelectorAll('#hud, .hud, #touchUI').forEach(e => e.style.visibility = 'hidden'); }")
        for sp in SPOTS:
            name, e, t = sp
            f = [t[i] - e[i] for i in range(3)]; l = math.sqrt(sum(v * v for v in f)); f = [v / l for v in f]
            await pg.evaluate(f"() => {{ window.__hl.freeCam = {{ pos: {json.dumps(e)}, f: {json.dumps(f)} }}; }}")
            await pg.wait_for_timeout(1500)
            await pg.screenshot(path=SH + 'fc_' + name + '.png')
        print('errors', errs[:5])
        await b.close()
asyncio.run(main())
