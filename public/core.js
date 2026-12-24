// LIAR のゲーム処理（サーバーとオフライン版で共用）
import {
  TICK_HZ, WALK_SPEED, DASH_SPEED, RULES, SYMPTOMS, SYMPTOM_KEYS, PRESETS, BOXES, SEATS, VENDING, BLOCKS, DOORS,
  segmentBlocked, segBox, rayWallDist, angleDiff, inBox, collide, LOBBY, HALF_W, HALF_D, NPC_MIN, NPC_MAX, drunkAmount, sweepCollide, BODY_GAP, MAX_PLAYERS,
  MAPS, useMap, zoneOf, DECOR, FLYK, groundY, STAND, standDist, PTS, SHOP_BY_ID, SHOP_OLD, shopSlot,
} from './shared.js';

// ------------------------------------------------------------
// ナビゲーション（NPCの移動用グラフ）。マップごとに1回だけ作って、部屋どうしで使い回す
// ------------------------------------------------------------
const NAV_CACHE = new Map();
function buildNav() {
const NODES = [];
for (let x = -HALF_W + 1; x < HALF_W; x += 2) for (let z = -HALF_D + 1; z < HALF_D; z += 2) {
  if (BOXES.some((b) => inBox(x, z, b, 0.55))) continue;
  NODES.push({ x, z, kind: 'grid', adj: [] });
}
// 出入り口の真ん中にも点を置く（エリアの壁をまたぐ道になる）
for (const d of [...DOORS, ...((DECOR && DECOR.navPts) || [])]) {   // navPts：草原の家の扉の内と外
  if (BOXES.some((b) => inBox(d.x, d.z, b, 0.4))) continue;
  NODES.push({ x: d.x, z: d.z, kind: 'grid', adj: [] });
}
const GRID_COUNT = NODES.length;
for (const s of SEATS) { s.node = NODES.length; NODES.push({ x: s.ax, z: s.az, kind: 'seat', seat: s.id, adj: [] }); }
for (const v of VENDING) { v.node = NODES.length; NODES.push({ x: v.ax, z: v.az, kind: 'vend', adj: [] }); }
function clearPath(a, b) {
  return !BOXES.some((bx) => segBox(a.x, a.z, b.x, b.z, bx, 0.42));
}
for (let i = 0; i < NODES.length; i++) for (let j = i + 1; j < NODES.length; j++) {
  const a = NODES[i], b = NODES[j];
  const d = Math.hypot(a.x - b.x, a.z - b.z);
  const lim = (a.kind === 'grid' && b.kind === 'grid') ? 2.9 : 3.2;
  if (d <= lim && clearPath(a, b)) { a.adj.push(j); b.adj.push(i); }
}
// 曲がった壁の裏など、ほかとつながっていない点は使わない（いちばん大きなつながりだけ残す）
{
  const comp = new Array(NODES.length).fill(-1);
  let bestC = -1, bestN = 0;
  for (let i = 0; i < NODES.length; i++) {
    if (comp[i] !== -1) continue;
    const q = [i]; comp[i] = i; let n = 0;
    while (q.length) { const k = q.pop(); n++; for (const m of NODES[k].adj) if (comp[m] === -1) { comp[m] = i; q.push(m); } }
    if (n > bestN) { bestN = n; bestC = i; }
  }
  for (let i = 0; i < NODES.length; i++) if (comp[i] !== bestC) NODES[i].dead = true;
}
const LIVE = [];
for (let i = 0; i < GRID_COUNT; i++) if (!NODES[i].dead) LIVE.push(i);
// エリアごとの点（NPC が行きたがるエリアを選ぶとき用）
const BYZONE = {};
for (const i of LIVE) (BYZONE[zoneOf(NODES[i].x, NODES[i].z)] ||= []).push(i);
return { NODES, GRID_COUNT, LIVE, BYZONE };
}
// そのマップに切りかえて、道のグラフを返す
function navFor(id) {
  useMap(id);
  let n = NAV_CACHE.get(id);
  if (!n) { n = buildNav(); NAV_CACHE.set(id, n); }
  return n;
}

export function createGame(opts = {}) {
const log = opts.log || (() => {});
// ---- ラグ補正：みんなに送った場所を、送った時刻つきで少し前まで覚えておく（id → [[時刻, x, z], ...]）。
//  撃つ・蹴るときは、その人の画面に映っていた時刻（メッセージの vt）の場所で当たりを決める（画面でねらった通りに当たる）
const POS_HIST = new Map();
const HIST_KEEP = 1500;    // 覚えておく長さ（ミリ秒）
const MAX_REWIND = 500;    // さかのぼるのは最大0.5秒まで（通信がとても遅い人でも、それ以上は前の場所にしない）
let histPruneAt = 0;
function recordHist(id, now, x, z) {
  let h = POS_HIST.get(id);
  if (!h) { h = []; POS_HIST.set(id, h); }
  h.push([now, x, z]);
  while (h.length && h[0][0] < now - HIST_KEEP) h.shift();
}
// vt（サーバーの時刻）のときの場所。覚えていなければ今の場所
function histAt(id, vt, x, z) {
  const h = POS_HIST.get(id);
  if (!h || !h.length || !Number.isFinite(vt) || vt >= h[h.length - 1][0]) return [x, z];
  if (vt <= h[0][0]) return [h[0][1], h[0][2]];
  for (let i = h.length - 1; i > 0; i--) {
    const a = h[i - 1], b = h[i];
    if (vt >= a[0]) {
      // 一度に大きく動いた（席に座る・押し出されるなど）ときは、間をとらずに前の場所
      if (Math.hypot(b[1] - a[1], b[2] - a[2]) > 0.6) return [a[1], a[2]];
      const k = (vt - a[0]) / Math.max(1, b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
  }
  return [x, z];
}
// ---- ポイントと買った物（財布）：{ i: 財布の id, p: ポイント, o: 持っている品物の id, e: つけている物（場所 → id）, n: 何回目か } ----
//  サーバーが署名した文字列（token）をブラウザに渡し、端末に保存してもらう（書きかえると署名が合わず、使えない）。
//  引きつぎコード＝この token。署名は opts.sign / opts.verify（server.mjs が秘密の鍵で作る）。オフライン（ブラウザだけ）では簡単な計算
function simpleSign(s) {   // オフライン用（本物のサーバーでは使わない）
  let h1 = 0x811c9dc5, h2 = 0x1234567;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 + c, 2246822519) ^ (h2 >>> 13); }
  return ((h1 >>> 0).toString(36) + (h2 >>> 0).toString(36));
}
const wSign = opts.sign || simpleSign;
const wVerify = opts.verify || ((b, sig) => simpleSign(b) === sig);
const b64e = (s) => btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64d = (s) => atob(s.replace(/-/g, '+').replace(/_/g, '/'));
function walletNew() { return { i: Math.random().toString(36).slice(2, 10), p: 0, o: [], e: {}, n: 0 }; }
function walletToken(w) {
  const b = b64e(JSON.stringify({ i: w.i, p: Math.max(0, Math.round(w.p)), o: w.o.join(','), e: w.e, n: w.n }));
  return b + '.' + wSign(b);
}
// token → 財布（署名がちがう・形がおかしいときは null）
function walletParse(tok) {
  if (typeof tok !== 'string' || tok.length > 4000) return null;
  const k = tok.lastIndexOf('.');
  if (k <= 0) return null;
  const b = tok.slice(0, k), sig = tok.slice(k + 1);
  if (!wVerify(b, sig)) return null;
  let j;
  try { j = JSON.parse(b64d(b)); } catch { return null; }
  if (!j || typeof j.i !== 'string' || !Number.isFinite(j.p) || j.p < 0 || !Number.isFinite(j.n)) return null;
  // 前の「弾のエフェクト」（SHOP_OLD）は近い銃に入れかえる。その銃をもう持っていれば（2つが同じ銃になるときも）値段のポイントを返す
  //  同じ財布からはいつも同じ結果になる（何度読んでもポイントは1回分だけ）
  const raw = String(j.o || '').split(','), o = [];
  let pts = Math.floor(j.p);
  for (const id of raw) {
    const old = SHOP_OLD[id];
    if (old) { if (o.includes(old[0]) || raw.includes(old[0])) pts += old[1]; else o.push(old[0]); }
    else if (SHOP_BY_ID[id] && !o.includes(id)) o.push(id);
  }
  const je = { ...(j.e && typeof j.e === 'object' ? j.e : {}) };
  if (SHOP_OLD[je.wf] && !je.ws) je.ws = SHOP_OLD[je.wf][0];   // 弾のエフェクトだけつけていた人は、その銃をつける
  delete je.wf;
  const e = {};
  for (const [slot, id] of Object.entries(je)) if (SHOP_BY_ID[id] && o.includes(id) && shopSlot(SHOP_BY_ID[id]) === slot) e[slot] = id;
  return { i: j.i.slice(0, 16), p: pts, o, e, n: Math.floor(j.n) };
}
function sendWallet(p) {
  if (!p.conn || !p.wallet) return;
  const w = p.wallet;
  p.conn.send({ t: 'wallet', w: walletToken(w), p: w.p, o: w.o, e: w.e });
}
// 入ってきた token を使うか。メモリの財布があれば、同じ財布でより新しいときだけ（古いのを出してポイントを戻すのを少しふせぐ）
function adoptWallet(p, tok) {
  const w = walletParse(tok);
  if (!w) return false;
  if (!p.wallet || w.i !== p.wallet.i || w.n > p.wallet.n) p.wallet = w;
  return true;
}
// つけている物（ほかの人に見せる）
const eqOf = (p, slot) => (p.wallet && p.wallet.e[slot]) || '';

// メッセージの vt を、今から MAX_REWIND までの間に入れる（なければ今）
const viewTime = (m, now) => (m && Number.isFinite(m.vt) ? Math.max(now - MAX_REWIND, Math.min(now, m.vt)) : now);
// 今のマップの道のグラフ（enterMap で入れかわる）
let NODES, GRID_COUNT, LIVE, BYZONE;
const liveNode = () => LIVE[Math.floor(Math.random() * LIVE.length)];
// NPC がぶらぶら歩く行き先。マップによっては人が集まるエリアがある（LIAR HOME のマーケットホールなど：DECOR.busy）
function wanderNode() {
  const busy = DECOR && DECOR.busy;
  if (busy && Math.random() < 0.4) {
    const ids = Object.keys(busy).filter((k) => BYZONE[k] && BYZONE[k].length);
    const sum = ids.reduce((a, k) => a + busy[k], 0);
    let r = Math.random() * sum;
    for (const k of ids) { r -= busy[k]; if (r <= 0) return BYZONE[k][Math.floor(Math.random() * BYZONE[k].length)]; }
  }
  return liveNode();
}
function nearestNode(x, z) {
  let best = LIVE[0], bd = Infinity;
  for (let i = 0; i < GRID_COUNT; i++) {
    const n = NODES[i];
    if (n.dead) continue;
    const d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d < bd && !segmentBlocked(x, z, n.x, n.z, 0)) { bd = d; best = i; }
  }
  return best;
}
function bfs(from, to) {
  if (from === to) return [to];
  const prev = new Array(NODES.length).fill(-1);
  prev[from] = from;
  const q = [from];
  while (q.length) {
    const n = q.shift();
    for (const m of NODES[n].adj) {
      if (prev[m] !== -1) continue;
      prev[m] = n;
      if (m === to) {
        const path = [m];
        let c = n;
        while (c !== from) { path.unshift(c); c = prev[c]; }
        return path;
      }
      q.push(m);
    }
  }
  return null;
}
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
const CHAT_MAX = 40;   // チャット1回の文字数の上限（main.js の入力欄も同じ）
const newId = () => 'c' + Math.floor(Math.random() * 0xffffffff).toString(16).padStart(8, '0');

// ------------------------------------------------------------
// ゲーム状態
// ------------------------------------------------------------
const players = new Map();   // token -> player
let pidSeq = 1;
const G = {
  phase: 'lobby',
  settings: { preset: 'normal', time: PRESETS.normal.time, npc: PRESETS.normal.npc, watchers: 1, bots: opts.offline ? 2 : 0, mute: false },
  phaseEnd: 0, endsAt: 0, rollCdUntil: 0,
  npcs: [], seatTaken: new Map(), result: null, round: 0,
  map: 'lab',   // 今の試合のマップ（試合が始まるときに settings.map から決まる）
};
G.settings.map = 'lab';
// 監視員の弾の数と、1発回復するまでの秒数（ロビーのPCのマッチ設定で変えられる）
G.settings.bullets = RULES.bulletsMax; G.settings.regen = RULES.bulletRegen;
const bulletsMax = () => G.settings.bullets || RULES.bulletsMax;
const bulletRegen = () => G.settings.regen || RULES.bulletRegen;
// この部屋のマップに切りかえる（サーバーでは部屋がいくつもあるので、処理の入口で毎回呼ぶ）
function enterMap() { ({ NODES, GRID_COUNT, LIVE, BYZONE } = navFor(G.map)); }
enterMap();

function newChar(x, z) {
  return { id: newId(), x, y: 0, z, yaw: rand(-Math.PI, Math.PI), cy: 0, anim: 'idle', dash: false, moving: false, seat: -1 };
}
function randomSpawnInBlock(blockId) {
  const b = BLOCKS.find((k) => k.id === blockId) || pick(BLOCKS);
  const cand = NODES.filter((n, i) => i < GRID_COUNT && !n.dead && zoneOf(n.x, n.z) === b.id);   // エリアの形が四角でなくてもよい（草原）
  const n = cand.length ? pick(cand) : NODES[liveNode()];
  const [x, z] = collide(n.x + rand(-0.8, 0.8), n.z + rand(-0.8, 0.8));
  return { x, z };
}

