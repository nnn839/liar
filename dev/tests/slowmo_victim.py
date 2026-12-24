# 自分が最後の保菌者で、ボットの監視員に撃たれたとき（練習モード。3100 のサーバー・offline.html）
#  スローモーションになるか・締めのカメラのあとに結果画面が出るか
import asyncio, json, sys
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']
bad = 0
def ok(c, msg):
    global bad
    print(('OK  ' if c else 'NG  ') + msg)
    if not c: bad += 1
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        pg = await (await b.new_context(viewport={'width': 960, 'height': 540})).new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: m.type == 'error' and errs.append(m.text))
        await pg.goto('http://127.0.0.1:3100/offline.html'); await pg.wait_for_timeout(3000)
        await pg.evaluate("""() => { const ws = __hl.S.ws; ws.send(JSON.stringify({t:'ready', v:true})); }""")
        for i in range(80):
            ph = await pg.evaluate("(() => { const g = __hl.game(); if (g.G.phase === 'prep') { const me = [...g.players.values()].find(p => !p.bot); if (me && me.choices && !me.sym) __hl.S.ws.send(JSON.stringify({t:'pickSym', sym: me.choices[0]})); } if (g.G.phase !== 'game' && g.G.phase !== 'lobby') g.G.phaseEnd = 0; return g.G.phase; })()")
            if ph == 'game': break
            await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(1500)
        r = await pg.evaluate("""() => { const g = __hl.game(); const ps = [...g.players.values()];
          const me = ps.find(p => !p.bot);
          for (const h of ps.filter(p => p.role === 'hazmat' && p !== me)) { h.alive = false; h.char.x = -26; h.char.z = 15; }
          const ws = ps.filter(p => p.role === 'watcher');
          return { role: me.role, sym: me.sym, practice: !!g.G.practice, watchers: ws.length, myId: me.char.id }; }""")
        print(r)
        ok(r['role'] == 'hazmat' and r['watchers'] >= 1, '自分は保菌者・ボットの監視員がいる')
        # ボットの監視員を3m前に置いて、自分をいちばん怪しい相手にする（次のこまで撃つ）
        await pg.evaluate("""() => { const g = __hl.game(); const ps = [...g.players.values()];
          const me = ps.find(p => !p.bot); const w = ps.find(p => p.role === 'watcher');
          for (const o of ps.filter(p => p.role === 'watcher' && p !== w)) { o.char.x = 25; o.char.z = -15; }
          const L = __hl.L; L.x = -20; L.z = 7; me.char.x = -20; me.char.z = 7;
          for (const n of g.G.npcs) if (Math.hypot(n.x + 20, n.z - 8.5) < 6) n.x += 40;
          w.char.x = -20; w.char.z = 10; if (w.walker) { w.walker.x = -20; w.walker.z = 10; w.walker.path = []; }
          w.bullets = 3; w.shotCdUntil = 0; w.sus = new Map([[me.char.id, 100]]); w.aimId = me.char.id; w.aimAt = 0;
          window.__t0 = performance.now();
          window.__rec = []; window.__caught = null;
          const loop = () => { const S = __hl.S, W = __hl.slow, n = performance.now(), F = S.finale;
            if (F && window.__caught === null) window.__caught = F.t0 - window.__t0;
            window.__rec.push({ e: n - window.__t0, s0: W.SLOW.t0 === null ? null : W.SLOW.t0 - window.__t0, wait: W.SLOW.wait === null ? null : W.SLOW.wait - window.__t0, w: W.wclock(n) - window.__t0, p: W.SLOW.p, end: W.SLOW.end,
              f0: F ? F.t0 - window.__t0 : null, fe: F ? F.ended : null, fin: document.body.classList.contains('finale'), res: !document.getElementById('resultScreen').classList.contains('hidden'), ph: S.phase, alive: S.alive });
            if (n - window.__t0 < 13000) requestAnimationFrame(loop); };
          requestAnimationFrame(loop); }""")
        await pg.wait_for_timeout(500)
        left = await pg.evaluate("() => { const g = __hl.game(); const l = g.G.phase === 'result' ? g.G.phaseEnd - Date.now() : null; if (g.G.phase === 'result') g.G.phaseEnd = Date.now() + 1e9; return l; }")
        ok(left is not None and 13000 < left <= 15500, f'最後の保菌者が撃たれたときは、締めのカメラのぶん結果の場面が長い（残り {left}ms）')
        await pg.wait_for_timeout(1000)
        await pg.evaluate("() => { const g = __hl.game(); if (g.G.phase === 'result') g.G.phaseEnd = Date.now() + 1e9; }")
        left = 13200 - await pg.evaluate('performance.now() - window.__t0')
        if left > 0: await pg.wait_for_timeout(left)
        rec = await pg.evaluate('window.__rec')
        print('frames', len(rec))
        last = None
        for s in rec:
            key = (s['s0'] is not None, s['end'] is not None, s['fin'], s['res'], s['ph'], s['fe'], s['wait'] is not None)
            if key != last: print({k: (round(v) if isinstance(v, float) else v) for k, v in s.items()}); last = key
        f0 = next((s['f0'] for s in rec if s['f0'] is not None), None)
        ok(f0 is not None, f'撃たれて締めのカメラ（{f0}ms）')
        s0 = next((s['s0'] for s in rec if s['s0'] is not None), None)
        ok(s0 is not None, f'スローモーションが始まる（{s0}ms）')
        res = next((s['e'] for s in rec if s['res']), None)
        ok(res is not None, f'結果画面が出る（{res}ms）')
        ok(not errs, 'エラーなし ' + json.dumps(errs[:5]))
        await b.close()
    print('NG', bad) if bad else print('all ok')
    sys.exit(1 if bad else 0)
asyncio.run(main())
