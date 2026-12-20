// 発散・我慢のルールをオフライン版のゲーム処理で直接確かめる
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
send({ t: 'hello', token: 'tokenTEST0001', name: 'テスト' });
await sleep(200);
send({ t: 'ready', v: true });
await sleep(400);
for (const p of g.players.values()) if (p.bot) p.ready = true;
await sleep(5000);
send({ t: 'pickSym', sym: phase.choices[0] }); send({ t: 'pickBlock', block: 'hall' });
for (let i = 0; i < 60 && (!phase || phase.phase !== 'game'); i++) await sleep(500);
const me = [...g.players.values()].find((p) => !p.bot);
console.log('phase', g.G.phase, 'role', me.role);
if (me.role !== 'hazmat') { console.log('watcher: skip'); process.exit(0); }
const setSym = (sym, gauge) => { send({ t: 'dbg', k: 'sym', sym }); me.gauge = gauge; };

// 我慢：押している間だけ
setSym('dance', 40);
const gE0 = me.gauge;
send({ t: 'endureOn' }); await sleep(1000);
console.log('endure held', snap.me.end > 0, Math.round(snap.me.end), 'gauge change while enduring', (me.gauge - gE0).toFixed(2));
send({ t: 'endureOff' }); await sleep(200);
console.log('endure released end', snap.me.end, 'cd', Math.round(snap.me.endCd / 1000));
send({ t: 'endureOn' }); await sleep(200);
console.log('endure during cd rejected', snap.me.end === 0);

// おなら：押した長さ
setSym('fart', 80); evs.length = 0;
send({ t: 'relOn', s: 0 }); await sleep(150); send({ t: 'relOff' }); await sleep(150);
console.log('short fart gauge', me.gauge.toFixed(1), 'events', evs.filter((e) => e.k === 'snd').map((e) => e.s + (e.dur ? '(' + e.dur + 'ms)' : '')).join(','), 'cd', snap.me.relCd > 0);
send({ t: 'relOn', s: 0 }); await sleep(100); console.log('fart during cd ignored', !me.releasing);
await sleep(3200); me.gauge = 90; evs.length = 0;
send({ t: 'relOn', s: 0 }); await sleep(3600);
console.log('long fart auto-stopped', !me.releasing, 'gauge', me.gauge.toFixed(1), 'events', evs.filter((e) => e.k === 'snd').map((e) => e.s + (e.dur ? '(' + e.dur + 'ms)' : '')).join(','));
send({ t: 'relOff' });

// ブレイクダンス：3段階
setSym('breakdance', 90);
const rates = [];
for (const lv of [0, 1, 2]) {
  me.gauge = 90; send({ t: 'relOn', s: lv }); await sleep(100); const g0 = me.gauge; await sleep(1000);
  rates.push(((g0 - me.gauge)).toFixed(1) + ' ' + me.char.anim + '/' + snap.c.find((c) => c[0] === me.char.id)[6]);
  send({ t: 'relOff' }); await sleep(100);
}
console.log('breakdance per second', rates.join(' | '));

// ムーンウォーク：背を向けて動いたときだけ
setSym('moonwalk', 90); send({ t: 'relOn', s: 0 }); await sleep(100);
let x = me.char.x, z = me.char.z; const yaw = 0;
let g0 = me.gauge;
for (let i = 0; i < 15; i++) { z += 0.07; send({ t: 'st', x, y: 0, z, yaw, cy: 0, a: 'idle', m: 1 }); await sleep(66); }
const fwd = g0 - me.gauge; g0 = me.gauge;
for (let i = 0; i < 15; i++) { z -= 0.07; send({ t: 'st', x, y: 0, z, yaw, cy: 0, a: 'idle', m: 1 }); await sleep(66); }
const back = g0 - me.gauge;
console.log('moonwalk forward drop', fwd.toFixed(1), 'backward drop', back.toFixed(1));
send({ t: 'relOff' });

// 酔っぱらい：よろけ
setSym('drunk', 60); await sleep(200);
console.log('drunk sway at 60%', snap.c.find((c) => c[0] === me.char.id)[9]);

