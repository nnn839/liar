// ポイントとショップ（core.js の財布・awardPoints・onBuy・onEquip）：
//  ・はじめは0ポイントの財布が届く。書きかえた token（ポイントを増やした）は使えない。引きつぎコードで別の端末へ移せる
//  ・買う（足りないと買えない・2回は買えない）・つける・はずす。ロビーの間だけ
//  ・試合のポイント：保菌者（生きのこり100%・撃破50%）、監視員（撃破80・勝ち100%・負け75%）、練習は3割、中断はなし
//  ・ロビーの帽子はスナップショットに出る（試合では保菌者の物は出ない）・称号はロビーの一覧と結果に出る
import crypto from 'node:crypto';
let T = 3_000_000;
Date.now = () => T;
const { createGame } = await import('../../public/core.js');
const { PTS, SHOP_BY_ID, collide, rayWallDist } = await import('../../public/shared.js');
let ok = true;
const fail = (m) => { ok = false; console.log('NG', m); };
const KEY = 'test-secret';
const sign = (s) => crypto.createHmac('sha256', KEY).update(s).digest('base64url').slice(0, 24);
const verify = (s, sig) => sign(s) === sig;
const g = createGame({ sign, verify });
const mk = (token, name, w) => {
  const box = { evs: [], wallet: null, pts: null, lobby: null, snaps: [] };
  const conn = { isLocal: false, close() {}, congested: () => false, send: (m) => {
    const o = typeof m === 'string' ? JSON.parse(m) : m;
    if (o.t === 'wallet') box.wallet = o;
    if (o.t === 'pts') box.pts = o;
    if (o.t === 'lobby') box.lobby = o;
    if (o.t === 'snap') box.snaps.push(o);
    if (o.t === 'ev') box.evs.push(o);
  } };
  const h = g.connect(conn);
  box.send = (o) => h.onMessage(JSON.stringify(o));
  box.send({ t: 'hello', token, name, w });
  return box;
};
const tick = (n = 1, move) => { for (let i = 0; i < n; i++) { T += 50; if (move) move(); g.step(); } };
const pOf = (name) => [...g.players.values()].find((p) => p.name === name);

// ---- 財布
const A = mk('tokenPTSA00001', 'A');
if (!A.wallet || A.wallet.p !== 0 || !A.wallet.w) fail('はじめの財布が届かない');
const tok0 = A.wallet.w;
// 書きかえ：ポイントを9999にした token
const [b] = tok0.split('.');
const j = JSON.parse(Buffer.from(b, 'base64url').toString()); j.p = 9999;
const forged = Buffer.from(JSON.stringify(j)).toString('base64url') + '.' + tok0.split('.')[1];
const F = mk('tokenPTSF00001', 'F', forged);
if (F.wallet.p !== 0) fail('書きかえた token が使えてしまった');
// 前の「弾のエフェクト」（wf）は近い銃に入れかえ。もう持っている銃になる・2つが同じ銃になるときは、その値段のポイントを返す
const oldTok = (i, o, e, p) => { const bb = Buffer.from(JSON.stringify({ i, p, o, e, n: 3 })).toString('base64url'); return bb + '.' + sign(bb); };
const O1 = mk('tokenPTSO00001', 'O1', oldTok('oldwf1', 't1,wf1,wf5', { title: 't1', wf: 'wf5' }, 100));
// wf1 → ws3、wf5 も ws3 → 700 返す。つけていた wf5 → ws3 をつける
if (O1.wallet.p !== 800 || O1.wallet.o.join(',') !== 't1,ws3' || O1.wallet.e.ws !== 'ws3' || O1.wallet.e.wf || O1.wallet.e.title !== 't1') fail('弾のエフェクトが銃にならない ' + JSON.stringify(O1.wallet));
const O2 = mk('tokenPTSO00002', 'O2', oldTok('oldwf2', 'ws5,wf2,wf3,wf4', { ws: 'ws5', wf: 'wf2' }, 50));
// wf2 → ws4、wf3 → ws5（持っている）→ 500、wf4 → ws4（2つめ）→ 600。つけている銃 ws5 はそのまま
if (O2.wallet.p !== 1150 || O2.wallet.o.join(',') !== 'ws5,ws4' || O2.wallet.e.ws !== 'ws5' || O2.wallet.e.wf) fail('入れかえ・返すポイント ' + JSON.stringify(O2.wallet));
// 同じ古い token をもう一度：ポイントは1回分だけ
O2.send({ t: 'hello', token: 'tokenPTSO00002', name: 'O2', w: oldTok('oldwf2', 'ws5,wf2,wf3,wf4', { ws: 'ws5', wf: 'wf2' }, 50) });
O2.send({ t: 'wimport', w: O2.wallet.w });
if (pOf('O2').wallet.p !== 1150) fail('古い token を何度も読むとポイントが増える ' + pOf('O2').wallet.p);
// 買う
const pA = pOf('A');
pA.wallet.p = 1000;
A.send({ t: 'buy', id: 't10' });   // 1200：足りない
if (pA.wallet.o.includes('t10') || !A.evs.some((e) => e.k === 'shopNo')) fail('足りないのに買えた／知らせがない');
A.send({ t: 'buy', id: 't1' }); A.send({ t: 'buy', id: 't1' });
if (pA.wallet.p !== 850 || pA.wallet.o.filter((x) => x === 't1').length !== 1) fail('買う・2回目 ' + pA.wallet.p);
if (A.wallet.e.title !== 't1') fail('買った物がつかない');
A.send({ t: 'buy', id: 'la2' });
A.send({ t: 'equip', slot: 'title', id: null });
if (pA.wallet.e.title) fail('はずせない');
A.send({ t: 'equip', slot: 'title', id: 'la2' });   // 場所がちがう
if (pA.wallet.e.title) fail('ちがう場所につけられた');
A.send({ t: 'equip', slot: 'title', id: 't1' });
A.send({ t: 'equip', slot: 'ws', id: 'ws5' });       // 持っていない
if (pA.wallet.e.ws) fail('持っていない物をつけられた');
tick(2);
const lobA = A.lobby.players.find((q) => q.name === 'A');
if (lobA.ti !== 't1') fail('ロビーの一覧に称号がない');
const snapL = A.snaps[A.snaps.length - 1];
const eA = snapL.c.find((e) => e[0] === pA.char.id);
if (eA[11] !== 'la2') fail('ロビーのスナップショットに帽子がない ' + JSON.stringify(eA));
// 引きつぎ：A の token を別の端末（G）で読みこむ
const tokA = A.wallet.w;
const Gx = mk('tokenPTSG00001', 'Gx');
Gx.send({ t: 'wimport', w: tokA });
if (Gx.wallet.p !== pA.wallet.p || !Gx.wallet.o.includes('la2')) fail('引きつぎコードが読めない');
Gx.send({ t: 'wimport', w: 'abc.def' });
if (!Gx.evs.some((e) => e.k === 'walletBad')) fail('まちがったコードの知らせがない');
// つなぎ直し：古い token では、メモリの新しい財布を戻さない
const pAbal = pA.wallet.p;
A.send({ t: 'hello', token: 'tokenPTSA00001', name: 'A', w: tok0 });
if (pA.wallet.p !== pAbal) fail('古い token でポイントが戻った');
// F と Gx は抜ける（試合は A と B だけ）
for (const nm of ['F', 'Gx', 'O1', 'O2']) g.players.delete(pOf(nm).token);

