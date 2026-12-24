# 最後の保菌者が撃たれたときのスローモーション（約2秒）と、大きな音の方をちらっと見る動き（3100 のサーバー・offline.html）
#  スロー：撃たれて飛びはじめる所から、スローの進み1.5秒は 0.15倍の速さ → 0.7秒で元の速さ（進みは1こま最大70ミリ秒）。締めのカメラ・結果画面は、そのぶん遅れて出る
#  ちらっと見る：音を出した本人・監視員・遠くの人はしない。半分くらいの人だけ。首は音の方へ少しだけ（0.5ラジアンまで）
import asyncio, json, math, sys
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
        await pg.goto('http://127.0.0.1:3100/offline.html'); await pg.wait_for_timeout(3000)
        await pg.evaluate("""() => { const ws = __hl.S.ws; ws.send(JSON.stringify({t:'wantWatcher', v:true})); ws.send(JSON.stringify({t:'ready', v:true})); }""")
        for i in range(60):
            ph = await pg.evaluate("(() => { const g = __hl.game(); if (g.G.phase !== 'game' && g.G.phase !== 'lobby') g.G.phaseEnd = 0; return g.G.phase; })()")
            if ph == 'game': break
            await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(1500)
        # ---- ちらっと見る ----
        r = await pg.evaluate("""() => { const S = __hl.S, G = __hl.glance; G.GLANCE.clear();
          const list = [...S.chars.values()];
          // まわりに人が多い NPC を音の場所に
          // 人の多い所から順に8か所で音を出して、見た人の数を合わせる（少ない数だと、たまたま多い・少ないことがある）
          const srcs = list.filter((c) => c.type !== 'r').map((c) => [c, list.filter((o) => Math.hypot(o.x - c.x, o.z - c.z) < 9).length]).sort((a, b) => b[1] - a[1]).slice(0, 8).map((a) => a[0]);
          let cand = 0, n = 0, bad = [];
          for (const src of srcs) {
            G.GLANCE.clear();
            const sx = src.x + 0.2, sz = src.z, t = performance.now();
            G.glanceAt(sx, sz, 9, t);
            for (const c of list) {
              const d = Math.hypot(c.x - sx, c.z - sz), g = G.GLANCE.get(c.id);
              const can = c.id !== S.myId && c.type !== 'r' && d >= 0.9 && d <= 9;
              if (can) cand++;
              if (g) n++;
              if (g && !can) bad.push([c.id, c.type, +d.toFixed(2)]);
              if (g && (g.t0 - t < 300 || g.t0 - t > 1400)) bad.push(['delay', g.t0 - t]);
            }
          }
          G.GLANCE.clear();
          // 首の向き：体は +z（yaw 0）、音は +x → head[0] がプラス（skel.js：頭の前 = 体の向き + head[0]）。0.5 まで
          const P = { head: [0, 0, 0], chest: [0, 0, 0] }, fake = { id: 'zz', x: 0, z: 0, yaw: 0, anim: 'idle' };
          G.GLANCE.set('zz', { x: 5, z: 0, t0: 0, hold: 1000, k: 0.5 });
          G.glancePose(P, fake, 800);
          const P2 = { head: [0, 0, 0], chest: [0, 0, 0] };
          G.GLANCE.set('zz', { x: -1, z: 4, t0: 0, hold: 1000, k: 0.5 });
          G.glancePose(P2, fake, 800);
          const P3 = { head: [0, 0, 0], chest: [0, 0, 0] }, fake3 = { ...fake, anim: 'ragdoll' };
          G.GLANCE.set('zz', { x: 5, z: 0, t0: 0, hold: 1000, k: 0.5 });
          G.glancePose(P3, fake3, 800);
          G.GLANCE.delete('zz');
          return { cand, n, bad, h1: P.head[0], h2: P2.head[0], h3: P3.head[0] }; }""")
        print('glance', {k: v for k, v in r.items()})
        ok(r['cand'] >= 20, f"音のまわりの人（8か所の合計） {r['cand']}人")
        ok(0.35 <= r['n'] / max(1, r['cand']) <= 0.75, f"見るのは半分くらい {r['n']}/{r['cand']}")
        ok(not r['bad'], '本人・監視員・遠くの人は見ない／0.35〜1.4秒遅れて ' + json.dumps(r['bad']))
        ok(abs(r['h1'] - 0.5) < 1e-6, f"右の音へ首を少しだけ（0.5まで） {r['h1']:.3f}")
        ok(-0.2 < r['h2'] < -0.05, f"左前の音へ少しだけ {r['h2']:.3f}")
        ok(r['h3'] == 0, '倒れている人は見ない')
        # ---- スローモーション ----
        await pg.evaluate("""() => { const g = __hl.game(); const ps = [...g.players.values()];
          const hz = ps.filter(p => p.role === 'hazmat'); for (const h of hz.slice(1)) { h.alive = false; h.char.x = -26; h.char.z = 15; } }""")
        r = await pg.evaluate("""() => { const g = __hl.game(); const ps = [...g.players.values()];
          const me = ps.find(p => !p.bot); const q = ps.filter(p => p.role === 'hazmat' && p.alive)[0];
          me.char.x = -20; me.char.z = 7; __hl.L.x = -20; __hl.L.z = 7;
          q.char.x = -20; q.char.z = 10; if (q.walker) { q.walker.x = -20; q.walker.z = 10; q.walker.path = []; q.walker.state = 'idle'; q.walker.timer = performance.now() + 99999; }
          for (const n of g.G.npcs) if (Math.hypot(n.x + 20, n.z - 9) < 5) n.x += 40;
          me.shotCdUntil = 0; me.bullets = 3;
          window.__t0 = performance.now();
          __hl.S.ws.send(JSON.stringify({ t: 'shoot', ox: -20, oy: 1.4, oz: 7, dx: 0, dy: -0.12, dz: 1 }));
          return { shot: q.name, id: q.char.id, alive: q.alive, phase: g.G.phase }; }""")
        print('shot', r)
        ok(not r['alive'] and r['phase'] == 'result', '最後の保菌者が撃たれて試合が終わる')
        await pg.evaluate("() => { __hl.game().G.phaseEnd = Date.now() + 1e9; }")
        # ページの中で毎フレーム記録する（swiftshader は遅いので、外から聞くと間があきすぎる）
        await pg.evaluate("""() => { window.__rec = []; window.__finEnd = null;
          const mo = new MutationObserver(() => { if (!document.body.classList.contains('finale') && window.__finEnd === null && __hl.S.finale) window.__finEnd = performance.now() - window.__t0; });
          mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });
          const loop = () => { const S = __hl.S, W = __hl.slow, n = performance.now(), F = S.finale, ch = F ? S.chars.get(F.id) : null;
            window.__rec.push({ e: n - window.__t0, s0: W.SLOW.t0 === null ? null : W.SLOW.t0 - window.__t0, w: W.SLOW.t0 === null ? null : W.wclock(n) - W.SLOW.t0, p: W.SLOW.p, end: W.SLOW.end, lag: W.SLOW.lag,
              f0: F ? F.t0 - window.__t0 : null, fin: document.body.classList.contains('finale'), res: !document.getElementById('resultScreen').classList.contains('hidden'), anim: ch ? ch.anim : null, at: ch ? ch.animT : null, ft: ch && ch.flyT !== undefined ? ch.flyT : null, px: ch ? ch.x : null, pz: ch ? ch.z : null, q: __hl.net.NET.q.length, dl: Math.round(__hl.net.NET.delay), qts: __hl.net.NET.q.length ? Math.round(__hl.net.NET.q[0].ts - (W.wclock(n) - __hl.net.NET.offS - __hl.net.NET.delay)) : null });
            if (n - window.__t0 < 14000) requestAnimationFrame(loop); };
          requestAnimationFrame(loop); }""")
        left = 14200 - await pg.evaluate('performance.now() - window.__t0')
        if left > 0: await pg.wait_for_timeout(left)
        samples = await pg.evaluate('window.__rec')
        print('frames', len(samples))
        for s in samples[::max(1, len(samples) // 12)]: print({k: (round(v, 3) if isinstance(v, float) else v) for k, v in s.items()})
        SK, SA = await pg.evaluate('[__hl.slow.SLOW.k, __hl.slow.SLOW.a]')
        s0 = next((s['s0'] for s in samples if s['s0'] is not None), None)
        f0 = next((s['f0'] for s in samples if s['f0'] is not None), None)
        ok(s0 is not None and f0 is not None and 0 <= s0 - f0 <= 760, f'スローは撃たれてすぐ始まる（締めのカメラの {(s0 or 0) - (f0 or 0):.0f}ms あと。0.7秒までに必ず）')
        d0 = next((s for s in samples if s['ft'] is not None), None)   # 画面の体が飛びはじめた時（finaleFly）
        i0 = next((i for i, s in enumerate(samples) if s['s0'] is not None), None)
        i1 = next((i for i, s in enumerate(samples) if s['ft'] is not None), None)
        ok(i0 is not None and i1 is not None and i0 == i1, f'スローは画面の体が飛びはじめたこまで始まる（記録の {i0} こめ・{i1} こめ）')
        # スローの進み（p）が 1000 までは 0.3 倍：こまごとに 世界の進み ≒ 0.3 × スローの進み、撃たれた体の動きも同じだけ進む
        sl = [s for s in samples if s['s0'] is not None and s['end'] is None]
        pairs = [(a, b) for a, b in zip(sl, sl[1:]) if b['p'] <= SA and b['p'] > a['p'] and a['ft'] is not None and b['ft'] is not None]
        ok(len(pairs) >= 3 and all(abs((b['w'] - a['w']) - SK * (b['p'] - a['p'])) < 25 for a, b in pairs), f'はじめは {SK}倍の速さ ' + json.dumps([[round(b['p'] - a['p']), round(b['w'] - a['w'])] for a, b in pairs[:5]]))
        ok(all(abs((b['ft'] - a['ft']) * 1000 - (b['w'] - a['w'])) < 3 for a, b in pairs), '撃たれた体の動きも同じだけゆっくり（描く時刻がゆれない） ' + json.dumps([[round(b['w'] - a['w'], 1), round((b['ft'] - a['ft']) * 1000, 1)] for a, b in pairs[:5]]))
        ok(all(b['p'] - a['p'] <= 70.5 for a, b in zip(sl, sl[1:])), '重いこまがあっても、スローの進みは1こま70ミリ秒まで（ゆっくりの所がとばない）')
        # なめらかさ：飛んでいる間（ft 0.02〜0.55秒）、吹っ飛びの時刻1秒あたりに進む距離は、こまごとに少しずつ減るだけ（急に変わらない・とばない）
        fl = [s for s in sl if s['ft'] is not None and 0.02 < s['ft'] < 0.55]
        sp = [(math.hypot(b['px'] - a['px'], b['pz'] - a['pz']) / (b['ft'] - a['ft'])) for a, b in zip(fl, fl[1:]) if b['ft'] - a['ft'] > 0.002]
        jumps = [round(y / x, 3) for x, y in zip(sp, sp[1:]) if x > 1e-4 and not (0.75 < y / x < 1.03)]
        ok(len(sp) >= 4 and not jumps, f'スローの間、吹っ飛ぶ体の速さがなめらかに変わる（{len(sp)}こま。急に変わった所 {jumps[:5]}）')
        sm = await pg.evaluate("""() => { const N = __hl.net; const b = []; for (let i = 0; i < 12; i++) { const a = i * 0.15; b.push([1000 + i * 50, Math.cos(a) * 1, 0, Math.sin(a) * 1, 0]); }
          let worst = 0, prev = null, pv = null;
          for (let rs = 1060; rs < 1480; rs += 3) { const p = N.sampleBufSmooth(b, rs); if (prev) { const v = [(p[1] - prev[1]) / 3, (p[3] - prev[3]) / 3]; if (pv) worst = Math.max(worst, Math.hypot(v[0] - pv[0], v[1] - pv[1])); pv = v; } prev = p; }
          let worstL = 0; prev = null; pv = null;
          for (let rs = 1060; rs < 1480; rs += 3) { const p = N.sampleBuf(b, rs); if (prev) { const v = [(p[1] - prev[1]) / 3, (p[3] - prev[3]) / 3]; if (pv) worstL = Math.max(worstL, Math.hypot(v[0] - pv[0], v[1] - pv[1])); pv = v; } prev = p; }
          return { worst, worstL }; }""")
        ok(sm['worst'] < sm['worstL'] * 0.25, f"曲がって歩く人も、スローの間は速さ・向きがなめらか（速さの変わり方 {sm['worst']:.5f}、直線でつなぐと {sm['worstL']:.5f}）")
        late = [s for s in samples if s['end'] is not None and s['e'] - (s['end'] - 0) > -1e9]
        lag = late[-1]['lag'] if late else None
        ok(lag is not None and lag > 700, f'スローが終わったあとは元の速さ（遅れ {lag}ms のまま）')
        fin_end = await pg.evaluate('window.__finEnd')
        want = (f0 or 0) + 3900 + (lag or 0)
        ok(fin_end is not None and want - 100 < fin_end < want + 600, f'締めのカメラはスローのぶん長く（{fin_end}ms で結果画面。目安 {want:.0f}ms）')
        ok(any(s['res'] for s in samples if s['e'] > (fin_end or 1e9)), '結果画面が出る')
        # 次の試合・ロビーでは元にもどる
        await pg.evaluate("() => { __hl.game().G.phaseEnd = 0; }")
        await pg.wait_for_timeout(1500)
        r = await pg.evaluate("() => ({ ph: __hl.S.phase, s0: __hl.slow.SLOW.t0 })")
        ok(r['ph'] == 'lobby' and r['s0'] is None, 'ロビーで元の速さにもどる ' + json.dumps(r))
        ok(not errs, 'エラーなし ' + json.dumps(errs[:3]))
        await b.close()
    print('NG', bad) if bad else print('all ok')
    sys.exit(1 if bad else 0)
asyncio.run(main())