function lobbySpawn() {
  const [x, z] = collide(rand(-LOBBY.hw + 1.5, LOBBY.hw - 1.5), rand(-LOBBY.hd + 1.5, LOBBY.hd - 2), 0.35, { map: 'lobby' });
  return { x, z };
}
function resetRoundState(p) {
  p.inGame = false; p.role = null; p.sym = null; p.choices = null; p.spawnBlock = null; p.picked = false;
  p.gauge = 0; p.alive = true; p.endureUntil = 0; p.endureCdUntil = 0;
  p.drinkStart = 0; p.drinkCdUntil = 0; p.relCdUntil = 0; p.releasing = false; p.relAnimUntil = 0;
  p.burstUntil = 0; p.bullets = bulletsMax(); p.regenAcc = 0; p.shotCdUntil = 0;
  p.presneezeAt = 0; p.knockAt = 0; p.drainLeft = 0; p.ragdollUntil = 0; p.ragdoll = null; p.beatAt = 0; p.beatN = 0; p.relStrong = false; p.relStart = 0; p.relAnimStrong = false;
  p.relLv = 0; p.enduring = false; p.bdir = 0; p.bnext = 0; p.shotFly = null;
  p.hiccupAt = 0; p.mutterAt = 0; p.soberAt = 0; p.kickCdUntil = 0; p.kickUntil = 0; p.flyUntil = 0; p.flyKick = null; p.mul = 1;
}

function lobbyInfo() {
  return {
    t: 'lobby', phase: G.phase, settings: G.settings,
    players: [...players.values()].map((p) => ({
      pid: p.pid, name: p.name, ready: p.ready, ww: p.wantWatcher, conn: !!p.conn || !!p.bot, host: p.host, inGame: p.inGame, bot: !!p.bot,
      // ロビーの間だけ、キャラの id（頭の上に名前を出すため）。試合中は出さない（だれがどのキャラか分かってしまうので）
      cid: G.phase === 'lobby' ? p.char.id : undefined,
      ti: eqOf(p, 'title') || undefined,   // 称号（お店で買った物）
    })),
  };
}
function broadcast(obj) {
  const s = JSON.stringify(obj);
  for (const p of players.values()) if (p.conn) p.conn.send(s);
}
function broadcastLobby() { broadcast(lobbyInfo()); }

function sendPhase(p) {
  if (!p.conn) return;
  const now = Date.now();
  const msg = { t: 'phase', phase: G.phase, inGame: p.inGame, role: p.role, practice: !!G.practice, quit: !!p.quit, map: G.map,
    mute: (G.phase === 'lobby' ? G.settings.mute : G.mute) ? 1 : 0 };
  if (G.phase === 'prep' && p.inGame) {
    msg.choices = p.choices; msg.sym = p.sym; msg.block = p.spawnBlock; msg.picked = p.picked;
    msg.endsIn = G.phaseEnd - now;
    const inG = [...players.values()].filter((q) => q.inGame);
    msg.info = { players: inG.length, watchers: inG.filter((q) => q.role === 'watcher').length, npc: G.settings.npc, time: G.settings.time };
  }
  if (G.phase === 'countdown' || G.phase === 'game' || G.phase === 'result') {
    msg.endsIn = (G.phase === 'game' ? G.endsAt : G.phaseEnd) - now;
    if (p.inGame) {
      msg.sym = p.sym; msg.charId = p.char.id; msg.alive = p.alive;
      msg.x = p.char.x; msg.z = p.char.z; msg.yaw = p.char.yaw; msg.seat = p.char.seat;
    }
    if (!p.inGame || !p.alive || G.phase === 'result') msg.roster = roster();
    // 保菌者には、ほかの保菌者が誰か教える（白い光で縁どって見せる）
    if (p.inGame && p.role === 'hazmat') msg.mates = [...players.values()].filter((q) => q !== p && q.inGame && q.role === 'hazmat').map((q) => q.char.id);
    // 同じ陣営の仲間の名前（頭の上に出す）。保菌者には保菌者だけ、監視員には監視員だけ
    if (p.inGame && p.role) msg.team = [...players.values()].filter((q) => q !== p && q.inGame && q.role === p.role).map((q) => ({ id: q.char.id, name: q.name, ti: eqOf(q, 'title') || undefined }));
  }
  if (G.phase === 'result') msg.result = G.result;
  if (G.phase === 'lobby') { msg.charId = p.char.id; msg.x = p.char.x; msg.z = p.char.z; msg.yaw = p.char.yaw; }
  p.conn.send(msg);
}
function roster() {
  return [...players.values()].filter((p) => p.inGame).map((p) => ({ charId: p.char.id, name: p.name, role: p.role }));
}

function setPhase(phase) {
  G.phase = phase;
  for (const p of players.values()) sendPhase(p);
  broadcastLobby();
}

// ------------------------------------------------------------
// 接続とメッセージ
// ------------------------------------------------------------
function connect(conn) {
  let p = null;
  const onMessage = (raw) => {
    let m;
    try { m = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return; }
    if (!m || typeof m.t !== 'string') return;
    if (!p) {
      if (m.t !== 'hello') return;
      const token = String(m.token || '').slice(0, 64);
      if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) return;
      p = players.get(token);
      if (p) {
        if (p.conn && p.conn !== conn) p.conn.close();
        p.conn = conn; p.left = false;
        if (m.name) p.name = cleanName(m.name);
      } else {
        const name = cleanName(m.name);
        if (!name) { conn.send({ t: 'needName' }); return; }
        // 満員（最大6人）なら入れない。だれかが抜けたら、もう一度「参加する」で入れる
        if (players.size >= MAX_PLAYERS) { conn.send({ t: 'full', max: MAX_PLAYERS }); log(`満員のため参加できず: ${name}`); return; }
        p = { token, pid: pidSeq++, name, conn, host: false, ready: false, wantWatcher: false, lastSeen: Date.now() };
        resetRoundState(p);
        const s = lobbySpawn();
        p.char = newChar(s.x, s.z);
        players.set(token, p);
        log(`参加: ${name}`);
      }
      p.host = !!conn.isLocal;
      p.lastSeen = Date.now();
      // ポイントと買った物：端末に保存してある token（m.w）を読む。なければ新しい財布
      if (m.w) adoptWallet(p, m.w);
      if (!p.wallet) p.wallet = walletNew();
      conn.send({ t: 'welcome', pid: p.pid, name: p.name, host: p.host, offline: !!opts.offline });
      sendWallet(p);
      sendPhase(p);
      broadcastLobby();
      return;
    }
    p.lastSeen = Date.now();
    handle(p, m);
  };
  const onClose = () => {
    if (p && p.conn === conn) {
      p.conn = null;
      p.lastSeen = Date.now();
      // 「部屋を出る」で出た人は、ロビーならすぐ名簿から消す（試合中は終わってロビーに戻ったときに消す）
      if (G.phase === 'lobby') { p.ready = false; if (p.left) players.delete(p.token); }
      broadcastLobby();
      checkStart();
    }
  };
  return { onMessage: (raw) => { enterMap(); onMessage(raw); }, onClose: () => { enterMap(); onClose(); } };
}
function cleanName(n) {
  return String(n || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 12);
}

function handle(p, m) {
  const now = Date.now();
  switch (m.t) {
    case 'name': { const n = cleanName(m.name); if (n) { p.name = n; broadcastLobby(); } break; }
    case 'buy': onBuy(p, m); break;
    case 'equip': onEquip(p, m); break;
    case 'wimport': {
      // 引きつぎコードを読みこむ：この端末の財布は、コードの財布に置きかわる
      const w = walletParse(String(m.w || '').trim());
      if (!w) { p.conn && p.conn.send({ t: 'ev', k: 'walletBad' }); break; }
      p.wallet = w; sendWallet(p); broadcastLobby();
      break;
    }
    case 'ready': if (G.phase === 'lobby') { p.ready = !!m.v; broadcastLobby(); checkStart(); } break;
    case 'quit': quitMatch(p, '試合から抜けた'); break;
    case 'leave': p.left = true; quitMatch(p, '部屋を出た'); break;   // ≡ →「部屋を出る」（このあと接続が切れる）
    case 'wantWatcher': if (G.phase === 'lobby') { p.wantWatcher = !!m.v; broadcastLobby(); } break;
    case 'settings': if (p.host && G.phase === 'lobby') { applySettings(m); broadcastLobby(); } break;
    case 'pickSym':
      if (G.phase === 'prep' && p.inGame && p.role === 'hazmat' && p.choices && p.choices.includes(m.sym)) {
        p.sym = m.sym; checkPrepDone(); sendPhase(p);
      }
      break;
    case 'pickBlock':
      if (G.phase === 'prep' && p.inGame && BLOCKS.some((b) => b.id === m.block)) {
        p.spawnBlock = m.block; checkPrepDone(); sendPhase(p);
      }
      break;
    case 'st': onState(p, m, now); break;
    case 'pi':
      // 通信の速さを測る（ブラウザの時刻 c をそのまま返す）。1秒に2回まで
      if (p.conn && Number.isFinite(m.c) && now - (p.pingAt || 0) > 450) { p.pingAt = now; p.conn.send({ t: 'po', c: m.c }); }
      break;
    case 'sit': onSit(p); break;
    case 'stand': freeSeat(p); break;
    case 'vend': onVend(p, now); break;
    case 'endureOn':
      // 我慢は押している間だけ（最長 endureTime 秒）。離すと endureCd 秒は使えない
      if (G.phase === 'game' && p.inGame && p.role === 'hazmat' && p.alive && now >= p.burstUntil && now >= p.endureCdUntil && !p.enduring) {
        p.enduring = true; p.endureUntil = now + RULES.endureTime * 1000;
      }
      break;
    case 'endureOff': endEndure(p, now); break;
    case 'relOn': case 'relOff': case 'rel': onRelease(p, m.t, now, m.s); break;
    case 'kick': onKick(p, now, m); break;
    case 'chat': onChat(p, m, now); break;
    case 'rollcall': onRollCall(p, now); break;
    case 'shoot': onShoot(p, m, now); break;
    case 'dbg': if (opts.offline) onDebug(p, m, now); break;
    default: break;
  }
}

function applySettings(m) {
  const s = G.settings;
  if (m.preset && (PRESETS[m.preset] || m.preset === 'custom')) {
    s.preset = m.preset;
    if (PRESETS[m.preset]) { s.time = PRESETS[m.preset].time; s.npc = PRESETS[m.preset].npc; }
  }
  if (s.preset === 'custom') {
    if (Number.isFinite(m.time)) s.time = Math.max(60, Math.min(600, Math.round(m.time / 30) * 30));
    if (Number.isFinite(m.npc)) s.npc = Math.max(NPC_MIN, Math.min(NPC_MAX, Math.round(m.npc / 5) * 5));
  }
  if (Number.isFinite(m.watchers)) s.watchers = Math.max(1, Math.min(4, Math.round(m.watchers)));
  if (typeof m.map === 'string' && MAPS[m.map]) s.map = m.map;
  if (typeof m.mute === 'boolean') s.mute = m.mute;   // ミュートモード（音を出さず、聞こえた方向を画面のはしに出す）
  if (Number.isFinite(m.bullets)) s.bullets = Math.max(1, Math.min(6, Math.round(m.bullets)));
  if (Number.isFinite(m.regen)) s.regen = Math.max(5, Math.min(60, Math.round(m.regen)));
  if (opts.offline && Number.isFinite(m.bots)) { s.bots = Math.max(1, Math.min(MAX_PLAYERS - 1, Math.round(m.bots))); syncBots(); }
}

function canMove(p) {
  if (G.phase === 'lobby') return true;
  if (G.phase === 'game') return p.inGame && p.alive;
  return false;
}

function onState(p, m, now) {
  if (!canMove(p)) return;
  const c = p.char;
  const num = (v, d) => (Number.isFinite(v) ? v : d);
  let x = num(m.x, c.x), z = num(m.z, c.z);
  // 速度の上限チェック（ワープ防止のゆるい制限）
  const dist = Math.hypot(x - c.x, z - c.z);
  if (dist > 6) { x = c.x; z = c.z; }
  const lob = G.phase === 'lobby';
  const lw = lob ? LOBBY.hw : HALF_W, ld = lob ? LOBBY.hd : HALF_D;
  if (!p.bot) {
    // 背中の方向へ動いた（ムーンウォーク）
    const yw = num(m.yaw, c.yaw), mx = x - c.x, mz = z - c.z, md = Math.hypot(mx, mz);
    if (md > 0.01 && (Math.sin(yw) * mx + Math.cos(yw) * mz) / md < -0.7) c.backAt = now;
  }
  c.x = Math.max(-lw, Math.min(lw, x)); c.z = Math.max(-ld, Math.min(ld, z));
  if (p.bot) return;
  c.y = Math.max(0, Math.min(3, num(m.y, 0)));
  c.yaw = num(m.yaw, c.yaw); c.cy = num(m.cy, c.cy);
  c.anim = typeof m.a === 'string' ? m.a.slice(0, 16) : 'idle';
  c.dash = !!m.d && !!m.m; c.moving = !!m.m;
  if (c.seat >= 0 && c.anim !== 'sit') freeSeat(p);
  if (p.drinkStart && now - p.drinkStart < (RULES.drinkBuy + RULES.drinkSip) * 1000 && c.moving) {
    // 飲んでいる途中で動いたら中断
    p.drinkStart = 0;
  }
}

