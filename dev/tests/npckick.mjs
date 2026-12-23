// キックで NPC も吹っ飛ぶ（ユーザーの希望。監視員は飛ばない）：
//  蹴った向きへ飛ぶ・壁にめりこまない・押されない・敬礼しない・起き上がって歩きだす・座っていた NPC は席を空けて飛ぶ・飛び蹴りでも飛ぶ
import { createGame } from '../../public/core.js';
import { collide, RULES, SEATS } from '../../public/shared.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0;
const ok = (c, msg) => { console.log((c ? 'OK  ' : 'NG  ') + msg); if (!c) bad++; };
const g = createGame({ offline: true });
const iv = setInterval(g.step, 50);
const evs = [];
let phase = null;
const conn = { isLocal: true, close() {}, congested: () => false, send: (m) => { const o = typeof m === 'string' ? JSON.parse(m) : m; if (o.t === 'phase') phase = o; else if (o.t === 'ev') evs.push(o); } };
const h = g.connect(conn);
const send = (o) => h.onMessage(JSON.stringify(o));
send({ t: 'hello', token: 'tokenNPCK0001', name: 'テスト' });
await sleep(200);
send({ t: 'set', k: 'bots', v: 3 });
send({ t: 'ready', v: true });
await sleep(400);
for (const p of g.players.values()) if (p.bot) p.ready = true;
for (let i = 0; i < 80 && !(phase && phase.choices); i++) await sleep(100);
send({ t: 'pickSym', sym: phase.choices[0] }); send({ t: 'pickBlock', block: 'hall' });
for (let i = 0; i < 120 && g.G.phase !== 'game'; i++) await sleep(100);
await sleep(500);
const me = [...g.players.values()].find((p) => !p.bot);
ok(me.role === 'hazmat', '自分は保菌者 ' + me.role);
for (const q of g.players.values()) if (q !== me) { q.char.x = 30; q.char.z = 20; if (q.walker) { q.walker.x = 30; q.walker.z = 20; } }
// 開けた所を探して、そこで蹴る
let spot = null;
for (let x = -26; x <= 26 && !spot; x += 1.5) for (let z = -16; z <= 16 && !spot; z += 1.5) {
  let free = true;
  for (let d = 0; d <= 4.5 && free; d += 0.3) { const [cx, cz] = collide(x + d, z, 0.4); if (Math.hypot(cx - x - d, cz - z) > 1e-3) free = false; }
  if (free) spot = [x, z];
}
me.char.x = spot[0]; me.char.z = spot[1]; me.char.yaw = Math.PI / 2;   // +x を向く
const place = (n, dist = 0.9) => { n.x = me.char.x + Math.sin(me.char.yaw) * dist; n.z = me.char.z + Math.cos(me.char.yaw) * dist; n.path = []; n.state = 'idle'; n.timer = Date.now() + 60000; };
const kick = async (m = {}) => { me.kickCdUntil = 0; me.kickUntil = 0; me.flyUntil = 0; me.flyKick = null; evs.length = 0; send({ t: 'kick', ...m }); await sleep(m.fly ? 700 : 150); return evs.some((e) => e.k === 'kick' && e.hit); };
// ほかの NPC は遠くへ（押し合いで動かないように）
const n1 = g.G.npcs.find((n) => n.state !== 'sit' && n.seat < 0);
for (const n of g.G.npcs) if (n !== n1 && n.seat < 0 && Math.hypot(n.x - spot[0], n.z - spot[1]) < 8) { n.x = -spot[0]; n.z = -spot[1]; n.path = []; }
place(n1);
const s0 = [n1.x, n1.z];
ok(await kick(), 'NPC にキックが当たる');
ok(n1.anim === 'ragdoll' && !!n1.rag, 'NPC が吹っ飛ぶ動き ' + n1.anim);
const wt = [...g.players.values()].find((p) => p.inGame && p.role === 'watcher');
await sleep(900);
const fly = Math.hypot(n1.x - s0[0], n1.z - s0[1]);
ok(fly > RULES.ragdollDist * 0.8 && n1.x > s0[0] + 2, `蹴った向き（+x）へ ${fly.toFixed(2)}m 飛ぶ`);
const [cx, cz] = collide(n1.x, n1.z, 0.35);
ok(Math.hypot(cx - n1.x, cz - n1.z) < 0.02, '壁にめりこまない');
ok(n1.anim === 'ragdoll', '倒れている間も ragdoll ' + n1.anim);
const land = [n1.x, n1.z];
await sleep(800);
ok(Math.hypot(n1.x - land[0], n1.z - land[1]) < 0.01, '倒れている間は動かない（押されない）');
await sleep(RULES.ragdollTime * 1000 - 1500);
await sleep(1500);
ok(!n1.rag && n1.anim !== 'ragdoll', '起き上がる ' + n1.anim);
await sleep(2500);
ok(n1.anim === 'walk' || n1.anim === 'idle' || n1.anim === 'look' || n1.state === 'walk', 'また歩きだす ' + n1.state + '/' + n1.anim);
// 座っている NPC：席を空けて、席の外へ飛ぶ
const ns = g.G.npcs.find((n) => n.state === 'sit' && n.seat >= 0) || (() => {
  const n = g.G.npcs.find((q) => q !== n1 && q.seat < 0), s = SEATS.find((q) => !g.G.seatTaken.has(q.id));
  n.seat = s.id; n.state = 'sit'; n.x = s.x; n.z = s.z; n.yaw = s.face; n.timer = Date.now() + 60000; n.path = []; g.G.seatTaken.set(s.id, n.id); return n;
})();
const seat = SEATS[ns.seat];
me.char.x = seat.x + Math.sin(seat.face) * 1.0; me.char.z = seat.z + Math.cos(seat.face) * 1.0; me.char.yaw = seat.face + Math.PI;
ok(await kick(), '座っている NPC にもキックが当たる');
ok(ns.seat < 0 && g.G.seatTaken.get(seat.id) !== ns.id, '席を空ける');
await sleep(1000);
const [sx, sz] = collide(ns.x, ns.z, 0.35);
ok(Math.hypot(sx - ns.x, sz - ns.z) < 0.02, `席の外へ飛ぶ（席から ${Math.hypot(ns.x - seat.x, ns.z - seat.z).toFixed(2)}m）`);
// 飛び蹴りでも NPC が飛ぶ
const n3 = g.G.npcs.find((n) => n !== n1 && n !== ns && n.seat < 0 && !n.rag);
me.char.x = spot[0]; me.char.z = spot[1]; me.char.yaw = Math.PI / 2; me.char.y = 0.6;
place(n3, 0.8);   // テストでは自分の体は動かない（本物は端末が前へ動かす）ので、届く所に置く
ok(await kick({ fly: 1, yaw: Math.PI / 2 }), '飛び蹴りが NPC に当たる');
ok(!!n3.rag, '飛び蹴りで NPC が飛ぶ');
me.char.y = 0;
// 監視員には当たらない
if (wt) {
  await sleep(2600);
  me.char.x = spot[0]; me.char.z = spot[1]; me.char.yaw = Math.PI / 2;
  for (const n of g.G.npcs) if (Math.hypot(n.x - spot[0], n.z - spot[1]) < 3) { n.x = -spot[0]; n.z = -spot[1]; n.rag = null; n.ragUntil = 0; }
  wt.char.x = me.char.x + 0.9; wt.char.z = me.char.z; if (wt.walker) { wt.walker.x = wt.char.x; wt.walker.z = wt.char.z; }
  ok(!(await kick()), '監視員には当たらない');
}
clearInterval(iv);
console.log(bad ? `NG ${bad}` : 'all ok');
process.exit(bad ? 1 : 0);
