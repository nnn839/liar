# 拍手が他の人に連動しない（2026-12-23。ユーザー：「他の人が押すと自分も拍手」）。オフライン版（3100）で確かめる：
#  ・ボットの保菌者だけが拍手しているあいだ、自分のキャラの腕は動かない（自分の姿勢の状態 L.ps を、ほかの人が使わない）
#  ・ボットの腕は、ボット自身の状態（ch.ps）で拍手の形になる
#  前は「キャラがコピーなら自分」と見ていて、拍手している人（拍手の時刻を足すためにコピーする）の姿勢を自分の L.ps でまぜていた
import asyncio, os, sys
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
URL = f'http://127.0.0.1:{os.environ.get("GPORT", "3100")}/offline.html'
async def main():
    ok = True
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        pg = await (await b.new_context(viewport={'width': 400, 'height': 225})).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(2500)
        await pg.evaluate("() => { __hl.S.ws.send(JSON.stringify({ t: 'ready', v: true })); }")
        for i in range(80):
            ph = await pg.evaluate("(() => { const g = __hl.game(); if (!['game', 'lobby', 'result'].includes(g.G.phase)) g.G.phaseEnd = 0; return g.G.phase; })()")
            if ph == 'game': break
            await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(1200)
        bid = await pg.evaluate("""() => { const g = __hl.game(), ps = [...g.players.values()];
          const me = ps.find((q) => !q.bot), bot = ps.find((q) => q.bot && q.role === 'hazmat');
          if (!bot || me.role !== 'hazmat') return null;
          me.sym = 'clap'; __hl.S.sym = 'clap'; bot.sym = 'clap';
          for (const q of ps) q.gauge = 10;
          // ボットを自分の前に（止めておく）
          bot.char.x = me.char.x + 1.2; bot.char.z = me.char.z + 1.6;
          if (bot.walker) { bot.walker.x = bot.char.x; bot.walker.z = bot.char.z; bot.walker.path = []; bot.walker.state = 'idle'; bot.walker.timer = Date.now() + 1e9; }
          return bot.char.id; }""")
        if not bid:
            print('NG 練習の役がちがう'); print('NG'); await b.close(); return
        # フレームごとに：自分の腕（L.ps）・ボットの腕（ch.ps）・ボットの動き
        await pg.evaluate("""(bid) => { window.__rec = []; const S = __hl.S;
          const loop = () => { const ch = S.chars.get(bid), me = __hl.L.ps;
            window.__rec.push([ch ? ch.anim : '', me && me.cur && me.cur.ra ? me.cur.ra[0] : null, me && me.cur && me.cur.la ? me.cur.la[0] : null,
              ch && ch.ps && ch.ps.cur && ch.ps.cur.ra ? ch.ps.cur.ra[0] : null]);
            if (window.__rec.length < 5000) requestAnimationFrame(loop); };
          requestAnimationFrame(loop); }""", bid)
        for i in range(14):
            await pg.evaluate("""() => { const g = __hl.game(); const q = [...g.players.values()].find((q) => q.bot && q.role === 'hazmat');
              q.gauge = 60; q.relCdUntil = 0; q.clapStreak = true; q.relTarget = 0; q.relThreshold = 0; }""")
            await pg.wait_for_timeout(250)
        await pg.wait_for_timeout(500)
        rec = await pg.evaluate("window.__rec")
        clapF = [r for r in rec if 'clap' in r[0]]
        mine = [abs(v) for r in clapF for v in (r[1], r[2]) if v is not None]
        bot = [r[3] for r in clapF if r[3] is not None]
        print('frames', len(rec), 'bot clapping frames', len(clapF), 'my arm max %.2f' % (max(mine) if mine else -1), 'bot arm max %.2f' % (max(bot) if bot else -1))
        if len(clapF) < 3: ok = False; print('NG ボットが拍手しない')
        if not mine or max(mine) > 0.15: ok = False; print('NG ほかの人の拍手で、自分の腕が動いた')
        if len(bot) < len(clapF) or max(bot) < 0.15: ok = False; print('NG ボットの腕が、ボット自身の状態で拍手の形にならない')
        print('errors', errs)
        if errs: ok = False
        print('all ok' if ok else 'NG')
        await b.close()
asyncio.run(main())