function seatOwner(seatId) { return G.seatTaken.get(seatId); }
function freeSeat(p) {
  const c = p.char;
  if (c.seat >= 0 && G.seatTaken.get(c.seat) === p.char.id) G.seatTaken.delete(c.seat);
  c.seat = -1;
}
function onSit(p) {
  if (!canMove(p)) return;
  const c = p.char;
  let best = null, bd = 1.6;
  for (const s of SEATS) {
    if (G.seatTaken.has(s.id)) continue;
    const d = Math.min(Math.hypot(s.ax - c.x, s.az - c.z), Math.hypot(s.x - c.x, s.z - c.z));
    if (d < bd) { bd = d; best = s; }
  }
  if (!best) { p.conn && p.conn.send({ t: 'ev', k: 'toast', msg: '近くに空いている席がありません' }); return; }
  freeSeat(p);
  c.seat = best.id; G.seatTaken.set(best.id, c.id);
  c.x = best.x; c.z = best.z; c.yaw = best.face; c.anim = 'sit';
  p.conn && p.conn.send({ t: 'ev', k: 'seat', seat: best.id, x: best.x, z: best.z, yaw: best.face });
}
function onVend(p, now) {
  if (!canMove(p)) return;
  const c = p.char;
  const v = VENDING.find((k) => Math.hypot(k.ax - c.x, k.az - c.z) < 1.6);
  if (!v) { p.conn && p.conn.send({ t: 'ev', k: 'toast', msg: '自販機の前で使えます' }); return; }
  if (now < p.drinkCdUntil) { p.conn && p.conn.send({ t: 'ev', k: 'toast', msg: 'まだ飲めません' }); return; }
  const dur = (RULES.drinkBuy + RULES.drinkSip) * 1000;
  if (p.sym === 'drunk' && p.role === 'hazmat') p.soberAt = now + dur;
  p.drinkStart = now;
  p.drinkCdUntil = now + dur + RULES.drinkCd * 1000;
  c.yaw = v.face + Math.PI;
  p.conn && p.conn.send({ t: 'ev', k: 'drink', dur, yaw: c.yaw });
  emitSound('vend', c.x, c.z, { id: c.id });
}
function drinking(p, now) { return p.drinkStart && now - p.drinkStart < (RULES.drinkBuy + RULES.drinkSip) * 1000; }
function drinkActive(p, now) {
  const t0 = p.drinkStart + (RULES.drinkBuy + RULES.drinkSip) * 1000;
  return p.drinkStart && now >= t0 && now < t0 + RULES.drinkEffect * 1000;
}

function endEndure(p, now) {
  if (!p.enduring) return;
  p.enduring = false; p.endureUntil = Math.min(p.endureUntil, now);
  p.endureCdUntil = now + RULES.endureCd * 1000;
}
// lvIn：レベルを選べる症状のレベル（0〜）。ほかの症状では無視
function onRelease(p, kind, now, lvIn = 0) {
  if (G.phase !== 'game' || !p.inGame || p.role !== 'hazmat' || !p.alive || !p.sym) return;
  const S = SYMPTOMS[p.sym];
  if (now < p.burstUntil) return;
  const lv = S.ctrl === 'level' ? Math.max(0, Math.min(S.lv.length - 1, Math.floor(Number(lvIn) || 0))) : 0;
  if (S.type === 'hold') setReleasing(p, kind === 'relOn', now, lv);
  else if (kind === 'rel') {
    if (now < p.relCdUntil) return;
    let amt = S.relAmt || (S.ctrl === 'tap' ? RULES.singleTap : lv ? RULES.singleStrong : RULES.singleWeak);
    if (p.sym === 'curse' && facingWatcher(p)) amt *= 1.5;   // 口悪：監視員に向けるとすっきり
    // ビートボックスはフレーズに合わせて少しずつ減る（drainDur 秒で減りきる）。ほかはすぐ減る
    if (S.drainDur) { p.drainLeft = amt; p.drainRate = amt / S.drainDur[lv]; }
    else p.gauge = Math.max(0, p.gauge - amt);
    p.relCdUntil = now + S.cd * 1000 * (S.rapid ? 0.8 : 1);   // 連打：通信のゆれで弾かれないよう少しゆるく
    p.relAnimUntil = now + (S.relAnim ? S.relAnim[lv] : 1.3) * 1000; p.relAnimStrong = lv > 0;
    if (p.char.seat >= 0) freeSeat(p);
    // 口悪は1回につき1回だけ言う（片手は小さめに「Shut up!」、両手は「Fuck you!」）
    const snd = p.sym === 'curse' ? (lv ? 'curse' : 'curseSoft') : { drunk: 'burp', sneeze: 'sneezeS', beatbox: 'beat', clap: 'clap' }[p.sym];
    if (snd) emitSound(snd, p.char.x, p.char.z, { small: !lv, id: p.char.id });
  }
}
// 長押し発散の開始・終了（プレイヤーもボットもここを通る）
function setReleasing(p, on, now, lv = 0) {
  const S = SYMPTOMS[p.sym], c = p.char;
  if (!S) return;
  if (on) {
    if (!p.releasing) {
      if (now < p.relCdUntil) return;                  // おならは出したあと少し出せない
      p.relStart = now;
      if (S.relStart) p.gauge = Math.max(0, p.gauge - S.relStart);
      if (p.sym === 'fart') emitSound('fartOn', c.x, c.z, { id: c.id });
    }
    p.releasing = true; p.relLv = lv; p.relStrong = lv > 0;
    if (c.seat >= 0) freeSeat(p);
  } else if (p.releasing) {
    p.releasing = false; p.relLv = 0; p.relStrong = false;
    if (S.cd) p.relCdUntil = now + S.cd * 1000;
    if (p.sym === 'fart') {
      emitSound('fartOff', c.x, c.z, { id: c.id, dur: now - p.relStart });
      // 短く押した「プゥ」でも見えるように、おしりを突き出す形を少なくとも FART_SHOW 秒は見せる（ゲージは減らさない）
      p.relAnimUntil = Math.max(p.relAnimUntil || 0, p.relStart + FART_SHOW * 1000); p.relAnimStrong = false;
    }
  }
}
// 長押し発散の減り方（1秒あたり%）
function holdRelief(p, now) {
  const S = SYMPTOMS[p.sym], c = p.char;
  let r = S.lvRate ? S.lvRate[p.relLv || 0] : S.ctrl === 'level' ? (p.relStrong ? RULES.relStrong : RULES.relWeak) : (S.relRate || RULES.relHold);
  if (S.moves) r *= S.moves[Math.floor((now - p.relStart) / 2000) % S.moves.length];
  if (p.sym === 'moonwalk') r = now - (c.backAt || 0) < 500 ? r : 0;  // 進む方向に背を向けて動いている間だけ
  if (p.sym === 'bigbutt') r *= 1.25 - 0.75 * p.gauge / 100;        // 大きいほど戻りにくい
  return r;
}
function facingWatcher(p) {
  const c = p.char;
  for (const w of players.values()) {
    if (!w.inGame || w.role !== 'watcher') continue;
    const dx = w.char.x - c.x, dz = w.char.z - c.z, d = Math.hypot(dx, dz);
    if (d > RULES.nearWatcher) continue;
    if (Math.abs(angleDiff(Math.atan2(dx, dz), c.yaw)) > Math.PI / 3) continue;
    if (!segmentBlocked(c.x, c.z, w.char.x, w.char.z, 1.7)) return true;
  }
  return false;
}

// ロビーのチャット：40文字まで。1秒に1回・10秒に5回まで。名前と一緒に全員へ（頭の上の吹き出しとログに出る）
function onChat(p, m, now) {
  if (G.phase !== 'lobby' || p.bot || typeof m.text !== 'string') return;
  const text = m.text.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
  if (!text) return;
  p.chatTimes = (p.chatTimes || []).filter((t) => now - t < 10000);
  if (p.chatTimes.length >= 5 || now - (p.chatTimes[p.chatTimes.length - 1] || 0) < 1000) return;
  p.chatTimes.push(now);
  broadcast({ t: 'ev', k: 'chat', id: p.char.id, name: p.name, text });
}
// キックで蹴れる相手：試合中は保菌者と NPC（監視員には当たらない。ユーザーの希望「NPC も飛ぶように」）。ロビーではだれでも
// vt：蹴った人の画面に映っていた時刻（ラグ補正。その時の場所で当たりを決める）
function kickTargets(p, now, vt = now) {
  const lob = G.phase === 'lobby', cand = [];
  for (const q of players.values()) {
    if (q === p || now < (q.ragdollUntil || 0)) continue;
    if (lob ? (q.conn || q.bot) : (q.inGame && q.alive && q.role === 'hazmat' && now >= q.burstUntil)) {
      const [x, z] = histAt(q.char.id, vt, q.char.x, q.char.z);
      cand.push({ q, x, z });
    }
  }
  if (G.phase === 'game') for (const n of G.npcs) {
    if (now < (n.ragUntil || 0)) continue;
    const [x, z] = histAt(n.id, vt, n.x, n.z);
    cand.push({ n, x, z });
  }
  return cand;
}
// 当たった相手を吹っ飛ばす（人・ボットは knockDown、NPC は knockNpc）
function knockTarget(o, ux, uz, now) { if (o.n) knockNpc(o.n, ux, uz, now); else knockDown(o.q, ux, uz, now); }
// キック（保菌者。ロビーでは誰でも）。ジャンプ中なら飛び蹴り（m.fly）
function onKick(p, now, m = {}) {
  if (!canMove(p)) return;
  if (G.phase === 'game' && (p.role !== 'hazmat' || now < p.burstUntil)) return;
  if (now < (p.kickCdUntil || 0)) return;
  if (m.fly) { startFlyKick(p, now, m); return; }
  p.kickCdUntil = now + RULES.kickCd * 1000; p.kickUntil = now + 650;
  const c = p.char, fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  const lob = G.phase === 'lobby';
  const cand = kickTargets(p, now, viewTime(m, now));
  let best = null, bd = RULES.kickRange;
  for (const o of cand) {
    const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz);
    if (d < 0.05 || d > bd || (dx * fx + dz * fz) / d < 0.45) continue;
    bd = d; best = o;
  }
  broadcast({ t: 'ev', k: 'kick', id: c.id, hit: !!best });
  emitSound(best ? 'kickHit' : 'kickSwing', c.x, c.z, { small: !best });
  if (best && hasBots() && !lob) for (const w of players.values()) if (w.bot && w.role === 'watcher' && w.inGame) noteKick(w, c, now);
  if (!best) return;
  knockTarget(best, (best.x - c.x) / bd, (best.z - c.z) / bd, now);
}
// 当たった人は、人形のように脱力して蹴られた方向（ux, uz）へ吹っ飛び、あおむけに倒れてから起き上がる
function knockDown(q, ux, uz, now) {
  q.ragdollUntil = now + RULES.ragdollTime * 1000;
  q.stumbleUntil = 0; q.kickUntil = 0; q.flyUntil = 0; q.flyKick = null;
  if (G.phase !== 'lobby') { setReleasing(q, false, now); freeSeat(q); if (drinking(q, now)) q.drinkStart = 0; }
  q.char.yaw = Math.atan2(-ux, -uz);   // 蹴った人の方を向いたまま、背中から飛ぶ
  if (q.conn) q.conn.send({ t: 'ev', k: 'ragdoll', dx: ux, dz: uz });
  else q.ragdoll = { ux, uz, t0: now, done: 0 };
}
// 飛び蹴り：叫びながら前へ水平に飛び（FLYK.air 秒）、床に落ちて丸まり、起き上がる（FLYK.end 秒）
//  飛んでいる間に近づいた相手に当たる（stepFlyKick）。動き（位置）は本人の端末が決める
function startFlyKick(p, now, m) {
  const c = p.char;
  const yaw = Number.isFinite(m.yaw) ? m.yaw : c.yaw;
  p.kickCdUntil = now + FLYK.end * 1000; p.flyUntil = now + FLYK.end * 1000; p.kickUntil = 0;
  p.flyKick = { t0: now, yaw, hit: false, landed: false, vd: now - viewTime(m, now) };   // vd：画面が何ミリ秒前を映しているか
  if (G.phase !== 'lobby') { setReleasing(p, false, now); freeSeat(p); }
  broadcast({ t: 'ev', k: 'kick', id: c.id, hit: false, fly: 1 });
  emitSound('flyKick', c.x, c.z, { id: c.id });
}
function stepFlyKick(p, now) {
  const f = p.flyKick;
  if (!f) return;
  const t = (now - f.t0) / 1000, c = p.char;
  if (t >= FLYK.end || !canMove(p)) { p.flyKick = null; return; }
  if (!f.landed && t >= FLYK.air) { f.landed = true; emitSound('flyLand', c.x, c.z, { id: c.id }); }
  if (f.hit || t > FLYK.air + 0.12) return;
  const fx = Math.sin(f.yaw), fz = Math.cos(f.yaw);
  let best = null, bd = FLYK.reach;
  for (const o of kickTargets(p, now, now - (f.vd || 0))) {
    const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz);
    if (d > bd || (d > 0.3 && (dx * fx + dz * fz) / d < 0.2)) continue;   // 前にいる相手だけ（重なるほど近ければ向きは問わない）
    bd = d; best = o;
  }
  if (!best) return;
  f.hit = true;
  broadcast({ t: 'ev', k: 'kick', id: c.id, hit: true, fly: 1 });
  emitSound('kickHit', c.x, c.z, {});
  if (hasBots() && G.phase !== 'lobby') for (const w of players.values()) if (w.bot && w.role === 'watcher' && w.inGame) noteKick(w, c, now);
  knockTarget(best, fx, fz, now);   // 飛んできた向きへ吹っ飛ぶ
}
// 蹴られた NPC：保菌者と同じように、蹴られた向きへ背中から吹っ飛び（RULES.ragdollDist・ragdollFly）、あおむけに落ちてから起き上がる（ragdollTime）。
//  座っていた・自販機で飲んでいた・敬礼しかけていたのもやめる。起き上がったら、近くの道の点から次の行き先へ
function knockNpc(n, ux, uz, now) {
  if (n.seat >= 0) { const s = SEATS[n.seat]; if (s && G.seatTaken.get(s.id) === n.id) G.seatTaken.delete(s.id); n.seat = -1; }
  else if (n.goal && n.goal.type === 'seat' && G.seatTaken.get(n.goal.seat) === n.id) G.seatTaken.delete(n.goal.seat);
  n.rag = { ux, uz, t0: now, done: 0 };   // 座っていた人も、そこから当たり判定ありで飛ぶ（人のプレイヤーと同じ）
  n.ragUntil = now + RULES.ragdollTime * 1000;
  n.saluteAt = 0; n.saluteUntil = 0; n.flinchUntil = 0; n.stumbleUntil = 0; n.knockUntil = 0;
  n.yaw = Math.atan2(-ux, -uz);   // 蹴った人の方を向いたまま、背中から飛ぶ
  n.state = 'idle'; n.path = []; n.goal = { type: 'node' }; n.anim = 'ragdoll';
}
function moveNpcRag(n, now) {
  const r = n.rag;
  if (now >= n.ragUntil) { n.rag = null; n.state = 'idle'; n.timer = now + rand(200, 700); return false; }
  const u = Math.min(1, (now - r.t0) / (RULES.ragdollFly * 1000)), d = RULES.ragdollDist * (1 - (1 - u) * (1 - u));
  const step = d - r.done; r.done = d;
  if (step > 0) {
    [n.x, n.z] = sweepCollide(n.x, n.z, n.x + r.ux * step, n.z + r.uz * step, 0.35);
  }
  n.anim = 'ragdoll';
  return true;
}
// ボットが蹴られて飛んでいる間の動き（人はブラウザ側で動かす）
function moveRagdollBot(p, now) {
  const r = p.ragdoll, c = p.char;
  if (!r) return false;
  if (now >= (p.ragdollUntil || 0)) { p.ragdoll = null; if (G.phase === 'lobby') c.anim = 'idle'; return false; }
  const u = Math.min(1, (now - r.t0) / (RULES.ragdollFly * 1000)), d = RULES.ragdollDist * (1 - (1 - u) * (1 - u));
  const step = d - r.done; r.done = d;
  if (step > 0) {
    const opt = G.phase === 'lobby' ? { map: 'lobby' } : {};
    [c.x, c.z] = sweepCollide(c.x, c.z, c.x + r.ux * step, c.z + r.uz * step, 0.35, opt);
    if (p.walker) { p.walker.x = c.x; p.walker.z = c.z; }
  }
  c.moving = false; c.dash = false;
  if (G.phase === 'lobby') c.anim = 'ragdoll';
  return true;
}

