# ほかの人の動きのなめらかさ（main.js の netFrame・sampleBuf）：届く間かくがばらついても、描く場所が一定の速さで動くか。
#  ページの時計を止め、秒速2mで動く人のスナップショット（50ミリ秒ごと）を、0〜90ミリ秒ばらばらに遅らせて渡し、
#  1こま（16.7ミリ秒）ごとの描く場所の速さを測る。前のやり方（いちばん新しい場所を追いかける）とくらべる
import asyncio, os, random, statistics
from playwright.async_api import async_playwright
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=ARGS, headless=True)
        pg = await (await b.new_context(viewport={'width': 480, 'height': 270})).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto(f'http://127.0.0.1:{os.environ.get("GPORT","3100")}/offline.html'); await pg.wait_for_timeout(2500)
        random.seed(3)
        arr = []   # [届く時刻, ts, x]
        for i in range(120):
            ts = 1_000_000 + i * 50
            arr.append([ts + 40 + random.random() * 90, ts, 2.0 * i * 0.05])
        arr.sort()
        res = await pg.evaluate("""(arr) => {
          const N = window.__hl.net; const S = window.__hl.S;
          N.NET.off = null; N.NET.q.length = 0; N.NET.buf.clear();
          let clock = 0; const real = performance.now.bind(performance); performance.now = () => clock;
          const out = [], old = []; let ox = null, j = 0;
          for (let f = 0; f < 330; f++) {
            clock = 1_000_000 + f * 16.7;
            let last = null;
            while (j < arr.length && arr[j][0] <= clock) { const [_, ts, x] = arr[j++]; N.onSnapMsg({ t: 'snap', ts, ph: 'lobby', c: [['zz', 'y', x, 0, 0, 0, 'walk', 0, 1, 0, 0]] }); last = x; }
            // 前のやり方：届いたいちばん新しい場所へ、1秒に12の速さで追いかける
            if (last !== null) old.tx = last;
            if (old.tx !== undefined) { if (ox === null) ox = old.tx; ox += (old.tx - ox) * Math.min(1, 0.0167 * 12); old.push(ox); }
            const rs = N.netFrame(0.0167);
            const b = N.NET.buf.get('zz');
            if (rs !== null && b && b.length) out.push(N.sampleBuf(b, rs)[1]);
          }
          performance.now = real;
          S.chars.delete('zz'); N.NET.off = null; N.NET.q.length = 0; N.NET.buf.clear();
          return { out, old };
        }""", arr)
        def stats(xs):
            sp = [(c - a) / 0.0167 for a, c in zip(xs, xs[1:])][60:-30]
            return statistics.mean(sp), statistics.pstdev(sp), min(sp), max(sp)
        n = stats(res['out']); o = stats(res['old'])
        print('new: speed mean %.2f stdev %.2f min %.2f max %.2f' % n)
        print('old: speed mean %.2f stdev %.2f min %.2f max %.2f' % o)
        ok = abs(n[0] - 2) < 0.1 and n[1] < 0.15 and n[2] > 1.6 and n[3] < 2.4 and not errs
        print('errors', errs)
        print('all ok' if ok else 'NG')
        await b.close()
asyncio.run(main())
