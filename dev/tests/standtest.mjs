// 席から立ち上がる（0.5秒）：NPC は 'standup' のあいだ席から前へなめらかに動き、とびはねずに席の前の点まで歩いて次へ行く。
//  ボットの保菌者も同じ。座る → 立つ の間に、1回で 0.35m より大きく動かない（前は席の前の点へ一瞬で動いていた）
let T = 1_000_000;
Date.now = () => T;
const { createGame } = await import('../../public/core.js');
const { STAND, standDist, SEATS } = await import('../../public/shared.js');
let ok = true;
const fail = (m) => { ok = false; console.log('NG', m); };
if (Math.abs(standDist(0)) > 1e-9 || Math.abs(standDist(1) - STAND.fwd) > 1e-9) fail('standDist の始まりと終わり');
for (let i = 1; i <= 50; i++) if (standDist(i / 50) < standDist((i - 1) / 50) - 1e-9) fail('standDist が後ろへもどる');

const g = createGame({ offline: true });
const conn = { isLocal: true, send() {}, close() {}, congested: () => false };
const h = g.connect(conn);
const send = (o) => h.onMessage(JSON.stringify(o));
send({ t: 'hello', token: 'humanTOKEN1234', name: 'ひと' });
send({ t: 'settings', bots: 3, preset: 'custom', time: 600 });
send({ t: 'ready', v: true });
const me = [...g.players.values()].find((p) => !p.bot);
if (me.role === 'hazmat') send({ t: 'pickSym', sym: me.choices[0] });
send({ t: 'pickBlock', block: 'B1' });
const last = new Map(), standing = new Map(), stats = { stood: 0, maxStep: 0, upTimes: [], walkedOff: 0 };
for (let i = 0; i < 20 * 400; i++) {
  T += 50; g.step();
  if (g.G.phase !== 'game') continue;
  const all = [...g.G.npcs, ...[...g.players.values()].filter((p) => p.bot && p.walker).map((p) => p.walker)];
  for (const n of all) {
    const prev = last.get(n);
    if (prev) {
      const d = Math.hypot(n.x - prev.x, n.z - prev.z);
      // 座る・立つのまわり（前が sit／standup、今が standup／walk）で大きく動いていないか
      if (prev.state === 'sit' && n.state === 'standup' || prev.state === 'standup') {
        stats.maxStep = Math.max(stats.maxStep, d);
        if (d > 0.35) fail(`立ち上がりで ${d.toFixed(2)}m とんだ (${prev.state}→${n.state})`);
      }
      if (prev.state !== 'standup' && n.state === 'standup') standing.set(n, T);
      if (prev.state === 'standup' && n.state !== 'standup') {
        const s0 = standing.get(n);
        if (s0) stats.upTimes.push(T - s0);
        stats.stood++;
        if (n.state === 'walk') stats.walkedOff++;
        if (n.seat !== -1) fail('立ち上がったあとも席を持っている');
      }
      if (n.state === 'standup' && n.anim !== 'standup' && !['salute', 'flinch', 'stumble', 'knock'].includes(n.anim)) fail('standup なのに anim が ' + n.anim);
    }
    last.set(n, { x: n.x, z: n.z, state: n.state });
  }
  if (stats.stood >= 6 && i > 20 * 120) break;
}
const ut = stats.upTimes;
console.log('stood', stats.stood, 'walkedOff', stats.walkedOff, 'maxStep', stats.maxStep.toFixed(3), 'upTime ms', Math.min(...ut), '-', Math.max(...ut));
if (stats.stood < 3) fail('立ち上がった人が少ない');
if (ut.some((v) => v < STAND.time * 1000 - 60 || v > STAND.time * 1000 + 120)) fail('立ち上がりの時間が STAND.time とちがう');
// 席の数がこわれていない（取られたままの席がない）
const taken = [...g.G.seatTaken.entries()].filter(([sid, id]) => ![...g.G.npcs, ...[...g.players.values()].map((p) => p.walker || p.char)].some((n) => n && n.id === id));
if (taken.length) fail('だれのものでもない席が取られたまま ' + taken.length);
console.log(ok ? 'all ok' : 'NG');