// 撃たれて吹っ飛ぶ体（人もボットもサーバーが動かす。撃たれた人はもう自分では動けない）
function flyShot(p, now) {
  const r = p.shotFly, c = p.char;
  const u = Math.min(1, (now - r.t0) / (RULES.ragdollFly * 1000)), d = RULES.ragdollDist * (1 - (1 - u) * (1 - u));
  const step = d - r.done; r.done = d;
  if (step > 0) {
    [c.x, c.z] = sweepCollide(c.x, c.z, c.x + r.ux * step, c.z + r.uz * step, 0.35);
    if (p.walker) { p.walker.x = c.x; p.walker.z = c.z; }
  }
  c.moving = false; c.dash = false;
  if (u >= 1) p.shotFly = null;
}

function onRollCall(p, now) {
  if (G.phase !== 'game' || p.role !== 'watcher' || !p.inGame) return;
  if (now < G.rollCdUntil) return;
  G.rollCdUntil = now + RULES.rollCd * 1000;
  G.lastRoll = now;
  for (const q of players.values()) {
    if (!q.bot || q.role !== 'hazmat') continue;
    q.rollHandled = false; q.rollReactAt = now + rand(400, 1000); q.rollForget = Math.random() < 0.1;
  }
  // NPCは「Hey!」を聞いてから0.5秒ほどで敬礼する（人が少し遅れても目立ちにくいように、0.4秒から変えた）
  for (const n of G.npcs) {
    if (n.state === 'sit' || n.state === 'standup' || now < n.knockUntil || n.rag) continue;
    n.saluteAt = now + RULES.npcSaluteDelay * 1000 + rand(0, 80);
  }
  broadcast({ t: 'ev', k: 'hey', x: p.char.x, z: p.char.z });
}

function onShoot(p, m, now) {
  if (G.phase !== 'game' || p.role !== 'watcher' || !p.inGame) return;
  if (now < p.shotCdUntil || p.bullets <= 0) return;
  const c = p.char;
  let { ox, oy, oz, dx, dy, dz } = m;
  if (![ox, oy, oz, dx, dy, dz].every(Number.isFinite)) return;
  if (Math.hypot(ox - c.x, oz - c.z) > 4.5) return;
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl; dy /= dl; dz /= dl;
  p.shotCdUntil = now + RULES.shotCd * 1000;
  // 射程は監視員の位置から10m
  const startT = Math.max(0, (c.x - ox) * dx + (c.z - oz) * dz);
  const maxT = startT + RULES.shootRange;
  const wallT = rayWallDist(ox, oy, oz, dx, dy, dz, maxT);
  let hitT = wallT, hit = null;
  const test = (obj, x, z, isDown) => {
    // 円柱（半径 RULES.shotRadius、高さ RULES.shotHeight。倒れている場合は低い）との交差
    const h = isDown ? 0.6 : RULES.shotHeight;
    const fx = ox - x, fz = oz - z;
    const a = dx * dx + dz * dz;
    if (a < 1e-9) return;
    const b = 2 * (fx * dx + fz * dz);
    const cc = fx * fx + fz * fz - RULES.shotRadius * RULES.shotRadius;
    const disc = b * b - 4 * a * cc;
    if (disc < 0) return;
    const sq = Math.sqrt(disc);
    for (const t of [(-b - sq) / (2 * a), (-b + sq) / (2 * a)]) {
      if (t < startT - 1.5 || t >= hitT) continue;
      const y = oy + dy * t, g = groundY(x, z);   // 丘の上の人は、その地面から
      if (y >= g && y <= g + h) { hitT = t; hit = obj; return; }
    }
  };
  // 監視員の画面に映っていた時刻（vt）の場所で当たりを決める（ラグ補正。ボットの弾は今の場所）
  const vt = viewTime(m, now);
  for (const q of players.values()) {
    if (!q.inGame || q === p || !q.alive) continue;
    const [hx, hz] = histAt(q.char.id, vt, q.char.x, q.char.z);
    test({ kind: 'player', p: q }, hx, hz, false);
  }
  for (const n of G.npcs) { const [hx, hz] = histAt(n.id, vt, n.x, n.z); test({ kind: 'npc', n }, hx, hz, now < n.knockUntil || (!!n.rag && now - n.rag.t0 > 400)); }
  const ex = ox + dx * hitT, ey = oy + dy * hitT, ez = oz + dz * hitT;
  // b：何か（壁・床・人・物）に当たった（弾がそこで弾ける）。0 なら射程の先まで飛んで消える。id：撃った監視員（銃の反動を描く）
  broadcast({ t: 'ev', k: 'shot', id: c.id, ox: c.x, oy: groundY(c.x, c.z) + 1.4, oz: c.z, ex, ey, ez, g: eqOf(p, 'ws') || undefined, hit: hit ? 1 : 0, b: hitT < maxT - 1e-3 ? 1 : 0 });
  if (hit && hit.kind === 'player' && hit.p.role === 'hazmat' && hit.p.god) {
    hit.p.conn && hit.p.conn.send({ t: 'ev', k: 'toast', msg: '撃たれた！（テスト：捕まらない設定）' });
  } else if (hit && hit.kind === 'player' && hit.p.role === 'hazmat') {
    const q = hit.p;
    if (p.pt) p.pt.catch++;
    setReleasing(q, false, now); q.alive = false; q.enduring = false; q.endureUntil = 0; freeSeat(q);
    // 撃たれた保菌者は、キックされたときのように撃たれた向きへ吹っ飛び、あおむけに倒れる（起き上がらない）
    const hl = Math.hypot(dx, dz) || 1, ux = dx / hl, uz = dz / hl;
    q.ragdoll = null; q.ragdollUntil = 0; q.burstUntil = 0;
    q.char.yaw = Math.atan2(-ux, -uz); q.char.y = 0; q.char.seat = -1;
    q.shotFly = { ux, uz, t0: now, done: 0 };
    const last = ![...players.values()].some((o) => o.inGame && o.role === 'hazmat' && o.alive);
    if (last) G.lastCatchAt = now;
    broadcast({ t: 'ev', k: 'caught', name: q.name, id: q.char.id, x: q.char.x, z: q.char.z, ux, uz, last, ts: now });   // ts：吹っ飛びはじめた時刻（サーバーの時計。ブラウザは締めのカメラで同じ式から体の場所を出す）
    sendPhase(q);
    checkWin();
  } else {
    p.bullets -= 1;
    // NPC に当たったら、倒れずに少しよろけるだけ（座っている NPC はそのまま）
    if (hit && hit.kind === 'npc' && hit.n.state !== 'sit' && !hit.n.rag) { hit.n.flinchUntil = now + 700; hit.n.saluteUntil = 0; }
  }
}

// ------------------------------------------------------------
// フェーズ進行
// ------------------------------------------------------------
function activePlayers() { return [...players.values()].filter((p) => p.conn || p.bot); }

function checkStart() {
  if (G.phase !== 'lobby') return;
  const act = activePlayers();
  if (!act.length || !act.every((p) => p.ready)) return;
  if (act.length < 2) { if (!opts.offline && !act[0].bot) startPractice(act[0]); return; }
  G.practice = false;
  startPrep(act);
}

// 練習モード：1人で準備完了したら、ボットを相手に試合をする（終わったらボットは帰る）
function startPractice(p) {
  G.practice = true;
  const bots = [];
  // 監視員を希望したら保菌者のボット2人、そうでなければ監視員のボット1人
  const n = p.wantWatcher ? 2 : 1;
  for (let i = 0; i < n; i++) { const b = addBot(); b.practice = true; bots.push(b); }
  log(`練習モード開始: ${p.name}`);
  startPrep([p, ...bots], 1);
}

function startPrep(list, wFixed) {
  G.round++;
  G.map = MAPS[G.settings.map] ? G.settings.map : 'lab'; enterMap();
  G.mute = !!G.settings.mute;   // 試合の間は、始まったときの設定のまま
  for (const p of players.values()) resetRoundState(p);
  for (const p of players.values()) p.quit = false;
  const n = list.length;
  G.matchHumans = list.filter((p) => !p.bot).length;   // 抜けた人が半分以上なら試合を止める
  const wCount = wFixed || Math.max(1, Math.min(G.settings.watchers, n - 1));
  const vol = shuffle(list.filter((p) => p.wantWatcher));
  // 監視員の枠が余ったら、ボットを優先して割り当てる
  const rest = [...shuffle(list.filter((p) => !p.wantWatcher && p.bot)), ...shuffle(list.filter((p) => !p.wantWatcher && !p.bot))];
  const watchers = vol.slice(0, wCount);
  while (watchers.length < wCount) watchers.push(rest.shift());
  for (const p of list) {
    p.inGame = true;
    p.role = watchers.includes(p) ? 'watcher' : 'hazmat';
    if (p.role === 'hazmat') p.choices = shuffle([...SYMPTOM_KEYS]).slice(0, 2);
    p.char = newChar(0, 0);
    p.ready = false;
    if (p.bot) { if (p.role === 'hazmat') p.sym = pick(p.choices); p.spawnBlock = pick(BLOCKS).id; }
  }
  G.phaseEnd = Date.now() + RULES.prepTime * 1000;
  log(`準備フェーズ開始（${n}人、監視員${wCount}人）`);
  setPhase('prep');
}

function checkPrepDone() {
  if (G.phase !== 'prep') return;
  const list = [...players.values()].filter((p) => p.inGame);
  if (list.every((p) => p.spawnBlock && (p.role === 'watcher' || p.sym))) startCountdown();
}

function startCountdown() {
  const now = Date.now();
  G.seatTaken.clear();
  for (const p of players.values()) {
    if (!p.inGame) continue;
    if (p.role === 'hazmat' && !p.sym) p.sym = pick(p.choices);
    if (!p.spawnBlock) p.spawnBlock = pick(BLOCKS).id;
    p.picked = true;
    const s = randomSpawnInBlock(p.spawnBlock);
    p.char = newChar(s.x, s.z);
    p.gauge = 0;
    if (p.bot) initWalker(p);
  }
  spawnNpcs(G.settings.npc);
  G.rollCdUntil = 0;
  G.phaseEnd = now + (RULES.countdownLead + RULES.countdown) * 1000;   // 前の間のあとに 3・2・1
  setPhase('countdown');
}

function startGame() {
  G.endsAt = Date.now() + G.settings.time * 1000;
  G.gameStartAt = Date.now();
  for (const p of players.values()) ptReset(p);
  log('ゲーム開始');
  setPhase('game');
}

function checkWin() {
  if (G.phase !== 'game') return;
  const hz = [...players.values()].filter((p) => p.inGame && p.role === 'hazmat');
  if (hz.length && hz.every((p) => !p.alive)) endGame('watcher');
}

function endGame(winner) {
  G.result = {
    winner, practice: !!G.practice,
    list: [...players.values()].filter((p) => p.inGame || p.quit).map((p) => ({
      name: p.name, role: p.role, sym: p.sym ? SYMPTOMS[p.sym].name : '', alive: p.alive, quit: !!p.quit, ti: eqOf(p, 'title') || undefined,
    })),
  };
  G.phaseEnd = Date.now() + (RULES.resultTime + (G.lastCatchAt && Date.now() - G.lastCatchAt < 1000 ? RULES.finaleTime : 0)) * 1000;   // 最後の保菌者が撃たれたときは締めのカメラのぶん長く
  awardPoints(winner);
  log(`ゲーム終了：${winner === 'hazmat' ? '保菌者の勝ち' : winner === 'watcher' ? '監視員の勝ち' : '中断'}`);
  setPhase('result');
}

