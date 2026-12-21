# iPad などで「指を離した知らせ」が来なかったあとも、視点・スティックが動かせるか（オフライン版）
import asyncio, sys
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:3100/offline.html?touch'
PD = """(o) => { const c = document.getElementById(o.el || 'view') || document.querySelector('canvas');
  const t = o.on ? document.querySelector(o.on) : c;
  t.dispatchEvent(new PointerEvent(o.type, { pointerId: o.id, pointerType: 'touch', isPrimary: !!o.primary, clientX: o.x, clientY: o.y, bubbles: true, cancelable: true })); }"""
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        ctx = await b.new_context(viewport={'width': 1180, 'height': 820}, has_touch=True, is_mobile=True)
        pg = await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(URL); await pg.wait_for_timeout(3000)
        yaw = lambda: pg.evaluate("window.__hl.L.camYaw")
        ok = True
        # 1) 視点の指を置いたまま「離した」が来ない → 新しい指（ほかに指なし＝isPrimary）で視点が動くか
        await pg.evaluate(PD, {'type': 'pointerdown', 'id': 11, 'primary': True, 'x': 900, 'y': 300})
        await pg.evaluate(PD, {'type': 'pointermove', 'id': 11, 'x': 930, 'y': 300})
        y0 = await yaw()
        await pg.evaluate(PD, {'type': 'pointerdown', 'id': 12, 'primary': True, 'x': 900, 'y': 300})
        await pg.evaluate(PD, {'type': 'pointermove', 'id': 12, 'x': 980, 'y': 300})
        y1 = await yaw()
        r1 = abs(y1 - y0) > 0.1
        print('stuck finger then new finger turns camera', r1, round(y0, 3), round(y1, 3)); ok &= r1
        await pg.evaluate(PD, {'type': 'pointerup', 'id': 12, 'x': 980, 'y': 300})
        # 2) 視点の指をボタンの上で離した（canvas には届かない）→ 次の2本目の指（isPrimary でない）でも動くか
        await pg.evaluate(PD, {'type': 'pointerdown', 'id': 21, 'primary': True, 'x': 900, 'y': 300})
        await pg.evaluate(PD, {'type': 'pointerup', 'id': 21, 'x': 900, 'y': 300, 'on': '#hud'})
        await pg.evaluate(PD, {'type': 'pointerdown', 'id': 31, 'primary': True, 'x': 300, 'y': 700})   # スティックの指（置いたまま）
        y2 = await yaw()
        await pg.evaluate(PD, {'type': 'pointerdown', 'id': 22, 'primary': False, 'x': 900, 'y': 300})
        await pg.evaluate(PD, {'type': 'pointermove', 'id': 22, 'x': 980, 'y': 300})
        y3 = await yaw()
        r2 = abs(y3 - y2) > 0.1
        print('release on a button then 2nd finger turns camera', r2); ok &= r2
        # 2b) スティックの指（番号 41）の「離した」が来ないまま、2本目の指として同じ番号 41 が視点の場所にふれる
        #     （iPhone・iPad は番号を使い回す）→ 視点が回り、スティックは動かないこと
        await pg.evaluate(PD, {'type': 'pointerup', 'id': 22, 'x': 980, 'y': 300})
        await pg.evaluate(PD, {'type': 'pointerup', 'id': 31, 'x': 300, 'y': 700})
        await pg.evaluate(PD, {'type': 'pointerdown', 'id': 40, 'primary': True, 'x': 1000, 'y': 600})   # 右手の指（置いたまま）
        await pg.evaluate(PD, {'type': 'pointerdown', 'id': 41, 'primary': False, 'x': 300, 'y': 700})   # スティック
        await pg.evaluate(PD, {'type': 'pointermove', 'id': 41, 'x': 340, 'y': 660})
        await pg.evaluate(PD, {'type': 'pointerup', 'id': 40, 'x': 1000, 'y': 600})
        y4 = await yaw()
        await pg.evaluate(PD, {'type': 'pointerdown', 'id': 41, 'primary': False, 'x': 900, 'y': 300})   # 41 の「離した」は来なかった
        await pg.evaluate(PD, {'type': 'pointermove', 'id': 41, 'x': 980, 'y': 300})
        y5 = await yaw()
        knob = await pg.evaluate("() => document.getElementById('joyKnob').style.transform")
        r2b = abs(y5 - y4) > 0.1 and knob == ''
        print('reused finger number turns camera, not stick', r2b, knob); ok &= r2b
        await pg.evaluate(PD, {'type': 'pointerup', 'id': 41, 'x': 980, 'y': 300})
        # 3) アプリの切りかえ（画面が見えなくなる）で、スティックの指ももどる
        await pg.evaluate("() => window.dispatchEvent(new Event('blur'))")
        st = await pg.evaluate("() => [window.__hl.L ? 1 : 0, document.getElementById('joyKnob').style.transform]")
        r3 = st[1] == ''
        print('blur resets stick', r3, st); ok &= r3
        print('errors', errs)
        print('all ok' if ok and not errs else 'FAILED')
        await b.close()
asyncio.run(main())
