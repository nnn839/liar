import asyncio, sys, json
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
jobs = json.loads(sys.argv[1])
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        W, H = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (900, 500)
        pg = await (await b.new_context(viewport={'width': W, 'height': H})).new_page()
        errs=[]; pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.goto('http://127.0.0.1:3300/dev/tests/pose.html'); await pg.wait_for_function('window.ready', timeout=10000)
        for j in jobs:
            await pg.evaluate(f"window.shot({json.dumps({'a': j['a'], 'type': j.get('type','y'), 'gs': j.get('gs',0), 'sway': j.get('sway',0), 'id': j.get('id',''), 'over': j.get('over'), 'traj': j.get('traj'), 'vz': j.get('vz'), 'lk': j.get('lk', '')})}, {json.dumps(j['t'])}, {json.dumps(j.get('view','front'))})")
            await pg.screenshot(path=j['out'])
        print('errors', errs)
        await b.close()
asyncio.run(main())