// 試合から抜ける（メニューから・部屋を出た・長く切れたまま）
function inMatch() { return G.phase === 'prep' || G.phase === 'countdown' || G.phase === 'game'; }
function quitMatch(p, why) {
  if (!p.inGame || !inMatch()) return;
  p.inGame = false; p.quit = true; p.alive = false; p.ready = false; p.releasing = false;
  log(`${why}: ${p.name}`);
  sendPhase(p);   // 抜けた人は試合が終わるまで観戦
  checkQuit();
}
function checkQuit() {
  if (!inMatch()) return;
  const quits = [...players.values()].filter((p) => p.quit && !p.bot).length;
  const humans = G.matchHumans || 1;
  if (quits * 2 >= humans) { endGame('none'); return; }   // 半数以上が抜けたら中断
  const inG = [...players.values()].filter((p) => p.inGame);
  if (!inG.some((p) => p.role === 'hazmat')) { endGame('watcher'); return; }
  if (!inG.some((p) => p.role === 'watcher')) { endGame('hazmat'); return; }
  for (const p of players.values()) sendPhase(p);   // みんなの名簿を新しくする
  if (G.phase === 'prep') checkPrepDone(); else checkWin();
}

function backToLobby() {
  G.npcs = [];
  G.seatTaken.clear();
  for (const [tok, p] of [...players]) if (p.practice) players.delete(tok);
  G.practice = false;
  for (const p of players.values()) {
    p.quit = false;
    resetRoundState(p);
    p.ready = !!p.bot;
    const s = lobbySpawn();
    p.char = newChar(s.x, s.z);
    if (p.bot) initWalker(p);
  }
  setPhase('lobby');
}


// ------------------------------------------------------------
// ボット（オフライン確認用）
// ------------------------------------------------------------
let botSeq = 1;
const BOT_NAMES = ['ボットA', 'ボットB', 'ボットC', 'ボットD', 'ボットE'];
function hasBots() { for (const p of players.values()) if (p.bot) return true; return false; }
function syncBots() {
  if (!opts.offline) return;
  const want = Math.max(1, Math.min(MAX_PLAYERS - 1, G.settings.bots ?? 2));
  const bots = [...players.values()].filter((p) => p.bot);
  while (bots.length < want) bots.push(addBot());
  while (bots.length > want) { const b = bots.pop(); players.delete(b.token); }
  broadcastLobby();
}
function addBot() {
  const i = botSeq++;
  const token = 'botplayer' + i;
  const used = new Set([...players.values()].map((p) => p.name));
  const name = BOT_NAMES.find((n) => !used.has(n)) || 'ボット' + i;
  const p = { token, pid: pidSeq++, name, conn: null, bot: true, host: false, ready: true, wantWatcher: false, lastSeen: Date.now() };
  resetRoundState(p);
  const s = lobbySpawn();
  p.char = newChar(s.x, s.z);
  initWalker(p);
  players.set(token, p);
  return p;
}
function initWalker(p) {
  const c = p.char, now = Date.now();
  p.walker = {
    id: c.id, x: c.x, z: c.z, yaw: c.yaw, path: [], goal: null, state: 'idle', timer: now + rand(300, 1500),
    nextLook: now + rand(3000, 12000), saluteUntil: 0, knockUntil: 0, seat: -1, anim: 'idle', noSit: p.role === 'watcher', bot: p,
  };
  p.sus = new Map(); p.nextRoll = now + rand(12000, 22000); p.aimAt = 0; p.aimId = null; p.repathAt = 0;
  p.relThreshold = rand(45, 70); p.panicUntil = 0; p.rollHandled = true; p.relTarget = 10;
}
function lobbyWander(p, dt, now) {
  const c = p.char;
  if (!p.lw) p.lw = { tx: c.x, tz: c.z, until: now + rand(500, 2500) };
  const w = p.lw;
  const dx = w.tx - c.x, dz = w.tz - c.z, d = Math.hypot(dx, dz);
  if (d < 0.1) {
    c.anim = 'idle'; c.moving = false;
    if (now > w.until) { const s = lobbySpawn(); w.tx = s.x; w.tz = s.z; w.until = now + rand(1500, 5000); }
    return;
  }
  const step = Math.min(d, WALK_SPEED * dt);
  const [nx, nz] = collide(c.x + (dx / d) * step, c.z + (dz / d) * step, 0.35, { map: 'lobby' });
  if (Math.hypot(nx - c.x, nz - c.z) < step * 0.3) { w.tx = c.x; w.tz = c.z; }
  c.x = nx; c.z = nz;
  c.yaw += angleDiff(Math.atan2(dx, dz), c.yaw) * Math.min(1, dt * 8);
  c.anim = 'walk'; c.moving = true;
}
function mirrorWalker(p, dash) {
  const w = p.walker, c = p.char;
  c.x = w.x; c.z = w.z; c.yaw = w.yaw; c.y = 0;
  let a = w.anim;
  if (a === 'walk' && dash) a = 'run';
  if (a === 'knock') a = 'idle';
  c.anim = a; c.moving = w.anim === 'walk'; c.dash = !!dash && c.moving;
  c.seat = w.seat;
  if (p.role !== 'watcher') c.cy = w.yaw;
}
// 暴発で滑り回る：壁や人にぶつかると跳ね返り、ときどき向きが変わる
function bounceMove(c, p, sp, dt, now) {
  if (now > (p.bnext || 0)) { p.bdir += rand(-1.2, 1.2); p.bnext = now + rand(900, 2200); }
  const vx = Math.sin(p.bdir), vz = Math.cos(p.bdir);
  const nx = c.x + vx * sp * dt, nz = c.z + vz * sp * dt;
  const [cx, cz] = collide(nx, nz);
  let bx = vx, bz = vz, hit = false;
  if (Math.hypot(cx - c.x, cz - c.z) < sp * dt * 0.5) {
    // どちらの向きでぶつかったかを調べて反射
    const [ax] = collide(nx, c.z), [, az] = collide(c.x, nz);
    if (Math.abs(ax - nx) > 1e-3) bx = -vx;
    if (Math.abs(az - nz) > 1e-3) bz = -vz;
    if (bx === vx && bz === vz) { bx = -vx; bz = -vz; }
    hit = true;
  }
  // 人やNPCにぶつかっても跳ね返る
  for (const o of bumpTargets(c)) {
    const dx = c.x - o.x, dz = c.z - o.z, d = Math.hypot(dx, dz);
    if (d > 0.01 && d < 0.6 && (vx * dx + vz * dz) < 0) {
      const dot = bx * dx / d + bz * dz / d;
      bx -= 2 * dot * dx / d; bz -= 2 * dot * dz / d; hit = true; break;
    }
  }
  if (hit) { p.bdir = Math.atan2(bx, bz) + rand(-0.5, 0.5); p.bnext = now + rand(700, 1600); }
  else { c.x = cx; c.z = cz; }
}
function bumpTargets(c) {
  const out = [];
  for (const q of players.values()) if (q.inGame && q.char !== c && q.alive !== false) out.push(q.char);
  for (const n of G.npcs) out.push(n);
  return out;
}
function botHazmat(p, dt, now) {
  const w = p.walker, c = p.char, S = SYMPTOMS[p.sym];
  if (!p.alive || !S) return;
  if (now < p.burstUntil) {
    // 暴発中の強制移動（ムーンウォーク・ブレイクダンスは速く滑って跳ね返る）
    let sp = 0;
    if (p.sym === 'moonwalk' || p.sym === 'breakdance') {
      bounceMove(c, p, p.sym === 'moonwalk' ? 2.6 : 2.3, dt, now);
      if (p.sym === 'moonwalk') c.yaw = p.bdir + Math.PI;
    } else if (p.sym === 'bigbutt') sp = 0.45;
    else if (p.sym === 'drunk') sp = 0.9; else if (p.sym === 'curse') sp = 0.9;
    if (p.sym === 'drunk' && !p.soberAt) {
      // 這って自販機へ向かう
      const v = VENDING.reduce((a, k) => (Math.hypot(k.ax - c.x, k.az - c.z) < Math.hypot(a.ax - c.x, a.az - c.z) ? k : a));
      if (Math.hypot(v.ax - c.x, v.az - c.z) < 1.2) { onVend(p, now); }
      else c.yaw += angleDiff(Math.atan2(v.ax - c.x, v.az - c.z), c.yaw) * Math.min(1, dt * 2);
    } else if (p.sym === 'curse') c.yaw += Math.sin(now / 700) * dt * 1.5;
    if (sp) {
      const nx = c.x + Math.sin(c.yaw) * sp * dt, nz = c.z + Math.cos(c.yaw) * sp * dt;
      const [cx, cz] = collide(nx, nz);
      if (Math.hypot(cx - c.x, cz - c.z) < Math.abs(sp) * dt * 0.4) c.yaw += Math.PI;
      c.x = cx; c.z = cz;
    }
    if (w.seat >= 0) { npcLeaveSeat(w); }
    w.x = c.x; w.z = c.z; w.yaw = c.yaw; w.path = []; w.state = 'idle'; w.timer = p.burstUntil + 400; w.saluteUntil = 0;
    c.anim = 'idle'; c.moving = false; c.dash = false;
    return;
  }
  // 点呼への反応（人間らしく少し遅れる。たまに忘れる）
  if (!p.rollHandled && now >= p.rollReactAt) {
    p.rollHandled = true;
    if (w.state !== 'sit' && w.state !== 'standup' && !p.rollForget) w.saluteUntil = now + RULES.saluteTime * 1000;
  }
  // 発散：見られていないときに
  if (!p.releasing) {
    if (p.gauge > p.relThreshold && !p.x2 && w.state !== 'sit' && w.state !== 'standup' && now >= w.saluteUntil && !drinking(p, now)) {
      // レベルを選べる症状は、たいてい弱め（たまに強く）
      const lv = S.ctrl === 'level' ? (Math.random() < 0.6 ? 0 : 1 + Math.floor(Math.random() * (S.lv.length - 1))) : 0;
      if (S.type === 'hold') { setReleasing(p, true, now, lv); p.relTarget = rand(5, 25); }
      else if (S.rapid) { p.clapStreak = true; p.relTarget = rand(5, 25); }   // 拍手：何回か続けてたたく
      else if (now >= p.relCdUntil) onRelease(p, 'rel', now, lv);
    }
    if (p.clapStreak) {
      if (p.gauge <= p.relTarget || p.x2) { p.clapStreak = false; p.relThreshold = rand(45, 75); }
      else if (now >= p.relCdUntil + rand(0, 120)) onRelease(p, 'rel', now, 0);
    }
  } else if (p.gauge <= p.relTarget || (p.x2 && Math.random() < 0.04)) {
    setReleasing(p, false, now); p.relThreshold = rand(45, 75);
  }
  // 我慢
  if (p.gauge > 93 && now >= p.endureCdUntil) { p.endureUntil = now + RULES.endureTime * 1000; p.endureCdUntil = now + RULES.endureCd * 1000; }
  // あせってダッシュ（不自然な動き）
  if (p.gauge > 80 && p.x2 && now > p.panicUntil + 5000 && Math.random() < 0.01) p.panicUntil = now + rand(800, 1800);
  const panic = now < p.panicUntil && !p.clapStreak;   // 拍手中は走らない
  if (p.releasing && S.type === 'hold' && (p.sym === 'moonwalk' || p.sym === 'breakdance' || S.still)) {
    // ムーンウォークは後ろへ滑り、ブレイクダンス・拍手はその場で発散
    if (p.sym === 'moonwalk') {
      // 背中の方向へ滑る。ぶつかったら向きを変える
      const [cx, cz] = collide(c.x - Math.sin(c.yaw) * 1.0 * dt, c.z - Math.cos(c.yaw) * 1.0 * dt);
      if (Math.hypot(cx - c.x, cz - c.z) < 0.4 * dt) c.yaw += rand(1.5, 3);
      else c.backAt = now;
      c.x = cx; c.z = cz; w.x = cx; w.z = cz; w.yaw = c.yaw;
    }
    if (w.seat >= 0) npcLeaveSeat(w);
    c.anim = 'idle'; c.moving = p.sym === 'moonwalk'; c.dash = false;
    return;
  }
  if (p.releasing && w.seat >= 0) npcLeaveSeat(w);
  updateNpc(w, dt * (panic ? DASH_SPEED / WALK_SPEED : 1), now);
  mirrorWalker(p, panic);
}
// 見えている情報（監視員ボット用）。中身が人かNPCかは使わない
function observe(now) {
  const list = [];
  for (const q of players.values()) {
    if (!q.inGame || q.role !== 'hazmat') continue;
    const c = q.char, bursting = now < q.burstUntil;
    let glow = 0, butt = 1, sway = 0, flags = 0;
    if (q.alive) {
      if (q.sym === 'bulb') glow = bursting ? 1 : Math.max(0, (q.gauge - 30) / 70) * (q.releasing ? 0.35 : 1);
      if (q.sym === 'bigbutt') butt = bursting ? 2.6 : 1 + (q.gauge / 100) * 1.4;
      if (q.sym === 'drunk') sway = bursting ? 1 : drunkAmount(q.gauge);
      if (now < q.endureUntil) flags |= 1;
    }
    list.push({ id: c.id, x: c.x, z: c.z, anim: playerAnim(q, now), glow, butt, sway, flags, dead: !q.alive });
  }
  for (const n of G.npcs) list.push({ id: n.id, x: n.x, z: n.z, anim: n.anim, glow: 0, butt: 1, sway: 0, flags: 0, dead: false });
  return list;
}
function noteKick(w, c, now) {
  const dx = c.x - w.char.x, dz = c.z - w.char.z, d = Math.hypot(dx, dz);
  if (d > RULES.viewDist || segmentBlocked(w.char.x, w.char.z, c.x, c.z, 1.7)) return;
  if (d > 4 && Math.abs(angleDiff(Math.atan2(dx, dz), w.char.cy)) > RULES.viewHalfAngle) return;
  w.sus.set(c.id, (w.sus.get(c.id) || 0) + 3);
}
function botHear(s, x, z) {
  if (!['fartOn', 'fart', 'burp', 'sneezeS', 'presneeze', 'beat', 'hiccup', 'curse', 'curseSoft', 'wiggle', 'bulbShake'].includes(s)) return;
  const obs = observe(Date.now());
  for (const p of players.values()) {
    if (!p.bot || p.role !== 'watcher' || !p.inGame) continue;
    if (Math.hypot(p.char.x - x, p.char.z - z) > 9) continue;
    const near = obs.filter((o) => !o.dead && Math.hypot(o.x - x, o.z - z) < 2.5);
    for (const o of near) p.sus.set(o.id, (p.sus.get(o.id) || 0) + (s === 'presneeze' ? 0.5 : s === 'beat' ? 1.0 : 1.4) / near.length);
  }
}
function botWatcher(p, dt, now, obs) {
  const w = p.walker, c = p.char;
  let visible = 0;
  const sinceRoll = now - (G.lastRoll || -1e9);
  for (const o of obs) {
    if (o.dead) continue;
    const dx = o.x - c.x, dz = o.z - c.z, d = Math.hypot(dx, dz);
    let seen = false;
    if (d < 4) seen = true;
    else if (d <= RULES.viewDist && Math.abs(angleDiff(Math.atan2(dx, dz), c.cy)) <= RULES.viewHalfAngle) seen = true;
    if (!seen || segmentBlocked(c.x, c.z, o.x, o.z, 1.7)) continue;
    visible++;
    const a = o.anim || '';
    let s = 0;
    if (a.startsWith('burst:')) s += 8;
    else if (a.startsWith('relX:')) s += 6;
    else if (a.startsWith('relS:')) s += 4.5;
    else if (a.startsWith('rel:')) s += 3;
    if (a === 'kick') s += 4;
    if (a === 'run' || a === 'jump') s += 1.6;
    if (o.glow > 0.3) s += o.glow * 2.5;
    if (o.butt > 1.3) s += (o.butt - 1) * 2;
    if (o.sway > 0.3) s += o.sway * 2;
    if (o.flags & 1) s += 1.2;
    const salMs = RULES.saluteTime * 1000;
    if (sinceRoll > 900 && sinceRoll < salMs - 300 && !['salute', 'sit', 'standup', 'knock', 'down', 'drink'].includes(a) && !a.startsWith('burst')) s += 3;
    if (a === 'salute' && sinceRoll > salMs + 1500) s += 2;
    if (d > 12) s *= 0.6;
    if (s > 0) p.sus.set(o.id, (p.sus.get(o.id) || 0) + s * dt);
  }
  for (const [id, v] of p.sus) { const nv = v * (1 - 0.1 * dt); if (nv < 0.05) p.sus.delete(id); else p.sus.set(id, nv); }
  // 点呼
  if (now >= G.rollCdUntil && now >= p.nextRoll && visible >= 3) { onRollCall(p, now); p.nextRoll = now + rand(22000, 40000); }
  // いちばん怪しい相手
  let tgt = null, best = 5.5;
  for (const [id, v] of p.sus) {
    if (v <= best) continue;
    const o = obs.find((x) => x.id === id && !x.dead);
    if (o) { best = v; tgt = o; }
  }
  if (tgt) {
    const dx = tgt.x - c.x, dz = tgt.z - c.z, d = Math.hypot(dx, dz) || 0.01;
    const los = !segmentBlocked(c.x, c.z, tgt.x, tgt.z, 0.9);
    c.yaw += angleDiff(Math.atan2(dx, dz), c.yaw) * Math.min(1, dt * 6); c.cy = c.yaw;
    if (!los) {
      if (!w.path.length || now > p.repathAt) {
        w.path = bfs(nearestNode(c.x, c.z), nearestNode(tgt.x, tgt.z)) || [];
        w.state = 'walk'; w.goal = { type: 'chase' }; p.repathAt = now + 1500;
      }
      updateNpc(w, dt * (DASH_SPEED / WALK_SPEED), now);   // 監視員はいつもダッシュ
      mirrorWalker(p, true); c.cy = c.yaw;
      return;
    }
    if (d > 8.5) {
      const sp = DASH_SPEED;
      const [cx, cz] = collide(c.x + (dx / d) * sp * dt, c.z + (dz / d) * sp * dt);
      c.x = cx; c.z = cz;
      c.anim = 'run'; c.moving = true; c.dash = true;
    } else {
      c.anim = 'idle'; c.moving = false; c.dash = false;
      if (p.aimId !== tgt.id) { p.aimId = tgt.id; p.aimAt = now + rand(700, 1400); }
      if (now >= p.aimAt && p.bullets > 0 && now >= p.shotCdUntil) {
        const ay = Math.atan2(dx, dz) + (Math.random() - 0.5) * 0.22;
        const gy = groundY(c.x, c.z), ty = groundY(tgt.x, tgt.z);
        const dy = (ty + 1.0 - (gy + 1.5)) / d + (Math.random() - 0.5) * 0.06;
        onShoot(p, { ox: c.x, oy: gy + 1.5, oz: c.z, dx: Math.sin(ay), dy, dz: Math.cos(ay) }, now);
        p.sus.set(tgt.id, best * 0.35);
        p.aimId = null; p.aimAt = now + 900;
      }
    }
    w.x = c.x; w.z = c.z; w.yaw = c.yaw; w.path = []; w.state = 'idle'; w.timer = now + 600;
    return;
  }
  p.aimId = null;
  updateNpc(w, dt * (DASH_SPEED / WALK_SPEED), now);
  mirrorWalker(p, true);
  c.cy = (w.anim === 'look' || w.anim === 'idle') ? w.yaw + Math.sin(now / 900) * 0.9 : w.yaw;
}
// テスト用（オフラインのみ）
function onDebug(p, m, now) {
  if (G.phase !== 'game' || !p.inGame) return;
  if (p.role === 'hazmat') {
    if (m.k === 'burst' && p.alive && now >= p.burstUntil) startBurst(p, now);
    if (m.k === 'gauge') p.gauge = Math.min(100, p.gauge + (Number(m.v) || 30));
    if (m.k === 'sym' && SYMPTOMS[m.sym]) { setReleasing(p, false, now); p.relCdUntil = 0; p.sym = m.sym; p.burstUntil = 0; p.releasing = false; p.gauge = 0; p.soberAt = 0; broadcast({ t: 'ev', k: 'burstEnd', id: p.char.id }); sendPhase(p); }
  }
  if (m.k === 'reload' && p.role === 'watcher') p.bullets = bulletsMax();
  if (m.k === 'god' && opts.offline) p.god = !!m.v;
}

