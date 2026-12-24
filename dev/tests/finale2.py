import asyncio, json, time
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        pg = await (await b.new_context(viewport={'width': 960, 'height': 540})).new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await pg.goto('http://127.0.0.1:3100/offline.html'); await pg.wait_for_timeout(3000)
        await pg.evaluate("""() => { const ws = __hl.S.ws; ws.send(JSON.stringify({t:'wantWatcher', v:true})); ws.send(JSON.stringify({t:'ready', v:true})); }""")
        for i in range(60):
            ph = await pg.evaluate("(() => { const g = __hl.game(); if (g.G.phase !== 'game' && g.G.phase !== 'lobby') g.G.phaseEnd = 0; return g.G.phase; })()")
            if ph == 'game': break
            await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(1500)
        info = await pg.evaluate("""() => { const g = __hl.game(); const me = [...g.players.values()].find(p => !p.bot);
          return { role: me.role, hz: [...g.players.values()].filter(p => p.role === 'hazmat').map(p => p.name) }; }""")
        print('roles', info)
        await pg.evaluate("""() => { const g = __hl.game(); const ps = [...g.players.values()];
          const hz = ps.filter(p => p.role === 'hazmat'); hz[0].alive = false; hz[0].char.x = -26; hz[0].char.z = 15; }""")
        r = await pg.evaluate("""() => { const g = __hl.game(); const ps = [...g.players.values()];
          const me = ps.find(p => !p.bot); const q = ps.filter(p => p.role === 'hazmat' && p.alive)[0];
          me.char.x = -20; me.char.z = 7; __hl.L.x = -20; __hl.L.z = 7;
          q.char.x = -20; q.char.z = 10; if (q.walker) { q.walker.x = -20; q.walker.z = 10; q.walker.path = []; q.walker.state = 'idle'; q.walker.timer = performance.now() + 99999; }
          for (const n of g.G.npcs) if (Math.hypot(n.x + 20, n.z - 9) < 5) n.x += 40;
          me.shotCdUntil = 0; me.bullets = 3;
          __hl.S.ws.send(JSON.stringify({ t: 'shoot', ox: -20, oy: 1.4, oz: 7, dx: 0, dy: -0.12, dz: 1 }));
          return { shot: q.name, alive: q.alive, phase: g.G.phase }; }""")
        print('shot', r)
        await pg.evaluate("() => { __hl.game().G.phaseEnd = performance.now() + 1e9; __hl.game().G.phaseEnd = Date.now() + 1e9; }")
        await pg.wait_for_timeout(1800)
        for i, X in enumerate([200, 300, 400, 500, 650, 900, 1500, 2400, 2800, 3700]):
            await pg.evaluate(f"""() => {{ const S = __hl.S; S.finale.t0 = performance.now(); __hl.finT = {X}; document.body.classList.add('finale'); document.getElementById('resultScreen').classList.add('hidden'); }}""")
            await pg.wait_for_timeout(900)
            await pg.screenshot(path=f'/tmp/fin_{i}.png')
            print(X, await pg.evaluate("(() => { const c = __hl.cam(); return {pos: c.pos.map(v => +v.toFixed(2)), d: +(c.d||0).toFixed(2), fov: c.fov, ph: __hl.S.phase}; })()"))
        print('errors', errs[:5])
        await b.close()
asyncio.run(main())
