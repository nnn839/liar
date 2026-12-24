# ショップの画面（オフライン版）：ロビーのお店で「行動」→ 開く・種類を切りかえる・買う（つく）・はずす・引きつぎコード。
#  買った帽子がスナップショットに出る（自分のキャラの lk）・読みこみ直しても財布が残る。スクショは /tmp/liar-shots/shop_*.png
import asyncio, os, sys
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
W, H = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (844, 390)
async def main():
    ok = True
    def fail(m):
        nonlocal ok; ok = False; print('NG', m)
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        ctx = await b.new_context(viewport={'width': W, 'height': H})
        pg = await ctx.new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        url = f'http://127.0.0.1:{os.environ.get("GPORT", "3100")}/offline.html'
        await pg.goto(url); await pg.wait_for_timeout(3000)
        # ポイントをもらう（テスト）
        await pg.evaluate("() => { const g = window.__hl.game(); const me = [...g.players.values()].find((q) => !q.bot); me.wallet.p = 5000; window.__hl.send({ t: 'equip', slot: 'title', id: null }); }")
        await pg.wait_for_timeout(300)
        if await pg.evaluate("window.__hl.S.wallet.p") != 5000: fail('ポイントが届かない')
        # お店の前へ → 行動
        await pg.evaluate("async () => { const m = await import('/shared.js'); const L = window.__hl.L; L.x = m.LOBBY_SHOP.ax; L.z = m.LOBBY_SHOP.az; L.yaw = -Math.PI / 2; }")
        await pg.wait_for_timeout(500)
        a = await pg.evaluate("JSON.stringify(window.__hl.act())")
        if 'shop' not in a: fail('お店の前で行動がショップにならない ' + a)
        await pg.keyboard.press('KeyE'); await pg.wait_for_timeout(500)
        if await pg.evaluate("document.getElementById('shopPanel').classList.contains('hidden')"): fail('ショップが開かない')
        await pg.wait_for_timeout(800)
        await pg.screenshot(path='/tmp/liar-shots/shop_title.png')
        # 称号を買う
        await pg.click('#shopList .shopItem:nth-child(10) .siBtn'); await pg.wait_for_timeout(400)
        w = await pg.evaluate("window.__hl.S.wallet")
        if 't10' not in w['o'] or w['e'].get('title') != 't10' or w['p'] != 3800: fail('称号を買えない ' + str(w))
        # 種類ごとに買う
        tabs = await pg.evaluate("[...document.querySelectorAll('#shopTabs button')].map((b) => b.dataset.c).join(',')")
        if tabs != 'title,la,wa,ws': fail('種類のタブ ' + tabs)
        for cat, idx, iid in [('la', 6, 'la6'), ('wa', 5, 'wa5'), ('ws', 5, 'ws5')]:
            await pg.click(f'#shopTabs button[data-c="{cat}"]'); await pg.wait_for_timeout(1200)
            await pg.screenshot(path=f'/tmp/liar-shots/shop_{cat}.png')
            await pg.click(f'#shopList .shopItem:nth-child({idx}) .siBtn'); await pg.wait_for_timeout(400)
            w = await pg.evaluate("window.__hl.S.wallet")
            if iid not in w['o']: fail('買えない ' + iid)
        # 銃：弾の色の印・弾の説明・絵を押すと音（エラーにならない）
        fxn = await pg.evaluate("document.querySelectorAll('#shopList .siFx').length")
        subs = await pg.evaluate("[...document.querySelectorAll('#shopList .siTxt b i')].map((e) => e.textContent).join('/')")
        if fxn != 10 or 'ほのおの弾' not in subs or 'やみの弾' not in subs: fail('銃の弾の色・説明 ' + str(fxn) + ' ' + subs)
        await pg.click('#shopList .shopItem:nth-child(1) .siPrev'); await pg.wait_for_timeout(400)
        await pg.screenshot(path='/tmp/liar-shots/shop_ws2.png')
        if (await pg.evaluate("window.__hl.S.wallet.e.ws")) != 'ws5': fail('銃がつかない')
        # はずす・つける
        await pg.click('#shopTabs button[data-c="la"]'); await pg.wait_for_timeout(600)
        imgs = await pg.evaluate("[...document.querySelectorAll('#shopList img')].filter((i) => i.naturalWidth > 0).length")
        if imgs < 12: fail('帽子の絵が出ない ' + str(imgs))
        await pg.click('#shopList .shopItem:nth-child(6) .siBtn'); await pg.wait_for_timeout(400)
        if (await pg.evaluate("window.__hl.S.wallet.e.la")): fail('はずせない')
        await pg.click('#shopList .shopItem:nth-child(6) .siBtn'); await pg.wait_for_timeout(600)
        if (await pg.evaluate("window.__hl.S.wallet.e.la")) != 'la6': fail('つけられない')
        # 足りない物：ボタンが押せない
        dis = await pg.evaluate("[...document.querySelectorAll('#shopList .siBtn')].filter((b) => b.disabled).length")
        print('wallet', await pg.evaluate("JSON.stringify(window.__hl.S.wallet.e)"), 'pt', await pg.evaluate("window.__hl.S.wallet.p"), 'disabled', dis)
        # 引きつぎコード
        await pg.click('#shopCode'); await pg.wait_for_timeout(400)
        code = await pg.evaluate("document.getElementById('wcodeOut').value")
        if len(code) < 40 or '.' not in code: fail('コードが出ない')
        await pg.fill('#wcodeIn', 'abc.def'); await pg.click('#wcodeLoad'); await pg.wait_for_timeout(400)
        hint = await pg.evaluate("document.getElementById('wcodeHint').textContent")
        if 'ちがいます' not in hint: fail('まちがったコードの知らせ ' + hint)
        await pg.screenshot(path='/tmp/liar-shots/shop_code.png')
        await pg.click('#wcodeBack'); await pg.click('#shopClose'); await pg.wait_for_timeout(800)
        lk = await pg.evaluate("(window.__hl.S.chars.get(window.__hl.S.myId) || {}).lk")
        if lk != 'la6': fail('ロビーのスナップショットに帽子が出ない ' + str(lk))
        # 自分を横から見る
        await pg.evaluate("() => { const L = window.__hl.L; L.x = 0; L.z = 1; L.yaw = 0; L.camYaw = Math.PI - 0.5; L.camPitch = 0.12; }")
        await pg.wait_for_timeout(1200)
        await pg.screenshot(path='/tmp/liar-shots/shop_crown.png')
        tags = await pg.evaluate("[...document.querySelectorAll('#nameTags .nTag .ti')].map((e) => e.style.display === 'none' ? '' : e.textContent)")
        if 'THE LIAR' not in tags: fail('頭の上に称号が出ない ' + str(tags))
        ti = await pg.evaluate("(window.__hl.S.lobby.players.find((q) => q.cid === window.__hl.S.myId) || {}).ti")
        if ti != 't10': fail('ロビーの一覧に称号がない ' + str(ti))
        stored = await pg.evaluate("localStorage.getItem('liar_wallet_off')")
        if not stored: fail('端末に保存されていない')
        if await pg.evaluate("localStorage.getItem('liar_wallet')"): fail('オフラインで本物の保存場所を書きかえた')
        # 読みこみ直し：財布が残る
        await pg.reload(); await pg.wait_for_timeout(3500)
        w2 = await pg.evaluate("window.__hl.S.wallet")
        if 'la6' not in w2['o'] or w2['e'].get('title') != 't10': fail('読みこみ直すと財布が消える ' + str(w2))
        print('errors', errs)
        if errs: ok = False
        print('all ok' if ok else 'NG')
        await b.close()
asyncio.run(main())