// ------------------------------------------------------------
// NPC
// ------------------------------------------------------------
function spawnNpcs(count) {
  G.npcs = [];
  for (let i = 0; i < count; i++) {
    const node = liveNode();
    const n = NODES[node];
    const [x, z] = collide(n.x + rand(-1, 1), n.z + rand(-1, 1));
    const npc = {
      id: newId(), x, z, yaw: rand(-Math.PI, Math.PI), node, path: [], goal: null,
      state: 'walk', timer: 0, nextLook: Date.now() + rand(3000, 15000), saluteUntil: 0, knockUntil: 0,
      seat: -1, anim: 'walk',
    };
    npcNewGoal(npc);
    G.npcs.push(npc);
  }
}
function npcNewGoal(n) {
  const r = Math.random();
  let target = null, goal = null;
  if (!n.noSit && r < 0.18) {
    const free = SEATS.filter((s) => !G.seatTaken.has(s.id));
    if (free.length) { const s = pick(free); target = s.node; goal = { type: 'seat', seat: s.id }; G.seatTaken.set(s.id, n.id); }
  } else if (!n.noSit && r < 0.24) {
    const v = pick(VENDING); target = v.node; goal = { type: 'vend', v };
  }
  if (target === null) { target = wanderNode(); goal = { type: 'node' }; }
  const from = nearestNode(n.x, n.z);
  const path = bfs(from, target);
  if (!path) {
    if (goal.type === 'seat') G.seatTaken.delete(goal.seat);
    n.path = []; n.goal = { type: 'node' }; n.state = 'idle'; n.timer = Date.now() + 1000; return;
  }
  n.path = path; n.goal = goal; n.state = 'walk';
}
// 席から立ち上がりはじめる（ふつうに席を離れるとき。押された・暴発などで急に離れるときは npcLeaveSeat）
function npcStandUp(n, now) {
  if (n.seat < 0) { npcLeaveSeat(n); return; }
  n.state = 'standup'; n.anim = 'standup'; n.standAt = now; n.timer = now + STAND.time * 1000;
}
function npcLeaveSeat(n) {
  if (n.seat >= 0) {
    const s = SEATS[n.seat];
    if (G.seatTaken.get(s.id) === n.id) G.seatTaken.delete(s.id);
    n.x = s.ax; n.z = s.az; n.seat = -1;
    n.state = 'idle'; n.timer = Date.now() + 500;
  } else if (n.goal && n.goal.type === 'seat') {
    if (G.seatTaken.get(n.goal.seat) === n.id) G.seatTaken.delete(n.goal.seat);
    n.goal = { type: 'node' };
  }
}
function updateNpc(n, dt, now) {
  if (n.rag && moveNpcRag(n, now)) return;   // 蹴られて飛んでいる・倒れている・起き上がっている
  if (now < n.knockUntil) { n.anim = 'knock'; return; }
  if (now < (n.flinchUntil || 0)) { n.anim = 'flinch'; return; }
  if (now < (n.stumbleUntil || 0)) { n.anim = 'stumble'; return; }
  if (n.saluteAt && now >= n.saluteAt) { n.saluteUntil = n.saluteAt + RULES.saluteTime * 1000; n.saluteAt = 0; }
  if (now < n.saluteUntil) { n.anim = 'salute'; return; }
  switch (n.state) {
    case 'walk': {
      if (!n.path.length) { npcArrive(n, now); return; }
      if (now > n.nextLook && n.goal.type === 'node') {
        n.state = 'look'; n.timer = now + rand(2000, 3000); n.nextLook = now + rand(8000, 15000); n.anim = 'look'; return;
      }
      if (npcStuck(n, now)) return;
      const tgt = NODES[n.path[0]];
      const dx = tgt.x - n.x, dz = tgt.z - n.z;
      const d = Math.hypot(dx, dz);
      const step = WALK_SPEED * dt;
      // 着いた：すぐそば、または点の上にだれかが立っていて1.1m まで来た（その人に向かって押し合わない）、
      //  または通りすぎるだけの点のそばに、ほかの人がいる（同じ点をめざす2人が、よけ合いながらその点のまわりを回りつづけていた）
      if (d <= Math.max(step, 0.2) || (d < 1.1 && standingNear(tgt.x, tgt.z, 0.7, n)) || (d < 1.0 && n.path.length > 1 && anyoneNear(tgt.x, tgt.z, 0.8, n))) {
        if (d <= step) { n.x = tgt.x; n.z = tgt.z; }
        n.path.shift();
        if (!n.path.length) { npcArrive(n, now); return; }
        break;
      }
      // 前にいる人をよける（npcSteer）。壁にはめりこまない
      let fx = dx / d, fz = dz / d;
      const [side, slow] = npcSteer(n, fx, fz, now);
      if (side) {
        // 点のすぐそばでは、よけ方を弱める（点のまわりをぐるぐる回らないように）
        const k = Math.max(-1.2, Math.min(1.2, side)) * 0.9 * Math.min(1, d / 0.8), vx = fx + fz * k, vz = fz - fx * k, l = Math.hypot(vx, vz);
        fx = vx / l; fz = vz / l;
      }
      [n.x, n.z] = collide(n.x + fx * step * slow, n.z + fz * step * slow);
      n.yaw += angleDiff(Math.atan2(fx, fz), n.yaw) * Math.min(1, dt * 8);
      n.anim = 'walk';
      break;
    }
    case 'look': n.anim = 'look'; if (now > n.timer || npcMakeWay(n, dt, now)) { if (n.path.length) n.state = 'walk'; else npcNewGoal(n); } break;
    case 'idle': n.anim = 'idle'; if (now > n.timer || npcMakeWay(n, dt, now)) npcNewGoal(n); break;
    case 'sit': n.anim = 'sit'; if (now > n.timer) npcStandUp(n, now); break;
    case 'standup': {
      // 席から立ち上がる（STAND.time 秒。プレイヤーと同じ）：体を席から前へ。終わったら席の前の点まで歩いてから次へ
      const s = SEATS[n.seat];
      if (!s) { n.state = 'idle'; n.timer = now + 300; break; }
      const d = standDist(Math.min(1, (now - n.standAt) / (STAND.time * 1000)));
      n.anim = 'standup'; n.yaw = s.face; n.x = s.x + Math.sin(s.face) * d; n.z = s.z + Math.cos(s.face) * d;
      if (now >= n.timer) {
        if (G.seatTaken.get(s.id) === n.id) G.seatTaken.delete(s.id);
        n.seat = -1; n.path = [s.node]; n.goal = { type: 'stood' }; n.state = 'walk';
      }
      break;
    }
    case 'vend': n.anim = 'drink'; if (now > n.timer) { n.state = 'idle'; n.timer = now + 500; } break;
    default: n.state = 'idle'; break;
  }
}
// ---- NPC が「だんご」にならないように（2026-12-24。ユーザー：「NPC 達がだんごになる現象をやめさせたい」）----
//  前は、行き先の点へまっすぐ歩くだけで人をよけず、押し合い（separateBodies）で止まってしまい、狭い所・止まっている人のまわりに
//  何人もつかえて固まっていた。
//  ・npcSteer：進む向きの前 1.8m・左右 0.8m にいる人をよける（前から来る人・止まっている人。相手が右なら左へ、真ん前なら右へ）。
//    同じ向きに歩いている人はよけずに、近いと少しゆっくり後ろにつく
//  ・点の上にだれかが立っていたら、その手前（1.1m）で着いたことにする
//  ・行き先に着いたとき、すぐそばに人が立っていたら、となりの点まで歩いてから止まる（2回まで）
//  ・npcStuck：歩いているのに1秒で0.35m も進めないのが2回続いたら次の点へとばし、4回続いたらその場であきらめて行き先を選び直す
//  ボット（保菌者の walker）も同じ動き（見分けの手がかりにしない）
// 見る先の長さは歩く速さに合わせる（同じ時間だけ先を見る。1.8m/秒のときに1.8m）
const STEER_K = WALK_SPEED / 1.8, AHEAD = 1.8 * STEER_K;
function npcSteer(n, fx, fz, now) {
  let side = 0, slow = 1;
  const rx = fz, rz = -fx;   // 進む向きの右
  const check = (o, moving, oyaw) => {
    const ox = o.x - n.x, oz = o.z - n.z, along = ox * fx + oz * fz;
    if (along <= 0.05 || along > AHEAD) return;
    const lat = ox * rx + oz * rz;
    if (Math.abs(lat) > 0.8) return;
    const w = (1 - along / AHEAD) * (1 - Math.abs(lat) / 0.8);
    if (moving && Math.sin(oyaw) * fx + Math.cos(oyaw) * fz > 0.7) { if (along < 0.9 * STEER_K) slow = Math.min(slow, 0.55 + (along / STEER_K) * 0.4); return; }
    side += (lat > 0.06 ? -1 : 1) * w;
    if (along < 0.7 * STEER_K && Math.abs(lat) < 0.45) slow = Math.min(slow, 0.5);
    if (!moving && along < 0.9 * STEER_K && Math.abs(lat) < 0.5 && o.state !== undefined) o.blockedAt = now;   // 止まっている NPC が道をふさいでいる（npcMakeWay）
  };
  for (const o of G.npcs) if (o !== n && !o.rag) check(o, o.state === 'walk', o.yaw);
  for (const p of players.values()) if (p.inGame && p.alive !== false && p.char && p.walker !== n) check(p.char, !!p.char.moving, p.char.yaw);
  return [side * 1.6, slow];
}
// そこ（半径 r）に、止まっている人がいるか（自分 self はのぞく）
function standingNear(x, z, r, self) {
  for (const o of G.npcs) if (o !== self && o.state !== 'walk' && (o.x - x) ** 2 + (o.z - z) ** 2 < r * r) return true;
  for (const p of players.values()) if (p.inGame && p.alive !== false && p.char && p.walker !== self && !p.char.moving && (p.char.x - x) ** 2 + (p.char.z - z) ** 2 < r * r) return true;
  return false;
}
// そこ（半径 r）に、だれか（歩いていても）がいるか（自分 self はのぞく）
function anyoneNear(x, z, r, self) {
  for (const o of G.npcs) if (o !== self && !o.rag && (o.x - x) ** 2 + (o.z - z) ** 2 < r * r) return true;
  for (const p of players.values()) if (p.inGame && p.alive !== false && p.char && p.walker !== self && (p.char.x - x) ** 2 + (p.char.z - z) ** 2 < r * r) return true;
  return false;
}
// 立ち止まっている NPC の前で、歩いている人が0.8秒つかえていたら、早めに歩きだして道をあける
function npcMakeWay(n, dt, now) {
  if (n.blockedAt && now - n.blockedAt < 300) n.blockT = (n.blockT || 0) + dt; else n.blockT = 0;
  if (n.blockT < 0.8) return false;
  n.blockT = 0; n.blockedAt = 0;
  return true;
}
function npcStuck(n, now) {
  if (n.prog && now - n.prog.t < 1000) return false;
  const moved = n.prog ? Math.hypot(n.x - n.prog.x, n.z - n.prog.z) : 1;
  n.stuck = moved < 0.35 ? (n.stuck || 0) + 1 : 0;
  n.prog = { x: n.x, z: n.z, t: now };
  if (n.stuck >= 4) {   // あきらめて、その場で止まってから行き先を選び直す
    if (n.goal && n.goal.type === 'seat' && G.seatTaken.get(n.goal.seat) === n.id) G.seatTaken.delete(n.goal.seat);
    n.path = []; n.goal = { type: 'done' }; n.state = 'look'; n.anim = 'look'; n.timer = now + rand(800, 1800); n.stuck = 0;
    return true;
  }
  if (n.stuck >= 2 && n.path.length > 1) {   // 次の点へとばす（壁ごしでなければ）
    const b = NODES[n.path[1]];
    if (!segmentBlocked(n.x, n.z, b.x, b.z, 0)) n.path.shift();
  }
  return false;
}
function npcArrive(n, now) {
  const g = n.goal || { type: 'node' };
  if (g.type === 'seat') {
    const s = SEATS[g.seat];
    // プレイヤーに取られていたら諦める
    if (G.seatTaken.get(s.id) !== n.id) { n.state = 'idle'; n.timer = now + 500; return; }
    n.seat = s.id; n.x = s.x; n.z = s.z; n.yaw = s.face;
    n.state = 'sit'; n.timer = now + rand(10000, 20000);
  } else if (g.type === 'stood') {
    // 立ち上がって席の前の点まで来た：少し立ち止まってから次へ
    n.state = 'idle'; n.timer = now + rand(200, 600); n.goal = { type: 'done' }; n.path = [];
  } else if (g.type === 'vend') {
    n.yaw = g.v.face + Math.PI;
    n.state = 'vend'; n.timer = now + (RULES.drinkBuy + RULES.drinkSip) * 1000;
    if (n.bot) { n.bot.char.x = n.x; n.bot.char.z = n.z; onVend(n.bot, now); }
    else emitSound('vend', n.x, n.z, { id: n.id });
  } else {
    // すぐそばに人が立っていたら、となりの点まで歩いてから止まる（かたまらないように。2回まで）
    if (g.type === 'node' && (g.spread || 0) < 2 && standingNear(n.x, n.z, 1.0, n)) {
      const here = nearestNode(n.x, n.z), adj = (NODES[here] ? NODES[here].adj : []).filter((j) => j < GRID_COUNT && !NODES[j].dead && !standingNear(NODES[j].x, NODES[j].z, 1.2, n));
      if (adj.length) { n.path = [adj[Math.floor(Math.random() * adj.length)]]; n.goal = { type: 'node', spread: (g.spread || 0) + 1 }; n.state = 'walk'; return; }
    }
    n.state = 'look'; n.timer = now + rand(2000, 3000); n.nextLook = now + rand(8000, 15000);
    n.goal = { type: 'done' };
    n.path = [];
  }
}