// ---- 試合1：A 保菌者・B 監視員。時間切れで保菌者の勝ち
const B = mk('tokenPTSB00001', 'B');
const pB = pOf('B');
A.send({ t: 'settings', bots: 0, preset: 'custom', time: 120 });
B.send({ t: 'wantWatcher', v: true });
A.send({ t: 'ready', v: true }); B.send({ t: 'ready', v: true });
for (let i = 0; i < 400 && g.G.phase !== 'prep'; i++) tick();
if (pA.choices) A.send({ t: 'pickSym', sym: pA.choices[0] });
A.send({ t: 'pickBlock', block: 'hall' }); B.send({ t: 'pickBlock', block: 'hall' });
for (let i = 0; i < 600 && g.G.phase !== 'game'; i++) tick();
if (pA.role !== 'hazmat' || pB.role !== 'watcher') fail('役がちがう ' + pA.role + pB.role);
// 30秒：A は B のすぐ近く
const near = () => { pB.char.x = pA.char.x + 2; pB.char.z = pA.char.z; };
pA.god = true;
tick(600, near);
const ptA = { ...pA.pt };
console.log('match1 A pt', JSON.stringify(Object.fromEntries(Object.entries(ptA).map(([k, v]) => [k, +v.toFixed(1)]))));
if (ptA.alive < 29 || ptA.alive > 31) fail('生きのこった時間 ' + ptA.alive);
if (ptA.near < 29) fail('近くにいた時間（暴発の間も） ' + ptA.near);
g.G.endsAt = T; tick(2);
if (g.G.phase !== 'result') fail('試合が終わらない ' + g.G.phase);
if (!A.pts || !B.pts) fail('ポイントの知らせがない');
else {
  const expA = Math.round(ptA.alive * PTS.aliveRate + ptA.near * PTS.nearRate + ptA.view * PTS.viewRate + ptA.risky * PTS.riskyRelief + ptA.burst * PTS.burst);
  console.log('A', A.pts.total, A.pts.why, 'exp', expA, '| B', B.pts.total, B.pts.why);
  if (Math.abs(A.pts.total - expA) > 3) fail('保菌者の勝ち100%');
  if (Math.abs(B.pts.total - Math.round(30 * PTS.wTime * PTS.wLoseK)) > 2) fail('監視員の負け75%');
  if (A.wallet.p !== pAbal + A.pts.total) fail('ポイントが財布に入らない');
}
if (!g.G.result.list.some((r) => r.name === 'A' && r.ti === 't1')) fail('結果に称号がない');

