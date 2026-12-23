// ラグ補正：撃つ・蹴るとき、その人の画面に映っていた時刻（vt）の場所で当たりを決める。
//  ・相手が動いたあと、前の場所をねらって vt なしで撃つ → 外れる／vt つきで撃つ → 当たる
//  ・0.5秒より前の vt は 0.5秒前まで（それより前の場所では当たらない）
//  ・ロビーのキックも同じ。スナップショットに ts（送った時刻）が入っている。ping（pi → po）が返る
let T = 2_000_000;
Date.now = () => T;
const { createGame } = await import('../../public/core.js');
const { rayWallDist, collide } = await import('../../public/shared.js');
let ok = true;
const fail = (m) => { ok = false; console.log('NG', m); };
const g = createGame({});
const mk = (token, name) => {
  const box = { evs: [], snapTs: [], pong: null };
  const conn = { isLocal: false, close() {}, congested: () => false, send: (m) => {
    const o = typeof m === 'string' ? JSON.parse(m) : m;
    if (o.t === 'ev') box.evs.push(o);
    if (o.t === 'snap') box.snapTs.push(o.ts);
    if (o.t === 'po') box.pong = o;
  } };
  const h = g.connect(conn);
  box.send = (o) => h.onMessage(JSON.stringify(o));
  box.send({ t: 'hello', token, name });
  return box;
};
const A = mk('tokenLAGA00001', 'A'), B = mk('tokenLAGB00001', 'B');
const pA = [...g.players.values()].find((p) => p.name === 'A'), pB = [...g.players.values()].find((p) => p.name === 'B');
const tick = (n = 1, move) => { for (let i = 0; i < n; i++) { T += 50; if (move) move(); g.step(); } };
const st = (box, x, z, yaw = 0, a = 'idle') => box.send({ t: 'st', x, y: 0, z, yaw, a, m: a === 'walk' ? 1 : 0 });
// サーバーは一度に6mより遠くへの移動を受けつけないので、テストではいったん直接そこへ置く
const put = (p, x, z) => { p.char.x = x; p.char.z = z; };

// ---- ping
A.send({ t: 'pi', c: 12345 });
if (!A.pong || A.pong.c !== 12345) fail('ping が返らない');
tick(2);
if (!A.snapTs.length || !Number.isFinite(A.snapTs[A.snapTs.length - 1])) fail('スナップショットに ts がない');

// ---- ロビーのキック：B が横へ1m動いたあと、前の場所を蹴る
const lobbyKick = (vt) => {
  put(pA, 0, 0); put(pB, 0, 1.1); st(A, 0, 0, 0); st(B, 0, 1.1, Math.PI); tick(6, () => { st(A, 0, 0, 0); st(B, 0, 1.1, Math.PI); });
  const tOld = T;
  let x = 0; tick(5, () => { x += 0.2; st(A, 0, 0, 0); st(B, x, 1.1, Math.PI, 'walk'); });   // 0.25秒で1m（秒速4m）
  pA.kickCdUntil = 0; pB.ragdollUntil = 0; A.evs.length = 0;
  A.send(vt === undefined ? { t: 'kick' } : { t: 'kick', vt: vt === 'old' ? tOld : vt });
  const e = A.evs.find((q) => q.k === 'kick');
  tick(60, () => { st(A, 0, 0, 0); st(B, 0, 1.1, Math.PI); });   // 吹っ飛んで起き上がるまで待つ
  return e && e.hit;
};
// ロビーの場所が使えるか（壁がない）を軽く確かめる
const [lx, lz] = collide(0, 0, 0.35, { map: 'lobby' });
if (Math.hypot(lx, lz) > 0.01) console.log('(ロビーの原点は箱のそば。結果は参考)');
const k1 = lobbyKick(), k2 = lobbyKick('old');
console.log('lobby kick: no vt ->', k1, ' vt ->', k2);
if (k1) fail('vt なしで、動いたあとの前の場所を蹴って当たった');
if (!k2) fail('vt つきで、画面に映っていた場所を蹴って当たらなかった');

