# ミュートモード：音はふつうに鳴らしたまま、聞こえた音の方向を画面のはしに出す（Hey! も）。オフライン版で試合をして確かめる
import asyncio, sys, os
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3100/offline.html'
os.makedirs('/tmp/liar-shots', exist_ok=True)
async def start_match(pg, mute):
    await pg.evaluate(f"() => {{ window.__hl.game().G.settings.mute = {'true' if mute else 'false'}; }}")
    await pg.click('#barReady', force=True)
    await pg.wait_for_function("() => window.__hl.S.phase === 'prep'", timeout=20000)
    await pg.wait_for_timeout(3800)
    await pg.click('#reel0', force=True); await pg.click('#miniMap rect[data-b="hosp"]', force=True)
    await pg.wait_for_function("() => window.__hl.S.phase === 'game'", timeout=60000)
    await pg.wait_for_timeout(800)
async def main():
    ok = True
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        pg = await (await b.new_context(viewport={'width': 1000, 'height': 560})).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(2500)
        await start_match(pg, True)
        st = await pg.evaluate("() => [window.__hl.S.muteMatch, window.__hl.muted(), document.getElementById('piMuteRow').classList.contains('hidden')]")
        print('mute match', st[0], 'sound still on', not st[1]); ok &= st[0] is True and st[1] is False   # 音は消さない
        # カメラの右・うしろに音を出す
        pos = await pg.evaluate("""() => { const { L } = window.__hl, c = window.__hl.cam(); const fl = Math.hypot(c.f[0], c.f[2]), fx = c.f[0] / fl, fz = c.f[2] / fl;
          const R = [-fz, fx]; return { right: [L.x + R[0] * 7, L.z + R[1] * 7], back: [L.x - fx * 7, L.z - fz * 7], left: [L.x - R[0] * 9, L.z - R[1] * 9] }; }""")
        await pg.evaluate("(p) => window.__hl.ev({ k: 'hey', x: p.right[0], z: p.right[1] })", pos)
        await pg.evaluate("(p) => window.__hl.ev({ k: 'snd', s: 'burp', x: p.back[0], z: p.back[1], id: 'cx1' })", pos)
        await pg.evaluate("(p) => window.__hl.ev({ k: 'snd', s: 'clap', x: p.left[0], z: p.left[1], id: 'cx2' })", pos)
        await pg.wait_for_timeout(500)
        marks = await pg.evaluate("""() => [...document.querySelectorAll('#sndMarks .sm')].map((e) => { const r = e.getBoundingClientRect(); return [e.lastChild.textContent, Math.round(r.left), Math.round(r.top), e.className, +e.style.opacity]; })""")
        print('marks', marks)
        await pg.screenshot(path='/tmp/liar-shots/mute_marks.png')
        W, H = 1000, 560
        hey = [m for m in marks if m[0] == 'Hey!']
        burp = [m for m in marks if m[0] == 'ゲェップ']
        clap = [m for m in marks if m[0] == 'パチッ']
        r1 = bool(hey) and hey[0][1] > W * 0.85 and 'hey' in hey[0][3]
        r2 = bool(burp) and burp[0][2] > H * 0.7   # 下（暴発ゲージの上）
        r3 = bool(clap) and clap[0][1] < W * 0.15
        print('Hey! on the right', r1, 'burp at the bottom', r2, 'clap on the left', r3); ok &= r1 and r2 and r3
        # 自分の音は出さない
        await pg.evaluate("() => { const { L } = window.__hl; window.__hl.ev({ k: 'snd', s: 'hiccup', x: L.x, z: L.z, id: 'me' }); }")
        await pg.wait_for_timeout(200)
        mine = await pg.evaluate("() => [...document.querySelectorAll('#sndMarks .sm b')].some((e) => e.textContent === 'ヒック')")
        print('own sound hidden', not mine); ok &= not mine
        # 監視員の出した音は Hey! だけ（銃・キックなどは出さない）
        wid = await pg.evaluate("() => { const S = window.__hl.S; for (const c of S.chars.values()) if (c.type === 'r' && c.id !== S.myId) return c.id; return null; }")
        if wid:
            await pg.evaluate("""(id) => { const S = window.__hl.S, c = S.chars.get(id);
              window.__hl.ev({ k: 'shot', ox: c.x, oy: 1.4, oz: c.z, ex: c.x + 1, ey: 1.4, ez: c.z });
              window.__hl.ev({ k: 'snd', s: 'kickSwing', x: c.x, z: c.z, id }); }""", wid)
            await pg.wait_for_timeout(250)
            wm = await pg.evaluate("() => [...document.querySelectorAll('#sndMarks .sm b')].map((e) => e.textContent)")
            rw = 'バン!' not in wm and 'ブンッ' not in wm
            print('watcher sounds hidden (except Hey!)', rw, wm); ok &= rw
        else: print('no watcher bot in this match (skip)')
        await pg.wait_for_timeout(2600)
        left = await pg.evaluate("""() => [...document.querySelectorAll('#sndMarks .sm')].map((e) => { const r = e.getBoundingClientRect(); return [e.lastChild.textContent, Math.round(r.left), Math.round(r.top)]; })""")
        # ボット（監視員の Hey! など）の新しい印はあってよい。さっき出した3つ（同じ文字・同じ場所）が消えていること
        gone = not any(l[0] == m[0] and abs(l[1] - m[1]) < 6 and abs(l[2] - m[2]) < 6 for l in left for m in marks)
        print('marks fade out', gone, left); ok &= gone
        # ミュートモードでない試合：印は出さず、音も消さない
        await pg.evaluate("() => { const g = window.__hl.game(); g.G.endsAt = Date.now() + 50; }")
        await pg.wait_for_function("() => window.__hl.S.phase === 'lobby'", timeout=40000)
        await start_match(pg, False)
        await pg.evaluate("(p) => window.__hl.ev({ k: 'hey', x: p.right[0], z: p.right[1] })", pos)
        await pg.wait_for_timeout(400)
        st2 = await pg.evaluate("() => [window.__hl.S.muteMatch, window.__hl.muted(), document.querySelectorAll('#sndMarks .sm').length]")
        r4 = st2 == [False, False, 0]
        print('normal match: no marks, sound on', r4, st2); ok &= r4
        print('errors', errs)
        print('all ok' if ok and not errs else 'FAILED')
        await b.close()
asyncio.run(main())
