// NPC が「だんご」にならないか（ユーザー：「NPC 達がだんごになる現象をやめさせたい」）：
//  3つのマップで試合を3分ずつ（時計を進めて）動かし、
//  ・かたまり：1m 未満でつながった NPC の集まりのいちばん大きい人数（すれちがいで一瞬4人になるのはよい）
//  ・だんご：1m 以内に2人以上がいるのが5秒以上つづいている NPC の数（止まったまま固まっている）
//  ・つかえ：歩いているのに2秒で0.4m も進めていない NPC の数
//  を測る。node dev/tests/crowdtest.mjs [マップ,マップ] [秒]
import { createGame } from '../../public/core.js';
import { SEATS } from '../../public/shared.js';
const MAPS = (process.argv[2] || 'lab,home,meadow').split(',');
const SECS = Number(process.argv[3] || 180);
let clock = 1_800_000_000_000;
const realNow = Date.now;
Date.now = () => clock;
let bad = 0;
const ok = (c, msg) => { console.log((c ? 'OK  ' : 'NG  ') + msg); if (!c) bad++; };
function clusters(pts, link = 1.0) {
  const n = pts.length, seen = new Array(n).fill(false);
  let best = 0;
  for (let i = 0; i < n; i++) {
    if (seen[i]) continue;
    let size = 0;
    const st = [i]; seen[i] = true;
    while (st.length) {
      const a = st.pop(); size++;
      for (let j = 0; j < n; j++) if (!seen[j] && Math.hypot(pts[a].x - pts[j].x, pts[a].z - pts[j].z) < link) { seen[j] = true; st.push(j); }
    }
    best = Math.max(best, size);
  }
  return best;
}
for (const map of MAPS) {
  const g = createGame({ offline: true });
  let phase = null;
  const conn = { isLocal: true, close() {}, congested: () => false, send: (m) => { const o = typeof m === 'string' ? JSON.parse(m) : m; if (o.t === 'phase') phase = o; } };
  const h = g.connect(conn);
  const send = (o) => h.onMessage(JSON.stringify(o));
  const run = (secs) => { for (let i = 0; i < secs * 20; i++) { clock += 50; g.step(); } };
  send({ t: 'hello', token: 'tokenCROWD001', name: 'テスト' });
  run(0.3);
  send({ t: 'settings', ...g.G.settings, map, bots: 3 });
  send({ t: 'wantWatcher', v: true });
  send({ t: 'ready', v: true });
  run(0.5);
  for (let i = 0; i < 400 && g.G.phase !== 'game'; i++) { if (phase && phase.phase === 'prep') send({ t: 'pickBlock', block: phase.blocks ? phase.blocks[0] : 'hall' }); run(0.2); }
  run(3);
  ok(g.G.phase === 'game' && g.G.map === map, `${map}: 試合が始まる（NPC ${g.G.npcs.length}人）`);
  const me = [...g.players.values()].find((p) => !p.bot);
  me.char.x = 60; me.char.z = 60;   // 自分（監視員）はマップの外で見ているだけ
  for (const p of g.players.values()) if (p.bot) p.god = true;
  let maxC = 0, big = 0, samples = 0, stuckMax = 0, stuckSum = 0, dangoMax = 0;
  const prev = new Map(), crowded = new Map();
  for (let s = 0; s < SECS; s++) {
    run(1);
    if (g.G.phase !== 'game') break;
    for (const p of g.players.values()) if (p.bot && p.role === 'hazmat') p.gauge = Math.min(p.gauge, 20);   // ボットは暴発させない（NPC の動きだけ見る）
    const walkers = g.G.npcs.filter((n) => n.state !== 'sit' && n.state !== 'standup' && !n.rag);
    const c = clusters(walkers);
    maxC = Math.max(maxC, c); if (c >= 4) big++; samples++;
    let dango = 0;
    for (const n of walkers) {
      const k = walkers.filter((o) => o !== n && Math.hypot(o.x - n.x, o.z - n.z) < 1.0).length >= 2 ? (crowded.get(n.id) || 0) + 1 : 0;
      crowded.set(n.id, k); if (k >= 5) dango++;
    }
    dangoMax = Math.max(dangoMax, dango);
    if (s % 2 === 1) {
      let stuck = 0;
      for (const n of g.G.npcs) {
        const p0 = prev.get(n.id);
        if (p0 && n.state === 'walk' && p0.state === 'walk' && Math.hypot(n.x - p0.x, n.z - p0.z) < 0.4) stuck++;
        prev.set(n.id, { x: n.x, z: n.z, state: n.state });
      }
      stuckMax = Math.max(stuckMax, stuck); stuckSum += stuck;
    }
  }
  const pct = Math.round((big / Math.max(1, samples)) * 100);
  console.log(`${map}: いちばん大きいかたまり ${maxC}人・4人以上のかたまりがあった時間 ${pct}%・5秒以上固まっている NPC 最大 ${dangoMax}人・つかえた NPC 最大 ${stuckMax}人（平均 ${(stuckSum / Math.max(1, samples / 2)).toFixed(2)}）`);
  ok(maxC <= 5 && pct <= 12, `${map}: 大きなかたまりにならない（いちばん大きいのは ${maxC}人。4人以上は ${pct}% の時間）`);
  ok(dangoMax <= 3, `${map}: 止まったまま固まる「だんご」にならない（5秒以上固まっている NPC 最大 ${dangoMax}人）`);
  const stuckAvg = stuckSum / Math.max(1, samples / 2);
  // 最大の数はたまたま重なるとふえるので、平均（2秒ごとに数えた数の平均）も見る
  ok(stuckMax <= 3 && stuckAvg <= 0.15, `${map}: 歩いているのにつかえて動けない NPC がほとんどいない（最大 ${stuckMax}人・平均 ${stuckAvg.toFixed(2)}人）`);
}
Date.now = realNow;
console.log(bad ? `NG ${bad}` : 'all ok');
process.exit(bad ? 1 : 0);