// ------------------------------------------------------------
// 保菌者のゲージ
// ------------------------------------------------------------
function emitSound(s, x, z, extra = {}) {
  broadcast({ t: 'ev', k: 'snd', s, x, z, ...extra });
  if (hasBots() && G.phase === 'game') botHear(s, x, z);
}

function startBurst(p, now) {
  const S = SYMPTOMS[p.sym];
  if (p.pt && G.phase === 'game') p.pt.burst++;
  setReleasing(p, false, now);
  p.burstUntil = now + S.burst * 1000;
  p.gauge = 100; p.drainLeft = 0; p.releasing = false; p.enduring = false; p.endureUntil = 0; p.drinkStart = 0; p.soberAt = 0;
  p.flyUntil = 0; p.flyKick = null;   // 飛び蹴りの途中なら、暴発が先
  p.bdir = c0Yaw(p) + Math.PI;
  freeSeat(p);
  broadcast({ t: 'ev', k: 'burst', id: p.char.id, sym: p.sym, dur: S.burst * 1000, x: p.char.x, z: p.char.z });
  // くしゃみは「はっ…はっ…」のあと、ハクションの瞬間（RULES.sneezeAt 秒後）に周りを吹き飛ばす
  if (p.sym === 'sneeze') p.knockAt = now + RULES.sneezeAt * 1000;
}

function sneezeKnock(p) {
  {
    const R = RULES.sneezeRadius;
    for (const n of G.npcs) {
      const dx = n.x - p.char.x, dz = n.z - p.char.z, d = Math.hypot(dx, dz);
      if (d > 0.01 && d < R) {
        npcLeaveSeat(n);
        [n.x, n.z] = sweepCollide(n.x, n.z, n.x + (dx / d) * RULES.sneezeKnock, n.z + (dz / d) * RULES.sneezeKnock);
        n.stumbleUntil = Date.now() + 700; n.yaw = Math.atan2(-dx, -dz);
        const nn = nearestNode(n.x, n.z);
        if (n.path.length) n.path = bfs(nn, n.path[n.path.length - 1]) || [];
      }
    }
    for (const q of players.values()) {
      if (q === p || !q.inGame || !q.conn) continue;
      const dx = q.char.x - p.char.x, dz = q.char.z - p.char.z, d = Math.hypot(dx, dz);
      if (d > 0.01 && d < R) q.conn.send({ t: 'ev', k: 'knock', dx: (dx / d) * RULES.sneezeKnock, dz: (dz / d) * RULES.sneezeKnock });
    }
  }
}

function updateHazmat(p, dt, now, watchers, frenzy) {
  if (p.knockAt && now >= p.knockAt) { p.knockAt = 0; if (p.alive && p.sym === 'sneeze') sneezeKnock(p); }
  if (!p.alive || !p.sym) return;
  if (!p.conn && !p.bot) return; // 切断中はゲージを止める
  const S = SYMPTOMS[p.sym];
  const c = p.char;
  const pt = G.phase === 'game' ? p.pt : null;   // ポイント（試合の間だけ数える）
  // 監視員の近く（near）・視界の中（seen）。どちらかならゲージ2倍。ポイントは別々に数える（暴発の間も）
  let near = false, seen = false;
  for (const w of watchers) {
    const dx = c.x - w.char.x, dz = c.z - w.char.z;
    const d = Math.hypot(dx, dz);
    if (d <= RULES.nearWatcher) near = true;
    if (!seen && d <= RULES.viewDist) {
      const ang = Math.atan2(dx, dz);
      if (Math.abs(angleDiff(ang, w.char.cy)) <= RULES.viewHalfAngle &&
          !segmentBlocked(w.char.x, w.char.z, c.x, c.z, 1.7)) seen = true;
    }
    if (near && seen) break;
  }
  const watched = near || seen;
  if (pt) { pt.alive += dt; if (near) pt.near += dt; if (seen) pt.view += dt; }
  // 酔っぱらいは自販機のドリンクで酔いが抜ける（暴発もここで終わる）
  if (p.soberAt && now >= p.soberAt) {
    p.soberAt = 0; p.gauge = 0;
    if (now < p.burstUntil) { p.burstUntil = 0; broadcast({ t: 'ev', k: 'burstEnd', id: c.id }); }
  }
  if (now < p.burstUntil) return;
  if (p.burstUntil && now >= p.burstUntil) { p.burstUntil = 0; p.gauge = 0; }
  if (p.releasing && S.maxHold && now - p.relStart > S.maxHold * 1000) setReleasing(p, false, now);
  if (p.enduring && now >= p.endureUntil) endEndure(p, now);

  let mul = (c.dash ? RULES.dashMul : 1) * (watched ? RULES.watchMul : 1) * (frenzy ? RULES.frenzyMul : 1);
  mul = Math.min(RULES.maxMul, mul);
  // 発散している間は、ゲージは上がらない（症状暴走や監視員の近くでも、発散したぶんだけ減る）
  //  長押しの症状は実際に減っている間（ムーンウォークは後ろ歩きの間だけ）、1回ずつの症状は動きの間
  const relief = p.releasing && S.type === 'hold' ? holdRelief(p, now) : 0;
  const relieving = relief > 0 || p.drainLeft > 0 || (S.type !== 'hold' && now < p.relAnimUntil);
  // 我慢している間もゲージは上がらない（暴発もしない）
  const enduring = now < p.endureUntil;
  let rate = relieving || enduring ? 0 : RULES.gaugeBase * S.rate * mul * (drinkActive(p, now) ? 0.5 : 1);
  rate -= relief;
  const g0 = p.gauge;
  p.gauge = Math.max(0, Math.min(100, p.gauge + rate * dt));
  if (p.drainLeft > 0) { const d = Math.min(p.drainLeft, p.drainRate * dt); p.drainLeft -= d; p.gauge = Math.max(0, p.gauge - d); }
  // バレそうな発散：監視員の近く・視界の中で、発散してゲージがへったぶん
  if (pt && watched && relieving && p.gauge < g0) pt.risky += g0 - p.gauge;
  p.x2 = watched || frenzy; p.mul = mul;

  if (p.gauge >= 100 && !enduring) { startBurst(p, now); return; }

  if (p.sym === 'sneeze' && p.gauge > 50 && now > p.presneezeAt) {
    emitSound('presneeze', c.x, c.z);
    p.presneezeAt = now + rand(3000, 5000);
  }
  if (p.sym === 'drunk' && p.gauge > 35 && now > p.hiccupAt) {
    if (p.hiccupAt) emitSound('hiccup', c.x, c.z, { small: p.gauge < 70 });
    p.hiccupAt = now + rand(3500, 7000) * (1.4 - p.gauge / 100);
  }
  if (p.releasing && now > p.mutterAt) {
    const snd = { bigbutt: 'wiggle', bulb: 'bulbShake' }[p.sym];
    if (snd) emitSound(snd, c.x, c.z, { small: !p.relStrong });
    p.mutterAt = now + 900;
  }
}

const REL_ANIM = ['rel:', 'relS:', 'relX:'];
const FART_SHOW = 0.7;   // おならの短押しでも、この秒数は動きを見せる（main.js の releaseUp と同じ）
function c0Yaw(p) { return p.char.yaw || 0; }
function playerAnim(p, now) {
  const c = p.char;
  if (G.phase === 'game' || G.phase === 'countdown' || G.phase === 'result') {
    if (!p.alive) return 'down';
    if (now < p.burstUntil) return 'burst:' + p.sym;
    if (now < (p.ragdollUntil || 0)) return 'ragdoll';
    if (now < (p.flyUntil || 0)) return 'flykick';
    if (drinking(p, now)) return 'drink';
    if (now < (p.stumbleUntil || 0)) return 'stumble';
    if (now < (p.kickUntil || 0)) return 'kick';
    if (p.sym && p.releasing && SYMPTOMS[p.sym].type === 'hold') return REL_ANIM[p.relLv || 0] + p.sym;
    if (p.sym && now < p.relAnimUntil) return (p.relAnimStrong ? 'relS:' : 'rel:') + p.sym;
  }
  return c.anim || 'idle';
}