// ---- 試合2：B が A を撃って監視員の勝ち（A は50%）
for (let i = 0; i < 400 && g.G.phase !== 'lobby'; i++) tick();
A.send({ t: 'ready', v: true }); B.send({ t: 'ready', v: true });
for (let i = 0; i < 400 && g.G.phase !== 'prep'; i++) tick();
if (pA.choices) A.send({ t: 'pickSym', sym: pA.choices[0] });
A.send({ t: 'pickBlock', block: 'hall' }); B.send({ t: 'pickBlock', block: 'hall' });
for (let i = 0; i < 600 && g.G.phase !== 'game'; i++) tick();
pA.god = false; A.pts = null; B.pts = null;
tick(200);   // 10秒
const ptA2 = { ...pA.pt };
// 撃つ：見通しのよい場所で、A の2m 後ろから
let spot = null;
for (let x = -28; x <= 28 && !spot; x += 1) for (let z = -20; z <= 18 && !spot; z += 1) {
  const [cx, cz] = collide(x, z), [dx, dz] = collide(x, z + 2);
  if (Math.hypot(cx - x, cz - z) > 0.01 || Math.hypot(dx - x, dz - z - 2) > 0.01) continue;
  if (rayWallDist(x, 1.4, z, 0, 0, 1, 3) > 2.5) spot = [x, z];
}
for (const n of g.G.npcs) { n.x = 30; n.z = -20; n.path = []; n.state = 'idle'; n.timer = T + 1e7; }
pA.char.x = spot[0]; pA.char.z = spot[1] + 2; pA.char.seat = -1;
pB.char.x = spot[0]; pB.char.z = spot[1]; pB.shotCdUntil = 0; pB.bullets = 3;
pB.wallet.o.push('ws1'); pB.wallet.e.ws = 'ws1';   // 監視員の銃：レッド
B.send({ t: 'shoot', ox: pB.char.x, oy: 1.4, oz: pB.char.z, dx: 0, dy: -0.05, dz: 1 });
tick(2);
{ const sh = B.evs.filter((e) => e.k === 'shot').pop();   // 撃った知らせに銃（お店）がのる
  if (!sh || sh.g !== 'ws1') fail('撃った知らせに銃がない ' + JSON.stringify(sh)); }
if (pA.alive) fail('撃てなかった');
if (!A.pts || !B.pts) fail('試合2のポイントがない ' + g.G.phase + ' ' + pA.alive + ' ' + JSON.stringify(g.G.result && g.G.result.winner) + ' ' + [...g.players.values()].map((p) => p.name + ':' + p.inGame + p.role).join(','));
else {
  const expA = Math.round((ptA2.alive * PTS.aliveRate + ptA2.near * PTS.nearRate + ptA2.view * PTS.viewRate + ptA2.risky * PTS.riskyRelief + ptA2.burst * PTS.burst) * PTS.caughtK);
  console.log('A', A.pts.total, A.pts.why, 'exp', expA, '| B', B.pts.total, B.pts.why, JSON.stringify(B.pts.rows));
  if (Math.abs(A.pts.total - expA) > 3) fail('撃破されたら50%');
  if (B.pts.total < PTS.wCatch || !/勝ち/.test(B.pts.why)) fail('監視員の撃破と勝ち');
}

// ---- 練習（1人）：3割
const g2 = createGame({ offline: true, sign, verify });
let P = null;
const h2 = g2.connect({ isLocal: true, close() {}, congested: () => false, send: (m) => { const o = typeof m === 'string' ? JSON.parse(m) : m; if (o.t === 'pts') P = o; } });
h2.onMessage(JSON.stringify({ t: 'hello', token: 'tokenPRAC00001', name: 'ひとり' }));
h2.onMessage(JSON.stringify({ t: 'settings', bots: 2, preset: 'custom', time: 60 }));
h2.onMessage(JSON.stringify({ t: 'ready', v: true }));
const me = [...g2.players.values()].find((p) => !p.bot);
for (let i = 0; i < 400 && g2.G.phase !== 'prep'; i++) { T += 50; g2.step(); }
if (me.choices) h2.onMessage(JSON.stringify({ t: 'pickSym', sym: me.choices[0] }));
h2.onMessage(JSON.stringify({ t: 'pickBlock', block: 'hall' }));
for (let i = 0; i < 600 && g2.G.phase !== 'game'; i++) { T += 50; g2.step(); }
me.god = true;
for (let i = 0; i < 200; i++) { T += 50; g2.step(); }
g2.G.endsAt = T; for (let i = 0; i < 3; i++) { T += 50; g2.step(); }
// オフライン（ボットだけ）の試合も練習と同じ3割
if (!P || !/練習/.test(P.why) || Math.abs(P.k - PTS.practiceK * (me.role === 'watcher' ? PTS.wLoseK : 1)) > 0.01) fail('練習は3割 ' + JSON.stringify(P));
else console.log('practice', me.role, P.total, P.why);
// 品物の id が重ならない
if (Object.keys(SHOP_BY_ID).length !== (await import('../../public/shared.js')).SHOP.length) fail('品物の id が重なっている');
console.log(ok ? 'all ok' : 'NG');
