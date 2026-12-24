# 最後の保菌者が撃たれてから結果画面までを、時計を止めて1こまずつ描いて動画にする（3100 のサーバー・offline.html）
#  python3 dev/tests/finalefilm.py [出力.mp4] [幅] [高さ] [fps]
#  performance.now・Date.now・requestAnimationFrame・setInterval を入れかえて、こまごとに 1/fps 秒ずつ進める
#  （swiftshader は1こま描くのが遅いので、ふつうに録るとスローモーションも締めのカメラもとびとびになる）
import asyncio, base64, os, subprocess, sys, shutil
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required']
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp/liar-shots/finale.mp4'
W, H = (int(sys.argv[2]), int(sys.argv[3])) if len(sys.argv) > 3 else (844, 390)
FPS = int(sys.argv[4]) if len(sys.argv) > 4 else 30
SECS = float(os.environ.get('FILM_SECS', '8.5'))
FR = '/tmp/liar-film'
VC = """(() => {
  const rp = performance.now.bind(performance), rd = Date.now;
  const vc = window.__vc = { on: false, t: 0, d: 0, raf: [], ints: [] };
  performance.now = () => (vc.on ? vc.t : rp());
  Date.now = () => (vc.on ? Math.floor(vc.d) : rd());
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) => { if (vc.on) { vc.raf.push(cb); return 0; } return raf(cb); };
  const si = window.setInterval.bind(window);
  window.setInterval = (fn, ms, ...a) => { const r = { fn, ms: Math.max(1, ms || 0), next: null, a }; vc.ints.push(r); return si(() => { if (!vc.on) fn(...a); }, ms); };
  vc.start = () => { vc.t = rp(); vc.d = rd(); for (const r of vc.ints) r.next = vc.d + r.ms; vc.on = true; };
  vc.step = async (ms) => {
    vc.t += ms; vc.d += ms;
    for (const r of vc.ints) while (r.next !== null && vc.d >= r.next) { try { r.fn(...r.a); } catch (e) { console.error(e); } r.next += r.ms; }
    await new Promise((res) => setTimeout(res, 0));   // 届いた知らせ（queueMicrotask）を先に
    const cbs = vc.raf; vc.raf = [];
    for (const cb of cbs) cb(vc.t);
    return document.getElementById('view').toDataURL('image/jpeg', 0.85);
  };
})();"""
async def main():
    shutil.rmtree(FR, ignore_errors=True); os.makedirs(FR)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        ctx = await b.new_context(viewport={'width': W, 'height': H})
        await ctx.add_init_script(VC)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('http://127.0.0.1:3100/offline.html'); await pg.wait_for_timeout(3000)
        await pg.evaluate("""() => { const ws = __hl.S.ws; ws.send(JSON.stringify({t:'wantWatcher', v:true})); ws.send(JSON.stringify({t:'ready', v:true})); }""")
        for i in range(60):
            ph = await pg.evaluate("(() => { const g = __hl.game(); if (g.G.phase !== 'game' && g.G.phase !== 'lobby') g.G.phaseEnd = 0; return g.G.phase; })()")
            if ph == 'game': break
            await pg.wait_for_timeout(300)
        await pg.wait_for_timeout(2500)
        # 監視員（このページ）の3m前に最後の保菌者（ボット）。まわりの NPC はどける
        await pg.evaluate("""() => { const g = __hl.game(); const ps = [...g.players.values()];
          const hz = ps.filter(p => p.role === 'hazmat'); for (const h of hz.slice(1)) { h.alive = false; h.char.x = -26; h.char.z = 15; }
          const me = ps.find(p => !p.bot); const q = hz[0];
          me.char.x = -20; me.char.z = 6.5; __hl.L.x = -20; __hl.L.z = 6.5; __hl.L.yaw = 0; __hl.L.camYaw = 0;
          q.char.x = -20; q.char.z = 9.5; q.char.yaw = Math.PI; if (q.walker) { q.walker.x = -20; q.walker.z = 9.5; q.walker.yaw = Math.PI; q.walker.path = []; q.walker.state = 'idle'; q.walker.timer = Date.now() + 99999; }
          for (const n of g.G.npcs) if (Math.hypot(n.x + 20, n.z - 10) < 7) n.x += 40;
          me.shotCdUntil = 0; me.bullets = 3; }""")
        await pg.wait_for_timeout(1200)
        await pg.evaluate("() => __vc.start()")
        n = 0
        async def grab(k):
            nonlocal n
            for _ in range(k):
                url = await pg.evaluate(f"() => __vc.step({1000 / FPS})")
                open(f'{FR}/f{n:04d}.jpg', 'wb').write(base64.b64decode(url.split(',', 1)[1])); n += 1
        await grab(int(FPS * 0.6))
        await pg.evaluate("""() => { const g = __hl.game(); g.G.phaseEnd = Date.now() + 1e9;
          __hl.S.ws.send(JSON.stringify({ t: 'shoot', ox: -20, oy: 1.4, oz: 6.5, dx: 0, dy: -0.08, dz: 1 })); }""")
        await grab(1)
        await pg.evaluate("() => { const g = __hl.game(); if (g.G.phase === 'result') g.G.phaseEnd = Date.now() + 1e9; }")
        await grab(int(FPS * SECS))
        print('frames', n, 'errors', errs[:3])
        await b.close()
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-framerate', str(FPS), '-i', f'{FR}/f%04d.jpg', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', OUT], check=True)
    print('out', OUT)
asyncio.run(main())