// ------------------------------------------------------------
// メインループ
// ------------------------------------------------------------
let lastTick = Date.now();
function tick() {
  const now = Date.now();
  const dt = Math.min(0.2, (now - lastTick) / 1000);
  lastTick = now;

  if (G.phase === 'lobby') {
    for (const [tok, p] of players) {
      if (!p.conn && !p.bot && (p.left || now - p.lastSeen > 60000)) { players.delete(tok); broadcastLobby(); }
      if (p.bot && !moveRagdollBot(p, now)) lobbyWander(p, dt, now);
    }
  }
  if (inMatch()) {
    for (const p of players.values()) if (p.inGame && !p.bot && !p.conn && now - p.lastSeen > 30000) quitMatch(p, '接続が切れたまま');
  }
  if (G.phase === 'lobby') {
    // （上でロビーの処理は済み）
  } else if (G.phase === 'prep') {
    if (now >= G.phaseEnd) startCountdown();
  } else if (G.phase === 'countdown') {
    // カウントダウンの間は NPC も動かない（座っている NPC はそのまま）
    for (const n of G.npcs) if (n.state !== 'sit') n.anim = 'idle';
    if (now >= G.phaseEnd) startGame();
  } else if (G.phase === 'game') {
    for (const n of G.npcs) updateNpc(n, dt, now);
    const timeLeft = G.endsAt - now;
    const frenzy = timeLeft <= RULES.frenzyTime * 1000;
    const watchers = [...players.values()].filter((p) => p.inGame && p.role === 'watcher');
    if (hasBots()) {
      const obs = observe(now);
      for (const p of players.values()) {
        if (!p.bot || !p.inGame) continue;
        if (moveRagdollBot(p, now)) continue;
        if (p.role === 'hazmat') botHazmat(p, dt, now); else botWatcher(p, dt, now, obs);
      }
    }
    for (const p of players.values()) {
      if (!p.inGame) continue;
      if (p.role === 'hazmat') updateHazmat(p, dt, now, watchers, frenzy);
      else if (p.bullets < bulletsMax()) {
        p.regenAcc += dt;
        if (p.regenAcc >= bulletRegen()) { p.bullets++; p.regenAcc = 0; }
      } else p.regenAcc = 0;
    }
    if (timeLeft <= 0) endGame('hazmat');
  } else if (G.phase === 'result') {
    if (now >= G.phaseEnd) backToLobby();
  }

  if (G.phase === 'game' || G.phase === 'result') for (const p of players.values()) if (p.shotFly) flyShot(p, now);
  if (G.phase === 'game' || G.phase === 'lobby') for (const p of players.values()) if (p.flyKick) stepFlyKick(p, now);
  if (G.phase === 'game' || G.phase === 'countdown') separateBodies();
  if (G.phase !== 'prep') sendSnapshots(now);
}

// 体の当たり判定：NPC・ボットどうしは押し合い、人間のプレイヤー（位置は各端末が決める）からはNPCが避ける
//  座っているNPCや倒れた人は動かさない。押したあとは壁に埋まらないよう押し戻す
function separateBodies() {
  const mov = [];
  for (const n of G.npcs) if (n.state !== 'sit' && n.state !== 'standup' && !n.rag) mov.push({ o: n, c: null });   // 蹴られて飛んでいる・倒れている NPC は押さない
  for (const p of players.values()) if (p.bot && p.inGame && p.walker && p.alive !== false && p.walker.state !== 'sit' && p.walker.state !== 'standup') mov.push({ o: p.walker, c: p.char });
  const fixed = [];
  for (const p of players.values()) if (p.inGame && !p.bot && p.alive !== false) fixed.push(p.char);
  for (const n of G.npcs) if (n.state === 'sit' || n.state === 'standup') fixed.push(n);
  const G2 = BODY_GAP * BODY_GAP;
  for (let i = 0; i < mov.length; i++) {
    const a = mov[i].o;
    for (let j = i + 1; j < mov.length; j++) {
      const b = mov[j].o, dx = b.x - a.x, dz = b.z - a.z, d2 = dx * dx + dz * dz;
      if (d2 >= G2) continue;
      const d = Math.sqrt(d2) || 0.01, push = (BODY_GAP - d) / 2, ux = d2 > 1e-6 ? dx / d : Math.cos(i), uz = d2 > 1e-6 ? dz / d : Math.sin(i);
      a.x -= ux * push; a.z -= uz * push; b.x += ux * push; b.z += uz * push;
    }
    for (const f of fixed) {
      const dx = a.x - f.x, dz = a.z - f.z, d2 = dx * dx + dz * dz;
      if (d2 >= G2) continue;
      const d = Math.sqrt(d2) || 0.01, push = BODY_GAP - d;
      a.x += (d2 > 1e-6 ? dx / d : 1) * push; a.z += (d2 > 1e-6 ? dz / d : 0) * push;
    }
  }
  for (const m of mov) {
    [m.o.x, m.o.z] = collide(m.o.x, m.o.z);
    if (m.c) { m.c.x = m.o.x; m.c.z = m.o.z; }
  }
}

// ---- お店：買う・つける（ロビーの間だけ） ----
function onBuy(p, m) {
  const it = SHOP_BY_ID[m.id];
  if (!it || !p.wallet || G.phase !== 'lobby' || p.bot) return;
  const w = p.wallet;
  if (w.o.includes(it.id)) return;
  if (w.p < it.price) { p.conn && p.conn.send({ t: 'ev', k: 'shopNo', id: it.id }); return; }
  w.p -= it.price; w.o.push(it.id); w.n++;
  w.e[shopSlot(it)] = it.id;   // 買ったらすぐつける
  sendWallet(p); broadcastLobby();
}
function onEquip(p, m) {
  if (!p.wallet || G.phase !== 'lobby' || p.bot) return;
  const w = p.wallet, slot = String(m.slot || '');
  if (m.id) {
    const it = SHOP_BY_ID[m.id];
    if (!it || !w.o.includes(it.id) || shopSlot(it) !== slot) return;
    w.e[slot] = it.id;
  } else delete w.e[slot];   // はずす
  w.n++;
  sendWallet(p); broadcastLobby();
}

// ---- ポイント：試合の間に数え（p.pt）、終わったら足す ----
function ptReset(p) { p.pt = { alive: 0, near: 0, view: 0, risky: 0, burst: 0, catch: 0 }; }
function awardPoints(winner) {
  if (winner === 'none') return;   // 中断した試合はポイントなし
  const now = Date.now(), played = Math.max(0, (now - (G.gameStartAt || now)) / 1000);
  const humans = [...players.values()].filter((p) => (p.inGame || p.quit) && !p.bot).length;
  for (const p of players.values()) {
    if (!p.inGame || p.quit || p.bot || !p.wallet || !p.role) continue;
    const t = p.pt || {};
    const rows = [];
    let k = 1, why = '';
    if (p.role === 'hazmat') {
      rows.push(['生きのこった時間', (t.alive || 0) * PTS.aliveRate]);
      rows.push(['監視員の近くにいた', (t.near || 0) * PTS.nearRate]);
      rows.push(['監視員の視界に入った', (t.view || 0) * PTS.viewRate]);
      rows.push(['バレそうな発散', (t.risky || 0) * PTS.riskyRelief]);
      rows.push([`暴発 ×${t.burst || 0}`, (t.burst || 0) * PTS.burst]);
      if (p.alive) why = '生きのこった（100%）'; else { k = PTS.caughtK; why = '撃破された（50%）'; }
    } else {
      rows.push(['見はった時間', played * PTS.wTime]);
      rows.push([`撃破 ×${t.catch || 0}`, (t.catch || 0) * PTS.wCatch]);
      if (winner === 'watcher') why = '勝ち（100%）'; else { k = PTS.wLoseK; why = '負け（75%）'; }
    }
    // 1人の練習（ボット相手）は3割。オフライン（ボットだけ）も同じ
    if (G.practice || humans < 2) { k *= PTS.practiceK; why += '・練習（3割）'; }
    for (const r of rows) r[1] = Math.round(r[1]);   // 行ごとに丸めて、足すと小計になるように
    const sum = rows.reduce((a, r) => a + r[1], 0), total = Math.round(sum * k);
    p.wallet.p += total; p.wallet.n++;
    p.conn && p.conn.send({ t: 'pts', rows, sum, k, why, total, bal: p.wallet.p });
    sendWallet(p);
  }
}

function sendSnapshots(now) {
  const chars = [];
  const r2 = (v) => Math.round(v * 100) / 100;
  if (G.phase === 'lobby') {
    for (const p of players.values()) {
      if (!p.conn && !p.bot) continue;
      const c = p.char;
      const e = [c.id, 'y', r2(c.x), r2(c.y), r2(c.z), r2(c.yaw), c.anim, 0, 1, 0, 0];
      // 12番目：見た目（お店で買った物）。ロビーでは帽子（試合では送らない。だれがどのキャラか分かってしまうので）
      const la = eqOf(p, 'la');
      if (la) e.push(la);
      chars.push(e);
    }
  } else {
    for (const p of players.values()) {
      if (!p.inGame) continue;
      const c = p.char;
      let glow = 0, butt = 1, sway = 0, flags = 0;
      const bursting = now < p.burstUntil;
      if (p.role === 'hazmat' && p.alive) {
        if (p.sym === 'bulb') glow = bursting ? 1 : Math.max(0, (p.gauge - 30) / 70) * (p.releasing ? 0.35 : 1);
        if (p.sym === 'bigbutt') butt = bursting ? 2.6 : 1 + (p.gauge / 100) * 1.4;
        if (p.sym === 'drunk') sway = bursting ? 1 : drunkAmount(p.gauge);
        if (now < p.endureUntil) flags |= 1;
        if (bursting) flags |= 2;
      }
      const e = [c.id, p.role === 'watcher' ? 'r' : 'y', r2(c.x), r2(c.y), r2(c.z), r2(c.yaw), playerAnim(p, now),
        Math.round(glow * 100) / 100, Math.round(butt * 100) / 100, Math.round(sway * 100) / 100, flags];
      // 監視員の見た目（装備.銃の色）。監視員はだれでも見て分かるので、試合でも送る（保菌者の物は送らない）
      if (p.role === 'watcher') { const wa = eqOf(p, 'wa'), ws = eqOf(p, 'ws'); if (wa || ws) e.push(wa + '.' + ws); }
      chars.push(e);
    }
    for (const n of G.npcs) chars.push([n.id, 'y', r2(n.x), 0, r2(n.z), r2(n.yaw), n.anim, 0, 1, 0, 0]);
    // 保菌者とNPCを区別できないように並びを混ぜる
    chars.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  }
  // みんなに同じ内容（位置）を送るので、1つの文字列にしておく（サーバーで1回だけ圧縮できる）
  for (const a of chars) recordHist(a[0], now, a[2], a[4]);
  if (now - histPruneAt > 3000) {   // もういない人（前の試合の NPC など）を忘れる
    histPruneAt = now;
    for (const [id, h] of POS_HIST) if (!h.length || h[h.length - 1][0] < now - HIST_KEEP) POS_HIST.delete(id);
  }
  // ts：送った時刻（ブラウザは、これで少し前の場所をなめらかに描き、撃つ・蹴るときに「画面に映っていた時刻」を返す）
  const snapStr = `{"t":"snap","ts":${now},"ph":"${G.phase}","c":${JSON.stringify(chars)}}`;
  const timeLeft = G.phase === 'game' ? Math.max(0, G.endsAt - now) : (G.phase === 'countdown' || G.phase === 'result') ? Math.max(0, G.phaseEnd - now) : 0;
  const frenzy = G.phase === 'game' && timeLeft <= RULES.frenzyTime * 1000;
  let hzAlive = 0, hzAll = 0;
  for (const q of players.values()) if (q.inGame && q.role === 'hazmat') { hzAll++; if (q.alive) hzAlive++; }
  for (const p of players.values()) {
    if (!p.conn || p.conn.congested()) continue;
    let me = { tl: timeLeft, fr: frenzy, hz: [hzAlive, hzAll] };
    if (p.inGame && G.phase !== 'lobby') {
      me.alive = p.alive;
      if (p.role === 'hazmat') {
        const dEnd = p.drinkStart ? p.drinkStart + (RULES.drinkBuy + RULES.drinkSip) * 1000 : 0;
        Object.assign(me, {
          g: Math.round(p.gauge * 10) / 10, x2: !!p.x2, mul: Math.round((p.mul || 1) * 10) / 10,
          kcd: Math.max(0, (p.kickCdUntil || 0) - now),
          end: Math.max(0, p.endureUntil - now), endCd: Math.max(0, p.endureCdUntil - now),
          drk: drinkActive(p, now) ? dEnd + RULES.drinkEffect * 1000 - now : 0,
          drkCd: Math.max(0, p.drinkCdUntil - now), relCd: Math.max(0, p.relCdUntil - now),
          burst: Math.max(0, p.burstUntil - now), rel: p.releasing,
        });
      } else if (p.role === 'watcher') {
        Object.assign(me, {
          b: p.bullets, bm: bulletsMax(), rg: p.regenAcc / bulletRegen(),
          rcd: Math.max(0, G.rollCdUntil - now), scd: Math.max(0, p.shotCdUntil - now),
        });
      }
    }
    // 自分だけの情報（ゲージなど）を先に、続けて全員共通の位置
    p.conn.send(`{"t":"me","me":${JSON.stringify(me)}}`);
    p.conn.send(snapStr);
  }
}



let lobbyTimer = 0;
function step() {
  enterMap();
  tick();
  lobbyTimer += 1 / TICK_HZ;
  if (lobbyTimer >= 3) { lobbyTimer = 0; if (G.phase === 'lobby') broadcastLobby(); }
}
if (opts.offline) syncBots();
return { players, G, connect, step, TICK_HZ };
}
