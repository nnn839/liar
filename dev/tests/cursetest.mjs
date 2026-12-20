import { createGame } from '../../public/core.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const g = createGame({ offline: true }); const iv = setInterval(g.step, 50);
const evs = []; let phase = null;
const conn = { isLocal: true, close() {}, congested: () => false, send: (m) => { const o = typeof m === 'string' ? JSON.parse(m) : m; if (o.t === 'phase') phase = o; else if (o.t === 'ev') evs.push(o); } };
const h = g.connect(conn); const send = (o) => h.onMessage(JSON.stringify(o));
send({ t: 'hello', token: 'tokenCURSE001', name: 'テスト' }); await sleep(200);
send({ t: 'ready', v: true }); await sleep(300);
for (let i = 0; i < 80 && g.G.phase !== 'game'; i++) { g.G.phaseEnd = 0; await sleep(100); }
const me = [...g.players.values()].find((p) => !p.bot);
if (me.role !== 'hazmat') { console.log('watcher, rerun'); process.exit(0); }
send({ t: 'dbg', k: 'sym', sym: 'curse' }); me.gauge = 60; await sleep(100);
evs.length = 0; send({ t: 'relOn', s: 0 }); await sleep(1500); send({ t: 'relOff' });
console.log('長押し（relOn）では何も起きない:', evs.filter((e) => e.k === 'snd').length === 0, 'gauge', me.gauge.toFixed(1));
me.gauge = 60; evs.length = 0;
send({ t: 'rel', s: 0 }); await sleep(100); send({ t: 'rel', s: 0 }); await sleep(1200);
console.log('片手1回:', evs.filter((e) => e.k === 'snd').map((e) => e.s + (e.small ? '(small)' : '')).join(','), 'gauge 60→', me.gauge.toFixed(1), 'anim', me.relAnimUntil > Date.now() ? 'rel中' : '終わり');
await sleep(600); me.gauge = 60; evs.length = 0;
send({ t: 'rel', s: 1 }); await sleep(1200);
console.log('両手1回:', evs.filter((e) => e.k === 'snd').map((e) => e.s + (e.small ? '(small)' : '')).join(','), 'gauge 60→', me.gauge.toFixed(1));
process.exit(0);
