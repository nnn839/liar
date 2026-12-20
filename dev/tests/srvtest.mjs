const URL_ = 'ws://127.0.0.1:3100/ws?guest=1';
function client(name, token) {
  const ws = new WebSocket(URL_);
  const st = { name, msgs: [], last: {}, ws };
  ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token, name }));
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.t === 'me') { st.me = m.me; return; } if (m.t === 'snap') m.me = st.me; st.last[m.t] = m; if (m.t !== 'snap') st.msgs.push(m); };
  return st;
}
async function walkTo(cl, tx, tz) {
  let p = cl.last.snap.c.find(x=>x[0]===cl.last.phase.charId); let x=p[2], z=p[4];
  for (let i=0;i<20;i++){ const dx=tx-x, dz=tz-z, d=Math.hypot(dx,dz); if(d<0.01)break; const s=Math.min(5,d); x+=dx/d*s; z+=dz/d*s; cl.ws.send(JSON.stringify({t:'st',x,y:0,z,yaw:0,cy:0,a:'idle',m:0})); await sleep(60);} }
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const a = client('あいう', 'tokenAAAA1111');
const b = client('ボブ', 'tokenBBBB2222');
const c = client('シー', 'tokenCCCC3333');
await sleep(500);
console.log('lobby players', a.last.lobby.players.map(p => p.name + (p.host?'(host)':'')).join(','));
console.log('snap chars in lobby', a.last.snap.c.length);
b.ws.send(JSON.stringify({ t: 'wantWatcher', v: true }));
for (const x of [a,b,c]) x.ws.send(JSON.stringify({ t: 'ready', v: true }));
await sleep(400);
console.log('phase', a.last.phase.phase, 'roles', a.last.phase.role, b.last.phase.role, c.last.phase.role, 'choices', a.last.phase.choices);
a.ws.send(JSON.stringify({ t: 'pickSym', sym: a.last.phase.choices[0] }));
a.ws.send(JSON.stringify({ t: 'pickBlock', block: 'back' }));
b.ws.send(JSON.stringify({ t: 'pickBlock', block: 'hosp' }));
c.ws.send(JSON.stringify({ t: 'pickSym', sym: c.last.phase.choices[1] }));
c.ws.send(JSON.stringify({ t: 'pickBlock', block: 'hall' }));
await sleep(300);
console.log('phase', a.last.phase.phase, 'a sym', a.last.phase.sym, 'pos', a.last.phase.x, a.last.phase.z);
await sleep(3300);
console.log('phase', a.last.phase.phase, 'chars', a.last.snap.c.length, 'me', JSON.stringify(a.last.snap.me));
console.log('watcher me', JSON.stringify(b.last.snap.me));
await sleep(2000);
console.log('gauge after 2s', a.last.snap.me.g, 'npc anims', [...new Set(a.last.snap.c.map(c=>c[6]))].join(','));
// rollcall
b.ws.send(JSON.stringify({ t: 'rollcall' }));
await sleep(200);
console.log('after rollcall anims', a.last.snap.c.filter(c=>c[6]==='salute').length, 'rcd', b.last.snap.me.rcd);
// shoot at player c from b: move b next to c
const cid = c.last.phase.charId; const cc = c.last.snap.c.find(x=>x[0]===cid);
await walkTo(b, cc[2]+2, cc[4]);
b.ws.send(JSON.stringify({ t:'shoot', ox: cc[2]+3, oy:1.5, oz: cc[4], dx:-1, dy:0, dz:0 }));
await sleep(300);
console.log('evs', b.msgs.filter(m=>m.t==='ev').map(m=>m.k).join(','), 'bullets', b.last.snap.me.b, 'c alive', c.last.snap.me.alive);
// reconnect a
a.ws.close(); await sleep(300);
const a2 = client('あいう', 'tokenAAAA1111'); await sleep(400);
console.log('reconnect phase', a2.last.phase.phase, a2.last.phase.role, a2.last.phase.sym, a2.last.phase.charId === a.last.phase.charId);
// shoot a2 to end
const aid = a2.last.phase.charId; const ac = a2.last.snap.c.find(x=>x[0]===aid);
await walkTo(b, ac[2]+1.2, ac[4]); await sleep(700);
for (const [dx, dz] of [[-1, 0], [0, -1], [1, 0]]) {
  if (b.last.phase.phase !== 'game') break;
  b.ws.send(JSON.stringify({ t:'shoot', ox: ac[2]-dx*1.2, oy:1.0, oz: ac[4]-dz*1.2, dx, dy:0, dz }));
  await sleep(800);
}
console.log('final phase', b.last.phase.phase, JSON.stringify(b.last.phase.result));
process.exit(0);
