# ネットの試合で、最後の保菌者を撃ったときにスローモーションになるか（3100 のサーバー・1部屋モード。立ち上げ直してから）
#  保菌者はテスト用のクライアント（hzclient.mjs）。このページは監視員になって、その人のそばへ行って撃つ。
#  毎フレーム記録して：撃たれた体が倒れはじめた所でスローが始まり、はじめ（スローの進み1秒）は動きの時刻も 0.3倍の速さで進むか
import asyncio, json, os, subprocess, sys, time
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
PORT = os.environ.get('GPORT', '3100')
OUT = '/tmp/hzclient.json'
bad = 0
def ok(c, msg):
    global bad
    print(('OK  ' if c else 'NG  ') + msg)
    if not c: bad += 1
def hz():
    try: return json.load(open(OUT))
    except Exception: return {}
async def main():
    if os.path.exists(OUT): os.remove(OUT)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        ctx = await b.new_context(viewport={'width': 960, 'height': 540})
        await ctx.add_init_script("try { localStorage.setItem('hl_name', 'カメラ'); sessionStorage.setItem('liar_play', '1'); } catch (e) {}")
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(f'http://127.0.0.1:{PORT}/'); await pg.wait_for_timeout(2500)
        await pg.evaluate("() => { __hl.S.ws.send(JSON.stringify({ t: 'wantWatcher', v: true })); }")
        hzp = subprocess.Popen(['node', 'dev/tests/hzclient.mjs', f'ws://127.0.0.1:{PORT}/ws?guest=1', OUT, '90'])
        await pg.wait_for_timeout(1500)
        await pg.evaluate("() => { __hl.S.ws.send(JSON.stringify({ t: 'ready', v: true })); }")
        for i in range(120):
            ph = await pg.evaluate("__hl.S.phase")
            if ph == 'prep': await pg.evaluate("() => __hl.S.ws.send(JSON.stringify({ t: 'pickBlock', block: 'back' }))")
            if ph == 'game': break
            await pg.wait_for_timeout(300)
        ok(await pg.evaluate("__hl.S.role") == 'watcher' and hz().get('role') == 'hazmat', '監視員（このページ）と保菌者（テスト用クライアント）')
        await pg.wait_for_timeout(1500)
        h = hz()
        # 保菌者のそば（2.5m）へ少しずつ動く（サーバーへは自分の場所が毎フレーム送られる）
        for i in range(60):
            d = await pg.evaluate(f"""() => {{ const L = __hl.L, tx = {h['x']} + 2.5, tz = {h['z']};
              const dx = tx - L.x, dz = tz - L.z, d = Math.hypot(dx, dz); const s = Math.min(1.2, d); if (d > 0.01) {{ L.x += dx / d * s; L.z += dz / d * s; }} return d; }}""")
            await pg.wait_for_timeout(120)
            if d < 0.05: break
        await pg.wait_for_timeout(600)
        # 毎フレーム記録
        await pg.evaluate(f"""() => {{ window.__rec = []; window.__t0 = performance.now(); const id = {json.dumps(h['id'])};
          const loop = () => {{ const S = __hl.S, W = __hl.slow, n = performance.now(), ch = S.chars.get(id);
            window.__rec.push({{ e: n - window.__t0, s0: W.SLOW.t0 === null ? null : W.SLOW.t0 - window.__t0, w: W.SLOW.t0 === null ? null : W.wclock(n) - W.SLOW.t0, p: W.SLOW.p, end: W.SLOW.end,
              f0: S.finale ? S.finale.t0 - window.__t0 : null, anim: ch ? ch.anim : null, at: ch ? ch.animT : null, ph: S.phase, fin: document.body.classList.contains('finale') }});
            if (n - window.__t0 < 6500) requestAnimationFrame(loop); }};
          requestAnimationFrame(loop);
          const L = __hl.L; __hl.S.ws.send(JSON.stringify({{ t: 'shoot', ox: L.x, oy: 1.4, oz: L.z, dx: -1, dy: -0.1, dz: 0 }})); }}""")
        await pg.wait_for_timeout(6800)
        rec = await pg.evaluate('window.__rec')
        hzp.kill()
        for s in rec[::max(1, len(rec) // 14)]: print({k: (round(v) if isinstance(v, float) and k != 'at' else (round(v, 3) if isinstance(v, float) else v)) for k, v in s.items()})
        SK, SA = await pg.evaluate('[__hl.slow.SLOW.k, __hl.slow.SLOW.a]')
        f0 = next((s['f0'] for s in rec if s['f0'] is not None), None)
        ok(f0 is not None, '最後の保菌者が撃たれて締めのカメラになる')
        d0 = next((s for s in rec if s['anim'] == 'down'), None)
        ok(d0 is not None and d0['s0'] is not None and abs(d0['e'] - d0['s0']) < 60, 'スローは撃たれた体が倒れはじめた時に始まる ' + json.dumps(d0))
        sl = [s for s in rec if s['s0'] is not None and s['end'] is None]
        pairs = [(a, b) for a, b in zip(sl, sl[1:]) if b['p'] <= SA and b['p'] > a['p'] and a['anim'] == 'down' and b['anim'] == 'down']
        ok(len(pairs) >= 3 and all(abs((b['w'] - a['w']) - SK * (b['p'] - a['p'])) < 25 for a, b in pairs), f'はじめは {SK}倍の速さ ' + json.dumps([[round(b['p'] - a['p']), round(b['w'] - a['w'])] for a, b in pairs[:5]]))
        ok(all(abs((b['at'] - a['at']) * 1000 - (b['w'] - a['w'])) < 25 for a, b in pairs), '撃たれた体の動きもゆっくり ' + json.dumps([[round(b['w'] - a['w']), round((b['at'] - a['at']) * 1000)] for a, b in pairs[:5]]))
        ok(not errs, 'エラーなし ' + json.dumps(errs[:3]))
        await b.close()
    print('NG', bad) if bad else print('all ok')
    sys.exit(1 if bad else 0)
asyncio.run(main())
