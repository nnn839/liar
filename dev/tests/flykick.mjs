// 飛び蹴り（ジャンプ中にキック）：前へ飛んで当たった人が吹っ飛ぶ・叫び声と床に落ちた音・待ち時間・試合中のアニメ
import { createGame } from '../../public/core.js';
import { FLYK } from '../../public/shared.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const g = createGame({ offline: true });
const iv = setInterval(g.step, 50);
const evs = [];
let phase = null, snap = null;
const conn = { isLocal: true, close() {}, congested: () => false, send: (m) => { const o = typeof m === 'string' ? JSON.parse(m) : m; if (o.t === 'phase') phase = o; else if (o.t === 'ev') evs.push(o); else if (o.t === 'snap') snap = o; } };
const h = g.connect(conn);
const send = (o) => h.onMessage(JSON.stringify(o));
send({ t: 'hello', token: 'tokenFLYK0001', name: 'テスト' });
await sleep(200);
send({ t: 'set', k: 'bots', v: 2 });
await sleep(300);
const me = [...g.players.values()].find((p) => !p.bot);
const bot = [...g.players.values()].find((p) => p.bot);
let ok = true;
const check = (name, v) => { console.log((v ? 'OK  ' : 'NG  ') + name); if (!v) ok = false; };
// 自分の端末が動かすのと同じように、FLYK.air 秒のあいだ前へ進めて位置を送る
async function flyForward(yaw, x0, z0) {
  const t0 = Date.now();
  while (Date.now() - t0 < (FLYK.air + 0.3) * 1000) {
    const ft = Math.min(FLYK.air, (Date.now() - t0) / 1000);
    const d = FLYK.speed * (ft - 0.175 * ft * ft / FLYK.air);
    send({ t: 'st', x: x0 + Math.sin(yaw) * d, y: 0.3, z: z0 + Math.cos(yaw) * d, yaw, cy: yaw, a: 'flykick', d: 0, m: 1 });
    await sleep(60);
  }
}
// ロビー：前 2.2m にいるボットへ飛び蹴り（押した時はまだ届かない距離）
me.char.x = 0; me.char.z = 0; me.char.yaw = 0; me.kickCdUntil = 0;
const putBot = (z = 2.2) => { bot.char.x = 0; bot.char.z = z; bot.lw = { tx: 0, tz: z, until: Date.now() + 60000 }; bot.ragdollUntil = 0; bot.ragdoll = null; };   // ロビーを歩き回らないように
putBot();
evs.length = 0;
send({ t: 'kick', fly: 1, yaw: 0 });
await sleep(10);
check('押した時は当たっていない', !evs.some((e) => e.k === 'kick' && e.hit));
check('叫び声（flyKick）が鳴る', evs.some((e) => e.k === 'snd' && e.s === 'flyKick'));
await flyForward(0, 0, 0);
const hitEv = evs.find((e) => e.k === 'kick' && e.hit && e.fly);
check('飛んでいる途中で当たる', !!hitEv);
check('当たった人は吹っ飛ぶ', bot.ragdollUntil > Date.now());
check('当たった音（kickHit）', evs.some((e) => e.k === 'snd' && e.s === 'kickHit'));
check('床に落ちた音（flyLand）', evs.some((e) => e.k === 'snd' && e.s === 'flyLand'));
// 待ち時間：飛び蹴りの間はもう蹴れない
evs.length = 0;
send({ t: 'kick' });
await sleep(60);
check('飛び蹴りの間は次のキックができない', !evs.some((e) => e.k === 'kick'));
await sleep(FLYK.end * 1000 - 700);
check('終わったら flyKick が消える', !me.flyKick);
// 遠くにだれもいないとき：当たらない
me.kickCdUntil = 0; me.char.x = -10; me.char.z = -10; evs.length = 0;
send({ t: 'kick', fly: 1, yaw: Math.PI });
await flyForward(Math.PI, -10, -10);
check('だれもいなければ当たらない', !evs.some((e) => e.k === 'kick' && e.hit));
// 後ろにいる人には当たらない
me.kickCdUntil = Date.now(); await sleep(10);
for (let i = 0; i < 70 && me.flyKick; i++) await sleep(50);
me.kickCdUntil = 0; me.char.x = 0; me.char.z = 0; putBot(-0.8); evs.length = 0;
send({ t: 'kick', fly: 1, yaw: 0 });
await flyForward(0, 0, 0);
check('後ろの人には当たらない', !evs.some((e) => e.k === 'kick' && e.hit));
// 試合中（保菌者）：ほかの人には「flykick」の姿が見える
for (let i = 0; i < 70 && me.flyKick; i++) await sleep(50);
send({ t: 'ready', v: true });
await sleep(300);
for (const p of g.players.values()) if (p.bot) p.ready = true;
for (let i = 0; i < 100 && g.G.phase !== 'prep'; i++) await sleep(100);
await sleep(300);
if (phase.choices) send({ t: 'pickSym', sym: phase.choices[0] });
send({ t: 'pickBlock', block: 'hall' });
for (let i = 0; i < 400 && g.G.phase !== 'game'; i++) await sleep(100);
await sleep(300);
console.log('game role', me.role);
if (me.role === 'hazmat') {
  me.kickCdUntil = 0; evs.length = 0;
  send({ t: 'kick', fly: 1, yaw: me.char.yaw });
  await sleep(250);
  const mine = snap && snap.c && snap.c.find((c) => c[0] === me.char.id);
  check('試合中：ほかの人から見た姿が flykick', mine && mine[6] === 'flykick');
  check('試合中：叫び声が鳴る', evs.some((e) => e.k === 'snd' && e.s === 'flyKick'));
}
clearInterval(iv);
console.log(ok ? 'all ok' : 'FAILED');
process.exit(ok ? 0 : 1);
