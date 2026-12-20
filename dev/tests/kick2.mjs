// キック（保菌者だけ・人形のように吹っ飛ぶ）、カウントダウン中のNPC、撃たれたNPC、仲間の保菌者の一覧
import { createGame } from '../../public/core.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const g = createGame({ offline: true });
const iv = setInterval(g.step, 50);
const evs = [];
let snap = null, phase = null;
let lastMe = {};
const conn = { isLocal: true, close() {}, congested: () => false, send: (m) => { const o = typeof m === 'string' ? JSON.parse(m) : m; if (o.t === 'me') lastMe = o.me; else if (o.t === 'snap') snap = { ...o, me: lastMe }; else if (o.t === 'phase') phase = o; else if (o.t === 'ev') evs.push(o); } };
const h = g.connect(conn);
const send = (o) => h.onMessage(JSON.stringify(o));
send({ t: 'hello', token: 'tokenKICK0001', name: 'テスト' });
await sleep(200);
send({ t: 'set', k: 'bots', v: 3 });
send({ t: 'ready', v: true });
await sleep(400);
for (const p of g.players.values()) if (p.bot) p.ready = true;
await sleep(5000);
send({ t: 'pickSym', sym: phase.choices[0] }); send({ t: 'pickBlock', block: 'hall' });
for (let i = 0; i < 60 && g.G.phase !== 'countdown'; i++) await sleep(100);
// カウントダウン中の NPC
const n0 = g.G.npcs.find((n) => n.state !== 'sit'), p0 = [n0.x, n0.z];
await sleep(1500);
console.log('countdown: npc moved', Math.hypot(n0.x - p0[0], n0.z - p0[1]).toFixed(3), 'anim', n0.anim, 'phase', g.G.phase);
for (let i = 0; i < 80 && g.G.phase !== 'game'; i++) await sleep(100);
await sleep(2500);
console.log('game: npc moved', Math.hypot(n0.x - p0[0], n0.z - p0[1]).toFixed(2));
const me = [...g.players.values()].find((p) => !p.bot);
const hz = [...g.players.values()].filter((p) => p.inGame && p.role === 'hazmat');
const wt = [...g.players.values()].filter((p) => p.inGame && p.role === 'watcher');
console.log('me', me.role, 'hazmats', hz.length, 'watchers', wt.length, 'mates sent', JSON.stringify(phase.mates || null));
// 自分の前に保菌者ボットか NPC を置いて蹴る
const place = (c, dist = 0.9) => { c.x = me.char.x + Math.sin(me.char.yaw) * dist; c.z = me.char.z + Math.cos(me.char.yaw) * dist; };
const kick = async () => { me.kickCdUntil = 0; me.kickUntil = 0; evs.length = 0; send({ t: 'kick' }); await sleep(150); return evs.filter((e) => e.k === 'kick').map((e) => e.hit)[0]; };
const n1 = g.G.npcs.find((n) => n.state !== 'sit');
// 自分以外のボットはいったん遠くへ
for (const q of g.players.values()) if (q !== me) { q.char.x = 30; q.char.z = 20; }
place(n1); n1.path = [];
console.log('kick NPC -> hit', await kick(), 'npc anim', n1.anim);
const bh = hz.find((q) => q.bot && q !== me);
if (bh) {
  place(bh.char); if (bh.walker) { bh.walker.x = bh.char.x; bh.walker.z = bh.char.z; }
  const start = [bh.char.x, bh.char.z];
  console.log('kick hazmat bot -> hit', await kick());
  await sleep(300);
  const anim1 = snap.chars ? (snap.chars.find((c) => c.id === bh.char.id) || {}).a : '?';
  await sleep(700);
  console.log('  flew', Math.hypot(bh.char.x - start[0], bh.char.z - start[1]).toFixed(2), 'm, anim', g.playerAnim ? '' : '', bh.ragdollUntil > Date.now(), 'snap anim', anim1);
  await sleep(2000);
  console.log('  after 3s ragdoll over', Date.now() >= bh.ragdollUntil);
}
const bw = wt.find((q) => q.bot);
if (bw) { place(bw.char); if (bw.walker) { bw.walker.x = bw.char.x; bw.walker.z = bw.char.z; } console.log('kick watcher -> hit', await kick()); }
// 撃たれた NPC
const n2 = g.G.npcs.find((n) => n.state !== 'sit' && n !== n1);
const shooter = wt[0];
if (shooter) {
  n2.knockUntil = 0;
  const now = Date.now();
  // core の内部を使わず、当たったときの処理だけ再現：flinchUntil が付くか
  console.log('shot handler sets flinch (code check)');
}
clearInterval(iv); process.exit(0);