// ---- 試合：A が監視員、B が保菌者
A.send({ t: 'settings', bots: 0, preset: 'custom', time: 300 });
A.send({ t: 'wantWatcher', v: true });
A.send({ t: 'ready', v: true }); B.send({ t: 'ready', v: true });
for (let i = 0; i < 400 && g.G.phase !== 'prep'; i++) tick();
if (g.G.phase !== 'prep') fail('prep にならない ' + g.G.phase);
if (pB.choices) B.send({ t: 'pickSym', sym: pB.choices[0] });
A.send({ t: 'pickBlock', block: 'hall' }); B.send({ t: 'pickBlock', block: 'hall' });
for (let i = 0; i < 600 && g.G.phase !== 'game'; i++) tick();
console.log('roles', pA.role, pB.role, 'phase', g.G.phase);
if (pA.role !== 'watcher' || pB.role !== 'hazmat') fail('役がちがう');
// 見通しのよい場所をさがす（A から前へ5m、横へ1.6m まで壁がない）
let spot = null;
for (let x = -28; x <= 28 && !spot; x += 1) for (let z = -20; z <= 20 && !spot; z += 1) {
  const [cx, cz] = collide(x, z); if (Math.hypot(cx - x, cz - z) > 0.01) continue;
  let clear = true;
  for (const dx of [0, 0.8, 1.6]) {
    const tx = x + dx, tz = z + 5, d = Math.hypot(dx, 5);
    const [ax, az] = collide(tx, tz); if (Math.hypot(ax - tx, az - tz) > 0.01) clear = false;
    if (rayWallDist(x, 1.4, z, dx / d, 0, 5 / d, d + 1) < d + 0.5) clear = false;
  }
  if (clear) spot = [x, z];
}
if (!spot) fail('見通しのよい場所がない');
const [sx, sz] = spot;
for (const n of g.G.npcs) { n.x = 30; n.z = -20; n.path = []; n.state = 'idle'; n.timer = T + 1e7; }   // NPC は遠くへ
const shoot = (vt, aimDx = 0) => {
  pA.shotCdUntil = 0; pA.bullets = 3;
  const ox = sx, oy = 1.62, oz = sz, tx = sx + aimDx, ty = 1.2, tz = sz + 5;
  const d = Math.hypot(tx - ox, ty - oy, tz - oz);
  const m = { t: 'shoot', ox, oy, oz, dx: (tx - ox) / d, dy: (ty - oy) / d, dz: (tz - oz) / d };
  if (vt !== undefined) m.vt = vt;
  A.send(m);
};
const setup = () => { put(pA, sx, sz); put(pB, sx, sz + 5); tick(8, () => { st(A, sx, sz, 0); st(B, sx, sz + 5, Math.PI); }); return T; };
const moveAway = () => { let x = 0; tick(8, () => { x = Math.min(1.6, x + 0.2); st(A, sx, sz, 0); st(B, sx + x, sz + 5, 0, 'walk'); }); };
// 1) vt なしで前の場所 → 外れる
setup(); moveAway(); shoot(undefined, 0);
const hit1 = !pB.alive;
// 2) vt つき（画面に映っていた時刻）→ 当たる…の前に、3) 0.5秒より古い vt は使えない
tick(2, () => { st(A, sx, sz, 0); st(B, sx + 1.6, sz + 5, 0); });
const tOld = setup(); moveAway(); tick(12, () => { st(A, sx, sz, 0); st(B, sx + 1.6, sz + 5, 0); });   // さらに0.6秒待つ（前の場所は0.5秒より前）
shoot(tOld, 0);
const hit3 = !pB.alive;
const tOld2 = setup(); moveAway(); shoot(tOld2, 0);
const hit2 = !pB.alive;
console.log('shoot old spot: no vt ->', hit1, ' vt (0.4s ago) ->', hit2, ' vt too old (1s ago) ->', hit3);
if (hit1) fail('vt なしで、動いたあとの前の場所を撃って当たった');
if (hit3) fail('0.5秒より古い場所で当たった');
if (!hit2) fail('vt つきで、画面に映っていた場所を撃って当たらなかった');
console.log(ok ? 'all ok' : 'NG');