// 口悪：1段階めは声なし、2段階めは Fuck you
setSym('curse', 60); evs.length = 0;
send({ t: 'relOn', s: 0 }); await sleep(5000); send({ t: 'relOff' }); await sleep(200);
const c0 = evs.filter((e) => e.k === 'snd' && e.s === 'curse').length;
setSym('curse', 60); evs.length = 0;
send({ t: 'relOn', s: 1 }); await sleep(5000); send({ t: 'relOff' }); await sleep(200);
const c1 = evs.filter((e) => e.k === 'snd' && e.s === 'curse').length;
console.log('curse lv0 voices', c0, 'lv1 voices', c1);
// ビートボックス：2段階。小さく18%・大きく32%が、フレーズに合わせて少しずつ減る
setSym('beatbox', 80); evs.length = 0; await sleep(100);
let b0 = me.gauge; send({ t: 'rel', s: 0 }); await sleep(250);
const mid = me.gauge; await sleep(700);
console.log('beatbox small: drop', (b0 - me.gauge).toFixed(1), 'half-way', (b0 - mid).toFixed(1), 'events', evs.filter((e) => e.k === 'snd').map((e) => e.s + (e.small ? '(small)' : '(big)')).join(','));
await sleep(1200); me.gauge = 80; b0 = 80; evs.length = 0;
send({ t: 'rel', s: 1 }); await sleep(1000);
console.log('beatbox big: drop', (b0 - me.gauge).toFixed(1), 'anim', snap.chars ? '' : '', 'events', evs.filter((e) => e.k === 'snd').map((e) => e.s + (e.small ? '(small)' : '(big)')).join(','));
await sleep(1000);

// 症状暴走（残り30秒）でも、発散している間はゲージが上がらない
setSym('breakdance', 70); await sleep(100);
g.G.endsAt = Date.now() + 25000;   // 残り25秒＝症状暴走
await sleep(300);
let f0 = me.gauge; send({ t: 'relOn', s: 0 }); await sleep(1000); send({ t: 'relOff' });
console.log('frenzy breakdance lv0 per sec', (f0 - me.gauge).toFixed(1), 'mul', me.mul);
await sleep(300); f0 = me.gauge; await sleep(1000);
console.log('frenzy idle rise per sec', (me.gauge - f0).toFixed(1));
g.G.endsAt = Date.now() + 200000;
setSym('drunk', 70); await sleep(100); f0 = me.gauge; send({ t: 'rel', s: 0 }); await sleep(1000);
console.log('burp: drop after 1s', (f0 - me.gauge).toFixed(1), '(22 = no rise during the motion)');
await sleep(500);

// ゲージの溜まる速さ（歩き・その場。監視員に見られているかも表示）
setSym('dance', 0); await sleep(100);
const gA = me.gauge; await sleep(4000);
console.log('gauge per sec', ((me.gauge - gA) / 4).toFixed(2), 'watched', me.x2, 'mul', me.mul);

// くしゃみの暴発：ハクションの瞬間（1.6秒後）に周りが吹き飛ぶ
setSym('sneeze', 99.9);
const n0 = g.G.npcs[0]; n0.x = me.char.x + 1.2; n0.z = me.char.z; n0.path = []; n0.seat = -1;
let burstT = 0, jumpT = 0, prev = [n0.x, n0.z];
const t0 = Date.now();
for (let i = 0; i < 70; i++) {
  await sleep(40);
  if (!burstT && me.burstUntil) burstT = Date.now();
  if (Math.hypot(n0.x - prev[0], n0.z - prev[1]) > 0.5 && !jumpT) jumpT = Date.now();
  prev = [n0.x, n0.z];
  if (!burstT) { n0.x = me.char.x + 1.2; n0.z = me.char.z; prev = [n0.x, n0.z]; }
}
console.log('sneeze knock after burst (s)', burstT && jumpT ? ((jumpT - burstT) / 1000).toFixed(2) : 'none', 'burst seen', !!burstT);

// 拍手：1回押すごとに1回（5%）。速く連打しても、サーバーは1秒に5回まで（ブラウザは4回まで）
await sleep(6500);   // くしゃみの暴発が終わるのを待つ
setSym('clap', 90); evs.length = 0; await sleep(100);
const gC0 = me.gauge, tC0 = Date.now();
for (let i = 0; i < 40; i++) { send({ t: 'rel', s: 0 }); await sleep(50); }
const nClap = evs.filter((e) => e.k === 'snd' && e.s === 'clap').length, secC = (Date.now() - tC0) / 1000;
console.log('clap mash 20/s for', secC.toFixed(1), 's -> claps', nClap, '(at most', Math.ceil(secC * 5), ') gauge drop', (gC0 - me.gauge).toFixed(1), '(5% each)');
clearInterval(iv); process.exit(0);
