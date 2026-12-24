// LIAR 試作版：ブラウザ側
import { createRenderer, M4, Xf } from './gl.js';
import { drawChar, drawBlob, HSV, poseFor, blendPose, clapCount, CLAP, idNum, drawTranqGun, gunMuzzle, gunExtent, GAIT_CYC, SIT_TURN, sitFwd, BODY_K, drawShopShowcase, SHOWCASE_HEAD, RF, setMotionCubic } from './chars.js';
import { createGame } from './core.js';
import {
  wallTex, vendHeadTex, vendCtrlTex, vendLowTex, shopSignTex, pegboardTex, shopOpenTex, shopTagsTex, shopHazardTex, lockerTex, signTex, clockTex, lobbyFloorTex, pcScreenTex, monitorTex, bookTex, ledBoardTex, tabletTex,
  backWallTex, backFloorTex, ceilTileTex, hospWallTex, hospFloorTex, partyWallTex, partyFloorTex, mosaicTex,
  hallWallTex, hallFloorTex, plasterTex, noticeTex, zoneSignTex, readyTex,
  poolFloorTex, poolWallTex, parkFloorTex, parkWallTex, atriumFloorTex,
  homeFloorTex, wareFloorTex, homeLogoTex, sectionSignTex, aisleSignTex, laneTex, homeSignTex, menuBoardTex, artTex, floorArrowTex,
  homeBoardsTex, priceTagsTex, artAtlasTex, labDecalTex, labSignsTex,
  grassTex, asphaltTex, gravelTex, paverTex, sidingTex, shingleTex, wallpaperTex, plankTex, concreteWallTex, brickTex, skyTex, meadowSignsTex,
} from './tex.js';
import { initAudio, play, setListener, burstMusic, speakHey, rageLoop, fartStart, fartStop, setAmbience, titleMusic, setSoundHook, hearGain, getListener, isMuted } from './audio.js';
import { ICONS } from './icons.js';
import { SYMINFO, ROW_ICON } from './symdata.js';
import { symptomPortrait, crowdPortrait, shopPortrait } from './portrait.js';
import { HOWTO } from './howto.js';
import {
  WALK_SPEED, DASH_SPEED, RULES, SYMPTOMS, PRESETS, BOXES, VENDING, BLOCKS, HALF_W, HALF_D, WALL_H, NPC_MIN, NPC_MAX,
  collide, angleDiff, inBox, CHAR_RADIUS, BENCHES, CEIL_LIGHTS, SEATS, LOBBY, LOBBY_BOXES, LOBBY_PC, LOBBY_BOOK, LOBBY_TABLET, LOBBY_SHOP, ZONES, zoneOf,
  drunkAmount, drunkLurch, sweepCollide, rayWallDist, BODY_GAP, ZONE_CUTS_X, ZONE_CUTS_Z, POOL, STAGE, MAP_W, MAP_D, HEADERS, ARCS, MAX_PLAYERS,
  MAP_LIST, MAPS, useMap, DECOR, FLYK, segmentBlocked, groundY, hasGround, STAND, standDist, SHOP, SHOP_CATS, SHOP_BY_ID, shopSlot,
} from './shared.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const isTouch = params.has('touch') || matchMedia('(pointer: coarse)').matches;
const OFFLINE = params.has('offline') || !!window.HL_OFFLINE;
// ポイントと買った物（サーバーが署名した文字列）を保存する場所。オフライン（ボットだけのテスト）は別の場所（本物を書きかえない）
const WALLET_KEY = OFFLINE ? 'liar_wallet_off' : 'liar_wallet';
let reconnectTimer = null, connShowTimer = null, localGame = null;
const now = () => performance.now();
// 地面の高さ（草原の丘）。ロビーの部屋はいつも0（ロビーは別の場所）
const gyAt = (x, z) => (S.phase === 'lobby' || !hasGround() ? 0 : groundY(x, z));
// 押している最中のタッチボタンの「離した」処理（指を離した知らせが来なかった時に、まとめて離すため。タッチの所で使う）
const heldUps = new Set();
if (isTouch) document.body.classList.add('touch');
// スマホ：最初のタップで全画面＋横向き固定を試す（Androidのみ有効。iPhoneは回転の案内を表示）
let fsTried = 0;
function tryLandscape() {
  if (!isTouch || Date.now() - fsTried < 3000) return;
  fsTried = Date.now();
  const el = document.documentElement;
  const after = () => { try { const o = screen.orientation; if (o && o.lock) o.lock('landscape').catch(() => {}); } catch { /* */ } };
  try {
    if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(after).catch(() => {});
    else after();
  } catch { /* */ }
}
window.addEventListener('pointerdown', tryLandscape, { capture: true });
document.getElementById('rotateSkip').addEventListener('click', () => document.body.classList.add('portraitOk'));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, k) => a + (b - a) * k;

// ------------------------------------------------------------
// 端末ごとの識別子（開き直したときに同じプレイヤーとして復帰するため）
// ------------------------------------------------------------
const SLOT = params.get('slot') || '';
function storeGet(k) {
  k += SLOT;
  let v = null;
  try { v = localStorage.getItem(k); } catch { /* 使えない環境 */ }
  if (!v) { const m = document.cookie.match(new RegExp('(?:^|; )' + k + '=([^;]*)')); if (m) v = decodeURIComponent(m[1]); }
  return v;
}
function storeSet(k, v) {
  k += SLOT;
  try { localStorage.setItem(k, v); } catch { /* 使えない環境 */ }
  document.cookie = `${k}=${encodeURIComponent(v)}; max-age=31536000; path=/; SameSite=Lax`;
}
let token = storeGet('hl_token');
if (!token || !/^[A-Za-z0-9_-]{8,64}$/.test(token)) {
  const ch = 'abcdefghijkmnopqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  token = Array.from({ length: 24 }, () => ch[Math.floor(Math.random() * ch.length)]).join('');
  storeSet('hl_token', token);
}

// ------------------------------------------------------------
// 状態
// ------------------------------------------------------------
const S = {
  ws: null, connected: false, welcomed: false, host: false, name: storeGet('hl_name') || '',
  phase: 'lobby', inGame: false, role: null, sym: null, alive: true, myId: null, needPos: true,
  lobby: null, me: {}, chars: new Map(), roster: [], specIdx: 0,
  prep: null, prepKey: '', reelUntil: 0, result: null, phaseEndsAt: 0, lastCount: -1,
  shots: [], flashes: [], ready: false, wantWatcher: false, muteMatch: false,
};
// 設定（この端末に保存）：視点の感度・上下反転・スマホのボタンの大きさ／不透明度／配置
const BTN_ALPHA = 0.62;   // ボタンの不透明度（はじめの値）
const OPT = { v: 5, sens: 1, invY: false, btnScale: 1, btnAlpha: BTN_ALPHA, hudScale: 1, layout: {}, layoutW: {} };   // layoutW：監視員のボタン配置
try {
  const saved = JSON.parse(localStorage.getItem('hl_opts') || '{}');
  // 前の版のはじめの値（80%）のままなら、新しいはじめの値にそろえる
  if (!saved.v && saved.btnAlpha === 0.8) saved.btnAlpha = BTN_ALPHA;
  // 敬礼ボタンを目立つ場所に移した版：前に動かした敬礼・行動の場所は新しいはじめの場所に戻す
  if ((saved.v || 0) < 3 && saved.layout) { delete saved.layout.salute; delete saved.layout.act; }
  if ((saved.v || 0) < 4 && saved.layout) delete saved.layout.salute;   // 敬礼ボタンをさらに右上へ移した版
  Object.assign(OPT, saved, { v: 5 });
} catch { /* */ }
function saveOpt() { try { localStorage.setItem('hl_opts', JSON.stringify(OPT)); } catch { /* */ } }
const L = {
  x: 0, y: 0, z: 0, vy: 0, yaw: 0, camYaw: 0, camPitch: 0.22, lobbyPitch: 0.92, sx: 0, sz: 0, ps: null, moving: false, dash: false,
  anim: 'idle', animStart: 0, saluteUntil: 0, seat: -1, drinkUntil: 0,
  burstUntil: 0, burstSym: null, burstStart: 0, knock: null, relHold: false, relAnimUntil: 0, lastSend: 0, lastClap: 0, clapNext: 0,
  relLv: 0, selLv: 0, relAnimLv: 0, qPending: false, endureHeld: false, relHoldStart: 0, bdir: 0, bnext: 0, kickUntil: 0, kickCdUntil: 0, stumbleUntil: 0, ragdollUntil: 0, ragdoll: null, gameStartAt: 0, flyStart: 0, flyUntil: 0, flyY0: 0, flyYaw: 0, flyLanded: false,
  stam: 1, tired: false, stamRestAt: 0,   // ダッシュのスタミナ（1＝満タン）
};

// スマホのブラウザで画面がズームしないようにする（スティックと視点を両手で同時に動かすと、ピンチと間違えてズームしてしまう）
(function noZoom() {
  const block = (e) => e.preventDefault();
  for (const t of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(t, block, { passive: false });
  document.addEventListener('touchmove', (e) => { if (e.touches && e.touches.length > 1) e.preventDefault(); }, { passive: false });
  // それでもズームしてしまったら、元の大きさに戻す（ビューポートの設定を書き直すと戻る）
  const vv = window.visualViewport, meta = document.querySelector('meta[name=viewport]');
  if (vv && meta) {
    const base = meta.getAttribute('content');
    let flip = false, timer = 0;
    vv.addEventListener('resize', () => {
      if (vv.scale <= 1.02) return;
      clearTimeout(timer);
      timer = setTimeout(() => { flip = !flip; meta.setAttribute('content', base.replace('maximum-scale=1', flip ? 'maximum-scale=1.0' : 'maximum-scale=1')); window.scrollTo(0, 0); }, 120);
    });
  }
})();

// 先に接続を始める（テクスチャ作成の間に参加・復帰を済ませる）
if (OFFLINE && !S.name) S.name = 'あなた';
// 部屋モード（インターネットのサーバー）：部屋番号を入れて入る。同じWi-Fiのときは今までどおりすぐ参加
let ROOMS = false, ROOM = '', creating = false, roomStop = false, booted = false;
let qrClosed = (() => { try { return sessionStorage.getItem('liar_qr_closed') === '1'; } catch { return false; } })();
// 遊んでいる途中か（同じタブで読み込み直したら、タイトルを出さずにそのまま戻るため）
const playStore = { get: () => { try { return sessionStorage.getItem('liar_play') === '1'; } catch { return false; } }, set: (v) => { try { if (v) sessionStorage.setItem('liar_play', '1'); else sessionStorage.removeItem('liar_play'); } catch { /* */ } } };
const roomStore = { get: () => { try { return sessionStorage.getItem('liar_room') || ''; } catch { return ''; } }, set: (v) => { try { if (v) sessionStorage.setItem('liar_room', v); else sessionStorage.removeItem('liar_room'); } catch { /* */ } } };
(async function boot() {
  await new Promise((r) => setTimeout(r, 0));   // このファイルを全部読み終えてから始める
  if (!OFFLINE) {
    try { const info = await (await fetch('/info', { cache: 'no-store' })).json(); ROOMS = !!info.rooms; S.ver = info.ver || ''; } catch { /* 古いサーバー */ }
  }
  booted = true;   // ここまでは接続しない（部屋モードかどうか分かってから）
  if (OFFLINE) { connect(); return; }   // オフライン版（テスト用）はタイトルなしで始める
  // 同じタブで読み込み直したとき（試合の途中など）は、タイトルを出さずにそのまま戻る
  if (ROOMS) {
    const back = roomStore.get().replace(/\D/g, '').slice(0, 4);
    if (S.name && back.length === 4) { ROOM = back; verNote(); connect(); return; }
    // 招待リンク（?room=1234）から来たら、番号を入れた「コードで参加」を開いておく
    const link = String(params.get('room') || '').replace(/\D/g, '').slice(0, 4);
    showTitle(link.length === 4 ? { panel: 'code', code: link } : {});
    verNote();
    return;
  }
  if (S.name && playStore.get()) { verNote(); connect(); } else { showTitle(); verNote(); }
})();
// 新しい版にするため読み込み直したとき：タイトルの下にひとこと（部屋にそのまま戻るときは出さない）
function verNote() {
  try { if (sessionStorage.getItem('liar_ver_note') !== '1') return; sessionStorage.removeItem('liar_ver_note'); } catch { return; }
  if (titleOn() && !$('tErr').textContent) setTitleStatus('ゲームが新しくなりました（前の部屋は終わりました）');
}

// ホーム画面に追加（アプリのように全画面で遊べる）。アプリとして開いているときは出さない
const STANDALONE = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: fullscreen)').matches || navigator.standalone === true;
document.body.classList.toggle('standalone', STANDALONE);
let installEvt = null;
function updateA2hs() {
  const btn = $('a2hsBtn');
  if (btn) btn.classList.toggle('hidden', OFFLINE || STANDALONE || !(isTouch || installEvt));
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; updateA2hs(); });
window.addEventListener('appinstalled', () => { installEvt = null; $('a2hsBtn').classList.add('hidden'); $('a2hsHelp').classList.add('hidden'); });
$('a2hsBtn').addEventListener('click', async () => {
  if (installEvt) {   // Android の Chrome：そのまま「インストール」の確認を出す
    const ev = installEvt; installEvt = null;
    try { ev.prompt(); await ev.userChoice; } catch { /* */ }
    updateA2hs(); return;
  }
  const ua = navigator.userAgent;
  const ios = /iP(hone|ad|od)/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const inApp = /\bLine\/|FBAN|FBAV|Instagram|Twitter|TikTok|MicroMessenger|GSA\//i.test(ua);
  const help = $('a2hsHelp');
  help.innerHTML = inApp
    ? 'いまは別のアプリの中のブラウザで開いています。メニュー（右上や右下の「…」）から<b>「Safariで開く」</b>（Androidは<b>「ブラウザで開く」</b>）を選んでから、もう一度このボタンを押してください。'
    : ios
      ? '① 画面の下（または上）の<b>共有ボタン</b>（四角から上向きの矢印が出ているマーク）を押す<br>② <b>「ホーム画面に追加」</b>を押す（見つからないときは下にスクロール）<br>③ 右上の<b>「追加」</b>を押す<br>ホーム画面にできた <b>LIAR</b> のアイコンから開くと、全画面で遊べます。'
      : 'ブラウザの右上のメニュー（︙）から<b>「ホーム画面に追加」</b>か<b>「アプリをインストール」</b>を選んでください。<br>ホーム画面にできた <b>LIAR</b> のアイコンから開くと、全画面で遊べます。';
  help.classList.toggle('hidden');
});
updateA2hs();

// ------------------------------------------------------------
// 描画の準備
// ------------------------------------------------------------
const canvas = $('view');
let R;
try { R = createRenderer(canvas, { shadowSize: 2048, shadowHQ: !isTouch }); }
catch (e) {
  $('errMsg').textContent = 'この端末のブラウザでは3D表示（WebGL）が使えないようです。別のブラウザ（Chrome / Safari）で開いてください。';
  $('errScreen').classList.remove('hidden');
  throw e;
}

// テクスチャは参加処理を止めないよう、少しずつ後から作る
const TEX = {}, SIGN = {};
// ロビーのショップの値札に出す品物（この順に値札の絵のマスに入る）
// ロビーの売り場の値札（tex.js の shopTagsTex。4×8 の32枚まで）
const SHOP_GUNS = ['ws1', 'ws2', 'ws3', 'ws4', 'ws5', 'ws6', 'ws7', 'ws8', 'ws9', 'ws10'];
const SHOP_HAT_ROWS = [['la1', 'la2', 'la8'], ['la4', 'la12', 'la3'], ['la7', 'la5', 'la9'], ['la11', 'la6', 'la10']];   // 左の棚（下の段から）。背の高い帽子は上の段
const SHOP_GEAR_ROWS = [['wa3', 'wa8', 'wa9'], ['wa2', 'wa1']];   // 右の棚の上2段
const SHOP_TAGS = [...SHOP_GUNS, ...SHOP_HAT_ROWS.flat(), ...SHOP_GEAR_ROWS.flat()];
const texUsers = [];   // [mat, 種類]
function loadTextures() {
  const rep = { repeat: true };
  const jobs = [
    ['l_signs', () => R.texture(labSignsTex())], ['l_decals', () => R.texture(labDecalTex())],   // タイトルの駐車場にも出るので先に
    // ロビーの看板（部屋に入って最初に見る所なので早めに）
    ...['lobby', 'setting', 'howto', 'tolab', 'bio', 'disinfect', 'exit', 'staff', 'wash', 'records', 'shop', 'shopscr'].map((k) => ['sign:' + k, () => R.texture(signTex(k))]),
    // ロビーのショップ（壁に埋めこんだ売り場）
    ['shopSign', () => R.texture(shopSignTex())], ['pegboard', () => R.texture(pegboardTex())], ['shopOpen', () => R.texture(shopOpenTex())],
    ['shopHazard', () => R.texture(shopHazardTex())], ['shopTags', () => R.texture(shopTagsTex(SHOP_TAGS.map((id) => SHOP_BY_ID[id].price)))],
    ['f_back', () => R.texture(backFloorTex(), rep)], ['w_back', () => R.texture(backWallTex(), rep)],
    ['f_hall', () => R.texture(hallFloorTex(), rep)], ['w_hall', () => R.texture(hallWallTex(), rep)],
    ['f_hosp', () => R.texture(hospFloorTex(), rep)], ['w_hosp', () => R.texture(hospWallTex(), rep)],
    ['f_party', () => R.texture(partyFloorTex(), rep)], ['w_party', () => R.texture(partyWallTex(), rep)],
    ['f_pool', () => R.texture(poolFloorTex(), rep)], ['w_pool', () => R.texture(poolWallTex(), rep)],
    ['f_park', () => R.texture(parkFloorTex(), rep)], ['w_park', () => R.texture(parkWallTex(), rep)],
    ['f_atrium', () => R.texture(atriumFloorTex(), rep)],
    ['c_back', () => R.texture(ceilTileTex(), rep)], ['mosaic', () => R.texture(mosaicTex(), rep)], ['plaster', () => R.texture(plasterTex(), rep)],
    ['wall', () => R.texture(wallTex(), rep)],
    ['lobbyFloor', () => R.texture(lobbyFloorTex())], ['pcScreen', () => R.texture(pcScreenTex())], ['book', () => R.texture(bookTex())],
    ['vendHead', () => R.texture(vendHeadTex())], ['vendCtrl', () => R.texture(vendCtrlTex())], ['vendLow', () => R.texture(vendLowTex())], ['locker', () => R.texture(lockerTex())], ['clock', () => R.texture(clockTex())],
    ['notice0', () => R.texture(noticeTex(0))], ['notice1', () => R.texture(noticeTex(1))],
    ...Object.entries(MAPS.lab.ZONES).map(([k, z]) => ['zs_' + k, () => R.texture(zoneSignTex(z.name, z.en))]),
    ...Object.entries(MAPS.home.ZONES).map(([k, z]) => ['zs_' + k, () => R.texture(zoneSignTex(z.name, z.en, '#0b4ea2', 'FOLLOW THE ARROWS', '#ffd21f', '#ffffff'))]),
    ['f_home', () => R.texture(homeFloorTex(), rep)], ['f_ware', () => R.texture(wareFloorTex(), rep)],
    ['h_logo', () => R.texture(homeLogoTex())], ['h_menu', () => R.texture(menuBoardTex())], ['h_arrow', () => R.texture(floorArrowTex())],
    ...['shortcut', 'entrance', 'exit', 'bistro', 'follow', 'trays'].map((k) => ['h_' + k, () => R.texture(homeSignTex(k))]),
    ...MAPS.home.DECOR.signs.map((g) => ['h_sec' + g.n, () => R.texture(sectionSignTex(g.n, g.label))]),
    ...MAPS.home.DECOR.aisles.map((a) => ['h_aisle' + a.n, () => R.texture(aisleSignTex(a.n))]),
    ...[1, 2, 3, 4].map((n) => ['h_lane' + n, () => R.texture(laneTex(n))]),
    ...[0, 1, 2].map((k) => ['h_art' + k, () => R.texture(artTex(k))]),
    ['h_boards', () => R.texture(homeBoardsTex())], ['h_tags', () => R.texture(priceTagsTex())], ['h_arts', () => R.texture(artAtlasTex())],
    // 草原
    ['m_sky', () => R.texture(skyTex())], ['m_grass', () => R.texture(grassTex(), rep)], ['m_asphalt', () => R.texture(asphaltTex(), rep)], ['m_gravel', () => R.texture(gravelTex(), rep)],
    ['m_paver', () => R.texture(paverTex(), rep)], ['m_siding', () => R.texture(sidingTex(), rep)], ['m_shingle', () => R.texture(shingleTex(), rep)], ['m_wallpaper', () => R.texture(wallpaperTex(), rep)],
    ['m_plank', () => R.texture(plankTex(), rep)], ['m_concrete', () => R.texture(concreteWallTex(), rep)], ['m_brick', () => R.texture(brickTex(), rep)], ['m_signs', () => R.texture(meadowSignsTex())],
    ...Object.entries(MAPS.meadow.ZONES).map(([k, z]) => ['zs_' + k, () => R.texture(zoneSignTex(z.name, z.en, '#24452f', 'MEADOW PARK', '#e9c46a', '#f3efe2'))]),
  ];
  const step = () => {
    if (!jobs.length) return;
    // 今のマップの絵を先に（草原は最後に並んでいるので、選ばれたら前へ）
    let j = 0;
    if (S.mapId === 'meadow') { const k = jobs.findIndex(([key]) => key.startsWith('m_') || MAPS.meadow.ZONES[key.slice(3)]); if (k >= 0) j = k; }
    const [key, make] = jobs.splice(j, 1)[0];
    const t = make();
    if (key.startsWith('sign:')) SIGN[key.slice(5)] = t; else TEX[key] = t;
    for (const [mat, k] of texUsers) if (k === key) mat.tex = t;
    setTimeout(step, 0);
  };
  setTimeout(step, 30);
}
const useTex = (mat, key) => { texUsers.push([mat, key]); return mat; };
const MAT = {
  wall: useTex({ c: [1, 1, 1], s: 0.06, h: 12, tm: 3, ts: [1 / 6, 1 / WALL_H] }, 'wall'),
  ceilLight: { c: [1, 1, 0.96], e: [1, 1, 0.95], u: 1, ns: 1 },
  ceilWarm: { c: [1, 0.95, 0.85], e: [1, 0.93, 0.8], u: 1, ns: 1 },
  frame: { c: [0.32, 0.35, 0.37], s: 0.6, h: 50, r: 0.3 },
  pot: { c: [0.36, 0.33, 0.3], s: 0.3, h: 30, r: 0.1 },
  soil: { c: [0.18, 0.13, 0.09], s: 0 },
  leaf: { c: [0.2, 0.44, 0.17], s: 0.2, h: 14, b: 0.5 },
  leaf2: { c: [0.14, 0.34, 0.13], s: 0.2, h: 14, b: 0.5 },
  wood: { c: [0.64, 0.44, 0.26], s: 0.3, h: 30, r: 0.08 },
  woodDark: { c: [0.36, 0.24, 0.15], s: 0.4, h: 40, r: 0.15 },
  metal: { c: [0.3, 0.31, 0.33], s: 0.8, h: 60, r: 0.45 },
  steel: { c: [0.58, 0.6, 0.62], s: 0.9, h: 70, r: 0.55 },
  // 自販機（vendingFront）：赤い塗装・光る看板と中の棚・銀のふち・黒い取り出し口・すけたガラス
  vend: { c: [0.66, 0.06, 0.06], s: 0.7, h: 70, r: 0.4 },
  vendWhite: { c: [0.92, 0.93, 0.94], s: 0.5, h: 50, r: 0.3 },
  vendChrome: { c: [0.72, 0.74, 0.77], s: 1.6, h: 110, r: 1.0 },
  vendBlack: { c: [0.06, 0.065, 0.075], s: 0.5, h: 50, r: 0.3 },
  vendFlap: { c: [0.1, 0.11, 0.13], s: 1.4, h: 120, r: 0.9 },
  vendLit: { c: [0.95, 0.97, 1], e: [0.82, 0.86, 0.92], ns: 1 },
  vendShelf: { c: [0.97, 0.97, 0.97], e: [0.35, 0.35, 0.36], ns: 1 },
  vendBtn: { c: [0.55, 0.8, 1], e: [0.45, 0.7, 1.0], u: 1, ns: 1 },
  vendLed: { c: [1, 0.25, 0.15], e: [1.0, 0.18, 0.1], u: 1, ns: 1 },
  vendGreen: { c: [0.3, 1, 0.45], e: [0.2, 0.9, 0.35], u: 1, ns: 1 },
  vendShine: { c: [0.62, 0.68, 0.74], e: [0.08, 0.09, 0.1], s: 2, h: 140, r: 1, ns: 1 },
  vendHead: useTex({ c: [1.04, 1.04, 1.04], u: 1, ns: 1 }, 'vendHead'),
  vendCtrl: useTex({ c: [1, 1, 1], s: 0.4, h: 40, r: 0.25 }, 'vendCtrl'),
  vendLow: useTex({ c: [1, 1, 1], s: 0.6, h: 60, r: 0.35 }, 'vendLow'),
  vendCan: [[0.85, 0.1, 0.1], [0.12, 0.38, 0.85], [0.95, 0.62, 0.1], [0.15, 0.6, 0.28], [0.92, 0.92, 0.9], [0.45, 0.22, 0.7], [0.1, 0.1, 0.1], [0.95, 0.82, 0.2]].map((c) => ({ c, s: 1.1, h: 90, r: 0.6, e: c.map((v) => v * 0.25) })),
  vendCap: { c: [0.8, 0.82, 0.85], s: 1.2, h: 90, r: 0.6, e: [0.2, 0.2, 0.2] },
  locker: { c: [0.5, 0.54, 0.56], s: 0.5, h: 50, r: 0.25 },
  lockerFront: useTex({ c: [1, 1, 1], s: 0.5, h: 50, r: 0.2, ns: 1 }, 'locker'),
  ext: { c: [0.8, 0.08, 0.06], s: 0.7, h: 70, r: 0.5 },
  dark: { c: [0.06, 0.06, 0.07], s: 0.5, h: 50 },
  tv: { c: [0.02, 0.02, 0.025], s: 1.2, h: 120, r: 1.0 },
  hand: { c: [0.08, 0.08, 0.08], u: 1, ns: 1 },
  tracer: { c: [1, 0.95, 0.6], u: 1, a: 0.9 },
  door: { c: [0.42, 0.44, 0.45], s: 0.55, h: 60, r: 0.25 },
  doorWin: { c: [0.1, 0.14, 0.17], s: 1.2, h: 120, r: 0.9 },
  hazard: { c: [0.92, 0.7, 0.05], s: 0.4, h: 40, r: 0.1 },
  white: { c: [0.88, 0.89, 0.88], s: 0.6, h: 70, r: 0.25 },
  water: { c: [0.35, 0.6, 0.85], s: 1.4, h: 120, r: 0.7, a: 0.75 },
  biobag: { c: [0.85, 0.12, 0.1], s: 0.9, h: 70, r: 0.3 },
  tank: { c: [0.86, 0.86, 0.83], s: 0.5, h: 50, r: 0.2 },
  pallet: { c: [0.22, 0.22, 0.24], s: 0.3, h: 30 },
  screen: { c: [0.86, 0.42, 0.1], s: 0.25, h: 20, b: 0.3 },
  counterTop: { c: [0.2, 0.18, 0.17], s: 0.7, h: 70, r: 0.35 },
  counter: { c: [0.82, 0.8, 0.75], s: 0.4, h: 40, r: 0.15 },
  stage: { c: [0.08, 0.08, 0.09], s: 0.9, h: 90, r: 0.6 },
  stageRim: { c: [0.85, 0.85, 0.82], s: 0.9, h: 90, r: 0.6 },
  seat: [{ c: [0.62, 0.15, 0.13], s: 0.7, h: 70, r: 0.3 }, { c: [0.32, 0.33, 0.35], s: 0.7, h: 70, r: 0.3 },
    { c: [0.78, 0.78, 0.76], s: 0.7, h: 70, r: 0.3 }, { c: [0.55, 0.17, 0.2], s: 0.7, h: 70, r: 0.3 }],
  mosaic: useTex({ c: [1, 1, 1], s: 0.35, h: 40, r: 0.15, tm: 3, ts: [1 / 1.1, 1 / WALL_H] }, 'mosaic'),
  plaster: useTex({ c: [1, 1, 1], s: 0.08, h: 14, tm: 3, ts: [1 / 0.9, 1 / WALL_H] }, 'plaster'),
  notice0: useTex({ c: [1, 1, 1], s: 0.3, h: 40, r: 0.15, ns: 1 }, 'notice0'),
  notice1: useTex({ c: [1, 1, 1], s: 0.3, h: 40, r: 0.15, ns: 1 }, 'notice1'),
};
// エリアごとの床・壁・天井
const ZM = {
  back: {
    floor: useTex({ c: [1, 1, 1], s: 0.04, h: 8, tm: 2, ts: [1 / 4, 1 / 4], to: [0, 0], ns: 1 }, 'f_back'),
    wall: useTex({ c: [1, 1, 1], s: 0.05, h: 10, tm: 3, ts: [1 / 2, 1 / WALL_H] }, 'w_back'),
    ceil: useTex({ c: [1, 1, 1], s: 0, tm: 2, ts: [1 / 1.2, 1 / 1.2], to: [0, 0], ns: 1 }, 'c_back'),
  },
  hosp: {
    floor: useTex({ c: [1, 1, 1], s: 0.45, h: 80, r: 0.35, tm: 2, ts: [1 / 2.4, 1 / 2.4], to: [0, 0], ns: 1 }, 'f_hosp'),
    wall: useTex({ c: [1, 1, 1], s: 0.1, h: 20, tm: 3, ts: [1 / 2, 1 / WALL_H] }, 'w_hosp'),
    ceil: { c: [0.8, 0.8, 0.78], s: 0, ns: 1 },
  },
  party: {
    floor: useTex({ c: [1, 1, 1], s: 0.04, h: 8, tm: 2, ts: [1 / 3, 1 / 3], to: [0, 0], ns: 1 }, 'f_party'),
    wall: useTex({ c: [1, 1, 1], s: 0.12, h: 20, tm: 3, ts: [1 / 2, 1 / WALL_H] }, 'w_party'),
    ceil: { c: [0.09, 0.09, 0.1], s: 0, ns: 1 },
  },
  hall: {
    floor: useTex({ c: [1, 1, 1], s: 0.9, h: 90, r: 0.55, tm: 2, ts: [1 / 4, 1 / 4], to: [0, 0], ns: 1 }, 'f_atrium'),
    wall: useTex({ c: [0.62, 0.6, 0.58], s: 0.1, h: 20, tm: 3, ts: [1 / 2, 1 / WALL_H] }, 'w_hall'),
    ceil: { c: [0.07, 0.07, 0.075], s: 0, ns: 1 },
  },
  pool: {
    floor: useTex({ c: [0.95, 0.97, 0.97], s: 0.7, h: 80, r: 0.4, tm: 2, ts: [1 / 2.4, 1 / 2.4], to: [0, 0], ns: 1 }, 'f_hosp'),
    wall: useTex({ c: [1, 1, 1], s: 0.4, h: 60, r: 0.2, tm: 3, ts: [1 / 2, 1 / WALL_H] }, 'w_pool'),
    ceil: { c: [0.82, 0.85, 0.86], s: 0, ns: 1 },
  },
  park: {
    floor: useTex({ c: [1, 1, 1], s: 0.15, h: 20, tm: 2, ts: [1 / 3.4, 1 / 3.4], to: [0.5, 0], ns: 1 }, 'f_park'),
    wall: useTex({ c: [1, 1, 1], s: 0.05, h: 10, tm: 3, ts: [1 / 3, 1 / WALL_H] }, 'w_park'),
    ceil: { c: [0.3, 0.29, 0.28], s: 0, ns: 1 },
  },
};
// LIAR HOME（家具店）のエリアごとの床・壁・天井
const HOME_WALL = { c: [0.82, 0.82, 0.8], s: 0.12, h: 20 };
const HOME_CEIL = { c: [0.16, 0.16, 0.17], s: 0, ns: 1 };
const homeFloor = (tint) => useTex({ c: tint, s: 0.55, h: 70, r: 0.25, tm: 2, ts: [1 / 4, 1 / 4], to: [0, 0], ns: 1 }, 'f_home');
const HZM = {
  living: { floor: homeFloor([0.86, 0.85, 0.83]), wall: HOME_WALL, ceil: HOME_CEIL },
  bed: { floor: homeFloor([0.86, 0.85, 0.83]), wall: HOME_WALL, ceil: HOME_CEIL },
  food: { floor: useTex({ c: [1, 1, 1], s: 0.3, h: 40, r: 0.1, tm: 2, ts: [1 / 3.4, 1 / 3.4], to: [0.5, 0], ns: 1 }, 'f_park'), wall: { c: [0.86, 0.84, 0.8], s: 0.1, h: 20 }, ceil: HOME_CEIL },
  exit: { floor: homeFloor([0.84, 0.85, 0.86]), wall: HOME_WALL, ceil: HOME_CEIL },
  ware: { floor: useTex({ c: [1, 1, 1], s: 0.25, h: 30, r: 0.1, tm: 2, ts: [1 / 4, 1 / 4], to: [0, 0], ns: 1 }, 'f_ware'), wall: { c: [0.78, 0.79, 0.8], s: 0.1, h: 20 }, ceil: { c: [0.12, 0.12, 0.13], s: 0, ns: 1 } },
  market: { floor: homeFloor([0.86, 0.86, 0.87]), wall: HOME_WALL, ceil: HOME_CEIL },
};
const hsign = (k, e) => useTex({ c: [1, 1, 1], s: 0.25, h: 40, r: 0.15, ns: 1, e: e || null }, k);
// LIAR HOME の小物の色
const HM = {
  blue: { c: [0.04, 0.3, 0.64], s: 0.5, h: 40, r: 0.15 },
  yellow: { c: [1, 0.82, 0.12], s: 0.5, h: 40, r: 0.15 },
  white: { c: [0.84, 0.84, 0.82], s: 0.4, h: 40, r: 0.15 },
  birch: { c: [0.86, 0.74, 0.56], s: 0.35, h: 30, r: 0.1 },
  oak: { c: [0.68, 0.5, 0.32], s: 0.35, h: 30, r: 0.1 },
  black: { c: [0.08, 0.08, 0.09], s: 0.5, h: 50, r: 0.2 },
  steel: { c: [0.62, 0.64, 0.66], s: 0.9, h: 70, r: 0.5 },
  rackBlue: { c: [0.1, 0.28, 0.6], s: 0.6, h: 50, r: 0.25 },
  rackOrange: { c: [0.95, 0.45, 0.08], s: 0.6, h: 50, r: 0.25 },
  cardboard: { c: [0.66, 0.5, 0.33], s: 0.1, h: 10 },
  cardboard2: { c: [0.58, 0.44, 0.29], s: 0.1, h: 10 },
  label: { c: [0.95, 0.95, 0.92], s: 0.1, h: 10 },
  glass: { c: [0.7, 0.85, 0.9], s: 1.4, h: 120, r: 0.8, a: 0.35 },
  duct: { c: [0.62, 0.64, 0.66], s: 1.0, h: 80, r: 0.6 },
  lampOn: { c: [1, 0.92, 0.75], e: [1, 0.86, 0.6], u: 1, ns: 1 },
  tubeOn: { c: [0.95, 0.98, 1], e: [0.9, 0.95, 1], u: 1, ns: 1 },
  path: { c: [0.53, 0.53, 0.51], s: 0.6, h: 70, r: 0.25, ns: 1 },
  // 矢印：通り道と同じ色の地に白い矢印（透明にしない）
  arrow: useTex({ c: [1, 1, 1], s: 0.6, h: 70, r: 0.25, ns: 1 }, 'h_arrow'),
  line: { c: [0.95, 0.78, 0.1], s: 0.3, h: 30, ns: 1 },
  fabric: [{ c: [0.42, 0.45, 0.48], s: 0.1, h: 10, b: 0.3 }, { c: [0.16, 0.27, 0.45], s: 0.1, h: 10, b: 0.3 }, { c: [0.78, 0.72, 0.62], s: 0.1, h: 10, b: 0.3 },
    { c: [0.35, 0.47, 0.36], s: 0.1, h: 10, b: 0.3 }, { c: [0.62, 0.3, 0.24], s: 0.1, h: 10, b: 0.3 }, { c: [0.85, 0.82, 0.76], s: 0.1, h: 10, b: 0.3 }],
  rug: [{ c: [0.82, 0.78, 0.7], s: 0.05, h: 5, ns: 1 }, { c: [0.56, 0.62, 0.68], s: 0.05, h: 5, ns: 1 }, { c: [0.72, 0.52, 0.38], s: 0.05, h: 5, ns: 1 },
    { c: [0.4, 0.44, 0.38], s: 0.05, h: 5, ns: 1 }, { c: [0.86, 0.84, 0.8], s: 0.05, h: 5, ns: 1 }, { c: [0.3, 0.33, 0.4], s: 0.05, h: 5, ns: 1 }],
  paint: [{ c: [0.42, 0.55, 0.6] }, { c: [0.85, 0.72, 0.5] }, { c: [0.55, 0.62, 0.5] }, { c: [0.32, 0.36, 0.44] }, { c: [0.8, 0.6, 0.55] },
    { c: [0.7, 0.75, 0.8] }, { c: [0.9, 0.85, 0.75] }, { c: [0.5, 0.58, 0.68] }, { c: [0.62, 0.68, 0.58] }, { c: [0.82, 0.72, 0.68] }],
  goods: [{ c: [0.85, 0.25, 0.2], s: 0.4, h: 40 }, { c: [0.2, 0.45, 0.75], s: 0.4, h: 40 }, { c: [0.95, 0.8, 0.2], s: 0.4, h: 40 },
    { c: [0.3, 0.6, 0.4], s: 0.4, h: 40 }, { c: [0.92, 0.92, 0.9], s: 0.4, h: 40 }, { c: [0.25, 0.25, 0.27], s: 0.4, h: 40 }, { c: [0.85, 0.55, 0.65], s: 0.4, h: 40 }],
  leaf: { c: [0.22, 0.46, 0.2], s: 0.2, h: 14, b: 0.5 },
  menu: hsign('h_menu', [0.6, 0.6, 0.6]),
  logo: hsign('h_logo', [0.35, 0.35, 0.35]),
  // 案内板・値札・額の絵（それぞれ何枚もの絵を1枚にまとめたもの）
  boards: hsign('h_boards', [0.3, 0.3, 0.3]),
  tags: hsign('h_tags', [0.25, 0.25, 0.25]),
  arts: useTex({ c: [1, 1, 1], s: 0.2, h: 20, ns: 1 }, 'h_arts'),
  manq: { c: [0.9, 0.89, 0.86], s: 0.45, h: 45, r: 0.18 },
  bear: { c: [0.44, 0.28, 0.16], s: 0.05, h: 8, b: 0.4 },
  bearLight: { c: [0.76, 0.6, 0.42], s: 0.05, h: 8, b: 0.4 },
  heart: { c: [0.86, 0.06, 0.09], s: 0.2, h: 16, b: 0.4 },
  eye: { c: [0.03, 0.03, 0.03], s: 1.0, h: 80, r: 0.4 },
  leafDark: { c: [0.1, 0.3, 0.13], s: 0.6, h: 50, r: 0.15, b: 0.4 },
  leafLight: { c: [0.4, 0.58, 0.22], s: 0.2, h: 14, b: 0.5 },
  leafEdge: { c: [0.62, 0.66, 0.3], s: 0.2, h: 14, b: 0.5 },
  soil: { c: [0.2, 0.14, 0.1], s: 0.05, h: 8 },
  terracotta: { c: [0.7, 0.38, 0.24], s: 0.2, h: 20 },
  basket: { c: [0.66, 0.53, 0.36], s: 0.1, h: 10 },
  glow: { c: [1, 0.96, 0.88], e: [0.95, 0.84, 0.6], u: 1, ns: 1 },
  paper: { c: [1, 0.97, 0.9], e: [0.75, 0.66, 0.48], u: 1, ns: 1 },
  bag: { c: [0.08, 0.32, 0.72], s: 0.6, h: 50, r: 0.2 },
};
for (const m of HM.paint) Object.assign(m, { s: 0.05, h: 8 });
// 新しいエリアの小物の色
const XM = {
  poolFloor: useTex({ c: [1, 1, 1], s: 0.6, h: 70, r: 0.35, tm: 2, ts: [1 / 3, 1 / 3], to: [0, 0], ns: 1 }, 'f_pool'),
  lane: { c: [0.08, 0.22, 0.4], s: 0.3, h: 30, ns: 1 },
  ledge: useTex({ c: [1, 1, 1], s: 0.4, h: 60, r: 0.25, tm: 3, ts: [1 / 2, 1 / WALL_H] }, 'w_pool'),
  coping: { c: [0.86, 0.88, 0.88], s: 0.6, h: 60, r: 0.3 },
  ladder: { c: [0.8, 0.82, 0.84], s: 1.0, h: 90, r: 0.7 },
  board: { c: [0.18, 0.5, 0.75], s: 0.6, h: 60, r: 0.3 },
  skyLight: { c: [0.92, 0.97, 1], e: [0.95, 1, 1], u: 1, ns: 1 },
  skyFrame: { c: [0.85, 0.87, 0.88], s: 0.4, h: 40 },
  sodium: { c: [1, 0.7, 0.3], e: [1, 0.62, 0.22], u: 1, ns: 1 },
  concrete: { c: [0.56, 0.55, 0.52], s: 0.05, h: 10 },
  carPaint: [{ c: [0.62, 0.08, 0.06], s: 1.1, h: 110, r: 0.55 }, { c: [0.12, 0.2, 0.38], s: 1.1, h: 110, r: 0.55 },
    { c: [0.82, 0.82, 0.8], s: 1.1, h: 110, r: 0.55 }, { c: [0.12, 0.12, 0.13], s: 1.1, h: 110, r: 0.55 }],
  carGlass: { c: [0.05, 0.07, 0.09], s: 1.4, h: 140, r: 0.95 },
  tire: { c: [0.05, 0.05, 0.05], s: 0.2, h: 20 },
  headlight: { c: [1, 0.98, 0.9], e: [0.6, 0.58, 0.5], s: 1.2, h: 120, r: 0.6 },
  taillight: { c: [0.7, 0.05, 0.04], e: [0.35, 0.02, 0.02], s: 1.0, h: 100 },
  cone: { c: [0.95, 0.38, 0.05], s: 0.5, h: 40 },
  red: { c: [0.78, 0.04, 0.04], s: 1.2, h: 120, r: 0.6 },
  artWhite: { c: [0.92, 0.92, 0.9], s: 0.5, h: 50, r: 0.2 },
  artBlack: { c: [0.04, 0.04, 0.045], s: 1.2, h: 120, r: 0.8 },
  artYellow: { c: [0.95, 0.75, 0.05], s: 0.6, h: 60, r: 0.3 },
  suit: { c: [0.76, 0.6, 0.41], s: 0.5, h: 30, r: 0.15, b: 0.3 },
  visor: { c: [0.02, 0.02, 0.025], s: 1.6, h: 160, r: 1.0 },
  plinth: { c: [0.12, 0.12, 0.13], s: 0.4, h: 40, r: 0.2 },
  spot: { c: [1, 0.98, 0.9], e: [1, 0.96, 0.85], u: 1, ns: 1 },
  bedSheet: { c: [0.9, 0.92, 0.93], s: 0.1, h: 10 },
  blanket: { c: [0.46, 0.66, 0.78], s: 0.1, h: 10, b: 0.4 },
  curtain: { c: [0.55, 0.72, 0.66], s: 0.1, h: 10, b: 0.5 },
  neonPink: { c: [1, 0.2, 0.75], e: [1, 0.15, 0.7], u: 1, ns: 1 },
  neonCyan: { c: [0.2, 0.9, 1], e: [0.1, 0.85, 1], u: 1, ns: 1 },
  mirror: { c: [0.7, 0.72, 0.75], s: 2.0, h: 200, r: 1.0 },
  tableTop: { c: [0.08, 0.08, 0.09], s: 1.1, h: 110, r: 0.6 },
};
const signMat = (k, e) => useTex({ c: [1, 1, 1], s: 0.25, h: 40, r: 0.15, ns: 1, e: e || null }, 'sign:' + k);
// テクスチャつきの素材の、設定だけ変えた版（同じ絵を使う）
function texVariant(base, over) {
  const ent = texUsers.find(([m]) => m === base);
  const m = { ...base, ...over };
  delete m.tex;
  return ent ? useTex(m, ent[1]) : m;
}
const COL_MAT = {};
// 丸い柱：本体（UVを使って模様を一周に何回か並べる）と、足元・上の輪
function roundColumn(add, b, base, tileW, ring, top) {
  const key = b.kind + b.w;
  const m = COL_MAT[key] || (COL_MAT[key] = base.tex !== undefined || texUsers.some(([x]) => x === base)
    ? texVariant(base, { tm: 4, ts: [(Math.PI * b.w) / tileW, 1] }) : base);
  add('cyl', new Xf().t(b.x, 0, b.z).s(b.w, b.h, b.w), m);
  if (ring) add('cyl', new Xf().t(b.x, 0, b.z).s(b.w + 0.1, 0.16, b.w + 0.1), ring);
  if (top) add('cyl', new Xf().t(b.x, b.h - 0.26, b.z).s(b.w + 0.14, 0.26, b.w + 0.14), top);
}
// 三角形を1枚足す（法線の側から見て反時計回りになるように並べかえる）
function triPush(g, A, B, C, nA, nB, nC, uA, uB, uC) {
  const e1 = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], e2 = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
  const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
  const nn = [nA[0] + nB[0] + nC[0], nA[1] + nB[1] + nC[1], nA[2] + nB[2] + nC[2]];
  if (cr[0] * nn[0] + cr[1] * nn[1] + cr[2] * nn[2] < 0) { [B, C] = [C, B]; [nB, nC] = [nC, nB]; [uB, uC] = [uC, uB]; }
  g.p.push(...A, ...B, ...C); g.n.push(...nA, ...nB, ...nC); g.uv.push(...uA, ...uB, ...uC);
}
const quadPush = (g, A, B, C, D, nA, nB, nC, nD, uA, uB, uC, uD) => { triPush(g, A, B, C, nA, nB, nC, uA, uB, uC); triPush(g, A, C, D, nA, nC, nD, uA, uC, uD); };
// 曲がった帯（曲がった壁・天井の輪）：中心・半径・角度・高さ・厚さ。UVはメートル（横は中心線にそった長さ、縦は高さ）
function arcBandGeo(g, cx, cz, r, a0, a1, y0, y1, th) {
  const N = Math.max(8, Math.ceil((Math.abs(a1 - a0) * r) / 0.25));
  const ri = r - th / 2, ro = r + th / 2;
  const P = (t, rad, y) => [cx + Math.cos(t) * rad, y, cz + Math.sin(t) * rad];
  const full = Math.abs(Math.abs(a1 - a0) - Math.PI * 2) < 1e-6;
  for (let i = 0; i < N; i++) {
    const t0 = a0 + ((a1 - a0) * i) / N, t1 = a0 + ((a1 - a0) * (i + 1)) / N;
    const u0 = (t0 - a0) * r, u1 = (t1 - a0) * r;
    const no0 = [Math.cos(t0), 0, Math.sin(t0)], no1 = [Math.cos(t1), 0, Math.sin(t1)];
    const ni0 = no0.map((v) => -v), ni1 = no1.map((v) => -v), up = [0, 1, 0], dn = [0, -1, 0];
    quadPush(g, P(t0, ro, y0), P(t1, ro, y0), P(t1, ro, y1), P(t0, ro, y1), no0, no1, no1, no0, [u0, y0], [u1, y0], [u1, y1], [u0, y1]);
    quadPush(g, P(t0, ri, y0), P(t1, ri, y0), P(t1, ri, y1), P(t0, ri, y1), ni0, ni1, ni1, ni0, [u0, y0], [u1, y0], [u1, y1], [u0, y1]);
    quadPush(g, P(t0, ri, y1), P(t1, ri, y1), P(t1, ro, y1), P(t0, ro, y1), up, up, up, up, [u0, 0], [u1, 0], [u1, th], [u0, th]);
    if (y0 > 0.01) quadPush(g, P(t0, ri, y0), P(t1, ri, y0), P(t1, ro, y0), P(t0, ro, y0), dn, dn, dn, dn, [u0, 0], [u1, 0], [u1, th], [u0, th]);
  }
  if (!full) for (const [t, sg] of [[a0, -1], [a1, 1]]) {
    // 両はしのふた
    const tn = [-Math.sin(t) * sg * Math.sign(a1 - a0), 0, Math.cos(t) * sg * Math.sign(a1 - a0)];
    quadPush(g, P(t, ri, y0), P(t, ro, y0), P(t, ro, y1), P(t, ri, y1), tn, tn, tn, tn, [0, y0], [th, y0], [th, y1], [0, y1]);
  }
  return g;
}
// 出入り口の上の壁（アーチ or 平ら）。u：壁にそった座標、q：壁の厚みの向き
function headerGeo(g, axis, c, w, q0, q1, faces, arch) {
  const N = arch ? 18 : 1, H = WALL_H;
  const yS = 2.45, rise = Math.min(1.0, w * 0.32);
  const yOf = (u) => arch ? yS + rise * Math.sqrt(Math.max(0, 1 - ((u - c) / (w / 2)) ** 2)) : 2.75;
  const W = (u, y, q) => axis === 'x' ? [u, y, q] : [q, y, u];
  const Nq = (sg) => axis === 'x' ? [0, 0, sg] : [sg, 0, 0];
  for (let i = 0; i < N; i++) {
    const ua = c - w / 2 + (w * i) / N, ub = c - w / 2 + (w * (i + 1)) / N, ya = yOf(ua), yb = yOf(ub);
    for (const [q, sg] of faces) {
      const nq = Nq(sg);
      quadPush(g, W(ua, ya, q), W(ub, yb, q), W(ub, H, q), W(ua, H, q), nq, nq, nq, nq, [0, 0], [1, 0], [1, 1], [0, 1]);
    }
    // 下面（アーチの内側）
    const du = ub - ua, dy = yb - ya, l = Math.hypot(du, dy) || 1;
    const nu = dy / l, ny = -du / l;
    const ns = axis === 'x' ? [nu, ny, 0] : [0, ny, nu];
    quadPush(g, W(ua, ya, q0), W(ub, yb, q0), W(ub, yb, q1), W(ua, ya, q1), ns, ns, ns, ns, [0, 0], [1, 0], [1, 1], [0, 1]);
  }
  return g;
}
const newGeo = () => ({ p: [], n: [], uv: [] });

// 障害物・小物の見た目（本番マップとロビーで共用）
function propBox(add, b) {
  if (b.style || HOME_KINDS.has(b.kind)) { homeProp(add, b); return; }
  const along = b.w > b.d;
  if (b.kind === 'pillar') {
    roundColumn(add, b, MAT.plaster, 0.9, MAT.dark, MAT.white);
  } else if (b.kind === 'mpillar') {
    roundColumn(add, b, MAT.mosaic, 1.1, MAT.woodDark, MAT.dark);
  } else if (b.kind === 'pcol') {
    roundColumn(add, b, ZM.pool.wall, 2, XM.coping, XM.coping);
  } else if (b.kind === 'hcol') {
    roundColumn(add, b, XM.artWhite, 1, XM.plinth, XM.plinth);
  } else if (b.kind === 'screen') {
    // 3枚つなぎのついたて
    const n = 3, len = along ? b.w : b.d;
    for (let i = 0; i < n; i++) {
      const o = (i - (n - 1) / 2) * (len / n), zig = (i % 2 ? 0.08 : -0.08);
      const px = b.x + (along ? o : zig), pz = b.z + (along ? zig : o);
      add('box', new Xf().t(px, 0.95, pz).ry(along ? (i % 2 ? 0.15 : -0.15) : Math.PI / 2 + (i % 2 ? 0.15 : -0.15)).s(len / n - 0.04, 1.55, 0.05), MAT.screen);
      add('box', new Xf().t(px, 1.74, pz).ry(along ? 0 : Math.PI / 2).s(len / n, 0.04, 0.07), MAT.steel);
      add('box', new Xf().t(px, 0.09, pz).ry(along ? 0 : Math.PI / 2).s(0.05, 0.18, 0.4), MAT.steel);
    }
  } else if (b.kind === 'counter') {
    add('box', new Xf().t(b.x, b.h / 2 - 0.03, b.z).s(b.w - 0.06, b.h - 0.06, b.d - 0.06), MAT.counter);
    add('box', new Xf().t(b.x, b.h - 0.025, b.z).s(b.w + 0.08, 0.05, b.d + 0.08), MAT.counterTop);
    add('box', new Xf().t(b.x, 0.05, b.z).s(b.w - 0.02, 0.1, b.d - 0.02), MAT.dark);
  } else if (b.kind === 'ibc') {
    // 金網に入った白いタンク
    add('box', new Xf().t(b.x, 0.07, b.z).s(b.w, 0.14, b.d), MAT.pallet);
    add('box', new Xf().t(b.x, 0.72, b.z).s(b.w - 0.12, 1.05, b.d - 0.12), MAT.tank);
    add('cyl', new Xf().t(b.x, 1.24, b.z).s(0.25, 0.08, 0.25), MAT.tank);
    for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) {
      add('box', new Xf().t(b.x + sx * (b.w / 2 - 0.02), 0.74, b.z + sz * (b.d / 2 - 0.02)).s(0.03, 1.2, 0.03), MAT.steel);
      add('box', new Xf().t(b.x + sz * (b.w / 2 - 0.02), 0.74, b.z + sx * (b.d / 2 - 0.02)).s(0.03, 1.2, 0.03), MAT.steel);
    }
    for (const y of [0.3, 0.75, 1.2, 1.33]) {
      for (const sz of [-1, 1]) {
        add('box', new Xf().t(b.x, y, b.z + sz * (b.d / 2 - 0.02)).s(b.w, 0.025, 0.025), MAT.steel);
        add('box', new Xf().t(b.x + sz * (b.w / 2 - 0.02), y, b.z).s(0.025, 0.025, b.d), MAT.steel);
      }
    }
  } else if (b.kind === 'notice') {
    // 立て看板（表と裏）
    const f = new Xf().t(b.x, 0, b.z).ry(b.face || 0);
    add('box', f.clone().t(0, 0.86, 0).s(b.w, 1.52, 0.05), MAT.dark);
    add('quad', f.clone().t(0, 0.98, 0.027).s(b.w - 0.08, 1.2, 1), (b.x > 0) ? MAT.notice1 : MAT.notice0);
    add('box', f.clone().t(0, 0.02, 0).s(b.w * 0.8, 0.04, 0.45), MAT.dark);
  } else if (b.kind === 'planter') {
    add('cyl', new Xf().t(b.x, 0, b.z).s(b.w * 0.9, 0.6, b.d * 0.9), MAT.pot);
    add('cyl', new Xf().t(b.x, 0.58, b.z).s(b.w * 0.8, 0.04, b.d * 0.8), MAT.soil);
    const leaves = [[0, 1.05, 0, 0.8], [0.25, 0.9, 0.2, 0.55], [-0.25, 0.95, -0.15, 0.6], [0.15, 1.3, -0.15, 0.55], [-0.2, 1.25, 0.2, 0.5], [0, 1.55, 0, 0.45]];
    leaves.forEach(([dx, y, dz, r], i) => add('sphere', new Xf().t(b.x + dx, y, b.z + dz).s(r, r * 0.9, r), i % 2 ? MAT.leaf2 : MAT.leaf));
  } else if (b.kind === 'bench') {
    // 待合いす（3席。色ちがい）
    const fx = Math.sin(b.face), fz = Math.cos(b.face), len = along ? b.w : b.d;
    add('box', new Xf().t(b.x, 0.3, b.z).s(along ? b.w - 0.1 : 0.06, 0.05, along ? 0.06 : b.d - 0.1), MAT.metal);
    for (const sx of [-1, 1]) {
      const lx = b.x + (along ? sx * (len / 2 - 0.2) : 0), lz = b.z + (along ? 0 : sx * (len / 2 - 0.2));
      add('box', new Xf().t(lx, 0.15, lz).s(0.05, 0.3, 0.05), MAT.metal);
      add('box', new Xf().t(lx, 0.01, lz).ry(b.face).s(0.06, 0.02, 0.45), MAT.metal);
    }
    for (let i = 0; i < 3; i++) {
      const o = (i - 1) * 0.7;
      const cx = b.x + (along ? o : 0), cz = b.z + (along ? 0 : o);
      const sm = MAT.seat[(Math.round(b.x * 3 + b.z * 7) + i) & 3];
      add('box', new Xf().t(cx + fx * 0.02, 0.43, cz + fz * 0.02).ry(b.face).rx(-0.05).s(0.6, 0.05, 0.46), sm);
      add('box', new Xf().t(cx - fx * 0.24, 0.72, cz - fz * 0.24).ry(b.face).rx(-0.18).s(0.58, 0.5, 0.05), sm);
      add('box', new Xf().t(cx - fx * 0.2, 0.42, cz - fz * 0.2).ry(b.face).s(0.04, 0.3, 0.04), MAT.metal);
    }
  } else if (b.kind === 'vending') {
    // 本体（前の面の飾りは vendingFront）。前の飾りが当たり判定の箱の中に入るように、本体の前の面は 0.32m（箱は 0.4m）
    const F = new Xf().t(b.x, 0, b.z).ry(b.face || 0);
    add('box', F.clone().t(0, 0.06 + (b.h - 0.08) / 2, -0.04).s(1.0, b.h - 0.08, 0.72), MAT.vend);
    add('box', F.clone().t(0, b.h - 0.01, -0.02).s(1.02, 0.03, 0.78), MAT.vendBlack);       // 上のふた
    add('box', F.clone().t(0, 0.06, 0).s(1.0, 0.12, 0.8), MAT.vendBlack);                  // 足もとの台
    for (let i = 0; i < 6; i++) add('box', F.clone().t(-0.3 + i * 0.12, 0.06, 0.401).s(0.08, 0.015, 0.004), MAT.dark);   // 足もとの通気口
    for (const sx of [-1, 1]) {
      add('box', F.clone().t(sx * 0.502, 1.36, -0.04).s(0.006, 0.14, 0.7), MAT.vendWhite);   // 横の白い帯
      add('box', F.clone().t(sx * 0.502, 1.25, -0.04).s(0.006, 0.03, 0.7), MAT.vendChrome);
    }
  } else if (b.kind === 'cooler') {
    add('box', new Xf().t(b.x, 0.45, b.z).s(0.4, 0.9, 0.4), MAT.white);
    add('cyl', new Xf().t(b.x, 0.9, b.z).s(0.3, 0.42, 0.3), MAT.water);
  } else if (b.kind === 'bin') {
    add('cyl', new Xf().t(b.x, 0, b.z).s(0.42, 0.62, 0.42), MAT.biobag);
    add('cyl', new Xf().t(b.x, 0.62, b.z).s(0.45, 0.06, 0.45), MAT.dark);
  } else if (b.kind === 'cart') {
    add('box', new Xf().t(b.x, 0.85, b.z).s(0.66, 0.04, 1.05), MAT.white);
    add('box', new Xf().t(b.x, 0.45, b.z).s(0.62, 0.03, 1.0), MAT.white);
    add('box', new Xf().t(b.x, 0.15, b.z).s(0.62, 0.03, 1.0), MAT.white);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      add('cyl', new Xf().t(b.x + sx * 0.3, 0.06, b.z + sz * 0.48).s(0.035, 0.8, 0.035), MAT.metal);
      add('sphere', new Xf().t(b.x + sx * 0.3, 0.05, b.z + sz * 0.48).s(0.09), MAT.dark);
    }
    add('box', new Xf().t(b.x, 0.97, b.z - 0.15).s(0.3, 0.2, 0.3), MAT.biobag);
  } else if (b.kind === 'locker') {
    add('box', new Xf().t(b.x, b.h / 2, b.z).s(b.w, b.h, b.d), MAT.locker);
    let face, ox = 0, oz = 0;
    if (along) { face = b.z > 0 ? Math.PI : 0; oz = (b.z > 0 ? -1 : 1) * (b.d / 2 + 0.005); }
    else { face = b.x > 0 ? -Math.PI / 2 : Math.PI / 2; ox = (b.x > 0 ? -1 : 1) * (b.w / 2 + 0.005); }
    add('quad', new Xf().t(b.x + ox, b.h / 2, b.z + oz).ry(face).s((along ? b.w : b.d) - 0.04, b.h - 0.04, 1), MAT.lockerFront);
  } else if (b.kind === 'bed') {
    // 病院のベッド（頭は北の壁側）
    add('box', new Xf().t(b.x, 0.3, b.z).s(b.w, 0.06, b.d), MAT.steel);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('box', new Xf().t(b.x + sx * (b.w / 2 - 0.05), 0.15, b.z + sz * (b.d / 2 - 0.05)).s(0.05, 0.3, 0.05), MAT.steel);
    add('box', new Xf().t(b.x, 0.43, b.z).s(b.w - 0.08, 0.2, b.d - 0.08), XM.bedSheet);
    add('box', new Xf().t(b.x, 0.55, b.z + 0.25).s(b.w - 0.04, 0.06, b.d * 0.62), XM.blanket);
    add('box', new Xf().t(b.x, 0.58, b.z - b.d / 2 + 0.3).s(b.w * 0.62, 0.1, 0.34), XM.bedSheet);
    add('box', new Xf().t(b.x, 0.72, b.z - b.d / 2 + 0.03).s(b.w, 0.62, 0.05), MAT.steel);
  } else if (b.kind === 'curtain') {
    add('box', new Xf().t(b.x, 1.0, b.z).s(0.04, 1.75, b.d), XM.curtain);
    add('box', new Xf().t(b.x, 1.9, b.z).s(0.05, 0.04, b.d + 0.1), MAT.steel);
  } else if (b.kind === 'ledge') {
    // プールの縁（白いタイルの段）
    add('box', new Xf().t(b.x, b.h / 2, b.z).s(b.w, b.h, b.d), XM.ledge);
    add('box', new Xf().t(b.x, b.h + 0.02, b.z).s(b.w + 0.08, 0.04, b.d + 0.08), XM.coping);
  } else if (b.kind === 'lifechair') {
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('box', new Xf().t(b.x + sx * 0.36, 0.75, b.z + sz * 0.36).s(0.06, 1.5, 0.06), MAT.white);
    for (const y of [0.5, 1.0]) add('box', new Xf().t(b.x - 0.36, y, b.z).s(0.06, 0.04, 0.78), MAT.white);
    add('box', new Xf().t(b.x, 1.52, b.z).s(0.8, 0.06, 0.8), XM.board);
    add('box', new Xf().t(b.x + 0.37, 1.85, b.z).s(0.06, 0.6, 0.8), XM.board);
  } else if (b.kind === 'board') {
    // 飛び込み台（板はプール側＝南へ突き出す）
    add('box', new Xf().t(b.x, 0.25, b.z - 0.7).s(0.8, 0.5, 0.9), MAT.white);
    add('box', new Xf().t(b.x, 0.55, b.z + 0.25).s(0.5, 0.06, 2.4), XM.board);
    for (const sx of [-1, 1]) add('box', new Xf().t(b.x + sx * 0.36, 0.9, b.z - 0.9).s(0.05, 0.8, 0.05), XM.ladder);
  } else if (b.kind === 'car') {
    // 止まっている車（face：前の向き）
    const f = new Xf().t(b.x, 0, b.z).ry((b.rot || 0) + (b.face || 0));
    const paint = XM.carPaint[(b.tint || 0) & 3];
    add('box', f.clone().t(0, 0.52, 0).s(1.82, 0.55, 4.2), paint);
    add('box', f.clone().t(0, 1.0, -0.25).s(1.6, 0.48, 2.2), XM.carGlass);
    add('box', f.clone().t(0, 1.25, -0.25).s(1.62, 0.04, 2.05), paint);
    for (const [sx, sz] of [[-1, 1.35], [1, 1.35], [-1, -1.35], [1, -1.35]]) add('cyl', f.clone().t(sx * 0.86, 0.34, sz).rz(Math.PI / 2).t(0, -0.13, 0).s(0.66, 0.26, 0.66), XM.tire);
    for (const sx of [-0.62, 0.62]) {
      add('box', f.clone().t(sx, 0.62, 2.1).s(0.34, 0.12, 0.04), XM.headlight);
      add('box', f.clone().t(sx, 0.66, -2.1).s(0.34, 0.1, 0.04), XM.taillight);
    }
    // 細かい所：ドアのすき間・取っ手・ミラー・ホイール・前のグリル・ナンバー・ワイパー
    for (const sx of [-1, 1]) {
      for (const z of [0.42, -0.9]) add('box', f.clone().t(sx * 0.912, 0.55, z).s(0.012, 0.44, 0.018), XM.tire);
      for (const z of [0.05, -1.15]) add('box', f.clone().t(sx * 0.915, 0.7, z).s(0.014, 0.035, 0.16), LX.steel);
      add('box', f.clone().t(sx * 0.95, 0.99, 0.72).s(0.14, 0.1, 0.06), paint);
      add('box', f.clone().t(sx * 1.0, 0.99, 0.7).s(0.04, 0.08, 0.04), XM.tire);
      for (const sz of [1.35, -1.35]) add('cyl', f.clone().t(sx * 0.995, 0.34, sz).rz(Math.PI / 2).s(0.38, 0.02, 0.38), LX.steel);
    }
    add('box', f.clone().t(0, 0.5, 2.105).s(0.8, 0.16, 0.02), XM.tire);
    add('box', f.clone().t(0, 0.34, 2.112).s(0.46, 0.11, 0.015), LX.plateW);
    add('box', f.clone().t(0, 0.42, -2.112).s(0.46, 0.11, 0.015), LX.plateW);
    for (const sx of [-0.35, 0.35]) add('box', f.clone().t(sx, 0.82, 0.88).rx(-0.5).ry(0.15 * Math.sign(sx)).s(0.55, 0.015, 0.03), XM.tire);
  } else if (b.kind === 'cpillar') {
    add('box', new Xf().t(b.x, b.h / 2, b.z).s(b.w, b.h, b.d), XM.concrete);
    add('box', new Xf().t(b.x, 0.4, b.z).s(b.w + 0.02, 0.8, b.d + 0.02), MAT.hazard);
    add('box', new Xf().t(b.x, 0.12, b.z).s(b.w + 0.03, 0.24, b.d + 0.03), MAT.dark);
  } else if (b.kind === 'cone') {
    add('box', new Xf().t(b.x, 0.02, b.z).s(0.4, 0.04, 0.4), XM.cone);
    add('cone', new Xf().t(b.x, 0.04, b.z).s(0.3, 0.56, 0.3), XM.cone);
    add('cyl', new Xf().t(b.x, 0.26, b.z).s(0.19, 0.08, 0.19), MAT.white);
  } else if (b.kind === 'ringfoot') {
    // 大きな赤い輪のアーチ（左の足のときに1回だけ描く）
    add('box', new Xf().t(b.x, 0.33, b.z).s(0.6, 0.66, 0.6), XM.red);
    if (b.x < 0) {
      const cx = 0, cy = 0.66, R0 = 2.45, N = 22;
      for (let i = 0; i < N; i++) {
        const a = Math.PI * (i + 0.5) / N, segLen = Math.PI * R0 / N + 0.04;
        add('box', new Xf().t(cx + Math.cos(a) * R0, cy + Math.sin(a) * R0, b.z).rz(a).s(0.6, segLen, 0.6), XM.red);
      }
    }
  } else if (b.kind === 'cubes') {
    // 傾いて積み重なった立方体（白・黒・黄）
    add('box', new Xf().t(b.x, 0.8, b.z).ry(0.35).s(1.6, 1.6, 1.6), XM.artWhite);
    add('box', new Xf().t(b.x + 0.15, 2.05, b.z - 0.1).ry(-0.5).rx(0.35).rz(0.25).s(1.05, 1.05, 1.05), XM.artBlack);
    add('box', new Xf().t(b.x - 0.1, 2.85, b.z + 0.1).ry(0.9).rx(-0.5).s(0.55, 0.55, 0.55), XM.artYellow);
  } else if (b.kind === 'head') {
    // 巨大な防護服の頭の像（部屋の真ん中を向く）
    const yaw = Math.atan2(-b.x, 11 - b.z);
    const f = new Xf().t(b.x, 0, b.z).ry(yaw);
    add('box', f.clone().t(0, 0.3, 0).s(2.5, 0.6, 2.5), XM.plinth);
    add('sphere', f.clone().t(0, 1.8, 0).s(2.3, 2.4, 2.2), XM.suit);
    add('sphere', f.clone().t(0, 3.0, -0.05).s(0.85, 0.5, 0.85), XM.suit);
    add('sphere', f.clone().t(0, 1.75, 0.78).s(1.55, 1.6, 0.8), XM.visor);
    add('cyl', f.clone().t(0, 0.6, 0).s(2.1, 0.25, 2.1), XM.suit);
  } else if (b.kind === 'djbooth') {
    add('box', new Xf().t(b.x, b.h / 2, b.z).s(b.w, b.h, b.d), MAT.dark);
    add('box', new Xf().t(b.x, b.h - 0.04, b.z - b.d / 2 - 0.01).s(b.w, 0.05, 0.02), XM.neonPink);
    add('box', new Xf().t(b.x, 0.08, b.z - b.d / 2 - 0.01).s(b.w, 0.04, 0.02), XM.neonCyan);
    for (const sx of [-0.8, 0.8]) add('cyl', new Xf().t(b.x + sx, b.h, b.z).s(0.6, 0.04, 0.6), MAT.metal);
  } else if (b.kind === 'table') {
    add('cyl', new Xf().t(b.x, 0, b.z).s(0.5, 0.03, 0.5), MAT.metal);
    add('cyl', new Xf().t(b.x, 0, b.z).s(0.08, 0.95, 0.08), MAT.steel);
    add('cyl', new Xf().t(b.x, 0.95, b.z).s(0.85, 0.05, 0.85), XM.tableTop);
    add('cyl', new Xf().t(b.x, 1.0, b.z).s(0.06, 0.16, 0.06), XM.neonPink);
  }
}
// ============================================================
// LIAR HOME（家具店）の小物と飾り
// ============================================================
// たくさんの小さな箱を、素材ごとに1つの形にまとめる（スマホで描く回数を減らす）
const UNIT_BOX = (() => {
  const f = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]],
    [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
  return f.map(([n, u, v]) => ({ n, c: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => [0, 1, 2].map((i) => 0.5 * (n[i] + a * u[i] + b * v[i]))) }));
})();
// まとめて描くときの、ポリゴンの少ない形（球・円柱・円すい・先細りの筒）。p・n は3つずつ（三角形）
const TMPL = (() => {
  const sph = (lat, lon) => {
    const o = { p: [], n: [] };
    const pt = (i, j) => { const th = (i / lat) * Math.PI, ph = (j / lon) * Math.PI * 2; return [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)]; };
    for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
      const q = i === 0 ? [[i, j], [i + 1, j], [i + 1, j + 1]] : i === lat - 1 ? [[i, j], [i + 1, j], [i, j + 1]] : [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]];
      for (const [a, b] of q) { const v = pt(a, b); o.p.push(v[0] / 2, v[1] / 2, v[2] / 2); o.n.push(...v); }
    }
    return o;
  };
  const tube = (r0, seg, caps) => {
    const o = { p: [], n: [] }, sl = 0.5 - r0, nl = Math.hypot(1, sl);
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
      const s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
      const n0 = [s0 / nl, -sl / nl, c0 / nl], n1 = [s1 / nl, -sl / nl, c1 / nl];
      o.p.push(s0 * r0, 0, c0 * r0, s1 * r0, 0, c1 * r0, s1 * 0.5, 1, c1 * 0.5, s0 * r0, 0, c0 * r0, s1 * 0.5, 1, c1 * 0.5, s0 * 0.5, 1, c0 * 0.5);
      o.n.push(...n0, ...n1, ...n1, ...n0, ...n1, ...n0);
      if (caps) {
        o.p.push(0, 1, 0, s0 * 0.5, 1, c0 * 0.5, s1 * 0.5, 1, c1 * 0.5); o.n.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
        o.p.push(0, 0, 0, s1 * r0, 0, c1 * r0, s0 * r0, 0, c0 * r0); o.n.push(0, -1, 0, 0, -1, 0, 0, -1, 0);
      }
    }
    return o;
  };
  const cone = (seg) => {
    const o = { p: [], n: [] };
    for (let j = 0; j < seg; j++) {
      const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
      o.p.push(0, 1, 0, Math.sin(a0) * 0.5, 0, Math.cos(a0) * 0.5, Math.sin(a1) * 0.5, 0, Math.cos(a1) * 0.5);
      o.n.push(Math.sin((a0 + a1) / 2), 0.3, Math.cos((a0 + a1) / 2), Math.sin(a0), 0.3, Math.cos(a0), Math.sin(a1), 0.3, Math.cos(a1));
    }
    return o;
  };
  return { sphere: sph(6, 9), sphereMd: sph(5, 7), sphereLo: sph(4, 6), leaf: sph(3, 8), stem: tube(0.5, 5, false), cyl: tube(0.5, 10, true), cone: cone(10), limb: tube(0.41, 8, false), limb2: tube(0.35, 8, false) };
})();
function makeBatcher() {
  const groups = new Map();
  const tp = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  const tn = (m, n) => { const v = [m[0] * n[0] + m[4] * n[1] + m[8] * n[2], m[1] * n[0] + m[5] * n[1] + m[9] * n[2], m[2] * n[0] + m[6] * n[1] + m[10] * n[2]]; const l = Math.hypot(...v) || 1; return v.map((x) => x / l); };
  return {
    // まとめてよい素材：テクスチャなし・透明でない
    ok: (mat) => mat && !mat.tex && mat.a === undefined && !texUsers.some(([m]) => m === mat),
    box(xf, mat) {
      let g = groups.get(mat);
      if (!g) groups.set(mat, g = newGeo());
      const m = xf.m;
      for (const fc of UNIT_BOX) {
        const P = fc.c.map((p) => tp(m, p));
        // 面の向き：変換した辺の外積（縮めた箱でも正しい向きになる）
        const e1 = [P[1][0] - P[0][0], P[1][1] - P[0][1], P[1][2] - P[0][2]], e2 = [P[3][0] - P[0][0], P[3][1] - P[0][1], P[3][2] - P[0][2]];
        let nn = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        const ref = tn(m, fc.n);
        const l = Math.hypot(...nn) || 1; nn = nn.map((x) => x / l);
        if (nn[0] * ref[0] + nn[1] * ref[1] + nn[2] * ref[2] < 0) nn = nn.map((x) => -x);
        quadPush(g, P[0], P[1], P[2], P[3], nn, nn, nn, nn, [0, 0], [1, 0], [1, 1], [0, 1]);
      }
    },
    // 球・円柱などを、変換してそのまま足す（法線は逆転置行列で）
    geo(name, xf, mat) {
      const T = TMPL[name];
      let g = groups.get(mat);
      if (!g) groups.set(mat, g = newGeo());
      const m = xf.m;
      const c0 = [m[0], m[1], m[2]], c1 = [m[4], m[5], m[6]], c2 = [m[8], m[9], m[10]];
      const cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const k0 = cr(c1, c2), k1 = cr(c2, c0), k2 = cr(c0, c1);
      const det = c0[0] * k0[0] + c0[1] * k0[1] + c0[2] * k0[2], sg = det < 0 ? -1 : 1, order = det < 0 ? [0, 6, 3] : [0, 3, 6];
      const P = T.p, N = T.n;
      for (let i = 0; i < P.length; i += 9) for (const o of order) {
        const x = P[i + o], y = P[i + o + 1], z = P[i + o + 2], a = N[i + o], b = N[i + o + 1], c = N[i + o + 2];
        g.p.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
        const nx = (k0[0] * a + k1[0] * b + k2[0] * c) * sg, ny = (k0[1] * a + k1[1] * b + k2[1] * c) * sg, nz = (k0[2] * a + k1[2] * b + k2[2] * c) * sg;
        const l = Math.hypot(nx, ny, nz) || 1;
        g.n.push(nx / l, ny / l, nz / l); g.uv.push(0, 0);
      }
    },
    flush(custom) { let i = 0; for (const [mat, g] of groups) if (g.p.length) custom('batch' + (i++), g, mat); groups.clear(); },
  };
}
// 何枚もの絵を1枚にまとめた素材の板を、1つの形にまとめる（cols×rows のうち cell 番目。上の段から）
function makeAtlas(mat, cols, rows) {
  const g = newGeo();
  return {
    quad(xf, cell, both = true) {
      const m = xf.m, cx = cell % cols, cy = Math.floor(cell / cols), ep = 0.002;
      const u0 = cx / cols + ep, u1 = (cx + 1) / cols - ep, v1 = 1 - cy / rows - ep, v0 = 1 - (cy + 1) / rows + ep;
      const P = (x, y) => [m[0] * x + m[4] * y + m[12], m[1] * x + m[5] * y + m[13], m[2] * x + m[6] * y + m[14]];
      const nz = [m[8], m[9], m[10]], l = Math.hypot(...nz) || 1, n = nz.map((v) => v / l);
      quadPush(g, P(-0.5, -0.5), P(0.5, -0.5), P(0.5, 0.5), P(-0.5, 0.5), n, n, n, n, [u0, v0], [u1, v0], [u1, v1], [u0, v1]);
      if (both) this.quad(xf.clone().ry(Math.PI), cell, false);
    },
    flush(custom, name) { if (g.p.length) custom(name, g, mat); },
  };
}
// 自販機の前の面（施設・LIAR HOME・草原）：上の光る看板・ガラスの中の光る棚に缶とペットボトル（値札・押しボタン）・
//  右の操作盤（値段の表示・お金の口・お札の口・カードの口・おつりのレバー）・下の取り出し口（ふた）とおつりの口。
//  A：小さな形をまとめて描く add（まとめられない素材はそのまま描かれる）。atl：絵の板（head・ctrl・low）をまとめるもの。y0：地面の高さ
//  ローカル：+z が前。本体の前の面は z＝0.32、飾りは 0.32〜0.41（当たり判定の箱 0.4m の中）
function vendingFront(A, v, atl, y0 = 0) {
  const F = new Xf().t(v.x, y0, v.z).ry(v.face);
  const P = (x, y, z) => F.clone().t(x, y, z);
  const box = (x, y, z, w, h, d, mat) => A('box', P(x, y, z).s(w, h, d), mat);
  const Z = 0.32;
  // 前の板（窓・操作盤・下の板のまわり）
  box(0, 0.45, Z + 0.012, 1.0, 0.66, 0.024, MAT.vend);          // 下
  box(-0.47, 1.2, Z + 0.012, 0.06, 0.84, 0.024, MAT.vend);      // 窓の左
  box(0.34, 1.2, Z + 0.012, 0.32, 0.84, 0.024, MAT.vend);       // 窓の右（操作盤）
  box(0, 1.76, Z + 0.012, 1.0, 0.28, 0.024, MAT.vend);          // 上（看板）
  // 光る看板
  atl.head.quad(P(0, 1.755, Z + 0.026).s(0.94, 0.2, 1), 0, false);
  box(0, 1.645, Z + 0.03, 0.96, 0.012, 0.012, MAT.vendChrome);
  // 窓：奥の光る板・棚・品物
  const wx0 = -0.44, wx1 = 0.18, wy0 = 0.79, wy1 = 1.63, wcx = (wx0 + wx1) / 2, ww = wx1 - wx0;
  box(wcx, (wy0 + wy1) / 2, Z + 0.004, ww, wy1 - wy0, 0.008, MAT.vendLit);
  const rows = [0.84, 1.1, 1.36], n = 7;
  for (let r = 0; r < rows.length; r++) {
    const by = rows[r];
    box(wcx, by - 0.012, Z + 0.045, ww - 0.01, 0.022, 0.07, MAT.vendShelf);   // 棚
    for (let i = 0; i < n; i++) {
      const ix = wx0 + 0.045 + i * ((ww - 0.09) / (n - 1)), seed = hrand(v.x + i, v.z + r, 3);
      const mat = MAT.vendCan[Math.floor(hrand(i * 1.7 + r, v.x, v.z) * MAT.vendCan.length)];
      if (seed < 0.55) {   // 缶
        A('cyl', P(ix, by, Z + 0.045).s(0.058, 0.11, 0.058), mat);
        box(ix, by + 0.114, Z + 0.045, 0.036, 0.008, 0.036, MAT.vendCap);
      } else {             // ペットボトル
        A('cyl', P(ix, by, Z + 0.045).s(0.062, 0.15, 0.062), mat);
        A('cone', P(ix, by + 0.15, Z + 0.045).s(0.062, 0.035, 0.062), mat);
        box(ix, by + 0.192, Z + 0.045, 0.024, 0.02, 0.024, MAT.vendCap);
      }
      box(ix, by - 0.006, Z + 0.081, 0.05, 0.016, 0.004, MAT.vendWhite);    // 値札
      box(ix, by - 0.034, Z + 0.086, 0.04, 0.014, 0.008, MAT.vendBtn);      // 押しボタン（光る）
    }
    box(wcx, by - 0.034, Z + 0.081, ww, 0.026, 0.006, MAT.vendBlack);       // ボタンの帯
  }
  // 窓のふち（銀）とガラス
  box(wcx, wy1 + 0.008, Z + 0.05, ww + 0.03, 0.016, 0.1, MAT.vendChrome);
  box(wcx, wy0 - 0.008, Z + 0.05, ww + 0.03, 0.016, 0.1, MAT.vendChrome);
  box(wx0 - 0.008, (wy0 + wy1) / 2, Z + 0.05, 0.016, wy1 - wy0, 0.1, MAT.vendChrome);
  box(wx1 + 0.008, (wy0 + wy1) / 2, Z + 0.05, 0.016, wy1 - wy0, 0.1, MAT.vendChrome);
  // ガラス（すけた板は描けないので、ななめの細い光の筋でガラスに見せる）
  for (const [gx, gw] of [[-0.24, 0.009], [-0.2, 0.004], [0.03, 0.006]]) A('box', P(gx, (wy0 + wy1) / 2, Z + 0.098).rz(0.5).s(gw, (wy1 - wy0) * 0.9, 0.002), MAT.vendShine);
  // 右の操作盤（絵＋お金の口など）
  atl.ctrl.quad(P(0.335, 1.21, Z + 0.025).s(0.27, 0.82, 1), 0, false);
  box(0.335, 1.535, Z + 0.032, 0.17, 0.05, 0.016, MAT.vendBlack);   // 値段の表示
  box(0.335, 1.535, Z + 0.041, 0.15, 0.03, 0.004, MAT.vendLed);
  box(0.3, 1.36, Z + 0.034, 0.06, 0.09, 0.02, MAT.vendChrome);       // お金の口
  box(0.3, 1.36, Z + 0.045, 0.008, 0.05, 0.004, MAT.vendBlack);
  box(0.39, 1.33, Z + 0.036, 0.035, 0.06, 0.024, MAT.vendChrome);    // おつりのレバー
  box(0.335, 1.15, Z + 0.042, 0.16, 0.07, 0.036, MAT.vendBlack);     // お札の口
  box(0.335, 1.155, Z + 0.061, 0.11, 0.008, 0.004, MAT.vendChrome);
  box(0.4, 1.13, Z + 0.061, 0.012, 0.012, 0.004, MAT.vendGreen);
  box(0.35, 0.96, Z + 0.032, 0.13, 0.11, 0.016, MAT.vendBlack);      // カードの口
  box(0.35, 0.96, Z + 0.041, 0.09, 0.06, 0.004, MAT.vendBtn);
  // 下の板（絵）・取り出し口（ふた）・おつりの口
  atl.low.quad(P(0, 0.45, Z + 0.025).s(0.94, 0.62, 1), 0, false);
  const px = -0.14, pw = 0.5;
  box(px, 0.43, Z + 0.05, pw + 0.04, 0.018, 0.06, MAT.vendChrome);
  box(px, 0.19, Z + 0.05, pw + 0.04, 0.018, 0.06, MAT.vendChrome);
  box(px - pw / 2 - 0.01, 0.31, Z + 0.05, 0.018, 0.25, 0.06, MAT.vendChrome);
  box(px + pw / 2 + 0.01, 0.31, Z + 0.05, 0.018, 0.25, 0.06, MAT.vendChrome);
  box(px, 0.31, Z + 0.028, pw, 0.23, 0.01, MAT.vendBlack);
  A('box', P(px, 0.33, Z + 0.06).rx(0.12).s(pw - 0.01, 0.2, 0.008), MAT.vendFlap);   // すこし前に傾いたふた
  box(0.33, 0.33, Z + 0.04, 0.15, 0.1, 0.04, MAT.vendChrome);        // おつりの口
  box(0.33, 0.33, Z + 0.061, 0.11, 0.065, 0.004, MAT.vendBlack);
}
// 同じ場所なら毎回同じになる乱数（棚の品物の色など）
const hrand = (a, b, c = 0) => { const v = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453; return v - Math.floor(v); };
const HOME_KINDS = new Set(['pwall', 'mshelf', 'wshelf', 'ctable', 'armchair', 'flamp', 'bookcase', 'kcounter', 'fridge', 'dtable', 'hbed', 'nstand',
  'wardrobe', 'dresser', 'desk', 'dset', 'fcounter', 'cashier', 'traystack', 'trayrack', 'mbin', 'mtable', 'textile', 'lampstand', 'rugpile',
  'framestand', 'plantstand', 'rack', 'pallet', 'trolley', 'checkout', 'bistro', 'hightable', 'bagstand',
  'hplant', 'plushbin', 'bigbear', 'mannequin', 'pencilbox', 'cartrow', 'cubeshelf']);
// 向きつきの枠 f のローカル (lx, lz) → 世界の [x, z]
const loc2 = (f, lx, lz) => [f.m[0] * lx + f.m[8] * lz + f.m[12], f.m[2] * lx + f.m[10] * lz + f.m[14]];
// 向きつきの小物：手前（face の向き）がローカルの +z。長さ L はローカル x、奥行き D はローカル z
const homeDims = (b) => (Math.abs(Math.sin(b.face || 0)) > 0.5 ? [b.d, b.w] : [b.w, b.d]);
const homeFrame = (b) => new Xf().t(b.x, 0, b.z).ry((b.rot || 0) + (b.face || 0));
function homeChair(add, f, mat, legs = HM.black) {
  // f：いすの真ん中（床）。手前がローカルの +z
  add('box', f.clone().t(0, 0.45, 0).s(0.42, 0.04, 0.42), mat);
  add('box', f.clone().t(0, 0.7, -0.2).s(0.42, 0.46, 0.04), mat);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('box', f.clone().t(sx * 0.18, 0.22, sz * 0.18).s(0.03, 0.44, 0.03), legs);
}
function homeGoods(add, f, w, h, d, seedA, seedB, n = 3) {
  // 棚板の上の品物（色ちがいの箱）。f：棚板のまん中の上
  for (let i = 0; i < n; i++) {
    const r = hrand(seedA, seedB, i), r2 = hrand(seedB, seedA, i + 7);
    const bw = (w / n) * (0.6 + 0.3 * r), bh = h * (0.45 + 0.5 * r2);
    add('box', f.clone().t(-w / 2 + (w / n) * (i + 0.5), bh / 2, 0).s(bw, bh, d * (0.6 + 0.3 * r2)), HM.goods[Math.floor(r * 97) % HM.goods.length]);
  }
}
// 棒（2点のあいだの細い円柱）
function homeStick(add, x0, y0, z0, x1, y1, z1, r, mat) {
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0, len = Math.hypot(dx, dy, dz) || 1e-4;
  add('stem', new Xf().t(x0, y0, z0).ry(Math.atan2(dx, dz)).rx(Math.acos(Math.max(-1, Math.min(1, dy / len)))).s(r * 2, len, r * 2), mat);
}
// クマのぬいぐるみ（すわった形）。f：お尻の下の床・前がローカルの +z。s：高さ（m）
function homeBear(add, f, s, light = false) {
  const B = light ? HM.bearLight : HM.bear, Lt = light ? HM.white : HM.bearLight;
  const S = (x, y, z, sx, sy, sz, mat, lo) => add(lo === 2 ? 'sphereMd' : lo ? 'sphereLo' : 'sphere', f.clone().t(x * s, y * s, z * s).s(sx * s, sy * s, sz * s), mat);
  S(0, 0.32, 0, 0.52, 0.58, 0.44, B);
  S(0, 0.3, 0.13, 0.32, 0.36, 0.2, Lt, 2);
  S(0, 0.76, 0.02, 0.48, 0.43, 0.42, B);
  S(0, 0.71, 0.2, 0.21, 0.15, 0.15, Lt, 2);
  S(0, 0.735, 0.275, 0.075, 0.05, 0.04, HM.eye, true);
  for (const sx of [-1, 1]) {
    S(sx * 0.09, 0.81, 0.19, 0.045, 0.05, 0.03, HM.eye, true);
    S(sx * 0.17, 0.95, 0, 0.15, 0.15, 0.08, B, 2);
    S(sx * 0.17, 0.95, 0.03, 0.08, 0.08, 0.04, Lt, true);
    add('sphereMd', f.clone().t(sx * 0.25 * s, 0.4 * s, 0.1 * s).rz(sx * 0.45).rx(-0.3).s(0.15 * s, 0.32 * s, 0.15 * s), B);
    S(sx * 0.15, 0.11, 0.2, 0.18, 0.16, 0.34, B, 2);
    S(sx * 0.15, 0.12, 0.36, 0.13, 0.13, 0.04, Lt, true);
  }
}
// ハートのクッション。f：まん中・前がローカルの +z。s：大きさ（m）
function homeHeart(add, f, s) {
  // 45度まわした四角に、上の2辺の丸をのせた形
  for (const sx of [-1, 1]) add('sphere', f.clone().t(sx * 0.177 * s, 0.2 * s, 0).s(0.5 * s, 0.5 * s, 0.28 * s), HM.heart);
  add('box', f.clone().t(0, 0.02 * s, 0).rz(Math.PI / 4).s(0.5 * s, 0.5 * s, 0.22 * s), HM.heart);
}
// 観葉植物（v：0 モンステラ・1 ゴムの木・2 サンスベリア・3 小さな鉢）。高さ h
function homePlant(add0, x, z, v, h, seed = x * 7 + z, y0 = 0) {
  const add = y0 ? (mesh, xf, mat) => { xf.m[13] += y0; add0(mesh, xf, mat); } : add0;
  const pot = [HM.white, HM.terracotta, HM.basket, HM.black][Math.floor(hrand(seed, 3) * 4)];
  const pr = v === 3 ? 0.11 : v === 2 ? 0.22 : 0.27, ph = v === 3 ? 0.14 : v === 2 ? 0.34 : 0.4;
  add('cyl', new Xf().t(x, 0, z).s(pr * 1.7, ph, pr * 1.7), pot);
  add('cyl', new Xf().t(x, ph - 0.03, z).s(pr * 1.86, 0.05, pr * 1.86), pot);
  add('cyl', new Xf().t(x, ph - 0.02, z).s(pr * 1.6, 0.03, pr * 1.6), HM.soil);
  if (v === 0 || v === 3) {
    // 大きな葉が四方に広がる
    const n = v === 3 ? 6 : 10, sc = v === 3 ? 0.35 : 1;
    for (let i = 0; i < n; i++) {
      const a = i * 2.4 + seed, up = hrand(seed, i), r = (0.18 + 0.28 * up) * sc, y = ph + (0.25 + (h - ph - 0.35) * (0.35 + 0.65 * hrand(i, seed))) * (v === 3 ? 0.5 : 1);
      const lx = x + Math.sin(a) * r, lz = z + Math.cos(a) * r;
      homeStick(add, x + Math.sin(a) * 0.05, ph, z + Math.cos(a) * 0.05, lx, y, lz, 0.012 * (v === 3 ? 0.7 : 1), HM.leafLight);
      add('leaf', new Xf().t(lx + Math.sin(a) * 0.14 * sc, y + 0.02, lz + Math.cos(a) * 0.14 * sc).ry(a).rx(0.35 + 0.3 * up).rz((hrand(i, seed, 2) - 0.5) * 0.5)
        .s(0.34 * sc, 0.035 * sc, 0.44 * sc), i % 3 ? HM.leaf : HM.leafDark);
    }
    // 小さな鉢を高い所に置いたときは、つるが垂れる
    if (v === 3 && y0 > 0) for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + seed;
      for (let j = 0; j < 6; j++) {
        const r = 0.12 + j * 0.035, y = ph - j * 0.13;
        add('leaf', new Xf().t(x + Math.sin(a) * r, y, z + Math.cos(a) * r).ry(a + j).s(0.09, 0.05, 0.11), j % 2 ? HM.leaf : HM.leafLight);
      }
    }
  } else if (v === 1) {
    // まっすぐな幹に、つやのある葉
    homeStick(add, x, ph, z, x + 0.03, h - 0.1, z - 0.02, 0.022, HM.oak);
    for (let i = 0; i < 16; i++) {
      const a = i * 2.2 + seed, y = ph + 0.45 + (h - ph - 0.55) * (i / 15), r = 0.1 + 0.1 * hrand(seed, i);
      add('leaf', new Xf().t(x + Math.sin(a) * r, y, z + Math.cos(a) * r).ry(a).rx(-0.5 + 0.5 * hrand(i, seed)).s(0.17, 0.025, 0.25), HM.leafDark);
    }
  } else {
    // 剣のような細い葉が上に伸びる
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4 + seed, r = 0.05 + 0.09 * hrand(seed, i), hh = (h - ph) * (0.6 + 0.4 * hrand(i, seed));
      add('cone', new Xf().t(x + Math.sin(a) * r, ph - 0.02, z + Math.cos(a) * r).ry(a).rx((hrand(seed, i, 3) - 0.5) * 0.25).s(0.11, hh, 0.03), i % 2 ? HM.leafDark : HM.leafEdge);
    }
  }
}
// マネキン（tint があればセーターを着ている）。f：足もと・前がローカルの +z
function homeMannequin(add, f, tint) {
  const sk = HM.manq, top = tint ? HM.fabric[[0, 1, 4, 3][tint % 4]] : sk;
  add('cyl', f.clone().s(0.44, 0.03, 0.44), HM.steel);
  add('cyl', f.clone().t(0, 0.03, -0.04).s(0.05, 0.9, 0.05), HM.steel);
  for (const sx of [-1, 1]) {
    add('limb2', f.clone().t(sx * 0.1, 0.07, 0).rz(-sx * 0.03).s(0.13, 0.9, 0.14), sk);
    add('sphere', f.clone().t(sx * 0.1, 0.05, 0.05).s(0.09, 0.07, 0.21), sk);
    add('limb2', f.clone().t(sx * 0.255, 0.86, 0.02).rz(sx * 0.1).s(0.085, 0.56, 0.09), sx < 0 && tint ? top : sk);
    add('sphere', f.clone().t(sx * 0.258, 0.83, 0.03).s(0.06, 0.11, 0.045), sk);
    if (tint) add('limb2', f.clone().t(sx * 0.235, 1.12, 0.02).rz(sx * 0.1).s(0.11, 0.32, 0.11), top);
  }
  add('sphere', f.clone().t(0, 0.96, 0).s(0.33, 0.24, 0.23), tint ? HM.fabric[5] : sk);
  add('limb', f.clone().t(0, 0.97, 0).s(0.31, 0.5, 0.21), top);
  add('sphere', f.clone().t(0, 1.43, 0).s(0.44, 0.15, 0.22), top);
  add('cyl', f.clone().t(0, 1.46, 0.01).s(0.085, 0.14, 0.085), sk);
  add('sphere', f.clone().t(0, 1.69, 0.015).s(0.18, 0.25, 0.2), sk);
}
function homeProp(add, b) {
  const k = b.kind;
  if (k === 'bench') {
    const [L] = homeDims(b);
    const f = new Xf().t(b.x, 0, b.z).ry(b.face);
    const fab = HM.fabric[(b.tint || 0) % HM.fabric.length];
    if (b.style === 'sofa') {
      add('box', f.clone().t(0, 0.2, -0.04).s(L, 0.26, 0.82), fab);
      for (const o of [-0.7, 0, 0.7]) add('box', f.clone().t(o, 0.4, 0.03).s(0.68, 0.14, 0.66), fab);
      add('box', f.clone().t(0, 0.62, -0.38).s(L, 0.6, 0.16), fab);
      for (const o of [-0.7, 0, 0.7]) add('box', f.clone().t(o, 0.68, -0.25).rx(-0.12).s(0.64, 0.42, 0.13), fab);
      for (const sx of [-1, 1]) add('box', f.clone().t(sx * (L / 2 + 0.08), 0.34, -0.04).s(0.16, 0.42, 0.82), fab);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('box', f.clone().t(sx * (L / 2), 0.035, sz * 0.32).s(0.05, 0.07, 0.05), HM.oak);
      // クッション（両はし）・ハートのクッション・ひざかけ
      const t = b.tint || 0;
      add('box', f.clone().t(-L / 2 + 0.2, 0.62, -0.2).ry(0.25).rx(-0.3).s(0.36, 0.36, 0.1), HM.goods[[2, 4, 6, 1, 3, 0][t % 6]]);
      add('box', f.clone().t(L / 2 - 0.2, 0.62, -0.2).ry(-0.2).rx(-0.3).s(0.36, 0.36, 0.1), HM.fabric[(t + 2) % HM.fabric.length]);
      if (t % 2 === 0) homeHeart(add, f.clone().t(L / 2 - 0.42, 0.6, -0.16).ry(-0.3).rx(-0.3), 0.3);
      add('box', f.clone().t(-L / 2 + 0.5, 0.48, 0.12).ry(0.1).s(0.5, 0.03, 0.62), HM.rug[(t + 3) % HM.rug.length]);
    } else if (b.style === 'bedbench') {
      add('box', f.clone().t(0, 0.27, 0).s(L - 0.1, 0.18, 0.44), fab);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('box', f.clone().t(sx * (L / 2 - 0.12), 0.09, sz * 0.16).s(0.05, 0.18, 0.05), HM.oak);
      add('box', f.clone().t(0, 0.4, 0).s(L - 0.1, 0.06, 0.44), fab);
    } else {
      // diner（背もたれつきの木のベンチ）・plain（背もたれなし）
      const wood = b.style === 'diner' ? HM.oak : HM.birch;
      add('box', f.clone().t(0, 0.43, 0.02).s(L, 0.05, 0.46), wood);
      for (const sx of [-1, 0, 1]) add('box', f.clone().t(sx * (L / 2 - 0.15), 0.2, 0.02).s(0.06, 0.4, 0.4), wood);
      if (b.style === 'diner') {
        add('box', f.clone().t(0, 0.47, 0.02).s(L - 0.1, 0.04, 0.42), HM.fabric[1]);
        for (const y of [0.62, 0.8]) add('box', f.clone().t(0, y, -0.22).s(L, 0.1, 0.03), wood);
      }
    }
    return;
  }
  const f = homeFrame(b);
  const [L, D] = homeDims(b);
  if (k === 'pwall') {
    add('box', new Xf().t(b.x, b.h / 2, b.z).s(b.w, b.h, b.d), HM.white);
    add('box', new Xf().t(b.x, 0.05, b.z).s(b.w + 0.03, 0.1, b.d + 0.03), HM.steel);
  } else if (k === 'mshelf' || k === 'wshelf') {
    // 売り場の棚（mshelf：両面・仕切りの代わり、wshelf：片面・壁ぞい）
    const along = b.d > b.w, len = along ? b.d : b.w, th = along ? b.w : b.d;
    const g = new Xf().t(b.x, 0, b.z).ry(along ? Math.PI / 2 : 0);
    // g のローカル +z が手前か奥か（壁ぞいの棚は face の向きに品物を並べる）
    const gz = along ? [1, 0] : [0, 1], fwd = [Math.sin(b.face || 0), Math.cos(b.face || 0)];
    const front = gz[0] * fwd[0] + gz[1] * fwd[1] >= 0 ? 1 : -1;
    const sides = k === 'mshelf' ? [-1, 1] : [front];
    const bays = Math.max(1, Math.round(len / 1.2)), bw = len / bays;
    for (let i = 0; i <= bays; i++) add('box', g.clone().t(-len / 2 + i * bw, b.h / 2, 0).s(0.05, b.h, th), HM.steel);
    add('box', g.clone().t(0, b.h / 2, k === 'mshelf' ? 0 : -front * (th / 2 - 0.02)).s(len, b.h - 0.1, 0.03), HM.white);
    const levels = [0.1, 0.5, 0.9, 1.3, 1.7].filter((y) => y < b.h - 0.25);
    for (const y of levels) add('box', g.clone().t(0, y, 0).s(len, 0.03, th), HM.white);
    for (const sd of sides) for (let i = 0; i < bays; i++) for (const [j, y] of levels.entries()) {
      homeGoods(add, g.clone().t(-len / 2 + (i + 0.5) * bw, y + 0.015, sd * th / 4), bw - 0.12, 0.34, th / 2 - 0.08, b.x * 3 + i + sd, b.z * 5 + j, 3);
    }
    add('box', g.clone().t(0, b.h + 0.02, 0).s(len, 0.04, th), HM.yellow);
  } else if (k === 'ctable') {
    add('box', f.clone().t(0, b.h - 0.02, 0).s(L, 0.04, D), HM.birch);
    add('box', f.clone().t(0, 0.12, 0).s(L - 0.08, 0.02, D - 0.08), HM.birch);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('box', f.clone().t(sx * (L / 2 - 0.04), (b.h - 0.04) / 2, sz * (D / 2 - 0.04)).s(0.04, b.h - 0.04, 0.04), HM.birch);
  } else if (k === 'armchair') {
    const fab = HM.fabric[2 + (Math.round(b.z) & 1) * 2];
    add('box', f.clone().t(0, 0.2, 0).s(0.72, 0.24, 0.72), fab);
    add('box', f.clone().t(0, 0.37, 0.04).s(0.56, 0.12, 0.6), fab);
    add('box', f.clone().t(0, 0.6, -0.3).s(0.72, 0.6, 0.14), fab);
    for (const sx of [-1, 1]) add('box', f.clone().t(sx * 0.31, 0.42, 0).s(0.12, 0.3, 0.72), fab);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('box', f.clone().t(sx * 0.3, 0.04, sz * 0.3).s(0.05, 0.08, 0.05), HM.oak);
  } else if (k === 'flamp') {
    add('cyl', new Xf().t(b.x, 0, b.z).s(0.34, 0.03, 0.34), HM.black);
    add('cyl', new Xf().t(b.x, 0, b.z).s(0.03, b.h - 0.25, 0.03), HM.black);
    add('cyl', new Xf().t(b.x, b.h - 0.32, b.z).s(0.42, 0.32, 0.42), HM.white);
    add('sphere', new Xf().t(b.x, b.h - 0.22, b.z).s(0.12), HM.lampOn);
  } else if (k === 'bookcase') {
    add('box', f.clone().t(0, b.h / 2, -D / 2 + 0.01).s(L, b.h, 0.02), HM.white);
    for (const sx of [-1, 1]) add('box', f.clone().t(sx * (L / 2 - 0.01), b.h / 2, 0).s(0.02, b.h, D), HM.white);
    for (let i = 0; i < 6; i++) {
      const y = 0.06 + i * ((b.h - 0.08) / 5);
      add('box', f.clone().t(0, y, 0).s(L, 0.02, D), HM.white);
      if (i < 5) {
        let x = -L / 2 + 0.04;
        for (let j = 0; x < L / 2 - 0.08 && j < 12; j++) {
          const bw = 0.03 + 0.04 * hrand(b.x + j, b.z + i), bh = 0.2 + 0.12 * hrand(b.z + j, b.x - i);
          add('box', f.clone().t(x + bw / 2, y + 0.01 + bh / 2, 0.01).s(bw, bh, D - 0.08), HM.goods[(j + i * 3) % HM.goods.length]);
          x += bw + 0.005;
        }
      }
    }
  } else if (k === 'kcounter') {
    // キッチン：下の棚・天板・流し・コンロ・上の棚
    add('box', f.clone().t(0, 0.45, 0).s(L, 0.86, D), HM.white);
    for (let i = 1; i < Math.round(L / 0.6); i++) add('box', f.clone().t(-L / 2 + i * (L / Math.round(L / 0.6)), 0.45, D / 2 + 0.002).s(0.01, 0.8, 0.01), HM.steel);
    add('box', f.clone().t(0, 0.9, 0.01).s(L + 0.02, 0.04, D + 0.04), HM.oak);
    add('box', f.clone().t(-L / 4, 0.915, 0.02).s(0.6, 0.02, 0.4), HM.steel);
    add('box', f.clone().t(L / 4, 0.915, 0.02).s(0.58, 0.01, 0.48), HM.black);
    add('box', f.clone().t(0, 1.25, -D / 2 + 0.02).s(L, 0.6, 0.03), HM.white);
    add('box', f.clone().t(0, 1.85, -D / 2 + 0.18).s(L, 0.6, 0.34), HM.white);
    for (let i = 1; i < Math.round(L / 0.6); i++) add('box', f.clone().t(-L / 2 + i * (L / Math.round(L / 0.6)), 1.85, -D / 2 + 0.355).s(0.01, 0.56, 0.01), HM.steel);
  } else if (k === 'fridge') {
    add('box', f.clone().t(0, b.h / 2, 0).s(L, b.h, D), HM.steel);
    add('box', f.clone().t(0, 1.25, D / 2 + 0.002).s(L - 0.02, 0.01, 0.01), HM.black);
    add('box', f.clone().t(L / 2 - 0.08, 1.0, D / 2 + 0.03).s(0.03, 0.5, 0.03), HM.black);
  } else if (k === 'dtable') {
    add('box', new Xf().t(b.x, b.h - 0.02, b.z).s(b.w, 0.04, b.d), HM.oak);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('box', new Xf().t(b.x + sx * (b.w / 2 - 0.05), (b.h - 0.04) / 2, b.z + sz * (b.d / 2 - 0.05)).s(0.05, b.h - 0.04, 0.05), HM.oak);
    for (const sz of [-1, 1]) homeChair(add, new Xf().t(b.x - b.w / 2 + 0.1, 0, b.z + sz * 0.28).ry(Math.PI / 2), HM.white);
  } else if (k === 'hbed') {
    const fab = HM.fabric[(b.tint || 0) % HM.fabric.length];
    add('box', new Xf().t(b.x, 0.16, b.z).s(b.w, 0.2, b.d), HM.oak);
    add('box', new Xf().t(b.x, 0.36, b.z).s(b.w - 0.08, 0.2, b.d - 0.08), HM.white);
    add('box', new Xf().t(b.x, 0.48, b.z + 0.28).s(b.w - 0.02, 0.08, b.d * 0.68), fab);
    for (const sx of [-0.36, 0.36]) add('box', new Xf().t(b.x + sx, 0.52, b.z - b.d / 2 + 0.3).s(0.6, 0.12, 0.34), HM.white);
    add('box', new Xf().t(b.x, 0.62, b.z - b.d / 2 + 0.04).s(b.w + 0.1, 1.0, 0.08), HM.oak);
  } else if (k === 'nstand') {
    add('box', new Xf().t(b.x, b.h / 2, b.z).s(b.w, b.h, b.d), HM.white);
    add('cyl', new Xf().t(b.x, b.h, b.z).s(0.08, 0.25, 0.08), HM.black);
    add('cyl', new Xf().t(b.x, b.h + 0.22, b.z).s(0.26, 0.2, 0.26), HM.white);
    add('sphere', new Xf().t(b.x, b.h + 0.28, b.z).s(0.07), HM.lampOn);
  } else if (k === 'wardrobe' || k === 'dresser') {
    const door = b.tint ? HM.oak : HM.white;
    add('box', f.clone().t(0, b.h / 2, 0).s(L, b.h, D), HM.white);
    add('box', f.clone().t(0, b.h / 2 + 0.02, D / 2 + 0.005).s(L - 0.04, b.h - 0.08, 0.01), door);
    if (k === 'wardrobe') {
      for (const o of [-L / 6, L / 6]) add('box', f.clone().t(o * 2 / 2 * 1.5, b.h / 2, D / 2 + 0.012).s(0.01, b.h - 0.1, 0.01), HM.steel);
      for (const o of [-L / 3 + 0.06, 0.06, L / 3 + 0.06]) add('box', f.clone().t(o, 1.1, D / 2 + 0.03).s(0.02, 0.3, 0.02), HM.black);
    } else {
      for (const y of [0.32, 0.6]) add('box', f.clone().t(0, y, D / 2 + 0.012).s(L - 0.06, 0.01, 0.01), HM.steel);
      add('box', f.clone().t(0, b.h, 0).s(L + 0.02, 0.03, D + 0.02), HM.oak);
    }
  } else if (k === 'desk') {
    add('box', f.clone().t(0, b.h - 0.02, 0).s(L, 0.04, D), HM.white);
    for (const sx of [-1, 1]) add('box', f.clone().t(sx * (L / 2 - 0.04), (b.h - 0.04) / 2, 0).s(0.04, b.h - 0.04, D - 0.06), HM.black);
    add('box', f.clone().t(0.3, b.h + 0.15, -0.15).s(0.5, 0.3, 0.03), HM.black);
    homeChair(add, f.clone().t(0, 0, D / 2 - 0.05).ry(Math.PI), HM.fabric[1]);
  } else if (k === 'dset') {
    // 食卓といす4つ（レストランはお皿とミートボールつき）
    add('box', new Xf().t(b.x, 0.74, b.z).s(1.2, 0.04, 0.8), b.food ? HM.white : HM.oak);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('box', new Xf().t(b.x + sx * 0.54, 0.36, b.z + sz * 0.34).s(0.05, 0.72, 0.05), HM.black);
    for (const sz of [-1, 1]) for (const sx of [-0.3, 0.3]) homeChair(add, new Xf().t(b.x + sx, 0, b.z + sz * 0.72).ry(sz > 0 ? Math.PI : 0), b.food ? HM.birch : HM.white);
    if (b.food) for (const sx of [-0.3, 0.3]) {
      add('cyl', new Xf().t(b.x + sx, 0.76, b.z + 0.12).s(0.26, 0.015, 0.26), HM.white);
      add('box', new Xf().t(b.x + sx, 0.79, b.z + 0.12).s(0.14, 0.04, 0.1), HM.cardboard2);
    }
  } else if (k === 'fcounter') {
    // 料理のカウンター（手前にトレーをすべらせるレール、上にガラスの覆い）
    add('box', new Xf().t(b.x, 0.45, b.z).s(b.w, 0.9, b.d), HM.white);
    add('box', new Xf().t(b.x, 0.92, b.z).s(b.w + 0.04, 0.04, b.d + 0.04), HM.steel);
    for (let i = 0; i < 8; i++) {
      const x = b.x - b.w / 2 + 0.7 + i * ((b.w - 1.4) / 7);
      add('box', new Xf().t(x, 0.95, b.z - 0.05).s(0.9, 0.04, 0.5), HM.steel);
      add('box', new Xf().t(x, 0.975, b.z - 0.05).s(0.8, 0.02, 0.4), HM.goods[[0, 2, 3, 5, 0, 2, 4, 3][i]]);
    }
    add('box', new Xf().t(b.x, 1.32, b.z + 0.2).rx(0.25).s(b.w, 0.02, 0.5), HM.glass);
    for (const sz of [0.62, 0.78]) add('box', new Xf().t(b.x, 0.86, b.z + sz).s(b.w, 0.03, 0.04), HM.steel);
  } else if (k === 'cashier' || k === 'checkout') {
    const along = b.w > b.d, len = along ? b.w : b.d;
    const g = new Xf().t(b.x, 0, b.z).ry(along ? 0 : Math.PI / 2);
    add('box', g.clone().t(0, b.h / 2, 0).s(len, b.h, 0.8), HM.white);
    add('box', g.clone().t(0, b.h, 0).s(len + 0.02, 0.03, 0.82), HM.steel);
    if (k === 'checkout') {
      add('box', g.clone().t(0.3, b.h + 0.02, 0).s(len - 1.0, 0.02, 0.5), HM.black);
      add('box', g.clone().t(-len / 2 + 0.3, b.h + 0.25, -0.15).s(0.32, 0.24, 0.04), HM.black);
      add('box', g.clone().t(len / 2 - 0.08, 1.2, -0.32).s(0.05, 2.4, 0.05), HM.steel);
    } else {
      add('box', g.clone().t(0, b.h + 0.2, -0.1).s(0.36, 0.26, 0.04), HM.black);
    }
  } else if (k === 'traystack') {
    add('box', new Xf().t(b.x, 0.45, b.z).s(b.w, 0.9, b.d), HM.steel);
    for (let i = 0; i < 8; i++) add('box', new Xf().t(b.x, 0.92 + i * 0.025, b.z).s(b.w - 0.08, 0.02, b.d - 0.06), i % 2 ? HM.cardboard : HM.cardboard2);
  } else if (k === 'trayrack') {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) add('box', new Xf().t(b.x + sx * (b.w / 2 - 0.02), b.h / 2, b.z + sz * (b.d / 2 - 0.02)).s(0.03, b.h, 0.03), HM.steel);
    for (let i = 0; i < 9; i++) add('box', new Xf().t(b.x, 0.15 + i * 0.18, b.z).s(b.w - 0.04, 0.02, b.d - 0.04), i % 3 ? HM.cardboard : HM.steel);
  } else if (k === 'mbin') {
    // 大きな箱いっぱいの品物（クッション・タオル・なべなど）
    const wood = (b.tint || 0) % 2 ? HM.birch : HM.white;
    add('box', new Xf().t(b.x, 0.04, b.z).s(b.w, 0.08, b.d), wood);
    for (const sx of [-1, 1]) {
      add('box', new Xf().t(b.x + sx * (b.w / 2 - 0.025), b.h / 2, b.z).s(0.05, b.h, b.d), wood);
      add('box', new Xf().t(b.x, b.h / 2, b.z + sx * (b.d / 2 - 0.025)).s(b.w, b.h, 0.05), wood);
    }
    const base = [0, 1, 4, 3, 6][(b.tint || 0) % 5];
    add('box', new Xf().t(b.x, b.h - 0.2, b.z).s(b.w - 0.1, 0.3, b.d - 0.1), HM.goods[base]);
    for (let i = 0; i < 9; i++) {
      const ox = (hrand(b.x, i) - 0.5) * (b.w - 0.3), oz = (hrand(b.z, i) - 0.5) * (b.d - 0.3), sz = 0.18 + 0.12 * hrand(i, b.x);
      add('box', new Xf().t(b.x + ox, b.h - 0.04 + sz / 3, b.z + oz).ry(hrand(i, b.z) * 3).rz((hrand(b.z, i, 2) - 0.5) * 0.6).s(sz * 1.3, sz * 0.7, sz), HM.goods[(base + (i % 3)) % HM.goods.length]);
    }
  } else if (k === 'mtable') {
    add('box', new Xf().t(b.x, b.h - 0.02, b.z).s(b.w, 0.04, b.d), HM.birch);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('box', new Xf().t(b.x + sx * (b.w / 2 - 0.04), (b.h - 0.04) / 2, b.z + sz * (b.d / 2 - 0.04)).s(0.04, b.h - 0.04, 0.04), HM.birch);
    for (let i = 0; i < 6; i++) {
      const ox = ((i % 2) - 0.5) * (b.w * 0.5), oz = (Math.floor(i / 2) - 1) * (b.d * 0.3), hh = 0.1 + 0.2 * hrand(b.x, i);
      add('box', new Xf().t(b.x + ox, b.h + hh / 2, b.z + oz).s(0.28, hh, 0.28), HM.goods[(i + (b.tint || 0) * 2) % 5 === 3 ? 4 : (i + (b.tint || 0)) % HM.goods.length]);
    }
  } else if (k === 'textile') {
    for (const sz of [-1, 1]) add('box', new Xf().t(b.x, b.h / 2, b.z + sz * (b.d / 2 - 0.03)).s(0.04, b.h, 0.04), HM.steel);
    add('box', new Xf().t(b.x, b.h - 0.05, b.z).s(0.04, 0.04, b.d), HM.steel);
    for (let i = 0; i < 6; i++) add('box', new Xf().t(b.x + (i % 2 ? 0.05 : -0.05), b.h / 2 + 0.05, b.z - b.d / 2 + 0.25 + i * ((b.d - 0.5) / 5)).s(0.03, b.h - 0.2, 0.36), HM.fabric[i % HM.fabric.length]);
  } else if (k === 'lampstand') {
    add('cyl', new Xf().t(b.x, 0, b.z).s(b.w, 0.06, b.w), HM.white);
    add('cyl', new Xf().t(b.x, 0, b.z).s(0.05, b.h, 0.05), HM.steel);
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + b.x, y = 0.75 + i * 0.4;
      const lx = b.x + Math.cos(a) * 0.22, lz = b.z + Math.sin(a) * 0.22;
      add('cyl', new Xf().t(lx, y, lz).s(0.26, 0.18, 0.26), [HM.white, HM.yellow, HM.blue][i]);
      add('sphere', new Xf().t(lx, y + 0.06, lz).s(0.08), HM.lampOn);
    }
  } else if (k === 'rugpile') {
    for (let i = 0; i < 7; i++) add('box', new Xf().t(b.x + (hrand(i, b.x) - 0.5) * 0.12, 0.03 + i * 0.06, b.z + (hrand(b.z, i) - 0.5) * 0.12).ry((hrand(i, i) - 0.5) * 0.08).s(b.w - 0.1, 0.05, b.d - 0.1), HM.rug[i % HM.rug.length]);
  } else if (k === 'framestand') {
    add('box', new Xf().t(b.x, b.h / 2, b.z).s(0.06, b.h, b.d), HM.black);
    add('box', new Xf().t(b.x, 0.04, b.z).s(b.w, 0.08, b.d), HM.black);
    [0, 1, 2].forEach((i) => {
      const z = b.z - b.d / 2 + 0.25 + i * 0.36, y = 0.7 + (i % 2) * 0.45;
      for (const sx of [-1, 1]) {
        add('box', new Xf().t(b.x + sx * 0.05, y, z).s(0.03, 0.42, 0.34), HM.black);
        add('quad', new Xf().t(b.x + sx * 0.068, y, z).ry(sx * Math.PI / 2).s(0.28, 0.36, 1), useTex({ c: [1, 1, 1], s: 0.2, h: 20, ns: 1 }, 'h_art' + ((i + (sx > 0 ? 1 : 0)) % 3)));
      }
    });
  } else if (k === 'plantstand') {
    add('box', new Xf().t(b.x, 0.3, b.z).s(b.w, 0.6, b.d), HM.birch);
    add('box', new Xf().t(b.x, 0.75, b.z - b.d / 4).s(b.w, 0.3, b.d / 2), HM.birch);
    for (let i = 0; i < 4; i++) {
      const x = b.x - b.w / 2 + 0.2 + i * ((b.w - 0.4) / 3), z = b.z + (i % 2 ? 0.2 : -0.25), y = i % 2 ? 0.6 : 0.9;
      add('cyl', new Xf().t(x, y, z).s(0.22, 0.2, 0.22), HM.white);
      add('sphere', new Xf().t(x, y + 0.36, z).s(0.26, 0.3, 0.26), HM.leaf);
    }
  } else if (k === 'rack') {
    // 倉庫の棚：青い柱とオレンジのはり。段ごとに段ボール箱
    const g = new Xf().t(b.x, 0, b.z).ry(Math.PI / 2);   // 長い向き（z）をローカル x に
    const len = b.d, th = b.w, n = Math.round(len / 2.5);
    for (let i = 0; i <= n; i++) for (const sz of [-1, 1]) add('box', g.clone().t(-len / 2 + i * (len / n), b.h / 2, sz * (th / 2 - 0.04)).s(0.08, b.h, 0.08), HM.rackBlue);
    const levels = [0.12, 1.3, 2.5, 3.65];
    for (const y of levels) for (const sz of [-1, 1]) add('box', g.clone().t(0, y, sz * (th / 2 - 0.04)).s(len, 0.1, 0.06), HM.rackOrange);
    for (const [j, y] of levels.entries()) {
      if (j === 3) continue;
      for (let i = 0; i < n * 2; i++) {
        const r = hrand(b.x, i, j), bw = 0.7 + 0.45 * r, bh = 0.35 + 0.55 * hrand(i, b.x, j), bd = th - 0.15;
        const x = -len / 2 + (i + 0.5) * (len / (n * 2));
        add('box', g.clone().t(x, y + 0.05 + bh / 2, 0).s(Math.min(bw, len / (n * 2) - 0.05), bh, bd), r < 0.5 ? HM.cardboard : HM.cardboard2);
        add('box', g.clone().t(x, y + 0.05 + bh * 0.7, th / 2 - 0.07).s(0.22, 0.12, 0.01), HM.label);
        add('box', g.clone().t(x, y + 0.05 + bh * 0.7, -th / 2 + 0.07).s(0.22, 0.12, 0.01), HM.label);
      }
    }
  } else if (k === 'pallet') {
    const g = new Xf().t(b.x, 0, b.z).ry(b.rot || 0);
    add('box', g.clone().t(0, 0.07, 0).s(b.w, 0.14, b.d), HM.birch);
    add('box', g.clone().t(-0.15, 0.45, 0).s(b.w - 0.4, 0.62, b.d - 0.1), HM.cardboard);
    add('box', g.clone().t(0.35, 0.36, 0.05).s(0.42, 0.44, b.d - 0.2), HM.cardboard2);
    add('box', g.clone().t(0, 0.92, 0).s(b.w - 0.6, 0.32, b.d - 0.3), HM.cardboard2);
    add('box', g.clone().t(-0.15, 0.55, b.d / 2 - 0.04).s(0.3, 0.16, 0.01), HM.label);
  } else if (k === 'trolley') {
    const g = new Xf().t(b.x, 0, b.z).ry(b.rot || 0);
    add('box', g.clone().t(0, 0.24, 0).s(b.w, 0.05, b.d), HM.steel);
    for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add('box', g.clone().t(sx * (b.w / 2 - 0.08), 0.1, sz * (b.d / 2 - 0.12)).s(0.06, 0.2, 0.12), HM.black);
    for (const sx of [-1, 1]) add('box', g.clone().t(sx * (b.w / 2 - 0.03), 0.62, -b.d / 2 + 0.03).s(0.03, 0.8, 0.03), HM.steel);
    add('box', g.clone().t(0, 1.0, -b.d / 2 + 0.03).s(b.w, 0.03, 0.03), HM.yellow);
    add('box', g.clone().t(0, 0.45, 0.1).s(b.w - 0.12, 0.36, b.d - 0.5), HM.cardboard);
  } else if (k === 'bistro') {
    add('box', new Xf().t(b.x, b.h / 2, b.z).s(b.w, b.h, b.d), HM.yellow);
    add('box', new Xf().t(b.x, b.h, b.z).s(b.w + 0.06, 0.04, b.d + 0.06), HM.steel);
    add('box', new Xf().t(b.x - 0.1, b.h + 0.22, b.z - 0.6).s(0.4, 0.4, 0.6), HM.steel);
    add('box', new Xf().t(b.x + b.w / 2 + 0.001, 0.5, b.z).s(0.01, 0.6, b.d - 0.2), HM.blue);
  } else if (k === 'hightable') {
    add('cyl', new Xf().t(b.x, 0, b.z).s(0.5, 0.04, 0.5), HM.black);
    add('cyl', new Xf().t(b.x, 0, b.z).s(0.06, b.h, 0.06), HM.black);
    add('cyl', new Xf().t(b.x, b.h - 0.03, b.z).s(b.w, 0.04, b.w), HM.white);
  } else if (k === 'bagstand') {
    for (const sx of [-1, 1]) add('box', new Xf().t(b.x + sx * (b.w / 2 - 0.03), b.h / 2, b.z).s(0.04, b.h, b.d), HM.steel);
    for (let i = 0; i < 6; i++) add('box', new Xf().t(b.x, 0.15 + i * 0.13, b.z).s(b.w - 0.1, 0.1, b.d - 0.06), i < 4 ? HM.blue : HM.yellow);
  } else if (k === 'cubeshelf') {
    const n = 4, c = (L - 0.04) / n, hh = b.h;
    add('box', f.clone().t(0, hh / 2, -D / 2 + 0.01).s(L, hh, 0.02), HM.white);
    for (let i = 0; i <= n; i++) {
      const th = i === 0 || i === n ? 0.04 : 0.02;
      add('box', f.clone().t(-L / 2 + 0.02 + i * c, hh / 2, 0).s(th, hh, D), HM.white);
      add('box', f.clone().t(0, 0.02 + i * ((hh - 0.04) / n), 0).s(L, th, D), HM.white);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const r = hrand(b.z + i, j, b.x), cx = -L / 2 + 0.02 + (i + 0.5) * c, y0 = 0.03 + j * ((hh - 0.04) / n), ch = (hh - 0.04) / n - 0.03;
      if (r < 0.38) add('box', f.clone().t(cx, y0 + ch / 2, 0.02).s(c - 0.04, ch - 0.01, D - 0.06), [HM.fabric[1], HM.fabric[2], HM.goods[4], HM.fabric[4], HM.basket][Math.floor(r * 13) % 5]);
      else if (r < 0.6) for (let q = 0; q < 6; q++) add('box', f.clone().t(cx - c / 2 + 0.05 + q * 0.045, y0 + 0.13, 0).s(0.035, 0.24 + 0.04 * hrand(q, i, j), D - 0.1), HM.goods[(q + i + j) % HM.goods.length]);
      else if (r < 0.75) homePlant((m, xf, mt) => { xf.m[13] += y0 + f.m[13]; add(m, xf, mt); }, ...loc2(f, cx, 0), 3, 0.3, r * 50);
    }
  } else if (k === 'hplant') {
    homePlant(add, b.x, b.z, b.v || 0, b.h);
  } else if (k === 'plushbin') {
    // ぬいぐるみが山盛りの箱（クマ・ハート）
    const wood = b.toy === 'bear' ? HM.birch : HM.white;
    add('box', new Xf().t(b.x, 0.04, b.z).s(b.w, 0.08, b.d), wood);
    for (const sx of [-1, 1]) {
      add('box', new Xf().t(b.x + sx * (b.w / 2 - 0.025), b.h / 2, b.z).s(0.05, b.h, b.d), wood);
      add('box', new Xf().t(b.x, b.h / 2, b.z + sx * (b.d / 2 - 0.025)).s(b.w, b.h, 0.05), wood);
    }
    add('box', new Xf().t(b.x, b.h - 0.2, b.z).s(b.w - 0.1, 0.3, b.d - 0.1), b.toy === 'bear' ? HM.bear : HM.heart);
    if (b.toy === 'bear') {
      for (let i = 0; i < 6; i++) {
        const a = i * 1.26 + b.x, r = i ? 0.33 : 0, x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r;
        homeBear(add, new Xf().t(x, b.h - 0.14 + (i ? 0 : 0.1), z).ry(i ? a + Math.PI + (hrand(i, b.z) - 0.5) * 0.8 : hrand(b.x, 1) * 6).rx((hrand(b.x, i) - 0.5) * 0.5).rz((hrand(i, i, b.z) - 0.5) * 0.6), 0.44, i % 3 === 2);
      }
    } else {
      for (let i = 0; i < 9; i++) {
        const a = i * 2.39 + b.z, r = i ? 0.16 + 0.22 * hrand(i, b.x) : 0, x = b.x + Math.sin(a) * r, z = b.z + Math.cos(a) * r;
        homeHeart(add, new Xf().t(x, b.h + 0.02 + 0.08 * hrand(b.z, i), z).ry(a + Math.PI + (hrand(i, b.x) - 0.5)).rx(-0.35 - 0.55 * hrand(b.x, i, 2)), 0.36);
      }
    }
  } else if (k === 'bigbear') {
    homeBear(add, new Xf().t(b.x, 0, b.z).ry(Math.PI - 0.4), b.h);
  } else if (k === 'mannequin') {
    homeMannequin(add, new Xf().t(b.x, 0, b.z).ry(b.face || 0), b.tint || 0);
  } else if (k === 'pencilbox') {
    // 紙のえんぴつとメジャーを入れた台
    add('box', f.clone().t(0, 0.5, 0).s(L, 1.0, D), HM.birch);
    add('box', f.clone().t(0, 1.02, 0).s(L + 0.04, 0.04, D + 0.04), HM.yellow);
    for (let i = 0; i < 3; i++) add('box', f.clone().t(-0.2 + i * 0.2, 1.08, 0).s(0.16, 0.1, D - 0.1), i === 1 ? HM.white : HM.label);
    for (let i = 0; i < 8; i++) add('box', f.clone().t(-0.25 + (i % 4) * 0.025, 1.14, -0.05 + Math.floor(i / 4) * 0.04).rx(0.25).s(0.008, 0.14, 0.008), HM.birch);
    add('cyl', f.clone().t(0.2, 1.06, 0.05).rx(Math.PI / 2).s(0.12, 0.04, 0.12), HM.yellow);
    add('box', f.clone().t(0, 0.62, D / 2 + 0.005).s(L - 0.1, 0.2, 0.01), HM.blue);
  } else if (k === 'cartrow') {
    // 重ねたカート（黄色い持ち手、1台に青い大きな袋）
    for (let i = 0; i < 3; i++) {
      const g = f.clone().t(-L / 2 + 0.45 + i * 0.55, 0, 0);
      for (const sz of [-1, 1]) {
        for (const sx of [-1, 1]) add('box', g.clone().t(sx * 0.42, 0.55, sz * 0.27).s(0.025, 0.9, 0.025), HM.steel);
        add('box', g.clone().t(0, 0.98, sz * 0.27).s(0.88, 0.025, 0.025), HM.steel);
        add('box', g.clone().t(0, 0.6, sz * 0.27).s(0.88, 0.02, 0.02), HM.steel);
        add('box', g.clone().t(0, 0.22, sz * 0.27).s(0.88, 0.02, 0.02), HM.steel);
        for (const sx of [-1, 1]) add('cyl', g.clone().t(sx * 0.38, 0.06, sz * 0.24).rx(Math.PI / 2).t(0, -0.025, 0).s(0.1, 0.05, 0.1), HM.black);
      }
      add('box', g.clone().t(0, 0.22, 0).s(0.88, 0.02, 0.56), HM.steel);
      add('box', g.clone().t(-0.44, 1.02, 0).s(0.05, 0.05, 0.62), HM.yellow);
      if (i === 2) add('box', g.clone().t(0.05, 0.62, 0).ry(0.15).s(0.62, 0.42, 0.36), HM.bag);
    }
  }
}
// LIAR HOME のつり下げランプ：{x, z, y, type（dome・globe・drum・lantern）, shade}
function homePendants() {
  const L = [];
  const shades = [HM.white, HM.yellow, HM.black, HM.blue, HM.oak];
  // 食卓・ソファの部屋・ベッドルームの食卓の上
  for (const z of [-12.5, -7.5]) L.push({ x: -20.3, z, y: 2.15, type: 'dome', shade: HM.black });
  for (const z of [-3.8, -11, -18.2]) L.push({ x: -29.6, z, y: 2.35, type: 'drum', shade: HM.white });
  for (const z of [-11.9, -4.6]) L.push({ x: -13.4, z, y: 2.35, type: 'lantern' });
  for (const x of [-7.2, 7.4]) L.push({ x, z: -1.4, y: 2.2, type: 'globe' });
  // 照明の売り場（19番）：たくさんのランプが高さを変えてならぶ
  let i = 0;
  for (let x = 12.7; x <= 23.2; x += 1.17) for (const z of [1.0, 2.15, 3.3, 4.45]) {
    if (x > 17.3 && x < 20.1 && z > 1.9 && z < 3.6) continue;   // 売り場の看板をよける
    const r = hrand(x, z, 5);
    L.push({ x, z, y: 2.35 + 0.75 * r, type: ['dome', 'globe', 'drum', 'lantern', 'dome'][i % 5], shade: shades[(i * 3) % shades.length] });
    i++;
  }
  return L;
}
// LIAR HOME の床の通り道・矢印・看板・天井のダクトなど（ぶつからない飾り）
function buildHomeExtras(add, onWall, boxOnWall, custom) {
  const D = DECOR;
  // ---- つり下げランプ ----
  for (const l of homePendants()) {
    const { x, z, y } = l;
    homeStick(add, x, WALL_H, z, x, y + 0.18, z, 0.007, HM.black);
    if (l.type === 'dome') {
      add('cone', new Xf().t(x, y, z).s(0.5, 0.24, 0.5), l.shade);
      add('sphere', new Xf().t(x, y + 0.02, z).s(0.12), HM.lampOn);
    } else if (l.type === 'globe') add('sphere', new Xf().t(x, y, z).s(0.34), HM.glow);
    else if (l.type === 'drum') {
      add('cyl', new Xf().t(x, y - 0.1, z).s(0.48, 0.26, 0.48), l.shade);
      add('cyl', new Xf().t(x, y - 0.105, z).s(0.44, 0.01, 0.44), HM.glow);
    } else add('sphere', new Xf().t(x, y, z).s(0.5, 0.44, 0.5), HM.paper);
  }
  // ---- 天井からつるす売り場の案内板（両面）----
  const boards = makeAtlas(HM.boards, 1, 8);
  const board = (x, z, ry, cell) => {
    boards.quad(new Xf().t(x, 3.15, z).ry(ry).s(2.4, 0.6, 1), cell);
    for (const o of [-1, 1]) add('box', new Xf().t(x + Math.cos(ry) * o, (3.45 + WALL_H) / 2, z - Math.sin(ry) * o).s(0.012, WALL_H - 3.45, 0.012), HM.black);
  };
  board(-26.9, -12, 0, 0); board(-22.9, -11.5, 0, 1); board(-15.9, -11, 0, 2);
  board(-4, -17.3, Math.PI / 2, 3); board(1, -11.6, Math.PI / 2, 4); board(-1, -4.5, Math.PI / 2, 5);
  board(1, 18, Math.PI / 2, 6); board(29.1, 0.95, 0, 7);
  boards.flush(custom, 'boards');
  // ---- 値札（黄色）----
  const tags = makeAtlas(HM.tags, 4, 2);
  const loc = (b, lx, lz) => { const f = (b.rot || 0) + (b.face || 0); return [b.x + lx * Math.cos(f) + lz * Math.sin(f), b.z - lx * Math.sin(f) + lz * Math.cos(f)]; };
  const tagPole = (x, z, ry, cell, h = 0.85) => {
    add('box', new Xf().t(x, h / 2, z).s(0.022, h, 0.022), HM.black);
    add('cyl', new Xf().t(x, 0, z).s(0.18, 0.02, 0.18), HM.black);
    tags.quad(new Xf().t(x, h + 0.13, z).ry(ry).s(0.19, 0.24, 1), cell);
  };
  let nNew = 0;
  for (const b of BOXES) {
    const fc = (b.rot || 0) + (b.face || 0);
    if (b.kind === 'bench' && b.style === 'sofa') { const [x, z] = loc(b, 1.35, 0.35); tagPole(x, z, fc, nNew++ === 2 ? 7 : 0); }
    else if (b.kind === 'hbed') tagPole(b.x + 1.12, b.z + 0.85, 0, 1);
    else if (b.kind === 'armchair') { const [x, z] = loc(b, 0.55, 0.3); tagPole(x, z, fc, 3); }
    else if (b.kind === 'wardrobe' || b.kind === 'dresser' || b.kind === 'kcounter' || b.kind === 'cubeshelf') {
      const [L, Dd] = homeDims(b), [x, z] = loc(b, L / 2 - 0.22, Dd / 2 + 0.012);
      tags.quad(new Xf().t(x, b.kind === 'wardrobe' ? 1.45 : 0.7, z).ry(fc).s(0.16, 0.2, 1), b.kind === 'dresser' || b.kind === 'cubeshelf' ? 3 : 2, false);
    } else if (b.kind === 'plushbin' || b.kind === 'mbin' || b.kind === 'mtable') {
      const x = b.x + b.w / 2 - 0.06, z = b.z + b.d / 2 - 0.06;
      add('box', new Xf().t(x, 0.55, z).s(0.022, 1.1, 0.022), HM.black);
      tags.quad(new Xf().t(x, 1.22, z).ry(Math.PI / 4).s(0.19, 0.24, 1), b.toy === 'bear' ? 4 : b.toy === 'heart' || b.kind === 'mbin' ? 5 : 6);
    } else if (b.kind === 'dtable' || (b.kind === 'dset' && !b.food)) tags.quad(new Xf().t(b.x, 0.84, b.z).s(0.1, 0.13, 1), 3);
    else if (b.kind === 'lampstand') tags.quad(new Xf().t(b.x, 0.5, b.z + b.w / 2 + 0.01).s(0.16, 0.2, 1), 6);
  }
  tags.flush(custom, 'tags');
  // ---- 額の絵（ソファ・ベッドの上の壁、レストランの壁）----
  const arts = makeAtlas(HM.arts, 3, 2);
  let ai = 0;
  const frame = (x, y, z, ry, w, h, mat = HM.black) => {
    const f = new Xf().t(x, y, z).ry(ry);
    add('box', f.clone().t(0, 0, -0.012).s(w + 0.06, h + 0.06, 0.02), mat);
    arts.quad(f.clone().t(0, 0, 0.002).s(w, h, 1), (ai++ * 5) % 6, false);
  };
  for (const zc of [-3.8, -11, -18.2]) for (const o of [-0.38, 0.38]) frame(-HALF_W + 0.05, 1.65 + (o > 0 ? 0.1 : 0), zc + o, Math.PI / 2, 0.46, 0.58, o > 0 ? HM.oak : HM.black);
  for (const zc of [-11.9, -3.6]) frame(-11.2, 1.7, zc, -Math.PI / 2, 0.72, 0.9, HM.white);
  for (const xc of [-6, -1.2, 3.6]) for (const o of [-0.34, 0.34]) frame(xc + o, 1.72, -HALF_D + 0.05, 0, 0.42, 0.52, HM.oak);
  for (const zc of [-14, -8.6]) for (const o of [-0.45, 0.45]) frame(HALF_W - 0.05, 1.75, zc + o, -Math.PI / 2, 0.5, 0.62, HM.black);
  arts.flush(custom, 'arts');
  // ---- ベッド・ひじかけいすの上のぬいぐるみ ----
  for (const b of BOXES) {
    if (b.kind === 'hbed') {
      homeBear(add, new Xf().t(b.x - 0.38, 0.5, b.z - b.d / 2 + 0.5).ry(0.2), 0.32, (b.tint || 0) === 2);
      homeHeart(add, new Xf().t(b.x + 0.36, 0.66, b.z - b.d / 2 + 0.48).ry(-0.2).rx(-0.25), 0.3);
    } else if (b.kind === 'armchair') homeBear(add, new Xf().t(b.x, 0.43, b.z).ry((b.face || 0) + 0.3).t(0, 0, -0.05), 0.36);
    // 棚・たんす・本棚の上の植物
    else if (b.kind === 'mshelf' || b.kind === 'wshelf') {
      const along = b.d > b.w, len = along ? b.d : b.w;
      for (let t = -len / 2 + 1.2; t < len / 2 - 0.5; t += 3.2) homePlant(add, b.x + (along ? 0 : t), b.z + (along ? t : 0), 3, 0.5, b.x + t, b.h + 0.04);
    } else if (b.kind === 'wardrobe' || b.kind === 'bookcase') {
      const [x, z] = loc(b, -0.25, 0);
      homePlant(add, x, z, 3, 0.5, b.x * 3 + b.z, b.h);
    }
  }
  // 植物の売り場：天井からつるした鉢
  for (const [x, z, y] of [[12.4, 19.9, 2.7], [14.3, 20.3, 2.55], [16.3, 19.7, 2.8]]) {
    homeStick(add, x, WALL_H, z, x, y + 0.14, z, 0.006, HM.black);
    homePlant(add, x, z, 3, 0.5, x + z, y);
  }
  // 床の通り道（少し明るい帯）と、白い矢印（1つの形にまとめる）
  const pts = D.path;
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = Math.hypot(x1 - x0, z1 - z0), a = Math.atan2(x1 - x0, z1 - z0);
    add('box', new Xf().t((x0 + x1) / 2, 0.006, (z0 + z1) / 2).ry(a).s(2.0, 0.012, len), HM.path);
    add('box', new Xf().t(x0, 0.006, z0).ry(a).s(2.0, 0.012, 2.0), HM.path);
  }
  const ag = newGeo(), up = [0, 1, 0];
  for (let i = 0; i + 1 < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[i + 1], len = Math.hypot(x1 - x0, z1 - z0);
    const ux = (x1 - x0) / len, uz = (z1 - z0) / len, px = -uz, pz = ux, s = 0.42;
    for (let t = 1.6; t < len - 0.8; t += 3.4) {
      const cx = x0 + ux * t, cz = z0 + uz * t;
      // 矢印の先（テクスチャの上）が進む向き
      const P = (a, b) => [cx + ux * a * s + px * b * s, 0.016, cz + uz * a * s + pz * b * s];
      quadPush(ag, P(-1, -1), P(-1, 1), P(1, 1), P(1, -1), up, up, up, up, [0, 1], [1, 1], [1, 0], [0, 0]);
    }
  }
  if (R) R.addMesh('home:arrows', ag);
  add('home:arrows', new Xf(), HM.arrow);
  // ソファの部屋のラグ
  for (const r of D.rugs) add('box', new Xf().t(r.x, 0.008, r.z).s(r.w, 0.016, r.d), HM.rug[r.tint % HM.rug.length]);
  // 部屋ごとの壁の色（ソファ・ベッド・キッチンの後ろ）
  for (const p of D.panels) {
    const m = HM.paint[p.tint % HM.paint.length];
    if (p.side === 'W') add('box', new Xf().t(-HALF_W + 0.012, 1.5, p.pos).s(0.02, 3.0, p.w), m);
    else if (p.side === 'E') add('box', new Xf().t(p.x - 0.012, 1.5, p.pos).s(0.02, 3.0, p.w), m);
    else if (p.side === 'N') add('box', new Xf().t(p.pos, 1.3, -HALF_D + 0.012).s(p.w, 2.6, 0.02), m);
    else add('box', new Xf().t(p.x - 0.012, 1.5, p.z).s(0.02, 3.0, p.w), m);
  }
  // 売り場の番号の看板（天井からつるす。両面）
  for (const g of D.signs) {
    const m = hsign('h_sec' + g.n);
    add('quad', new Xf().t(g.x, 3.25, g.z + 0.01).s(1.6, 0.8, 1), m);
    add('quad', new Xf().t(g.x, 3.25, g.z - 0.01).ry(Math.PI).s(1.6, 0.8, 1), m);
    for (const o of [-0.7, 0.7]) add('box', new Xf().t(g.x + o, 3.95, g.z).s(0.01, 0.6, 0.01), HM.black);
  }
  // 倉庫の通路の番号（棚のはしの上）と、床の黄色い線
  for (const a of D.aisles) {
    const m = hsign('h_aisle' + a.n);
    add('quad', new Xf().t(a.x, 4.05, a.z1 + 0.02).s(0.5, 0.5, 1), m);
    add('quad', new Xf().t(a.x, 4.05, a.z0 - 0.02).ry(Math.PI).s(0.5, 0.5, 1), m);
    for (const sx of [-1, 1]) add('box', new Xf().t(a.x + sx * 0.85, 0.008, (a.z0 + a.z1) / 2).s(0.1, 0.016, a.z1 - a.z0 + 0.6), HM.line);
  }
  // 近道の看板（すき間の上）
  for (const c of D.shortcuts) {
    const m = hsign('h_shortcut');
    if (c.axis === 'z') {
      add('quad', new Xf().t(c.x + 0.48, 2.5, c.z).ry(Math.PI / 2).s(1.1, 0.41, 1), m);
      add('quad', new Xf().t(c.x - 0.48, 2.5, c.z).ry(-Math.PI / 2).s(1.1, 0.41, 1), m);
    } else {
      add('quad', new Xf().t(c.x, 2.5, c.z + 0.17).s(1.1, 0.41, 1), m);
      add('quad', new Xf().t(c.x, 2.5, c.z - 0.17).ry(Math.PI).s(1.1, 0.41, 1), m);
    }
  }
  // エリアの看板（入口の上）
  const zs = (k) => useTex({ c: [1, 1, 1], s: 0.3, h: 40, ns: 1 }, 'zs_' + k);
  add('quad', new Xf().t(-26.9, 3.35, 0.17).s(2.0, 0.5, 1), zs('living'));
  add('quad', new Xf().t(-11.17, 3.35, -18.5).ry(-Math.PI / 2).s(2.0, 0.5, 1), zs('bed'));
  add('quad', new Xf().t(10.83, 3.35, -4).ry(-Math.PI / 2).s(2.0, 0.5, 1), zs('food'));
  add('quad', new Xf().t(28.5, 3.35, -0.17).ry(Math.PI).s(2.0, 0.5, 1), zs('market'));
  add('quad', new Xf().t(11.17, 3.35, 18).ry(Math.PI / 2).s(2.0, 0.5, 1), zs('ware'));
  add('quad', new Xf().t(-10.83, 3.35, 12).ry(Math.PI / 2).s(2.0, 0.5, 1), zs('exit'));
  // 店の看板・案内（入口の通路）
  add('quad', new Xf().t(-21.5, 3.15, 0.17).s(5.2, 1.3, 1), HM.logo);
  add('quad', new Xf().t(-23.5, 2.2, 4.39).ry(Math.PI).s(3.2, 0.8, 1), HM.logo);
  add('quad', new Xf().t(-30.2, 2.35, 4.39).ry(Math.PI).s(1.9, 0.71, 1), hsign('h_follow'));
  // 外の出入口（ガラスの扉と看板）
  for (const d of D.doors) {
    boxOnWall(d.side, d.pos, 1.3, 3.0, 2.6, 0.06, HM.steel);
    boxOnWall(d.side, d.pos, 1.25, 2.8, 2.4, 0.09, HM.glass);
    boxOnWall(d.side, d.pos, 1.25, 0.05, 2.4, 0.1, HM.steel);
    onWall(d.side, d.pos, 2.95, 1.8, 0.68, hsign('h_' + d.sign, [0.3, 0.3, 0.3]));
  }
  // レストラン：メニュー・トレー返却・ビストロ
  onWall('S', 16.2, 3.0, 3.6, 1.35, HM.menu); onWall('S', 23.8, 3.0, 3.6, 1.35, HM.menu);
  onWall('E', -2.6, 2.45, 1.4, 0.52, hsign('h_trays'));
  onWall('W', 10, 2.6, 2.6, 0.97, hsign('h_bistro'));
  // レジの番号の灯り（レジのはしの柱の上）
  for (const b of BOXES) if (b.kind === 'checkout') {
    const m = hsign('h_lane' + b.lane, [0.5, 0.5, 0.5]);
    add('box', new Xf().t(b.x + 1.52, 2.55, b.z - 0.32).s(0.42, 0.42, 0.42), HM.black);
    add('quad', new Xf().t(b.x + 1.52, 2.55, b.z - 0.1).s(0.36, 0.36, 1), m);
    add('quad', new Xf().t(b.x + 1.52, 2.55, b.z - 0.54).ry(Math.PI).s(0.36, 0.36, 1), m);
  }
  // 天井の太いダクト（銀色）と、倉庫の天井の梁
  for (const z of [-17, -6.5, 6.5, 17]) add('cyl', new Xf().t(-HALF_W, WALL_H - 0.55, z).rz(-Math.PI / 2).s(0.55, MAP_W, 0.55), HM.duct);
  for (const x of [-9, 0, 9]) add('box', new Xf().t(x, WALL_H - 0.2, 11).s(0.25, 0.4, 22), HM.black);
}

// ---- マップの見た目（マップごとに1回だけ作る）----
const SCENES = {};
let staticDraws = [];   // 今のマップの見た目
// ============================================================
// 施設マップの細かい作り（配管・手すり・天井の格子・看板・しみ など）
//  小さな形は素材ごとに1つの形にまとめ（B）、しみは重ねて描く（DEC。staticDraws.decals）
//  人がぶつかる所には置かない：壁・天井・床の上の平らなもの・もとからある物の中だけ
// ============================================================
const LX = {
  rail: { c: [0.6, 0.45, 0.3], s: 0.35, h: 40, ao: 1 },
  steel: { c: [0.62, 0.64, 0.66], s: 0.9, h: 60, r: 0.35, ao: 1 },
  white: { c: [0.92, 0.92, 0.9], s: 0.3, h: 30, ao: 1 },
  offW: { c: [0.82, 0.82, 0.79], s: 0.2, h: 24, ao: 1 },
  grid: { c: [0.93, 0.93, 0.91], s: 0.15, h: 20, ns: 1 },
  hole: { c: [0.035, 0.03, 0.025], s: 0, ns: 1 },
  dark: { c: [0.07, 0.07, 0.08], s: 0.4, h: 40, ao: 1 },
  gray: { c: [0.4, 0.41, 0.43], s: 0.3, h: 30, ao: 1 },
  redPipe: { c: [0.6, 0.07, 0.05], s: 0.6, h: 50, r: 0.15, ao: 1 },
  duct: { c: [0.66, 0.68, 0.7], s: 1.0, h: 70, r: 0.4, ao: 1 },
  conduit: { c: [0.52, 0.54, 0.56], s: 0.6, h: 40, ao: 1 },
  yellow: { c: [0.9, 0.68, 0.08], s: 0.3, h: 30, ao: 1 },
  black: { c: [0.05, 0.05, 0.05], s: 0.2, h: 20, ao: 1 },
  green: { c: [0.1, 0.55, 0.33], s: 0.4, h: 40, ns: 1 },
  blue: { c: [0.12, 0.36, 0.75], s: 0.4, h: 40, ns: 1 },
  hoseBox: { c: [0.72, 0.07, 0.06], s: 0.6, h: 50, r: 0.2, ao: 1 },
  stop: { c: [0.55, 0.54, 0.51], s: 0.05, h: 10, ao: 1 },
  plateW: { c: [0.95, 0.95, 0.93], s: 0.6, h: 60, ao: 1 },
  lensOn: { c: [1, 0.97, 0.9], e: [1, 0.95, 0.85], u: 1, ns: 1 },
  ledRed: { c: [1, 0.1, 0.1], e: [1, 0.1, 0.05], u: 1, ns: 1 },
  bulbs: [[1, 0.35, 0.65], [0.35, 0.85, 1], [1, 0.85, 0.35], [0.7, 0.45, 1]].map((c) => ({ c, e: c, u: 1, ns: 1 })),
  balloons: [[0.85, 0.12, 0.32], [0.12, 0.55, 0.85], [0.95, 0.78, 0.15], [0.58, 0.28, 0.85], [0.95, 0.95, 0.95]].map((c) => ({ c, s: 1.2, h: 80, r: 0.35 })),
  cup: { c: [0.78, 0.09, 0.09], s: 0.5, h: 40 },
  bottle: { c: [0.08, 0.28, 0.14], s: 1.2, h: 90, r: 0.5 },
  frame: { c: [0.09, 0.09, 0.09], s: 0.4, h: 40, ao: 1 },
  buoy: { c: [0.88, 0.22, 0.1], s: 0.5, h: 40, ao: 1 },
  poolWall: { c: [0.8, 0.88, 0.9], s: 0.4, h: 40, ao: 1 },
  tray: { c: [0.55, 0.56, 0.58], s: 0.6, h: 40, ao: 1 },
  cable: { c: [0.04, 0.04, 0.05], s: 0.4, h: 30 },
  block: { c: [0.9, 0.9, 0.88], s: 0.4, h: 40, ao: 1 },
  blockTop: { c: [0.15, 0.42, 0.62], s: 0.5, h: 40, ao: 1 },
  signs: useTex({ c: [1, 1, 1], s: 0.25, h: 30, ns: 1 }, 'l_signs'),
  decal: useTex({ c: [1, 1, 1], s: 0.15, h: 20, a: 1, ta: 1, ns: 1 }, 'l_decals'),
  wet: useTex({ c: [1, 1, 1], s: 1.6, h: 140, r: 0.7, a: 1, ta: 1, ns: 1 }, 'l_decals'),
};
// しみの番号（tex.js の labDecalTex と同じ）・看板の番号（LAB_SIGNS と同じ）
const DC = { stain: 0, ring: 1, oil: 2, tire: 3, crack: 4, scuff: 5, leaves: 6, dirt: 7, puddle: 8, confetti: 9, spill: 10, steps: 11, grime: 12, rust: 13, arrow: 14, tape: 15 };
// 壁の面の一覧：f は面の真ん中の床の高さに置いた座標（x：壁にそって、z：部屋の中へ）
function labWallFaces() {
  const out = [];
  const push = (zone, f, len, outer) => { const m = f.m; out.push({ zone, f, len, outer, x: m[12], z: m[14], tx: m[0], tz: m[2], nx: m[8], nz: m[10] }); };
  for (const b of BOXES) {
    if ((b.kind !== 'zwall' && b.kind !== 'iwall') || b.arc !== undefined) continue;
    let yaw, len, th;
    if (b.rot) { yaw = b.rot; len = b.w; th = b.d; } else if (b.w >= b.d) { yaw = 0; len = b.w; th = b.d; } else { yaw = Math.PI / 2; len = b.d; th = b.w; }
    for (const s of [0, Math.PI]) {
      const f = new Xf().t(b.x, 0, b.z).ry(yaw + s).t(0, 0, th / 2);
      const m = f.m, px = m[12] + m[8] * 0.6, pz = m[14] + m[10] * 0.6;
      if (Math.abs(px) > HALF_W || Math.abs(pz) > HALF_D) continue;
      push(zoneOf(px, pz), f, len, false);
    }
  }
  for (const [k, z] of Object.entries(ZONES)) {
    const cx = (z.x0 + z.x1) / 2, cz = (z.z0 + z.z1) / 2;
    if (z.z0 === -HALF_D) push(k, new Xf().t(cx, 0, -HALF_D), z.x1 - z.x0, true);
    if (z.z1 === HALF_D) push(k, new Xf().t(cx, 0, HALF_D).ry(Math.PI), z.x1 - z.x0, true);
    if (z.x0 === -HALF_W) push(k, new Xf().t(-HALF_W, 0, cz).ry(Math.PI / 2), z.z1 - z.z0, true);
    if (z.x1 === HALF_W) push(k, new Xf().t(HALF_W, 0, cz).ry(-Math.PI / 2), z.z1 - z.z0, true);
  }
  return out;
}
function buildLabExtras(B, A, custom, customD) {
  let sd = 4242;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const SGN = makeAtlas(LX.signs, 4, 8), DEC = makeAtlas(LX.decal, 4, 4), WET = makeAtlas(LX.wet, 4, 4), ART = makeAtlas(HM.arts, 3, 2);
  const faces = labWallFaces();
  const solid = BOXES.filter((b) => b.arc === undefined && !b.rot && b.kind !== 'cone');
  const freeAt = (x, z, pad = 0.04) => !solid.some((b) => Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad)
    && !ARCS.some((a) => Math.abs(Math.hypot(x - a.cx, z - a.cz) - a.r) < 0.35);
  const DOORS = [[-19.5, HALF_D], [20, -HALF_D], [-HALF_W, -6], [HALF_W, 18], [26.5, HALF_D], [-27, -HALF_D]];
  const nearDoor = (x, z) => DOORS.some(([dx, dz]) => Math.hypot(x - dx, z - dz) < 1.25);
  const lights = CEIL_LIGHTS;
  const nearLight = (x, z, r) => lights.some((l) => Math.abs(x - l.x) < r && Math.abs(z - l.z) < r);
  const at = (fc, a, y, out) => fc.f.clone().t(a, y, out);
  const wp = (fc, a, out) => [fc.x + fc.tx * a + fc.nx * out, fc.z + fc.tz * a + fc.nz * out];
  // 壁にそって等間隔に。手前（0.3m）がふさがっている所・扉の前はとばす
  const spots = (fc, step, margin, off = 0) => {
    const r = [], n = Math.floor((fc.len - margin * 2) / step) + 1;
    if (fc.len < margin * 2) return r;
    for (let i = 0; i < n; i++) {
      const a = -((n - 1) * step) / 2 + i * step + off;
      const [x, z] = wp(fc, a, 0.3);
      if (Math.abs(a) > fc.len / 2 - 0.3 || !freeAt(x, z, 0.02) || nearDoor(x, z)) continue;
      r.push(a);
    }
    return r;
  };
  const zf = (k) => faces.filter((fc) => fc.zone === k);
  const floorDec = (x, z, size, cell, rot = 0, y = 0.006, atl = DEC, sz = size) => atl.quad(new Xf().t(x, y, z).ry(rot).rx(-Math.PI / 2).s(size, sz, 1), cell, false);
  const ceilDec = (x, z, size, cell) => DEC.quad(new Xf().t(x, WALL_H - 0.006, z).rx(Math.PI / 2).s(size, size, 1), cell, false);
  const wallDec = (fc, a, y, w, h, cell) => DEC.quad(at(fc, a, y, 0.007).s(w, h, 1), cell, false);
  const sign = (xf, cell) => SGN.quad(xf, cell, false);
  const inZone = (k, pad) => { const z = ZONES[k]; return [z.x0 + pad + rnd() * (z.x1 - z.x0 - pad * 2), z.z0 + pad + rnd() * (z.z1 - z.z0 - pad * 2)]; };
  // 横向きの管（x0→x1 を x の向きに、または z の向きに）
  const pipeX = (x0, x1, y, z, d, mat) => B('cyl', new Xf().t(x0, y, z).rz(-Math.PI / 2).s(d, x1 - x0, d), mat);
  const pipeZ = (z0, z1, y, x, d, mat) => B('cyl', new Xf().t(x, y, z0).rx(Math.PI / 2).s(d, z1 - z0, d), mat);
  const hanger = (x, y, z) => B('box', new Xf().t(x, (y + WALL_H) / 2, z).s(0.02, WALL_H - y, 0.02), LX.steel);
  const outlet = (fc, a, y) => { B('box', at(fc, a, y, 0.006).s(0.08, 0.12, 0.012), LX.plateW); B('box', at(fc, a, y, 0.013).s(0.03, 0.06, 0.003), LX.gray); };
  // 監視カメラ（天井の角から部屋の真ん中を見る）
  const cctv = (x, z, k) => {
    const Z = ZONES[k], yaw = Math.atan2((Z.x0 + Z.x1) / 2 - x, (Z.z0 + Z.z1) / 2 - z);
    const f = new Xf().t(x, WALL_H - 0.45, z).ry(yaw);
    B('box', new Xf().t(x, WALL_H - 0.2, z).s(0.08, 0.4, 0.08), LX.white);
    const body = f.clone().rx(0.45);
    B('box', body.clone().t(0, 0, 0.12).s(0.14, 0.13, 0.34), LX.white);
    B('box', body.clone().t(0, 0.08, 0.16).s(0.18, 0.02, 0.42), LX.white);
    B('cyl', body.clone().t(0, 0, 0.29).rx(Math.PI / 2).s(0.08, 0.02, 0.08), LX.dark);
    B('box', body.clone().t(0.05, -0.04, 0.295).s(0.015, 0.015, 0.01), LX.ledRed);
  };
  cctv(-31.8, -21.8, 'back'); cctv(10.8, -0.2, 'hosp'); cctv(11.2, -0.2, 'pool'); cctv(-31.8, 21.8, 'park'); cctv(10.8, 21.8, 'hall'); cctv(31.8, 0.2, 'party');

  // ---- バックルーム：コンセント・壁の換気口・むき出しの電線管・天井の抜けた板と水じみ・床のしみ ----
  for (const fc of zf('back')) {
    for (const a of spots(fc, 4.6, 0.7)) outlet(fc, a, 0.3);
    for (const a of spots(fc, 9.5, 1.2, 0.6)) {
      B('box', at(fc, a, 3.85, 0.01).s(0.55, 0.28, 0.02), LX.offW);
      for (let i = 0; i < 4; i++) B('box', at(fc, a, 3.76 + i * 0.06, 0.022).s(0.47, 0.022, 0.008), LX.gray);
    }
    if (fc.len > 3) for (let i = 0; i < Math.floor(fc.len / 6); i++) {
      const a = (rnd() - 0.5) * (fc.len - 2), [x, z] = wp(fc, a, 0.3);
      if (freeAt(x, z)) wallDec(fc, a, 0.5, 1.4 + rnd() * 1.2, 1.0, DC.grime);
    }
  }
  {
    let n = 0;
    for (const fc of zf('back')) {
      if (n >= 4 || fc.len < 3 || fc.outer) continue;
      const a = (rnd() - 0.5) * (fc.len - 1.5), [x, z] = wp(fc, a, 0.3);
      if (!freeAt(x, z)) continue;
      B('cyl', at(fc, a, 2.32, 0.05).s(0.045, WALL_H - 2.32, 0.045), LX.conduit);
      B('box', at(fc, a, 2.22, 0.06).s(0.2, 0.22, 0.1), LX.gray);
      n++;
    }
    const zb = ZONES.back;
    for (let i = 0, put = 0; i < 80 && put < 9; i++) {   // 抜けた天井の板（1.2mの升目にそろえる）
      const cx = (Math.floor(zb.x0 / 1.2) + 1 + Math.floor(rnd() * 16)) * 1.2 + 0.6, cz = (Math.floor(zb.z0 / 1.2) + 1 + Math.floor(rnd() * 16)) * 1.2 + 0.6;
      if (cx > zb.x1 - 0.8 || cz > zb.z1 - 0.8 || nearLight(cx, cz, 1.3)) continue;
      B('box', new Xf().t(cx, WALL_H - 0.004, cz).s(1.12, 0.008, 1.12), LX.hole);
      put++;
    }
    for (let i = 0; i < 12; i++) { const [x, z] = inZone('back', 1); if (!nearLight(x, z, 1)) ceilDec(x, z, 1.0 + rnd() * 0.8, DC.ring); }
    for (let i = 0; i < 18; i++) { const [x, z] = inZone('back', 0.6); floorDec(x, z, 1.2 + rnd() * 1.6, i % 6 === 0 ? DC.dirt : DC.stain, rnd() * 6); }
    for (let i = 0; i < 4; i++) { const [x, z] = inZone('back', 2); floorDec(x, z, 1.5, DC.steps, rnd() * 6); }
    sign(new Xf().t(-31.994, 2.2, -10).ry(Math.PI / 2).s(0.9, 0.45, 1), 22);
    sign(new Xf().t(-26 + 0.156, 1.9, -17.5).ry(Math.PI / 2).s(0.9, 0.45, 1), 23);
  }

  // ---- 病院：手すり・消毒液・コンセント・ベッドの上の設備・天井の格子と換気口・床の案内線・病棟の看板 ----
  for (const fc of zf('hosp')) {
    if (fc.len > 0.8) {
      B('box', at(fc, 0, 0.9, 0.075).s(fc.len - 0.08, 0.055, 0.05), LX.rail);
      for (let a = -fc.len / 2 + 0.4; a <= fc.len / 2 - 0.3; a += 1.3) B('box', at(fc, a, 0.86, 0.035).s(0.025, 0.06, 0.07), LX.steel);
    }
    for (const a of spots(fc, 6.5, 1.0, 0.5)) {
      B('box', at(fc, a, 1.3, 0.06).s(0.13, 0.24, 0.11), LX.white);
      B('box', at(fc, a, 1.34, 0.117).s(0.07, 0.08, 0.004), LX.blue);
      B('box', at(fc, a, 1.16, 0.09).s(0.03, 0.03, 0.05), LX.gray);
    }
    for (const a of spots(fc, 4, 0.6, 1.3)) outlet(fc, a, 0.35);
  }
  for (const b of BOXES) if (b.kind === 'bed') {
    const wz = -HALF_D;
    B('box', new Xf().t(b.x, 1.25, wz + 0.04).s(1.5, 0.22, 0.08), LX.offW);
    B('box', new Xf().t(b.x - 0.35, 1.25, wz + 0.085).s(0.07, 0.07, 0.02), LX.green);
    B('box', new Xf().t(b.x - 0.22, 1.25, wz + 0.085).s(0.07, 0.07, 0.02), LX.plateW);
    B('box', new Xf().t(b.x - 0.09, 1.25, wz + 0.085).s(0.07, 0.07, 0.02), LX.dark);
    B('box', new Xf().t(b.x + 0.3, 1.25, wz + 0.085).s(0.22, 0.1, 0.02), LX.gray);
    if (Math.abs(b.x + 6) > 1.4 && Math.abs(b.x - 5.5) > 1.3) {   // 壁のテレビ・看板と重ならない所だけ、読書灯
      B('box', new Xf().t(b.x, 1.62, wz + 0.07).s(0.5, 0.06, 0.12), LX.offW);
      B('box', new Xf().t(b.x, 1.588, wz + 0.07).s(0.44, 0.008, 0.1), LX.lensOn);
    }
  }
  {
    const z = ZONES.hosp;
    for (let v = z.z0 + 1.2; v < z.z1 - 0.1; v += 1.2) B('box', new Xf().t(0, WALL_H - 0.006, v).s(z.x1 - z.x0, 0.012, 0.035), LX.grid);
    for (let u = z.x0 + 1.2; u < z.x1 - 0.1; u += 1.2) B('box', new Xf().t(u, WALL_H - 0.006, (z.z0 + z.z1) / 2).s(0.035, 0.012, z.z1 - z.z0), LX.grid);
    for (let i = 0, put = 0; i < 200 && put < 34; i++) {
      const cx = z.x0 + 0.6 + Math.floor(rnd() * 18) * 1.2, cz = z.z0 + 0.6 + Math.floor(rnd() * 18) * 1.2;
      if (nearLight(cx, cz, 1.0)) continue;
      const kind = put % 3;
      if (kind === 0) {   // 四角い吹き出し口
        B('box', new Xf().t(cx, WALL_H - 0.012, cz).s(0.56, 0.02, 0.56), LX.white);
        B('box', new Xf().t(cx, WALL_H - 0.026, cz).s(0.36, 0.012, 0.36), LX.offW);
        B('box', new Xf().t(cx, WALL_H - 0.034, cz).s(0.16, 0.008, 0.16), LX.gray);
      } else if (kind === 1) {   // スプリンクラー
        B('cyl', new Xf().t(cx + 0.3, WALL_H - 0.07, cz + 0.3).s(0.025, 0.07, 0.025), LX.steel);
        B('cyl', new Xf().t(cx + 0.3, WALL_H - 0.08, cz + 0.3).s(0.08, 0.012, 0.08), LX.steel);
      } else {   // 煙の感知器
        B('cyl', new Xf().t(cx, WALL_H - 0.04, cz).s(0.15, 0.04, 0.15), LX.white);
        B('box', new Xf().t(cx + 0.04, WALL_H - 0.043, cz).s(0.012, 0.004, 0.012), LX.ledRed);
      }
      put++;
    }
    // 床の案内線：緑＝病棟へ、青＝受付から
    B('box', new Xf().t(0, 0.004, -12.5).s(15.1, 0.008, 0.09), LX.green);
    for (const x of [-7.5, 0, 7.5]) B('box', new Xf().t(x, 0.004, -13.75).s(0.09, 0.008, 2.5), LX.green);
    B('box', new Xf().t(0.35, 0.0045, -8.35).s(0.09, 0.009, 8.2), LX.blue);
    for (const [x, c] of [[-7.5, 0], [0, 1], [7.5, 2]]) sign(new Xf().t(x, 3.2, -15 + 0.156).s(1.3, 0.65, 1), c);
    for (const o of [-0.7, 0.7]) B('box', new Xf().t(-1.25 + o, 3.625, -9.6).s(0.012, 1.35, 0.012), LX.steel);
    SGN.quad(new Xf().t(-1.25, 2.55, -9.6).s(1.6, 0.8, 1), 3, true);
    sign(new Xf().t(0, 2.55, -0.156).ry(Math.PI).s(1.4, 0.7, 1), 29);
    sign(new Xf().t(-11 + 0.156, 1.75, -9.5).ry(Math.PI / 2).s(0.8, 0.4, 1), 24);
    for (let i = 0; i < 14; i++) { const [x, zz] = inZone('hosp', 1); if (zz > -14.5) floorDec(x, zz, 1.2 + rnd(), DC.scuff, rnd() * 6); }
  }

  // ---- プール：天井の梁と大きなダクト・底の排水口と落ち葉・水たまり・ひび・スタート台・水深の表示・浮き輪 ----
  {
    const z = ZONES.pool;
    for (let v = z.z0 + 2.5; v < z.z1 - 1; v += 3.6) {
      B('box', new Xf().t((z.x0 + z.x1) / 2, WALL_H - 0.24, v).s(z.x1 - z.x0, 0.42, 0.07), LX.steel);
      B('box', new Xf().t((z.x0 + z.x1) / 2, WALL_H - 0.45, v).s(z.x1 - z.x0, 0.03, 0.22), LX.steel);
    }
    pipeX(z.x0 + 0.3, z.x1 - 0.3, 3.55, -1.4, 0.55, LX.duct);
    for (let x = z.x0 + 1.5; x < z.x1 - 1; x += 2.4) { B('box', new Xf().t(x, 3.55, -1.4).s(0.04, 0.6, 0.6), LX.steel); hanger(x, 3.83, -1.4); }
    for (const [x, zz] of [[21.75, -9.2], [21.75, -13.3]]) {
      B('box', new Xf().t(x, 0.016, zz).s(0.62, 0.012, 0.62), LX.dark);
      for (let i = -2; i <= 2; i++) B('box', new Xf().t(x + i * 0.11, 0.024, zz).s(0.05, 0.008, 0.56), LX.steel);
    }
    const P = POOL;
    const inPool = () => [P.x0 + 0.6 + rnd() * (P.x1 - P.x0 - 1.2), P.z0 + 0.6 + rnd() * (P.z1 - P.z0 - 1.2)];
    for (let i = 0; i < 7; i++) { const [x, zz] = inPool(); floorDec(x, zz, 1.1 + rnd() * 0.8, DC.leaves, rnd() * 6, 0.032); }
    for (let i = 0; i < 5; i++) { const [x, zz] = inPool(); floorDec(x, zz, 1.6 + rnd(), DC.dirt, rnd() * 6, 0.03); }
    for (let i = 0; i < 4; i++) { const [x, zz] = inPool(); floorDec(x, zz, 1.4 + rnd() * 1.4, DC.puddle, rnd() * 6, 0.031, WET); }
    for (let i = 0; i < 4; i++) { const [x, zz] = inPool(); floorDec(x, zz, 1.8, DC.crack, rnd() * 6, 0.033); }
    for (let i = 0; i < 6; i++) { const [x, zz] = inZone('pool', 1); if (!(x > P.x0 && x < P.x1 && zz > P.z0 && zz < P.z1)) floorDec(x, zz, 1.4, DC.puddle, rnd() * 6, 0.006, WET); }
    for (const x of [16.8, 19.3, 24.2, 26.7]) {
      B('box', new Xf().t(x, 0.64, -16).s(0.5, 0.28, 0.42), LX.block);
      B('box', new Xf().t(x, 0.8, -15.97).rx(0.12).s(0.52, 0.04, 0.48), LX.blockTop);
    }
    for (const x of [16.45, 21.75, 27.05]) sign(new Xf().t(x, 0.27, -6.5 + 0.156).s(0.56, 0.28, 1), 5);
    for (const x of [18.07, 25.43]) sign(new Xf().t(x, 0.27, -16 - 0.156).ry(Math.PI).s(0.56, 0.28, 1), 6);
    sign(new Xf().t(HALF_W - 0.006, 2.0, -13.4).ry(-Math.PI / 2).s(1.2, 0.6, 1), 4);
    sign(new Xf().t(HALF_W - 0.006, 2.55, -11.2).ry(-Math.PI / 2).s(0.9, 0.45, 1), 7);
    for (const x of [17.5, 26.5]) {
      const f = new Xf().t(x, 1.6, -HALF_D);
      B('cyl', f.clone().rx(Math.PI / 2).s(0.7, 0.1, 0.7), LX.buoy);
      B('cyl', f.clone().t(0, 0, 0.002).rx(Math.PI / 2).s(0.36, 0.102, 0.36), LX.poolWall);
      for (let i = 0; i < 4; i++) { const a = Math.PI / 4 + (i * Math.PI) / 2; B('box', f.clone().t(Math.cos(a) * 0.265, Math.sin(a) * 0.265, 0.1).rz(a).s(0.18, 0.09, 0.012), LX.white); }
      B('box', f.clone().t(0, 0.42, 0.02).s(0.04, 0.1, 0.04), LX.steel);
    }
  }

  // ---- 駐車場：天井のスプリンクラー管・大きなダクト・電線の棚・壁の黄色い線と電線管・消火栓・床の番号と矢印・油じみ ----
  {
    const z = ZONES.park, x0 = z.x0 + 0.4, x1 = z.x1 - 0.4;
    for (const zz of [6.2, 15.8]) {
      pipeX(x0, x1, 3.7, zz, 0.1, LX.redPipe);
      for (let x = x0 + 1.2; x < x1; x += 3.4) { B('cyl', new Xf().t(x, 3.52, zz).s(0.03, 0.18, 0.03), LX.redPipe); B('cyl', new Xf().t(x, 3.5, zz).s(0.07, 0.02, 0.07), LX.steel); }
      for (let x = x0 + 0.6; x < x1; x += 2.6) hanger(x, 3.75, zz);
    }
    pipeX(x0 + 0.6, x1 - 0.2, 3.38, 8.4, 0.6, LX.duct);
    for (let x = x0 + 1.4; x < x1; x += 2.4) { B('box', new Xf().t(x, 3.38, 8.4).s(0.04, 0.64, 0.64), LX.steel); hanger(x, 3.7, 8.4); }
    B('box', new Xf().t((x0 + x1) / 2, 3.52, 13.9).s(x1 - x0, 0.02, 0.42), LX.tray);
    for (const s of [-1, 1]) B('box', new Xf().t((x0 + x1) / 2, 3.57, 13.9 + s * 0.21).s(x1 - x0, 0.1, 0.015), LX.tray);
    for (const o of [-0.12, -0.04, 0.05, 0.13]) pipeX(x0, x1, 3.555, 13.9 + o, 0.045, LX.cable);
    for (let x = x0 + 0.8; x < x1; x += 2.0) { hanger(x, 3.6, 13.9 - 0.18); hanger(x, 3.6, 13.9 + 0.18); }
    for (const fc of zf('park')) {
      if (fc.len < 0.6) continue;
      B('box', at(fc, 0, 1.05, 0.006).s(fc.len - 0.04, 0.07, 0.012), LX.yellow);
      for (let i = 0; i < Math.floor(fc.len / 7); i++) { const a = (rnd() - 0.5) * (fc.len - 2); wallDec(fc, a, 3.3, 0.7 + rnd() * 0.5, 1.8, DC.rust); }
    }
    for (const y of [3.25, 3.33, 3.41]) pipeX(x0, x1, y, HALF_D - 0.06, 0.04, LX.conduit);
    for (let x = x0 + 0.3; x < x1; x += 1.6) B('box', new Xf().t(x, 3.33, HALF_D - 0.03).s(0.04, 0.22, 0.05), LX.steel);
    for (const x of [-30.2, -24.0, -14.6]) {
      B('cyl', new Xf().t(x, 1.7, HALF_D - 0.06).s(0.04, 1.55, 0.04), LX.conduit);
      B('box', new Xf().t(x, 1.6, HALF_D - 0.08).s(0.26, 0.3, 0.12), LX.gray);
    }
    B('box', new Xf().t(-HALF_W + 0.1, 1.15, 4.6).s(0.2, 0.9, 0.7), LX.hoseBox);
    B('box', new Xf().t(-HALF_W + 0.205, 1.15, 4.6).s(0.012, 0.8, 0.6), LX.offW);
    B('cyl', new Xf().t(-HALF_W + 0.212, 1.2, 4.6).rz(-Math.PI / 2).s(0.42, 0.02, 0.42), LX.redPipe);
    sign(new Xf().t(-HALF_W + 0.006, 1.9, 4.6).ry(Math.PI / 2).s(0.7, 0.35, 1), 17);
    let bay = 0;
    for (const b of BOXES) if (b.kind === 'car') {
      const sg = Math.sign(11 - b.z), f = new Xf().t(b.x, 0, b.z).ry(b.rot || 0);
      SGN.quad(f.clone().t(0, 0.008, sg * 2.75).ry(sg > 0 ? 0 : Math.PI).rx(-Math.PI / 2).s(1.1, 0.55, 1), 8 + (bay++ % 6), false);
      B('box', f.clone().t(0, 0.06, -sg * 1.95).s(1.5, 0.12, 0.18), LX.stop);
      for (const o of [-0.45, 0.45]) B('box', f.clone().t(o, 0.121, -sg * 1.95).s(0.25, 0.004, 0.19), LX.yellow);
      DEC.quad(f.clone().t(0.2 * sg, 0.006, 0.3).rx(-Math.PI / 2).s(1.6, 2.0, 1), DC.oil, false);
    }
    for (const b of BOXES) if (b.kind === 'cpillar') {
      for (let i = 0; i < 4; i++) sign(new Xf().t(b.x, 2.5, b.z).ry((i * Math.PI) / 2).t(0, 0, b.d / 2 + 0.017).s(0.6, 0.3, 1), 31);
    }
    sign(new Xf().t(-13.7, 1.7, 11).ry(Math.PI / 2).t(0, 0, 0.467).s(0.6, 0.3, 1), 16);
    for (const [x, zz, yaw] of [[-29, 8.1, -Math.PI / 2], [-16, 8.1, -Math.PI / 2], [-24, 14.0, Math.PI / 2], [-14.5, 14.0, Math.PI / 2]]) floorDec(x, zz, 1.1, DC.arrow, yaw, 0.006, DEC, 1.9);
    for (let i = 0; i < 5; i++) floorDec(-29 + i * 4 + rnd(), 8 + rnd() * 6, 3.2, DC.tire, rnd() * 6);
    for (let i = 0; i < 6; i++) { const [x, zz] = inZone('park', 1); floorDec(x, zz, 0.9 + rnd() * 0.9, DC.oil, rnd() * 6); }
    for (let i = 0; i < 8; i++) B('box', new Xf().t(-12.3, 0.025, 6.6 + i * 0.5).s(0.35, 0.05, 0.5), i % 2 ? LX.black : LX.yellow);   // 段差（タイトルの保菌者の足もとをさける）
  }

  // ---- ロビー（美術館）：天井のレールのスポットライト・壁の絵と説明プレート ----
  {
    const tgt = [0, 1.2, 12];
    const spot = (x, z, tx, tz) => {
      const yaw = Math.atan2(tx - x, tz - z);
      const f = new Xf().t(x, WALL_H - 0.06, z).ry(yaw).rx(-0.6);
      B('box', new Xf().t(x, WALL_H - 0.04, z).s(0.05, 0.05, 0.05), LX.dark);
      B('cyl', f.clone().t(0, -0.26, 0).s(0.11, 0.24, 0.11), LX.dark);
      B('cyl', f.clone().t(0, -0.27, 0).s(0.085, 0.012, 0.085), LX.lensOn);
    };
    for (const zz of [3.4, 20.6]) {
      B('box', new Xf().t(0, WALL_H - 0.025, zz).s(19, 0.035, 0.06), LX.dark);
      for (let x = -8.8; x <= 8.8; x += 1.6) spot(x, zz, x * 0.6, tgt[2]);
    }
    for (const xx of [-9.6, 9.6]) {
      B('box', new Xf().t(xx, WALL_H - 0.025, 12).s(0.06, 0.035, 16), LX.dark);
      for (let zz = 5.2; zz <= 19; zz += 1.7) spot(xx, zz, xx > 0 ? HALF_W : -HALF_W, zz);
    }
    const art = (xf, cell, plaque) => {
      B('box', xf.clone().t(0, 0, 0.025).s(1.2, 1.45, 0.05), LX.frame);
      ART.quad(xf.clone().t(0, 0, 0.053).s(1.04, 1.3, 1), cell, false);
      sign(xf.clone().t(0.95, -0.4, 0.008).s(0.4, 0.2, 1), plaque);
    };
    art(new Xf().t(-11 + 0.15, 1.75, 9.3).ry(Math.PI / 2), 3, 25);
    art(new Xf().t(-11 + 0.15, 1.75, 12.9).ry(Math.PI / 2), 4, 27);
    art(new Xf().t(11 - 0.15, 1.75, 8.6).ry(-Math.PI / 2), 0, 25);
    art(new Xf().t(11 - 0.15, 1.75, 12.2).ry(-Math.PI / 2), 5, 26);
    art(new Xf().t(-7.2, 1.6, HALF_D).ry(Math.PI), 1, 25);
    art(new Xf().t(7.4, 1.4, HALF_D).ry(Math.PI), 2, 25);
    art(new Xf().t(-2.0, 1.7, 0.15), 3, 27);
    art(new Xf().t(2.0, 1.7, 0.15), 5, 25);
    // 壁の下のあかり（細い光の線）
    for (const fc of zf('hall')) if (fc.len > 0.8) B('box', at(fc, 0, 0.17, 0.008).s(fc.len - 0.04, 0.018, 0.016), LX.lensOn);
    for (const b of BOXES) if (b.kind === 'head' || b.kind === 'cubes') {
      const yaw = Math.atan2(-b.x, 11 - b.z), h = b.kind === 'head' ? 0.42 : 0.1;
      sign(new Xf().t(b.x, h, b.z).ry(yaw).t(0, 0, b.kind === 'head' ? 1.256 : 1.15).s(0.5, 0.25, 1), b.kind === 'head' ? 26 : 27);
    }
  }

  // ---- パーティールーム：まっすぐなトラスとライト・壁のスピーカー・電球のひも・風船・テーブルのコップ・ポスター・紙吹雪 ----
  {
    const z = ZONES.party, x0 = z.x0 + 1.2, x1 = z.x1 - 1.2;
    for (const [zz, ci] of [[5.6, 0], [17.4, 2]]) {
      for (const [dy, dz] of [[0, -0.15], [0, 0.15], [0.3, -0.15], [0.3, 0.15]]) pipeX(x0, x1, 3.62 + dy, zz + dz, 0.05, MAT.steel);
      for (let x = x0, i = 0; x < x1 - 0.3; x += 0.3, i++) for (const dz of [-0.15, 0.15]) {
        B('box', new Xf().t(x + 0.15, 3.77, zz + dz).rz(i % 2 ? 0.78 : -0.78).s(0.02, 0.42, 0.02), MAT.steel);
      }
      for (let x = x0 + 1; x < x1; x += 4) hanger(x, 3.92, zz);
      for (let x = x0 + 0.9, i = 0; x < x1; x += 2.3, i++) {
        const f = new Xf().t(x, 3.55, zz).ry(zz < 12 ? Math.PI : 0).rx(0.55 + (i % 2) * 0.25);   // ステージの方へ向ける
        B('box', new Xf().t(x, 3.58, zz).s(0.3, 0.03, 0.04), LX.dark);
        B('cyl', f.clone().t(0, -0.3, 0).s(0.2, 0.3, 0.2), LX.dark);
        B('cyl', f.clone().t(0, -0.31, 0).s(0.16, 0.012, 0.16), LX.bulbs[(i + ci) % 4]);
      }
    }
    const speaker = (xf) => {
      B('box', xf.clone().t(0, 0, 0.23).s(0.55, 0.85, 0.45), LX.dark);
      B('cyl', xf.clone().t(0, -0.14, 0.455).rx(Math.PI / 2).s(0.36, 0.03, 0.36), LX.gray);
      B('cyl', xf.clone().t(0, -0.14, 0.47).rx(Math.PI / 2).s(0.12, 0.02, 0.12), LX.dark);
      B('cyl', xf.clone().t(0, 0.24, 0.455).rx(Math.PI / 2).s(0.14, 0.03, 0.14), LX.gray);
      B('box', xf.clone().t(0, 0.5, 0.15).s(0.08, 0.2, 0.3), LX.steel);
    };
    speaker(new Xf().t(HALF_W, 3.0, 8).ry(-Math.PI / 2)); speaker(new Xf().t(HALF_W, 3.0, 15).ry(-Math.PI / 2));
    speaker(new Xf().t(11.15, 3.0, 8.4).ry(Math.PI / 2)); speaker(new Xf().t(11.15, 3.0, 12.8).ry(Math.PI / 2));
    for (const fc of zf('party')) {
      if (fc.len < 1.5) continue;
      const n = Math.floor(fc.len / 0.45);
      for (let i = 0; i <= n; i++) {
        const a = -fc.len / 2 + 0.2 + (i * (fc.len - 0.4)) / n, sag = 0.14 * Math.sin(((i % 5) / 5) * Math.PI);
        B('sphereLo', at(fc, a, 3.86 - sag, 0.12).s(0.07, 0.09, 0.07), LX.bulbs[i % 4]);
        if (i < n) B('box', at(fc, a + (fc.len - 0.4) / n / 2, 3.9 - sag, 0.12).s((fc.len - 0.4) / n, 0.008, 0.008), LX.cable);
      }
    }
    for (const [bx, bz] of [[15.2, 10.6], [29.6, 12.4], [19.2, 3.0], [26.8, 19.6], [13.6, 16.6]]) {
      for (let i = 0; i < 6; i++) {
        const x = bx + Math.cos(i * 1.7) * 0.32 * (i % 3 ? 1 : 0.4), zz = bz + Math.sin(i * 1.7) * 0.32 * (i % 3 ? 1 : 0.4), y = 3.95 + (i % 2) * 0.12;
        B('sphere', new Xf().t(x, y, zz).s(0.34, 0.4, 0.34), LX.balloons[(i + Math.round(bx)) % 5]);
        B('box', new Xf().t(x, y - 0.75, zz).s(0.006, 1.1, 0.006), LX.white);
      }
    }
    for (const b of BOXES) if (b.kind === 'table') {
      for (let i = 0; i < 3; i++) { const a = rnd() * 6.3, r = 0.18 + rnd() * 0.15; B('cyl', new Xf().t(b.x + Math.cos(a) * r, 1.0, b.z + Math.sin(a) * r).s(0.07, 0.11, 0.07), i === 2 ? LX.white : LX.cup); }
      const a = rnd() * 6.3;
      B('cyl', new Xf().t(b.x + Math.cos(a) * 0.22, 1.0, b.z + Math.sin(a) * 0.22).s(0.07, 0.2, 0.07), LX.bottle);
      B('cyl', new Xf().t(b.x + Math.cos(a) * 0.22, 1.2, b.z + Math.sin(a) * 0.22).s(0.03, 0.08, 0.03), LX.bottle);
    }
    sign(new Xf().t(HALF_W - 0.006, 1.85, 11.8).ry(-Math.PI / 2).s(1.2, 0.6, 1), 18);
    sign(new Xf().t(21.5, 1.85, 0.156).s(1.2, 0.6, 1), 19);
    sign(new Xf().t(16.5, 1.85, HALF_D - 0.006).ry(Math.PI).s(1.2, 0.6, 1), 20);
    sign(new Xf().t(HALF_W - 0.006, 1.6, 16.2).ry(-Math.PI / 2).s(0.8, 0.4, 1), 21);
    for (let i = 0; i < 14; i++) {
      const a = rnd() * 6.3, r = rnd() < 0.5 ? rnd() * 2.8 : 5.6 + rnd() * 2.6;
      const x = STAGE.x + Math.cos(a) * r, zz = STAGE.z + Math.sin(a) * r;
      if (zz < 1 || zz > 21 || x < 12 || x > 31) continue;
      floorDec(x, zz, 1.4 + rnd(), DC.confetti, rnd() * 6, r < 4.3 ? 0.045 : 0.006);
    }
    for (let i = 0; i < 4; i++) { const [x, zz] = inZone('party', 1.5); if (Math.hypot(x - STAGE.x, zz - STAGE.z) > 4.6) floorDec(x, zz, 0.9 + rnd() * 0.6, DC.spill, rnd() * 6, 0.006, WET); }
    floorDec(22.5, 17.45, 0.9, DC.tape, Math.PI / 2, 0.006, DEC, 1.0);
  }

  SGN.flush(custom, 'lx_signs'); ART.flush(custom, 'lx_arts');
  DEC.flush(customD, 'lx_decals'); WET.flush(customD, 'lx_wet');
}
// LIAR HOME の細かい作り：店の壁の青い帯・幅木・消火器・天井のスプリンクラー、展示の部屋の小物（雑誌・食器・花・本・ノートなど）、
//  仕切りの壁の絵・棚・時計・鏡、レジのベルトの細部、倉庫の棚の番号札、床のよごれ。人がぶつかる所には置かない
const HX = {
  glassy: { c: [0.72, 0.84, 0.9], s: 1.4, h: 120, r: 0.6 },
  fruit: [{ c: [0.95, 0.5, 0.08], s: 0.6, h: 40 }, { c: [0.45, 0.7, 0.15], s: 0.6, h: 40 }, { c: [0.8, 0.1, 0.1], s: 0.6, h: 40 }],
  flower: [{ c: [0.95, 0.85, 0.2], s: 0.2, h: 20 }, { c: [0.9, 0.3, 0.45], s: 0.2, h: 20 }, { c: [0.98, 0.98, 0.96], s: 0.2, h: 20 }],
  stem: { c: [0.2, 0.45, 0.18], s: 0.2, h: 20 },
  screen: { c: [0.05, 0.15, 0.12], e: [0.05, 0.3, 0.22], s: 1, h: 80 },
  mirror: { c: [0.8, 0.84, 0.86], s: 2.0, h: 160, r: 0.95 },
  red: { c: [0.75, 0.08, 0.06], s: 0.6, h: 50, r: 0.2, ao: 1 },
  base: { c: [0.55, 0.56, 0.57], s: 0.2, h: 20, ao: 1 },
};
function buildHomeDetail(B, custom, customD) {
  let sd = 777;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  const DEC = makeAtlas(LX.decal, 4, 4), WET = makeAtlas(LX.wet, 4, 4), ART = makeAtlas(HM.arts, 3, 2);
  const G = HM.goods, F = HM.fabric;
  const faces = [];
  const push = (zone, f, len, kind) => { const m = f.m; faces.push({ zone, f, len, kind, x: m[12], z: m[14], tx: m[0], tz: m[2], nx: m[8], nz: m[10] }); };
  for (const b of BOXES) {
    if ((b.kind !== 'zwall' && b.kind !== 'iwall' && b.kind !== 'pwall') || b.arc !== undefined) continue;
    let yaw, len, th;
    if (b.rot) { yaw = b.rot; len = b.w; th = b.d; } else if (b.w >= b.d) { yaw = 0; len = b.w; th = b.d; } else { yaw = Math.PI / 2; len = b.d; th = b.w; }
    for (const s of [0, Math.PI]) {
      const f = new Xf().t(b.x, 0, b.z).ry(yaw + s).t(0, 0, th / 2);
      const m = f.m, px = m[12] + m[8] * 0.6, pz = m[14] + m[10] * 0.6;
      if (Math.abs(px) > HALF_W || Math.abs(pz) > HALF_D) continue;
      push(zoneOf(px, pz), f, len, b.kind === 'pwall' ? 'p' : 'w');
    }
  }
  for (const [k, z] of Object.entries(ZONES)) {
    const cx = (z.x0 + z.x1) / 2, cz = (z.z0 + z.z1) / 2;
    if (z.z0 === -HALF_D) push(k, new Xf().t(cx, 0, -HALF_D), z.x1 - z.x0, 'o');
    if (z.z1 === HALF_D) push(k, new Xf().t(cx, 0, HALF_D).ry(Math.PI), z.x1 - z.x0, 'o');
    if (z.x0 === -HALF_W) push(k, new Xf().t(-HALF_W, 0, cz).ry(Math.PI / 2), z.z1 - z.z0, 'o');
    if (z.x1 === HALF_W) push(k, new Xf().t(HALF_W, 0, cz).ry(-Math.PI / 2), z.z1 - z.z0, 'o');
  }
  const at = (fc, a, y, out) => fc.f.clone().t(a, y, out);
  const wp = (fc, a, out) => [fc.x + fc.tx * a + fc.nx * out, fc.z + fc.tz * a + fc.nz * out];
  const TALL = new Set(['wardrobe', 'bookcase', 'fridge', 'kcounter', 'mshelf', 'wshelf', 'rack', 'vending', 'cubeshelf', 'textile', 'framestand', 'trayrack', 'mannequin', 'flamp', 'lampstand', 'bigbear', 'plantstand', 'hplant']);
  const blockers = BOXES.filter((b) => b.arc === undefined && !b.rot && b.kind !== 'zwall' && b.kind !== 'iwall' && b.kind !== 'pwall');
  // 壁の前（0.35m）に、背の高い物（棚・たんすなど）があるか。低い家具（ソファ・ベッド）の上は飾ってよい
  const tallNear = (x, z, pad = 0.25) => blockers.some((b) => (TALL.has(b.kind) || (b.h || 0) > 1.15) && Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad);
  const anyNear = (x, z, pad = 0.05) => blockers.some((b) => Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad);
  const inZone = (k, pad) => { const z = ZONES[k]; return [z.x0 + pad + rnd() * (z.x1 - z.x0 - pad * 2), z.z0 + pad + rnd() * (z.z1 - z.z0 - pad * 2)]; };
  const floorDec = (x, z, size, cell, rot = 0, atl = DEC) => atl.quad(new Xf().t(x, 0.006, z).ry(rot).rx(-Math.PI / 2).s(size, size, 1), cell, false);

  // ---- 店の壁（外周・エリアの境目）：上の青い帯と黄色い線・幅木・コンセント・消火器 ----
  for (const fc of faces) {
    if (fc.kind === 'p' || fc.len < 0.8) continue;
    B('box', at(fc, 0, 3.78, 0.01).s(fc.len - 0.02, 0.34, 0.02), HM.blue);
    B('box', at(fc, 0, 3.575, 0.012).s(fc.len - 0.02, 0.05, 0.024), HM.yellow);
    B('box', at(fc, 0, 0.05, 0.008).s(fc.len - 0.02, 0.1, 0.016), HX.base);
    const n = Math.floor(fc.len / 5);
    for (let i = 0; i < n; i++) {
      const a = -fc.len / 2 + (i + 0.5) * (fc.len / n), [x, z] = wp(fc, a, 0.3);
      if (anyNear(x, z)) continue;
      if (i % 3 === 1 && fc.kind === 'o') {   // 消火器と赤い目印
        B('box', at(fc, a, 1.95, 0.008).s(0.3, 0.42, 0.016), HX.red);
        B('box', at(fc, a, 1.95, 0.017).s(0.18, 0.24, 0.004), LX.white);
        B('cyl', at(fc, a, 0.25, 0.11).s(0.17, 0.48, 0.17), HX.red);
        B('cyl', at(fc, a, 0.73, 0.11).s(0.06, 0.08, 0.06), HM.black);
        B('box', at(fc, a, 0.55, 0.02).s(0.08, 0.1, 0.04), HM.black);
      } else { B('box', at(fc, a, 0.3, 0.006).s(0.08, 0.12, 0.012), LX.plateW); B('box', at(fc, a, 0.3, 0.013).s(0.03, 0.06, 0.003), LX.gray); }
    }
  }
  // ---- 展示の部屋の仕切り：絵・飾り棚・時計・鏡（背の高い家具の前はさける）----
  let pi = 0;
  for (const fc of faces) {
    if (fc.kind !== 'p' || fc.len < 1.3) continue;
    const n = Math.max(1, Math.floor(fc.len / 2.3));
    for (let i = 0; i < n; i++) {
      const a = -fc.len / 2 + (i + 0.5) * (fc.len / n), [x, z] = wp(fc, a, 0.35);
      if (tallNear(x, z) || Math.abs(a) > fc.len / 2 - 0.5) continue;
      const kind = (pi++) % 5;
      if (kind === 0 || kind === 3) {   // 額の絵
        B('box', at(fc, a, 1.65, 0.02).s(0.78, 0.96, 0.04), (pi & 2) ? HM.oak : HM.black);
        ART.quad(at(fc, a, 1.65, 0.042).s(0.66, 0.84, 1), [3, 4, 0, 5, 4, 3, 1, 2][pi % 8], false);   // 色の多い絵を多めに
      } else if (kind === 1) {   // 飾り棚と小物
        B('box', at(fc, a, 1.45, 0.11).s(0.9, 0.03, 0.22), (pi & 1) ? HM.white : HM.oak);
        B('cyl', at(fc, a - 0.28, 1.465, 0.11).s(0.11, 0.22, 0.11), G[pi % G.length]);
        for (let j = 0; j < 4; j++) B('box', at(fc, a - 0.05 + j * 0.045, 1.465 + 0.09, 0.1).rz(j === 3 ? -0.25 : 0).s(0.035, 0.18, 0.15), G[(pi + j) % G.length]);
        B('cyl', at(fc, a + 0.3, 1.465, 0.11).s(0.12, 0.09, 0.12), HM.white);
        B('sphere', at(fc, a + 0.3, 1.6, 0.11).s(0.2, 0.16, 0.2), HX.stem);
      } else if (kind === 2) {   // 時計
        B('cyl', at(fc, a, 2.0, 0).rx(Math.PI / 2).s(0.38, 0.04, 0.38), HM.black);
        B('cyl', at(fc, a, 2.0, 0.002).rx(Math.PI / 2).s(0.33, 0.042, 0.33), HM.white);
        B('box', at(fc, a, 2.05, 0.045).s(0.012, 0.11, 0.004), HM.black);
        B('box', at(fc, a + 0.04, 2.0, 0.046).rz(1.1).s(0.01, 0.13, 0.004), HM.black);
      } else {   // 鏡
        B('box', at(fc, a, 1.4, 0.02).s(0.62, 1.42, 0.04), HM.oak);
        B('box', at(fc, a, 1.4, 0.04).s(0.52, 1.32, 0.006), HX.mirror);
      }
    }
  }
  // ---- 天井：赤いスプリンクラーの管と頭 ----
  for (const [k, z] of Object.entries(ZONES)) {
    for (const v of [z.z0 + (z.z1 - z.z0) * 0.3, z.z0 + (z.z1 - z.z0) * 0.72]) {
      B('cyl', new Xf().t(z.x0 + 0.3, 4.02, v).rz(-Math.PI / 2).s(0.07, z.x1 - z.x0 - 0.6, 0.07), HX.red);
      for (let x = z.x0 + 1.2; x < z.x1 - 0.5; x += 3) { B('cyl', new Xf().t(x, 3.86, v).s(0.025, 0.16, 0.025), HX.red); B('cyl', new Xf().t(x, 3.85, v).s(0.07, 0.015, 0.07), LX.steel); }
      for (let x = z.x0 + 0.8; x < z.x1 - 0.5; x += 2.8) B('box', new Xf().t(x, 4.17, v).s(0.02, 0.26, 0.02), LX.steel);
    }
  }
  // ---- 家具の上の小物（どれも家具の大きさの中）----
  for (const b of BOXES) {
    const k = b.kind, f = homeFrame(b), [L, D] = homeDims(b), h = b.h || 0, r = hrand(b.x, b.z);
    if (k === 'ctable') {
      B('box', f.clone().t(-0.06, h + 0.006, -0.18).ry(0.2).s(0.22, 0.012, 0.3), G[1]);
      B('box', f.clone().t(-0.04, h + 0.018, -0.2).ry(-0.1).s(0.21, 0.012, 0.29), G[2]);
      B('cyl', f.clone().t(0.1, h, 0.28).s(0.08, 0.09, 0.08), HM.white);
      B('cyl', f.clone().t(0, h, 0.05).s(0.24, 0.06, 0.24), HM.white);
      for (let i = 0; i < 3; i++) B('sphere', f.clone().t(Math.cos(i * 2.1) * 0.05, h + 0.08, 0.05 + Math.sin(i * 2.1) * 0.05).s(0.075), HX.fruit[i]);
    } else if (k === 'dtable') {
      for (const sz of [-1, 1]) {
        B('cyl', new Xf().t(b.x - b.w / 2 + 0.22, h, b.z + sz * 0.28).s(0.24, 0.015, 0.24), HM.white);
        B('cyl', new Xf().t(b.x - b.w / 2 + 0.38, h, b.z + sz * 0.42).s(0.065, 0.11, 0.065), HX.glassy);
        B('box', new Xf().t(b.x - b.w / 2 + 0.22, h + 0.004, b.z + sz * 0.28 + 0.17).s(0.02, 0.006, 0.17), LX.steel);
      }
      B('cyl', new Xf().t(b.x + 0.05, h, b.z).s(0.11, 0.24, 0.11), HM.white);
      for (let i = 0; i < 4; i++) {
        const a = i * 1.6 + r * 3, ox = Math.cos(a) * 0.05, oz = Math.sin(a) * 0.05;
        B('cyl', new Xf().t(b.x + 0.05 + ox * 0.5, h + 0.22, b.z + oz * 0.5).rz(ox * 3).rx(oz * 3).s(0.008, 0.16, 0.008), HX.stem);
        B('sphere', new Xf().t(b.x + 0.05 + ox * 1.4, h + 0.38, b.z + oz * 1.4).s(0.07), HX.flower[i % 3]);
      }
    } else if (k === 'hbed') {
      const throwMat = F[((b.tint || 0) + 2) % F.length];
      B('box', new Xf().t(b.x, 0.535, b.z + b.d / 2 - 0.32).s(b.w + 0.04, 0.03, 0.42), throwMat);
      B('box', new Xf().t(b.x, 0.47, b.z + b.d / 2 + 0.005).s(b.w + 0.04, 0.16, 0.03), throwMat);
      for (const sx of [-0.24, 0.24]) B('box', new Xf().t(b.x + sx, 0.66, b.z - b.d / 2 + 0.52).rx(-0.3).ry(sx).s(0.36, 0.3, 0.1), F[((b.tint || 0) + 4) % F.length]);
      B('box', new Xf().t(b.x + 0.35, 0.535, b.z + 0.1).ry(0.4).s(0.16, 0.03, 0.22), G[(b.tint || 0) % G.length]);
    } else if (k === 'nstand') {
      B('box', new Xf().t(b.x - 0.13, h + 0.015, b.z + 0.03).ry(0.15).s(0.15, 0.03, 0.2), G[Math.floor(r * G.length)]);
      B('box', new Xf().t(b.x + 0.15, h + 0.035, b.z + 0.08).s(0.09, 0.07, 0.05), HM.black);
      B('box', new Xf().t(b.x + 0.15, h + 0.035, b.z + 0.106).s(0.07, 0.04, 0.003), HX.screen);
    } else if (k === 'desk') {
      B('box', f.clone().t(0.3, h + 0.01, 0.1).s(0.42, 0.02, 0.14), HM.black);
      B('box', f.clone().t(0.3, h + 0.15, -0.135).s(0.46, 0.26, 0.004), HX.screen);
      B('box', f.clone().t(0.62, h + 0.01, 0.12).s(0.06, 0.02, 0.1), HM.black);
      B('box', f.clone().t(-0.08, h + 0.006, 0.05).ry(-0.15).s(0.22, 0.012, 0.3), G[(Math.round(b.x) & 3) + 1]);
      B('cyl', f.clone().t(-0.3, h, 0.15).s(0.08, 0.1, 0.08), HM.white);
      B('cyl', f.clone().t(-0.52, h, -0.2).s(0.13, 0.02, 0.13), HM.black);
      B('box', f.clone().t(-0.52, h + 0.2, -0.2).rz(0.25).s(0.02, 0.4, 0.02), HM.black);
      B('cone', f.clone().t(-0.44, h + 0.34, -0.2).rz(2.6).s(0.14, 0.14, 0.14), HM.black);
    } else if (k === 'kcounter') {
      B('box', f.clone().t(0, 0.935, 0.05).s(0.42, 0.025, 0.28), HM.birch);
      B('cyl', f.clone().t(L / 4 - 0.12, 0.925, 0).s(0.16, 0.2, 0.16), HM.steel);
      B('box', f.clone().t(L / 4 - 0.12, 1.14, 0).s(0.12, 0.03, 0.03), HM.black);
      B('cone', f.clone().t(L / 4 - 0.04, 1.03, 0).rz(-1.2).s(0.05, 0.1, 0.05), HM.steel);
      for (let i = 0; i < 3; i++) B('cyl', f.clone().t(-L / 2 + 0.3, 0.92 + i * 0.045, 0).s(0.22 - i * 0.03, 0.045, 0.22 - i * 0.03), i % 2 ? HM.white : HM.blue);
      B('cyl', f.clone().t(L / 2 - 0.22, 0.92, -0.12).s(0.12, 0.11, 0.12), HM.white);
      B('sphere', f.clone().t(L / 2 - 0.22, 1.1, -0.12).s(0.18, 0.16, 0.18), HX.stem);
      B('box', f.clone().t(0, 1.3, -D / 2 + 0.06).s(0.9, 0.015, 0.015), HM.steel);
      for (let i = 0; i < 4; i++) B('box', f.clone().t(-0.3 + i * 0.2, 1.2, -D / 2 + 0.065).s(0.03, 0.2, 0.01), i % 2 ? HM.black : HM.steel);
    } else if (k === 'dset') {
      const top = 0.76;
      if (b.food) {
        for (const sx of [-0.3, 0.3]) {
          B('box', new Xf().t(b.x + sx, top + 0.003, b.z + 0.12).s(0.46, 0.008, 0.34), HM.cardboard2);
          B('cyl', new Xf().t(b.x + sx + 0.17, top, b.z + 0.24).s(0.065, 0.11, 0.065), HX.glassy);
          for (const o of [-0.16, -0.19]) B('box', new Xf().t(b.x + sx + o, top + 0.01, b.z + 0.12).s(0.015, 0.006, 0.18), LX.steel);
          B('box', new Xf().t(b.x + sx + 0.15, top + 0.012, b.z + 0.04).s(0.08, 0.01, 0.08), LX.white);
        }
        B('box', new Xf().t(b.x, top + 0.05, b.z - 0.2).s(0.1, 0.1, 0.06), LX.steel);
        for (const o of [-0.08, 0.08]) B('cyl', new Xf().t(b.x + o, top, b.z - 0.08).s(0.035, 0.08, 0.035), o < 0 ? HM.white : HM.black);
      } else {
        for (const sz of [-1, 1]) for (const sx of [-0.3, 0.3]) {
          B('box', new Xf().t(b.x + sx, top + 0.003, b.z + sz * 0.22).s(0.34, 0.006, 0.26), F[(Math.round(b.x) & 3)]);
          B('cyl', new Xf().t(b.x + sx, top + 0.006, b.z + sz * 0.22).s(0.22, 0.012, 0.22), HM.white);
        }
        B('cyl', new Xf().t(b.x, top, b.z).s(0.09, 0.2, 0.09), HX.glassy);
        for (let i = 0; i < 3; i++) B('sphere', new Xf().t(b.x + Math.cos(i * 2.1) * 0.04, top + 0.3, b.z + Math.sin(i * 2.1) * 0.04).s(0.065), HX.flower[(i + 1) % 3]);
      }
    } else if (k === 'checkout' || k === 'cashier') {
      const along = b.w > b.d, len = along ? b.w : b.d, g = new Xf().t(b.x, 0, b.z).ry(along ? 0 : Math.PI / 2);
      if (k === 'checkout') {
        for (const xe of [0.3 - (len - 1.0) / 2, 0.3 + (len - 1.0) / 2]) B('cyl', g.clone().t(xe, h + 0.02, -0.25).rx(Math.PI / 2).s(0.05, 0.5, 0.05), HM.steel);
        for (let i = 0; i < 6; i++) B('box', g.clone().t(0.3 - (len - 1.0) / 2 + 0.2 + i * ((len - 1.4) / 5), h + 0.032, 0).s(0.012, 0.004, 0.48), LX.gray);
        B('box', g.clone().t(0.6, h + 0.06, 0.05).s(0.04, 0.05, 0.42), LX.gray);
        B('box', g.clone().t(-len / 2 + 0.72, h + 0.008, 0).s(0.32, 0.01, 0.3), HX.screen);
        B('box', g.clone().t(-len / 2 + 0.3, h + 0.25, -0.125).s(0.28, 0.2, 0.004), HX.screen);
        for (const s of [-1, 1]) B('box', g.clone().t(len / 2 - 0.3, h + 0.12, s * 0.32).s(0.02, 0.24, 0.02), HM.steel);
        B('box', g.clone().t(len / 2 - 0.3, h + 0.24, 0).s(0.02, 0.02, 0.66), HM.steel);
      }
      B('box', g.clone().t(-len / 2 + 0.62, h + 0.03, 0.3).s(0.04, 0.06, 0.04), HM.black);
      B('box', g.clone().t(-len / 2 + 0.62, h + 0.11, 0.3).rx(-0.4).s(0.09, 0.15, 0.04), HM.black);
      B('box', g.clone().t(-len / 2 + 0.62, h + 0.13, 0.322).rx(-0.4).s(0.07, 0.05, 0.004), HX.screen);
    } else if (k === 'rack') {
      const g = new Xf().t(b.x, 0, b.z).ry(Math.PI / 2), len = b.d, th = b.w, n = Math.round(len / 2.5);
      for (const y of [1.3, 2.5]) for (const sz of [-1, 1]) for (let i = 0; i < n * 2; i++) {
        const x = -len / 2 + (i + 0.5) * (len / (n * 2));
        B('box', g.clone().t(x, y, sz * (th / 2 - 0.005)).s(0.2, 0.07, 0.008), HM.label);
        B('box', g.clone().t(x - 0.03, y - 0.008, sz * (th / 2 - 0.0005)).s(0.1, 0.025, 0.002), HM.black);
      }
    }
  }
  // ---- 床のよごれ：倉庫のタイヤのあと・レジのこすれ・レストランのこぼれ ----
  for (let i = 0; i < 7; i++) { const [x, z] = inZone('ware', 1); floorDec(x, z, 2.4 + rnd(), DC.tire, rnd() * 6); }
  for (let i = 0; i < 6; i++) { const [x, z] = inZone('ware', 1); floorDec(x, z, 1.2 + rnd(), DC.scuff, rnd() * 6); }
  for (let i = 0; i < 8; i++) { const [x, z] = inZone('exit', 1); floorDec(x, z, 1.2 + rnd(), DC.scuff, rnd() * 6); }
  for (let i = 0; i < 4; i++) { const [x, z] = inZone('food', 1.5); if (i % 2) floorDec(x, z, 0.8 + rnd() * 0.5, DC.puddle, rnd() * 6, WET); else floorDec(x, z, 0.7, DC.dirt, rnd() * 6); }
  ART.flush(custom, 'hx_arts');
  DEC.flush(customD, 'hx_decals'); WET.flush(customD, 'hx_wet');
}
// ============================================================
// 草原（屋外のマップ）：丘・鐘楼・丘の上の家・外周のコンクリートの壁と鉄の門
// 地面は丘の高さ（groundY）。人も物もその上に立つ
// ============================================================
const MM = (() => {
  const m = (c, s = 0.2, h = 20, extra = {}) => ({ c, s, h, ...extra });
  return {
    grass: useTex({ c: [1, 1, 1], s: 0.06, h: 8, tm: 2, ts: [1 / 6, 1 / 6], ns: 1 }, 'm_grass'),
    asphalt: useTex({ c: [1, 1, 1], s: 0.18, h: 20, tm: 2, ts: [1 / 4, 1 / 4], ns: 1 }, 'm_asphalt'),
    gravel: useTex({ c: [1, 1, 1], s: 0.05, h: 8, tm: 2, ts: [1 / 2.5, 1 / 2.5], ns: 1 }, 'm_gravel'),
    paver: useTex({ c: [1, 1, 1], s: 0.25, h: 28, tm: 2, ts: [1 / 4, 1 / 4], ns: 1 }, 'm_paver'),
    plank: useTex({ c: [1, 1, 1], s: 0.35, h: 40, r: 0.12, tm: 2, ts: [1 / 2, 1 / 2] }, 'm_plank'),
    deck: useTex({ c: [0.86, 0.8, 0.72], s: 0.2, h: 20, tm: 2, ts: [1 / 2, 1 / 2] }, 'm_plank'),
    wallpaper: useTex({ c: [1, 1, 1], s: 0.06, h: 10, tm: 3, ts: [1, 1 / 2.9] }, 'm_wallpaper'),
    concrete: useTex({ c: [1, 1, 1], s: 0.05, h: 10, tm: 3, ts: [1 / 6, 1 / 8] }, 'm_concrete'),
    brick: useTex({ c: [1, 1, 1], s: 0.08, h: 12, tm: 3, ts: [1 / 2, 1 / 2] }, 'm_brick'),
    sky: useTex({ c: [1, 1, 1], u: 1, ns: 1 }, 'm_sky'),
    signs: useTex({ c: [1, 1, 1], s: 0.3, h: 30, ns: 1 }, 'm_signs'),
    clock: useTex({ c: [1, 1, 1], s: 0.4, h: 60, r: 0.2, ns: 1 }, 'clock'),
    // 家の下見板の色（うすい緑・クリーム・白・うすい青・うすい黄）と屋根の色・よろい戸の色
    siding: [[0.72, 0.84, 0.7], [0.95, 0.89, 0.74], [0.94, 0.94, 0.92], [0.72, 0.81, 0.9], [0.96, 0.88, 0.62]]
      .map((c) => useTex({ c, s: 0.12, h: 18, tm: 3, ts: [1 / 2, 1 / 1.6] }, 'm_siding')),
    roof: [[0.42, 0.43, 0.46], [0.5, 0.34, 0.27], [0.3, 0.42, 0.34], [0.27, 0.27, 0.3], [0.58, 0.3, 0.24]]
      .map((c) => useTex({ c, s: 0.15, h: 16, tm: 4, ts: [1 / 1.5, 1 / 1.5] }, 'm_shingle')),
    shutter: [m([0.2, 0.32, 0.26], 0.4, 40), m([0.32, 0.22, 0.16], 0.4, 40), m([0.18, 0.26, 0.4], 0.4, 40), m([0.5, 0.18, 0.16], 0.4, 40), m([0.24, 0.3, 0.22], 0.4, 40)],
    trim: m([0.93, 0.93, 0.9], 0.3, 30),
    trimGrey: m([0.7, 0.71, 0.7], 0.3, 30),
    ceil: m([0.9, 0.89, 0.86], 0.05, 8, { e: [0.36, 0.35, 0.32] }),   // 天井は下からの光が弱いので少し明るく
    glass: m([0.07, 0.09, 0.11], 1.4, 140, { r: 0.85 }),
    glassIn: m([0.55, 0.65, 0.7], 0.8, 80, { r: 0.3, e: [0.2, 0.24, 0.26] }),
    wood: m([0.55, 0.4, 0.26], 0.25, 24),
    woodDark: m([0.33, 0.23, 0.15], 0.25, 24),
    woodGrey: m([0.58, 0.54, 0.48], 0.12, 14),
    pole: m([0.34, 0.27, 0.2], 0.1, 12, { b: 0.3 }),
    iron: m([0.1, 0.1, 0.11], 0.6, 50, { r: 0.2 }),
    rust: m([0.38, 0.22, 0.13], 0.3, 20),
    stone: m([0.7, 0.67, 0.61], 0.15, 16),
    stoneDark: m([0.5, 0.48, 0.45], 0.12, 14),
    bronze: m([0.45, 0.33, 0.18], 1.0, 70, { r: 0.4 }),
    patina: m([0.38, 0.55, 0.48], 0.4, 30, { r: 0.15 }),
    copper: m([0.4, 0.58, 0.5], 0.35, 30, { r: 0.12 }),
    yellow: m([0.95, 0.74, 0.1], 0.5, 40, { r: 0.1 }),
    green: m([0.13, 0.27, 0.19], 0.6, 50, { r: 0.2 }),
    galv: m([0.6, 0.62, 0.63], 0.8, 60, { r: 0.3 }),
    insul: m([0.72, 0.76, 0.78], 1.0, 80, { r: 0.35 }),
    wire: m([0.05, 0.05, 0.05], 0.3, 20),
    black: m([0.07, 0.07, 0.08], 0.5, 40, { r: 0.15 }),
    red: m([0.72, 0.12, 0.1], 0.6, 50, { r: 0.2 }),
    white: m([0.92, 0.92, 0.9], 0.3, 30),
    carPaint: m([0.45, 0.1, 0.08], 0.6, 60, { r: 0.12 }),
    dirt: m([0.36, 0.28, 0.19], 0.05, 8, { b: 0.4 }),
    bark: m([0.3, 0.23, 0.17], 0.08, 10, { b: 0.5 }),
    leaf: [m([0.2, 0.37, 0.14], 0.15, 12, { b: 0.6 }), m([0.27, 0.45, 0.17], 0.15, 12, { b: 0.6 }), m([0.15, 0.29, 0.11], 0.15, 12, { b: 0.6 })],
    blade: [m([0.33, 0.48, 0.18], 0.08, 10, { ns: 1 }), m([0.43, 0.55, 0.22], 0.08, 10, { ns: 1 }), m([0.6, 0.6, 0.3], 0.08, 10, { ns: 1 })],
    flower: [m([0.95, 0.95, 0.9], 0.1, 10, { ns: 1 }), m([0.96, 0.8, 0.2], 0.1, 10, { ns: 1 }), m([0.62, 0.48, 0.82], 0.1, 10, { ns: 1 })],
    lineY: m([0.95, 0.74, 0.12], 0.3, 30, { ns: 1 }),
    lineW: m([0.9, 0.9, 0.88], 0.3, 30, { ns: 1 }),
    curb: m([0.62, 0.6, 0.56], 0.1, 12, { ns: 1 }),
    shoulder: m([0.42, 0.36, 0.27], 0.04, 6, { ns: 1 }),
    lampOff: m([0.95, 0.93, 0.85], 1.0, 80, { e: [0.25, 0.23, 0.18] }),
    porch: m([1, 0.93, 0.75], 0.6, 60, { e: [0.55, 0.48, 0.32] }),
    awning: [m([0.86, 0.2, 0.16], 0.15, 12), m([0.16, 0.5, 0.3], 0.15, 12), m([0.94, 0.94, 0.9], 0.15, 12)],
    truck: m([0.9, 0.9, 0.86], 0.8, 70, { r: 0.3 }),
    truckTeal: m([0.12, 0.52, 0.48], 0.8, 70, { r: 0.3 }),
  };
})();
// 空のドーム（カメラといっしょに動く。いちばん先に、奥行きを書かずに描く）
let SKY_MESH = false;
function drawSky(cam) {
  if (!SKY_MESH) {
    const g = newGeo(), NL = 40, NA = 12;
    const P = (i, j) => { const az = (i / NL) * Math.PI * 2, el = -0.35 + (j / NA) * (Math.PI / 2 + 0.35); return [Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az), i / NL, Math.max(0, Math.sin(Math.max(0, el)) ** 0.8)]; };
    for (let i = 0; i < NL; i++) for (let j = 0; j < NA; j++) {
      const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1);
      const n = (p) => [-p[0], -p[1], -p[2]];
      quadPush(g, a.slice(0, 3), b.slice(0, 3), c.slice(0, 3), d.slice(0, 3), n(a), n(b), n(c), n(d), [a[3], a[4]], [b[3], b[4]], [c[3], c[4]], [d[3], d[4]]);
    }
    R.addMesh('meadow:sky', g); SKY_MESH = true;
  }
  if (!MM.sky.tex) return;
  R.blend(true);
  R.draw('meadow:sky', new Xf().t(cam.pos[0], cam.pos[1] - 2, cam.pos[2]).s(70, 70, 70).m, MM.sky);
  R.blend(false);
}
// 鐘楼の時計の針（4面）
function drawTowerClock() {
  const d = new Date();
  const h = ((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, m = d.getMinutes() / 60 * Math.PI * 2;
  for (let k = 0; k < 4; k++) {
    const base = () => new Xf().t(0, 7.75, 0).ry(k * Math.PI / 2).t(0, 0, 2.36);
    R.draw('box', base().rz(-h).t(0, 0.2, 0).s(0.07, 0.42, 0.02).m, MM.black);
    R.draw('box', base().rz(-m).t(0, 0.3, 0).s(0.05, 0.62, 0.02).m, MM.black);
  }
}
// 草原の道を細かい点の列にする（曲がった所はなめらかに）
function meadowRoadPts(rd) {
  const P = rd.pts, out = [];
  const n = rd.loop ? P.length - 1 : P.length - 1;
  for (let i = 0; i < n; i++) {
    const p0 = P[rd.loop ? (i - 1 + n) % n : Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[rd.loop ? (i + 2) % n : Math.min(P.length - 1, i + 2)];
    const segs = Math.max(1, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 0.8));
    for (let k = 0; k < segs; k++) {
      const t = k / segs, t2 = t * t, t3 = t2 * t;
      const cr = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([cr(p0[0], p1[0], p2[0], p3[0]), cr(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push(rd.loop ? out[0].slice() : P[P.length - 1].slice());
  return out;
}
function buildMeadowScene() {
  const id = 'meadow';
  useMap(id);
  const draws = [];
  const add = (mesh, xf, mat) => draws.push([mesh, xf.m, mat]);
  const decals = draws.decals = [];
  const custom = (name, g, mat) => { name = id + ':' + name; if (R) R.addMesh(name, g); add(name, new Xf(), mat); };
  const customD = (name, g, mat) => { name = id + ':' + name; if (R) R.addMesh(name, g); decals.push([name, new Xf().m, mat]); };
  const G = groundY;
  let sd = 9091;
  const rnd = () => { sd = (sd * 16807) % 2147483647; return (sd - 1) / 2147483646; };
  // 小さな形は素材ごとにまとめる（B）。絵のある箱は TB に（座標で絵を貼る素材）。自分で作る形は GEO
  const bat = makeBatcher(), TB = makeBatcher();
  const B = (mesh, xf, mat) => { if (bat.ok(mat)) { if (mesh === 'box') return bat.box(xf, mat); if (TMPL[mesh]) return bat.geo(mesh, xf, mat); } add(mesh, xf, mat); };
  const T = (xf, mat) => TB.box(xf, mat);
  const lift = (fn, y) => (mesh, xf, mat) => { xf.m[13] += y; fn(mesh, xf, mat); };
  const geos = new Map();
  const GEO = (mat) => { let g = geos.get(mat); if (!g) geos.set(mat, g = newGeo()); return g; };
  const stick = (x0, y0, z0, x1, y1, z1, r, mat) => homeStick(B, x0, y0, z0, x1, y1, z1, r, mat);
  const SG = makeAtlas(MM.signs, 4, 4), DEC = makeAtlas(LX.decal, 4, 4), WET = makeAtlas(LX.wet, 4, 4), ART = makeAtlas(HM.arts, 3, 2);
  const sign = (xf, cell, both = false) => SG.quad(xf, cell, both);
  // 垂れ下がった線（電線）：a から b へ、真ん中が sag だけ下がる
  const wire = (a, b, sag, r = 0.012, mat = MM.wire, n = 8) => {
    let p = a;
    for (let i = 1; i <= n; i++) {
      const t = i / n, q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      stick(p[0], p[1], p[2], q[0], q[1], q[2], r, mat); p = q;
    }
  };

  // ---- 地面：丘の形の網（平らな所は大きな四角でまとめる）と、壁の外の平らな草地 ----
  {
    const g = newGeo(), st = 0.5, x0 = -34, z0 = -24, nx = 136, nz = 96, BLK = 4;
    const H = (i, j) => G(x0 + i * st, z0 + j * st);
    const nrm = (x, z) => { const e = 0.12, dx = (G(x + e, z) - G(x - e, z)) / (2 * e), dz = (G(x, z + e) - G(x, z - e)) / (2 * e), l = Math.hypot(dx, 1, dz); return [-dx / l, 1 / l, -dz / l]; };
    const UP = [0, 1, 0], uv = [0, 0];
    for (let bj = 0; bj < nz; bj += BLK) for (let bi = 0; bi < nx; bi += BLK) {
      let flat = true;
      for (let j = bj; j <= bj + BLK && flat; j++) for (let i = bi; i <= bi + BLK; i++) if (H(i, j) > 1e-4) { flat = false; break; }
      if (flat) {
        const xa = x0 + bi * st, xb = x0 + (bi + BLK) * st, za = z0 + bj * st, zb = z0 + (bj + BLK) * st;
        quadPush(g, [xa, 0, za], [xb, 0, za], [xb, 0, zb], [xa, 0, zb], UP, UP, UP, UP, uv, uv, uv, uv);
        continue;
      }
      for (let j = bj; j < bj + BLK; j++) for (let i = bi; i < bi + BLK; i++) {
        const xa = x0 + i * st, xb = xa + st, za = z0 + j * st, zb = za + st;
        const A = [xa, H(i, j), za], Bv = [xb, H(i + 1, j), za], C = [xb, H(i + 1, j + 1), zb], D = [xa, H(i, j + 1), zb];
        quadPush(g, A, Bv, C, D, nrm(xa, za), nrm(xb, za), nrm(xb, zb), nrm(xa, zb), uv, uv, uv, uv);
      }
    }
    // 壁の外（門のすき間から見える）
    for (const [xa, xb, za, zb] of [[-90, 90, -90, -24], [-90, 90, 24, 90], [-90, -34, -24, 24], [34, 90, -24, 24]]) quadPush(g, [xa, -0.01, za], [xb, -0.01, za], [xb, -0.01, zb], [xa, -0.01, zb], UP, UP, UP, UP, uv, uv, uv, uv);
    custom('ground', g, MM.grass);
  }

  // ---- 道：アスファルト（黄色い2本線・白いふちの線）と砂利の小道。道のはしは土 ----
  const roadPts = [];
  {
    const ribbon = (pts, w, off, dy, mat, keep = () => true) => {
      const g = GEO(mat), UP = [0, 1, 0], uv = [0, 0];
      const side = (i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; return [-dz / l, dx / l]; };
      for (let i = 0; i < pts.length - 1; i++) {
        if (!keep(pts[i]) || !keep(pts[i + 1])) continue;
        const s0 = side(i), s1 = side(i + 1), p0 = pts[i], p1 = pts[i + 1];
        const P = (p, s, o) => { const x = p[0] + s[0] * o, z = p[1] + s[1] * o; return [x, G(x, z) + dy, z]; };
        quadPush(g, P(p0, s0, off - w / 2), P(p1, s1, off - w / 2), P(p1, s1, off + w / 2), P(p0, s0, off + w / 2), UP, UP, UP, UP, uv, uv, uv, uv);
      }
    };
    for (const rd of DECOR.roads) {
      const pts = meadowRoadPts(rd);
      roadPts.push({ pts, w: rd.w, kind: rd.kind });
      ribbon(pts, rd.w + 0.7, 0, 0.018, MM.shoulder);
      ribbon(pts, rd.w, 0, 0.03, rd.kind === 'asphalt' ? MM.asphalt : MM.gravel);
      if (rd.kind !== 'asphalt') continue;
      // 線は、ほかの道と重なる所と横断歩道の所では引かない
      const keep = rd.loop ? (p) => Math.abs(p[0]) > 2.2 && !(Math.abs(p[1]) < 3 && Math.abs(p[0]) > 12.5) : (p) => Math.abs(p[0]) > 17.2;
      for (const o of [-0.09, 0.09]) ribbon(pts, 0.1, o, 0.038, MM.lineY, keep);
      for (const o of [-1, 1]) ribbon(pts, 0.1, o * (rd.w / 2 - 0.2), 0.038, MM.lineW, keep);
    }
    // 横断歩道（環状の道と南北の小道が交わる所）
    for (const sz of [-1, 1]) {
      const zc = sz * 10.5;
      for (let i = -3; i <= 3; i++) B('box', new Xf().t(i * 0.5, G(i * 0.5, zc) + 0.035, zc).s(0.3, 0.012, 3.0), MM.lineW);
    }
  }
  const onRoad = (x, z, pad) => roadPts.some((r) => { for (let i = 0; i < r.pts.length - 1; i += 1) { const a = r.pts[i]; if (Math.abs(a[0] - x) < r.w / 2 + pad + 0.8 && Math.abs(a[1] - z) < r.w / 2 + pad + 0.8 && Math.hypot(a[0] - x, a[1] - z) < r.w / 2 + pad) return true; } return false; });

  // ---- 鐘楼の広場：石の敷石（だ円）とふちの石 ----
  const PLZ = { rx: 9.0, rz: 8.1 };
  {
    const g = GEO(MM.paver), e = GEO(MM.curb), UP = [0, 1, 0], uv = [0, 0], N = 72;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
      const P = (a, k) => { const x = Math.cos(a) * PLZ.rx * k, z = Math.sin(a) * PLZ.rz * k; return [x, G(x, z) + 0.026, z]; };
      triPush(g, [0, 0.026, 0], P(a0, 1), P(a1, 1), UP, UP, UP, uv, uv, uv);
      const Q = (a, k, dy) => { const p = P(a, k); p[1] += dy; return p; };
      quadPush(e, Q(a0, 1, 0.004), Q(a1, 1, 0.004), Q(a1, 1.045, 0.004), Q(a0, 1.045, 0.004), UP, UP, UP, UP, uv, uv, uv, uv);
    }
  }

  // ---- 鐘楼 ----
  {
    const BT = 4.4, h0 = 0.45, h1 = 9.2, h2 = 12.5;
    T(new Xf().t(0, h0 / 2 - 0.2, 0).s(5.2, h0 + 0.4, 5.2), MM.stone);
    B('box', new Xf().t(0, h0 + 0.02, 0).s(4.7, 0.06, 4.7), MM.stoneDark);
    T(new Xf().t(0, (h0 + h1) / 2, 0).s(BT, h1 - h0, BT), MM.brick);
    // 角の石（交互に長い・短い）と帯の石
    for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) for (let i = 0; i < 26; i++) {
      const y = h0 + 0.17 + i * 0.335, long = i % 2 === 0;
      B('box', new Xf().t(sx * (BT / 2 - (long ? 0.2 : 0.14) + 0.02), y, sz * (BT / 2 - (long ? 0.14 : 0.2) + 0.02)).s(long ? 0.44 : 0.32, 0.3, long ? 0.32 : 0.44), MM.stone);
    }
    for (const y of [3.4, 6.55]) B('box', new Xf().t(0, y, 0).s(BT + 0.14, 0.2, BT + 0.14), MM.stone);
    B('box', new Xf().t(0, h1 + 0.05, 0).s(BT + 0.3, 0.3, BT + 0.3), MM.stone);
    for (let k = 0; k < 4; k++) {
      const f = new Xf().ry(k * Math.PI / 2);   // ローカル +z の面
      const at = (x, y, z) => f.clone().t(x, y, z);
      // 細長い窓（上が半円）
      B('box', at(0, 5.0, BT / 2 + 0.005).s(0.62, 1.3, 0.02), MM.glass);
      for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8; B('box', at(Math.cos(a) * 0.38, 5.65 + Math.sin(a) * 0.38, BT / 2 + 0.03).rz(a).s(0.12, 0.2, 0.06), MM.stone); }
      B('box', at(0, 4.3, BT / 2 + 0.05).s(0.9, 0.08, 0.12), MM.stone);
      // 時計（石の輪と文字盤）
      add('cyl', at(0, 7.75, BT / 2).rx(Math.PI / 2).s(1.95, 0.12, 1.95), MM.stone);
      add('quad', at(0, 7.75, BT / 2 + 0.125).s(1.62, 1.62, 1), MM.clock);
      B('cyl', at(0, 7.75, BT / 2 + 0.13).rx(Math.PI / 2).s(0.12, 0.03, 0.12), MM.black);
      // 鐘のある階：角の柱と、そのあいだのアーチ・手すり
      for (const sx of [-1, 1]) T(at(sx * (BT / 2 - 0.5), (h1 + h2) / 2, BT / 2 - 0.5).s(1.0, h2 - h1, 1.0), MM.brick);
      T(at(0, h2 - 0.35, BT / 2 - 0.3).s(BT - 2, 0.7, 0.6), MM.brick);
      for (let i = 0; i <= 10; i++) { const a = Math.PI * i / 10; B('box', at(Math.cos(a) * 1.15, h2 - 1.4 + Math.sin(a) * 0.75, BT / 2 - 0.02).rz(a).s(0.16, 0.25, 0.14), MM.stone); }
      B('box', at(0, h1 + 0.95, BT / 2 - 0.25).s(BT - 2, 0.1, 0.22), MM.stone);
      for (let i = 0; i < 7; i++) B('cyl', at(-1.05 + i * 0.35, h1 + 0.2, BT / 2 - 0.25).s(0.11, 0.72, 0.11), MM.stone);
    }
    // 鐘（はり・ゆれる鐘・中の舌）
    B('box', new Xf().t(0, h2 - 0.75, 0).s(3.2, 0.24, 0.24), MM.woodDark);
    for (const sx of [-1, 1]) B('box', new Xf().t(sx * 1.4, h1 + 1.2, 0).s(0.2, 2.3, 0.2), MM.woodDark);
    B('sphere', new Xf().t(0, h2 - 1.05, 0).s(0.78, 0.5, 0.78), MM.bronze);
    B('limb2', new Xf().t(0, h2 - 1.05, 0).s(1.3, -1.1, 1.3), MM.bronze);
    B('cyl', new Xf().t(0, h2 - 2.2, 0).s(1.38, 0.1, 1.38), MM.bronze);
    B('sphere', new Xf().t(0, h2 - 2.05, 0).s(0.22), MM.iron);
    B('box', new Xf().t(0, h1 + 0.05, 0).s(BT - 0.4, 0.1, BT - 0.4), MM.woodDark);
    // 軒と、緑青の四角すいの屋根・てっぺんの風見
    B('box', new Xf().t(0, h2 + 0.12, 0).s(BT + 0.5, 0.25, BT + 0.5), MM.stone);
    B('box', new Xf().t(0, h2 + 0.3, 0).s(BT + 0.3, 0.12, BT + 0.3), MM.stone);
    {
      const g = GEO(MM.copper), y0 = h2 + 0.36, top = 16.8, r = BT / 2 + 0.35, uv = [0, 0];
      const cs = [[-r, -r], [r, -r], [r, r], [-r, r]];
      for (let i = 0; i < 4; i++) {
        const a = cs[i], b = cs[(i + 1) % 4], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, l = Math.hypot(mx, mz), k = (top - y0) / r;
        const n = [mx / l, 1 / k, mz / l], nl = Math.hypot(...n); const nn = n.map((v) => v / nl);
        triPush(g, [a[0], y0, a[1]], [b[0], y0, b[1]], [0, top, 0], nn, nn, nn, uv, uv, uv);
      }
    }
    B('sphere', new Xf().t(0, 16.9, 0).s(0.3), MM.bronze);
    stick(0, 16.8, 0, 0, 18.1, 0, 0.03, MM.iron);
    B('box', new Xf().t(0, 17.6, 0).s(1.0, 0.03, 0.03), MM.iron); B('box', new Xf().t(0, 17.6, 0).s(0.03, 0.03, 1.0), MM.iron);
    B('box', new Xf().t(0, 17.95, 0).ry(0.6).s(0.9, 0.18, 0.02), MM.iron);
    // 南の扉・石段・銘板
    B('box', new Xf().t(0, 1.35, BT / 2 + 0.01).s(1.7, 2.7, 0.06), MM.stone);
    B('box', new Xf().t(0, 1.25, BT / 2 + 0.04).s(1.4, 2.4, 0.04), MM.woodDark);
    for (const sx of [-0.35, 0.35]) for (const y of [0.7, 1.75]) B('box', new Xf().t(sx, y, BT / 2 + 0.065).s(0.5, 0.8, 0.02), MM.wood);
    for (const sx of [-0.12, 0.12]) B('sphere', new Xf().t(sx, 1.25, BT / 2 + 0.09).s(0.06), MM.iron);
    for (let i = 0; i <= 8; i++) { const a = Math.PI * i / 8; B('box', new Xf().t(Math.cos(a) * 0.85, 2.7 + Math.sin(a) * 0.55, BT / 2 + 0.05).rz(a).s(0.14, 0.26, 0.1), MM.stone); }
    B('box', new Xf().t(0, 0.04, BT / 2 + 0.2).s(2.0, 0.08, 0.4), MM.stone);
    sign(new Xf().t(0, 3.45, BT / 2 + 0.03).s(1.3, 0.65, 1), 3, false);
  }

  // ---- 丘の上の家 ----
  for (const h of DECOR.houses) {
    const sid = MM.siding[h.color % 5], roof = MM.roof[h.color % 5], shut = MM.shutter[h.color % 5];
    const y0 = h.y, x0 = h.x - h.w / 2, x1 = h.x + h.w / 2, z0 = h.z - h.d / 2, z1 = h.z + h.d / 2, top = h.wallTop;
    // 土台・床・天井
    B('box', new Xf().t(h.x, y0 - 0.6, h.z).s(h.w + 0.16, 1.26, h.d + 0.16), MM.stoneDark);
    T(new Xf().t(h.x, y0 + 0.02, h.z).s(h.w - 0.2, 0.045, h.d - 0.2), MM.plank);
    B('box', new Xf().t(h.x, y0 + 2.78, h.z).s(h.w - 0.1, 0.06, h.d - 0.1), MM.ceil);
    B('cyl', new Xf().t(h.x, y0 + 2.62, h.z).s(0.36, 0.14, 0.36), MM.glassIn);
    B('cyl', new Xf().t(h.x, y0 + 2.74, h.z).s(0.12, 0.04, 0.12), MM.trimGrey);
    // ラグ
    B('box', new Xf().t(h.x + (h.w > h.d ? -0.6 : 0), y0 + 0.05, h.z + (h.w > h.d ? 0 : -0.5)).s(Math.min(2.6, h.w - 2), 0.012, Math.min(1.8, h.d - 2)), HM.rug[h.color % HM.rug.length]);
    // 4つの辺：扉のすき間・窓
    const sides = [
      { s: 'N', fx: 0, fz: -1, a: x0, b: x1, at: z0, len: h.w, c: h.x },
      { s: 'S', fx: 0, fz: 1, a: x0, b: x1, at: z1, len: h.w, c: h.x },
      { s: 'W', fx: -1, fz: 0, a: z0, b: z1, at: x0, len: h.d, c: h.z },
      { s: 'E', fx: 1, fz: 0, a: z0, b: z1, at: x1, len: h.d, c: h.z },
    ];
    for (const sd0 of sides) {
      const alongX = sd0.fz !== 0;
      // 外向きの枠：ローカル x が辺にそう向き、+z が外
      const yaw = Math.atan2(sd0.fx, sd0.fz);
      const F = (u, y, out) => { const x = alongX ? u : sd0.at + sd0.fx * out, z = alongX ? sd0.at + sd0.fz * out : u; return new Xf().t(x, y, z).ry(yaw); };
      const gaps = h.doors.filter((q) => q[0] === sd0.s).map((q) => sd0.c + q[1]);
      // 壁：外は下見板、中は壁紙（当たり判定の壁は厚さ0.2。外側の半分・内側の半分）
      const pts = [sd0.a - 0.1, ...gaps.flatMap((g) => [g - 0.7, g + 0.7]), sd0.b + 0.1];
      for (let i = 0; i < pts.length; i += 2) {
        const u0 = pts[i], u1 = pts[i + 1], len = u1 - u0, mid = (u0 + u1) / 2;
        if (len < 0.05) continue;
        T(F(mid, (y0 + top) / 2 + 0.015, 0.05).s(len, top - y0 - 0.03, 0.1), sid);
        // 中の壁紙は、角の所だけ短くする（直角の壁の中に入らないように）
        const v0 = i === 0 ? u0 + 0.2 : u0, v1 = i + 2 >= pts.length ? u1 - 0.2 : u1;
        if (v1 - v0 > 0.05) {
          T(F((v0 + v1) / 2, y0 + 1.39, -0.05).s(v1 - v0, 2.76, 0.1), MM.wallpaper);
          B('box', F((v0 + v1) / 2, y0 + 0.11, -0.105).s(v1 - v0, 0.14, 0.015), MM.trim);   // 幅木
        }
        B('box', F(mid, y0 + 0.13, 0.105).s(len, 0.2, 0.02), MM.trim);   // 外の下の板
      }
      for (const g of gaps) {
        // 扉の上の壁・枠・しきい・ポーチの屋根・灯り
        T(F(g, (y0 + 2.2 + top) / 2, 0.05).s(1.4, top - y0 - 2.2, 0.1), sid);
        T(F(g, y0 + 2.475, -0.05).s(1.4, 0.55, 0.1), MM.wallpaper);
        for (const o of [-0.74, 0.74]) B('box', F(g + o, y0 + 1.1, 0).s(0.1, 2.2, 0.26), MM.trim);
        B('box', F(g, y0 + 2.24, 0).s(1.6, 0.1, 0.26), MM.trim);
        B('box', F(g, y0 + 0.03, 0).s(1.4, 0.03, 0.24), MM.wood);
        B('box', F(g, y0 + 0.02, 0.55).s(1.0, 0.015, 0.6), MM.dirt);
        B('box', F(g, y0 + 2.62, 0.5).rx(0.32).s(2.0, 0.06, 1.0), roof);
        for (const o of [-0.85, 0.85]) B('box', F(g + o, y0 + 2.42, 0.32).rx(-0.7).s(0.06, 0.5, 0.06), MM.trim);
        B('box', F(g + 0.95, y0 + 1.95, 0.12).s(0.14, 0.22, 0.1), MM.black);
        B('sphere', F(g + 0.95, y0 + 1.95, 0.2).s(0.12, 0.16, 0.12), MM.porch);
        const hn = DECOR.houses.indexOf(h);
        sign(F(g, y0 + 2.45, 0.105).s(0.34, 0.17, 1), 8 + (hn % 5), false);   // 番地（扉の上）
      }
      // 窓：壁の長さに合わせて並べる（扉のすき間・角はさける）
      const solid = [];
      let a = sd0.a + 0.3;
      for (const g of [...gaps].sort((p, q) => p - q)) { if (g - 1.05 - a >= 1.8) solid.push([a, g - 1.05]); a = g + 1.05; }
      if (sd0.b - 0.3 - a >= 1.8) solid.push([a, sd0.b - 0.3]);
      const floors = h.tall ? [y0 + 1.5, y0 + 4.25] : [y0 + 1.5];
      for (const [s0, s1] of solid) {
        const n = Math.max(1, Math.floor((s1 - s0) / 2.1));
        for (let i = 0; i < n; i++) {
          const u = s0 + (s1 - s0) * (i + 0.5) / n;
          for (const wy of floors) {
            const upper = wy > y0 + 3;
            B('box', F(u, wy, 0.105).s(0.86, 1.06, 0.02), MM.glass);
            for (const o of [-0.47, 0.47]) B('box', F(u + o, wy, 0.12).s(0.08, 1.2, 0.05), MM.trim);
            B('box', F(u, wy + 0.57, 0.12).s(1.02, 0.1, 0.06), MM.trim);
            B('box', F(u, wy - 0.57, 0.16).s(1.08, 0.06, 0.14), MM.trim);
            B('box', F(u, wy + 0.04, 0.122).s(0.86, 0.04, 0.02), MM.trim);
            B('box', F(u, wy, 0.122).s(0.04, 1.06, 0.02), MM.trim);
            for (const o of [-0.72, 0.72]) B('box', F(u + o, wy, 0.125).s(0.36, 1.18, 0.03), shut);
            if (upper) continue;
            // 内側：ガラス・枠・カーテン
            B('box', F(u, wy, -0.105).s(0.86, 1.06, 0.02), MM.glassIn);
            B('box', F(u, wy - 0.56, -0.15).s(1.0, 0.05, 0.12), MM.trim);
            B('box', F(u, wy + 0.72, -0.14).s(1.4, 0.03, 0.03), MM.iron);
            for (const o of [-0.55, 0.55]) B('box', F(u + o, wy + 0.05, -0.14).s(0.34, 1.35, 0.05), HM.fabric[(h.color + 2) % HM.fabric.length]);
          }
        }
        // 壁の絵（内側。窓のあいだ）
        if (s1 - s0 > 3.0 && sd0.s !== 'E') ART.quad(F((s0 + s1) / 2, y0 + 1.6, -0.115).ry(Math.PI).s(0.5, 0.62, 1), (h.color + sides.indexOf(sd0)) % 6, false);
      }
      // 外の角の板
      B('box', F(sd0.a - 0.02, (y0 + top) / 2, 0.08).s(0.16, top - y0, 0.08), MM.trim);
      // 屋根の下の帯
      B('box', F(sd0.c, top - 0.12, 0.115).s(sd0.len + 0.24, 0.24, 0.03), MM.trim);
    }
    // 屋根：切妻（棟は長い辺にそう）
    {
      const RX = h.ridgeX, L = RX ? h.w : h.d, S = RX ? h.d : h.w, cx = h.x, cz = h.z, k = 0.5, e = 0.42, rk = 0.32;
      const ridgeY = top + k * S / 2, eaveY = top - k * e;
      // ローカル（u：棟の向き、v：横）→ 世界
      const W = (u, v, y) => (RX ? [cx + u, y, cz + v] : [cx + v, y, cz + u]);
      const g = GEO(roof), sf = GEO(MM.trim), slope = Math.hypot(S / 2 + e, ridgeY - eaveY);
      for (const sv of [-1, 1]) {
        const nn0 = [0, 1, sv * k], nl = Math.hypot(...nn0), nl3 = nn0.map((v) => v / nl), n = RX ? nl3 : [nl3[2], nl3[1], 0];
        const A = W(-L / 2 - rk, sv * (S / 2 + e), eaveY), Bp = W(L / 2 + rk, sv * (S / 2 + e), eaveY), C = W(L / 2 + rk, 0, ridgeY), D = W(-L / 2 - rk, 0, ridgeY);
        quadPush(g, A, Bp, C, D, n, n, n, n, [0, 0], [L + 2 * rk, 0], [L + 2 * rk, slope], [0, slope]);
        const dn = n.map((v) => -v), lo = (p) => [p[0], p[1] - 0.12, p[2]];
        quadPush(sf, lo(A), lo(Bp), lo(C), lo(D), dn, dn, dn, dn, [0, 0], [0, 0], [0, 0], [0, 0]);
        // 鼻かくしの板・雨どい
        const ex = W(0, sv * (S / 2 + e), eaveY - 0.06);
        B('box', new Xf().t(ex[0], ex[1], ex[2]).ry(RX ? 0 : Math.PI / 2).s(L + 2 * rk, 0.16, 0.05), MM.trim);
        const gt = W(0, sv * (S / 2 + e + 0.06), eaveY - 0.12);
        B('box', new Xf().t(gt[0], gt[1], gt[2]).ry(RX ? 0 : Math.PI / 2).s(L + 2 * rk, 0.1, 0.1), MM.trimGrey);
      }
      // 妻（三角の壁）と、はしの板
      for (const su of [-1, 1]) {
        const n = RX ? [su, 0, 0] : [0, 0, su], gs = GEO(sid);
        const P = (v, y) => W(su * (L / 2 + 0.1), v, y);
        triPush(gs, P(-S / 2 - 0.1, top - 0.06), P(S / 2 + 0.1, top - 0.06), P(0, ridgeY + 0.01), n, n, n, [0, 0], [0, 0], [0, 0]);
        for (const sv of [-1, 1]) {
          const a = W(su * (L / 2 + rk), sv * (S / 2 + e) / 2, (eaveY + ridgeY) / 2 - 0.08);
          const ang = Math.atan2(ridgeY - eaveY, S / 2 + e);
          const f = new Xf().t(a[0], a[1], a[2]).ry(RX ? Math.PI / 2 : 0).rz((RX ? sv : -sv) * ang);
          B('box', f.s(slope + 0.05, 0.16, 0.05), MM.trim);
        }
        // 屋根裏の小さな丸窓
        const wv = W(su * (L / 2 + 0.13), 0, top + (ridgeY - top) * 0.42);
        B('cyl', new Xf().t(wv[0], wv[1], wv[2]).ry(RX ? Math.PI / 2 : 0).rx(Math.PI / 2).s(0.46, 0.05, 0.46), MM.trim);
        B('cyl', new Xf().t(wv[0], wv[1], wv[2]).ry(RX ? Math.PI / 2 : 0).rx(Math.PI / 2).s(0.36, 0.06, 0.36), MM.glass);
      }
      const rg = W(0, 0, ridgeY + 0.04);
      B('box', new Xf().t(rg[0], rg[1], rg[2]).ry(RX ? 0 : Math.PI / 2).s(L + 2 * rk + 0.05, 0.1, 0.24), MM.stoneDark);
      // えんとつ（家によって）
      if (h.color % 2 === 0) {
        const c = W(L * 0.28, -S * 0.18, 0);
        T(new Xf().t(c[0], ridgeY - 0.3, c[2]).s(0.6, 1.9, 0.6), MM.brick);
        B('box', new Xf().t(c[0], ridgeY + 0.68, c[2]).s(0.72, 0.1, 0.72), MM.stoneDark);
      }
      // たて樋（角の外）
      const dp = W(L / 2 - 0.15, S / 2 + 0.15, 0);
      B('box', new Xf().t(dp[0], (G(dp[0], dp[2]) + eaveY) / 2, dp[2]).s(0.07, eaveY - G(dp[0], dp[2]), 0.07), MM.trimGrey);
    }
  }

  // ---- 高い柱の上の小屋（空の家） ----
  if (DECOR.stiltHouse) {
    const s = DECOR.stiltHouse, y = s.y;
    for (const b of BOXES) if (b.kind === 'stilt') {
      B('cyl', new Xf().t(b.x, b.y0 - 0.3, b.z).s(b.w, y - b.y0 + 0.3, b.w), MM.pole);
      B('box', new Xf().t(b.x, b.y0 + 0.1, b.z).s(0.45, 0.25, 0.45), MM.stoneDark);
    }
    const st = BOXES.filter((b) => b.kind === 'stilt');
    for (const [i, j] of [[0, 1], [2, 3], [0, 2], [1, 3]]) {
      const a = st[i], b = st[j];
      stick(a.x, y - 2.6, a.z, b.x, y - 0.1, b.z, 0.05, MM.woodDark);
      stick(b.x, y - 2.6, b.z, a.x, y - 0.1, a.z, 0.05, MM.woodDark);
    }
    B('box', new Xf().t(s.x, y + 0.08, s.z).s(s.w + 0.4, 0.16, s.d + 0.4), MM.woodGrey);
    T(new Xf().t(s.x, y + 1.35, s.z - 0.2).s(2.6, 2.4, 2.0), MM.siding[2]);
    B('box', new Xf().t(s.x, y + 2.7, s.z - 0.2).rx(0.18).s(3.0, 0.1, 2.6), MM.rust);
    B('box', new Xf().t(s.x - 0.5, y + 1.15, s.z + 0.81).s(0.8, 1.9, 0.03), MM.woodDark);
    B('box', new Xf().t(s.x + 0.65, y + 1.6, s.z + 0.81).s(0.6, 0.6, 0.03), MM.glass);
    for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) B('box', new Xf().t(s.x + px * (s.w / 2 + 0.12), y + 0.6, s.z + pz * (s.d / 2 + 0.12)).s(0.08, 1.0, 0.08), MM.woodGrey);
    for (const sz of [-1, 1]) B('box', new Xf().t(s.x, y + 1.05, s.z + sz * (s.d / 2 + 0.12)).s(s.w + 0.3, 0.06, 0.06), MM.woodGrey);
    for (const sx of [-1, 1]) B('box', new Xf().t(s.x + sx * (s.w / 2 + 0.12), y + 1.05, s.z).s(0.06, 0.06, s.d + 0.3), MM.woodGrey);
    // はしご（東の柱にそって）
    const lx = s.x + s.w / 2 + 0.32, g0 = G(lx, s.z);
    for (const o of [-0.22, 0.22]) stick(lx, g0, s.z + o, lx - 0.15, y + 1.0, s.z + o, 0.025, MM.galv);
    for (let yy = g0 + 0.3; yy < y + 0.9; yy += 0.32) { const t = (yy - g0) / (y + 1.0 - g0); B('box', new Xf().t(lx - 0.15 * t, yy, s.z).s(0.04, 0.04, 0.44), MM.galv); }
    sign(new Xf().t(lx + 0.03, g0 + 1.7, s.z).ry(Math.PI / 2).s(0.6, 0.3, 1), 7, false);
  }

  // ---- 送電の鉄塔（北東・南東）と電線 ----
  {
    const pyl = BOXES.filter((b) => b.kind === 'pylon');
    const tips = [];
    for (const b of pyl) {
      const y0 = b.y0, lv = [0, 3, 6, 8.6, 10.9, 13.2], wd = (yy) => 1.45 - (1.45 - 0.42) * Math.min(1, yy / 13.2);
      const cn = (yy, sx, sz) => [b.x + sx * wd(yy), y0 + yy, b.z + sz * wd(yy)];
      const C4 = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [sx, sz] of C4) { const a = cn(0, sx, sz), c = cn(13.2, sx, sz); stick(a[0], a[1] - 0.3, a[2], c[0], c[1], c[2], 0.06, MM.galv); }
      for (let i = 0; i < lv.length - 1; i++) {
        for (let k = 0; k < 4; k++) {
          const [ax, az] = C4[k], [bx, bz] = C4[(k + 1) % 4];
          const p = cn(lv[i], ax, az), q = cn(lv[i + 1], bx, bz), r = cn(lv[i], bx, bz), s = cn(lv[i + 1], ax, az);
          stick(p[0], p[1], p[2], q[0], q[1], q[2], 0.03, MM.galv);
          stick(r[0], r[1], r[2], s[0], s[1], s[2], 0.03, MM.galv);
          const u = cn(lv[i + 1], ax, az), v = cn(lv[i + 1], bx, bz);
          stick(u[0], u[1], u[2], v[0], v[1], v[2], 0.035, MM.galv);
        }
      }
      // 頭（細くなっててっぺん）
      for (const [sx, sz] of C4) { const a = cn(13.2, sx, sz); stick(a[0], a[1], a[2], b.x, y0 + 16, b.z, 0.04, MM.galv); }
      // 腕と、がいし（下に垂れる）
      for (const [ay, len] of [[10.9, 3.4], [13.2, 2.6]]) for (const sx of [-1, 1]) {
        const root = wd(ay);
        for (const sz of [-1, 1]) stick(b.x + sx * root, y0 + ay, b.z + sz * root, b.x + sx * len, y0 + ay, b.z, 0.035, MM.galv);
        stick(b.x + sx * root, y0 + ay + 1.0, b.z, b.x + sx * len, y0 + ay, b.z, 0.03, MM.galv);
        for (let i = 0; i < 6; i++) B('cyl', new Xf().t(b.x + sx * (len - 0.1), y0 + ay - 0.15 - i * 0.12, b.z).s(0.2, 0.05, 0.2), MM.insul);
        tips.push({ b, x: b.x + sx * (len - 0.1), y: y0 + ay - 0.85, z: b.z, k: `${ay}:${sx}` });
      }
      B('box', new Xf().t(b.x, y0 + 2.6, b.z - 1.25).s(0.5, 0.35, 0.02), MM.white);
    }
    if (pyl.length === 2) {
      const [a, b] = pyl;
      for (const ta of tips.filter((t) => t.b === a)) {
        const tb = tips.find((t) => t.b === b && t.k === ta.k);
        if (tb) wire([ta.x, ta.y, ta.z], [tb.x, tb.y, tb.z], 2.2, 0.016, MM.wire, 14);
        // 壁の外へ
        wire([ta.x, ta.y, ta.z], [ta.x + 2, ta.y - 1, ta.z - 34], 1.6, 0.016, MM.wire, 10);
        if (tb) wire([tb.x, tb.y, tb.z], [tb.x + 2, tb.y - 1, tb.z + 34], 1.6, 0.016, MM.wire, 10);
      }
    }
  }

  // ---- 電柱（環状）と電線 ----
  {
    const ps = DECOR.poles || [];
    const tops = ps.map(([x, z], i) => {
      const y0 = G(x, z), n = ps.length, p0 = ps[(i - 1 + n) % n], p1 = ps[(i + 1) % n];
      const ang = Math.atan2(p1[0] - p0[0], p1[1] - p0[1]);
      B('cyl', new Xf().t(x, y0 - 0.3, z).s(0.28, 7.7, 0.28), MM.pole);
      const f = new Xf().t(x, y0 + 6.9, z).ry(ang);   // 腕木は電線と直角
      B('box', f.clone().s(2.1, 0.11, 0.11), MM.pole);
      for (const o of [-0.85, 0, 0.85]) { B('cyl', f.clone().t(o, 0.05, 0).s(0.09, 0.18, 0.09), MM.insul); }
      { const m = f.clone().t(0.6, -0.02, 0).m; stick(x, y0 + 6.5, z, m[12], m[13], m[14], 0.025, MM.galv); }
      if (i % 3 === 1) {   // 変圧器
        B('cyl', new Xf().t(x + Math.sin(ang) * 0.32, y0 + 5.2, z + Math.cos(ang) * 0.32).s(0.5, 0.9, 0.5), MM.galv);
        B('cyl', new Xf().t(x + Math.sin(ang) * 0.32, y0 + 6.1, z + Math.cos(ang) * 0.32).s(0.54, 0.06, 0.54), MM.galv);
      }
      B('box', new Xf().t(x, y0 + 2.2, z).ry(ang).t(0, 0, 0.145).s(0.12, 0.2, 0.01), MM.yellow);
      return [-0.85, 0, 0.85].map((o) => { const m = f.clone().t(o, 0.15, 0).m; return [m[12], m[13], m[14]]; });
    });
    for (let i = 0; i < tops.length; i++) {
      const a = tops[i], b = tops[(i + 1) % tops.length];
      for (let k = 0; k < 3; k++) {
        // 並びの向きがずれないように、近い方どうしをつなぐ
        const bk = Math.hypot(a[0][0] - b[0][0], a[0][2] - b[0][2]) < Math.hypot(a[0][0] - b[2][0], a[0][2] - b[2][2]) ? k : 2 - k;
        wire(a[k], b[bk], 0.45, 0.012, MM.wire, 8);
      }
    }
  }

  // ---- 外周のコンクリートの壁と、東西南北の大きな鉄の門 ----
  {
    const WH = 7.2, TH = 0.7, GW = 4.6;   // 門のすき間は ±GW
    const segs = [];
    for (const [side, along, at, len] of [['N', 'x', -HALF_D - TH / 2, HALF_W + TH], ['S', 'x', HALF_D + TH / 2, HALF_W + TH], ['W', 'z', -HALF_W - TH / 2, HALF_D], ['E', 'z', HALF_W + TH / 2, HALF_D]]) {
      for (const [u0, u1] of [[-len, -GW - 0.7], [GW + 0.7, len]]) {
        const mid = (u0 + u1) / 2, L = u1 - u0;
        if (along === 'x') T(new Xf().t(mid, WH / 2 - 0.8, at).s(L, WH + 1.6, TH), MM.concrete);
        else T(new Xf().t(at, WH / 2 - 0.8, mid).s(TH, WH + 1.6, L), MM.concrete);
        segs.push({ side, along, at, u0, u1 });
      }
    }
    // 壁の上のかさ石・内側の柱・鉄条網
    for (const s of segs) {
      const inw = s.side === 'N' ? 1 : s.side === 'S' ? -1 : s.side === 'W' ? 1 : -1;
      const P = (u, y, o) => (s.along === 'x' ? new Xf().t(u, y, s.at + inw * o) : new Xf().t(s.at + inw * o, y, u).ry(Math.PI / 2));
      const mid = (s.u0 + s.u1) / 2, L = s.u1 - s.u0;
      B('box', P(mid, WH + 0.1, 0).s(L, 0.2, TH + 0.24), MM.stoneDark);
      for (let u = Math.ceil(s.u0 / 6) * 6; u <= s.u1 - 0.4; u += 6) if (u >= s.u0 + 0.4) {
        T(P(u, WH / 2, TH / 2 + 0.06).s(0.6, WH, 0.12), MM.concrete);
        // ブラケットと3本の線
        B('box', P(u, WH + 0.6, 0.1).rx(inw * 0.4).s(0.05, 1.0, 0.05), MM.iron);
      }
      for (const [yy, o] of [[WH + 0.55, -0.05], [WH + 0.8, -0.16], [WH + 1.05, -0.27]]) B('box', P(mid, yy, inw > 0 ? -o : -o).s(L, 0.015, 0.015), MM.iron);
    }
    // 投光器（壁の上）
    for (const [x, z, yaw] of [[-20, -HALF_D, 0], [20, -HALF_D, 0], [-20, HALF_D, Math.PI], [20, HALF_D, Math.PI], [-HALF_W, -12, Math.PI / 2], [-HALF_W, 12, Math.PI / 2], [HALF_W, -12, -Math.PI / 2], [HALF_W, 12, -Math.PI / 2]]) {
      const f = new Xf().t(x, WH - 0.4, z).ry(yaw);
      B('box', f.clone().t(0, 0, 0.25).s(0.08, 0.08, 0.5), MM.iron);
      B('box', f.clone().t(0, -0.1, 0.55).rx(0.5).s(0.5, 0.32, 0.18), MM.black);
      B('box', f.clone().t(0, -0.17, 0.62).rx(0.5).s(0.42, 0.24, 0.02), MM.lampOff);
    }
    // 門：両側の大きな柱と、2枚の鉄の扉（縦の棒・横の桟・ななめの筋かい・槍の先）
    for (const side of ['N', 'S', 'W', 'E']) {
      const at = side === 'N' ? -HALF_D - TH / 2 : side === 'S' ? HALF_D + TH / 2 : side === 'W' ? -HALF_W - TH / 2 : HALF_W + TH / 2;
      const F = (u, y, o = 0) => (side === 'N' || side === 'S' ? new Xf().t(u, y, at + o) : new Xf().t(at + o, y, u).ry(Math.PI / 2));
      for (const su of [-1, 1]) {
        T(F(su * (GW + 0.35), 4.3 - 0.8, 0).s(1.4, 8.6 + 1.6, 1.4), MM.concrete);
        B('box', F(su * (GW + 0.35), 8.75, 0).s(1.7, 0.3, 1.7), MM.stoneDark);
        B('sphere', F(su * (GW + 0.35), 9.2, 0).s(0.7), MM.stoneDark);
        for (const y of [1.2, 5.2]) for (const o of [-0.08, 0.08]) B('box', F(su * (GW - 0.32), y, o * 4).s(0.12, 0.35, 0.12), MM.iron);   // ちょうつがい
      }
      for (const su of [-1, 1]) {
        const u0 = su * GW * 0.01, u1 = su * (GW - 0.3), mid = (u0 + u1) / 2, L = Math.abs(u1 - u0);
        for (const y of [0.25, 3.3, 6.3]) B('box', F(mid, y, 0).s(L, 0.14, 0.1), MM.iron);
        for (const u of [u0, u1]) B('box', F(u, 3.3, 0).s(0.14, 6.6, 0.12), MM.iron);
        for (let u = Math.min(u0, u1) + 0.16; u < Math.max(u0, u1) - 0.08; u += 0.17) {
          B('box', F(u, 3.45, 0).s(0.035, 6.7, 0.035), MM.iron);
          B('cone', F(u, 6.8, 0).s(0.08, 0.22, 0.08), MM.iron);
        }
        const ang = Math.atan2(3.0, L);
        B('box', F(mid, 1.8, 0.04).rz(su * ang).s(Math.hypot(L, 3.0), 0.1, 0.04), MM.rust);
        B('box', F(mid, 4.8, 0.04).rz(-su * ang).s(Math.hypot(L, 3.0) * 0.98, 0.1, 0.04), MM.rust);
        for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI; B('box', F(mid + Math.cos(a) * 0.6, 4.6 + Math.sin(a) * 0.6, 0).rz(a).s(0.04, 0.3, 0.04), MM.iron); }
      }
      B('box', F(0, 3.3, 0.1).s(0.3, 0.45, 0.16), MM.rust);
      for (let i = 0; i < 6; i++) B('box', F(0, 2.9 + i * 0.13, 0.08).rz(i % 2 ? 0.6 : -0.6).s(0.1, 0.05, 0.05), MM.galv);
      // 門の外：道の続きと、看板
      const inw = side === 'N' || side === 'W' ? 1 : -1;
      sign(F(-(GW + 0.35), 2.4, inw * 0.71).ry(inw > 0 ? 0 : Math.PI).s(0.9, 0.45, 1), 7, false);
    }
    // 壁の外の木（壁の上から見える）
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + rnd() * 0.15, x = Math.cos(a) * (HALF_W + 6 + rnd() * 5), z = Math.sin(a) * (HALF_D + 6 + rnd() * 5);
      const hh = 8 + rnd() * 3;
      B('cyl', new Xf().t(x, 0, z).s(0.6, hh * 0.5, 0.6), MM.bark);
      for (let k = 0; k < 4; k++) B('sphereLo', new Xf().t(x + (rnd() - 0.5) * 2.2, hh * (0.55 + rnd() * 0.3), z + (rnd() - 0.5) * 2.2).s(3 + rnd() * 1.6, 2.6 + rnd() * 1.4, 3 + rnd() * 1.6), MM.leaf[k % 3]);
    }
  }

  // ---- 物（当たり判定の箱ごと）。丘の上の物は、その地面の高さに置く ----
  for (const b of BOXES) {
    const y0 = b.y0 || 0, A = lift(B, y0);
    const k = b.kind;
    if (k === 'hwall' || k === 'tower' || k === 'stilt' || k === 'pylon') continue;
    if (k === 'bench') {
      if (b.style !== 'park') { homeProp(A, b); continue; }
      const [L] = homeDims(b), f = new Xf().t(b.x, 0, b.z).ry(b.face);
      for (let i = 0; i < 4; i++) A('box', f.clone().t(0, 0.44, -0.2 + i * 0.13).s(L, 0.035, 0.1), MM.wood);
      for (let i = 0; i < 3; i++) A('box', f.clone().t(0, 0.62 + i * 0.13, -0.3 - i * 0.03).rx(-0.2).s(L, 0.1, 0.035), MM.wood);
      for (const sx of [-1, 1]) {
        const g = f.clone().t(sx * (L / 2 - 0.15), 0, 0);
        A('box', g.clone().t(0, 0.21, 0.12).s(0.06, 0.42, 0.06), MM.iron);
        A('box', g.clone().t(0, 0.5, -0.27).rx(-0.2).s(0.06, 1.0, 0.06), MM.iron);
        A('box', g.clone().t(0, 0.41, -0.05).s(0.06, 0.05, 0.5), MM.iron);
        A('box', g.clone().t(0, 0.62, 0.05).s(0.05, 0.04, 0.3), MM.iron);
      }
      continue;
    }
    if (k === 'vending') { propBox(A, b); continue; }
    const f = new Xf().t(b.x, 0, b.z).ry(b.rot || b.face || 0);
    if (k === 'tree') {
      const hh = b.h, s = 0.9 + (Math.abs(b.x * 3 + b.z) % 1) * 0.3;
      A('cyl', new Xf().t(b.x, -0.2, b.z).s(0.5, 3.6 * s, 0.5), MM.bark);
      A('sphereLo', new Xf().t(b.x, 0.05, b.z).s(0.8, 0.4, 0.8), MM.bark);
      for (let i = 0; i < 4; i++) { const a = i * 1.7 + b.x; stick(b.x, y0 + 2.4, b.z, b.x + Math.sin(a) * 1.3, y0 + 3.6 + (i % 2) * 0.5, b.z + Math.cos(a) * 1.3, 0.08, MM.bark); }
      for (let i = 0; i < 10; i++) {
        const a = i * 2.39 + b.z, r = i === 0 ? 0 : 0.9 + (i % 3) * 0.55, y = 4.1 + (i % 4) * 0.55 + (i === 0 ? 1.2 : 0);
        A('sphereMd', new Xf().t(b.x + Math.sin(a) * r, y * (hh / 6.5), b.z + Math.cos(a) * r).s(2.1 + (i % 3) * 0.4, 1.7 + (i % 2) * 0.4, 2.1 + (i % 3) * 0.4), MM.leaf[i % 3]);
      }
      // 根もとの落ち葉
      DEC.quad(new Xf().t(b.x, y0 + 0.05, b.z).rx(-Math.PI / 2).s(2.6, 2.6, 1), DC.leaves, false);
    } else if (k === 'ptable') {
      for (let i = 0; i < 5; i++) A('box', f.clone().t(0, 0.75, -0.32 + i * 0.16).s(2.0, 0.045, 0.14), MM.wood);
      for (const sz of [-1, 1]) for (let i = 0; i < 2; i++) A('box', f.clone().t(0, 0.45, sz * (0.62 + i * 0.12) - sz * 0.06).s(2.0, 0.045, 0.11), MM.wood);
      for (const sx of [-0.72, 0.72]) {
        for (const sz of [-1, 1]) A('box', f.clone().t(sx, 0.37, sz * 0.32).rx(sz * 0.62).s(0.07, 0.9, 0.09), MM.woodDark);
        A('box', f.clone().t(sx, 0.4, 0).s(0.07, 0.07, 1.62), MM.woodDark);
      }
      DEC.quad(new Xf().t(b.x, y0 + 0.05, b.z).rx(-Math.PI / 2).s(2.8, 2.8, 1), DC.dirt, false);
    } else if (k === 'bbq') {
      A('sphere', f.clone().t(0, 0.8, 0).s(0.62, 0.5, 0.62), MM.black);
      A('cyl', f.clone().t(0, 0.8, 0).s(0.64, 0.04, 0.64), MM.iron);
      A('box', f.clone().t(0, 1.08, 0).s(0.18, 0.05, 0.04), MM.woodDark);
      for (let i = 0; i < 3; i++) { const a = i * 2.09; stick(b.x, y0 + 0.65, b.z, b.x + Math.sin(a) * 0.32, y0, b.z + Math.cos(a) * 0.32, 0.018, MM.iron); }
      A('cyl', f.clone().t(0, 0.25, 0).s(0.36, 0.02, 0.36), MM.galv);
      A('box', f.clone().t(0.45, 0.7, 0).s(0.3, 0.03, 0.4), MM.wood);
    } else if (k === 'stall') {
      const tint = b.tint || 0, aw = MM.awning[tint % 2];
      A('box', f.clone().t(0, 0.52, 0.72).s(3.0, 1.04, 0.5), MM.wood);
      A('box', f.clone().t(0, 0.52, 0.98).s(2.9, 0.9, 0.02), tint ? MM.red : MM.yellow);
      A('box', f.clone().t(0, 1.06, 0.75).s(3.1, 0.05, 0.6), MM.woodDark);
      A('box', f.clone().t(0, 0.6, -0.8).s(2.8, 1.2, 0.36), MM.woodDark);
      for (const [sx, sz] of [[-1.45, 0.95], [1.45, 0.95], [-1.45, -0.95], [1.45, -0.95]]) A('box', f.clone().t(sx, 1.25, sz).s(0.09, 2.5, 0.09), MM.wood);
      // しまもようのひさし
      for (let i = 0; i < 8; i++) A('box', f.clone().t(-1.5 + 0.1875 + i * 0.375, 2.4, 0.1).rx(0.22).s(0.375, 0.04, 2.35), i % 2 ? MM.awning[2] : aw);
      for (let i = 0; i < 8; i++) A('box', f.clone().t(-1.5 + 0.1875 + i * 0.375, 2.08, 1.24).s(0.36, 0.2, 0.02), i % 2 ? MM.awning[2] : aw);
      sign(new Xf().t(...loc3(f, 0, 2.85 + y0, 1.05)).ry(b.face || 0).s(1.6, 0.8, 1), tint ? 1 : 0, true);
      // 台の上の品物
      for (let i = 0; i < 5; i++) {
        if (tint) A('cyl', f.clone().t(-1.1 + i * 0.5, 1.09, 0.7).s(0.09, 0.18, 0.09), i % 2 ? MM.red : MM.yellow);
        else A('cyl', f.clone().t(-1.1 + i * 0.5, 1.09, 0.7).s(0.2, 0.36, 0.2), HM.glass);
      }
      if (tint) A('box', f.clone().t(0.4, 1.2, 0.55).s(0.7, 0.22, 0.4), MM.galv);
    } else if (k === 'ftruck') {
      A('box', f.clone().t(0, 0.55, 0).s(4.4, 0.4, 1.9), MM.black);
      A('box', f.clone().t(-0.45, 1.6, 0).s(3.4, 1.9, 2.05), MM.truck);
      A('box', f.clone().t(-0.45, 1.05, 0).s(3.42, 0.5, 2.07), MM.truckTeal);
      A('box', f.clone().t(1.75, 1.2, 0).s(1.0, 1.1, 2.0), MM.truck);
      A('box', f.clone().t(2.15, 1.55, 0).rz(-0.35).s(0.5, 0.55, 1.9), MM.glass);
      A('box', f.clone().t(1.75, 1.6, 1.005).s(0.7, 0.45, 0.02), MM.glass);
      A('box', f.clone().t(1.75, 1.6, -1.005).s(0.7, 0.45, 0.02), MM.glass);
      for (const sz of [-0.7, 0.7]) A('box', f.clone().t(2.26, 0.95, sz).s(0.02, 0.16, 0.26), XM.headlight);
      A('box', f.clone().t(2.27, 0.6, 0).s(0.08, 0.16, 2.0), MM.galv);
      for (const [sx, sz] of [[1.5, 1], [1.5, -1], [-1.4, 1], [-1.4, -1]]) A('cyl', f.clone().t(sx, 0.38, sz * 0.92).rx(Math.PI / 2).s(0.76, 0.24, 0.76).t(0, -0.5, 0), XM.tire);
      // 売り場の窓とひさし・看板
      A('box', f.clone().t(-0.6, 1.7, 1.03).s(1.9, 0.9, 0.02), MM.black);
      A('box', f.clone().t(-0.6, 1.22, 1.2).s(2.0, 0.05, 0.36), MM.galv);
      A('box', f.clone().t(-0.6, 2.32, 1.42).rx(-0.75).s(2.0, 0.04, 0.95), MM.truckTeal);
      for (const sx of [-1.5, 0.3]) stick(...loc3(f, sx, 1.25 + y0, 1.15), ...loc3(f, sx, 1.95 + y0, 1.78), 0.015, MM.galv);
      sign(new Xf().t(...loc3(f, -0.45, 2.85 + y0, 0)).ry(b.face || 0).s(1.7, 0.85, 1), 2, true);
      A('box', f.clone().t(-0.45, 2.62, 0).s(1.8, 0.06, 0.1), MM.galv);
      DEC.quad(new Xf().t(b.x - 0.5, y0 + 0.05, b.z + 0.2).rx(-Math.PI / 2).s(2.2, 2.2, 1), DC.oil, false);
    } else if (k === 'ftable') {
      A('cyl', f.clone().s(0.5, 0.04, 0.5), MM.iron);
      A('cyl', f.clone().s(0.07, 2.45, 0.07), MM.galv);
      A('cyl', f.clone().t(0, 1.02, 0).s(0.78, 0.04, 0.78), MM.white);
      A('cone', f.clone().t(0, 2.05, 0).s(2.2, 0.55, 2.2), MM.awning[Math.abs(Math.round(b.x)) % 2]);
      A('cyl', f.clone().t(0, 2.03, 0).s(2.2, 0.03, 2.2), MM.awning[2]);
    } else if (k === 'gpost') {
      A('box', f.clone().t(0, 0.1, 0).s(0.3, 0.2, 0.3), MM.stoneDark);
      A('box', f.clone().t(0, 1.5, 0).s(0.18, 3.0, 0.18), MM.white);
    } else if (k === 'grail') {
      A('box', f.clone().t(0, 0.9, 0).s(b.w, 0.07, 0.12), MM.white);
      A('box', f.clone().t(0, 0.12, 0).s(b.w, 0.06, 0.08), MM.white);
      for (let u = -b.w / 2 + 0.2; u < b.w / 2 - 0.1; u += 0.16) A('box', f.clone().t(u, 0.5, 0).s(0.04, 0.78, 0.04), MM.white);
    } else if (k === 'pfence') {
      A('box', f.clone().t(0, 0.28, 0).s(b.w, 0.07, 0.03), MM.white);
      A('box', f.clone().t(0, 0.72, 0).s(b.w, 0.07, 0.03), MM.white);
      for (let u = -b.w / 2 + 0.06; u <= b.w / 2 - 0.05; u += 0.13) { A('box', f.clone().t(u, 0.45, 0.025).s(0.07, 0.86, 0.02), MM.white); A('box', f.clone().t(u, 0.88, 0.025).rz(Math.PI / 4).s(0.05, 0.05, 0.02), MM.white); }
      for (const u of [-b.w / 2, b.w / 2]) A('box', f.clone().t(u, 0.5, 0).s(0.09, 1.0, 0.09), MM.white);
    } else if (k === 'statue') {
      A('box', f.clone().t(0, 0.15, 0).s(2.2, 0.3, 2.2), MM.stoneDark);
      A('box', f.clone().t(0, 0.75, 0).s(1.7, 0.9, 1.7), MM.stone);
      A('box', f.clone().t(0, 1.24, 0).s(1.9, 0.12, 1.9), MM.stone);
      // 防護服の人の像（片手で鐘をかかげる）。広場の方を向く
      const yaw = Math.atan2(-b.x, -b.z), s = new Xf().t(b.x, 1.3, b.z).ry(yaw);
      A('box', s.clone().t(0, 0.05, 0).s(0.9, 0.1, 0.7), MM.bronze);
      for (const sx of [-1, 1]) {
        A('limb', s.clone().t(sx * 0.13, 0.1, sx * 0.04).s(0.24, 0.82, 0.26), MM.bronze);
        A('sphere', s.clone().t(sx * 0.13, 0.1, 0.08 + sx * 0.04).s(0.2, 0.16, 0.34), MM.bronze);
      }
      A('limb', s.clone().t(0, 0.85, 0).s(0.5, 0.62, 0.34), MM.bronze);
      A('sphere', s.clone().t(0, 1.42, 0).s(0.58, 0.32, 0.4), MM.bronze);
      A('sphere', s.clone().t(0, 1.78, 0).s(0.42, 0.46, 0.42), MM.patina);
      A('sphere', s.clone().t(0, 1.76, 0.12).s(0.3, 0.24, 0.2), MM.bronze);
      A('limb2', s.clone().t(-0.31, 0.8, 0.02).rz(-0.12).s(0.15, 0.62, 0.16), MM.bronze);
      A('limb2', s.clone().t(0.29, 1.45, 0).rz(-2.75).s(0.15, 0.68, 0.16), MM.bronze);
      A('sphere', s.clone().t(0.47, 2.14, 0.02).s(0.13), MM.bronze);
      A('limb2', s.clone().t(0.5, 2.22, 0.02).s(0.3, -0.26, 0.3).t(0, -1, 0), MM.patina);
      A('box', f.clone().t(0, 0.8, 0).ry(yaw).t(0, 0, 0.86).s(0.7, 0.35, 0.03), MM.bronze);
    } else if (k === 'globe') {
      A('cyl', f.clone().s(0.7, 0.12, 0.7), MM.stoneDark);
      A('cyl', f.clone().s(0.45, 1.15, 0.45), MM.stone);
      A('cyl', f.clone().t(0, 1.15, 0).s(0.6, 0.1, 0.6), MM.stone);
      const cy = 1.95, rr = 0.72;
      for (const [rx, rz, mat] of [[0.41, 0, MM.bronze], [Math.PI / 2, 0, MM.bronze], [Math.PI / 2, Math.PI / 2, MM.patina]]) {
        const ring = f.clone().t(0, cy, 0).rz(rz).rx(rx);
        for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; A('box', ring.clone().t(Math.cos(a) * rr, 0, Math.sin(a) * rr).ry(-a).s(0.05, 0.035, 0.17), mat); }
      }
      A('stem', f.clone().t(0, cy, 0).rz(0.41).t(0, -0.95, 0).s(0.04, 1.9, 0.04), MM.bronze);
      A('sphere', f.clone().t(0, cy, 0).s(0.2), MM.bronze);
      A('box', f.clone().t(0, 1.3, 0).s(0.12, 0.3, 0.12), MM.bronze);
    } else if (k === 'scar') {
      // 丘にささった車（鼻先から斜めに）
      const c = new Xf().t(b.x - 0.15, 1.15, b.z).ry(Math.PI).rz(-1.2);   // 鼻先は西（広場から屋根とガラスが見える）
      A('box', c.clone().t(0, 0, 0).s(4.4, 0.75, 1.76), MM.carPaint);
      A('box', c.clone().t(-0.25, 0.62, 0).s(2.2, 0.55, 1.6), MM.carPaint);
      A('box', c.clone().t(-0.25, 0.62, 0).s(2.0, 0.45, 1.62), MM.glass);
      A('box', c.clone().t(-0.25, 0.92, 0).s(2.0, 0.06, 1.5), MM.carPaint);
      for (const [sx, sz] of [[1.35, 1], [1.35, -1], [-1.4, 1], [-1.4, -1]]) A('cyl', c.clone().t(sx, -0.35, sz * 0.8).rx(Math.PI / 2).s(0.66, 0.24, 0.66).t(0, -0.5, 0), XM.tire);
      for (const sz of [-0.62, 0.62]) { A('box', c.clone().t(-2.2, 0.08, sz).s(0.03, 0.14, 0.3), XM.taillight); }
      A('box', c.clone().t(-2.22, -0.25, 0).s(0.06, 0.16, 1.7), MM.galv);
      for (let i = 0; i < 7; i++) { const a = i * 0.9; A('sphereLo', new Xf().t(b.x - 0.9 + Math.cos(a) * 0.9, 0.05, b.z + Math.sin(a) * 0.9).s(0.5 + (i % 3) * 0.2, 0.3, 0.5), MM.dirt); }
    } else if (k === 'mailbox') {
      A('box', f.clone().t(0, 0.5, 0).s(0.1, 1.0, 0.1), MM.wood);
      A('box', f.clone().t(0, 1.06, 0).s(0.26, 0.2, 0.46), MM.galv);
      A('cyl', f.clone().t(0, 1.16, -0.23).rx(Math.PI / 2).s(0.26, 0.46, 0.26), MM.galv);
      A('box', f.clone().t(0.15, 1.24, -0.05).s(0.02, 0.24, 0.04), MM.red);
      A('box', f.clone().t(0.15, 1.33, 0.02).s(0.02, 0.08, 0.16), MM.red);
    } else if (k === 'mbin') {
      A('cyl', f.clone().s(0.54, 0.9, 0.54), MM.green);
      A('cyl', f.clone().t(0, 0.9, 0).s(0.58, 0.06, 0.58), MM.green);
      A('sphereLo', f.clone().t(0, 0.96, 0).s(0.5, 0.14, 0.5), MM.green);
      for (const y of [0.2, 0.7]) A('cyl', f.clone().t(0, y, 0).s(0.56, 0.04, 0.56), MM.black);
    } else if (k === 'ybox') {
      A('box', f.clone().t(0, 0.05, 0).s(b.w + 0.18, 0.1, b.d + 0.18), MM.stoneDark);
      A('box', f.clone().t(0, b.h / 2 + 0.05, 0).s(b.w, b.h - 0.1, b.d), MM.yellow);
      A('box', f.clone().t(0, b.h + 0.02, 0).s(b.w + 0.06, 0.06, b.d + 0.06), MM.yellow);
      for (const sz of [-1, 1]) {
        A('box', f.clone().t(0, b.h / 2 + 0.05, sz * (b.d / 2 + 0.005)).s(0.015, b.h - 0.3, 0.01), MM.black);
        A('box', f.clone().t(0.08, b.h / 2, sz * (b.d / 2 + 0.012)).s(0.03, 0.12, 0.02), MM.iron);
        for (let i = 0; i < 4; i++) A('box', f.clone().t(-0.25, b.h - 0.3 - i * 0.06, sz * (b.d / 2 + 0.006)).s(0.3, 0.02, 0.01), MM.black);
        A('box', f.clone().t(0.27, b.h - 0.35, sz * (b.d / 2 + 0.006)).rz(Math.PI / 4).s(0.16, 0.16, 0.01), MM.black);
      }
    } else if (k === 'lamp') {
      // 道の方へ腕をのばした街灯
      let best = null;
      for (const r of roadPts) for (const p of r.pts) { const d = Math.hypot(p[0] - b.x, p[1] - b.z); if (!best || d < best.d) best = { d, p }; }
      const yaw = best ? Math.atan2(best.p[0] - b.x, best.p[1] - b.z) : 0, g = new Xf().t(b.x, 0, b.z).ry(yaw);
      A('cyl', g.clone().s(0.32, 0.5, 0.32), MM.green);
      A('cyl', g.clone().s(0.15, 4.5, 0.15), MM.green);
      A('box', g.clone().t(0, 4.45, 0.55).rx(-0.12).s(0.07, 0.07, 1.15), MM.green);
      A('box', g.clone().t(0, 4.5, 1.15).s(0.34, 0.12, 0.6), MM.green);
      A('box', g.clone().t(0, 4.42, 1.15).s(0.26, 0.03, 0.48), MM.lampOff);
      A('box', g.clone().t(0, 2.6, 0.08).s(0.12, 0.2, 0.04), MM.white);
    } else if (k === 'ppole') {
      continue;   // 電柱は上で描いた
    } else if (k === 'rsign') {
      // 黄色いひし形の急カーブの標識
      const g = new Xf().t(b.x, 0, b.z).ry(b.face || 0);
      A('cyl', g.clone().s(0.07, 2.5, 0.07), MM.galv);
      A('box', g.clone().t(0, 2.05, 0.05).rz(Math.PI / 4).s(0.62, 0.62, 0.025), MM.black);
      A('box', g.clone().t(0, 2.05, 0.064).rz(Math.PI / 4).s(0.57, 0.57, 0.012), MM.yellow);
      A('box', g.clone().t(-0.06, 1.95, 0.074).rz(0.1).s(0.07, 0.3, 0.01), MM.black);
      A('box', g.clone().t(0.03, 2.13, 0.074).rz(-0.9).s(0.07, 0.24, 0.01), MM.black);
      A('box', g.clone().t(0.13, 2.18, 0.074).rz(Math.PI / 4).s(0.12, 0.12, 0.01), MM.black);
    } else if (k === 'htable') {
      A('box', f.clone().t(0, 0.74, 0).s(b.w, 0.05, b.d), HM.oak);
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) A('box', f.clone().t(sx * (b.w / 2 - 0.07), 0.36, sz * (b.d / 2 - 0.07)).s(0.06, 0.72, 0.06), HM.oak);
      A('box', f.clone().t(0, 0.772, 0).s(b.w * 0.92, 0.012, b.d + 0.1), MM.white);
      for (const sz of [-1, 1]) A('box', f.clone().t(0, 0.62, sz * (b.d / 2 + 0.05)).s(b.w * 0.92, 0.3, 0.01), MM.white);
      A('cyl', f.clone().t(0, 0.78, 0).s(0.12, 0.22, 0.12), HM.terracotta);
      for (let i = 0; i < 5; i++) A('sphereLo', f.clone().t(Math.sin(i * 1.3) * 0.08, 1.04 + (i % 2) * 0.05, Math.cos(i * 1.3) * 0.08).s(0.09), MM.flower[i % 3]);
      for (const sx of [-0.35, 0.35]) A('cyl', f.clone().t(sx, 0.78, 0.12).s(0.24, 0.015, 0.24), MM.white);
    } else if (k === 'hshelf') {
      const L = b.w, D = b.d, H = b.h, wd = b.tint === 1 ? HM.white : b.tint === 2 ? HM.birch : HM.oak;
      const front = b.z < (DECOR.houses.find((q) => Math.abs(q.x - b.x) < q.w / 2 + 0.2 && Math.abs(q.z - b.z) < q.d / 2 + 0.2) || { z: b.z }).z ? 1 : -1;
      const g = new Xf().t(b.x, 0, b.z).ry(front > 0 ? 0 : Math.PI);
      A('box', g.clone().t(0, H / 2, -D / 2 + 0.02).s(L, H, 0.03), wd);
      for (const sx of [-1, 1]) A('box', g.clone().t(sx * (L / 2 - 0.02), H / 2, 0).s(0.04, H, D), wd);
      A('box', g.clone().t(0, H - 0.02, 0).s(L, 0.04, D), wd);
      const lv = [0.05, 0.45, 0.85, 1.25, 1.62].filter((y) => y < H - 0.2);
      for (const y of lv) {
        A('box', g.clone().t(0, y, 0).s(L - 0.04, 0.03, D - 0.02), wd);
        let u = -L / 2 + 0.08;
        while (u < L / 2 - 0.12) {
          const bw = 0.04 + hrand(u, y, b.x) * 0.05, bh = 0.2 + hrand(y, u) * 0.12;
          A('box', g.clone().t(u + bw / 2, y + 0.015 + bh / 2, 0.02).rz(hrand(u, b.z) < 0.1 ? 0.25 : 0).s(bw, bh, D * 0.7), HM.goods[Math.floor(hrand(u * 7, y * 3, b.x) * 97) % HM.goods.length]);
          u += bw + 0.005;
          if (hrand(u, y * 5) < 0.08) u += 0.18;
        }
      }
      if (H > 1.5) { A('cyl', g.clone().t(L / 4, H, 0).s(0.14, 0.24, 0.14), HM.terracotta); A('sphereLo', g.clone().t(L / 4, H + 0.32, 0).s(0.3, 0.22, 0.3), MM.leaf[1]); }
    }
  }
  // 東屋：六角形の床と屋根・てっぺんの小さな屋根
  if (DECOR.gazebo) {
    const { x: gx, z: gz, r } = DECOR.gazebo, gy = G(gx, gz), N = 6;
    const fl = GEO(MM.deck), UP = [0, 1, 0], uv = [0, 0];
    const P = (i, rr, y) => { const a = (i / N) * Math.PI * 2; return [gx + Math.cos(a) * rr, y, gz + Math.sin(a) * rr]; };
    for (let i = 0; i < N; i++) {
      triPush(fl, [gx, gy + 0.05, gz], P(i, r + 0.25, gy + 0.05), P(i + 1, r + 0.25, gy + 0.05), UP, UP, UP, uv, uv, uv);
      const o0 = P(i, r + 0.25, gy + 0.05), o1 = P(i + 1, r + 0.25, gy + 0.05), d0 = P(i, r + 0.25, gy - 0.3), d1 = P(i + 1, r + 0.25, gy - 0.3), a = ((i + 0.5) / N) * Math.PI * 2, n = [Math.cos(a), 0, Math.sin(a)];
      quadPush(fl, d0, d1, o1, o0, n, n, n, n, uv, uv, uv, uv);
    }
    const rf = GEO(MM.roof[1]), sf = GEO(MM.woodGrey), y1 = gy + 3.0, y2 = gy + 4.6, R2 = r + 0.6;
    for (let i = 0; i < N; i++) {
      const a = P(i, R2, y1), b = P(i + 1, R2, y1), am = ((i + 0.5) / N) * Math.PI * 2, k = (y2 - y1) / R2;
      const n0 = [Math.cos(am), 1 / k, Math.sin(am)], nl = Math.hypot(...n0), n = n0.map((v) => v / nl), dn = n.map((v) => -v);
      const sl = Math.hypot(R2, y2 - y1);
      triPush(rf, a, b, [gx, y2, gz], n, n, n, [0, 0], [2 * R2 * Math.sin(Math.PI / N), 0], [R2 * Math.sin(Math.PI / N), sl], );
      triPush(sf, [a[0], a[1] - 0.08, a[2]], [b[0], b[1] - 0.08, b[2]], [gx, y2 - 0.08, gz], dn, dn, dn, uv, uv, uv);
      const m = [(a[0] + b[0]) / 2, y1 - 0.08, (a[2] + b[2]) / 2];
      B('box', new Xf().t(m[0], m[1], m[2]).ry(-am + Math.PI / 2).s(Math.hypot(b[0] - a[0], b[2] - a[2]) + 0.04, 0.16, 0.05), MM.white);
      const pa = P(i, r, y1 - 0.12), pb = P(i + 1, r, y1 - 0.12);
      stick(pa[0], pa[1], pa[2], pb[0], pb[1], pb[2], 0.06, MM.white);
    }
    B('cyl', new Xf().t(gx, y2 - 0.05, gz).s(0.6, 0.5, 0.6), MM.white);
    B('cone', new Xf().t(gx, y2 + 0.42, gz).s(0.9, 0.55, 0.9), MM.roof[1]);
    B('sphere', new Xf().t(gx, y2 + 1.02, gz).s(0.12), MM.bronze);
    stick(gx, y2 - 0.1, gz, gx, y1 - 0.6, gz, 0.01, MM.iron);
    B('box', new Xf().t(gx, y1 - 0.75, gz).s(0.24, 0.32, 0.24), MM.iron);
    B('box', new Xf().t(gx, y1 - 0.75, gz).s(0.18, 0.26, 0.26), MM.porch);
  }
  // 自販機の前の面（地面の高さに上げる）
  {
    const atl = { head: makeAtlas(MAT.vendHead, 1, 1), ctrl: makeAtlas(MAT.vendCtrl, 1, 1), low: makeAtlas(MAT.vendLow, 1, 1) };
    for (const v of VENDING) vendingFront(B, v, atl, G(v.x, v.z));
    atl.head.flush(custom, 'vend_head'); atl.ctrl.flush(custom, 'vend_ctrl'); atl.low.flush(custom, 'vend_low');
  }
  // 外周の壁のエリアの看板・ほかの看板
  {
    const zs = (k) => useTex({ c: [1, 1, 1], s: 0.3, h: 40, ns: 1 }, 'zs_' + k);
    const onW = (side, pos, y, w, h, mat) => {
      const d = 0.015;
      const xf = side === 'N' ? new Xf().t(pos, y, -HALF_D + d) : side === 'S' ? new Xf().t(pos, y, HALF_D - d).ry(Math.PI)
        : side === 'W' ? new Xf().t(-HALF_W + d, y, pos).ry(Math.PI / 2) : new Xf().t(HALF_W - d, y, pos).ry(-Math.PI / 2);
      add('quad', xf.s(w, h, 1), mat);
    };
    onW('N', 18, 3.2, 2.6, 0.65, zs('sky'));
    onW('N', -14, 3.2, 2.6, 0.65, zs('picnic'));
    onW('W', 9, 3.2, 2.6, 0.65, zs('stall'));
    onW('S', -2, 3.2, 2.6, 0.65, zs('gazebo'));
    onW('E', 3, 3.2, 2.6, 0.65, zs('statue'));
    add('quad', new Xf().t(0, 4.2, -2.2 - 0.02).ry(Math.PI).s(2.2, 0.55, 1), zs('tower'));
    sign(new Xf().t(-23.2, G(-23.2, -19.4) + 1.6, -HALF_D + 0.02).s(1.4, 0.7, 1), 6, false);
    sign(new Xf().t(-HALF_W + 0.02, 1.7, -2.6).ry(Math.PI / 2).s(1.2, 0.6, 1), 13, false);
    sign(new Xf().t(HALF_W - 0.02, 1.7, 5.4).ry(-Math.PI / 2).s(1.2, 0.6, 1), 14, false);
    sign(new Xf().t(8.0, 2.0, -HALF_D + 0.02).s(1.6, 0.8, 1), 15, false);
  }

  // ---- 背の高い草むら・野の花（人が通る道・家・物の上には生やさない）----
  {
    const g = [newGeo(), newGeo(), newGeo()], fl = [newGeo(), newGeo(), newGeo()];
    const blocked = (x, z) => {
      if (Math.abs(x) > HALF_W - 0.4 || Math.abs(z) > HALF_D - 0.4) return true;
      if ((x / (PLZ.rx + 0.3)) ** 2 + (z / (PLZ.rz + 0.3)) ** 2 < 1) return true;
      if (DECOR.houses.some((h) => Math.abs(x - h.x) < h.w / 2 + 0.5 && Math.abs(z - h.z) < h.d / 2 + 0.5)) return true;
      if (DECOR.gazebo && Math.hypot(x - DECOR.gazebo.x, z - DECOR.gazebo.z) < DECOR.gazebo.r + 0.7) return true;
      if (BOXES.some((b) => b.kind !== 'ppole' && inBox(x, z, b, 0.25))) return true;
      return onRoad(x, z, 0.35);
    };
    let n = 0;
    for (let tries = 0; tries < 9000 && n < 1300; tries++) {
      // 丘のふち・壁ぎわ・木の下に多め
      let x = (rnd() * 2 - 1) * HALF_W, z = (rnd() * 2 - 1) * HALF_D;
      if (rnd() < 0.35) { const s = rnd() < 0.5 ? 1 : -1; if (rnd() < 0.5) x = s * (HALF_W - 0.6 - rnd() * 2.5); else z = s * (HALF_D - 0.6 - rnd() * 2.5); }
      if (blocked(x, z)) continue;
      n++;
      const y = G(x, z), kind = rnd() < 0.18 ? 2 : rnd() < 0.5 ? 1 : 0, cnt = 5 + Math.floor(rnd() * 4), tall = 0.22 + rnd() * 0.35;
      for (let i = 0; i < cnt; i++) {
        const a = rnd() * Math.PI * 2, r0 = rnd() * 0.12, bx = x + Math.cos(a) * r0, bz = z + Math.sin(a) * r0;
        const lean = rnd() * 0.6, la = rnd() * Math.PI * 2, hh = tall * (0.6 + rnd() * 0.5), w = 0.022 + rnd() * 0.015, ya = rnd() * Math.PI;
        const ox = Math.cos(ya) * w, oz = Math.sin(ya) * w;
        const A = [bx - ox, y - 0.02, bz - oz], Bq = [bx + ox, y - 0.02, bz + oz], C = [bx + Math.cos(la) * lean * hh * 0.5, y + hh, bz + Math.sin(la) * lean * hh * 0.5];
        const nn = [Math.cos(ya + Math.PI / 2) * 0.35, 0.94, Math.sin(ya + Math.PI / 2) * 0.35];
        const q = g[kind];
        q.p.push(...A, ...Bq, ...C, ...A, ...C, ...Bq); q.n.push(...nn, ...nn, ...nn, ...nn, ...nn, ...nn); q.uv.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      }
      if (rnd() < 0.16) {
        const fk = Math.floor(rnd() * 3), q = fl[fk];
        for (let i = 0; i < 3; i++) {
          // 花：小さな四角を45度まわした頭と、細い茎（三角1枚を両面）
          const fx = x + (rnd() - 0.5) * 0.3, fz = z + (rnd() - 0.5) * 0.3, fy = y + 0.25 + rnd() * 0.2;
          bat.box(new Xf().t(fx, fy, fz).ry(rnd() * 3).rx(0.3).rz(Math.PI / 4).s(0.06, 0.06, 0.03), MM.flower[fk]);
          const sq = g[0], nn = [0, 1, 0], A = [fx - 0.008, y, fz], Bq = [fx + 0.008, y, fz], C = [fx, fy, fz];
          sq.p.push(...A, ...Bq, ...C, ...A, ...C, ...Bq); sq.n.push(...nn, ...nn, ...nn, ...nn, ...nn, ...nn); sq.uv.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
        }
      }
    }
    g.forEach((q, i) => { if (q.p.length) custom('grass' + i, q, MM.blade[i]); });
  }

  // ---- 道のしみ・ひび・水たまり ----
  for (let i = 0; i < 18; i++) {
    const r = roadPts[i % 3], p = r.pts[Math.floor(rnd() * (r.pts.length - 1))];
    const cell = [DC.oil, DC.crack, DC.tire, DC.dirt, DC.stain][i % 5];
    DEC.quad(new Xf().t(p[0] + (rnd() - 0.5) * r.w * 0.5, G(p[0], p[1]) + 0.045, p[1] + (rnd() - 0.5) * r.w * 0.5).ry(rnd() * 6).rx(-Math.PI / 2).s(1.2 + rnd() * 1.4, 1.2 + rnd() * 1.4, 1), cell, false);
  }
  for (let i = 0; i < 4; i++) {
    const r = roadPts[3 + (i % 2)], p = r.pts[Math.floor(rnd() * (r.pts.length - 1))];
    WET.quad(new Xf().t(p[0], G(p[0], p[1]) + 0.046, p[1]).ry(rnd() * 6).rx(-Math.PI / 2).s(1.4, 1.1, 1), DC.puddle, false);
  }

  bat.flush(custom);
  TB.flush((name, g, mat) => custom('t' + name, g, mat));
  let gi = 0;
  for (const [mat, g] of geos) if (g.p.length) custom('geo' + (gi++), g, mat);
  SG.flush(custom, 'signs');
  ART.flush(custom, 'arts');
  DEC.flush(customD, 'decals');
  WET.flush(customD, 'wet');
  return draws;
}
// 枠 f のローカル (lx, ly, lz) → 世界の [x, y, z]
const loc3 = (f, lx, ly, lz) => { const m = f.m; return [m[0] * lx + m[4] * ly + m[8] * lz + m[12], ly, m[2] * lx + m[6] * ly + m[10] * lz + m[14]]; };

function buildScene(id) {
  if (id === 'meadow') return buildMeadowScene();
  useMap(id);
  const draws = [];
  const add = (mesh, xf, mat) => draws.push([mesh, xf.m, mat]);
  // 床・壁のしみ（すきとおった絵）は、ふつうの物のあとに重ねて描く
  const decals = draws.decals = [];
  const customD = (name, g, mat) => { name = id + ':' + name; if (R) R.addMesh(name, g); decals.push([name, new Xf().m, mat]); };
  const ZMm = id === 'home' ? HZM : ZM;   // エリアごとの床・壁・天井
  const T = 0.3;
  // 床と天井（エリアごと）
  for (const [k, z] of Object.entries(ZONES)) {
    const cx = (z.x0 + z.x1) / 2, cz = (z.z0 + z.z1) / 2, w = z.x1 - z.x0, d = z.z1 - z.z0;
    add('box', new Xf().t(cx, -0.05, cz).s(w, 0.1, d), ZMm[k].floor);
    add('box', new Xf().t(cx, WALL_H + 0.05, cz).s(w, 0.1, d), ZMm[k].ceil);
  }
  if (id === 'lab') {
  // 水を抜いたプールの底（青いタイルとコースの線）
  add('box', new Xf().t((POOL.x0 + POOL.x1) / 2, -0.04, (POOL.z0 + POOL.z1) / 2).s(POOL.x1 - POOL.x0, 0.1, POOL.z1 - POOL.z0), XM.poolFloor);
  for (let x = POOL.x0 + 2.1; x < POOL.x1 - 1; x += 2.1) add('box', new Xf().t(x, 0.015, (POOL.z0 + POOL.z1) / 2).s(0.22, 0.02, POOL.z1 - POOL.z0 - 2), XM.lane);
  for (const [lx, lz] of [[21.75, POOL.z0], [18.5, POOL.z1], [25, POOL.z1], [POOL.x0, -11]]) {
    // 出入り口のはしご
    const alongX = lz === POOL.z0 || lz === POOL.z1;
    for (const o of [-1.02, 1.02]) add('box', new Xf().t(lx + (alongX ? o : 0), 0.55, lz + (alongX ? 0 : o)).s(0.05, 1.1, 0.05), XM.ladder);
  }
  }
  // 壁：エリアの境目は両側で壁紙を変える
  const wallPiece = (x, z, w, d, h, zone) => add('box', new Xf().t(x, h / 2, z).s(w, h, d), ZMm[zone].wall);
  const splitAt = (a0, a1, cuts) => {
    const pts = [a0, ...cuts.filter((c) => c > a0 + 0.05 && c < a1 - 0.05), a1];
    return pts.slice(1).map((p, i) => [pts[i], p]);
  };
  const custom = (name, g, mat) => { name = id + ':' + name; if (R) R.addMesh(name, g); add(name, new Xf(), mat); };
  for (const b of BOXES) {
    if (b.kind !== 'zwall' && b.kind !== 'iwall') continue;
    if (b.arc !== undefined) continue;   // 曲がった壁は下でなめらかな形にして描く
    if (b.rot) {
      // 斜めの壁
      add('box', new Xf().t(b.x, b.h / 2, b.z).ry(b.rot).s(b.w, b.h, b.d), ZMm[zoneOf(b.x, b.z)].wall);
      continue;
    }
    const alongX = b.w > b.d;
    const segs = alongX ? splitAt(b.x - b.w / 2, b.x + b.w / 2, ZONE_CUTS_X) : splitAt(b.z - b.d / 2, b.z + b.d / 2, ZONE_CUTS_Z);
    for (const [a0, a1] of segs) {
      const mid = (a0 + a1) / 2, len = a1 - a0;
      if (b.kind === 'iwall') {
        const zone = alongX ? zoneOf(mid, b.z) : zoneOf(b.x, mid);
        if (alongX) wallPiece(mid, b.z, len, b.d, b.h, zone); else wallPiece(b.x, mid, b.w, len, b.h, zone);
        continue;
      }
      if (alongX) {
        wallPiece(mid, b.z - T / 4, len, T / 2, b.h, zoneOf(mid, b.z - 1));
        wallPiece(mid, b.z + T / 4, len, T / 2, b.h, zoneOf(mid, b.z + 1));
      } else {
        wallPiece(b.x - T / 4, mid, T / 2, len, b.h, zoneOf(b.x - 1, mid));
        wallPiece(b.x + T / 4, mid, T / 2, len, b.h, zoneOf(b.x + 1, mid));
      }
    }
  }
  // 曲がった壁（エリアごとの壁紙を、曲面にそって貼る）
  {
    const byZone = {};
    for (const a of ARCS) arcBandGeo(byZone[a.zone] || (byZone[a.zone] = newGeo()), a.cx, a.cz, a.r, a.a0, a.a1, 0, a.h, T);
    for (const [k, g] of Object.entries(byZone)) {
      const m = ZMm[k].wall;
      custom('arcwall_' + k, g, m.ts ? texVariant(m, { tm: 4, ts: m.ts }) : m);
    }
  }
  // 出入り口の上の壁：エリアの境目はアーチ、部屋の中の壁は平ら
  {
    const byZone = {};
    const G = (k) => byZone[k] || (byZone[k] = newGeo());
    for (const hd of HEADERS) {
      const zA = hd.axis === 'x' ? zoneOf(hd.c, hd.at - 1) : zoneOf(hd.at - 1, hd.c);
      const zB = hd.axis === 'x' ? zoneOf(hd.c, hd.at + 1) : zoneOf(hd.at + 1, hd.c);
      if (hd.kind === 'zwall') {
        headerGeo(G(zA), hd.axis, hd.c, hd.w, hd.at - T / 2, hd.at, [[hd.at - T / 2, -1]], hd.arch);
        headerGeo(G(zB), hd.axis, hd.c, hd.w, hd.at, hd.at + T / 2, [[hd.at + T / 2, 1]], hd.arch);
      } else {
        const k = hd.axis === 'x' ? zoneOf(hd.c, hd.at) : zoneOf(hd.at, hd.c);
        headerGeo(G(k), hd.axis, hd.c, hd.w, hd.at - T / 2, hd.at + T / 2, [[hd.at - T / 2, -1], [hd.at + T / 2, 1]], hd.arch);
      }
    }
    for (const [k, g] of Object.entries(byZone)) custom('header_' + k, g, ZMm[k].wall);
  }
  // 天井の梁・輪（天井が平らな箱に見えないように）
  if (id === 'lab') {
    // 駐車場：柱の列の上を通るコンクリートの梁
    add('box', new Xf().t(-21.5, WALL_H - 0.3, 11).s(21, 0.6, 0.55), XM.concrete);
    for (const x of [-27.3, -20.5, -13.7]) add('box', new Xf().t(x, WALL_H - 0.25, 11).s(0.5, 0.5, 22), XM.concrete);
    // ロビー：赤い輪の上の、丸い光の輪（間接照明）
    const cove = newGeo();
    arcBandGeo(cove, 0, 12, 5.2, 0, Math.PI * 2, WALL_H - 0.55, WALL_H, 0.3);
    custom('cove_hall', cove, XM.artWhite);
    const coveLight = newGeo();
    arcBandGeo(coveLight, 0, 12, 4.95, 0, Math.PI * 2, WALL_H - 0.58, WALL_H - 0.52, 0.18);
    custom('covelight_hall', coveLight, XM.spot);
    // パーティールーム：ステージの上の丸いトラス
    const truss = newGeo();
    arcBandGeo(truss, STAGE.x, STAGE.z, 4.6, 0, Math.PI * 2, WALL_H - 1.25, WALL_H - 1.05, 0.22);
    custom('truss_party', truss, MAT.steel);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      add('cyl', new Xf().t(STAGE.x + Math.cos(a) * 4.6, WALL_H - 1.1, STAGE.z + Math.sin(a) * 4.6).s(0.04, 1.1, 0.04), MAT.steel);
    }
    // 病院：待合いの上の下がり天井（ふちだけ）
    add('box', new Xf().t(0, WALL_H - 0.35, -15 + 0.6).s(22 - 0.6, 0.7, 1.2), ZM.hosp.ceil);
  }
  // 外周の壁
  for (const [k, z] of Object.entries(ZONES)) {
    const cx = (z.x0 + z.x1) / 2, cz = (z.z0 + z.z1) / 2, w = z.x1 - z.x0, d = z.z1 - z.z0;
    if (z.z0 === -HALF_D) wallPiece(cx, -HALF_D - T / 2, w + (z.x0 === -HALF_W || z.x1 === HALF_W ? T : 0), T, WALL_H, k);
    if (z.z1 === HALF_D) wallPiece(cx, HALF_D + T / 2, w + T, T, WALL_H, k);
    if (z.x0 === -HALF_W) wallPiece(-HALF_W - T / 2, cz, T, d, WALL_H, k);
    if (z.x1 === HALF_W) wallPiece(HALF_W + T / 2, cz, T, d, WALL_H, k);
  }
  // LIAR HOME の小さな形は、素材ごとに1つの形にまとめて描く回数を減らす
  const bat = makeBatcher();
  // 施設も、箱と小さな形（太さ0.5mまで。太い柱やダクトはなめらかなまま）はまとめる
  const small = (xf) => { const m = xf.m; return Math.hypot(m[0], m[1], m[2]) <= 0.5 && Math.hypot(m[8], m[9], m[10]) <= 0.5; };
  const addH = id === 'home' ? (mesh, xf, mat) => {
    if (bat.ok(mat)) { if (mesh === 'box') return bat.box(xf, mat); if (TMPL[mesh]) return bat.geo(mesh, xf, mat); }
    add(mesh, xf, mat);
  } : (mesh, xf, mat) => {
    if (bat.ok(mat)) { if (mesh === 'box') return bat.box(xf, mat); if (TMPL[mesh] && small(xf)) return bat.geo(mesh, xf, mat); }
    add(mesh, xf, mat);
  };
  // 天井照明（エリアごとに形がちがう）
  for (const l of CEIL_LIGHTS) {
    const add = addH;
    if (l.kind === 'round') {
      add('cyl', new Xf().t(l.x, WALL_H - 0.04, l.z).s(0.5, 0.04, 0.5), MAT.frame);
      add('cyl', new Xf().t(l.x, WALL_H - 0.05, l.z).s(0.38, 0.02, 0.38), MAT.ceilWarm);
    } else if (l.kind === 'sky') {
      // プールの天窓：大きな光の面と格子
      add('box', new Xf().t(l.x, WALL_H - 0.01, l.z).s(7.6, 0.03, 8.2), XM.skyLight);
      for (let i = -3; i <= 3; i++) add('box', new Xf().t(l.x + i * 1.27, WALL_H - 0.04, l.z).s(0.08, 0.06, 8.3), XM.skyFrame);
      for (let j = -3; j <= 3; j++) add('box', new Xf().t(l.x, WALL_H - 0.04, l.z + j * 1.37).s(7.7, 0.06, 0.08), XM.skyFrame);
    } else if (l.kind === 'tube') {
      // 駐車場：オレンジ色の灯り
      add('box', new Xf().t(l.x, WALL_H - 0.1, l.z).s(2.4, 0.08, 0.2), MAT.dark);
      add('box', new Xf().t(l.x, WALL_H - 0.15, l.z).s(2.2, 0.05, 0.1), XM.sodium);
    } else if (l.kind === 'pendant') {
      // レストラン：コードでつるした丸いランプ
      add('cyl', new Xf().t(l.x, WALL_H - 1.6, l.z).s(0.015, 1.6, 0.015), HM.black);
      add('cone', new Xf().t(l.x, WALL_H - 1.75, l.z).s(0.55, 0.22, 0.55), HM.white);
      add('sphere', new Xf().t(l.x, WALL_H - 1.78, l.z).s(0.16), HM.lampOn);
    } else if (l.kind === 'ftube') {
      // 倉庫：長い蛍光灯
      add('box', new Xf().t(l.x, WALL_H - 0.5, l.z).s(0.22, 0.08, 3.0), HM.steel);
      add('box', new Xf().t(l.x, WALL_H - 0.55, l.z).s(0.12, 0.04, 2.9), HM.tubeOn);
      for (const o of [-1.2, 1.2]) add('box', new Xf().t(l.x, WALL_H - 0.25, l.z + o).s(0.01, 0.5, 0.01), HM.black);
    } else if (l.kind === 'spot') {
      // ロビー：作品を照らすスポットライト
      add('cyl', new Xf().t(l.x, WALL_H - 0.3, l.z).s(0.24, 0.3, 0.24), MAT.dark);
      add('cyl', new Xf().t(l.x, WALL_H - 0.31, l.z).s(0.18, 0.02, 0.18), XM.spot);
    } else {
      add('box', new Xf().t(l.x, WALL_H - 0.03, l.z).s(1.3, 0.06, 0.66), MAT.frame);
      add('box', new Xf().t(l.x, WALL_H - 0.065, l.z).s(1.2, 0.02, 0.56), l.warm ? MAT.ceilWarm : MAT.ceilLight);
    }
  }
  if (id === 'lab') {
  // パーティールーム：丸いステージ・ミラーボール・壁のネオン
  add('cyl', new Xf().t(STAGE.x, 0, STAGE.z).s(STAGE.r * 2 + 0.3, 0.025, STAGE.r * 2 + 0.3), MAT.stageRim);
  add('cyl', new Xf().t(STAGE.x, 0, STAGE.z).s(STAGE.r * 2, 0.03, STAGE.r * 2), MAT.stage);
  add('cyl', new Xf().t(STAGE.x, 0, STAGE.z).s(1.6, 0.035, 1.6), MAT.stageRim);
  add('cyl', new Xf().t(STAGE.x, WALL_H - 1.05, STAGE.z).s(0.02, 1.05, 0.02), MAT.steel);
  add('sphere', new Xf().t(STAGE.x, WALL_H - 1.2, STAGE.z).s(0.36), XM.mirror);
  add('box', new Xf().t(HALF_W - 0.03, 3.2, 9.6).s(0.03, 0.05, 17.4), XM.neonPink);
  add('box', new Xf().t(21.5, 3.2, HALF_D - 0.03).s(14.4, 0.05, 0.03), XM.neonCyan);
  add('box', new Xf().t(21.5, 0.35, HALF_D - 0.03).s(14.4, 0.03, 0.03), XM.neonPink);
  // 駐車場：床の白線（車の区画）
  for (const x of [-30.6, -27.1, -23.6, -20.1, -16.6, -13.1]) add('box', new Xf().t(x + 1.1, 0.012, 3.4).s(0.1, 0.02, 4.6), MAT.white);
  // 南の列はななめの区画
  for (const b of BOXES) if (b.kind === 'car' && b.rot) for (const sx of [-1.25, 1.25]) {
    const c = Math.cos(b.rot), sn = Math.sin(b.rot);
    add('box', new Xf().t(b.x + sx * c, 0.012, b.z - sx * sn).ry(b.rot).s(0.1, 0.02, 4.8), MAT.white);
  }
  add('box', new Xf().t(-21.5, 0.012, 11).s(20, 0.02, 0.14), MAT.hazard);
  }
  // 障害物・小物（LIAR HOME の小さな形は、素材ごとに1つの形にまとめて描く回数を減らす。bat・addH は天井照明の前で作る）
  for (const b of BOXES) propBox(addH, b);
  {
    const atl = { head: makeAtlas(MAT.vendHead, 1, 1), ctrl: makeAtlas(MAT.vendCtrl, 1, 1), low: makeAtlas(MAT.vendLow, 1, 1) };
    for (const v of VENDING) vendingFront(addH, v, atl);
    atl.head.flush(custom, 'vend_head'); atl.ctrl.flush(custom, 'vend_ctrl'); atl.low.flush(custom, 'vend_low');
  }
  // 外周の壁にかけるもの
  const onWall = (side, pos, y, w, h, mat, d = 0.008) => {
    if (side === 'N') add('quad', new Xf().t(pos, y, HALF_D - d).ry(Math.PI).s(w, h, 1), mat);
    if (side === 'S') add('quad', new Xf().t(pos, y, -HALF_D + d).s(w, h, 1), mat);
    if (side === 'W') add('quad', new Xf().t(-HALF_W + d, y, pos).ry(Math.PI / 2).s(w, h, 1), mat);
    if (side === 'E') add('quad', new Xf().t(HALF_W - d, y, pos).ry(-Math.PI / 2).s(w, h, 1), mat);
  };
  const boxOnWall = (side, pos, y, w, h, dep, mat) => {
    if (side === 'N') add('box', new Xf().t(pos, y, HALF_D - dep / 2).s(w, h, dep), mat);
    if (side === 'S') add('box', new Xf().t(pos, y, -HALF_D + dep / 2).s(w, h, dep), mat);
    if (side === 'W') add('box', new Xf().t(-HALF_W + dep / 2, y, pos).s(dep, h, w), mat);
    if (side === 'E') add('box', new Xf().t(HALF_W - dep / 2, y, pos).s(dep, h, w), mat);
  };
  if (id === 'home') { buildHomeExtras(addH, onWall, boxOnWall, custom); buildHomeDetail(addH, custom, customD); }
  if (id === 'lab') buildLabExtras(addH, add, custom, customD);
  bat.flush(custom);
  if (id === 'lab') {
  // 閉ざされた扉と非常口の表示
  const door = (side, pos) => {
    boxOnWall(side, pos, 1.17, 1.72, 2.34, 0.05, MAT.frame);
    boxOnWall(side, pos, 1.1, 1.5, 2.2, 0.08, MAT.door);
    for (const o of [-0.37, 0.37]) boxOnWall(side, pos + o, 1.55, 0.28, 0.45, 0.1, MAT.doorWin);
    boxOnWall(side, pos, 1.1, 0.04, 2.2, 0.1, MAT.dark);
    onWall(side, pos, 2.72, 0.9, 0.45, signMat('exit', [0.05, 0.25, 0.1]));
  };
  door('N', -19.5); door('S', 20); door('W', -6); door('E', 18); door('N', 26.5); door('S', -27);
  // エリアの看板
  const zs = (k) => useTex({ c: [1, 1, 1], s: 0.3, h: 40, ns: 1 }, 'zs_' + k);
  onWall('S', -21.5, 2.55, 2.0, 0.5, zs('back'));
  onWall('S', 0, 2.75, 2.0, 0.5, zs('hosp'));
  onWall('E', -11, 2.6, 2.0, 0.5, zs('pool'));
  onWall('W', 11, 2.55, 2.0, 0.5, zs('park'));
  onWall('N', 0, 2.75, 2.0, 0.5, zs('hall'));
  onWall('E', 12, 2.6, 2.0, 0.5, zs('party'));
  // 壁のテレビ・掲示物・時計
  boxOnWall('N', 5.5, 1.95, 1.7, 1.0, 0.07, MAT.tv);
  boxOnWall('S', -6, 1.95, 1.7, 1.0, 0.07, MAT.tv);
  boxOnWall('E', 8, 1.95, 1.7, 1.0, 0.07, MAT.tv);
  onWall('S', 5.5, 1.9, 1.4, 0.7, signMat('disinfect'));
  onWall('W', -15, 1.9, 1.3, 0.65, signMat('bio'));
  onWall('E', -18, 1.9, 1.3, 0.65, signMat('wash'));
  onWall('S', -14, 1.95, 1.3, 0.65, signMat('staff'));
  onWall('N', -5, 2.7, 0.7, 0.7, useTex({ c: [1, 1, 1], s: 0.4, h: 60, r: 0.3, ns: 1 }, 'clock'));
  // 消火器
  for (const [x, z] of [[-16.5, -HALF_D + 0.18], [3.6, HALF_D - 0.18], [-HALF_W + 0.18, -3.5], [HALF_W - 0.18, -1.5], [-HALF_W + 0.18, 16]]) {
    add('cyl', new Xf().t(x, 0.0, z).s(0.2, 0.52, 0.2), MAT.ext);
    add('cyl', new Xf().t(x, 0.52, z).s(0.08, 0.1, 0.08), MAT.dark);
  }
  }
  return draws;
}

// ---- 床の光の地図：エリアごとの明るさと、光のたまり（薄暗い所・明るい所・色のついた光）----
//  値は「明るさ÷2」（0.5でふつう）。ぼかしてから床・壁・人に掛ける
const LIGHTMAPS = {};
function makeLightMap(id) {
  useMap(id);
  const PX = 6, W = MAP_W * PX, H = MAP_D * PX;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  const toPx = (wx, wz) => [(wx + HALF_W) * PX, (1 - (wz + HALF_D) / MAP_D) * H];
  const col = (r, g, b, a = 1) => `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`;
  const base = {
    back: [0.4, 0.36, 0.2], hosp: [0.62, 0.63, 0.65], pool: [0.6, 0.67, 0.7],
    park: [0.19, 0.18, 0.16], hall: [0.27, 0.26, 0.26], party: [0.15, 0.12, 0.21],
    // LIAR HOME：明るい売り場、少し暗い倉庫、あたたかいレストラン
    living: [0.36, 0.34, 0.31], bed: [0.35, 0.33, 0.3], food: [0.34, 0.31, 0.27],
    exit: [0.38, 0.38, 0.37], ware: [0.27, 0.28, 0.3], market: [0.39, 0.39, 0.38],
  };
  if (id === 'meadow') {
    // 屋外：日なたの明るさ。ところどころ色の薄い所・濃い所（草の色むら）、家の中は少し暗い
    x.fillStyle = col(0.56, 0.56, 0.55); x.fillRect(0, 0, W, H);
    let sd = 321; const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    for (let i = 0; i < 60; i++) {
      const [px, py] = toPx(-HALF_W + r() * MAP_W, -HALF_D + r() * MAP_D), rr = (3 + r() * 7) * PX, k = r() < 0.5;
      const g = x.createRadialGradient(px, py, 0, px, py, rr);
      g.addColorStop(0, k ? 'rgba(160,150,110,0.25)' : 'rgba(110,135,110,0.25)'); g.addColorStop(1, 'rgba(140,140,140,0)');
      x.fillStyle = g; x.fillRect(px - rr, py - rr, rr * 2, rr * 2);
    }
    for (const h of DECOR.houses) { const [px0, py1] = toPx(h.x - h.w / 2, h.z - h.d / 2), [px1, py0] = toPx(h.x + h.w / 2, h.z + h.d / 2); x.fillStyle = col(0.47, 0.46, 0.45); x.fillRect(px0, py0, px1 - px0, py1 - py0); }
  }
  else for (const [k, z] of Object.entries(ZONES)) {
    const [px0, py1] = toPx(z.x0, z.z0), [px1, py0] = toPx(z.x1, z.z1);
    x.fillStyle = col(...base[k]); x.fillRect(px0, py0, px1 - px0, py1 - py0);
  }
  x.globalCompositeOperation = 'lighter';
  const pool = (wx, wz, r, rgb, a = 1) => {
    const [px, py] = toPx(wx, wz), g = x.createRadialGradient(px, py, 0, px, py, r * PX);
    g.addColorStop(0, col(...rgb, a)); g.addColorStop(1, col(...rgb, 0));
    x.fillStyle = g; x.beginPath(); x.arc(px, py, r * PX, 0, 7); x.fill();
  };
  if (id === 'meadow') { /* 屋外は光のたまりなし */ } else if (id === 'home') {
    // スポットライトの下・ランプの下・蛍光灯の下が少し明るい
    for (const l of CEIL_LIGHTS) {
      if (l.kind === 'spot') pool(l.x, l.z, 2.4, [0.08, 0.07, 0.05]);
      else if (l.kind === 'pendant') pool(l.x, l.z, 2.2, [0.16, 0.12, 0.06]);
      else if (l.kind === 'ftube') pool(l.x, l.z, 2.6, [0.09, 0.1, 0.11]);
    }
    for (const b of BOXES) if (b.kind === 'lampstand' || b.kind === 'flamp' || b.kind === 'nstand') pool(b.x, b.z, 1.6, [0.14, 0.1, 0.05]);
    for (const l of homePendants()) pool(l.x, l.z, 1.5, [0.07, 0.05, 0.025]);
    pool(18, 2.7, 6, [0.12, 0.09, 0.04]);
    // 倉庫の棚のあいだは暗い
    x.globalCompositeOperation = 'multiply';
    for (const b of BOXES) if (b.kind === 'rack') {
      const [px0, py1] = toPx(b.x - 1.4, b.z - b.d / 2), [px1, py0] = toPx(b.x + 1.4, b.z + b.d / 2);
      x.fillStyle = 'rgba(190,190,190,1)'; x.fillRect(px0, py0, px1 - px0, py1 - py0);
    }
  } else {
  // プールの天窓の真下はいちばん明るい
  pool(17, -11.25, 6, [0.2, 0.24, 0.26]); pool(26.5, -11.25, 6, [0.2, 0.24, 0.26]);
  // 駐車場：オレンジの灯りの下だけ明るい
  for (const l of CEIL_LIGHTS) if (l.kind === 'tube') pool(l.x, l.z, 4.2, [0.42, 0.24, 0.07]);
  // ロビー：作品にスポットライト
  pool(0, 12, 3.4, [0.38, 0.36, 0.32]); pool(-6.6, 17, 2.8, [0.42, 0.4, 0.34]); pool(6.4, 16.6, 3.0, [0.42, 0.4, 0.34]); pool(0, 20, 3, [0.2, 0.18, 0.15]);
  // パーティールーム：ピンクと水色のネオン、ステージの真ん中
  pool(15.5, 5, 6, [0.4, 0.06, 0.3]); pool(29, 18, 6, [0.04, 0.3, 0.38]); pool(29, 5, 4.5, [0.05, 0.22, 0.32]); pool(15.5, 18.5, 4.5, [0.32, 0.05, 0.26]);
  pool(STAGE.x, STAGE.z, 3.2, [0.28, 0.24, 0.32]);
  // バックルーム：ところどころ蛍光灯が弱い（暗いむら）
  x.globalCompositeOperation = 'multiply';
  for (const [wx, wz] of [[-27, -18], [-17, -6], [-30, -4], [-14, -15]]) pool(wx, wz, 3.5, [0.55, 0.55, 0.55]);
  }
  x.globalCompositeOperation = 'source-over';
  // ぼかす（小さくしてから戻す）
  const s1 = document.createElement('canvas'); s1.width = W / 6; s1.height = H / 6;
  s1.getContext('2d').drawImage(c, 0, 0, s1.width, s1.height);
  const out = document.createElement('canvas'); out.width = 256; out.height = 256;
  const o = out.getContext('2d'); o.imageSmoothingEnabled = true; o.drawImage(s1, 0, 0, 256, 256);
  return R.setLightMap(out, -HALF_W, -HALF_D, MAP_W, MAP_D);
}
// 遊ぶマップを切りかえる（見た目・光の地図・当たり判定）。はじめは「施設」
function setClientMap(id) {
  if (!MAPS[id]) id = 'lab';
  if (!SCENES[id]) SCENES[id] = buildScene(id);
  if (!LIGHTMAPS[id]) LIGHTMAPS[id] = makeLightMap(id);
  useMap(id);
  staticDraws = SCENES[id];
  R.useLightMap(LIGHTMAPS[id]);
  S.mapId = id;
}
setClientMap('lab');

// ---- ロビーの部屋（バックルーム風の待機室）----
TEX.monitor = R.texture(monitorTex());
TEX.readyCount = R.texture(readyTex(0, 0));
TEX.led = R.texture(ledBoardTex(null));
TEX.tablet = R.texture(tabletTex());
const LMAT = {
  deskTop: { c: [0.32, 0.25, 0.18], s: 0.5, h: 50, r: 0.2 },
  desk: { c: [0.42, 0.33, 0.24], s: 0.4, h: 40, r: 0.15 },
  screen: useTex({ c: [1, 1, 1], u: 1, ns: 1 }, 'pcScreen'),
  monitor: { c: [1, 1, 1], u: 1, ns: 1, tex: TEX.monitor },
  ready: { c: [1, 1, 1], u: 1, ns: 1, tex: TEX.readyCount },
  led: { c: [1, 1, 1], u: 1, ns: 1, tex: TEX.led },
  tablet: { c: [1, 1, 1], u: 1, ns: 1, tex: TEX.tablet },
  crt: { c: [0.1, 0.1, 0.11], s: 0.6, h: 60, r: 0.3 },
  crtGlass: { c: [0.06, 0.08, 0.07], s: 1.3, h: 140, r: 1.0, e: [0.02, 0.05, 0.035] },
  marker: { c: [0.95, 0.75, 0.2], u: 1, a: 0.5, ns: 1 },
  chair: { c: [0.44, 0.3, 0.2], s: 0.4, h: 40, r: 0.15 },
  book: useTex({ c: [1, 1, 1], s: 0.2, h: 20, r: 0.05, ns: 1, e: [0.12, 0.11, 0.09] }, 'book'),
  bookCover: { c: [0.55, 0.12, 0.1], s: 0.5, h: 40, r: 0.15 },
};
// ---- ロビーのショップ：西の壁に埋めこんだ売り場（2026-12-24。ユーザー：「安っぽい。壁にショップが埋め込まれている感じで。ロビーの雰囲気に合うように」）----
//  前は壁ぎわに置いた赤い台だった。今は壁に穴をあけ（LOBBY_SHOP の z0〜z1・高さ oh）、奥行き約1.6m の小部屋に品物を並べる：
//  真ん中は穴あきボードに5丁の麻酔銃（お店の銃の色）と値札、左の棚にロビーの帽子、右の棚に監視員の装備（マネキンの頭にかぶせる）・
//  表彰の盾・ボンベ・段ボール。手前はステンレスのカウンター（レジの画面・呼び鈴・前のうね・足もとの黄色と黒のしま）。
//  入口は黒い鉄の枠と黄色と黒のしま、上に少し下りた巻き上げシャッター、その上に光る看板「SHOP / SUPPLY & GEAR」。中は暖かい光（lobbyShopLight）。
//  品物はつくるときに1回だけ描いて（drawTranqGun・drawShopShowcase を「まとめる係」に渡す）、素材ごとに1つの形にする（描く回数を増やさない）
const SM = {
  floor: { c: [0.15, 0.15, 0.16], s: 0.35, h: 30, r: 0.1 },
  wall: { c: [0.2, 0.21, 0.23], s: 0.25, h: 25, r: 0.05 },
  seam: { c: [0.12, 0.13, 0.14], s: 0.2, h: 20 },
  ceil: { c: [0.11, 0.11, 0.12], s: 0.1, h: 10 },
  frame: { c: [0.13, 0.14, 0.15], s: 0.9, h: 70, r: 0.35 },
  shutter: { c: [0.6, 0.62, 0.64], s: 1.2, h: 90, r: 0.45 },
  shutterDk: { c: [0.42, 0.44, 0.46], s: 0.9, h: 70, r: 0.3 },
  chrome: { c: [0.8, 0.81, 0.83], s: 1.8, h: 160, r: 0.8 },
  counter: { c: [0.23, 0.24, 0.26], s: 0.8, h: 60, r: 0.3 },
  top: { c: [0.5, 0.52, 0.54], s: 1.5, h: 130, r: 0.6 },
  rib: { c: [0.3, 0.31, 0.33], s: 0.9, h: 60, r: 0.3 },
  bumper: { c: [0.05, 0.05, 0.05], s: 0.3, h: 20 },
  shelf: { c: [0.52, 0.39, 0.25], s: 0.4, h: 30, r: 0.1 },
  upright: { c: [0.16, 0.17, 0.19], s: 0.9, h: 70, r: 0.3 },
  bust: { c: [0.88, 0.88, 0.86], s: 0.35, h: 25, r: 0.05 },
  card: { c: [0.6, 0.45, 0.28], s: 0.12, h: 10 },
  tape: { c: [0.78, 0.66, 0.42], s: 0.3, h: 20 },
  tank: { c: [0.9, 0.74, 0.1], s: 1.0, h: 90, r: 0.3 },
  gold: { c: [0.86, 0.62, 0.16], s: 1.5, h: 140, r: 0.7 },
  silver: { c: [0.7, 0.72, 0.76], s: 1.5, h: 140, r: 0.7 },
  bronze: { c: [0.62, 0.36, 0.18], s: 1.3, h: 120, r: 0.5 },
  plaque: { c: [0.06, 0.08, 0.16], s: 0.6, h: 50, r: 0.2 },
  led: { c: [1, 0.93, 0.8], e: [1, 0.9, 0.75], u: 1, ns: 1 },
  mat: { c: [0.07, 0.07, 0.08], s: 0.2, h: 12 },
  matLine: { c: [0.9, 0.7, 0.1], s: 0.3, h: 20 },
  sign: useTex({ c: [1, 1, 1], u: 1, ns: 1 }, 'shopSign'),
  peg: useTex({ c: [1, 1, 1], s: 0.15, h: 12, ns: 1 }, 'pegboard'),
  hazard: useTex({ c: [1, 1, 1], s: 0.3, h: 20, ns: 1 }, 'shopHazard'),
  scr: useTex({ c: [1, 1, 1], u: 1, ns: 1 }, 'sign:shopscr'),
  tags: useTex({ c: [1, 1, 1], s: 0.2, h: 16, ns: 1 }, 'shopTags'),
};
let shopDrawN = 0;
function buildShop(add, hw, T) {
  const n0 = lobbyDraws.length;
  const S = LOBBY_SHOP, zc = (S.z0 + S.z1) / 2, wd = S.z1 - S.z0;
  const xo = -hw - T, xi = -hw, bk = S.back, dep = xo - bk, xm = (xo + bk) / 2, sx = -hw - T / 2;
  const bat = makeBatcher(), TAG = makeAtlas(SM.tags, 4, 8);
  const A = (mesh, xf, mat) => {
    if (bat.ok(mat)) { if (mesh === 'box') return bat.box(xf, mat); if (TMPL[mesh]) return bat.geo(mesh, xf, mat); }
    add(mesh, xf, mat);
  };
  const CAP = { draw: (mesh, m, mat) => A(mesh, { m }, mat) };   // drawTranqGun・drawShopShowcase の描くものを、まとめる係へ
  const box = (x, y, z, w, h, d, mat) => A('box', new Xf().t(x, y, z).s(w, h, d), mat);
  const tag = (x, y, z, id, k = 1) => { const i = SHOP_TAGS.indexOf(id); if (i >= 0) TAG.quad(new Xf().t(x, y, z).ry(Math.PI / 2).s(0.13 * k, 0.065 * k, 1), i, false); };
  // 小部屋：床・天井・奥の壁・横の壁（縦のつなぎ目）
  box(xm, -0.05, zc, dep + 0.02, 0.1, wd + 0.2, SM.floor);
  box(xm, S.top + 0.05, zc, dep + 0.02, 0.1, wd + 0.2, SM.ceil);
  box(bk - 0.05, S.top / 2, zc, 0.1, S.top + 0.1, wd + 0.2, SM.wall);
  for (const z of [S.z0 - 0.05, S.z1 + 0.05]) box(xm, S.top / 2, z, dep + 0.02, S.top + 0.1, 0.1, SM.wall);
  for (const z of [S.z0 + 0.004, S.z1 - 0.004]) for (let x = bk + 0.5; x < xo - 0.1; x += 0.5) box(x, S.top / 2, z, 0.014, S.top, 0.008, SM.seam);
  // 天井の光（手前と奥の帯）・品物を照らす小さなスポット
  box(xo - 0.5, S.top - 0.012, zc, 0.07, 0.02, wd - 0.2, SM.led);
  box(bk + 0.08, S.top - 0.03, zc, 0.05, 0.03, wd - 0.1, SM.led);
  for (const dz of [-0.55, 0, 0.55]) {
    A('cyl', new Xf().t(bk + 0.75, S.top - 0.13, zc + dz).s(0.08, 0.13, 0.08), SM.frame);
    A('cyl', new Xf().t(bk + 0.75, S.top - 0.135, zc + dz).s(0.06, 0.01, 0.06), SM.led);
  }
  // 壁の穴の内がわ（左右と上）は黒い鉄の板でふさぐ（壁紙の黄色が見えないように）
  for (const z of [S.z0 + 0.006, S.z1 - 0.006]) box(sx, S.oh / 2, z, T + 0.004, S.oh, 0.012, SM.frame);
  box(sx, S.oh - 0.006, zc, T + 0.004, 0.012, wd, SM.frame);
  // 巻き上げシャッター：壁の裏の巻き取り箱・左右のレール・少し下りた板と下のバー
  box(xo - 0.17, (S.oh + S.top) / 2, zc, 0.34, S.top - S.oh + 0.02, wd, SM.shutterDk);
  for (const z of [S.z0 + 0.035, S.z1 - 0.035]) box(sx, S.oh / 2, z, 0.08, S.oh, 0.07, SM.frame);
  for (let i = 0; i < 4; i++) box(sx, S.oh - 0.03 - i * 0.06, zc, 0.035, 0.054, wd - 0.08, i % 2 ? SM.shutterDk : SM.shutter);
  box(sx, S.oh - 0.27, zc, 0.07, 0.05, wd - 0.08, SM.frame);
  for (const dz of [-0.9, 0.9]) box(sx + 0.05, S.oh - 0.3, zc + dz, 0.04, 0.03, 0.16, SM.chrome);
  // 入口の枠（黒い鉄）と、上の黄色と黒のしま
  for (const z of [S.z0 - 0.07, S.z1 + 0.07]) box(xi + 0.03, (S.oh + 0.14) / 2, z, 0.06, S.oh + 0.14, 0.14, SM.frame);
  box(xi + 0.03, S.oh + 0.07, zc, 0.06, 0.14, wd + 0.28, SM.frame);
  add('quad', new Xf().t(xi + 0.062, S.oh + 0.07, zc).ry(Math.PI / 2).s(wd + 0.2, 0.1, 1), SM.hazard);
  // 光る看板「SHOP」と、カウンターを照らす小さなライト
  const sy = S.oh + 0.75;
  box(xi + 0.07, sy, zc, 0.14, 0.92, wd + 0.3, SM.frame);
  add('quad', new Xf().t(xi + 0.142, sy, zc).ry(Math.PI / 2).s(wd + 0.18, (wd + 0.18) / 4, 1), SM.sign);
  for (const dz of [-1.0, 0, 1.0]) {
    box(xi + 0.12, sy - 0.5, zc + dz, 0.05, 0.08, 0.05, SM.frame);
    A('cyl', new Xf().t(xi + 0.16, sy - 0.6, zc + dz).s(0.09, 0.08, 0.09), SM.frame);
    A('cyl', new Xf().t(xi + 0.16, sy - 0.605, zc + dz).s(0.07, 0.01, 0.07), SM.led);
  }
  // カウンター：鉄の箱（前に縦のうね）・ステンレスの天板・前のゴムのへり・足もとのしま
  const cx0 = xo + 0.05, cx1 = xi + 0.34;
  box((cx0 + cx1) / 2, 0.49, zc, cx1 - cx0, 0.98, wd - 0.14, SM.counter);
  for (let z = S.z0 + 0.22; z < S.z1 - 0.15; z += 0.2) box(cx1 + 0.008, 0.6, z, 0.016, 0.72, 0.05, SM.rib);
  box((cx0 + cx1) / 2 + 0.04, 1.005, zc, cx1 - cx0 + 0.16, 0.05, wd - 0.08, SM.top);
  box(cx1 + 0.125, 0.995, zc, 0.03, 0.06, wd - 0.08, SM.bumper);
  add('quad', new Xf().t(cx1 + 0.018, 0.1, zc).ry(Math.PI / 2).s(wd - 0.16, 0.14, 1), SM.hazard);
  // カウンターの上：レジの画面（品物の一覧）・呼び鈴
  {
    const z = S.z1 - 0.55, F = new Xf().t(xi - 0.02, 1.25, z).rz(0.35);
    box(xi - 0.02, 1.047, z, 0.18, 0.035, 0.22, SM.frame);
    box(xi - 0.05, 1.12, z, 0.04, 0.13, 0.05, SM.frame);
    A('box', F.clone().s(0.035, 0.22, 0.3), SM.frame);
    add('quad', F.clone().t(0.019, 0, 0).ry(Math.PI / 2).s(0.27, 0.19, 1), SM.scr);
  }
  {
    const z = S.z0 + 0.5, x = xi + 0.05;
    A('cyl', new Xf().t(x, 1.03, z).s(0.1, 0.014, 0.1), SM.frame);
    A('sphere', new Xf().t(x, 1.046, z).s(0.085, 0.07, 0.085), SM.chrome);
    A('cyl', new Xf().t(x, 1.075, z).s(0.016, 0.02, 0.016), SM.chrome);
  }
  // 奥の真ん中：穴あきボードに10丁の銃（2列×5段。お店の銃の色）と、銃の下の値札
  const pz0 = S.z0 + 0.92, pz1 = S.z1 - 0.92, pzc = (pz0 + pz1) / 2, pw = pz1 - pz0, cw = pw / 2;
  // 銃は形ごとに長さがちがうので、いちばん長い銃が1列に入る大きさ GK にそろえ、1丁ずつ列のまん中に置く（gunExtent）
  const GK = Math.min(0.62, (cw - 0.05) / Math.max(...SHOP_GUNS.map((id) => { const e = gunExtent(id); return e[1] - e[0]; })));
  add('quad', new Xf().t(bk + 0.004, 1.78, pzc).ry(Math.PI / 2).s(pw, 1.6, 1), SM.peg);
  for (const z of [pz0 - 0.02, pz1 + 0.02]) box(bk + 0.02, 1.78, z, 0.04, 1.64, 0.04, SM.frame);
  for (const y of [0.97, 2.59]) box(bk + 0.02, y, pzc, 0.04, 0.04, pw + 0.08, SM.frame);
  box(bk + 0.015, 1.78, pzc, 0.02, 1.6, 0.02, SM.frame);   // 2列の間の細い仕切り
  SHOP_GUNS.forEach((id, i) => {
    const e = gunExtent(id), col = i % 2, y = 2.4 - Math.floor(i / 2) * 0.3, z = pz0 + col * cw + cw / 2 - ((e[0] + e[1]) / 2) * GK;
    for (const lz of [0.05, 0.45]) A('cyl', new Xf().t(bk + 0.075, y - 0.078 * GK, z + lz * GK).rz(Math.PI / 2).s(0.012, 0.07, 0.012), SM.chrome);
    drawTranqGun(CAP, new Xf().t(bk + 0.075, y, z).s(GK), true, id);   // 細かい部品まで（1回だけ描いてまとめる）
    tag(bk + 0.012, y - 0.105, z + 0.25 * GK, id, 0.8);   // 値札は銃の下
  });
  // 左右の棚（左：ロビーの帽子、右：監視員の装備）。マネキンの頭にかぶせて、前のへりに値札
  const H = SHOWCASE_HEAD;
  const BK = 0.8;   // マネキンの頭の大きさ（1段に3つ並べるので少し小さく）
  const bust = (x, y, z, id) => {
    A('cyl', new Xf().t(x, y, z).s(0.13, 0.016, 0.13), SM.frame);
    A('cyl', new Xf().t(x, y + 0.016, z).s(0.07, 0.09, 0.07), SM.bust);
    const head = new Xf().t(x, y + 0.106 + H.top * 0.92 * BK, z).ry(Math.PI / 2).s(BK);
    add('sphere', head.clone().s(H.side * 2, H.top * 2, H.front * 2), SM.bust);
    if (id) drawShopShowcase(CAP, id, head, 0);
  };
  const plaque = (x, y, z, mat) => {
    const f = new Xf().t(x, y, z).ry(Math.PI / 2).rx(-0.12);
    A('box', f.clone().t(0, 0.12, 0).s(0.2, 0.25, 0.02), mat);
    A('box', f.clone().t(0, 0.12, 0.011).s(0.15, 0.19, 0.006), SM.plaque);
    A('box', f.clone().t(0, 0.15, 0.016).s(0.06, 0.06, 0.004), mat);
  };
  const crate = (x, y, z, w, h, d) => { box(x, y + h / 2, z, w, h, d, SM.card); box(x, y + h + 0.002, z, w + 0.004, 0.006, 0.06, SM.tape); };
  const unit = (z0, z1, rows) => {
    const zc2 = (z0 + z1) / 2, w = z1 - z0;
    for (const z of [z0, z1]) box(bk + 0.36, (S.top - 0.15) / 2, z, 0.03, S.top - 0.15, 0.03, SM.upright);
    [0.42, 1.02, 1.6, 2.15].forEach((y, r) => {
      box(bk + 0.19, y, zc2, 0.38, 0.03, w, SM.shelf);
      box(bk + 0.385, y - 0.012, zc2, 0.012, 0.05, w, SM.upright);
      rows[r](y + 0.015, zc2, w);
    });
  };
  const two = (a, b) => (y, z, w) => { for (const [id, dz] of [[a, -w / 4], [b, w / 4]]) { if (!id) continue; if (typeof id === 'function') id(y, z + dz); else { bust(bk + 0.2, y, z + dz, id); tag(bk + 0.397, y - 0.012, z + dz, id); } } };
  const three = (ids) => (y, z, w) => ids.forEach((id, j) => { const dz = (j - (ids.length - 1) / 2) * (w / 3 + 0.02); bust(bk + 0.2, y, z + dz, id); tag(bk + 0.397, y - 0.012, z + dz, id, 0.85); });
  unit(S.z0 + 0.06, S.z0 + 0.86, SHOP_HAT_ROWS.map(three));
  unit(S.z1 - 0.86, S.z1 - 0.06, [
    (y, z) => { for (const dz of [-0.28, -0.12]) A('cyl', new Xf().t(bk + 0.18, y, z + dz).s(0.13, 0.38, 0.13), SM.tank); crate(bk + 0.19, y, z + 0.2, 0.28, 0.24, 0.26); },
    two((y, z) => { plaque(bk + 0.2, y, z - 0.05, SM.gold); plaque(bk + 0.14, y, z + 0.1, SM.silver); }, (y, z) => plaque(bk + 0.2, y, z, SM.bronze)),
    three(SHOP_GEAR_ROWS[0]), (y, z, w) => { two(...SHOP_GEAR_ROWS[1])(y, z - w * 0.1, w * 0.8); crate(bk + 0.2, y, z + w * 0.36, 0.18, 0.16, 0.16); },
  ]);
  // 床にも段ボール（カウンターのうしろ）
  crate(bk + 0.75, 0, S.z0 + 0.3, 0.4, 0.34, 0.36); crate(bk + 0.7, 0.34, S.z0 + 0.32, 0.32, 0.26, 0.3);
  crate(bk + 0.8, 0, S.z1 - 0.32, 0.36, 0.3, 0.34);
  // 部屋の側の床：カウンターの前のゴムマット（黄色いふち）
  box(xi + 0.95, 0.006, zc, 0.95, 0.012, wd - 0.3, SM.mat);
  for (const z of [S.z0 + 0.17, S.z1 - 0.17]) box(xi + 0.95, 0.008, z, 0.95, 0.014, 0.05, SM.matLine);
  box(xi + 1.405, 0.008, zc, 0.05, 0.014, wd - 0.3, SM.matLine);
  bat.flush((name, g, mat) => { R.addMesh('lobby:shop' + name, g); add('lobby:shop' + name, new Xf(), mat); });
  TAG.flush((name, g, mat) => { R.addMesh('lobby:' + name, g); add('lobby:' + name, new Xf(), mat); }, 'shoptags');
  shopDrawN = lobbyDraws.length - n0;
}
// ショップの中の暖かい光（ロビーで毎フレーム。品物と、カウンターの前の床を照らす）
function lobbyShopLight(lights, cam) {
  const S = LOBBY_SHOP, zc = (S.z0 + S.z1) / 2;
  lights.push({ x: S.back + 0.9, y: 2.35, z: zc, r: 4.6, c: [0.9, 0.76, 0.52], d: Math.hypot(S.back - cam.pos[0], zc - cam.pos[2]) - 6 });
}
const lobbyDraws = [];
(function buildLobby() {
  const add = (mesh, xf, mat) => lobbyDraws.push([mesh, xf.m, mat]);
  const hw = LOBBY.hw, hd = LOBBY.hd, T = 0.3;
  add('box', new Xf().t(0, -0.05, 0).s(hw * 2, 0.1, hd * 2), ZM.back.floor);
  add('box', new Xf().t(0, WALL_H + 0.05, 0).s(hw * 2, 0.1, hd * 2), ZM.back.ceil);
  add('box', new Xf().t(0, WALL_H / 2, hd + T / 2).s(hw * 2 + T * 2, WALL_H, T), ZM.back.wall);
  add('box', new Xf().t(0, WALL_H / 2, -hd - T / 2).s(hw * 2 + T * 2, WALL_H, T), ZM.back.wall);
  add('box', new Xf().t(hw + T / 2, WALL_H / 2, 0).s(T, WALL_H, hd * 2), ZM.back.wall);
  // 西の壁：ショップの穴（LOBBY_SHOP の z0〜z1・高さ oh）をあけて3つに分ける
  {
    const S = LOBBY_SHOP, x = -hw - T / 2;
    add('box', new Xf().t(x, WALL_H / 2, (S.z0 - hd) / 2).s(T, WALL_H, S.z0 + hd), ZM.back.wall);
    add('box', new Xf().t(x, WALL_H / 2, (S.z1 + hd) / 2).s(T, WALL_H, hd - S.z1), ZM.back.wall);
    add('box', new Xf().t(x, (S.oh + WALL_H) / 2, (S.z0 + S.z1) / 2).s(T, WALL_H - S.oh, S.z1 - S.z0), ZM.back.wall);
  }
  buildShop(add, hw, T);
  for (let x = -6; x <= 6; x += 4) for (const z of [-3, 1.5]) {
    add('box', new Xf().t(x, WALL_H - 0.03, z).s(1.3, 0.06, 0.66), MAT.frame);
    add('box', new Xf().t(x, WALL_H - 0.065, z).s(1.2, 0.02, 0.56), MAT.ceilWarm);
  }
  for (const b of LOBBY_BOXES) {
    if (b.kind === 'desk') {
      add('box', new Xf().t(b.x, 0.74, b.z).s(b.w, 0.06, b.d), LMAT.deskTop);
      for (const sx of [-1, 1]) add('box', new Xf().t(b.x + sx * (b.w / 2 - 0.08), 0.36, b.z).s(0.08, 0.72, b.d - 0.06), LMAT.desk);
      // ブラウン管のモニターとキーボード
      add('box', new Xf().t(b.x, 1.05, b.z + 0.05).s(0.62, 0.5, 0.5), LMAT.crt);
      add('quad', new Xf().t(b.x, 1.07, b.z - 0.205).ry(Math.PI).s(0.5, 0.38, 1), LMAT.screen);
      add('box', new Xf().t(b.x, 0.79, b.z - 0.25).s(0.6, 0.03, 0.2), MAT.dark);
      // いす
      add('box', new Xf().t(b.x, 0.46, b.z - 0.85).s(0.5, 0.08, 0.5), MAT.dark);
      add('box', new Xf().t(b.x, 0.75, b.z - 1.08).s(0.5, 0.55, 0.06), MAT.dark);
      add('cyl', new Xf().t(b.x, 0.0, b.z - 0.85).s(0.08, 0.44, 0.08), MAT.metal);
    } else if (b.kind === 'tvwall') {
      // 電光掲示板：奥の壁に大きく取りつけ、下に黒い台（各プレイヤーの準備・監視員希望と案内を出す）
      add('box', new Xf().t(b.x, 0.6, b.z + 0.02).s(b.w, 1.2, b.d - 0.04), MAT.dark);
      const bw = 5.9, bh = bw * (384 / 1024), by = 2.5;
      add('box', new Xf().t(b.x, by, LOBBY.hd - 0.07).s(bw + 0.26, bh + 0.26, 0.14), MAT.dark);
      add('quad', new Xf().t(b.x, by, LOBBY.hd - 0.142).ry(Math.PI).s(bw, bh, 1), LMAT.led);
    } else if (b.kind === 'chairpile') {
      // 積み上がった古いいす
      let seed = 7;
      const r = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
      for (let i = 0; i < 16; i++) {
        const cx = b.x + (r() - 0.5) * (b.w - 0.5), cz = b.z + (r() - 0.5) * (b.d - 0.5), cy = 0.2 + r() * (b.h - 0.3);
        const f = new Xf().t(cx, cy, cz).ry(r() * 6.28).rx((r() - 0.5) * 1.6).rz((r() - 0.5) * 1.2);
        add('box', f.clone().s(0.45, 0.04, 0.42), LMAT.chair);
        add('box', f.clone().t(0, 0.25, -0.2).s(0.45, 0.45, 0.04), LMAT.chair);
        for (const [lx, lz] of [[-0.2, -0.18], [0.2, -0.18], [-0.2, 0.18], [0.2, 0.18]]) add('box', f.clone().t(lx, -0.22, lz).s(0.03, 0.42, 0.03), LMAT.chair);
      }
    } else if (b.kind === 'lectern') {
      // 遊び方の本をのせた書見台（部屋の中央を向く）
      add('box', new Xf().t(b.x, 0.03, b.z).s(0.6, 0.06, 0.45), LMAT.desk);
      add('box', new Xf().t(b.x, 0.5, b.z + 0.05).s(0.12, 0.95, 0.12), LMAT.desk);
      const top = new Xf().t(b.x, 1.02, b.z).rx(-0.45);   // 奥が高く、手前（読む人の側）が低い
      add('box', top.clone().s(0.7, 0.05, 0.5), LMAT.deskTop);
      add('box', top.clone().t(0, 0.035, 0).s(0.62, 0.025, 0.42), LMAT.bookCover);
      add('quad', top.clone().t(0, 0.05, 0).ry(Math.PI).rx(-Math.PI / 2).s(0.58, 0.4, 1), LMAT.book);
    } else if (b.kind === 'tabstand') {
      // 記録のタブレット（細い台の上に、部屋の中央を向けて斜めに置く）
      add('box', new Xf().t(b.x, 0.03, b.z).s(0.45, 0.06, 0.4), MAT.dark);
      add('cyl', new Xf().t(b.x, 0.05, b.z + 0.05).s(0.06, 0.95, 0.06), MAT.metal);
      const top = new Xf().t(b.x, 1.04, b.z).rx(-0.55);
      add('box', top.clone().s(0.5, 0.03, 0.36), MAT.dark);
      add('quad', top.clone().t(0, 0.02, 0).ry(Math.PI).rx(-Math.PI / 2).s(0.44, 0.31, 1), LMAT.tablet);
    } else if (b.kind === 'shop') {
      // ショップのカウンター：buildShop で描く（ここは当たり判定だけ）
    } else if (b.kind === 'pedestal') {
      // 準備できた人数の表示台
      add('cyl', new Xf().t(b.x, 0, b.z).s(0.55, 0.9, 0.55), MAT.dark);
      add('box', new Xf().t(b.x, 1.12, b.z).rx(-0.5).s(0.6, 0.42, 0.06), MAT.dark);
      add('quad', new Xf().t(b.x, 1.12, b.z).rx(-0.5).t(0, 0, 0.032).s(0.54, 0.36, 1), LMAT.ready);
      add('quad', new Xf().t(b.x, 1.12, b.z).ry(Math.PI).rx(-0.5).t(0, 0, 0.032).s(0.54, 0.36, 1), LMAT.ready);
    } else propBox(add, b);
  }
  // 壁の看板
  add('quad', new Xf().t(-hw + 0.008, 2.3, 1.1).ry(Math.PI / 2).s(2.0, 1.0, 1), signMat('lobby'));   // ショップの穴の右どなり（少しはなす）
  add('quad', new Xf().t(LOBBY_PC.x - 4.1, 2.4, hd - 0.008).ry(Math.PI).s(1.5, 0.75, 1), signMat('setting'));
  add('quad', new Xf().t(LOBBY_BOOK.x, 2.2, hd - 0.008).ry(Math.PI).s(1.5, 0.75, 1), signMat('howto'));
  add('quad', new Xf().t(LOBBY_TABLET.x, 2.2, hd - 0.008).ry(Math.PI).s(1.3, 0.65, 1), signMat('records'));

  add('quad', new Xf().t(hw - 0.008, 2.3, -2.5).ry(-Math.PI / 2).s(1.6, 0.8, 1), signMat('tolab'));
  add('quad', new Xf().t(4, 2.0, -hd + 0.008).s(1.4, 0.7, 1), signMat('disinfect'));
})();
let ledKey = '';
function updateMonitor() {
  const lb = S.lobby;
  if (!lb) return;
  const act = lb.players.filter((p) => p.conn);
  const s = lb.settings;
  const pl = { easy: 'イージー', normal: 'ノーマル', hard: 'ハード', custom: 'カスタム' }[s.preset];
  R.updateTexture(TEX.readyCount, readyTex(act.filter((p) => p.ready).length, act.length));
  const key = JSON.stringify([ROOM, s.map, act.map((p) => [p.name, p.ready, p.ww])]);
  if (key === ledKey) return;
  ledKey = key;
  R.updateTexture(TEX.led, ledBoardTex({
    room: ROOMS ? ROOM : '',
    map: (MAP_LIST.find((m) => m.id === s.map) || MAP_LIST[0]).en,
    players: act.map((p) => ({ name: p.name, ready: p.ready, ww: p.ww })),
    ready: act.filter((p) => p.ready).length, total: act.length, solo: !OFFLINE && act.length === 1,
  }));
}

// ---- 暴発の照明（音楽系だけ。症状ごとに光り方と位置が違う） ----
const MUSIC = { dance: 1, moonwalk: 1, breakdance: 1, beatbox: 1 };
// 丘の上の人の暴発の光：いつもの光を作ってから、地面の高さだけ上げる
function stageFxG(c, sym, ts, lights, fx, cam) {
  const gy = c.gy || 0, n = [fx.balls.length, fx.beams.length, fx.spots.length, fx.rings.length, fx.cans.length, lights.length];
  stageFx(c, sym, ts, lights, fx, cam);
  if (!gy) return;
  for (let i = n[0]; i < fx.balls.length; i++) fx.balls[i].y += gy;
  for (let i = n[1]; i < fx.beams.length; i++) { const b = fx.beams[i]; b.from = [b.from[0], b.from[1] + gy, b.from[2]]; b.to = [b.to[0], b.to[1] + gy, b.to[2]]; }
  for (let i = n[2]; i < fx.spots.length; i++) fx.spots[i].y = gy;
  for (let i = n[3]; i < fx.rings.length; i++) fx.rings[i].y = gy;
  for (let i = n[4]; i < fx.cans.length; i++) { const k = fx.cans[i]; k.y += gy; k.aim = [k.aim[0], k.aim[1] + gy, k.aim[2]]; }
  for (let i = n[5]; i < lights.length; i++) lights[i].y += gy;
}
function stageFx(c, sym, ts, lights, fx, cam) {
  const fxX = Math.sin(c.yaw), fzZ = Math.cos(c.yaw);
  const d = Math.hypot(c.x - cam.pos[0], c.z - cam.pos[2]);
  if (sym === 'dance') {
    // ミラーボール：天井から下がった玉と、床を回る色の光
    const by = 2.95;
    fx.balls.push({ x: c.x, y: by, z: c.z, t: ts });
    for (let i = 0; i < 4; i++) {
      const a = ts * 1.3 + i * Math.PI / 2, rr = 1.3 + 0.5 * Math.sin(ts * 0.9 + i);
      const sx = c.x + Math.cos(a) * rr, sz = c.z + Math.sin(a) * rr;
      const col = HSV((i / 4 + ts * 0.12) % 1, 0.85, 1);
      fx.spots.push({ x: sx, z: sz, r: 0.55, c: col, a: 0.45 });
      fx.beams.push({ from: [c.x, by, c.z], to: [sx, 0, sz], r: 0.5, c: col, a: 0.07 });
      if (i % 2 === 0) lights.push({ x: sx, y: 1.2, z: sz, r: 2.6, c: col.map((v) => v * 0.55), d });
    }
  } else if (sym === 'moonwalk') {
    // 正面上からの白いスポットライト
    const src = [c.x + fxX * 2.2, WALL_H - 0.16, c.z + fzZ * 2.2];
    fx.beams.push({ from: src, to: [c.x, 0, c.z], r: 1.0, c: [1, 0.95, 0.85], a: 0.12 });
    fx.spots.push({ x: c.x, z: c.z, r: 1.1, c: [1, 0.96, 0.88], a: 0.22 });
    fx.cans.push({ x: src[0], y: src[1], z: src[2], aim: [c.x, 0.8, c.z], c: [1, 0.95, 0.85] });
    lights.push({ x: c.x + fxX * 1.4, y: 2.4, z: c.z + fzZ * 1.4, r: 4.2, c: [0.75, 0.72, 0.64], d });
  } else if (sym === 'breakdance') {
    // 床からのアップライトが点滅
    const strobe = Math.floor(ts * 8) % 2 ? 1 : 0.3;
    const cols = [[1, 0.2, 0.2], [0.2, 0.5, 1], [0.2, 1, 0.4], [1, 0.3, 1]];
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4 + ts * 0.4;
      const px = c.x + Math.cos(a) * 1.4, pz = c.z + Math.sin(a) * 1.4;
      const col = cols[(i + Math.floor(ts * 2)) % 4];
      fx.beams.push({ from: [px, 0.08, pz], to: [c.x + (px - c.x) * 0.15, 3.3, c.z + (pz - c.z) * 0.15], r: 0.5, c: col, a: 0.12 * strobe, up: true });
      fx.cans.push({ x: px, y: 0.1, z: pz, aim: [c.x + (px - c.x) * 0.15, 3.3, c.z + (pz - c.z) * 0.15], c: col.map((v) => v * strobe) });
    }
    fx.spots.push({ x: c.x, z: c.z, r: 1.6, c: [1, 1, 1], a: 0.12 * strobe });
    lights.push({ x: c.x, y: 0.4, z: c.z, r: 3.0, c: HSV((ts * 0.5) % 1, 0.85, 0.8 * strobe), d });
  } else if (sym === 'beatbox') {
    // 背後からの光が拍に合わせて脈打つ
    const bt = (ts * 2.5) % 1, pulse = Math.exp(-bt * 5);
    const src = [c.x - fxX * 1.2, WALL_H - 0.16, c.z - fzZ * 1.2];
    const col = [0.55, 0.3, 1];
    fx.beams.push({ from: src, to: [c.x + fxX * 0.3, 0, c.z + fzZ * 0.3], r: 1.1, c: col, a: 0.06 + 0.12 * pulse });
    fx.cans.push({ x: src[0], y: src[1], z: src[2], aim: [c.x, 1, c.z], c: col.map((v) => v * (0.4 + 0.6 * pulse)) });
    fx.rings.push({ x: c.x, z: c.z, r: 0.5 + bt * 2.4, c: [0.5, 0.8, 1], a: (1 - bt) * 0.6 });
    lights.push({ x: c.x - fxX * 0.9, y: 1.9, z: c.z - fzZ * 0.9, r: 3.8, c: col.map((v) => v * (0.35 + 0.8 * pulse)), d });
  }
}
const CAN_MAT = { c: [0.08, 0.08, 0.09], s: 0.8, h: 60, r: 0.4, ns: 1 };
// ---- 監視員の弾（参考：OUTLIER の麻酔銃。ユーザーの希望「ビームではなく、実際に弾が飛んでいる感じ。紫の楕円のエネルギー弾。
//  何かに当たると弾けて、光る紫の点々が四方八方に散る」）
//  当たりはサーバーが撃った時に決める（ラグ補正）。ほかの人の体はいつも少し前（NET.delay）の姿で描くので、弾が着くころに吹っ飛ぶ
const SHOT_SPEED = 42;   // 弾の速さ（m/秒。10m 先まで約0.24秒）
// 弾の色と弾け方（お店の銃で変わる。ユーザーの希望「武器によって音やエフェクトも色も変えて」）：
//  core＝芯、glow＝まわりの光、hot＝光る点、deep＝こい点。dots＝点の数の割合
//  fire＝ほのおの尾・火の粉・けむり、toxic＝ガスの尾・ガスの雲・大きなしみ、ice＝こおりのかけら、bolt＝電気、ring＝にじの輪、gold＝きらきらと金の紙ふぶき
const SHOT_PAL = {
  '': { core: [0.98, 0.9, 1], glow: [0.76, 0.4, 1], hot: [0.92, 0.66, 1], deep: [0.6, 0.3, 1] },   // ふつう：明るい紫（ユーザーの希望「もっと明るめに」）
  ws1: { core: [1, 0.95, 0.72], glow: [1, 0.36, 0.06], hot: [1, 0.72, 0.22], deep: [0.92, 0.2, 0.03], fire: true, dots: 0.7 },   // レッド：ほのおの弾
  ws2: { core: [0.92, 1, 0.7], glow: [0.42, 0.9, 0.12], hot: [0.72, 1, 0.3], deep: [0.26, 0.6, 0.06], toxic: true, dots: 0.6 },   // ミリタリー：どくガスの弾
  ws3: { core: [0.95, 0.99, 1], glow: [0.38, 0.74, 1], hot: [0.82, 0.95, 1], deep: [0.34, 0.6, 0.98], ice: true, bolt: true, dots: 0.6 },   // シルバー：こおりと電気
  ws4: { core: [1, 1, 1], glow: [1, 0.22, 0.8], hot: [0.3, 1, 1], deep: [0.62, 0.22, 1], rainbow: true, ring: true },   // ネオン：にじ色の弾と輪
  ws5: { core: [1, 0.98, 0.86], glow: [1, 0.72, 0.14], hot: [1, 0.9, 0.46], deep: [0.88, 0.56, 0.08], gold: true, dots: 0.7 },   // ゴールド：金色の弾
  // 2026-12-24 にふやした銃：aqua＝しぶき・水たまり・あわ、petal＝花びら、heart＝ハート、hanabi＝花火（色は弾ごと）、shadow＝やみ（黒い芯・すいこまれる粒・黒いけむり）
  ws6: { core: [0.9, 1, 1], glow: [0.16, 0.66, 1], hot: [0.6, 0.95, 1], deep: [0.1, 0.42, 0.95], aqua: true, dots: 0.45 },   // アクア：みずの弾
  ws7: { core: [1, 0.96, 0.98], glow: [1, 0.48, 0.7], hot: [1, 0.8, 0.9], deep: [0.94, 0.4, 0.62], petal: true, dots: 0.25 },   // サクラ：花びらの弾
  ws8: { core: [1, 0.92, 0.97], glow: [1, 0.22, 0.6], hot: [1, 0.58, 0.84], deep: [0.9, 0.08, 0.44], heart: true, dots: 0.45 },   // ピンク：ハートの弾
  ws9: { core: [1, 0.97, 0.88], glow: [1, 0.55, 0.2], hot: [1, 0.82, 0.45], deep: [0.95, 0.4, 0.12], hanabi: true, dots: 0.25 },   // ハナビ：花火の弾
  ws10: { core: [0.62, 0.3, 1], glow: [0.3, 0.05, 0.52], hot: [0.62, 0.22, 1], deep: [0.05, 0.015, 0.08], shadow: true, ringCol: [0.55, 0.15, 1], ring: true, dots: 0.7 },   // シャドウ：やみの弾
};
const HANABI_COLS = [[1, 0.25, 0.3], [0.3, 0.75, 1], [0.45, 1, 0.4], [1, 0.85, 0.3], [0.9, 0.4, 1], [1, 0.55, 0.2]];
const SAKURA_COLS = [[1, 0.62, 0.78], [1, 0.5, 0.7], [0.98, 0.8, 0.88], [0.95, 0.38, 0.6]];
const hanabiCols = (seed) => { const i = Math.floor(seed) % HANABI_COLS.length; return [HANABI_COLS[i], HANABI_COLS[(i + 2 + (Math.floor(seed / 7) % 3)) % HANABI_COLS.length]]; };
const shotPal = (g) => SHOT_PAL[g] || SHOT_PAL[''];
const GOLD_COLS = [[1, 0.8, 0.22], [1, 0.92, 0.55], [0.94, 0.66, 0.1], [1, 0.98, 0.86]];
const shotAt = new Map();   // 監視員ごとの、最後に撃った時刻（体の反動）
function shotFire(m, mine, t) {
  const fx = SHOP_BY_ID[m.g] ? m.g : '';   // 撃った監視員の銃（お店）
  const e = [m.ex, m.ey, m.ez];
  let o;
  if (mine) o = L.muzzle.slice();
  else {
    // ほかの監視員：肩の高さの銃口あたり（体の少し前・右）から
    const dx = e[0] - m.ox, dz = e[2] - m.oz, hl = Math.hypot(dx, dz) || 1, ux = dx / hl, uz = dz / hl;
    o = [m.ox + ux * 0.72 - uz * 0.1, m.oy - 0.08, m.oz + uz * 0.72 + ux * 0.1];
  }
  const dx = e[0] - o[0], dy = e[1] - o[1], dz = e[2] - o[2], len = Math.hypot(dx, dy, dz) || 0.01;
  S.shots.push({ o, e, len, dir: [dx / len, dy / len, dz / len], t0: t, dur: Math.max(25, (len / SHOT_SPEED) * 1000),
    bang: m.b === undefined ? true : !!m.b, person: !!m.hit, fx, seed: Math.random() * 1000, done: false, em: t, snd: (SHOP_BY_ID[fx] || {}).snd });
  S.flashes.push({ kind: 'muzzle', x: o[0], y: o[1], z: o[2], t0: t, life: 110, fx });
}
// 弾けたところ：まぶしい光（とげのような光の筋）と、光る紫の点・こい紫の点が四方八方へ（床に落ちた点はしばらく残る）
function shotBurst(s, t) {
  const pal = shotPal(s.fx), [x, y, z] = s.e;
  const rays = [];
  for (let i = 0; i < 11; i++) { const vy = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - vy * vy); rays.push([Math.cos(a) * r, vy, Math.sin(a) * r, 0.6 + Math.random() * 0.6]); }
  const hc = pal.hanabi ? hanabiCols(s.seed) : null;
  S.flashes.push({ kind: 'burst', x, y, z, t0: t, life: s.person ? 380 : 300, fx: s.fx, rays, big: (s.person ? 1 : 0.75) * (pal.hanabi ? 1.25 : 1), dir: s.dir, seed: s.seed, col: hc && hc[0] });
  // 壁・床に当たったときは、手前（撃った人の側）へはね返るように散らす。人に当たったときは全方向
  const n = s.person ? null : [-s.dir[0], -s.dir[1], -s.dir[2]];
  const dirOut = () => {
    const vy0 = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - vy0 * vy0);
    let vx = Math.cos(a) * r, vy = vy0, vz = Math.sin(a) * r;
    if (n) { const d = vx * n[0] + vy * n[1] + vz * n[2]; if (d < 0) { vx -= 2 * d * n[0]; vy -= 2 * d * n[1]; vz -= 2 * d * n[2]; } }
    return [vx, vy, vz];
  };
  const fl = gyAt(x, z), cnt = Math.round((s.person ? 72 : 48) * (pal.dots || 1));
  for (let i = 0; i < cnt && parts.length < 720; i++) {
    const [vx, vy, vz] = dirOut();
    const sp = 1.4 + Math.random() * 3.8, hot = Math.random() < 0.55;
    const col = pal.rainbow ? HSV(Math.random(), 0.75, 1) : hc ? hc[i & 1] : hot ? pal.hot : pal.deep;
    parts.push({ kind: hot ? 'pglow' : 'pdot', fl, x: x + vx * 0.08, y: y + vy * 0.08, z: z + vz * 0.08, vx: vx * sp, vy: vy * sp + 0.7, vz: vz * sp,
      life: 0, max: 0.6 + Math.random() * 0.8, size: 0.05 + Math.random() * 0.085, grow: 0, g: 4.2, spin: Math.random() * 6, col, splat: pal.toxic ? 2.4 : 1 });
  }
  play('shotHit', x, z, { near: 4, far: 30, g: s.snd, rate: slowRate < 0.9 ? 0.62 : 1 });   // 弾けた音（銃ごと。なければふつうの音）。スローモーションの間は低く
  if (pal.fire) {   // 火の粉が飛んで落ち、黒いけむりが上がる
    for (let i = 0; i < 26 && parts.length < 720; i++) {
      const [vx, vy, vz] = dirOut(), sp = 2 + Math.random() * 4;
      parts.push({ kind: 'spark', fl, x, y, z, vx: vx * sp, vy: vy * sp + 1.5, vz: vz * sp, life: 0, max: 0.5 + Math.random() * 0.7, size: 0.03 + Math.random() * 0.025, grow: 0, g: 7, spin: 0,
        col: Math.random() < 0.5 ? [1, 0.55, 0.1] : [1, 0.85, 0.35] });
    }
    emit('smoke', x, y, z, 7, { speed: 0.5, life: 1.8, size: 0.16, grow: 2.6, vy: 0.55, spread: 0.25, abs: 1 });
  }
  if (pal.toxic) emit('gas', x, y, z, 14, { speed: 1.3, life: 2.6, size: 0.2, grow: 2.8, vy: 0.2, spread: 0.3, abs: 1, col: [0.5, 0.86, 0.2] });   // 緑のガスの雲がしばらく残る
  if (pal.ice) {   // こおりのかけら（細い板がくるくる回って落ち、床に残る）と、白い光の粒
    for (let i = 0; i < 26 && parts.length < 720; i++) {
      const [vx, vy, vz] = dirOut(), sp = 2.2 + Math.random() * 3.6;
      parts.push({ kind: 'shard', fl, x, y, z, vx: vx * sp, vy: vy * sp + 1.2, vz: vz * sp, life: 0, max: 1.2 + Math.random() * 1.0, size: 0.6 + Math.random() * 0.8, grow: 0, g: 7.5,
        spin: Math.random() * 6, ax: Math.random() * 6, col: Math.random() < 0.5 ? [0.82, 0.95, 1] : [0.62, 0.84, 1] });
    }
    emit('spark', x, y, z, 14, { speed: 3, life: 0.3, size: 0.05, col: pal.core, abs: 1 });
  }
  if (pal.gold) {   // 金の紙ふぶきと、ちかちか光る星
    emit('confetti', x, y, z, 34, { speed: 2.6, life: 2.0, size: 0.06, g: 3, vy: 1.7, spread: 0.3, abs: 1, cols: GOLD_COLS });
    emit('twinkle', x, y, z, 20, { speed: 2.4, life: 0.9, size: 0.03, g: 1.2, vy: 0.8, spread: 0.3, abs: 1, col: [1, 0.86, 0.4] });
  }
  const P = (o) => { if (parts.length < 720) parts.push(Object.assign({ fl, x, y, z, life: 0, grow: 0, spin: Math.random() * 6 }, o)); };
  if (pal.aqua) {   // しぶき（のびた水のつぶが落ちて、床で水たまり）と、ゆっくり上がるあわ
    for (let i = 0; i < 42; i++) {
      const [vx, vy, vz] = dirOut(), sp = 1.6 + Math.random() * 3.4;
      P({ kind: 'drop', vx: vx * sp, vy: vy * sp + 1.6, vz: vz * sp, max: 1.4 + Math.random() * 1.2, size: 0.022 + Math.random() * 0.03, g: 9.5,
        col: Math.random() < 0.5 ? [0.55, 0.85, 1] : [0.8, 0.95, 1] });
    }
    for (let i = 0; i < 16; i++) {
      const [vx, vy, vz] = dirOut(), sp = 0.4 + Math.random() * 1.1;
      P({ kind: 'wbub', vx: vx * sp, vy: vy * sp * 0.5 + 0.2, vz: vz * sp, max: 1.4 + Math.random() * 1.4, size: 0.025 + Math.random() * 0.045, g: -0.9 });
    }
  }
  if (pal.petal) {   // 花びらがふわっと広がって、ひらひら落ちる（床にしばらく残る）
    for (let i = 0; i < 46; i++) {
      const [vx, vy, vz] = dirOut(), sp = 1.2 + Math.random() * 3.0;
      P({ kind: 'petal', vx: vx * sp, vy: vy * sp + 1.4, vz: vz * sp, max: 2.6 + Math.random() * 1.6, size: 0.8 + Math.random() * 0.5, g: 2.2, ax: Math.random() * 6,
        col: SAKURA_COLS[(Math.random() * SAKURA_COLS.length) | 0] });
    }
  }
  if (pal.heart) {   // ハートがぽんぽん飛び出して、ふわふわ上がって消える
    for (let i = 0; i < 20; i++) {
      const [vx, vy, vz] = dirOut(), sp = 1.0 + Math.random() * 2.2;
      P({ kind: 'heart', vx: vx * sp, vy: vy * sp + 0.9, vz: vz * sp, max: 1.1 + Math.random() * 0.9, size: 0.05 + Math.random() * 0.07, g: -0.5,
        col: Math.random() < 0.6 ? [1, 0.22, 0.56] : Math.random() < 0.5 ? [1, 0.55, 0.8] : [1, 0.9, 0.95] });
    }
  }
  if (pal.hanabi) {   // 花火：色の星がまるく広がり（尾をひいて）、少しあとでパチパチ光る
    const big = s.person ? 1 : 0.8;
    for (let i = 0; i < 70; i++) {
      const vy0 = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - vy0 * vy0), sp = (3.6 + Math.random() * 0.9) * big;
      P({ kind: 'star', vx: Math.cos(a) * r * sp, vy: vy0 * sp + 0.4, vz: Math.sin(a) * r * sp, max: 0.9 + Math.random() * 0.5, size: 0.035 + Math.random() * 0.02, g: 1.6, col: hc[i % 3 === 2 ? 1 : 0] });
    }
    for (let i = 0; i < 34; i++) {
      const vy0 = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - vy0 * vy0), d = (0.9 + Math.random() * 0.8) * big;
      P({ kind: 'twinkle', x: x + Math.cos(a) * r * d, y: y + vy0 * d * 0.8, z: z + Math.sin(a) * r * d, vx: 0, vy: -0.15, vz: 0, wait: 0.45 + Math.random() * 0.45,
        max: 0.9 + Math.random() * 0.5, size: 0.028, g: 0.3, col: Math.random() < 0.5 ? [1, 0.95, 0.8] : hc[1] });
    }
  }
  if (pal.shadow) {   // やみ：まわりの黒い粒が弾けた所へすいこまれ、黒いけむりが残る
    for (let i = 0; i < 40; i++) {
      const vy0 = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - vy0 * vy0), d = 0.8 + Math.random() * 1.0;
      P({ kind: 'suck', x: x + Math.cos(a) * r * d, y: y + vy0 * d, z: z + Math.sin(a) * r * d, cx: x, cy: y, cz: z, vx: -Math.sin(a) * 1.4, vy: 0, vz: Math.cos(a) * 1.4,
        max: 0.5 + Math.random() * 0.35, size: 0.03 + Math.random() * 0.035, g: 0, col: Math.random() < 0.6 ? [0.06, 0.02, 0.1] : [0.5, 0.18, 0.95] });
    }
    emit('smoke', x, y, z, 10, { speed: 0.8, life: 1.9, size: 0.18, grow: 2.4, vy: 0.25, spread: 0.3, abs: 1, col: [0.1, 0.03, 0.16] });
  }
}
// 毎フレーム：弾を進め、着いたら弾けさせる。弾と弾けた光は、まわりを紫に照らす（点の光）
function updateShots(t, lights, cam) {
  const camD = (x, z) => Math.hypot(x - cam.pos[0], z - cam.pos[2]);
  for (const s of S.shots) {
    const u = (t - s.t0) / s.dur;
    if (u >= 1 && !s.done) { s.done = true; if (s.bang) shotBurst(s, t); }
    if (s.done) continue;
    const k = Math.max(0, u), px = s.o[0] + (s.e[0] - s.o[0]) * k, py = s.o[1] + (s.e[1] - s.o[1]) * k, pz = s.o[2] + (s.e[2] - s.o[2]) * k;
    const pal = shotPal(s.fx), g = pal.rainbow ? HSV((t / 260) % 1, 0.8, 1) : pal.glow;
    lights.push({ x: px, y: py, z: pz, r: 2.6, c: g.map((v) => v * 0.45), d: camD(px, pz) - 1 });
    // 弾のうしろに残るもの（銃ごと）：ほのお・ガス・金のきらきら
    if ((pal.fire || pal.toxic || pal.gold || pal.aqua || pal.petal || pal.heart || pal.hanabi || pal.shadow) && u > 0) {
      while (s.em < t) {
        s.em += pal.gold ? 22 : pal.aqua ? 20 : pal.petal ? 26 : pal.heart ? 40 : pal.hanabi ? 12 : 14;
        const q = clamp((s.em - s.t0) / s.dur, 0, 1), ex = s.o[0] + (s.e[0] - s.o[0]) * q, ey = s.o[1] + (s.e[1] - s.o[1]) * q, ez = s.o[2] + (s.e[2] - s.o[2]) * q;
        if (pal.fire) emit('spark', ex, ey, ez, 1, { speed: 0.35, life: 0.28, size: 0.075, g: -1.6, spread: 0.06, abs: 1, col: Math.random() < 0.5 ? [1, 0.42, 0.06] : [1, 0.7, 0.18] });
        else if (pal.toxic) emit('gas', ex, ey, ez, 1, { speed: 0.12, life: 0.9, size: 0.05, grow: 2.4, spread: 0.05, abs: 1, col: [0.55, 0.9, 0.22] });
        else if (pal.aqua) parts.length < 720 && parts.push({ kind: 'wbub', fl: gyAt(ex, ez), x: ex + (Math.random() - 0.5) * 0.08, y: ey + (Math.random() - 0.5) * 0.08, z: ez + (Math.random() - 0.5) * 0.08,
          vx: (Math.random() - 0.5) * 0.3, vy: 0.15, vz: (Math.random() - 0.5) * 0.3, life: 0, max: 0.7 + Math.random() * 0.5, size: 0.015 + Math.random() * 0.02, grow: 0, g: -0.8, spin: Math.random() * 6 });
        else if (pal.petal) parts.length < 720 && parts.push({ kind: 'petal', fl: gyAt(ex, ez), x: ex, y: ey, z: ez, vx: (Math.random() - 0.5) * 0.6, vy: 0.2, vz: (Math.random() - 0.5) * 0.6,
          life: 0, max: 1.2 + Math.random() * 0.8, size: 0.6 + Math.random() * 0.3, grow: 0, g: 1.6, spin: Math.random() * 6, ax: Math.random() * 6, col: SAKURA_COLS[(Math.random() * SAKURA_COLS.length) | 0] });
        else if (pal.heart) parts.length < 720 && parts.push({ kind: 'heart', fl: gyAt(ex, ez), x: ex, y: ey, z: ez, vx: (Math.random() - 0.5) * 0.3, vy: 0.3, vz: (Math.random() - 0.5) * 0.3,
          life: 0, max: 0.6 + Math.random() * 0.3, size: 0.03 + Math.random() * 0.015, grow: 0, g: -0.4, spin: Math.random() * 6, col: [1, 0.4, 0.72] });
        else if (pal.hanabi) emit('spark', ex, ey, ez, 1, { speed: 0.3, life: 0.45, size: 0.022, g: 3, spread: 0.04, abs: 1, col: Math.random() < 0.5 ? [1, 0.75, 0.3] : [1, 0.92, 0.6] });
        else if (pal.shadow) emit('smoke', ex, ey, ez, 1, { speed: 0.15, life: 0.8, size: 0.06, grow: 2.2, spread: 0.05, abs: 1, col: [0.12, 0.03, 0.2] });
        else emit('twinkle', ex, ey, ez, 1, { speed: 0.25, life: 0.55, size: 0.022, g: 0.5, spread: 0.08, abs: 1, col: [1, 0.86, 0.4] });
      }
    }
  }
  S.shots = S.shots.filter((s) => !s.done);
  for (const f of S.flashes) {
    if (f.kind !== 'burst') continue;
    const k = (t - f.t0) / 420;
    if (k >= 1) continue;
    const pal = shotPal(f.fx), w = (1 - k) * (1 - k) * 0.9 * f.big * (pal.shadow ? 0.5 : 1);
    lights.push({ x: f.x, y: f.y, z: f.z, r: 3.6, c: (f.col || pal.glow).map((v) => v * w), d: camD(f.x, f.z) - 1 });
  }
  S.flashes = S.flashes.filter((f) => t - f.t0 < Math.max(f.life, f.kind === 'burst' ? 420 : 0));
}
// 楕円の光（長さ l の向きが dir）
function glowEll(x, y, z, yaw, pitch, w, l, col) {
  R.draw('sphere', new Xf().t(x, y, z).ry(yaw).rx(Math.PI / 2 - pitch).s(w, l, w).m, { c: col, u: 1, a: 1 });
}
function tracerSeg(ax, ay, az, bx, by, bz, w, mat) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, l = Math.hypot(dx, dy, dz);
  if (l < 0.001) return;
  const yaw = Math.atan2(dx, dz), pitch = Math.atan2(dy, Math.hypot(dx, dz));
  R.draw('box', new Xf().t((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2).ry(yaw).rx(Math.PI / 2 - pitch).s(w, l, w).m, mat);
}
// 弾と光を描く。明るい壁の前でも紫に見えるように、色はふつうに重ねて（半透明）、芯とまぶしい所だけ光を足す
function glowEllA(x, y, z, yaw, pitch, w, l, col, a) {
  R.draw('sphere', new Xf().t(x, y, z).ry(yaw).rx(Math.PI / 2 - pitch).s(w, l, w).m, { c: col, u: 1, a });
}
function drawShots(t) {
  if (!S.shots.length && !S.flashes.length) return;
  const live = [];
  for (const s of S.shots) {
    const u = (t - s.t0) / s.dur;
    if (u < 0 || u >= 1) continue;
    const pal = shotPal(s.fx), [dx, dy, dz] = s.dir, gone = s.len * u;
    live.push({ s, pal, yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)), fade: s.bang ? 1 : clamp((1 - u) / 0.3, 0, 1),
      g: pal.rainbow ? HSV((t / 260) % 1, 0.8, 1) : pal.glow, gone, p: [s.o[0] + dx * gone, s.o[1] + dy * gone, s.o[2] + dz * gone] });
  }
  // 1) 色（半透明で重ねる）：弾のまわりの紫の光・うしろの尾・弾けた光の紫・とげ
  R.blend(true, false);
  for (const b of live) {
    const { s, yaw, pitch, fade, g, gone, p } = b, [dx, dy, dz] = s.dir;
    for (let i = 4; i >= 1; i--) {
      const bk = Math.min(i * 0.12, gone);
      if (bk <= 0) continue;
      const q = 1 - i / 5.2, tc = b.pal.rainbow ? HSV((t / 260 + i * 0.08) % 1, 0.8, 1) : g;
      glowEllA(p[0] - dx * bk, p[1] - dy * bk, p[2] - dz * bk, yaw, pitch, 0.13 * q + 0.03, 0.3, tc, 0.32 * q * fade);
    }
    glowEllA(p[0], p[1], p[2], yaw, pitch, 0.24, 0.5, g, 0.55 * fade);
    if (b.pal.shadow) glowEllA(p[0], p[1], p[2], yaw, pitch, 0.12, 0.28, [0.01, 0, 0.02], 0.92 * fade);   // やみの弾：まっ黒な芯
  }
  for (const f of S.flashes) {
    if (f.kind !== 'burst') continue;
    const k = (t - f.t0) / f.life;
    if (k < 0 || k >= 1) continue;
    const pal = shotPal(f.fx), e = 1 - (1 - k) * (1 - k), b = f.big;
    const hot = pal.rainbow ? HSV((t / 200) % 1, 0.75, 1) : f.col || pal.hot;
    R.draw('sphere', new Xf().t(f.x, f.y, f.z).s((0.5 + 0.95 * e) * b).m, { c: f.col || pal.glow, u: 1, a: 0.62 * (1 - k) });   // ふくらむ紫の光
    R.draw('sphere', new Xf().t(f.x, f.y, f.z).s((0.3 + 0.4 * e) * b).m, { c: pal.shadow ? [0.015, 0, 0.03] : hot, u: 1, a: (pal.shadow ? 0.9 : 0.7) * (1 - k) * (1 - k) });   // やみの弾は黒い玉
    for (const r of f.rays) {   // とげのような光の筋（四方八方へ、すっと伸びて消える）
      const L2 = (0.2 + 0.7 * e) * r[3] * b;
      glowEllA(f.x + r[0] * L2 * 0.6, f.y + r[1] * L2 * 0.6, f.z + r[2] * L2 * 0.6, Math.atan2(r[0], r[2]), Math.atan2(r[1], Math.hypot(r[0], r[2])), 0.06 * (1 - k * 0.5), L2, hot, 0.85 * (1 - k));
    }
    if (pal.ring) {   // ネオン：弾けた所から、にじ色の輪が2つ広がる（撃った向きに向かい合う面）
      const [dx, dy, dz] = f.dir || [0, 0, 1];
      let ux = dz, uy = 0, uz = -dx, ul = Math.hypot(ux, uz);
      if (ul < 0.2) { ux = 1; uz = 0; ul = 1; }
      ux /= ul; uz /= ul;
      const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
      for (const [d0, sz] of [[0, 1], [0.22, 0.7]]) {
        const kk = clamp(((t - f.t0) / 520 - d0) / (1 - d0), 0, 1);
        if (kk <= 0 || kk >= 1) continue;
        const rr = (0.15 + 1.25 * (1 - (1 - kk) * (1 - kk))) * b * sz;
        for (let i = 0; i < 22; i++) {
          const a = (i / 22) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
          R.draw('sphereLo', new Xf().t(f.x + (ux * ca + vx * sa) * rr, f.y + (uy * ca + vy * sa) * rr, f.z + (uz * ca + vz * sa) * rr).s(0.05 * (1 - kk * 0.5)).m,
            { c: pal.ringCol || HSV((i / 22 + t / 900) % 1, 0.7, 1), u: 1, a: 0.9 * (1 - kk) });
        }
      }
    }
  }
  // 2) 光（足す）：弾の白っぽい芯・銃口の光・弾けた瞬間のまぶしい芯
  R.blend(true, true);
  for (const b of live) {
    const { s, yaw, pitch, fade, p, pal } = b;
    glowEll(p[0], p[1], p[2], yaw, pitch, 0.085, 0.26, pal.core.map((v) => v * 0.95 * fade));
    if (pal.bolt) {   // いなずま：弾のまわりにパチパチ小さな電気
      let sd = Math.floor(t / 40) + s.seed;
      const rnd = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280 - 0.5; };
      for (let j = 0; j < 3; j++) tracerSeg(p[0] + rnd() * 0.3, p[1] + rnd() * 0.3, p[2] + rnd() * 0.3, p[0] + rnd() * 0.3, p[1] + rnd() * 0.3, p[2] + rnd() * 0.3, 0.012, { c: [1.2, 1.3, 1.5], u: 1, a: 1 });
    }
  }
  for (const f of S.flashes) {
    const pal = shotPal(f.fx), k = (t - f.t0) / f.life;
    if (k < 0 || k >= 1) continue;
    const e = 1 - (1 - k) * (1 - k), fa = (1 - k) * (1 - k);
    if (f.kind === 'muzzle') { R.draw('sphere', new Xf().t(f.x, f.y, f.z).s(0.06 + 0.08 * e).m, { c: pal.glow.map((v) => v * 0.7 * (1 - k)), u: 1, a: 1 }); continue; }
    if (!pal.shadow) R.draw('sphere', new Xf().t(f.x, f.y, f.z).s((0.2 + 0.32 * e) * f.big).m, { c: pal.core.map((v) => v * 1.0 * fa), u: 1, a: 1 });
    if (pal.bolt && f.kind === 'burst' && k < 0.75) {   // シルバー：弾けた所から、ぎざぎざの電気が四方へ（40ミリ秒ごとに形が変わる）
      let sd = Math.floor(t / 40) * 7 + (f.seed || 0);
      const rnd = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280 - 0.5; };
      const w = 1 - k / 0.75;
      for (const r of f.rays.slice(0, 6)) {
        let ax = f.x, ay = f.y, az = f.z;
        const L3 = (0.35 + 0.9 * e) * r[3] * f.big;
        for (let j = 1; j <= 4; j++) {
          const bx = f.x + r[0] * L3 * j / 4 + rnd() * 0.16, by = f.y + r[1] * L3 * j / 4 + rnd() * 0.16, bz = f.z + r[2] * L3 * j / 4 + rnd() * 0.16;
          tracerSeg(ax, ay, az, bx, by, bz, 0.016, { c: [0.85 * w, 0.95 * w, 1.3 * w], u: 1, a: 1 });
          ax = bx; ay = by; az = bz;
        }
      }
    }
  }
  R.blend(false);
}
function drawStageFx(fx, camPos) {
  for (const b of fx.balls) {
    R.draw('cyl', new Xf().t(b.x, b.y + 0.2, b.z).s(0.02, Math.max(0.6, (hasGround() ? b.y + 1.4 : WALL_H) - b.y - 0.2), 0.02).m, MAT.dark);
    const sp = HSV((b.t * 0.3) % 1, 0.25, 1);
    R.draw('sphere', new Xf().t(b.x, b.y, b.z).ry(b.t * 2).s(0.42).m, { c: [0.7, 0.72, 0.76], s: 2.0, h: 200, r: 1.6, e: sp.map((v) => v * (0.2 + 0.15 * Math.sin(b.t * 9))) });
  }
  // 照明器具（灯体と光るレンズ）
  for (const k of fx.cans) {
    if (Math.hypot(k.x - camPos[0], k.y - camPos[1], k.z - camPos[2]) < 0.9) continue;
    const dx = k.aim[0] - k.x, dy = k.aim[1] - k.y, dz = k.aim[2] - k.z, l = Math.hypot(dx, dy, dz) || 1;
    const yaw = Math.atan2(dx, dz), tilt = Math.acos(Math.max(-1, Math.min(1, dy / l)));
    const f = new Xf().t(k.x, k.y, k.z).ry(yaw).rx(tilt);
    R.draw('cyl', f.clone().t(0, -0.12, 0).s(0.17, 0.2, 0.17).m, CAN_MAT);
    R.draw('cyl', f.clone().t(0, 0.06, 0).s(0.2, 0.03, 0.2).m, CAN_MAT);
    R.draw('disc', f.clone().t(0, 0.092, 0).s(0.15, 1, 0.15).m, { c: [0, 0, 0], e: k.c.map((v) => v * 1.6), u: 1, ns: 1 });
  }
  R.blend(true, true); R.cull(false);
  for (const b of fx.beams) {
    const [fx0, fy0, fz0] = b.to, [tx, ty, tz] = b.from;
    // 円錐の底（広い側）を to に、頂点を from に。外側は薄く、芯は少し濃く
    const dx = tx - fx0, dy = ty - fy0, dz = tz - fz0, len = Math.hypot(dx, dy, dz) || 1;
    const yaw = Math.atan2(dx, dz), tilt = Math.acos(Math.max(-1, Math.min(1, dy / len)));
    const f = new Xf().t(fx0, fy0, fz0).ry(yaw).rx(tilt);
    R.draw('cone', f.clone().s(b.r * 2, len, b.r * 2).m, { c: b.c.map((v) => v * b.a * 0.55), u: 1, a: 1 });
    R.draw('cone', f.clone().s(b.r * 1.1, len, b.r * 1.1).m, { c: b.c.map((v) => v * b.a * 0.7), u: 1, a: 1 });
  }
  for (const s of fx.spots) R.draw('disc', new Xf().t(s.x, 0.03 + (s.y || 0), s.z).s(s.r * 2, 1, s.r * 2).m, { c: s.c.map((v) => v * s.a), u: 1, a: 1 });
  for (const g of fx.rings) R.draw('ring', new Xf().t(g.x, 0.035 + (g.y || 0), g.z).s(g.r * 2, 1, g.r * 2).m, { c: g.c.map((v) => v * g.a), u: 1, a: 1 });
  R.cull(true); R.blend(false);
}

// 時計の針（実時間で動く）
const MEADOW_FOG = [0.74, 0.79, 0.84];   // 草原の遠くのかすみ（空の地平線の色に合わせる）
function drawClockHands() {
  const d = new Date();
  const h = ((d.getHours() % 12) + d.getMinutes() / 60) / 12 * Math.PI * 2, m = d.getMinutes() / 60 * Math.PI * 2;
  const base = () => new Xf().t(4, 2.7, HALF_D - 0.02).ry(Math.PI);
  R.draw('box', base().rz(-h).t(0, 0.08, 0).s(0.03, 0.17, 0.01).m, MAT.hand);
  R.draw('box', base().rz(-m).t(0, 0.12, 0).s(0.02, 0.25, 0.01).m, MAT.hand);
}

// ------------------------------------------------------------
// パーティクル
// ------------------------------------------------------------
const parts = [];
const PCOL = { gas: [0.55, 0.75, 0.25], spray: [0.92, 0.96, 1], dust: [0.6, 0.57, 0.52], bubble: [0.75, 0.9, 1], smoke: [0.16, 0.15, 0.15] };
function emit(kind, x, y, z, n = 1, o = {}) {
  for (let i = 0; i < n && parts.length < 600; i++) {
    const a = Math.random() * Math.PI * 2, sp = (o.speed || 1) * (0.4 + Math.random() * 0.6);
    const fl = gyAt(x, z);   // 丘の上では、その地面から（abs：y がもう世界の高さのとき。弾の火花）
    const p = { kind, fl, x: x + (Math.random() - 0.5) * (o.spread || 0.2), y: (o.abs ? 0 : fl) + y + (Math.random() - 0.5) * (o.spread || 0.2), z: z + (Math.random() - 0.5) * (o.spread || 0.2),
      vx: Math.cos(a) * sp + (o.vx || 0), vy: (o.vy || 0) + (Math.random() - 0.3) * sp * 0.6, vz: Math.sin(a) * sp + (o.vz || 0),
      life: 0, max: (o.life || 1.2) * (0.7 + Math.random() * 0.6), size: o.size || 0.2, grow: o.grow || 0, g: o.g || 0, spin: Math.random() * 6 };
    if (kind === 'confetti') p.col = o.cols ? o.cols[(Math.random() * o.cols.length) | 0] : HSV(Math.random(), 0.8, 1);
    else if (kind === 'spark') p.col = o.col || [1, 0.9, 0.5];
    else if (o.col) p.col = o.col;   // ガス・きらきらの色（銃ごと）
    parts.push(p);
  }
}
function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life += dt;
    if (p.wait) { if (p.life < p.wait) continue; p.life -= p.wait; p.wait = 0; }   // 少しあとで出る粒（花火のパチパチ）
    if (p.life >= p.max || p.y < (p.fl || 0) - 0.2) { parts.splice(i, 1); continue; }
    if (p.kind === 'suck') {   // やみの弾：まん中へすいこまれる（近いほど速く、回りながら）
      const dx = p.cx - p.x, dy = p.cy - p.y, dz = p.cz - p.z, d = Math.hypot(dx, dy, dz);
      if (d < 0.06) { parts.splice(i, 1); continue; }
      const a = 9 + 8 / Math.max(0.15, d);
      p.vx += (dx / d) * a * dt; p.vy += (dy / d) * a * dt; p.vz += (dz / d) * a * dt;
      p.vx -= p.vx * 2.5 * dt; p.vy -= p.vy * 2.5 * dt; p.vz -= p.vz * 2.5 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      continue;
    }
    const dot = p.kind === 'pdot' || p.kind === 'pglow' || p.kind === 'drop';   // 弾けた弾の点（水のつぶも）
    if (!p.stuck) p.vy -= p.g * dt;
    const drag = p.kind === 'gas' || p.kind === 'dust' || p.kind === 'smoke' ? 1.8 : p.kind === 'confetti' ? 1.2 : p.kind === 'drop' ? 0.5 : dot ? 2.2 : p.kind === 'twinkle' ? 2.5 : p.kind === 'shard' ? 0.7
      : p.kind === 'petal' ? 2.4 : p.kind === 'heart' || p.kind === 'wbub' ? 2.0 : p.kind === 'star' ? 1.7 : 0.4;
    p.vx -= p.vx * drag * dt; p.vz -= p.vz * drag * dt;
    if (dot || p.kind === 'twinkle') p.vy -= p.vy * drag * 0.5 * dt;
    if (p.kind === 'confetti') p.vy = Math.max(p.vy, -0.9);
    if (p.kind === 'petal' && !p.stuck) {   // 花びら：ゆっくり落ちながら、ひらひら左右にゆれる
      p.vy = Math.max(p.vy, -0.55);
      p.x += Math.sin(p.life * 4.2 + p.ax) * 0.5 * dt; p.z += Math.cos(p.life * 3.4 + p.ax) * 0.5 * dt;
    }
    if (p.kind === 'heart' || p.kind === 'wbub') { p.x += Math.sin(p.life * 6 + p.spin) * 0.18 * dt; p.vy = Math.min(p.vy, 0.6); }   // ふわふわ
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < (p.fl || 0) + 0.02 && p.kind === 'confetti') { p.y = (p.fl || 0) + 0.02; p.vx = p.vz = p.vy = 0; }
    if (p.y < (p.fl || 0) + 0.008 && p.kind === 'petal') { p.y = (p.fl || 0) + 0.008; p.vx = p.vz = p.vy = 0; p.stuck = true; }
    if ((dot || p.kind === 'shard') && p.y < (p.fl || 0) + 0.012) { p.y = (p.fl || 0) + 0.012; p.vx = p.vz = p.vy = 0; p.stuck = true; }   // 床に落ちた点・かけらは、平たくなってしばらく残る
    if (p.kind === 'spark' && p.g > 0 && p.y < (p.fl || 0) + 0.02) { p.y = (p.fl || 0) + 0.02; p.vy = Math.abs(p.vy) * 0.3; p.vx *= 0.5; p.vz *= 0.5; }   // 火の粉は床で小さくはねる
    if (!p.stuck) p.spin += dt * (p.kind === 'petal' ? 5 : 8);
  }
}
function drawParts(cam) {
  if (!parts.length) return;
  R.blend(true, false);
  for (const p of parts) {
    const k = p.life / p.max;
    const sz = p.size * (1 + p.grow * k);
    if (p.kind === 'confetti') {
      R.draw('box', new Xf().t(p.x, p.y, p.z).ry(p.spin).rx(p.spin * 0.7).s(0.07, 0.005, 0.045).m, { c: p.col, u: 1, a: 1 - Math.max(0, k - 0.8) * 5 });
    } else if (p.kind === 'pdot' || p.kind === 'pglow') {
      // 弾けた弾の点（明るい点・こい点。床に落ちたら平たいしみ。どくガスの弾は大きなしみ）
      const a = Math.min(1, (1 - k) * 2.2) * (p.kind === 'pglow' ? 0.95 : 0.9), sp = p.splat || 1;
      const m = p.stuck ? new Xf().t(p.x, p.y, p.z).s(p.size * 1.5 * sp, p.size * 0.12, p.size * 1.5 * sp).m : new Xf().t(p.x, p.y, p.z).s(p.size).m;
      R.draw('sphereLo', m, { c: p.col, u: 1, a });
    } else if (p.kind === 'shard') {
      // こおりのかけら：細い板。回りながら飛び、床では寝かせる
      const a = Math.min(1, (1 - k) * 3) * 0.9, L3 = 0.085 * p.size;
      const m = p.stuck ? new Xf().t(p.x, p.y, p.z).ry(p.ax).rz(Math.PI / 2).s(0.02 * p.size, L3, 0.012).m
        : new Xf().t(p.x, p.y, p.z).ry(p.spin).rx(p.spin * 1.3 + p.ax).s(0.02 * p.size, L3, 0.012).m;
      R.draw('box', m, { c: p.col, u: 1, a });
    } else if (p.kind === 'drop') {
      // 水のつぶ：飛ぶ向きにのびる。床に落ちたら平たい水たまり
      const a = Math.min(1, (1 - k) * 2) * 0.75;
      if (p.stuck) R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(p.size * 3.2, p.size * 0.15, p.size * 3.2).m, { c: [0.35, 0.65, 0.95], u: 1, a: a * 0.6 });
      else {
        const v = Math.hypot(p.vx, p.vy, p.vz) || 1;
        R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).ry(Math.atan2(p.vx, p.vz)).rx(Math.PI / 2 - Math.atan2(p.vy, Math.hypot(p.vx, p.vz))).s(p.size, p.size * (1 + v * 0.45), p.size).m, { c: p.col, u: 1, a });
      }
    } else if (p.kind === 'wbub') {
      // あわ：うすい玉（光る点はあとで足す）
      R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(p.size * 2).m, { c: [0.7, 0.9, 1], u: 1, a: 0.28 * Math.min(1, (1 - k) * 3) });
    } else if (p.kind === 'petal') {
      // 花びら：うすい楕円がくるくる回る。床では寝かせる
      const a = Math.min(1, (1 - k) * 3), w = 0.075 * p.size;
      const m = p.stuck ? new Xf().t(p.x, p.y, p.z).ry(p.ax).s(w, 0.004, w * 0.65).m
        : new Xf().t(p.x, p.y, p.z).ry(p.spin + p.ax).rx(Math.sin(p.spin * 1.3) * 1.2).rz(Math.cos(p.spin * 0.9) * 0.8).s(w, 0.006, w * 0.65).m;
      R.draw('sphereLo', m, { c: p.col, u: 1, a });
    } else if (p.kind === 'heart') {
      // ハート：カメラの方を向いた、2つの丸と下のとがり
      const a = Math.min(1, (1 - k) * 2.5) * 0.95, h = p.size * (1 + Math.sin(p.life * 9) * 0.08);
      const f = new Xf().t(p.x, p.y, p.z).ry(Math.atan2(cam.pos[0] - p.x, cam.pos[2] - p.z)).rz(Math.sin(p.life * 3 + p.spin) * 0.3);
      R.draw('sphereLo', f.clone().t(-0.42 * h, 0.22 * h, 0).s(0.95 * h, 0.95 * h, 0.45 * h).m, { c: p.col, u: 1, a });
      R.draw('sphereLo', f.clone().t(0.42 * h, 0.22 * h, 0).s(0.95 * h, 0.95 * h, 0.45 * h).m, { c: p.col, u: 1, a });
      R.draw('box', f.clone().t(0, -0.18 * h, 0).rz(Math.PI / 4).s(0.88 * h, 0.88 * h, 0.4 * h).m, { c: p.col, u: 1, a });
    } else if (p.kind === 'suck') {
      R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(p.size).m, { c: p.col, u: 1, a: Math.min(1, k * 5) * 0.9 });
    } else if (p.kind === 'star') {
      // 花火の星：色の玉と、うしろへのびる色の尾（光はあとで足す）
      const w = Math.min(1, (1 - k) * 2.5);
      R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(p.size * 1.5).m, { c: p.col, u: 1, a: 0.95 * w });
      tracerSeg(p.x, p.y, p.z, p.x - p.vx * 0.09, p.y - p.vy * 0.09, p.z - p.vz * 0.09, p.size * 0.8, { c: p.col, u: 1, a: 0.7 * w });
    } else if (p.kind !== 'spark' && p.kind !== 'pglow' && p.kind !== 'twinkle') {
      const a = (p.kind === 'gas' ? 0.42 : p.kind === 'dust' ? 0.35 : p.kind === 'smoke' ? 0.45 : 0.55) * (1 - k) * Math.min(1, k * 6 + 0.2);
      R.draw('sphere', new Xf().t(p.x, p.y, p.z).s(sz).m, { c: p.col || PCOL[p.kind] || [1, 1, 1], u: 1, a });
    }
  }
  R.blend(true, true);
  for (const p of parts) {
    if (p.kind === 'pglow') {
      // 弾けた弾の、光る紫の点（まわりに薄い光）
      const k = p.life / p.max, w = Math.min(1, (1 - k) * 1.8);
      if (!p.stuck) R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(p.size * 2.2).m, { c: p.col.map((v) => v * 0.16 * w), u: 1, a: 1 });   // まわりのうすい光
      continue;
    }
    if (p.kind === 'twinkle') {
      if (p.wait) continue;   // まだ出ていない（花火のパチパチ）
      // 金のきらきら：3本の細い光の十字が、ちかちか明るくなったり暗くなったりする
      const k = p.life / p.max, fl = Math.max(0, Math.sin(p.life * 30 + p.spin * 7)) * (1 - k), c = p.col.map((v) => v * fl), L4 = p.size * 4, W4 = p.size * 0.35;
      R.draw('box', new Xf().t(p.x, p.y, p.z).s(L4, W4, W4).m, { c, u: 1, a: 1 });
      R.draw('box', new Xf().t(p.x, p.y, p.z).s(W4, L4, W4).m, { c, u: 1, a: 1 });
      R.draw('box', new Xf().t(p.x, p.y, p.z).s(W4, W4, L4).m, { c, u: 1, a: 1 });
      continue;
    }
    if (p.kind === 'star') {   // 花火の星：明るい点と、うしろへのびる短い尾
      const k = p.life / p.max, w = (1 - k) * (k > 0.7 ? 0.6 + 0.4 * Math.sin(p.life * 40) : 1);
      R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(p.size * 0.8).m, { c: p.col.map((v) => (0.35 + v * 0.4) * w), u: 1, a: 1 });   // 明るい芯
      R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(p.size * 2.6).m, { c: p.col.map((v) => v * 0.22 * w), u: 1, a: 1 });   // まわりの光
      continue;
    }
    if (p.kind === 'wbub') {   // あわの光る点
      const k = p.life / p.max, w = 0.5 * Math.min(1, (1 - k) * 3);
      R.draw('sphereLo', new Xf().t(p.x - p.size * 0.6, p.y + p.size * 0.7, p.z).s(p.size * 0.5).m, { c: [w, w, w], u: 1, a: 1 });
      continue;
    }
    if (p.kind === 'heart') {   // ハートのまわりのうすい光
      const k = p.life / p.max, w = 0.18 * Math.min(1, (1 - k) * 2);
      R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(p.size * 2.6).m, { c: p.col.map((v) => v * w), u: 1, a: 1 });
      continue;
    }
    if (p.kind === 'suck' && p.col[0] > 0.3) {   // やみの粒のうち、紫に光るもの
      const k = p.life / p.max;
      R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(p.size * 1.6).m, { c: p.col.map((v) => v * 0.5 * Math.min(1, k * 5)), u: 1, a: 1 });
      continue;
    }
    if (p.kind === 'shard') {   // こおりのかけらの小さな光
      const k = p.life / p.max;
      if (!p.stuck) R.draw('sphereLo', new Xf().t(p.x, p.y, p.z).s(0.03 * p.size).m, { c: [0.3 * (1 - k), 0.4 * (1 - k), 0.5 * (1 - k)], u: 1, a: 1 });
      continue;
    }
    if (p.kind !== 'spark') continue;
    const k = p.life / p.max;
    R.draw('sphere', new Xf().t(p.x, p.y, p.z).s(p.size * (1 - k * 0.5)).m, { c: p.col.map((v) => v * (1 - k)), u: 1, a: 1 });
  }
  R.blend(false);
}
// おならの発散中：おしりからガス（長く出すほど濃く）
function relFartFx(c, dt) {
  let acc = (emitAcc.get(c.id) || 0) + dt;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), iv = c.animT < 0.6 ? 0.09 : 0.05;
  while (acc >= iv) { acc -= iv; emit('gas', c.x - fx * 0.35, 0.72, c.z - fz * 0.35, 1, { speed: 0.4, life: 1.8, size: 0.16 + Math.min(0.14, c.animT * 0.05), grow: 1.8, vx: -fx * 0.5, vz: -fz * 0.5, vy: 0.08 }); }
  emitAcc.set(c.id, acc);
}
// 吹っ飛んで背中から床にたたきつけられたとき（chars.js の RF.fly）と、小さく弾んでもう一度落ちたとき（RF.bounce）に、ほこりを立てる
const ragLast = new Map();
function ragFx(c) {
  const t = c.animT || 0, t0 = ragLast.get(c.id);
  ragLast.set(c.id, t);
  if (t0 === undefined || t0 > t) return;
  for (const [at, n, sp] of [[RF.fly, 22, 2.2], [RF.bounce, 8, 1.2]]) {
    if (t0 < at && t >= at) emit('dust', c.x, 0.08, c.z, n, { speed: sp, life: 0.9, size: 0.22, grow: 1.7, spread: 0.6, vy: 0.45 });
  }
  if (t0 < RF.fly && t >= RF.fly) play('flyLand', c.x, c.z, { near: 4, far: 26, rate: slowRate < 0.9 ? 0.55 : undefined });   // 「ドスン」（スローモーションの間は低く）
}
// 人間電球の発散（ブルブル）：手と体から白い電気の火花が小さくはじける
function relBulbFx(c, dt) {
  let acc = (emitAcc.get(c.id) || 0) + dt;
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw), rx = Math.cos(c.yaw), rz = -Math.sin(c.yaw);
  while (acc >= 0.05) {
    acc -= 0.05;
    const sd = Math.random() < 0.5 ? 1 : -1, hand = Math.random() < 0.6;
    const x = c.x + (hand ? rx * 0.32 * sd + fx * 0.15 : (Math.random() - 0.5) * 0.4), z = c.z + (hand ? rz * 0.32 * sd + fz * 0.15 : (Math.random() - 0.5) * 0.4);
    const y = hand ? 0.95 + Math.random() * 0.2 : 0.8 + Math.random() * 0.8;
    emit('spark', x, y, z, 3 + Math.floor(Math.random() * 3), { spread: 0.08, speed: 2.2, life: 0.28, size: 0.032, col: [1, 0.97, 0.8], vy: 0.4, g: 6 });
  }
  emitAcc.set(c.id, acc);
}
// 暴発中のキャラから出すエフェクト
const emitAcc = new Map();
let bulbExpo = 0;   // 人間電球の暴発の近さ（0〜1）。画面の明るさを上げる
const clapAt = new Map();   // キャラごとの、最後に拍手した時刻（ブラウザの時計）
function burstEffects(c, dt) {
  const sym = c.anim.slice(6), t = c.animT;
  let acc = (emitAcc.get(c.id) || 0) + dt;
  const every = (iv, fn) => { while (acc >= iv) { acc -= iv; fn(); } };
  const fx = Math.sin(c.yaw), fz = Math.cos(c.yaw);
  switch (sym) {
    case 'dance': every(0.05, () => emit('confetti', c.x, 2.6 + Math.random(), c.z, 2, { spread: 2.4, speed: 0.6, g: 2, life: 2.5 })); break;
    case 'bulb': every(0.03, () => emit('spark', c.x, 0.6 + Math.random() * 1.4, c.z, 2, { spread: 0.5, speed: 2.4, life: 0.6, size: 0.045, col: [1, 1, 0.92], vy: 0.6, g: 3 })); break;
    // 拍手：あおむけで手を合わせるたびに、胸の上で小さな光がはじける
    case 'clap': if (t > CLAP.fall && t < CLAP.upAt) every(CLAP.burst, () => emit('spark', c.x, 0.85, c.z, 4, { spread: 0.25, speed: 1.3, life: 0.35, size: 0.04, col: [1, 0.95, 0.75], vy: 1.1 })); else acc = 0; break;
    case 'fart': every(t < 1.6 ? 0.05 : 0.25, () => emit('gas', c.x - fx * 0.35, 0.7, c.z - fz * 0.35, 1, { speed: 0.7, life: 2.4, size: 0.35, grow: 2.2, vx: -fx * 0.6, vz: -fz * 0.6, vy: 0.1 })); break;
    case 'sneeze': if (t > 1.6 && t < 1.9) every(0.012, () => emit('spray', c.x + fx * 0.4, 1.55, c.z + fz * 0.4, 1, { speed: 2.5, vx: fx * 3, vz: fz * 3, g: 6, life: 0.7, size: 0.04, spread: 0.1 })); else acc = 0; break;
    case 'drunk': every(0.18, () => emit('bubble', c.x, 1.8, c.z, 1, { speed: 0.3, vy: 0.5, life: 1.6, size: 0.08, grow: 0.5 })); break;
    case 'bigbutt': every(0.12, () => emit('dust', c.x - fx * 0.4, 0.15, c.z - fz * 0.4, 1, { speed: 0.6, life: 1.0, size: 0.18, grow: 1.5 })); break;
    case 'breakdance': every(0.08, () => emit('dust', c.x, 0.1, c.z, 1, { speed: 1.4, life: 0.9, size: 0.15, grow: 1.5, spread: 0.6 })); break;
    case 'moonwalk': every(0.06, () => emit('spark', c.x, 0.08, c.z, 1, { spread: 0.3, speed: 0.3, life: 0.8, size: 0.04, col: [0.9, 0.9, 1], vy: 0.3 })); break;
    case 'beatbox': every(0.25, () => emit('spark', c.x, 1.6, c.z, 6, { spread: 0.1, speed: 2.2, life: 0.35, size: 0.04, col: [0.5, 0.9, 1] })); break;
    default: break;
  }
  emitAcc.set(c.id, acc);
}

// ------------------------------------------------------------
// 通信
// ------------------------------------------------------------
function connect() {
  if (S.ws || !booted) return;
  if (OFFLINE) {
    // オフライン版：ゲーム処理をこのブラウザの中で動かす
    if (!localGame) { localGame = createGame({ offline: true }); setInterval(localGame.step, 50); }
    const conn = {
      isLocal: true, close() {}, congested: () => false,
      send: (msg) => { const obj = typeof msg === 'string' ? JSON.parse(msg) : JSON.parse(JSON.stringify(msg)); queueMicrotask(() => onMessage(obj)); },
    };
    const h = localGame.connect(conn);
    S.ws = { readyState: 1, send: (str) => h.onMessage(str), close() {} };
    S.connected = true; S.needPos = true;
    S.ws.send(JSON.stringify({ t: 'hello', token, name: S.name, w: storeGet(WALLET_KEY) || undefined }));
    return;
  }
  let q = params.has('guest') ? '?guest=1' : '';
  if (ROOMS) {
    if (!creating && ROOM.length !== 4) { showTitle(); return; }
    q = `?${creating ? 'create=1' : 'room=' + ROOM}&tk=${encodeURIComponent(token)}`;
  }
  roomStop = false;
  const url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${q}`;
  const ws = new WebSocket(url);
  S.ws = ws;
  clearTimeout(connShowTimer);
  connShowTimer = setTimeout(() => { if (!S.connected) $('connScreen').classList.remove('hidden'); }, 1500);
  ws.onopen = () => {
    S.connected = true; S.needPos = true; netReset();
    $('connScreen').classList.add('hidden');
    ws.send(JSON.stringify({ t: 'hello', token, name: S.name, w: storeGet(WALLET_KEY) || undefined }));
  };
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } onMessage(m); };
  ws.onclose = () => {
    S.ws = null; S.connected = false; S.welcomed = false;
    clearTimeout(connShowTimer);
    connShowTimer = setTimeout(() => { if (!S.connected) $('connScreen').classList.remove('hidden'); }, 1500);
    clearTimeout(reconnectTimer);
    if (roomStop) { $('connScreen').classList.add('hidden'); clearTimeout(connShowTimer); return; }   // 部屋がない・いっぱい：つなぎ直さない
    reconnectTimer = setTimeout(connect, 1000);
  };
}
function send(obj) { if (S.ws && S.ws.readyState === 1) S.ws.send(JSON.stringify(obj)); }
// 画面に戻ったら即再接続
document.addEventListener('visibilitychange', () => { if (!document.hidden && !S.ws && S.name && !titleOn()) connect(); });
window.addEventListener('pageshow', () => { if (!S.ws && S.name && booted && !titleOn()) connect(); });

function onMessage(m) {
  switch (m.t) {
    case 'needName': S.name = ''; showTitle({ panel: 'name' }); break;
    case 'room':
      // 入った部屋の番号（作ったときもここで知らされる）
      creating = false; ROOM = String(m.code); roomStore.set(ROOM);
      try { history.replaceState(null, '', `${location.pathname}?room=${ROOM}`); } catch { /* */ }
      qrLoaded = false; monitorKey = ''; ledKey = ''; renderLobby();
      break;
    case 'noRoom': {
      const code = m.code ? String(m.code) : '';
      roomStop = true; creating = false; ROOM = ''; roomStore.set(''); playStore.set(false);
      try { history.replaceState(null, '', location.pathname); } catch { /* */ }
      showTitle({ panel: 'code', code, err: code ? `部屋番号 ${code} の部屋はありません（番号ちがい、またはもう終わった部屋です）` : '部屋番号を入れてください' });
      break;
    }
    case 'busy':
      roomStop = true; creating = false; playStore.set(false);
      showTitle({ err: `いまは部屋がいっぱいです（同時に${m.max}部屋まで）。少し待ってから作るか、ほかの部屋に入ってください` });
      break;
    case 'host': S.host = !!m.v; renderLobby(); break;
    case 'ver': onVer(m.v); break;
    case 'full':
      roomStop = true; playStore.set(false);
      if (S.ws) { try { S.ws.close(); } catch { /* */ } S.ws = null; }
      if (ROOMS) { const code = ROOM; ROOM = ''; roomStore.set(''); showTitle({ panel: 'code', code, err: `この部屋は満員です（${m.max}人まで）。だれかが抜けたら、もう一度「参加」を押してください` }); }
      else showTitle({ err: `満員です（${m.max}人まで）。だれかが抜けたら、もう一度「参加する」を押してください` });
      break;
    case 'welcome':
      S.welcomed = true; S.host = m.host; S.name = m.name; S.pid = m.pid;
      playStore.set(true);
      // タイトルは、自分の場所（すぐあとの phase）が届いてから消す
      if (titleOn()) { enterPending = true; clearTimeout(enterFallback); enterFallback = setTimeout(finishEnter, 1500); if (!S.needPos) finishEnter(); }
      updateLobbyHost();
      buildTouchButtons();
      updateScreens();
      break;
    case 'lobby': S.lobby = m; renderLobby(); break;
    // 試合が終わって別の場面（ロビー・準備など）へ移るときだけ、スロー・締めのカメラを終える。
    //  撃たれた本人には、撃たれたすぐあとに「試合中（もう生きていない）」の知らせが来るので、'game' では終えない
    //  （前はここで終えていて、撃たれた本人はスローにならず、結果画面も出なかった）
    case 'phase': netFlush(); if (m.phase !== 'result' && m.phase !== 'game') { slowReset(); GLANCE.clear(); if (S.finale && !S.finale.ended) { S.finale.ended = true; document.body.classList.remove('finale'); } } onPhase(m); break;
    case 'me': S.me = m.me || {}; break;
    case 'wallet': onWallet(m); break;
    case 'pts': S.lastPts = m; renderResultPts(); break;
    case 'snap': onSnapMsg(m); break;
    case 'po': onPong(m); break;
    case 'ev': onEvent(m); break;
    default: break;
  }
}

function onPhase(m) {
  const prev = S.phase;
  if (m.map && m.map !== S.mapId) setClientMap(m.map);
  if (m.phase !== 'lobby' && recordOpen()) closeRecord();   // 記録はロビーでだけ
  S.phase = m.phase; S.inGame = !!m.inGame; S.role = m.role || null; S.sym = m.sym || null;
  S.alive = m.alive !== false; S.practice = !!m.practice; S.quit = !!m.quit;
  if (m.mute !== undefined) S.muteMatch = !!m.mute;
  if (m.charId) S.myId = m.charId;
  if (m.roster) S.roster = m.roster;
  S.mates = (m.phase === 'countdown' || m.phase === 'game') && m.mates ? new Set(m.mates) : null;   // ほかの保菌者（白く光らせる）
  if (m.endsIn !== undefined) S.phaseEndsAt = now() + m.endsIn;
  if (m.x !== undefined && (S.needPos || prev !== m.phase)) {
    L.x = m.x; L.z = m.z; L.y = 0; L.vy = 0; L.yaw = m.yaw || 0;
    if (S.needPos || prev !== m.phase) L.camYaw = L.yaw;
    L.seat = m.seat !== undefined ? m.seat : -1;
    S.needPos = false;
  }
  if (enterPending && !S.needPos) finishEnter();
  if (prev !== m.phase) {
    held.dash = false;
    L.burstUntil = 0; L.drinkUntil = 0; L.relHold = false; L.saluteUntil = 0; L.knock = null; L.stam = 1; L.tired = false; held.dash = false;
    L.relLv = 0; L.selLv = 0; L.qPending = false; L.endureHeld = false; L.kickUntil = 0; L.stumbleUntil = 0; L.ragdollUntil = 0; L.ragdoll = null; L.flyUntil = 0;
    if (m.phase === 'prep' || m.phase === 'countdown') S.lastPts = null;   // 前の試合のポイントは出さない
    if (m.phase === 'countdown') {
      L.introStart = now(); startCountdown(m.endsIn ?? (RULES.countdownLead + RULES.countdown) * 1000, !!m.inGame);
      if (m.role === 'watcher') L.camPitch = 0.1;   // 一人称になったときの目線（まっすぐ少し下）
    }
    if (m.phase !== 'countdown' && m.phase !== 'game') stopCountdown();
    if (m.phase === 'game') { L.gameStartAt = now(); L.camPitch = m.role === 'watcher' ? 0.1 : 0.34; }   // 保菌者は少し上から見下ろす
    if (prev === 'game') L.camPitch = clamp(L.camPitch, -0.35, 0.75);
    if (m.phase !== 'game' && m.phase !== 'result') { S.shots = []; S.flashes = []; }   // 最後の弾は結果（締めのカメラ）でも飛んで弾ける
  }
  if (m.phase === 'prep') { S.prep = m; if (prev !== 'prep' && m.inGame) showLoading(); }
  if (m.phase === 'game' && prev !== 'game' && m.inGame && !(CD.goAt && Math.abs(now() - CD.goAt) < 1500)) play('go');   // カウントダウンで予約してあれば鳴らさない
  if (m.phase === 'result') {
    S.result = m.result;
    if (prev !== 'result' && !finaleActive()) play('whoosh');   // 場面が変わるときの短いBGM（結果画面）。締めのカメラのあとは、その終わりに鳴らす
  }
  if (m.phase === 'lobby') { S.ready = false; S.wantWatcher = S.wantWatcher; }
  S.team = (m.phase === 'countdown' || m.phase === 'game') && m.team ? m.team : [];   // 同じ陣営の仲間（頭の上に名前を出す）
  if (m.phase !== 'lobby') { closeChat(); BUBBLES.clear(); }
  if (prev === 'game' && m.phase === 'game' && !S.alive && S.inGame) {
    // （確保されたときも真ん中に文は出さない）
  }
  updateScreens();
  buildTouchButtons();
}

// ------------------------------------------------------------
// 通信：ほかの人の動きをなめらかに・通信の速さ
// ------------------------------------------------------------
// 届いた場所を、サーバーが送った時刻（ts）つきでためておき、少し前（INTERP ミリ秒前）の場所を一定の速さで描く。
//  電波がゆれて届く間かくがばらついても、人がカクッと止まったり急に進んだりしない（前は、いちばん新しい場所を追いかけていた）。
//  動き（anim）も同じ時刻に切りかえる（届いたスナップショットを NET.q にためて、その時刻が来たら onSnap）。
//  撃つ・蹴るときは、画面に映していた時刻（viewTs）をサーバーへ送り、サーバーはその時の場所で当たりを決める（core.js の histAt）
//  どれだけ前を描くか（delay）は、届く時間のばらつき（jit）に合わせて 70〜250ミリ秒で決める（電波がよければ短く、悪ければ長く）
const NET = { off: null, offS: 0, q: [], buf: new Map(), rtt: 0, rttN: 0, pingAt: 0, pongAt: 0, jit: 40, delay: 100 };
function netReset() { NET.off = null; NET.q.length = 0; NET.buf.clear(); NET.rtt = 0; NET.rttN = 0; NET.pongAt = 0; NET.jit = 40; NET.delay = 100; }
const netDelayWant = () => clamp(60 + NET.jit, 70, 250);
// 画面に映しているほかの人の時刻（サーバーの時計で）。まだわからなければ null
const viewTs = () => (NET.off === null ? null : Math.round(now() - NET.offS - NET.delay));
function onSnapMsg(m) {
  if (!Number.isFinite(m.ts)) { onSnap(m); return; }
  // off：サーバーの時計との差＋届くまでの時間。いちばん速く届いたときの値を使う（遅く届いた便があっても、描く時刻はゆれない）
  const off = now() - m.ts;
  if (NET.off === null) NET.offS = off;
  if (NET.off === null || off < NET.off) NET.off = off;
  NET.jit = Math.max(off - NET.off, NET.jit * 0.993);   // ばらつき：いちばん速い便より、どれだけ遅れて届いたか（大きい値をゆっくり忘れる）
  for (const a of m.c) {
    let b = NET.buf.get(a[0]);
    if (!b) NET.buf.set(a[0], (b = []));
    b.push([m.ts, a[2], a[3], a[4], a[5]]);
    if (b.length > 60) b.shift();   // 3秒ぶん（スローモーションのあとは少し前を描くので）
  }
  NET.q.push(m);
}
// ためておいたスナップショットを、すぐ全部使う（試合の場面が変わるとき）
function netFlush() { while (NET.q.length) onSnap(NET.q.shift()); }
// 毎フレーム：時刻が来たスナップショットを使い、描く時刻を返す
function netFrame(dt) {
  if (NET.off === null) return null;
  // スローモーションの間は、描く時刻の合わせ方（offS・delay）を止める：描く時刻が1こまに数ミリ秒しか進まないので、
  //  ここで数ミリ秒ずつ動かすと、人が行ったり来たりして「かくかく」見えた
  if (!slowOn()) {
    NET.off += dt * 10;   // 届くのが遅くなったときは、1秒に10ミリ秒ずつ描く時刻を遅らせる（速い便が来たらすぐ戻る）
    // 描く時刻（offS・delay）は、ゆっくり変える（急に変えると、ほかの人が一瞬速く・遅く動く）
    if (Math.abs(NET.off - NET.offS) > 400) NET.offS = NET.off;   // 大きくずれたとき（画面にもどった時など）は、すぐ合わせる
    NET.offS += (NET.off - NET.offS) * Math.min(1, dt * 2);
    NET.delay += (netDelayWant() - NET.delay) * Math.min(1, dt * 1.5);
  }
  const rs = wclock(now()) - NET.offS - NET.delay;   // スローモーションの間は、描く時刻もゆっくり進む（wclock）
  while (NET.q.length && (NET.q[0].ts <= rs || NET.q.length > 60)) onSnap(NET.q.shift());
  for (const [id, b] of NET.buf) if (!S.chars.has(id) && b.length && b[b.length - 1][0] < rs - 2000) NET.buf.delete(id);
  return rs;
}
// rs の時刻の場所 [x, y, z, yaw]。一度に大きく動いた（座る・押し出されるなど。秒速12mより速い）ときは、間をとらずにとぶ
function sampleBuf(b, rs) {
  const n = b.length;
  if (rs <= b[0][0]) return b[0];
  for (let i = n - 1; i > 0; i--) {
    const a = b[i - 1], c = b[i];
    if (rs < a[0]) continue;
    if (rs >= c[0]) {
      // いちばん新しい場所より先：次がまだ届かないときは、60ミリ秒までは今の速さで進める（それより先は止める）。とんだときは先読みしない
      const span = Math.max(1, c[0] - a[0]);
      if (Math.hypot(c[1] - a[1], c[3] - a[3]) > 0.012 * span) return c;
      const e = Math.min(rs - c[0], 60) / span;
      return [rs, c[1] + (c[1] - a[1]) * e, c[2], c[3] + (c[3] - a[3]) * e, c[4]];
    }
    if (Math.hypot(c[1] - a[1], c[3] - a[3]) > 0.012 * Math.max(1, c[0] - a[0])) return a;
    const k = (rs - a[0]) / Math.max(1, c[0] - a[0]);
    return [rs, a[1] + (c[1] - a[1]) * k, a[2] + (c[2] - a[2]) * k, a[3] + (c[3] - a[3]) * k, a[4] + angleDiff(c[4], a[4]) * k];
  }
  return b[n - 1];
}
// スローモーションの間：前後の点も使って、なめらかな曲線（Catmull-Rom）でつなぐ。直線でつなぐと、ゆっくり再生したとき
//  50ミリ秒（スローでは約0.3秒）ごとに速さや向きが急に変わって「かくかく」見えた。とんだ所は前と同じく間をとらない
function sampleBufSmooth(b, rs) {
  const n = b.length;
  if (n < 3 || rs <= b[0][0] || rs >= b[n - 1][0]) return sampleBuf(b, rs);
  let i = n - 2;
  while (i > 0 && b[i][0] > rs) i--;
  const p1 = b[i], p2 = b[i + 1], p0 = b[Math.max(0, i - 1)], p3 = b[Math.min(n - 1, i + 2)];
  const jump = (a, c) => Math.hypot(c[1] - a[1], c[3] - a[3]) > 0.012 * Math.max(1, c[0] - a[0]);
  if (jump(p1, p2) || jump(p0, p1) || jump(p2, p3)) return sampleBuf(b, rs);
  const u = (rs - p1[0]) / Math.max(1, p2[0] - p1[0]);
  // 間かくがちがう点でも速さがつながるように、前後の傾きは時間で割ってから使う（エルミート曲線）
  const dt = p2[0] - p1[0] || 1;
  const h = (k) => {
    const m1 = ((p2[k] - p0[k]) / (p2[0] - p0[0] || dt)) * dt, m2 = ((p3[k] - p1[k]) / (p3[0] - p1[0] || dt)) * dt;
    const u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * p1[k] + (u3 - 2 * u2 + u) * m1 + (-2 * u3 + 3 * u2) * p2[k] + (u3 - u2) * m2;
  };
  return [rs, h(1), h(2), h(3), p1[4] + angleDiff(p2[4], p1[4]) * u];
}
// 通信の速さ：2秒ごとに測る（行って帰ってくるまでの時間）
function netPing(t) {
  if (!S.ws || !S.connected || t - NET.pingAt < 2000) return;
  NET.pingAt = t; send({ t: 'pi', c: Math.round(t) });
}
function onPong(m) {
  if (!Number.isFinite(m.c)) return;
  const r = now() - m.c;
  if (r < 0 || r > 10000) return;
  NET.rtt = NET.rttN ? NET.rtt * 0.7 + r * 0.3 : r; NET.rttN++; NET.pongAt = now();
  updateNetInfo();
}
// 通信が悪いか（遅い、または5秒以上返事がない）
function netBad() {
  if (OFFLINE || !S.connected || !NET.rttN) return false;
  return NET.rtt > 250 || now() - NET.pongAt > 5000;
}
// ≡メニューの「通信」の表示と、悪いときだけ出す小さなしるし（≡ ボタンの左）
function updateNetInfo() {
  const el = $('netInfo');
  if (el) {
    if (OFFLINE || !NET.rttN) { el.textContent = ''; el.className = 'netInfo'; }
    else {
      const ms = Math.round(NET.rtt), lv = netBad() ? 'bad' : ms > 130 ? 'mid' : 'good';
      el.textContent = `通信 ${ms}ms（${lv === 'good' ? 'よい' : lv === 'mid' ? 'ふつう' : 'わるい'}）`;
      el.className = 'netInfo ' + lv;
    }
  }
  const w = $('netWarn');
  if (w) {
    w.classList.toggle('hidden', !netBad() || titleOn());
    w.classList.toggle('solo', $('menuBtn').classList.contains('hidden'));   // ≡ ボタンがない（PC）ときは右上のすみに
  }
}

function onSnap(m) {
  if (m.me) S.me = m.me;
  const t = now();
  const seen = new Set();
  for (const a of m.c) {
    const [id, type, x, y, z, yaw, anim, glow, butt, sway, flags] = a;
    let ch = S.chars.get(id);
    // 初めて見たときにもう倒れている体は、吹っ飛ぶ動きをとばして倒れた姿から
    if (!ch) { ch = { id, x, y, z, yaw, anim, animStart: anim === 'down' ? t - 10000 : t }; S.chars.set(id, ch); }
    ch.type = type; ch.tx = x; ch.ty = y; ch.tz = z; ch.tyaw = yaw;
    if (ch.anim !== anim) { ch.anim = anim; ch.animStart = t; }
    ch.glow = glow; ch.butt = butt; ch.sway = sway; ch.flags = flags;
    ch.lk = a[11] || '';   // お店で買った見た目（ロビーの帽子・監視員の装備と銃の色）
    seen.add(id);
  }
  for (const id of [...S.chars.keys()]) if (!seen.has(id)) S.chars.delete(id);
}

function charPos(id) {
  if (id === S.myId) return { x: L.x, z: L.z };
  const c = S.chars.get(id);
  return c ? { x: c.x, z: c.z } : { x: 0, z: 0 };
}

function onEvent(m) {
  const t = now();
  switch (m.k) {
    case 'snd':
      if (GLANCE_SND[m.s]) glanceAt(m.x, m.z, GLANCE_SND[m.s] * (m.small ? 0.7 : 1), t);   // 近くの人がちらっと見る
      // おならは押している間ずっと鳴る（短いと「プゥ」、長いと「ぷぅぅぅっぶりぶりぶり」）
      if (m.s === 'fartOn') {
        fartStart(m.id, () => charPos(m.id));
        // 出した瞬間に、おしりから「プッ」と見えるガスのかたまり（短押しでも分かるように）。ほかの人は体を少し前の姿で描くので遅らせる
        const ch = S.chars.get(m.id), yaw = m.id === S.myId ? L.yaw : ch ? ch.yaw : 0;
        const puff = () => { const fx = Math.sin(yaw), fz = Math.cos(yaw), p = m.id === S.myId ? { x: L.x, z: L.z } : charPos(m.id);
          emit('gas', p.x - fx * 0.38, 0.72, p.z - fz * 0.38, 7, { speed: 0.9, life: 2.0, size: 0.24, grow: 2.2, vx: -fx * 1.1, vz: -fz * 1.1, vy: 0.12, spread: 0.12 }); };
        if (m.id === S.myId || NET.off === null) puff(); else setTimeout(puff, NET.delay);
        break;
      }
      if (m.s === 'fartOff') { fartStop(m.id); break; }
      // 飛び蹴りの叫び声・床に落ちた音（自分のは押したとき・落ちたときにもう鳴らしている）
      if (m.s === 'flyKick' || m.s === 'flyLand') {
        if (m.id === S.myId) break;
        if (m.s === 'flyKick') { play('flyKick', m.x, m.z, { near: 4, far: 30, vol: 1.2 }); play('kickSwing', m.x, m.z, { small: true, delay: 0.05 }); }
        else play('flyLand', m.x, m.z, { near: 4, far: 26 });
        break;
      }
      // 拍手：その人の手を合わせる（自分の拍手は押したときにもう鳴らしている）
      if (m.s === 'clap') {
        if (m.id === S.myId) break;
        clapAt.set(m.id, now());
        play('clap', m.x, m.z, { near: 3, far: 26, vol: 1.35, delay: CLAP.hit });
        break;
      }
      // 小さいくしゃみは、頭が前に振れる瞬間（0.25秒後）に「くしゅん」としぶき
      // 自販機の音は飲む動きと同じ時刻に。ほかの人の体は少し前（NET.delay）の姿で描くので、そのぶん遅らせる
      const vd = m.s === 'vend' && m.id !== S.myId && NET.off !== null ? NET.delay / 1000 : 0;
      play(m.s, m.x, m.z, { small: m.small, n: m.n || 0, big: m.s === 'fart' && !m.small, delay: (m.s === 'sneezeS' ? 0.25 : 0) + vd });
      if (m.s === 'fart') emit('gas', m.x, 0.7, m.z, 5, { speed: 0.4, life: 1.6, size: 0.18, grow: 1.6, vy: 0.1 });
      else if (m.s === 'sneezeS') setTimeout(() => emit('spray', m.x, 1.55, m.z, 10, { speed: 1.2, g: 5, life: 0.5, size: 0.03 }), 250);
      else if (m.s === 'burp') emit('bubble', m.x, 1.7, m.z, 3, { speed: 0.2, vy: 0.4, life: 1.0, size: 0.06 });
      break;
    case 'hey':
      speakHey(m.x, m.z);
      // 「Hey!」が聞こえたら、敬礼ボタンを少しのあいだ光らせて知らせる
      if (S.role !== 'watcher') {
        const sb = $('tbSal');
        if (sb) { sb.classList.add('call'); clearTimeout(salCallTimer); salCallTimer = setTimeout(() => sb.classList.remove('call'), 2500); }
      }
      break;
    case 'shot': {
      // 弾（参考：OUTLIER の麻酔銃）：銃口から紫の楕円のエネルギー弾が飛んでいき、何かに当たるとそこで弾ける（shotFire・updateShots）
      const mine = fpMode() && L.muzzle && Math.hypot(m.ox - L.x, m.oz - L.z) < 1.2;
      if (mine) gunKick = 1;
      if (m.id) shotAt.set(m.id, t);   // ほかの人から見た監視員の反動
      shotFire(m, mine, wclock(t));
      play('gun', m.ox, m.oz, { near: 8, far: 60, minGain: 0.3, g: (SHOP_BY_ID[m.g] || {}).snd });   // 撃つ音（銃ごと）
      break;
    }
    case 'caught':
      toast(`${m.name} が確保された！`);
      play('catch');
      if (m.last) startFinale(m, t);   // 最後の保菌者：締めのカメラ
      break;
    case 'burst': {
      { const bp = m.id === S.myId ? { x: L.x, z: L.z } : S.chars.get(m.id); if (bp) glanceAt(bp.x, bp.z, 12, t); }   // 暴発：近くの人がちらっと見る
      if (m.id === S.myId) {
        L.burstUntil = t + m.dur; L.burstSym = m.sym; L.burstStart = t; L.relHold = false; L.seat = -1; L.saluteUntil = 0; L.flyUntil = 0; L.standFrom = null; L.standUntil = 0;
        L.bdir = L.yaw + (m.sym === 'moonwalk' ? Math.PI : 0); L.bnext = t + 1200; L.endureHeld = false;
        toast('暴発！');
      }
      // 音楽が流れるのは音楽系の4つだけ。ほかは症状の音だけ
      const big = { fart: 'fart', sneeze: 'sneezeBig', drunk: 'burp', bulb: 'bulbFlash', bigbutt: 'wiggle' }[m.sym];
      if (big) play(big, m.x, m.z, { near: 5, far: 34, big: true, vol: 1.2 });
      if (m.sym === 'curse') rageLoop(m.dur, () => charPos(m.id));
      burstMusic(m.sym, m.dur, () => charPos(m.id));
      break;
    }
    case 'knock': L.knock = { dx: m.dx, dz: m.dz, left: 0.25 }; L.stumbleUntil = t + 900; break;
    case 'ragdoll':
      // キックが当たった：人形のように脱力して、蹴られた方向へ吹っ飛ぶ（蹴った人の方を向いたまま背中から）
      if (L.relHold) releaseUp();
      L.ragdoll = { dx: m.dx, dz: m.dz, t0: t, done: 0 }; L.ragdollUntil = t + RULES.ragdollTime * 1000; L.flyUntil = 0;
      L.yaw = Math.atan2(-m.dx, -m.dz); L.knock = null; L.stumbleUntil = 0; L.kickUntil = 0; L.saluteUntil = 0; L.qPending = false; L.drinkUntil = 0;
      if (L.seat >= 0) L.seat = -1;
      L.standFrom = null; L.standUntil = 0;
      L.y = 0; L.vy = 0;
      break;
    case 'burstEnd': if (m.id === S.myId) L.burstUntil = 0; break;
    case 'kick': break;
    case 'chat': addChat(m); break;
    case 'seat': L.seat = m.seat; L.x = m.x; L.z = m.z; L.yaw = m.yaw; L.seatFace = m.yaw; L.y = 0; L.vy = 0; L.standFrom = null; L.standUntil = 0; break;
    case 'drink': L.drinkUntil = t + m.dur; L.yaw = m.yaw; L.saluteUntil = 0; break;
    case 'toast': toast(m.msg); break;
    case 'shopNo': if (shopOpen()) shopMsg('ポイントが足りません', true); break;
    case 'walletBad': wcodeWait = false; if (wcodeOpen()) wcodeHint('コードがちがいます。全部コピーできているか確かめてください', true); break;
    default: break;
  }
}

// ------------------------------------------------------------
// 入力
// ------------------------------------------------------------
const keys = new Set();
const held = { dash: false };
const joy = { x: 0, y: 0, id: null };
let pointerLocked = false;

function typing() {
  const a = document.activeElement;
  return a && ((a.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button'].includes(a.type)) || a.tagName === 'SELECT');
}
// 遊び方・症状記録・メニュー・設定・ボタン配置の画面を開いているか（開いている間はゲームの操作キーを受けつけない）
function uiOpen() {
  return howtoOpen() || recordOpen() || menuOpen() || optOpen() || layoutEditing || !$('settingsModal').classList.contains('hidden') || titleOn() || shopOpen() || wcodeOpen();
}
window.addEventListener('keydown', (e) => {
  if (typing() && e.code !== 'Escape') return;
  if (e.code === 'Escape' && document.activeElement && document.activeElement.blur) document.activeElement.blur();
  initAudio();
  if (uiOpen() && e.code !== 'Escape' && !(e.code === 'KeyJ' && recordOpen())) {
    if (['Space', 'Enter', 'NumpadEnter'].includes(e.code) && !typing()) e.preventDefault();
    return;
  }
  if (e.repeat) { if (['KeyQ', 'Space'].includes(e.code)) e.preventDefault(); return; }
  keys.add(e.code);
  switch (e.code) {
    case 'ShiftLeft': case 'ShiftRight': held.dash = true; break;
    case 'Space': e.preventDefault(); doJump(); break;
    case 'KeyR': if (S.phase === 'game' && S.role === 'hazmat') endureDown(); else doSalute(); break;
    case 'KeyQ': releaseDown(0, true); break;
    case 'KeyE': case 'KeyC': doAction(); break;
    case 'KeyF': if (S.role === 'watcher' && S.phase === 'game') doRollcall(); else doSalute(); break;
    case 'KeyJ': if (recordOpen()) closeRecord(); break;   // 記録はロビーのタブレットからだけ開く
    // ロビー：Enter＝準備完了、V＝監視員希望
    case 'Enter': case 'NumpadEnter': if (S.phase === 'lobby' && S.welcomed && !$('readyBar').classList.contains('hidden')) toggleReady(); break;
    case 'KeyV': if (S.phase === 'lobby' && S.welcomed && !$('readyBar').classList.contains('hidden')) toggleWatcher(); break;
    case 'KeyT': if (S.phase === 'lobby' && S.welcomed) { e.preventDefault(); openChat(); } break;   // ロビーのチャット
    case 'Escape':
      if (wcodeOpen()) closeWCode(); else if (shopOpen()) closeShop(); else if (howtoOpen()) closeHowto(); else if (recordOpen()) closeRecord(); else if (optOpen()) closeOpt(); else if (menuOpen()) closeMenu();
      else if (!$('settingsModal').classList.contains('hidden')) closeSettings();
      else if (titleOn()) { if (!$('namePanel').classList.contains('hidden')) nameBack(); else closeTitlePanels(); }
      break;
    default: break;
  }
});
window.addEventListener('keydown', (e) => {
  // 症状記録を開いている間は A/D・←→ でページ送り
  if (!recordOpen()) return;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft' || e.code === 'KeyW' || e.code === 'ArrowUp') stepRecord(-1);
  if (e.code === 'KeyD' || e.code === 'ArrowRight' || e.code === 'KeyS' || e.code === 'ArrowDown') stepRecord(1);
  switch (e.code) {
    default: break;
  }
});
window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') held.dash = false;
  if (e.code === 'KeyQ') { if (L.qPending) { L.qPending = false; fireSingle(0); } releaseUp(); }
  if (e.code === 'KeyR') endureUp();
});
window.addEventListener('blur', () => { keys.clear(); held.dash = false; releaseUp(); endureUp(); });

// マウス（PC）
let mouseDrag = null;
canvas.addEventListener('mousedown', (e) => {
  initAudio();
  if (isTouch) return;
  if (!pointerLocked && canvas.requestPointerLock && S.welcomed) lockPointer();
  if (pointerLocked && e.button === 0) {
    if (S.role === 'watcher' && S.phase === 'game') doShoot();
    else if (keys.has('KeyQ') || L.relHold) levelDown(1);    // レベルを選べる症状：Q＋左クリック
    else doKick();
  }
  if (pointerLocked && e.button === 2 && (keys.has('KeyQ') || L.relHold)) levelDown(2);   // Q＋右クリック（3段階の症状）
  if (!pointerLocked) mouseDrag = { x: e.clientX, y: e.clientY };
});
window.addEventListener('mouseup', (e) => { mouseDrag = null; if (e.button === 0) levelUp(1); if (e.button === 2) levelUp(2); });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
// マウスの動き：ポインターロック直後の1回目や、ブラウザがたまに出す飛び値（数百px）は捨てる
//  （視点が急にガクッとずれる原因）。直近の動きの大きさと比べて極端に大きいものも捨てる
const mouseHist = [];
let skipMouse = 0;
window.addEventListener('mousemove', (e) => {
  if (pointerLocked) {
    const dx = e.movementX || 0, dy = e.movementY || 0, m = Math.hypot(dx, dy);
    if (skipMouse > 0) { skipMouse--; return; }
    const avg = mouseHist.length ? mouseHist.reduce((a, b) => a + b, 0) / mouseHist.length : 0;
    if (m > 250 || (m > 80 && m > avg * 8 + 30)) return;
    mouseHist.push(m); if (mouseHist.length > 6) mouseHist.shift();
    const k = 0.0024 * OPT.sens;
    turnCam(dx * k, dy * k * (OPT.invY ? -1 : 1));
  } else if (mouseDrag) {
    turnCam((e.clientX - mouseDrag.x) * 0.005 * OPT.sens, (e.clientY - mouseDrag.y) * 0.004 * OPT.sens * (OPT.invY ? -1 : 1));
    mouseDrag = { x: e.clientX, y: e.clientY };
  }
});
document.addEventListener('pointerlockchange', () => {
  pointerLocked = document.pointerLockElement === canvas;
  if (pointerLocked) { skipMouse = 2; mouseHist.length = 0; }
});
// ポインターロックは、できれば「生の」マウス入力で（Windowsの加速や飛び値が出にくい）
function lockPointer() {
  if (!canvas.requestPointerLock) return;
  try {
    const p = canvas.requestPointerLock({ unadjustedMovement: true });
    if (p && p.catch) p.catch(() => { try { canvas.requestPointerLock(); } catch { /* */ } });
  } catch { try { canvas.requestPointerLock(); } catch { /* */ } }
}
function fpMode() { return S.role === 'watcher' && S.inGame && S.alive && (S.phase === 'game' || S.phase === 'countdown') && watcherIntroU(now()) >= 1; }
// 監視員のカウントダウン（ユーザーの希望）：はじめは保菌者と同じ三人称で、カメラがぐるっと1周（W_ORBIT の割合まで）→
//  頭の後ろからカメラが入りこんで一人称へ。カウントダウンが終わる少し前（0.3秒前）に一人称になる。0〜1、ふつうは1
const W_ORBIT = 0.7;
function watcherIntroU(t) {
  if (S.phase !== 'countdown' || S.role !== 'watcher' || !S.inGame || !S.alive || !L.introStart) return 1;
  return clamp((t - L.introStart) / ((RULES.countdownLead + RULES.countdown) * 1000 - 300), 0, 1);
}
function turnCam(dx, dy) {
  L.camYaw -= dx;
  // 一人称は上下に広く、三人称は天井や床に入り込まない範囲
  L.camPitch = fpMode() ? clamp(L.camPitch + dy, -1.1, 1.1) : clamp(L.camPitch + dy, -0.35, 0.75);
}

// タッチ：視点ドラッグ
const camTouch = { id: null, x: 0, y: 0 };
// 指を離した知らせ（pointerup）が来ないことがある：iPad の画面のはしからのスワイプ・アプリの切りかえ・通知など。
// そのままだと「視点の指」「スティックの指」が使用中のまま残り、視点やスティックが二度と動かなくなるので、元にもどす
function resetTouches() {
  camTouch.id = null;
  if (joy.id !== null) joyEnd({ pointerId: joy.id });
  for (const f of [...heldUps]) f();
  heldUps.clear();
}
// ほかに触れている指がない状態で触れた（isPrimary）＝前の指はもう全部はなれている
// 同じ番号の指がもう一度ふれた＝その番号の前の指は、離した知らせが来ないまま終わっている（iPhone・iPad は指の番号を使い回す。
//  前のスティックの番号が残っていると、新しい視点の指がスティックとして動き、視点が回らなくなる）
document.addEventListener('pointerdown', (e) => {
  if (e.pointerType === 'mouse') return;
  if (e.isPrimary && (camTouch.id !== null || joy.id !== null || heldUps.size)) { resetTouches(); return; }
  if (e.pointerId === camTouch.id) camTouch.id = null;
  if (e.pointerId === joy.id) joyEnd({ pointerId: joy.id });
}, { capture: true });
// 画面のどこで指を離しても（ボタンの上でも）、視点・スティックの指なら終わりにする
document.addEventListener('pointerup', (e) => endCam(e), { capture: true });
document.addEventListener('pointercancel', (e) => endCam(e), { capture: true });
document.addEventListener('touchend', (e) => { if (e.touches && e.touches.length === 0) resetTouches(); }, { capture: true });
document.addEventListener('touchcancel', (e) => { if (e.touches && e.touches.length === 0) resetTouches(); }, { capture: true });
window.addEventListener('blur', resetTouches);
window.addEventListener('pagehide', resetTouches);
document.addEventListener('visibilitychange', () => { if (document.hidden) resetTouches(); });
canvas.addEventListener('pointerdown', (e) => {
  initAudio();
  if (e.pointerType === 'mouse') return;
  // 左下の広い範囲に触れたら、そこにスティックが出る（小さな円をねらわなくてよい）
  if (joy.id === null && joyZone(e)) { joyStart(e, true); try { canvas.setPointerCapture(e.pointerId); } catch { /* */ } return; }
  if (camTouch.id === null) {
    camTouch.id = e.pointerId; camTouch.x = e.clientX; camTouch.y = e.clientY;
    try { canvas.setPointerCapture(e.pointerId); } catch { /* */ }   // 指がボタンの上へ出ても、視点の指のまま
  }
});
canvas.addEventListener('pointermove', (e) => {
  if (e.pointerId === joy.id) { joyMove(e); return; }
  if (e.pointerId !== camTouch.id) return;
  turnCam((e.clientX - camTouch.x) * 0.007 * OPT.sens, (e.clientY - camTouch.y) * 0.005 * OPT.sens * (OPT.invY ? -1 : 1));
  camTouch.x = e.clientX; camTouch.y = e.clientY;
});
function endCam(e) { if (e.pointerId === camTouch.id) camTouch.id = null; if (e.pointerId === joy.id) joyEnd(e); }
canvas.addEventListener('pointerup', endCam);
canvas.addEventListener('pointercancel', endCam);

// タッチ：スティック
const joyEl = $('joy'), knob = $('joyKnob');
let joyHome = null;   // 指の位置に出したスティックを、離したら元の場所に戻す
function joyZone(e) {
  if (!isTouch || $('touch').classList.contains('hidden')) return false;
  return e.clientX < window.innerWidth * 0.42 && e.clientY > window.innerHeight * 0.32;
}
function joyStart(e, floating) {
  initAudio(); joy.id = e.pointerId;
  if (floating) {
    const w = joyEl.offsetWidth || 120;
    joyHome = { left: joyEl.style.left, top: joyEl.style.top, bottom: joyEl.style.bottom };
    const x = clamp(e.clientX, w / 2 + 4, window.innerWidth - w / 2 - 4), y = clamp(e.clientY, w / 2 + 4, window.innerHeight - w / 2 - 4);
    joyEl.style.left = (x - w / 2) + 'px'; joyEl.style.top = (y - w / 2) + 'px'; joyEl.style.bottom = 'auto';
  }
  joyMove(e);
}
joyEl.addEventListener('pointerdown', (e) => { joyStart(e, false); joyEl.setPointerCapture(e.pointerId); });
joyEl.addEventListener('pointermove', (e) => { if (e.pointerId === joy.id) joyMove(e); });
const joyEnd = (e) => {
  if (e.pointerId !== joy.id) return;
  joy.id = null; joy.x = joy.y = 0; knob.style.transform = '';
  if (joyHome) { joyEl.style.left = joyHome.left; joyEl.style.top = joyHome.top; joyEl.style.bottom = joyHome.bottom; joyHome = null; }
};
joyEl.addEventListener('pointerup', joyEnd);
joyEl.addEventListener('pointercancel', joyEnd);
function joyMove(e) {
  const r = joyEl.getBoundingClientRect();
  let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
  const d = Math.hypot(dx, dy), max = r.width / 2 - 10;
  if (d > max) { dx *= max / d; dy *= max / d; }
  knob.style.transform = `translate(${dx}px, ${dy}px)`;
  joy.x = dx / max; joy.y = -dy / max;
}

// タッチボタン
function updateDashBtn() { const b = $('tbDash'); if (b) { b.classList.toggle('on', held.dash && !L.tired); b.classList.toggle('cd', L.tired); } }
// スタミナを使うのは、試合中の保菌者だけ（監視員は試合中いつもダッシュ・スタミナ無限）
const stamUsed = () => S.role === 'hazmat' && S.inGame && S.phase === 'game';
// 拍手している間（最後に押してから CLAP_WALK ミリ秒）は、走っていても歩きになる
const CLAP_WALK = 450;
const clappingNow = () => S.sym && SYMPTOMS[S.sym] && SYMPTOMS[S.sym].rapid && now() - (L.lastClap || 0) < CLAP_WALK;
function dashNow() {
  if (S.role === 'watcher' && S.inGame && S.phase === 'game') return true;
  if (clappingNow()) return false;
  const want = held.dash || keys.has('ShiftLeft') || keys.has('ShiftRight');
  return want && !(stamUsed() && (L.tired || L.stam <= 0));
}
// ボタンに数字（残り秒数）を重ねる
function setNum(el, n) { const i = el.querySelector('.num'); if (i && i.textContent !== String(n)) i.textContent = String(n); }
// 画面の高さで3段階の大きさにする（アプリ内の横画面は高さ300px前後）。設定の「大きさ」も掛ける
function touchSize() {
  const h = window.innerHeight, k = OPT.btnScale || 1;
  const z = h < 360 ? { k: 0, sm: 50, big: 58, u: 60, m: 8 } : h < 520 ? { k: 1, sm: 56, big: 66, u: 70, m: 12 } : { k: 2, sm: 62, big: 76, u: 84, m: 18 };
  return { ...z, sm: z.sm * k, big: z.big * k, u: z.u * k };
}
// ボタンの置き場所（スロット）。右下から数えた列・段。設定で動かした場所があればそちらを使う
const SLOT_DEF = {
  jump: { col: 0, row: 0, big: true, name: 'ジャンプ' },
  dash: { col: 1, row: 0, big: true, name: 'ダッシュ' },
  kick: { col: 2, row: 0, name: 'キック' },
  rel: { col: 0, row: 1, big: true, name: '発散' },
  act: { col: 1, row: 1, name: '行動' },
  // 敬礼（監視員は点呼）：いつでもすぐ押せるように、ボタンのかたまりの上（右上）に大きく置く
  salute: { col: 0.4, row: 3.0, big: true, k: 1.12, name: '敬礼' },
  endure: { col: 1, row: 2, name: '我慢' },
  lvl: { col: 0, row: 2, name: '段階' },
};
// スマホのはじめの配置（画面の幅・高さに対する割合。s は大きさの倍率）
const DEFAULT_LAYOUT = {
  jump: { x: 0.850, y: 0.366 }, dash: { x: 0.827, y: 0.630 }, kick: { x: 0.042, y: 0.429 },
  rel: { x: 0.937, y: 0.536 }, act: { x: 0.719, y: 0.672 }, salute: { x: 0.912, y: 0.817 },
  endure: { x: 0.788, y: 0.849 }, lvl: { x: 0.952, y: 0.311 }, joy: { x: 0.107, y: 0.761 },
};
// 監視員（試合中）のはじめの配置：ジャンプ・射撃・点呼・スティック（ダッシュボタンはない）
const DEFAULT_LAYOUT_W = { jump: { x: 0.827, y: 0.630 }, rel: { x: 0.937, y: 0.536 }, salute: { x: 0.912, y: 0.817 }, joy: { x: 0.107, y: 0.761 } };
// 今どちらの配置を使うか（'h'：保菌者・ふだん、'w'：試合中の監視員）。配置画面で編集中の内容があればそれを先に使う
let LAYROLE = 'h', LAYOVER = null;
const layOf = (slot) => {
  if (LAYOVER && LAYOVER[slot]) return LAYOVER[slot];
  const own = LAYROLE === 'w' ? OPT.layoutW : OPT.layout, def = LAYROLE === 'w' ? DEFAULT_LAYOUT_W : DEFAULT_LAYOUT;
  return (own && own[slot]) || def[slot] || DEFAULT_LAYOUT[slot] || null;
};
// ボタン1つの大きさ（画面の高さ・設定の「ボタンの大きさ」・配置画面で決めた倍率）
function slotSize(slot, Z) {
  const d = SLOT_DEF[slot];
  return (d.big ? Z.big : Z.sm) * (d.k || 1) * ((layOf(slot) || {}).s || 1);
}
function joySize(Z) {
  return Math.round((Z.k === 0 ? 100 : Z.k === 1 ? 120 : 140) * (OPT.btnScale || 1) * ((layOf('joy') || {}).s || 1));
}
let safeR = 0, safeB = 0;
function readSafe() {
  const p = $('safeProbe');
  if (!p) return;
  const cs = getComputedStyle(p);
  safeR = parseFloat(cs.paddingRight) || 0; safeB = parseFloat(cs.paddingBottom) || 0;
}
function slotCenter(slot, Z) {
  const lay = layOf(slot);
  if (lay) {
    // 画面からはみ出さないようにする
    const h = slotSize(slot, Z) / 2;
    return [clamp(lay.x * window.innerWidth, h + 2, window.innerWidth - h - 2), clamp(lay.y * window.innerHeight, h + 2, window.innerHeight - h - 2)];
  }
  const d = SLOT_DEF[slot];
  const half = ((d.big ? Z.big : Z.sm) * (d.k || 1)) / 2;
  // 上のボタン（記録・メニュー）にかからないように、上は 46px＋半径までにとどめる
  const cy = Math.max(46 + half, window.innerHeight - safeB - (Z.m + Z.big / 2 + d.row * Z.u));
  return [window.innerWidth - safeR - (Z.m + Z.big / 2 + d.col * Z.u), cy];
}
// ボタンの中身：絵＋小さな名前（cd があると数字を重ねる）
const btnHtml = (icon, label) => `${ICONS[icon] || ''}<small>${label}</small><i class="num"></i>`;
// 段階ボタンの中身：いま選んでいる緩和行動の絵と名前、上に段階の点
function lvBtnHtml(S2) {
  const n = S2.lv.length, i = L.selLv % n;
  const dots = `<span class="lvdots">${S2.lv.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</span>`;
  return dots + btnHtml('lv_' + S.sym + '_' + i, S2.lv[i]);
}
let tbKey = '', layoutEditing = false;
function buildTouchButtons(force = false) {
  const box = $('tbtns');
  const show = isTouch && canControlPhase() && !layoutEditing;
  const Z = touchSize();
  if (!layoutEditing) { LAYROLE = S.phase === 'game' && S.role === 'watcher' ? 'w' : 'h'; LAYOVER = null; }
  const key = [show, S.phase, S.role, S.sym, Z.k, window.innerWidth, window.innerHeight, OPT.btnScale, JSON.stringify(OPT.layout), JSON.stringify(OPT.layoutW), LAYROLE].join('|');
  if (!force && key === tbKey) return;
  tbKey = key;
  readSafe();
  for (const f of [...heldUps]) f();   // 作り直す前に、押したままのボタンを離す（消えたボタンの「離した」は来ないので）
  box.innerHTML = '';
  box.className = 'sz' + Z.k;
  document.body.classList.toggle('tsz0', Z.k === 0);
  document.documentElement.style.setProperty('--tbA', String(OPT.btnAlpha ?? BTN_ALPHA));
  $('touch').classList.toggle('hidden', !show);
  if (!show) return;
  const defs = [];
  const B = (slot, icon, label, opts = {}) => defs.push({ slot, icon, label, ...opts });
  B('jump', 'jump', 'ジャンプ', { down: doJump });
  // 監視員は試合中いつもダッシュなので、ダッシュボタンはない
  if (!(S.phase === 'game' && S.role === 'watcher')) B('dash', 'dash', 'ダッシュ', { id: 'tbDash', down: () => { if (L.tired) return; held.dash = !held.dash; updateDashBtn(); } });
  if (S.phase === 'game' && S.role === 'watcher') {
    B('rel', 'shoot', '射撃', { down: doShoot, id: 'tbShoot', main: true });
    B('salute', 'roll', '点呼', { down: doRollcall, id: 'tbRoll', cls: 'sal' });
  } else if (S.phase === 'game' && S.role === 'hazmat') {
    const S2 = S.sym ? SYMPTOMS[S.sym] : null;
    if (S2) {
      // 発散ボタンは1つ。段階を選べる症状は、となりの「段階」ボタンで強さを切り替える
      const label = S2.ctrl === 'level' ? S2.lv[L.selLv % S2.lv.length] : S2.act;
      B('rel', S.sym, label, { id: 'tbRel', main: true, rel: S2 });
      if (S2.ctrl === 'level') B('lvl', 'lvl', '', { id: 'tbLv', down: () => cycleLevel(S2), lv: S2 });
    }
    B('salute', 'salute', '敬礼', { down: doSalute, id: 'tbSal', cls: 'sal' });
    B('kick', 'kick', 'キック', { down: doKick, id: 'tbKick' });
    B('act', 'act', '行動', { down: doAction, id: 'tbAct' });
    B('endure', 'endure', '我慢', { down: endureDown, up: endureUp, id: 'tbEnd' });
  } else {
    B('salute', 'salute', '敬礼', { down: doSalute, id: 'tbSal', cls: 'sal' });
    B('act', 'act', '行動', { down: doAction, id: 'tbAct' });
    B('kick', 'kick', 'キック', { down: doKick, id: 'tbKick' });
  }
  for (const d of defs) {
    const el = document.createElement('button');
    const big = SLOT_DEF[d.slot].big;
    el.className = 'tb' + (big ? ' big' : '') + (d.main ? ' main' : '') + (d.cls ? ' ' + d.cls : '');
    el.innerHTML = d.lv ? lvBtnHtml(d.lv) : btnHtml(d.icon, d.label);
    const size = slotSize(d.slot, Z);
    const [cx, cy] = slotCenter(d.slot, Z);
    el.style.width = el.style.height = size + 'px';
    el.style.left = (cx - size / 2) + 'px'; el.style.top = (cy - size / 2) + 'px';
    if (d.id) el.id = d.id;
    if (d.rel) { setupRelButton(el, d.rel); box.appendChild(el); continue; }
    const up = () => { if (!heldUps.has(up)) return; heldUps.delete(up); el.classList.remove('press'); d.up && d.up(); };
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); initAudio(); try { el.setPointerCapture(e.pointerId); } catch { /* */ } el.classList.add('press'); heldUps.add(up); d.down && d.down(); });
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    box.appendChild(el);
  }
  // スティックの大きさと不透明度
  const js = joySize(Z);
  joyEl.style.width = joyEl.style.height = js + 'px';
  knob.style.width = knob.style.height = Math.round(js * 0.38) + 'px';
  knob.style.left = knob.style.top = Math.round(js * 0.31) + 'px';
  const jl = layOf('joy');
  if (jl) {
    const jx = clamp(jl.x * window.innerWidth, js / 2 + 2, window.innerWidth - js / 2 - 2), jy = clamp(jl.y * window.innerHeight, js / 2 + 2, window.innerHeight - js / 2 - 2);
    joyEl.style.left = (jx - js / 2) + 'px';
    joyEl.style.top = (jy - js / 2) + 'px'; joyEl.style.bottom = 'auto';
  } else { joyEl.style.left = ''; joyEl.style.top = ''; joyEl.style.bottom = ''; }
  updateDashBtn();
}
// 段階を選べる症状は、「段階」ボタンを押すたびに 弱→強（→大技）→弱… と切り替わる
// 発散の段階を1つ進める（スマホの「段階」ボタン）。発散している間は変えない
let lvMeterTimer = 0;
function cycleLevel(S2) {
  const n = S2.lv.length;
  if (L.relHold) { const b = $('tbLv'); if (b) { b.classList.add('deny'); setTimeout(() => b.classList.remove('deny'), 250); } return; }
  L.selLv = (L.selLv + 1) % n;
  // 一覧は出さずに、段階ボタンの絵と名前をその緩和行動に変える（発散ボタンの名前も合わせる）
  const lb = $('tbLv');
  if (lb) {
    lb.innerHTML = lvBtnHtml(S2);
    lb.classList.remove('lvswap'); void lb.offsetWidth; lb.classList.add('lvswap');
  }
  const rel = $('tbRel');
  if (rel) { const sm = rel.querySelector('small'); if (sm) sm.textContent = S2.lv[L.selLv]; }
}
// 発散ボタン：押すと、いま選んでいる段階で発散（長押しの症状は離すまで）
function setupRelButton(el, S2) {
  const levels = S2.ctrl === 'level' ? S2.lv.length : 1;
  let pid = null;
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); initAudio();
    try { el.setPointerCapture(e.pointerId); } catch { /* */ }
    pid = e.pointerId;
    el.classList.add('press');
    heldUps.add(force);
    releaseDown(levels > 1 ? L.selLv % levels : 0);
  });
  const up = (e) => {
    if (e.pointerId !== pid) return;
    pid = null; heldUps.delete(force); el.classList.remove('press');
    releaseUp();
  };
  const force = () => up({ pointerId: pid });
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
}
window.addEventListener('resize', () => buildTouchButtons());

// ------------------------------------------------------------
// ボタン配置の変更（設定から）：ボタンを指で動かして「完了」
// 配置画面：保菌者と監視員の配置を切りかえて編集できる。切りかえても、完了を押すまで両方の編集を覚えておく
let leRole = 'h';
const lePending = { h: null, w: null };
function leCapture() {
  const o = {};
  for (const el of $('leStage').children) {
    const w = parseFloat(el.style.width);
    o[el.dataset.slot] = { x: (parseFloat(el.style.left) + w / 2) / window.innerWidth, y: (parseFloat(el.style.top) + w / 2) / window.innerHeight, s: parseFloat(el.dataset.s) || 1 };
  }
  return o;
}
function openLayoutEdit(role) {
  if (!layoutEditing) { lePending.h = null; lePending.w = null; leRole = role || (S.phase === 'game' && S.role === 'watcher' ? 'w' : 'h'); }
  else if (role) leRole = role;
  layoutEditing = true;
  LAYROLE = leRole; LAYOVER = lePending[leRole];
  $('leRoleH').classList.toggle('on', leRole === 'h'); $('leRoleW').classList.toggle('on', leRole === 'w');
  closeOpt();
  $('menuScreen').classList.add('hidden');
  buildTouchButtons(true);
  const ov = $('layoutEdit');
  ov.classList.remove('hidden');
  const stage = $('leStage');
  stage.innerHTML = '';
  const Z = touchSize();
  readSafe();
  const items = leRole === 'w'
    ? [{ slot: 'jump', icon: 'jump', label: 'ジャンプ' }, { slot: 'rel', icon: 'shoot', label: '射撃' }, { slot: 'salute', icon: 'roll', label: '点呼' }]
    : Object.keys(SLOT_DEF).map((slot) => ({ slot, icon: slot === 'rel' ? 'dance' : slot, label: SLOT_DEF[slot].name }));
  items.push({ slot: 'joy', icon: null, label: 'スティック' });
  for (const it of items) {
    const el = document.createElement('div');
    let size, cx, cy;
    const sc = (layOf(it.slot) || {}).s || 1;
    if (it.slot === 'joy') {
      size = joySize(Z);
      const lay = layOf('joy');
      cx = lay ? lay.x * window.innerWidth : (Z.k === 0 ? 12 : 22) + size / 2;
      cy = lay ? lay.y * window.innerHeight : window.innerHeight - (Z.k === 0 ? 8 : 22) - size / 2;
      el.className = 'leItem joy';
      el.innerHTML = '<small>スティック</small>';
    } else {
      size = slotSize(it.slot, Z);
      [cx, cy] = slotCenter(it.slot, Z);
      el.className = 'leItem tb';
      el.innerHTML = btnHtml(it.icon, it.label);
    }
    el.style.width = el.style.height = size + 'px';
    el.style.left = (cx - size / 2) + 'px'; el.style.top = (cy - size / 2) + 'px';
    el.dataset.slot = it.slot;
    el.dataset.s = String(sc); el.dataset.base = String(size / sc);
    let drag = null;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault(); el.setPointerCapture(e.pointerId);
      const sz = parseFloat(el.style.width);
      drag = { id: e.pointerId, dx: e.clientX - (parseFloat(el.style.left) + sz / 2), dy: e.clientY - (parseFloat(el.style.top) + sz / 2) };
      el.classList.add('drag');
      leSelect(el);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const sz = parseFloat(el.style.width);
      const x = clamp(e.clientX - drag.dx, sz / 2, window.innerWidth - sz / 2), y = clamp(e.clientY - drag.dy, sz / 2, window.innerHeight - sz / 2);
      el.style.left = (x - sz / 2) + 'px'; el.style.top = (y - sz / 2) + 'px';
    });
    const end = (e) => { if (drag && e.pointerId === drag.id) { drag = null; el.classList.remove('drag'); } };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
    stage.appendChild(el);
  }
  leSelect(null);
}
// 配置画面：えらんだボタンの大きさを －／＋ で変える（60%〜180%）
let leSel = null;
function leSelect(el) {
  leSel = el;
  for (const e of $('leStage').children) e.classList.toggle('sel', e === el);
  $('leSizeBox').classList.toggle('dim', !el);
  $('leSizeV').textContent = el ? Math.round(parseFloat(el.dataset.s) * 100) + '%' : '－';
}
function leResize(d) {
  const el = leSel;
  if (!el) return;
  const s = clamp(Math.round((parseFloat(el.dataset.s) + d) * 10) / 10, 0.6, 1.8);
  const old = parseFloat(el.style.width), cx = parseFloat(el.style.left) + old / 2, cy = parseFloat(el.style.top) + old / 2;
  const size = parseFloat(el.dataset.base) * s;
  el.dataset.s = String(s);
  el.style.width = el.style.height = size + 'px';
  el.style.left = (clamp(cx, size / 2, window.innerWidth - size / 2) - size / 2) + 'px';
  el.style.top = (clamp(cy, size / 2, window.innerHeight - size / 2) - size / 2) + 'px';
  $('leSizeV').textContent = Math.round(s * 100) + '%';
}
$('leMinus').addEventListener('click', () => leResize(-0.1));
$('lePlus').addEventListener('click', () => leResize(0.1));
function closeLayoutEdit(save) {
  if (save) {
    lePending[leRole] = leCapture();
    if (lePending.h) OPT.layout = lePending.h;
    if (lePending.w) OPT.layoutW = lePending.w;
    saveOpt();
  }
  lePending.h = null; lePending.w = null;
  $('layoutEdit').classList.add('hidden');
  layoutEditing = false;
  buildTouchButtons(true);
}
function leSwitch(role) {
  if (role === leRole) return;
  lePending[leRole] = leCapture();
  openLayoutEdit(role);
}
$('leRoleH').addEventListener('click', () => leSwitch('h'));
$('leRoleW').addEventListener('click', () => leSwitch('w'));
$('leDone').addEventListener('click', () => closeLayoutEdit(true));
$('leCancel').addEventListener('click', () => closeLayoutEdit(false));
$('leReset').addEventListener('click', () => {
  // 今編集している方（保菌者／監視員）だけを、はじめの配置にもどす
  if (leRole === 'w') OPT.layoutW = {}; else OPT.layout = {};
  lePending[leRole] = null; saveOpt();
  openLayoutEdit(leRole);
});

// 設定画面：視点の感度・上下反転・（スマホ）ボタンの大きさ・不透明度・配置
function openOpt() {
  $('menuScreen').classList.add('hidden');
  $('optScreen').classList.remove('hidden');
  $('optTouch').classList.toggle('hidden', !isTouch);
  $('optSens').value = String(OPT.sens); $('optSensV').textContent = OPT.sens.toFixed(1);
  $('optInv').checked = !!OPT.invY;
  $('optSize').value = String(OPT.btnScale); $('optSizeV').textContent = Math.round(OPT.btnScale * 100) + '%';
  $('optAlpha').value = String(OPT.btnAlpha); $('optAlphaV').textContent = Math.round(OPT.btnAlpha * 100) + '%';
  $('optHud').value = String(OPT.hudScale || 1); $('optHudV').textContent = Math.round((OPT.hudScale || 1) * 100) + '%';
}
// 情報（時間・残りの保菌者・ゲージなど）の大きさ
function applyHudScale() { document.documentElement.style.setProperty('--hudS', String(OPT.hudScale || 1)); }
applyHudScale();
$('optHud').addEventListener('input', (e) => { OPT.hudScale = +e.target.value; $('optHudV').textContent = Math.round(OPT.hudScale * 100) + '%'; saveOpt(); applyHudScale(); });
function closeOpt() { $('optScreen').classList.add('hidden'); }
function optOpen() { return !$('optScreen').classList.contains('hidden'); }
$('optSens').addEventListener('input', (e) => { OPT.sens = +e.target.value; $('optSensV').textContent = OPT.sens.toFixed(1); saveOpt(); });
$('optInv').addEventListener('change', (e) => { OPT.invY = e.target.checked; saveOpt(); });
$('optSize').addEventListener('input', (e) => { OPT.btnScale = +e.target.value; $('optSizeV').textContent = Math.round(OPT.btnScale * 100) + '%'; saveOpt(); buildTouchButtons(true); });
$('optAlpha').addEventListener('input', (e) => { OPT.btnAlpha = +e.target.value; $('optAlphaV').textContent = Math.round(OPT.btnAlpha * 100) + '%'; saveOpt(); buildTouchButtons(true); });
$('optLayout').addEventListener('click', () => openLayoutEdit());
$('optReset').addEventListener('click', () => {
  Object.assign(OPT, { v: 5, sens: 1, invY: false, btnScale: 1, btnAlpha: BTN_ALPHA, hudScale: 1, layout: {} }); saveOpt(); applyHudScale(); buildTouchButtons(true); openOpt();
});
$('optClose').addEventListener('click', () => { closeOpt(); if (!isTouch && S.welcomed) lockPointer(); });

// ------------------------------------------------------------
// 行動
// ------------------------------------------------------------
function canControlPhase() {
  if (S.phase === 'lobby') return S.welcomed;
  if (S.phase === 'game') return S.inGame && S.alive;
  return false;
}
function canControl() {
  const t = now();
  return canControlPhase() && t >= L.burstUntil && t >= L.drinkUntil && t >= L.ragdollUntil && t >= L.flyUntil;   // 蹴られて脱力している間・飛び蹴りの間は何もできない
}
function doJump() {
  if (!canControl() || L.seat >= 0 || standingUp() || L.y > 0.001) return;
  L.vy = 4.4; L.saluteUntil = 0;
}
let salCallTimer = 0;
// 足音の上限（スマホで音が多すぎて重くならないように）：1秒に14回まで
let stepTokens = 14, stepAt = 0;
function stepBudget(t) {
  stepTokens = Math.min(14, stepTokens + (t - stepAt) * 0.014); stepAt = t;
  if (stepTokens < 1) return false;
  stepTokens -= 1; return true;
}
// 席から立ち上がる（ユーザーの希望：0.5秒くらいかけて）。立ち上がる間（STAND.time 秒）は動けない。
//  体は席から前へ standDist だけ動く（足の上へ腰を出して立ち、最後に小さく1歩。終わりは席の当たり判定の外）
function standUp() {
  if (L.seat < 0) return;
  const t = now();
  L.seat = -1; send({ t: 'stand' });
  L.standStart = t; L.standUntil = t + STAND.time * 1000;
  L.standFrom = { x: L.x, z: L.z, yaw: L.seatFace !== undefined ? L.seatFace : L.yaw };
}
const standingUp = () => !!L.standFrom && now() < L.standUntil;
function doSalute() {
  if (!canControl()) return;
  standUp();   // 座っていたら、立ち上がってから敬礼
  L.saluteUntil = (standingUp() ? L.standUntil : now()) + RULES.saluteTime * 1000;
  const sb = $('tbSal'); if (sb) sb.classList.remove('call');
}
// 今その場でできる行動（なければ null）
function seatTaken(s) {
  for (const c of S.chars.values()) if (c.id !== S.myId && c.anim === 'sit' && Math.hypot(c.x - s.x, c.z - s.z) < 0.4) return true;
  return false;
}
function actionInfo() {
  const drunkBurst = now() < L.burstUntil && L.burstSym === 'drunk' && now() >= L.drinkUntil;
  if (drunkBurst) return VENDING.some((k) => Math.hypot(k.ax - L.x, k.az - L.z) < 1.6) ? { label: '飲む', kind: 'vend', off: false } : null;
  if (!canControl()) return null;
  if (S.phase === 'lobby') {
    if (Math.hypot(L.x - LOBBY_PC.ax, L.z - LOBBY_PC.az) < 1.5) return { label: '設定', kind: 'pc' };
    if (Math.hypot(L.x - LOBBY_BOOK.ax, L.z - LOBBY_BOOK.az) < 1.4) return { label: '遊び方', kind: 'book' };
    if (Math.hypot(L.x - LOBBY_TABLET.ax, L.z - LOBBY_TABLET.az) < 1.3) return { label: '記録', kind: 'rec' };
    if (Math.hypot(L.x - LOBBY_SHOP.ax, L.z - LOBBY_SHOP.az) < 1.4) return { label: 'ショップ', kind: 'shop' };
    return null;
  }
  if (S.phase !== 'game' || S.role !== 'hazmat') return null;
  if (L.seat >= 0) return { label: '立つ', kind: 'stand' };
  if (VENDING.some((k) => Math.hypot(k.ax - L.x, k.az - L.z) < 1.6)) return { label: '飲む', kind: 'vend', off: (S.me.drkCd || 0) > 0 };
  if (SEATS.some((s) => (Math.hypot(s.ax - L.x, s.az - L.z) < 1.3 || Math.hypot(s.x - L.x, s.z - L.z) < 1.0) && !seatTaken(s))) return { label: '座る', kind: 'sit' };
  return null;
}
function doAction() {
  const a = actionInfo();
  if (!a) return;
  if (a.kind === 'pc') { openSettings(); return; }
  if (a.kind === 'book') { openHowto(); return; }
  if (a.kind === 'rec') { openRecord(); return; }
  if (a.kind === 'shop') { openShop(); return; }
  if (a.kind === 'stand') { standUp(); return; }
  if (a.kind === 'vend') { if (a.off) toast('まだ飲めません'); else send({ t: 'vend' }); return; }
  send({ t: 'sit' });
}
function openSettings() {
  setDraft = null;
  $('settingsModal').classList.remove('hidden');
  if (document.pointerLockElement) { suppressMenu = true; try { document.exitPointerLock(); } catch { /* */ } }
  renderLobby();
}
// 発散ボタンの仕様は症状ごとに違う（shared.js の ctrl）
//  長押し：押している間だけ発散 / レベル選択：弱（Q）・強（Q＋クリック）/ 短い発散：押すたびに1回
function ctrlText(S2) {
  if (S2.ctrl === 'level') return `レベル選択：${S2.lv[0]}・${S2.lv[1]}`;
  if (S2.ctrl === 'tap') return `短い発散：${S2.act}`;
  if (S2.sub) return `短押し・長押し：${S2.act}`;
  return `長押し：${S2.act}`;
}
function canRelease() { return S.phase === 'game' && S.role === 'hazmat' && S.alive && S.sym && now() >= L.burstUntil && now() >= L.ragdollUntil; }
// lv：レベルを選べる症状のレベル（0＝弱）。ほかの症状は 0 だけ
function releaseDown(lv = 0, fromKey = false) {
  if (!canRelease()) return;
  const S2 = SYMPTOMS[S.sym];
  lv = S2.ctrl === 'level' ? Math.min(lv, S2.lv.length - 1) : 0;
  if (S2.type === 'hold') {
    if (L.relHold && L.relLv === lv) return;
    if (!L.relHold && (S.me.relCd || 0) > 0) return;     // おならは出したあと少し出せない
    if (!L.relHold) L.relHoldStart = now();
    L.relHold = true; L.relLv = lv;
    if (L.seat >= 0) L.seat = -1;
    L.saluteUntil = 0;
    send({ t: 'relOn', s: lv });
  } else if (S2.ctrl === 'tap') fireSingle(0);
  else if (fromKey && lv === 0) L.qPending = true;   // キーを離したときに出す（その間にクリックされたら「強」）
  else fireSingle(lv);
}
function fireSingle(lv) {
  if (!canRelease()) return;
  const S2 = SYMPTOMS[S.sym];
  if (S2.rapid) {
    // 連打（拍手）：1秒に 1/cd 回まで。押した瞬間に手を合わせて「パフッ」
    const t = now();
    if (t < L.clapNext) return;
    L.clapNext = t + S2.cd * 1000; L.lastClap = t;
    play('clap', L.x, L.z, { near: 3, far: 26, vol: 1.35, delay: CLAP.hit });
  } else if ((S.me.relCd || 0) > 0) return;
  L.relAnimUntil = now() + (S2.relAnim ? S2.relAnim[lv] : 1.3) * 1000; L.relAnimLv = lv;
  L.saluteUntil = 0;
  if (L.seat >= 0) L.seat = -1;
  send({ t: 'rel', s: lv });
}
function levelSym() { return canRelease() && SYMPTOMS[S.sym].ctrl === 'level'; }
// Q を押しながらクリック：左＝レベル1、右＝レベル2
function levelDown(lv) {
  if (!levelSym() || lv >= SYMPTOMS[S.sym].lv.length) return;
  if (SYMPTOMS[S.sym].type === 'hold') releaseDown(lv);
  else { L.qPending = false; fireSingle(lv); }
}
function levelUp(lv) {
  if (L.relHold && L.relLv === lv && keys.has('KeyQ')) { L.relLv = 0; send({ t: 'relOn', s: 0 }); }
}
function releaseUp() {
  if (!L.relHold) return;
  // おならの短押し：おしりを突き出す形を少なくとも0.7秒見せる（core.js の FART_SHOW と同じ）
  if (S.sym === 'fart') { L.relAnimUntil = Math.max(L.relAnimUntil, L.relHoldStart + 700); L.relAnimLv = 0; }
  L.relHold = false; L.relLv = 0;
  send({ t: 'relOff' });
}
// 我慢：押している間だけ
function endureDown() {
  if (S.phase !== 'game' || S.role !== 'hazmat' || !S.alive || L.endureHeld) return;
  if ((S.me.endCd || 0) > 0) { toast(`我慢はあと${Math.ceil(S.me.endCd / 1000)}秒使えません`); return; }
  L.endureHeld = true;
  send({ t: 'endureOn' });
}
function endureUp() {
  if (!L.endureHeld) return;
  L.endureHeld = false;
  send({ t: 'endureOff' });
}
function doKick() {
  const t = now();
  if (!canControl() || L.seat >= 0 || standingUp()) return;
  if (S.phase === 'game' && S.role !== 'hazmat') return;
  if (t < L.kickCdUntil || (S.phase === 'game' && (S.me.kcd || 0) > 0)) return;
  if (L.y > 0.05) { startFlyKick(t); return; }   // ジャンプ中なら飛び蹴り
  L.kickUntil = t + 650; L.kickCdUntil = t + RULES.kickCd * 1000; L.saluteUntil = 0;
  send({ t: 'kick', vt: viewTs() });
}
// 飛び蹴り：叫びながら、体の向きへ水平に飛ぶ → 床に落ちて丸まる → 起き上がる（動きは updateLocal、姿は chars.js の flykick）
function startFlyKick(t) {
  if (L.relHold) releaseUp();
  Object.assign(L, { flyStart: t, flyUntil: t + FLYK.end * 1000, flyY0: L.y, flyYaw: L.yaw, flyLanded: false });
  L.kickCdUntil = t + FLYK.end * 1000; L.kickUntil = 0; L.saluteUntil = 0; L.vy = 0; L.landUntil = 0;
  send({ t: 'kick', fly: 1, yaw: +L.yaw.toFixed(3), vt: viewTs() });
  play('flyKick', L.x, L.z, { near: 4, far: 30, vol: 1.2 });
  play('kickSwing', L.x, L.z, { small: true, delay: 0.05 });
}
function doRollcall() {
  if (S.phase !== 'game' || S.role !== 'watcher') return;
  if ((S.me.rcd || 0) > 0) { toast(`点呼はあと${Math.ceil(S.me.rcd / 1000)}秒`); return; }
  send({ t: 'rollcall' });
}
let lastCam = { pos: [0, 2, 0], f: [0, 0, 1] };
function doShoot() {
  if (S.phase !== 'game' || S.role !== 'watcher') return;
  if ((S.me.b || 0) <= 0) { toast('弾がありません'); return; }
  if ((S.me.scd || 0) > 0) return;
  const [ox, oy, oz] = lastCam.pos, [dx, dy, dz] = lastCam.f;
  send({ t: 'shoot', ox, oy, oz, dx, dy, dz, vt: viewTs() });
}

// ------------------------------------------------------------
// 自キャラの更新
// ------------------------------------------------------------
// 暴発で滑り回る：壁や人にぶつかると跳ね返る（ときどき向きも変わる）
function localBounce(sp, dt, t) {
  if (t > L.bnext) { L.bdir += (Math.random() * 2 - 1) * 1.2; L.bnext = t + 900 + Math.random() * 1300; }
  const vx = Math.sin(L.bdir), vz = Math.cos(L.bdir);
  const opt = { map: 'game' };
  const nx = L.x + vx * sp * dt, nz = L.z + vz * sp * dt;
  const [cx, cz] = collide(nx, nz, CHAR_RADIUS, opt);
  let bx = vx, bz = vz, hit = false;
  if (Math.hypot(cx - L.x, cz - L.z) < sp * dt * 0.5) {
    const [ax] = collide(nx, L.z, CHAR_RADIUS, opt), [, az] = collide(L.x, nz, CHAR_RADIUS, opt);
    if (Math.abs(ax - nx) > 1e-3) bx = -vx;
    if (Math.abs(az - nz) > 1e-3) bz = -vz;
    if (bx === vx && bz === vz) { bx = -vx; bz = -vz; }
    hit = true;
  }
  if (!hit) {
    for (const o of S.chars.values()) {
      if (o.id === S.myId || (o.anim || '') === 'down') continue;
      const dx = L.x - o.x, dz = L.z - o.z, d = Math.hypot(dx, dz);
      if (d > 0.01 && d < 0.6 && vx * dx + vz * dz < 0) {
        const dot = (bx * dx + bz * dz) / d;
        bx -= 2 * dot * dx / d; bz -= 2 * dot * dz / d; hit = true; break;
      }
    }
  }
  if (hit) {
    L.bdir = Math.atan2(bx, bz) + (Math.random() - 0.5);
    L.bnext = t + 700 + Math.random() * 900;
    return [0, 0];
  }
  return [vx * sp, vz * sp];
}
function updateLocal(dt) {
  const t = now();
  if (!canControlPhase()) return;
  // おならは長押しでも最長 maxHold 秒まで
  const S1 = S.sym && SYMPTOMS[S.sym];
  if (L.relHold && S1 && S1.maxHold && t - L.relHoldStart > S1.maxHold * 1000) releaseUp();
  const bursting = t < L.burstUntil;
  const drinkingNow = t < L.drinkUntil;
  let ix = 0, iz = 0;
  if (recordOpen() || menuOpen() || howtoOpen()) { keys.delete('KeyW'); keys.delete('KeyA'); keys.delete('KeyS'); keys.delete('KeyD'); }
  if (keys.has('KeyW') || keys.has('ArrowUp')) iz += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) iz -= 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) ix -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) ix += 1;
  ix += joy.x; iz += joy.y;
  const il = Math.hypot(ix, iz);
  if (il > 1) { ix /= il; iz /= il; }

  let mx = 0, mz = 0, moving = false, dash = false;
  // 席から立ち上がる間（STAND.time 秒）：入力は使わず、体を席から前へ（standDist）。終わったら最後の場所へ
  const standing = !!L.standFrom && t < L.standUntil && L.seat < 0;
  if (L.standFrom && !standing) {
    const f = L.standFrom, d = standDist(1);
    if (L.seat < 0 && t - L.standUntil < 500) { L.x = f.x + Math.sin(f.yaw) * d; L.z = f.z + Math.cos(f.yaw) * d; }
    L.standFrom = null;
  }
  if (standing) {
    const f = L.standFrom, d = standDist((t - L.standStart) / (STAND.time * 1000));
    L.x = f.x + Math.sin(f.yaw) * d; L.z = f.z + Math.cos(f.yaw) * d; L.yaw = f.yaw;
  }
  const fwdX = Math.sin(L.yaw), fwdZ = Math.cos(L.yaw);
  const cf = [Math.sin(L.camYaw), Math.cos(L.camYaw)], cr = [-Math.cos(L.camYaw), Math.sin(L.camYaw)];
  if (t < L.ragdollUntil) {
    // 吹っ飛んでいる間（最初の ragdollFly 秒でだんだん遅くなりながら ragdollDist m 飛ぶ）。そのあとは倒れたまま
    const r = L.ragdoll;
    if (r) {
      const u = Math.min(1, (t - r.t0) / (RULES.ragdollFly * 1000)), d = RULES.ragdollDist * (1 - (1 - u) * (1 - u));
      const step = d - r.done; r.done = d;
      if (dt > 0) { mx = (r.dx * step) / dt; mz = (r.dz * step) / dt; }
    }
  } else if (standing) {
    // 立ち上がっている間は動かない（体の場所は上で決めた）
  } else if (t < L.flyUntil) {
    // 飛び蹴り：FLYK.air 秒は前へ速く飛び（だんだん遅く）、床に落ちたら少しすべって止まる。そのあとは丸まったまま
    const ft = (t - L.flyStart) / 1000, fx = Math.sin(L.flyYaw), fz = Math.cos(L.flyYaw);
    L.yaw = L.flyYaw;
    let sp = 0;
    if (ft < FLYK.air) sp = FLYK.speed * (1 - 0.35 * ft / FLYK.air);
    else if (ft < FLYK.air + FLYK.slide) sp = 2.4 * (1 - (ft - FLYK.air) / FLYK.slide);
    mx = fx * sp; mz = fz * sp;
    if (ft >= FLYK.air && !L.flyLanded) {
      L.flyLanded = true;
      play('flyLand', L.x, L.z, { near: 4, far: 26 });
    }
  } else if (bursting) {
    const bt = (t - L.burstStart) / 1000;
    if (L.burstSym === 'moonwalk') {
      // 後ろ向きに滑り回り、壁や人にぶつかると跳ね返る
      [mx, mz] = localBounce(2.6, dt, t); moving = true;
      L.yaw += angleDiff(L.bdir + Math.PI, L.yaw) * Math.min(1, dt * 10);
    } else if (L.burstSym === 'bigbutt') { mx = fwdX * 0.45; mz = fwdZ * 0.45; moving = true; }
    else if (L.burstSym === 'drunk' && !drinkingNow && il > 0.15) {
      // 四つんばいで這って自販機を目指せる（ダッシュで速く這う）
      const dx = cf[0] * iz + cr[0] * ix, dz = cf[1] * iz + cr[1] * ix, dl = Math.hypot(dx, dz) || 1;
      dash = dashNow();
      const sp = dash ? 1.9 : 0.95;
      mx = (dx / dl) * sp; mz = (dz / dl) * sp; moving = true;
      L.yaw += angleDiff(Math.atan2(dx, dz), L.yaw) * Math.min(1, dt * 5);
    } else if (L.burstSym === 'breakdance') {
      // 床を転がりながら速く動き回る
      [mx, mz] = localBounce(2.3, dt, t); moving = true;
      L.yaw += angleDiff(L.bdir, L.yaw) * Math.min(1, dt * 6);
    }
    else if (L.burstSym === 'curse') { L.yaw += Math.sin(bt * 1.4) * dt * 1.6; mx = fwdX * 0.8; mz = fwdZ * 0.8; moving = true; }
    else if (L.burstSym === 'sneeze' && bt > 1.6 && bt < 2.0) { mx = -fwdX * 2.5; mz = -fwdZ * 2.5; }
  } else if (!drinkingNow && L.relHold && S.sym === 'moonwalk') {
    // ムーンウォーク：進む方向に背を向けて後ろ歩き。体は進む方向の反対へ少しずつ回る
    // （背中が進む方向を向いている間だけゲージが減る）
    if (il > 0.15) {
      const dx = cf[0] * iz + cr[0] * ix, dz = cf[1] * iz + cr[1] * ix, dl = Math.hypot(dx, dz) || 1;
      const sp = 1.15;
      mx = (dx / dl) * sp; mz = (dz / dl) * sp; moving = true;
      L.yaw += angleDiff(Math.atan2(dx, dz) + Math.PI, L.yaw) * Math.min(1, dt * 5);
    } else {
      // スティックを倒していなくても、発散中は自分で後ろへ歩く（その場では止まらない）
      const bx = -Math.sin(L.yaw), bz = -Math.cos(L.yaw);
      const [tx, tz] = collide(L.x + bx * 0.45, L.z + bz * 0.45);
      if (Math.hypot(tx - L.x, tz - L.z) < 0.2) L.yaw += dt * 2.6;   // 背中が壁なら、その場で向きを変える
      mx = bx * 1.0; mz = bz * 1.0; moving = true;
    }
  } else if (!drinkingNow && L.relHold && S.sym === 'breakdance') {
    // ブレイクダンスの発散中はその場で
  } else if (!drinkingNow && S.sym === 'beatbox' && L.relAnimLv > 0 && t < L.relAnimUntil) {
    // ビートボックスの「大きく」は、その場で前かがみになって刻む
  } else if (!drinkingNow && t < L.saluteUntil) {
    // 敬礼中は動かない（移動中に敬礼すると、その場で止まって敬礼する）
  } else if (!drinkingNow && il > 0.15 && L.seat >= 0) {
    standUp();   // 座っているときにスティックを倒したら、立ち上がる（立ち上がる間は動かない）
  } else if (!drinkingNow && il > 0.15) {
    const dx = cf[0] * iz + cr[0] * ix, dz = cf[1] * iz + cr[1] * ix;
    const dl = Math.hypot(dx, dz) || 1;
    dash = dashNow();
    let sp = dash ? DASH_SPEED : WALK_SPEED;   // スティックを浅く倒しても最速（ゆっくり歩きはしない）
    if (S.sym === 'bulb' && L.relHold) sp *= 0.5;
    if (S.sym === 'bigbutt' && L.relHold) sp *= 0.7;
    if (t < L.kickUntil) sp *= 0.3;
    mx = (dx / dl) * sp; mz = (dz / dl) * sp;
    moving = true;
    if (!fpMode()) L.yaw += angleDiff(Math.atan2(dx, dz), L.yaw) * Math.min(1, dt * 12);
  }
  // 酔っぱらい：50%を超えるとよろける（進む向きがぶれて、ときどき横へよろめく）
  const sw = S.sym === 'drunk' && !bursting && S.role === 'hazmat' && S.phase === 'game' && L.seat < 0 ? drunkAmount(S.me.g || 0) : 0;
  if (sw > 0) {
    const T = t / 1000, lu = drunkLurch(T);
    if (moving) {
      const a = 0.4 * sw * Math.sin(T * 1.1), ca = Math.cos(a), sa = Math.sin(a);
      [mx, mz] = [mx * ca + mz * sa, -mx * sa + mz * ca];
    }
    const lat = sw * (0.22 * Math.sin(T * 1.6) + 1.2 * lu.k * lu.dir);
    mx += Math.cos(L.yaw) * lat; mz -= Math.sin(L.yaw) * lat;
  }
  if (fpMode() || watcherIntroU(now()) < 1) L.yaw = L.camYaw;   // 一人称は体の向き＝視線（監視員のカウントダウンの1周の間も。最後に頭の後ろから入りこむので）
  if (L.knock) {
    const k = Math.min(dt, L.knock.left) / 0.25;
    mx += (L.knock.dx * k) / dt; mz += (L.knock.dz * k) / dt;
    L.knock.left -= dt;
    if (L.knock.left <= 0) L.knock = null;
  }
  const copt = { y: L.y, map: S.phase === 'lobby' ? 'lobby' : 'game' };
  if (L.seat < 0 && (mx || mz)) {
    const nx = L.x + mx * dt, nz = L.z + mz * dt;
    [L.x, L.z] = Math.hypot(mx, mz) * dt > 0.2 ? sweepCollide(L.x, L.z, nx, nz, CHAR_RADIUS, copt) : collide(nx, nz, CHAR_RADIUS, copt);
  }
  // 体の当たり判定：ほかの人やNPCとは重ならない（ジャンプ中に頭の上を越えるときは別）
  if (L.seat < 0 && !standing && S.phase !== 'prep' && L.y < 0.9) {
    for (const o of S.chars.values()) {
      if (o.id === S.myId || o.anim === 'down' || (o.y || 0) > 0.9) continue;
      const dx = L.x - o.x, dz = L.z - o.z, d2 = dx * dx + dz * dz;
      if (d2 >= BODY_GAP * BODY_GAP) continue;
      const d = Math.sqrt(d2), push = BODY_GAP - d;
      if (d > 1e-4) { L.x += (dx / d) * push; L.z += (dz / d) * push; } else L.x += push;
    }
    [L.x, L.z] = collide(L.x, L.z, CHAR_RADIUS, copt);
  }
  if (t < L.flyUntil) {
    // 押した高さから少し浮き上がって、FLYK.air 秒でちょうど床に落ちる
    const u = clamp((t - L.flyStart) / 1000 / FLYK.air, 0, 1);
    L.y = Math.max(0, (1 - u) * (L.flyY0 + 0.9 * u)); L.vy = 0;
  } else if (L.y > 0 || L.vy > 0) {
    L.vy -= 12 * dt; L.y += L.vy * dt;
    if (L.y <= 0) { L.y = 0; L.vy = 0; L.landUntil = t + (moving ? 180 : 330); }
  }
  L.moving = moving; L.dash = dash && moving;
  // スタミナ：ダッシュしている間へり、やめて少したつと回復する
  if (stamUsed()) {
    if (L.dash) {
      L.stam -= dt / RULES.staminaTime; L.stamRestAt = t + RULES.staminaDelay * 1000;
      if (L.stam <= 0) { L.stam = 0; L.tired = true; held.dash = false; updateDashBtn(); }
    } else if (t >= L.stamRestAt) {
      L.stam = Math.min(1, L.stam + dt / RULES.staminaRegen);
      if (L.tired && L.stam >= RULES.staminaResume) { L.tired = false; updateDashBtn(); }
    }
  } else if (L.stam !== 1 || L.tired) { L.stam = 1; L.tired = false; updateDashBtn(); }
  let anim = 'idle';
  if (t < L.ragdollUntil) anim = 'ragdoll';
  else if (t < L.flyUntil) anim = 'flykick';
  else if (L.seat >= 0) anim = 'sit';
  else if (standing) anim = 'standup';
  else if (L.y > 0.02) anim = 'jump';
  else if (t < (L.landUntil || 0)) anim = 'land';
  else if (t < L.stumbleUntil) anim = 'stumble';
  else if (t < L.kickUntil) anim = 'kick';
  else if (t < L.saluteUntil) anim = 'salute';
  else if (moving) anim = dash ? 'run' : 'walk';
  if (anim !== L.anim) { L.anim = anim; L.animStart = anim === 'flykick' ? L.flyStart : t; }
  if (t - L.lastSend > 66) {
    L.lastSend = t;
    send({ t: 'st', x: +L.x.toFixed(3), y: +L.y.toFixed(3), z: +L.z.toFixed(3), yaw: +L.yaw.toFixed(3), cy: +L.camYaw.toFixed(3), a: anim, d: L.dash ? 1 : 0, m: moving ? 1 : 0 });
  }
}

// 自キャラの見た目のアニメ（サーバー側の強制アニメを優先）
const REL_ANIM = ['rel:', 'relS:', 'relX:'];
let myAnimKey = '', myAnimStart = 0;
function myDisplayAnim(serverCh) {
  const t = now();
  let a = L.anim;
  const sa = serverCh ? serverCh.anim : '';
  if (sa === 'down') a = 'down';
  else if (t < L.burstUntil) a = 'burst:' + L.burstSym;
  else if (t < L.drinkUntil) a = 'drink';
  else if (S.sym && L.relHold) a = REL_ANIM[L.relLv] + S.sym;
  else if (S.sym && t < L.relAnimUntil) a = REL_ANIM[L.relAnimLv ? 1 : 0] + S.sym;
  if (a !== myAnimKey) {
    myAnimKey = a;
    myAnimStart = a.startsWith('burst:') ? L.burstStart : a === 'drink' ? L.drinkUntil - (RULES.drinkBuy + RULES.drinkSip) * 1000 : a === 'flykick' ? L.flyStart : t;
  }
  return a;
}

// ------------------------------------------------------------
// カメラ
// ------------------------------------------------------------
// ---- 最後の保菌者が撃たれたときの締め：ぐっとズーム → 画角が3回切り替わる ----
const FINALE_CUT = 1300, FINALE_MS = FINALE_CUT * 3;
// ---- 最後の保菌者が撃たれた瞬間のスローモーション（ユーザーの希望「1秒間ほど」→「もっと強くていい」）----
//  世界の時計 wclock(t)：はじめの a ミリ秒は k 倍の速さ、そのあと b ミリ秒でなめらかに元の速さへ（全部で約2.2秒。体が背中から床に落ちるころに元の速さ）。
//  人の動き・場所（通信の描く時刻 rs）・弾・粒・締めのカメラがこの時計で進むので、ぜんぶいっしょにゆっくりになる。
//  始まるのは、撃たれた体が画面で倒れはじめた時（その人の動きが 'down' になった時。来なければ0.7秒で）。
//  スローの進み（p）は1こま最大 SLOW_CAP ミリ秒ずつ：結果画面を作るなどでスマホが一瞬止まっても、ゆっくりの所がとばない
//  （前は時間だけで決めていて、止まった間にスローが終わってしまい「スローにならない」と言われた）。
//  そのあとは SLOW.lag（ふつう約1.6秒）だけ遅れたまま（試合はもう終わっている）。ロビー・次の試合で元に戻す
const SLOW = { t0: null, wait: null, a: 1500, b: 700, k: 0.15, p: 0, w: 0, t: 0, end: null, lag: 0, hist: [] };   // 2026-12-24 の2回目（「もっと強くていい」）：0.3倍・1秒 → 0.15倍・1.5秒
const SLOW_CAP = 70, SLOW_LAG = SLOW.a * (1 - SLOW.k) + (SLOW.b * (1 - SLOW.k)) / 2;
const slowRateAt = (p) => (p < SLOW.a ? SLOW.k : p < SLOW.a + SLOW.b ? SLOW.k + ((1 - SLOW.k) * (p - SLOW.a)) / SLOW.b : 1);
function slowStart(t) { Object.assign(SLOW, { t0: t, wait: null, p: 0, w: t, t, end: null, lag: 0, hist: [[t, t]] }); }
function slowReset() { Object.assign(SLOW, { t0: null, wait: null, end: null, lag: 0, hist: [] }); }
// 毎フレーム（frame のはじめ）：世界の時計を進める
function slowStep(t) {
  if (SLOW.t0 === null || SLOW.end !== null || t <= SLOW.t) return;
  const dc = Math.min(t - SLOW.t, SLOW_CAP), r = slowRateAt(SLOW.p);
  SLOW.p += dc; SLOW.w += dc * r; SLOW.t = t;
  SLOW.hist.push([t, SLOW.w]);
  if (SLOW.p >= SLOW.a + SLOW.b || t - SLOW.w > 2000) { SLOW.end = t; SLOW.lag = t - SLOW.w; }
}
const slowOn = () => SLOW.t0 !== null && SLOW.end === null;   // スローモーションの最中
// 最後の保菌者の吹っ飛び：サーバー（core.js の flyShot）と同じ式で、描く時刻 rs から体の場所と動きの時刻を出す。
//  20回/秒で届く場所を直線でつなぐと、スローモーションでは速さが段々に変わって「かくかく」見えたため
function finaleFly(ch, rs) {
  const F = S.finale;
  if (!F || F.ts === null || rs === null || rs < F.ts) return;
  const fl = F.fly || (F.fly = { done: 0, x: F.x, z: F.z, tau: 0 });
  const tau = Math.max(fl.tau, (rs - F.ts) / 1000), u = Math.min(1, tau / RULES.ragdollFly), d = RULES.ragdollDist * (1 - (1 - u) * (1 - u));
  if (d > fl.done + 1e-4) { [fl.x, fl.z] = sweepCollide(fl.x, fl.z, fl.x + F.ux * (d - fl.done), fl.z + F.uz * (d - fl.done), 0.35); fl.done = d; }
  fl.tau = tau;
  // 落ちたあとは、届いた場所へなめらかに合わせる（壁ぞいのすべり方で、少しずれることがある）
  const b = clamp((tau - RULES.ragdollFly - 0.2) / 0.5, 0, 1);
  ch.x = fl.x + (ch.x - fl.x) * b; ch.z = fl.z + (ch.z - fl.z) * b; ch.y = 0;
  ch.flyT = tau;
}
function wclock(x) {
  if (SLOW.t0 === null || x <= SLOW.t0) return x;
  if (SLOW.end !== null && x >= SLOW.end) return x - SLOW.lag;
  const h = SLOW.hist, last = h[h.length - 1];
  if (x >= last[0]) return last[1] + (x - last[0]) * slowRateAt(SLOW.p);
  let lo = 0, hi = h.length - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (h[m][0] <= x) lo = m; else hi = m; }
  return h[lo][1] + (h[hi][1] - h[lo][1]) * ((x - h[lo][0]) / Math.max(1e-6, h[hi][0] - h[lo][0]));
}
let lastW = 0, slowRate = 1;
function finaleActive() { return !!(S.finale && !S.finale.ended && (SLOW.wait !== null || wclock(now()) - S.finale.t0 < FINALE_MS)); }
function startFinale(m, t) {
  const ux = m.ux || 0, uz = m.uz || 1;
  // 体が落ちる所（サーバーの flyShot と同じく、壁があればそこで止まる）。締めのカメラの置き場所を決めるのに使う
  const [ex, ez] = sweepCollide(m.x, m.z, m.x + ux * RULES.ragdollDist, m.z + uz * RULES.ragdollDist, 0.35);
  S.finale = { id: m.id, t0: t, x: m.x, z: m.z, ux, uz, side: 1, ended: false, ts: Number.isFinite(m.ts) ? m.ts : null, D: Math.hypot(ex - m.x, ez - m.z), fly: null, cams: null };
  slowReset(); SLOW.wait = t + 700;   // ゆっくりにするのは、撃たれた体が画面で飛びはじめる所から（ほかの人の体は NET.delay だけ前の姿で描いている）
  document.body.classList.add('finale');
}
// 毎フレーム：スローモーションを始める・締めのカメラを終えて結果画面へ（スローのぶん長くなる）
function finaleTick(t, rs) {
  const F = S.finale;
  if (!F) return;
  if (SLOW.wait !== null) {
    // 画面の体が飛びはじめた時（描く時刻 rs が撃たれた時刻 ts に来た時。ts がなければ動きが 'down' になった時）
    const ch = S.chars.get(F.id);
    if ((F.ts !== null && rs !== null && rs >= F.ts) || (F.ts === null && ch && ch.anim === 'down') || t >= SLOW.wait) slowStart(t);
  }
  if (!F.ended && SLOW.wait === null && wclock(t) - F.t0 >= FINALE_MS) {
    F.ended = true;
    document.body.classList.remove('finale');
    if (S.phase === 'result') play('whoosh');
    updateScreens();
  }
}
// ---- 大きな音がすると、近くの人が少し遅れて、その方へ首を少しだけ向けてまた戻す ----
//  ユーザーの希望「よく見ればちょっとだけ見ているくらい」。半分くらいの人だけ・首は向きの4〜6割（0.5ラジアン＝約29度まで）・0.35〜1秒遅れて・1〜2秒。
//  人の id と音の場所から決めるので、どの端末でもだいたい同じになる。NPC も保菌者も同じようにする（見分けの手がかりにしない）。
//  音を出した本人（音の場所から0.9m以内）・監視員・自分はしない
const GLANCE_SND = { fartOn: 9, fart: 9, burp: 9, sneezeS: 9, presneeze: 5, beat: 8, hiccup: 6, curse: 10, curseSoft: 7, clap: 8, wiggle: 5, bulbShake: 5 };
const GLANCE = new Map();   // キャラの id → { x, z, t0, hold, k }
const GLANCE_ANIMS = new Set(['idle', 'walk', 'run', 'look', 'sit', 'attention']);
function glanceAt(x, z, r, t) {
  if (S.phase !== 'game' || !Number.isFinite(x) || !Number.isFinite(z)) return;
  const seed = Math.round(x * 7) * 131 + Math.round(z * 7) * 17;
  for (const c of S.chars.values()) {
    if (c.id === S.myId || c.type === 'r') continue;
    const d = Math.hypot(c.x - x, c.z - z);
    if (d < 0.9 || d > r) continue;
    const h = (Math.imul(idNum(c.id) | 0, 2654435761 | 0) ^ Math.imul(seed, 40503)) >>> 0;
    if (h % 100 >= 55) continue;   // 半分くらいの人だけ
    const g0 = GLANCE.get(c.id);
    if (g0 && t < g0.t0 + g0.hold + 400) continue;   // もう見ている
    GLANCE.set(c.id, { x, z, t0: t + (NET.off !== null ? NET.delay : 0) + 350 + ((h >>> 8) % 650), hold: 700 + ((h >>> 16) % 900), k: 0.4 + ((h >>> 4) % 20) / 100 });
  }
}
function glancePose(P, c, t) {
  const g = GLANCE.get(c.id);
  if (!g) return;
  const e = t - g.t0;
  if (e > g.hold + 900) { GLANCE.delete(c.id); return; }
  if (e <= 0 || !GLANCE_ANIMS.has(c.anim || 'idle')) return;
  const w = e < 300 ? smooth01(e / 300) : e < 300 + g.hold ? 1 : 1 - smooth01((e - 300 - g.hold) / 600);
  const turn = clamp(angleDiff(Math.atan2(g.x - c.x, g.z - c.z), c.yaw) * g.k, -0.5, 0.5) * w;
  P.head[0] += turn; P.chest[0] += turn * 0.12;
}
// 締めのカメラ（2026-12-24 に作り直した。ユーザー：「監視員の背中からカメラが貫通していくんじゃなく、保菌者の顔がカメラの近くを通過していくように。
//  2カット目で少し離れて、3カット目で少し引きの画角で見下ろす形」）：
//  1カット目：飛んでいく道のわき・顔より少し上にカメラを置き、頭を追いかける。体は背中からカメラの横をかすめて通りすぎ、
//            そのあと こちらを向いた顔が遠ざかりながら、背中から床に落ちる（スローモーションはこのカットの中）
//  2カット目：少し離れた横の低い所から、床に倒れた体を
//  3カット目：少し引いて、上から見下ろす（ゆっくり引く）
//  体の場所（hip）と頭の高さは、吹っ飛びの式（finaleFly・chars.js の RF）から出す
function finaleHead(F, ch, e) {
  // 吹っ飛びの時刻（秒）。確認用（__hl.finT）のときは e から（撃たれてから体が飛びはじめるまで約0.15秒）
  const prev = window.__hl && window.__hl.finT != null;
  const tau = prev ? Math.max(0, (e - 150) / 1000) : F.fly ? F.fly.tau : 0;
  const u = Math.min(1, tau / RULES.ragdollFly), d = Math.min(F.D, RULES.ragdollDist * (1 - (1 - u) * (1 - u)));
  const real = !prev && ch && F.fly;
  const hx = real ? ch.x : F.x + F.ux * d, hz = real ? ch.z : F.z + F.uz * d;
  const up = clamp(tau / RF.fly, 0, 1), kk = Math.pow(up, 1.55);
  const pitch = RF.lieP * kk, hy = (0.91 + RF.lieY * kk + (up < 1 ? RF.h * 4 * up * (1 - up) : 0)) * BODY_K;
  const ahead = Math.sin(-pitch) * 0.78 * BODY_K, g = gyAt(hx, hz);
  return { hip: [hx, g + hy, hz], head: [hx + F.ux * ahead, g + Math.max(0.24, hy + Math.cos(pitch) * 0.78 * BODY_K), hz + F.uz * ahead], tau };
}
// 1カット目のカメラの置き場所：飛んでいく道の左右どちらか（壁・物にじゃまされずに、道のはじめ・まん中・落ちる所が見える方）
function finaleFlyByCam(F) {
  const rx = F.uz, rz = -F.ux, D = F.D;
  const along = clamp(D * 0.38, 0.7, Math.max(0.7, D - 0.4));
  const pts = [0.3, D * 0.45, Math.max(0.3, D - 0.2)].map((d) => [F.x + F.ux * d, F.z + F.uz * d]);
  let top = null;
  for (const side of [1, -1]) for (const lat of [1.05, 0.8, 1.3]) {
    const x = F.x + F.ux * along + rx * side * lat, z = F.z + F.uz * along + rz * side * lat;
    const [cx, cz] = collide(x, z, 0.2);
    if (Math.hypot(cx - x, cz - z) > 0.02) continue;   // 壁・物の中
    const y = gyAt(x, z) + 2.4;
    let score = 0;
    for (const [px, pz] of pts) {
      const ty = gyAt(px, pz) + 1.2, v = [px - x, ty - y, pz - z], l = Math.hypot(...v);
      if (rayWallDist(x, y, z, v[0] / l, v[1] / l, v[2] / l, l) >= l - 0.05) score++;
    }
    score -= Math.abs(lat - 1.05) * 0.3;
    if (!top || score > top.score) top = { pos: [x, y, z], side, score };
  }
  return top && top.score >= 1.5 ? top : null;
}
function finaleCam(t) {
  const F = S.finale, e = window.__hl && window.__hl.finT != null ? window.__hl.finT : wclock(t) - F.t0;   // finT：確認用に時刻を止める
  const ch = S.chars.get(F.id);
  const fh = finaleHead(F, ch, e);
  const fx0 = fh.hip[0], fz0 = fh.hip[2];
  // 体の真ん中（あおむけに倒れると、頭は飛んだ向きの先。足が元の位置）
  const lie = clamp(fh.tau / RF.fly, 0, 1) * 0.4;
  const bx = fx0 + F.ux * lie, bz = fz0 + F.uz * lie, fg = gyAt(bx, bz);
  const cut = Math.min(2, Math.floor(e / FINALE_CUT)), k = clamp((e - cut * FINALE_CUT) / FINALE_CUT, 0, 1);
  const flyYaw = Math.atan2(F.ux, F.uz);   // 体が飛ぶ向き
  const camTop = (top) => Math.min(top, WALL_H - 0.4) + (hasGround() ? fg + 1.5 : 0);
  // 体のまわりの角度・高さ・距離からカメラを置く（壁の向こうや天井より上に出ないよう、手前まで寄せる）
  const place = (tgt, az, el, dist, top = 2.5) => {
    const f = [Math.sin(az) * Math.cos(el), -Math.sin(el), Math.cos(az) * Math.cos(el)];
    const hit = rayWallDist(tgt[0], tgt[1], tgt[2], -f[0], -f[1], -f[2], dist);
    let d = Math.min(dist, hit - 0.3);
    if (f[1] < -0.01) d = Math.min(d, (camTop(top) - tgt[1]) / -f[1]);
    d = Math.max(0.5, d);
    return { d, pos: [tgt[0] - f[0] * d, tgt[1] - f[1] * d, tgt[2] - f[2] * d], f, tgt };
  };
  const best = (tgt, az, el, dist, top) => {   // 壁で寄りすぎる時は、少しずつ角度を変えて広く撮れる向きから
    let b = null;
    for (const da of [0, 0.5, -0.5, 1.0, -1.0, Math.PI / 2, -Math.PI / 2, Math.PI]) {
      const c = place(tgt, az + da, el, dist, top);
      if (c.d >= dist * 0.8) return c;
      if (!b || c.d > b.d) b = c;
    }
    return b;
  };
  if (F.fb === undefined) F.fb = finaleFlyByCam(F);   // 1カット目の置き場所（はじめに1回だけ決める）
  const side = F.fb ? F.fb.side : 1;
  let c;
  if (cut === 0 && F.fb) {
    // 1カット目：道のわきの少し上から、飛んでくる頭を追う。顔がカメラの近くを通りすぎ、遠ざかりながら床へ
    //  見る所は頭の少し先（なめらかに追う。世界の時計で進むので、スローの間はゆっくり追う）
    const pos = F.fb.pos, hd = fh.head;
    const want = [hd[0] + F.ux * 0.25, hd[1] - 0.1, hd[2] + F.uz * 0.25];
    const we = wclock(t), wdt = F.lookT === undefined ? 1 : clamp((we - F.lookT) / 1000, 0, 0.1);
    F.lookT = we;
    if (!F.look || window.__hl && window.__hl.finT != null) F.look = want.slice();
    else for (let i = 0; i < 3; i++) F.look[i] += (want[i] - F.look[i]) * Math.min(1, wdt * 9);
    const v = [F.look[0] - pos[0], F.look[1] - pos[1], F.look[2] - pos[2]], l = Math.hypot(...v) || 1;
    const f = v.map((q) => q / l);
    // 体がカメラを通りすぎて遠ざかるにつれて、少しだけ寄る（画角をせばめる）
    const away = clamp(((fh.hip[0] - pos[0]) * F.ux + (fh.hip[2] - pos[2]) * F.uz) / 3, 0, 1);
    c = { pos, f, tgt: [pos[0] + f[0], pos[1] + f[1], pos[2] + f[2]], d: 0, fov: lerp(1.05, 0.78, ease(away)) };
  } else if (cut === 0) {
    // （道のわきに置ける所がないとき）横の少し上から、吹っ飛ぶ体を
    c = best([bx, fg + 0.9 - 0.5 * ease(k), bz], flyYaw + Math.PI / 2, 0.3, 3.2);
    c.fov = 0.95;
  } else if (cut === 1) {
    // 2カット目：少し離れた横の低い所から、床に倒れた体を（ゆっくり寄る）
    c = best([bx, fg + 0.38, bz], flyYaw + side * Math.PI / 2 + 0.25, 0.14, 3.6 - 0.4 * ease(k));
    c.fov = 0.8;
  } else {
    // 3カット目：少し引いて、上から見下ろす（頭の先の方から。ゆっくり引く）
    c = best([bx, fg + 0.3, bz], flyYaw + Math.PI + side * (0.5 + 0.25 * k), 0.95 + 0.08 * k, 3.9 + 0.7 * ease(k), WALL_H - 0.7);
    c.fov = 0.95;
  }
  return c;
}

function cameraFor(px, py, pz, yaw, pitch, lobby = false, state = null) {
  const hw = lobby ? LOBBY.hw : HALF_W, hd = lobby ? LOBBY.hd : HALF_D, boxes = lobby ? LOBBY_BOXES : BOXES;
  const right = [-Math.cos(yaw), 0, Math.sin(yaw)];
  const sh = S.role === 'watcher' && S.phase === 'game' ? 0.55 : 0;   // 監視員（観戦時）は照準のため少し右寄せ
  // 試合中は本家と同じくらいキャラを大きく（画面の高さの3分の2ほど）。ロビーは少し引く
  const tgt = [px + right[0] * sh, py + (lobby ? 1.6 : 1.3), pz + right[2] * sh];
  const dist = lobby ? 3.9 : 1.95;
  const dirOf = (pt) => { const cp = Math.cos(pt), sp = Math.sin(pt); return [Math.sin(yaw) * cp, -sp, Math.cos(yaw) * cp]; };
  const probe = (f) => {
    let d = 0.3;
    for (; d < dist; d += 0.08) {
      const x = tgt[0] - f[0] * d, y = tgt[1] - f[1] * d, z = tgt[2] - f[2] * d;
      const g = lobby ? 0 : gyAt(x, z);
      if (y < g + 0.2 || y > (lobby || !hasGround() ? WALL_H - 0.3 : 40) || Math.abs(x) > hw - 0.15 || Math.abs(z) > hd - 0.15) break;
      if (!lobby && hasGround() && DECOR.ceils && DECOR.ceils.some((c) => x > c.x0 - 0.3 && x < c.x1 + 0.3 && z > c.z0 - 0.3 && z < c.z1 + 0.3 && y > c.y - 0.25 && y < c.top)) break;   // 家の天井・屋根
      if (boxes.some((b) => (b.y0 || 0) + b.h > y - 0.1 && inBox(x, z, b, 0.12))) break;
    }
    return Math.max(0.3, d - 0.1);
  };
  // 後ろがふさがっている時は、そのまま近づく（向きは変えない。近すぎる時は自分の体をすかす）
  const pt = pitch;
  let f = dirOf(pt), d = probe(f);
  // 急に寄るのはすぐ、離れるのはゆっくり（カメラの跳ねを防ぐ）
  if (state) {
    if (state.camD == null || d < state.camD) state.camD = d;
    else state.camD += (d - state.camD) * Math.min(1, (state.camDt || 0.016) * 4);
    d = Math.min(state.camD, probe(f));
  }
  const pos = [tgt[0] - f[0] * d, tgt[1] - f[1] * d, tgt[2] - f[2] * d];
  return { pos, f, tgt, d };
}

const d2xz = (c, cam) => (c.x - cam.pos[0]) ** 2 + (c.z - cam.pos[2]) ** 2;
const smooth01 = (u) => { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); };
// 監視員：目の高さの一人称
//  視野は横がいつも約90度（OUTLIER と同じくらい）。横長のスマホでも広がりすぎて人が小さく見えないように、縦の視野を画面の形から決める
const FP_HFOV = Math.PI / 2;
function fpFov() {
  const asp = canvas.clientWidth && canvas.clientHeight ? canvas.clientWidth / canvas.clientHeight : 16 / 9;
  return clamp(2 * Math.atan(Math.tan(FP_HFOV / 2) / asp), 0.72, 1.05);
}
function fpCamera() {
  const cp = Math.cos(L.camPitch), sp = Math.sin(L.camPitch);
  const f = [Math.sin(L.camYaw) * cp, -sp, Math.cos(L.camYaw) * cp];
  const pos = [L.x, L.y + 1.62 + gyAt(L.x, L.z), L.z];
  return { pos, f, tgt: [pos[0] + f[0], pos[1] + f[1], pos[2] + f[2]], d: 0, fov: fpFov() };
}
// 一人称の銃（chars.js の drawTranqGun。ほかの人から見た手の銃と同じ形）
// 置き方（右へ・下へ・前へ・内向き・上向き・大きさ）。テストで __hl.gunCfg から変えられる
const GUNCFG = { x: 0.25, y: 0.165, z: 0.17, yaw: 0.09, pitch: -0.055, sc: 0.85 };
let gunKick = 0;
function drawViewGun(cam, t, dt) {
  gunKick = Math.max(0, gunKick - dt * 2.5);   // 撃った瞬間に1 → 約0.4秒で0
  const G = GUNCFG, k = gunKick * gunKick * (3 - 2 * gunKick);   // 戻りはゆっくり（なめらかに）
  const bob = L.moving ? Math.sin(t / 140) * 0.008 : Math.sin(t / 900) * 0.002;
  const sway = L.moving ? Math.sin(t / 280) * 0.006 : 0;
  const gin = ease(clamp((t - (L.fpStartAt || 0)) / 450, 0, 1));   // 一人称になったら、銃を下から構える
  const g = new Xf().t(cam.pos[0], cam.pos[1], cam.pos[2]).ry(L.camYaw).rx(L.camPitch)
    .t(-G.x + sway + k * 0.012, -G.y + bob - 0.2 * (1 - gin) + k * 0.022, G.z - k * 0.12).ry(G.yaw).rx(G.pitch - k * 0.11 + 0.5 * (1 - gin)).rz(-k * 0.05).s(G.sc);
  R.clearDepth();
  drawTranqGun(R, g, true, S.wallet && S.wallet.e.ws);   // 銃の色（お店）
  // 銃口の位置（弾の線はここから出す）
  const mz = g.clone().t(0, 0, gunMuzzle(S.wallet && S.wallet.e.ws)).m;   // 銃の形ごとの銃口
  L.muzzle = [mz[12], mz[13], mz[14]];
}

// ロビー：部屋全体が見渡せる高い位置から
function lobbyCamera(px, pz, yaw, pitch) {
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const f = [Math.sin(yaw) * cp, -sp, Math.cos(yaw) * cp];
  const tgt = [px * 0.35, 0.4, pz * 0.35];
  const d = 13.5;
  return { pos: [tgt[0] - f[0] * d, tgt[1] - f[1] * d, tgt[2] - f[2] * d], f, tgt };
}

// ------------------------------------------------------------
// メインループ
// ------------------------------------------------------------
const FORCE_POST = /[?&]post\b/.test(location.search);
let lastFrame = now(), hudTimer = 0, frameNo = 0, dtAvg = 0.016, dprCap = isTouch ? 1.25 : 1.5, dprCheck = 0, postOn = true;
function frame() {
  requestAnimationFrame(frame);
  if (S.verStale) verReload();
  const t = now();
  const dt = Math.min(0.1, (t - lastFrame) / 1000);
  lastFrame = t;
  slowStep(t);
  const wt = wclock(t), wdt = Math.max(0, Math.min(0.1, (wt - lastW) / 1000));   // 世界の時計（スローモーションの間はゆっくり）
  lastW = wt; slowRate = dt > 0 ? wdt / dt : 1;
  titleMusic(titleOn());   // タイトル画面の曲（タイトルの間だけ）
  if (titleOn()) { drawTitle(t, dt); return; }   // タイトル画面：駐車場に保菌者が1人
  drawCountdown(t);
  updateLocal(dt);

  // 他キャラの補間：時刻つきの場所から、少し前（INTERP）の場所を描く（netFrame・sampleBuf）
  netPing(t);
  if (hudTimer === 0 || frameNo % 30 === 0) updateNetInfo();
  const rs = netFrame(dt);
  finaleTick(t, rs);
  const k = Math.min(1, dt * 12), smoothNet = slowOn();
  setMotionCubic(smoothNet);   // スローモーションの間は、動きのデータのこまの間もなめらかに（chars.js）
  for (const ch of S.chars.values()) {
    ch.flyT = undefined;
    const b = rs !== null ? NET.buf.get(ch.id) : null;
    if (b && b.length) { const p = smoothNet ? sampleBufSmooth(b, rs) : sampleBuf(b, rs); ch.x = p[1]; ch.y = p[2]; ch.z = p[3]; ch.yaw = p[4]; }
    else {
      ch.x += (ch.tx - ch.x) * k; ch.z += (ch.tz - ch.z) * k; ch.y += (ch.ty - ch.y) * k;
      ch.yaw += angleDiff(ch.tyaw, ch.yaw) * k;
    }
    if (S.finale && ch.id === S.finale.id) finaleFly(ch, rs);
  }

  // カメラ
  let cam;
  const spectating = (S.phase === 'game' || S.phase === 'countdown' || S.phase === 'result') && (!S.inGame || !S.alive);
  let specTarget = null;
  if (spectating && S.roster.length) {
    const list = S.roster.filter((r) => r.charId !== S.myId);
    if (list.length) {
      S.specIdx = ((S.specIdx % list.length) + list.length) % list.length;
      specTarget = list[S.specIdx];
      const ch = S.chars.get(specTarget.charId);
      if (ch) cam = cameraFor(ch.x, (ch.y || 0) + gyAt(ch.x, ch.z), ch.z, ch.yaw, 0.4);
    }
  }
  // カメラが追う位置はなめらかに（瞬間移動したときはそのまま）
  if (Math.hypot(L.x - L.sx, L.z - L.sz) > 3) { L.sx = L.x; L.sz = L.z; }
  const ck = 1 - Math.exp(-dt * 14);
  L.sx += (L.x - L.sx) * ck; L.sz += (L.z - L.sz) * ck;
  L.camDt = dt;
  const fp = fpMode() && !spectating && !finaleActive();
  if (fp && !L.wasFp) L.fpStartAt = t;   // 一人称になった時刻（銃を下から構える）
  L.wasFp = fp;
  if (!cam && fp) cam = fpCamera();
  L.hideSelf = false;
  const wu = !cam && !spectating ? watcherIntroU(t) : 1;
  if (!cam && wu < 1) {
    // 監視員のカウントダウン：ぐるっと1周（背中から始まって、横・正面・反対の横を回って背中へ）→ 頭の後ろから入りこんで一人称へ
    if (L.sgy === undefined) L.sgy = gyAt(L.sx, L.sz);
    L.sgy += (gyAt(L.sx, L.sz) - L.sgy) * Math.min(1, dt * 10);
    const ou = clamp(wu / W_ORBIT, 0, 1), off = Math.PI * 2 * (1 - ease(ou));
    const c3 = cameraFor(L.sx, L.y + L.sgy, L.sz, L.camYaw + off, 0.22, false, L);
    if (wu <= W_ORBIT) cam = c3;
    else {
      const k = ease((wu - W_ORBIT) / (1 - W_ORBIT)), c1 = fpCamera();
      const f = [0, 1, 2].map((i) => c3.f[i] + (c1.f[i] - c3.f[i]) * k), fl = Math.hypot(...f) || 1;
      const pos = [0, 1, 2].map((i) => c3.pos[i] + (c1.pos[i] - c3.pos[i]) * k);
      cam = { pos, f: f.map((v) => v / fl), tgt: [pos[0] + f[0] / fl, pos[1] + f[1] / fl, pos[2] + f[2] / fl], d: c3.d * (1 - k), fov: 1.05 + (c1.fov - 1.05) * k };
      L.hideSelf = k > 0.72;   // 頭に入ったら自分の体は描かない
    }
  }
  if (!cam) {
    // カウントダウンの間に、自分の正面から背中側へカメラが回り込む（スタートの時には後ろにいる）
    const intro = S.phase === 'countdown' && S.inGame ? clamp((t - (L.introStart || t)) / ((RULES.countdownLead + RULES.countdown) * 1000 - 300), 0, 1) : 1;
    const off = intro < 1 ? Math.PI * (1 - ease(intro)) : 0;
    if (L.sgy === undefined) L.sgy = gyAt(L.sx, L.sz);
    L.sgy += (gyAt(L.sx, L.sz) - L.sgy) * Math.min(1, dt * 10);   // 坂の上り下りでカメラが跳ねないように
    cam = cameraFor(L.sx, L.y + (S.phase === 'lobby' ? 0 : L.sgy), L.sz, L.camYaw + off, L.camPitch - 0.25 * (1 - intro), S.phase === 'lobby', L);
  }
  const finaleOn = finaleActive();
  if (finaleOn) cam = finaleCam(t) || cam;
  // 確認用（テスト）：決まった場所から見る（__hl.camOv = { pos: [x, y, z], tgt: [x, y, z] }）
  if (window.__hl && window.__hl.camOv) { const o = window.__hl.camOv, v = [o.tgt[0] - o.pos[0], o.tgt[1] - o.pos[1], o.tgt[2] - o.pos[2]], l = Math.hypot(...v) || 1; cam = { pos: o.pos, f: v.map((q) => q / l), tgt: o.tgt, d: 0 }; }
  lastCam = cam;
  // 施設の空気の音：施設の中（カウントダウン・ゲーム中）だけ流す。ロード画面・ロビー・結果では止める
  {
    const want = S.inGame && (S.phase === 'countdown' || S.phase === 'game') && S.mapId !== 'meadow' && $('loadScreen').classList.contains('hidden') ? 1 : 0;   // 屋外（草原）では施設のうなりを流さない
    if (want !== S.ambLevel && setAmbience(want)) S.ambLevel = want;
  }
  setListener(specTarget && S.chars.get(specTarget.charId) ? S.chars.get(specTarget.charId).x : L.x,
    specTarget && S.chars.get(specTarget.charId) ? S.chars.get(specTarget.charId).z : L.z);

  frameNo++;
  dtAvg += (dt - dtAvg) * 0.05;
  dprCheck += dt;
  if (dprCheck > 2) {
    dprCheck = 0;
    const base = isTouch ? 1.25 : 1.5;
    // 重い時は、まず画面効果を切り、それでも重ければ解像度を下げる
    if (dtAvg > 0.034 && postOn && dprCap <= 1.0 && !FORCE_POST) { postOn = false; R.setPost(false); }
    else if (dtAvg > 0.034 && dprCap > 0.8) dprCap = Math.max(0.8, dprCap - 0.1);
    else if (dtAvg < 0.019 && dprCap < base) dprCap = Math.min(base, dprCap + 0.05);
  }
  // テスト用：自由カメラ（window.__hl.freeCam = { pos:[x,y,z], f:[dx,dy,dz] }）
  if (window.__hl && window.__hl.freeCam) cam = { ...cam, ...window.__hl.freeCam };
  const [w, h] = R.resize(dprCap);
  const proj = M4.persp(cam.fov || 1.05, w / h, 0.08, 90);
  const view = M4.lookAt(cam.pos, [cam.pos[0] + cam.f[0], cam.pos[1] + cam.f[1], cam.pos[2] + cam.f[2]], [0, 1, 0]);
  const vp = M4.mul(proj, view);
  updateNameTags(vp, cam, t);
  updateSoundMarks(cam, t);

  // 光（暴発のライトアップ・人間電球）
  const lights = [];
  const drawList = [];
  const fx = { beams: [], spots: [], rings: [], balls: [], cans: [] };
  const showWorld = S.phase !== 'prep';
  if (showWorld) {
    for (const ch of S.chars.values()) {
      let c = ch;
      if (ch.id === S.myId && (fp || L.hideSelf)) continue;   // 一人称では自分の体は描かない（カウントダウンで頭に入りこんだあとも）
      const mine = ch.id === S.myId && canControlPhase();
      if (ch.flyT !== undefined) { c = Object.assign({}, ch, { anim: 'down', animT: ch.flyT }); }   // 最後の保菌者：吹っ飛ぶ動きも場所と同じ時刻で（finaleFly）
      else if (mine) {
        c = Object.assign({}, ch, { x: L.x, y: L.y, z: L.z, yaw: L.yaw });
        c.anim = myDisplayAnim(ch);
        c.animT = Math.max(0, (wt - wclock(myAnimStart)) / 1000);
        c.clapAge = L.lastClap ? (t - L.lastClap) / 1000 : undefined;
      } else {
        c.animT = Math.max(0, (wt - wclock(ch.animStart)) / 1000);   // スナップショットはこのフレームの時刻より少しあとに入ることがある（マイナスにしない）。スローモーションの間はゆっくり
        if (clapAt.has(ch.id)) c = Object.assign({}, ch, { animT: c.animT, clapAge: (t - clapAt.get(ch.id)) / 1000 });
      }
      // ふらつきなどに使う時計（自分は移動のよろけと合わせる）
      c.clock = wt / 1000 + (ch.id === S.myId ? 0 : (idNum(ch.id) % 13) * 0.37);
      c.gy = gyAt(c.x, c.z);   // 丘の上の人は、その地面の高さに描く（人の y は地面からの高さ）。id は文字なので数にしてから（NaN だと酔っぱらいの人が消えていた）
      // 前の動きから次の動きへなめらかにつなぐ（自分は L.ps。前は「c が ch のコピーなら自分」としていて、拍手している人の分まで自分の状態を使っていた）
      const st = mine ? (L.ps || (L.ps = {})) : (ch.ps || (ch.ps = {}));
      if (ch.type === 'r' && shotAt.has(ch.id)) { const ra = (t - shotAt.get(ch.id)) / 1000; if (ra < 0.5) { if (c === ch) c = Object.assign({}, ch); c.recoil = ra; } }   // 撃った反動（chars.js）
      // 座りはじめ（chars.js の sitDown、約1秒）：立っていた所から、席の前へ向きを変えながら動く（SIT_TURN 秒）。
      //  そのあと腰を後ろへ引いて座る（体の前後のずれは sitFwd）。サーバーは席の場所へすぐ動かすので、ここで体の場所と向きをなめらかにする
      if (c.anim === 'sit' && st.sitPrev !== 'sit' && st.dx !== undefined && Math.hypot(st.dx - c.x, st.dz - c.z) < 3 && (c.animT || 0) < SIT_TURN) st.sitFrom = { x: st.dx, z: st.dz, yaw: st.dyaw };
      else if (c.anim !== 'sit') st.sitFrom = null;
      st.sitPrev = c.anim;
      if (st.sitFrom && (c.animT || 0) < SIT_TURN) {
        const f = st.sitFrom, w = smooth01((c.animT || 0) / SIT_TURN);
        let dy = c.yaw - f.yaw; while (dy > Math.PI) dy -= Math.PI * 2; while (dy < -Math.PI) dy += Math.PI * 2;
        const yaw = f.yaw + dy * w, fw = BODY_K * sitFwd(c.animT || 0);
        // 体（腰の真下）の場所：はじめは立っていた所、終わりは席の前
        const bx = f.x + (c.x + Math.sin(c.yaw) * fw - f.x) * w, bz = f.z + (c.z + Math.cos(c.yaw) * fw - f.z) * w;
        c = Object.assign({}, c, { x: bx - Math.sin(yaw) * fw, z: bz - Math.cos(yaw) * fw, yaw });
      } else if (st.sitFrom) st.sitFrom = null;
      st.dx = c.x; st.dz = c.z; st.dyaw = c.yaw;
      // 歩いた距離で足を運ぶ（足が地面の上で滑らないように）
      if (st.lx !== undefined && dt > 0) {
        const dist = Math.hypot(c.x - st.lx, c.z - st.lz);
        if (dist < 1.5) {
          st.gs = (st.gs || 0) + (dist / dt - (st.gs || 0)) * Math.min(1, dt * 10);
          st.gp = (st.gp || 0) + dist / (c.anim === 'run' ? GAIT_CYC.run : GAIT_CYC.walk);   // chars.js の歩き・走りの歩幅と同じ
        }
      }
      st.lx = c.x; st.lz = c.z;
      c.gp = st.gp || 0; c.gs = st.gs || 0;
      // 足音（床の材質で変わる。ムーンウォークの発散中は足音がしない）
      const stepN = Math.floor((st.gp || 0) * 2);
      if (st.stepN !== undefined && stepN !== st.stepN && (st.gs || 0) > 0.4) {
        const a = c.anim || '';
        const silent = a.endsWith(':moonwalk') && !a.startsWith('burst');
        const steppy = a === 'walk' || a === 'run' || a.startsWith('rel') || a === 'stumble';
        if (steppy && !silent && d2xz(c, cam) < 196 && stepBudget(t)) {
          const tile = S.phase !== 'lobby' && (S.mapId === 'home' || ['hosp', 'pool', 'hall', 'park'].includes(zoneOf(c.x, c.z)));
          play(tile ? 'stepTile' : 'stepCarpet', c.x, c.z, { near: 1, far: a === 'run' ? 16 : 10, vol: a === 'run' ? 0.8 : 0.5 });
        }
      }
      st.stepN = stepN;
      // 拍手の暴発：手と足が合わさった瞬間に鳴らす（ゴム手袋のこもった音なので、ほかの音より少し大きめ）
      // （ふつうの拍手の音は、ボタンを押したとき・サーバーの知らせで鳴らす）
      const clapN = clapCount(c.anim, c.animT || 0);
      if (clapN >= 0 && clapN !== st.clapN && d2xz(c, cam) < 1300) {
        play('clap', c.x, c.z, { near: 5, far: 36, vol: 1.6 });
        play('clap', c.x, c.z, { near: 4, far: 30, vol: 1.3, rate: 0.78 });   // 足（くつの裏）は同じ音を低く
      }
      st.clapN = clapN;
      const P0 = poseFor(c.anim || 'idle', c.animT || 0, c);
      if (!mine) glancePose(P0, c, t);   // 大きな音の方をちらっと見る
      c.pose = blendPose(st, P0, c.anim || 'idle', dt);
      drawList.push(c);
      const bsym = c.anim && c.anim.startsWith('burst:') ? c.anim.slice(6) : null;
      if (bsym && MUSIC[bsym]) stageFxG(c, bsym, t / 1000, lights, fx, cam);
      else if (bsym === 'bulb') {
        // 人間電球の暴発：体が真っ白に光り、まわりの床・壁・人を白く照らす（参考：OUTLIER）。近くにいると画面が白くとぶ
        const d = Math.hypot(c.x - cam.pos[0], c.z - cam.pos[2]), on = Math.min(1, (c.animT || 0) / 0.25);
        lights.push({ x: c.x, y: (c.gy || 0) + 1.1, z: c.z, r: 9, c: [1.45 * on, 1.45 * on, 1.38 * on], d: -1 });
        lights.push({ x: c.x, y: (c.gy || 0) + 0.35, z: c.z, r: 5.5, c: [1.35 * on, 1.35 * on, 1.28 * on], d: -1 });
        bulbExpo = Math.max(bulbExpo, on * clamp(1 - d / 16, 0, 1));
      } else if (c.glow > 0.3) {
        // ゲージがたまって光っている人：まわりを少し黄色く照らす
        const g = Math.min(1, c.glow);
        lights.push({ x: c.x, y: (c.gy || 0) + 1.2, z: c.z, r: 2.2 + 2.3 * g, c: [0.95 * g, 0.72 * g, 0.22 * g], d: Math.hypot(c.x - cam.pos[0], c.z - cam.pos[2]) });
      }
    }
    updateShots(wt, lights, cam);
    if (S.phase === 'lobby') lobbyShopLight(lights, cam);
    lights.sort((a, b) => a.d - b.d);
  }

  // 影
  updateParts(wdt);
  for (const c of drawList) {
    if (!c.anim) continue;
    if (c.anim.startsWith('burst:')) burstEffects(c, dt);
    else if (/^rel[SX]?:fart$/.test(c.anim)) relFartFx(c, dt);
    else if (/^rel[SX]?:bulb$/.test(c.anim)) relBulbFx(c, dt);
    else if (c.anim === 'ragdoll' || c.anim === 'down') ragFx(c);
  }
  const near = drawList.filter((c) => {
    const vx = c.x - cam.pos[0], vz = c.z - cam.pos[2];
    return vx * cam.f[0] + vz * cam.f[2] > -2 && vx * vx + vz * vz < 3600;
  });
  const inLobby = S.phase === 'lobby';
  const statics = inLobby ? lobbyDraws : staticDraws;
  R.useLightMap(LIGHTMAPS[S.mapId] || null);
  const d2 = (c) => (c.x - cam.pos[0]) ** 2 + (c.z - cam.pos[2]) ** 2;
  if ((!isTouch || frameNo % 2 === 0) && R.beginShadow()) {
    for (const [mesh, m, mat] of statics) R.draw(mesh, m, mat);
    if (showWorld) for (const c of drawList) if (d2(c) < 700) drawChar(R, c, t / 1000, 1);
    R.endShadow();
  }
  R.lightMapOn = !inLobby;
  const outdoor = !inLobby && S.mapId === 'meadow';
  R.outdoor = outdoor;
  R.setExpo(1 + 0.3 * bulbExpo * bulbExpo); bulbExpo = 0;
  if (outdoor) { R.begin(vp, cam.pos, lights, MEADOW_FOG, [30, 120]); drawSky(cam); }
  else R.begin(vp, cam.pos, lights);
  for (const [mesh, m, mat] of statics) R.draw(mesh, m, mat);
  if (statics.decals && statics.decals.length) { R.blend(true); for (const [mesh, m, mat] of statics.decals) if (mat.tex) R.draw(mesh, m, mat); R.blend(false); }
  if (inLobby) {
    // 設定PCの前の目印
    const pulse = 0.75 + 0.25 * Math.sin(t / 300);
    R.blend(true, true);
    R.draw('disc', new Xf().t(LOBBY_PC.ax, 0.02, LOBBY_PC.az).s(1.5 * pulse, 1, 1.5 * pulse).m, LMAT.marker);
    R.draw('disc', new Xf().t(LOBBY_BOOK.ax, 0.02, LOBBY_BOOK.az).s(1.3 * pulse, 1, 1.3 * pulse).m, LMAT.marker);
    R.draw('disc', new Xf().t(LOBBY_TABLET.ax, 0.02, LOBBY_TABLET.az).s(1.2 * pulse, 1, 1.2 * pulse).m, LMAT.marker);
    R.draw('disc', new Xf().t(LOBBY_SHOP.ax, 0.02, LOBBY_SHOP.az).s(1.3 * pulse, 1, 1.3 * pulse).m, LMAT.marker);
    R.blend(false);
  } else if (outdoor) drawTowerClock(); else drawClockHands();
  if (showWorld) {
    if (!R.shadowOk) { R.blend(true); for (const c of near) drawBlob(R, c); R.blend(false); }
    for (const c of near) {
      // カメラのすぐ近くの人はすかして、奥が見えるようにする
      //  （床で回る・四つん這いなど手足が大きく広がる時は、そのぶん早めにすかす）
      const a = c.anim || '';
      const spread = (a.endsWith('breakdance') || a === 'burst:drunk' || a === 'down' || a === 'ragdoll') ? 0.6 : 0;
      const dd = Math.hypot(c.x - cam.pos[0], (c.y || 0) + 1.0 - cam.pos[1], c.z - cam.pos[2]) - spread;
      let fv = 1;
      if (dd < 2.0) { const k = clamp((dd - 0.8) / 1.2, 0, 1); fv = k * k * (3 - 2 * k); }
      // 自分は消さずに、うっすら残す（壁ぎわでカメラが寄っても、自分の位置が分かるように）
      if (finaleOn && c.id === S.finale.id) fv = 1;   // 締めのカメラでは、撃たれた体はすかさない
      else if (c.id === S.myId && !fpMode()) { if (dd < 0.25) continue; fv = Math.max(fv, 0.22); }
      else if (fv < 0.06) continue; // 目の前すぎる人は描かない（向こうが見える）
      R.fade(fv);
      // 保菌者には、ほかの保菌者が白い光で縁どられて見える（ゆっくり明滅）
      R.rim(S.mates && S.mates.has(c.id) && c.anim !== 'down' ? 0.7 + 0.15 * Math.sin(t / 260) : 0);
      // 細かさ：8mまでは小物も全部（0）、14mまでは服の模様だけ（0.5）、それより遠くは簡単な形（1）。ロビーはいつも全部
      drawChar(R, c, t / 1000, inLobby ? 0 : d2(c) > 196 ? 1 : d2(c) > 64 ? 0.5 : 0);
    }
    R.fade(1); R.rim(0);
    drawParts(cam);
    drawStageFx(fx, cam.pos);
    // 監視員の弾（飛ぶ弾・弾けた光）
    drawShots(wt);
    if (fp) { R.blend(false); drawViewGun(cam, t, dt); }   // 一人称の銃はいちばん最後に、いつも手前に
  }

  R.finish(inLobby ? 0.6 : 0.8);
  hudTimer -= dt;
  if (hudTimer <= 0) { hudTimer = 0.1; updateHud(specTarget); }
}


// ------------------------------------------------------------
// タイトル画面のうしろの3D：暗い駐車場に、保菌者が1人立っている（ときどき衝動が出かかる）
// ------------------------------------------------------------
const TITLE3D = {
  ch: { x: -17.4, z: 7.6 },           // 保菌者の位置
  eye: [-14.0, 1.3, 7.4],             // カメラ
  lookY: 1.0, fov: 0.78, sx: 0.70,    // sx：保菌者が画面の横のどのあたりに来るか（0＝左・1＝右）
  fog: [0.035, 0.032, 0.03], fogR: [3, 17],
  // 動きの順番 [アニメ, 秒]。立ち止まったり、見回したり、衝動を我慢しきれず少し出てしまったり
  seq: [['idle', 4.5], ['look', 3.2], ['idle', 2.0], ['rel:dance', 2.4], ['idle', 3.5], ['salute', 1.6], ['idle', 2.5], ['rel:bigbutt', 2.2]],
  // 奥を横切る人（a から b へ歩く）
  walkers: [{ a: [-24.0, 15.5], b: [-24.0, 5.6], sp: 0.9, ph: 0 }, { a: [-29.6, 5.6], b: [-29.6, 15.5], sp: 1.05, ph: 7 }],
};
const titleSt = { ps: {}, walkers: [] };
function titleAnimAt(sec) {
  const total = TITLE3D.seq.reduce((a, [, d]) => a + d, 0);
  let u = sec % total;
  for (const [anim, d] of TITLE3D.seq) { if (u < d) return [anim, u]; u -= d; }
  return ['idle', 0];
}
function drawTitle(t, dt) {
  const cfg = Object.assign({}, TITLE3D, (window.__hl && window.__hl.titleCfg) || {});
  if (S.ambLevel && setAmbience(0)) S.ambLevel = 0;
  const sec = (window.__hl && Number.isFinite(window.__hl.titleT)) ? window.__hl.titleT : t / 1000;
  const [w, h] = R.resize(dprCap);
  const aspect = w / h;
  // カメラ：ゆっくり少しだけ揺れる
  const eye = [cfg.eye[0] + 0.12 * Math.sin(sec * 0.21), cfg.eye[1] + 0.03 * Math.sin(sec * 0.37), cfg.eye[2] + 0.08 * Math.cos(sec * 0.17)];
  const ch = cfg.ch;
  // 保菌者が画面の右寄り（sx）に来るように、カメラの向きを横へずらす
  const dx = ch.x - eye[0], dz = ch.z - eye[2];
  const dist = Math.hypot(dx, dz);
  const a0 = Math.atan2(dx, dz);
  const off = Math.atan(Math.tan(cfg.fov / 2) * aspect * (2 * cfg.sx - 1));
  const a = a0 + off;
  const fwd = [Math.sin(a), (cfg.lookY - eye[1]) / dist, Math.cos(a)];
  const proj = M4.persp(cfg.fov, aspect, 0.08, 90);
  const vp = M4.mul(proj, M4.lookAt(eye, [eye[0] + fwd[0], eye[1] + fwd[1], eye[2] + fwd[2]], [0, 1, 0]));
  // キャラ
  const [anim, at] = titleAnimAt(sec);
  const hero = { id: -1, type: 'y', x: ch.x, y: 0, z: ch.z, yaw: Math.atan2(eye[0] - ch.x, eye[2] - ch.z) - 0.25, anim, animT: at, clock: sec, glow: 0, butt: 1, sway: 0, flags: 0 };
  hero.pose = blendPose(titleSt.ps, poseFor(anim, at, hero), anim, dt);
  const list = [hero];
  cfg.walkers.forEach((wk, i) => {
    const vx = wk.b[0] - wk.a[0], vz = wk.b[1] - wk.a[1], len = Math.hypot(vx, vz);
    const u = ((sec + wk.ph) * wk.sp) % (len + 8);
    if (u > len) return;   // 歩き終えたら少しのあいだ消える
    const st = titleSt.walkers[i] || (titleSt.walkers[i] = {});
    const c = { id: -2 - i, type: 'y', x: wk.a[0] + vx * u / len, y: 0, z: wk.a[1] + vz * u / len, yaw: Math.atan2(vx, vz), anim: 'walk', animT: sec, clock: sec, glow: 0, butt: 1, sway: 0, flags: 0 };
    c.gp = u / GAIT_CYC.walk; c.gs = wk.sp;
    c.pose = blendPose(st, poseFor('walk', sec, c), 'walk', dt);
    list.push(c);
  });
  const tDraws = SCENES.lab;   // タイトルはいつも「施設」の駐車場
  R.useLightMap(LIGHTMAPS.lab);
  if ((!isTouch || frameNo % 2 === 0) && R.beginShadow()) {
    for (const [mesh, m, mat] of tDraws) R.draw(mesh, m, mat);
    for (const c of list) drawChar(R, c, sec, 1);
    R.endShadow();
  }
  frameNo++;
  R.lightMapOn = true;
  R.outdoor = false;
  R.setExpo(1); R.begin(vp, eye, [], cfg.fog, cfg.fogR);
  for (const [mesh, m, mat] of tDraws) R.draw(mesh, m, mat);
  if (tDraws.decals && tDraws.decals.length) { R.blend(true); for (const [mesh, m, mat] of tDraws.decals) if (mat.tex) R.draw(mesh, m, mat); R.blend(false); }
  if (!R.shadowOk) { R.blend(true); for (const c of list) drawBlob(R, c); R.blend(false); }
  for (const c of list) drawChar(R, c, sec, c === hero ? 0 : 1);
  R.finish(0.9);
}

// ------------------------------------------------------------
// 画面（DOM）
// ------------------------------------------------------------
// ============================================================
// ミュートモード：音はふつうに鳴らしたまま、聞こえた音の方向を画面のはしに出す（音が出せない・聞こえない時の助け。Hey! も聞こえた方向から）
//  audio.js が「この音が、この大きさで聞こえた」と知らせてくる（setSoundHook）。自分の出した音・足音（歩き）・画面の音は出さない
// ============================================================
const SND_TXT = {
  hey: 'Hey!', burp: 'ゲェップ', hiccup: 'ヒック', sneezeS: 'くしゅん', presneeze: 'はっ…はっ…', sneezeBig: 'ハックション!!',
  curse: 'Fuck you!', curseSoft: 'Shut up!', rage: 'Fuck you!!', wiggle: 'ボヨン', bulbShake: 'ジジッ', bulbFlash: 'バチッ!',
  clap: 'パチッ', kickSwing: 'ブンッ', kickHit: 'ドカッ', flyKick: 'Hyaaah!', flyLand: 'ドスン', vend: 'ガコン', gun: 'バン!',
  fartOn: 'ブゥ～', music: '♪ ♪', stepTile: 'タッタッ', stepCarpet: 'タッタッ',
};
const sndTxt = (name, o) => name === 'fart' ? (o.big ? 'ブリブリッ!!' : 'プッ') : name === 'beat' ? (o.small ? 'ブンチッ' : 'ブンツクブンツク♪') : SND_TXT[name];
const SMARKS = [];   // { el, key, x, z, getPos, born, until, gain, near, far }
function muteOn() { return S.phase === 'lobby' ? !!(S.lobby && S.lobby.settings && S.lobby.settings.mute) : S.muteMatch; }
const hearPos = () => getListener();   // 音を聞く場所（自分。観戦中はその人）
// その音を出したのが監視員か（銃の音・音の場所にいちばん近い人が監視員）
function soundByWatcher(name, x, z, o) {
  if (name === 'gun' || name === 'shotHit') return true;   // 監視員の弾（撃った音・弾けた音）
  let best = o.id !== undefined ? S.chars.get(o.id) : null, bd = 1.0;
  if (!best) for (const c of S.chars.values()) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd) { bd = d; best = c; } }
  return !!best && best.type === 'r';
}
function addSoundMark(name, x, z, gain, o) {
  if (name === 'fartOff') { for (const m of SMARKS) if (m.key === 'fart:' + o.id) m.until = Math.min(m.until, now() + 500); return; }
  if (!muteOn() || S.phase === 'result') return;
  const txt = sndTxt(name, o);
  if (!txt) return;
  if ((name === 'stepTile' || name === 'stepCarpet') && (o.far || 0) < 14) return;   // 足音は走っている音だけ
  const [hx, hz] = hearPos();
  if (Math.hypot(x - hx, z - hz) < 0.7) return;   // 自分の音
  if (name !== 'hey' && soundByWatcher(name, x, z, o)) return;   // 監視員の音は Hey! だけ出す（ユーザーの希望）
  const t = now() + (o.delay || 0) * 1000;
  const life = name === 'sneezeBig' ? 2800 : name === 'hey' ? 2600 : name === 'music' ? (o.dur || 5) * 1000 : name === 'fartOn' ? 4000 : 2000;
  // 同じ人の同じ種類の音は1つの印にまとめる（拍手の連打・足音など）
  const key = o.id !== undefined ? (name === 'fartOn' ? 'fart:' : name + ':') + o.id : name + ':' + Math.round(x / 2.5) + ',' + Math.round(z / 2.5);
  let m = SMARKS.find((q) => q.key === key);
  if (!m) {
    if (SMARKS.length >= 10) { const old = SMARKS.shift(); old.el.remove(); }
    const el = document.createElement('div');
    el.className = 'sm' + (name === 'hey' ? ' hey' : '');
    el.innerHTML = '<i></i><b></b>';
    el.style.opacity = '0';
    $('sndMarks').appendChild(el);
    m = { el, key, born: t };
    SMARKS.push(m);
  } else if (t - (m.popAt || 0) > 200) { m.el.classList.remove('pop'); void m.el.offsetWidth; m.el.classList.add('pop'); m.popAt = t; }
  m.el.lastChild.textContent = txt;
  Object.assign(m, { x, z, getPos: o.getPos || null, start: Math.min(m.start || t, t), until: t + life, gain, near: o.near || 4, far: o.far || 32, step: name.startsWith('step') });
}
setSoundHook((name, x, z, gain, o) => addSoundMark(name, x, z, gain, o));
function updateSoundMarks(cam, t) {
  const on = muteOn();   // 音はふつうに鳴らす。表示を足すだけ（ユーザーの希望）
  if (!SMARKS.length) return;
  const W = window.innerWidth, H = window.innerHeight;
  const fl = Math.hypot(cam.f[0], cam.f[2]) || 1, fx = cam.f[0] / fl, fz = cam.f[2] / fl;
  const [hx, hz] = hearPos();
  for (let i = SMARKS.length - 1; i >= 0; i--) {
    const m = SMARKS[i];
    if (t > m.until || !on) { m.el.remove(); SMARKS.splice(i, 1); continue; }
    if (t < m.start) { m.el.style.opacity = '0'; continue; }   // まだ鳴っていない（動きに合わせて遅れて鳴る音）
    if (m.getPos) { const p = m.getPos(); m.x = p.x; m.z = p.z; m.gain = hearGain(m.x, m.z, m.near, m.far); }
    const dx = m.x - hx, dz = m.z - hz;
    // 画面の右＝カメラの前向き×上向き。前が画面の上、右が右、うしろが下
    const a = Math.atan2(dx * -fz + dz * fx, dx * fx + dz * fz);
    const sx = Math.sin(a), sy = -Math.cos(a);
    const mx = 38, myT = 64, myB = 112;   // 下は暴発ゲージの上に出す
    const rx = W / 2 - mx, ry = (sy < 0 ? H / 2 - myT : H / 2 - myB);
    const k = 1 / Math.max(Math.abs(sx) / rx, Math.abs(sy) / ry, 1e-6);
    const px = W / 2 + sx * k, py = H / 2 + sy * k;
    m.el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px)`;
    m.el.firstChild.style.transform = `rotate(${a.toFixed(3)}rad)`;
    const lb = m.el.lastChild, lw = lb.offsetWidth || 60, lh = lb.offsetHeight || 22;
    // 名前は三角より内側に（画面からはみ出さないように）
    lb.style.left = `${(-sx * (lw / 2 + 16)).toFixed(1)}px`; lb.style.top = `${(-sy * (lh / 2 + 16)).toFixed(1)}px`;
    const fade = Math.min(1, (m.until - t) / 450, (t - m.start) / 90 + 0.2);
    m.el.style.opacity = (Math.max(0.35, Math.min(1, 0.4 + m.gain * 1.2)) * Math.max(0, fade)).toFixed(2);
    m.el.classList.toggle('far', m.gain < 0.18);
  }
}
function toast(msg) {
  // 試合中は画面の真ん中に文を出さない
  if (S.phase === 'game' || S.phase === 'countdown' || S.phase === 'prep') return;
  const el = document.createElement('div');
  el.textContent = msg;
  $('toast').appendChild(el);
  setTimeout(() => el.remove(), 2200);
}
let bigTextTimer = null;
// ------------------------------------------------------------
// 頭の上の名前・ロビーのチャット
//  ロビー：全員の名前（自分は金色の線）。だれかがチャットすると、その人の頭の上に吹き出し（5秒）と左上のログ（12秒で消える）
//  試合中：同じ陣営の仲間の名前だけ（保菌者は保菌者、監視員は監視員。サーバーの phase の team）。壁の向こう・30mより遠くの仲間は出さない
//  名前と文は textContent で入れる（HTML として読まない）
// ------------------------------------------------------------
const TAGS = new Map();      // キャラの id → { el, nm, bub, name, text, cls }
const BUBBLES = new Map();   // キャラの id → { text, until }
const CHAT_LOG = [];         // { name, text, t }
const BUB_MS = 5000, LOG_MS = 12000, CHAT_MAX = 40;
function tagFor(id) {
  let g = TAGS.get(id);
  if (!g) {
    const el = document.createElement('div'); el.className = 'nTag';
    const bub = document.createElement('div'); bub.className = 'bub'; bub.style.display = 'none';
    const nm = document.createElement('div'); nm.className = 'nm';
    const ti = document.createElement('div'); ti.className = 'ti'; ti.style.display = 'none';   // 称号（お店で買った物）
    el.append(bub, ti, nm); $('nameTags').appendChild(el);
    g = { el, nm, bub, ti, title: '', name: null, text: '', cls: 'nTag' };
    TAGS.set(id, g);
  }
  return g;
}
function tagList() {
  const out = [];
  if (S.phase === 'lobby' && S.welcomed && S.lobby) {
    for (const p of S.lobby.players) if (p.cid && p.conn) out.push({ id: p.cid, name: p.name, ti: p.ti, cls: p.cid === S.myId ? 'me' : '' });
  } else if ((S.phase === 'game' || S.phase === 'countdown') && S.inGame && S.team) {
    for (const p of S.team) out.push({ id: p.id, name: p.name, ti: p.ti, cls: 'mate' });
  }
  return out;
}
function updateNameTags(vp, cam, t) {
  const seen = new Set();
  const cw = canvas.clientWidth, chh = canvas.clientHeight, game = S.phase !== 'lobby';
  for (const w of tagList()) {
    const ch = S.chars.get(w.id);
    if (!ch) continue;
    const me = w.id === S.myId;
    if (me && fpMode()) continue;
    const x = me ? L.x : ch.x, z = me ? L.z : ch.z, y = (me ? L.y : (ch.y || 0)) + (game ? gyAt(x, z) : 0);
    if (game) {
      if (ch.anim === 'down') continue;
      const dx = x - cam.pos[0], dz = z - cam.pos[2];
      if (dx * dx + dz * dz > 30 * 30 || segmentBlocked(cam.pos[0], cam.pos[2], x, z, 1.7)) continue;
    }
    // 頭の少し上（立っていれば約2.15m。座っている・飛び蹴り・吹っ飛んでいるときは低く）
    const a = me ? myAnimKey : ch.anim;
    const hy = y + (a === 'sit' ? 1.75 : a === 'flykick' || a === 'ragdoll' ? 1.3 : 2.15);
    const px = vp[0] * x + vp[4] * hy + vp[8] * z + vp[12], py = vp[1] * x + vp[5] * hy + vp[9] * z + vp[13], pw = vp[3] * x + vp[7] * hy + vp[11] * z + vp[15];
    if (pw < 0.2) continue;   // カメラの後ろ
    const sx = (px / pw * 0.5 + 0.5) * cw, sy = (0.5 - py / pw * 0.5) * chh;
    if (sx < -120 || sx > cw + 120 || sy < -80 || sy > chh + 80) continue;
    const g = tagFor(w.id);
    seen.add(w.id);
    if (g.name !== w.name) { g.name = w.name; g.nm.textContent = w.name; }
    const ttl = titleName(w.ti);
    if (g.title !== ttl) { g.title = ttl; g.ti.textContent = ttl; g.ti.style.display = ttl ? '' : 'none'; }
    const cls = 'nTag' + (w.cls ? ' ' + w.cls : '');
    if (g.cls !== cls) { g.cls = cls; g.el.className = cls; }
    const b = game ? null : BUBBLES.get(w.id);
    const bt = b && t < b.until + 600 ? b.text : '';
    if (g.text !== bt) { g.text = bt; g.bub.textContent = bt; g.bub.style.display = bt ? '' : 'none'; }
    if (bt) g.bub.classList.toggle('old', t > b.until);
    g.el.style.display = '';
    g.el.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translate(-50%, -100%)`;
  }
  for (const [id, g] of TAGS) {
    if (seen.has(id)) continue;
    if (!S.chars.has(id)) { g.el.remove(); TAGS.delete(id); } else if (g.el.style.display !== 'none') g.el.style.display = 'none';
  }
}
function addChat(m) {
  const t = now();
  BUBBLES.set(m.id, { text: m.text, until: t + BUB_MS });
  CHAT_LOG.push({ name: m.name, text: m.text, t });
  while (CHAT_LOG.length > 6) CHAT_LOG.shift();
  renderChatLog();
}
let chatLogAt = 0;
function renderChatLog() {
  const box = $('chatLog'), t = now();
  chatLogAt = t;
  box.textContent = '';
  for (const c of CHAT_LOG) {
    if (t - c.t > LOG_MS + 1000) continue;
    const ln = document.createElement('div'); ln.className = 'ln' + (t - c.t > LOG_MS ? ' old' : '');
    const b = document.createElement('b'); b.textContent = c.name;
    ln.append(b, document.createTextNode(c.text));
    box.appendChild(ln);
  }
}
function chatOpen() { return !$('chatBar').classList.contains('hidden'); }
function openChat() {
  if (S.phase !== 'lobby' || !S.welcomed || titleOn()) return;
  if (document.pointerLockElement) { suppressMenu = true; try { document.exitPointerLock(); } catch { /* */ } }
  keys.clear(); held.dash = false;   // 歩いていたら止める
  $('chatBar').classList.remove('hidden');
  const inp = $('chatInput'); inp.value = ''; inp.focus();
}
function closeChat() {
  if (!chatOpen()) return;
  $('chatBar').classList.add('hidden');
  const inp = $('chatInput'); if (document.activeElement === inp) inp.blur();
}
function sendChat() {
  const text = $('chatInput').value.replace(/\s+/g, ' ').trim().slice(0, CHAT_MAX);
  if (text) send({ t: 'chat', text });
  closeChat();
}
$('chatBtn').addEventListener('click', () => (chatOpen() ? closeChat() : openChat()));
$('chatSend').addEventListener('click', sendChat);
$('chatClose').addEventListener('click', closeChat);
// 日本語の変換中の Enter（決定）では送らない
$('chatInput').addEventListener('keydown', (e) => {
  // 送った Enter が、そのまま「準備完了」のキーにならないように stopPropagation
  if (e.key === 'Enter' && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); e.stopPropagation(); sendChat(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeChat(); }
});
// ---- カウントダウン「3・2・1・スタート」 ----
//  スタートの時刻（届いた時刻＋残り時間）から逆に数えて、きっちり1秒ずつ。はじめの RULES.countdownLead 秒は何も出さない
//  （試合の絵を初めて描くときにスマホが一瞬止まっても、「3」が欠けないように）
//  音は音の時計で前もって予約しておく（画面が重い時や、通信・画面の更新のゆれでずれないように）
//  数字も同じ時計で毎フレーム出す。試合が始まらずに中断したら、予約した音は止める
const CD = { on: false, start: 0, n0: 3, goAt: 0, shown: '', srcs: [] };
function startCountdown(endsIn, inGame) {
  stopCountdown();
  clearTimeout(bigTextTimer);
  const t0 = now(), end = t0 + Math.max(0, endsIn);
  const n0 = RULES.countdown, start = end - n0 * 1000;   // 「3」を出す時刻
  Object.assign(CD, { on: true, start, n0, goAt: inGame ? end : 0, shown: '' });
  for (let i = 0; i < n0; i++) {
    const at = start + i * 1000;
    if (at >= t0 - 150) play('beep', undefined, undefined, { n: 0, delay: Math.max(0, at - t0) / 1000, keep: CD.srcs });   // 途中から入ったときは、過ぎた数は鳴らさない
  }
  if (inGame) play('go', undefined, undefined, { delay: (end - t0) / 1000, keep: CD.srcs });
}
function stopCountdown() {
  for (const src of CD.srcs) { try { src.stop(); } catch { /* もう鳴り終わった */ } }
  CD.srcs = []; CD.goAt = 0;
  if (CD.on) { CD.on = false; if (CD.shown) { CD.shown = ''; $('bigText').textContent = ''; } }
}
function drawCountdown(t) {
  if (!CD.on) return;
  const k = (t - CD.start) / 1000, i = Math.floor(k);
  const txt = i >= 0 && i < CD.n0 && k - i < 0.9 ? String(CD.n0 - i) : '';   // 数字は0.9秒出して、0.1秒消える
  if (txt !== CD.shown) { CD.shown = txt; $('bigText').textContent = txt; }
  if (k > CD.n0 + 0.5) { CD.on = false; CD.srcs = []; }
}
function bigText(msg, ms = 900) {
  $('bigText').textContent = msg;
  clearTimeout(bigTextTimer);
  bigTextTimer = setTimeout(() => { $('bigText').textContent = ''; }, ms);
}
const fmtTime = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// ------------------------------------------------------------
// タイトル画面（コードで参加・ルーム作成・遊び方・オプション）
// ------------------------------------------------------------
let titleAfterName = null;   // 名前を決めたあとにすること：'code' | 'create' | 'join' | null
function titleOn() { return !$('titleScreen').classList.contains('hidden'); }
// opt：{ panel: 'code' | 'name', code: '1234', err: '...' }
function showTitle(opt = {}) {
  $('titleScreen').classList.remove('hidden');
  document.body.classList.add('titleOn');
  titleEntering = 0; enterPending = false; clearTimeout(enterSlowTimer); clearTimeout(enterFallback);
  stopCountdown();
  $('tErr').classList.remove('info');
  $('settingsModal').classList.add('hidden');
  $('connScreen').classList.add('hidden'); clearTimeout(connShowTimer);
  if (document.pointerLockElement) { try { document.exitPointerLock(); } catch { /* */ } }
  // 部屋モード：コードで参加・ルーム作成 ／ 同じWi-Fi：参加する
  $('tCode').classList.toggle('hidden', !ROOMS);
  $('tCreate').classList.toggle('hidden', !ROOMS);
  $('tJoin').classList.toggle('hidden', ROOMS);
  let n = 0;
  for (const b of $('tMenu').children) if (!b.classList.contains('hidden')) b.querySelector('i').textContent = String(++n).padStart(2, '0');
  renderTitleName();
  closeTitlePanels();
  $('tErr').textContent = '';
  if (opt.panel === 'code') openCodePanel(opt.code || '', opt.err || '');
  else if (opt.panel === 'name') openNamePanel(null);
  else if (opt.err) $('tErr').textContent = opt.err;
  updateA2hs();
}
let titleEntering = 0, enterSlowTimer = 0, enterPending = false, enterFallback = 0;
// ゲームの版：開いたときの版（/info）とちがう版のサーバーにつながった（ゲームが更新された）ら、ページを読み込み直して新しい版にする
//  （前の版のまま遊ぶと、直したはずのバグが残って見える）。版が変わるのはサーバーが立ち上げ直したときだけなので、部屋や試合はもう残っていない
function onVer(v) {
  if (!v || OFFLINE) return;
  if (!S.ver) { S.ver = v; return; }
  if (v !== S.ver) S.verStale = v;
}
function verReload() {
  const v = S.verStale; S.verStale = '';
  try { if (sessionStorage.getItem('liar_ver_reload') === v) return; sessionStorage.setItem('liar_ver_reload', v); sessionStorage.setItem('liar_ver_note', '1'); } catch { return; }
  location.reload();
}
// タイトルの下の小さな案内（赤い字はエラー、灰色はいまの状態）
function setTitleStatus(txt) { $('tErr').textContent = txt; $('tErr').classList.toggle('info', !!txt); }
// サーバーが入れてくれた：自分の場所が届いてからタイトルを消す
function finishEnter() {
  enterPending = false; titleEntering = 0;
  clearTimeout(enterSlowTimer); clearTimeout(enterFallback);
  hideTitle();
  updateScreens();
}
function hideTitle() {
  $('titleScreen').classList.add('hidden');
  document.body.classList.remove('titleOn');
  $('tErr').classList.remove('info');
  closeTitlePanels();
  for (const id of ['nameInput', 'roomInput']) $(id).blur();
}
function renderTitleName() {
  $('tName').textContent = S.name || '（未設定）';
  $('tNameBtn').textContent = S.name ? '名前を変える' : '名前を決める';
}
function closeTitlePanels() { $('codePanel').classList.add('hidden'); $('namePanel').classList.add('hidden'); }
function focusLater(id) { if (!isTouch) setTimeout(() => { try { $(id).focus(); } catch { /* */ } }, 50); }
function openCodePanel(code = '', err = '') {
  closeTitlePanels();
  $('tErr').textContent = '';
  $('codePanel').classList.remove('hidden');
  if (code) $('roomInput').value = code;
  $('codeHint').textContent = err || 'ホストの画面に表示された4けたの部屋番号を入力してください。';
  $('codeHint').classList.toggle('err', !!err);
  focusLater('roomInput');
}
// after：名前を決めたあとにすること（null なら名前を変えるだけ）
function openNamePanel(after) {
  titleAfterName = after;
  closeTitlePanels();
  $('namePanel').classList.remove('hidden');
  $('nameInput').value = S.name || '';
  $('nameHint').textContent = 'ほかのプレイヤーに見える名前です。';
  $('nameHint').classList.remove('err');
  $('nameGo').textContent = after ? '次へ' : '決定';
  focusLater('nameInput');
}
function nameDecide() {
  const n = $('nameInput').value.trim();
  if (!n) { $('nameHint').textContent = '名前を入力してください'; $('nameHint').classList.add('err'); return; }
  S.name = n.slice(0, 12); storeSet('hl_name', S.name);
  $('nameInput').blur();
  renderTitleName();
  const after = titleAfterName; titleAfterName = null;
  closeTitlePanels();
  if (after === 'create') startPlay(true);
  else if (after === 'code') codeJoin();
  else if (after === 'join') startPlay(false);
}
function nameBack() {
  $('nameInput').blur();
  const after = titleAfterName; titleAfterName = null;
  if (after === 'code') openCodePanel(); else closeTitlePanels();
}
// 「コードで参加」の参加ボタン
function codeJoin() {
  const code = $('roomInput').value.replace(/\D/g, '').slice(0, 4);
  if (code.length !== 4) { openCodePanel('', '部屋番号（4けたの数字）を入れてください'); return; }
  if (!S.name) { openNamePanel('code'); return; }
  startPlay(false, code);
}
// 部屋に入る（create＝新しい部屋を作る）。同じWi-Fiのときはそのまま参加
function startPlay(create, code = '') {
  if (!S.name) { openNamePanel(create ? 'create' : ROOMS ? 'code' : 'join'); return; }
  if (titleEntering && Date.now() - titleEntering < 8000) return;   // 入るところ（2回押しても1回だけ）
  initAudio();
  // 部屋に入れる（サーバーから自分の場所が届く）までタイトルを出したままにする（途中のロビーの絵を見せない）
  closeTitlePanels();
  titleEntering = Date.now();
  setTitleStatus('部屋に入っています…');
  clearTimeout(enterSlowTimer);
  enterSlowTimer = setTimeout(() => { if (titleEntering) setTitleStatus('サーバーに接続しています…（しばらく使われていないと、起きるまで1分ほどかかります）'); }, 2500);
  if (!ROOMS) {
    S.needPos = true;
    if (S.ws && S.ws.readyState === 1) send({ t: 'hello', token, name: S.name, w: storeGet(WALLET_KEY) || undefined });
    else { roomStop = false; connect(); }
    return;
  }
  creating = create; ROOM = create ? '' : code;
  // 前の部屋につながっていたら切ってから入り直す
  if (S.ws) { roomStop = true; try { S.ws.close(); } catch { /* */ } S.ws = null; S.connected = false; S.welcomed = false; }
  clearTimeout(reconnectTimer);
  connect();
}
$('tCode').addEventListener('click', () => { initAudio(); openCodePanel(); });
$('tCreate').addEventListener('click', () => { initAudio(); startPlay(true); });
$('tJoin').addEventListener('click', () => { initAudio(); startPlay(false); });
$('tHowto').addEventListener('click', () => { initAudio(); openHowto(); });
$('tOpt').addEventListener('click', () => { initAudio(); openOpt(); });
$('tNameBtn').addEventListener('click', () => openNamePanel(null));
$('codeGo').addEventListener('click', codeJoin);
$('codeBack').addEventListener('click', () => { $('roomInput').blur(); closeTitlePanels(); });
$('nameGo').addEventListener('click', nameDecide);
$('nameBack').addEventListener('click', nameBack);
$('roomInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') codeJoin(); });
$('roomInput').addEventListener('input', (e) => { e.target.value = e.target.value.replace(/\D/g, '').slice(0, 4); });
$('nameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') nameDecide(); });
// パネルの外（暗いところ）を押したら閉じる
for (const id of ['codePanel', 'namePanel']) $(id).addEventListener('click', (e) => { if (e.target === $(id)) (id === 'namePanel' ? nameBack : closeTitlePanels)(); });
// 部屋を出る（メニュー）→ タイトルへ
$('mLeave').addEventListener('click', () => {
  closeMenu(false);
  send({ t: 'leave' });   // 自分で出た（だれもいなくなったら、サーバーはすぐ部屋を消す）
  roomStop = true; ROOM = ''; roomStore.set(''); playStore.set(false); creating = false;
  try { history.replaceState(null, '', location.pathname); } catch { /* */ }
  if (S.ws) { try { S.ws.close(); } catch { /* */ } S.ws = null; }
  S.connected = false; S.welcomed = false; S.host = false;
  $('roomInput').value = '';
  updateScreens();
  showTitle();
});

// 部屋番号・QRの表示は閉じられる（メニューの「部屋番号・招待」でまた出せる）
function setQrClosed(v) { qrClosed = v; try { sessionStorage.setItem('liar_qr_closed', v ? '1' : ''); } catch { /* */ } updateScreens(); }
$('qrClose').addEventListener('click', () => setQrClosed(true));
$('mInvite').addEventListener('click', () => { closeMenu(false); $('qrBox').classList.remove('min'); $('qrMin').textContent = '－'; setQrClosed(false); });
$('qrMin').addEventListener('click', () => {
  const el = $('qrBox'); el.classList.toggle('min');
  $('qrMin').textContent = el.classList.contains('min') ? '＋' : '－';
});
function updateScreens() {
  const ph = S.phase;
  $('lobby').classList.add('hidden');   // ロビーの状況は部屋の電光掲示板に出す
  $('readyBar').classList.toggle('hidden', ph !== 'lobby' || !S.welcomed);
  $('chatBtn').classList.toggle('hidden', ph !== 'lobby' || !S.welcomed);
  $('chatLog').classList.toggle('hidden', ph !== 'lobby' || !S.welcomed);
  if (ph !== 'lobby') closeChat();
  if (ph !== 'lobby' && settingsOpen()) closeSettings();
  const qrOk = !OFFLINE && (S.host || ROOMS) && S.welcomed && ph === 'lobby';
  $('qrBox').classList.toggle('hidden', !qrOk || qrClosed);
  $('mInvite').classList.toggle('hidden', !qrOk || !qrClosed);
  $('mLeave').classList.toggle('hidden', !ROOMS || !S.welcomed);
  $('mQuit').classList.toggle('hidden', !(S.inGame && (ph === 'prep' || ph === 'countdown' || ph === 'game')));
  $('mQuit').textContent = S.practice ? '練習をやめる' : '試合から抜ける';
  const modeName = S.practice ? '練習モード' : 'スタンダード';
  for (const el of document.querySelectorAll('#loadScreen .lsMode, .pModeBanner b')) el.textContent = modeName;
  for (const el of document.querySelectorAll('#tlInfo .modeTag')) el.textContent = 'モード・' + modeName;
  $('dbgBox').classList.toggle('hidden', !(OFFLINE && ph === 'game' && S.inGame && S.alive));
  $('dbgHz').classList.toggle('hidden', S.role !== 'hazmat');
  $('dbgW').classList.toggle('hidden', S.role !== 'watcher');
  if (S.sym) $('dbgSym').value = S.sym;
  $('hud').classList.toggle('hidden', !S.welcomed);
  const showPrep = ph === 'prep' && S.inGame && now() >= (S.loadUntil || 0);
  if (ph !== 'prep') { $('loadScreen').classList.add('hidden'); clearTimeout(S.loadTimer); S.loadUntil = 0; }
  $('prepScreen').classList.toggle('hidden', !showPrep);
  if (showPrep) renderPrep();
  $('resultScreen').classList.toggle('hidden', ph !== 'result' || finaleActive());
  if (ph === 'result') renderResult();
  if (ph === 'prep' && !S.inGame && !S.quit) bigText('試合の準備中です。次の試合から参加できます', 4000);

  S.prevGame = ph === 'game';
  renderHelp();
}

function renderHelp() {
  $('help').textContent = '';   // キーの説明は右下の表示にまとめた
  if (true) return;
  let s = 'WASD 移動 ／ マウス 視点（クリックで固定・Escで解除） ／ Shift ダッシュ ／ Space ジャンプ ／ R 敬礼 ／ F 行動（PCでゲーム設定）';
  if (S.phase === 'game' && S.role === 'hazmat') s = 'WASD 移動 ／ Shift ダッシュ ／ Space ジャンプ ／ R 敬礼 ／ Q 発散 ／ E 我慢 ／ F 行動（座る・自販機）';
  if (S.phase === 'game' && S.role === 'watcher') s = 'WASD 移動 ／ Shift ダッシュ ／ Space ジャンプ ／ クリック 射撃 ／ F 点呼';
  $('help').textContent = s;
}

function updateHud(specTarget) {
  const t = now();
  if (CHAT_LOG.length && t - chatLogAt > 1000) renderChatLog();
  buildTouchButtons();
  const act = actionInfo();
  const ab = $('tbAct');
  if (ab) {
    const lab = ab.querySelector('small');
    if (lab) { const want = act ? act.label : '行動'; if (lab.textContent !== want) lab.textContent = want; }
    ab.classList.toggle('avail', !!act && !act.off);
    ab.classList.toggle('gone', !act || !!act.off);   // できるときだけ出す
  }
  const ph = S.phase;
  const me = S.me || {};
  const playing = ph === 'game' && S.inGame && S.alive;
  const intro = ph === 'countdown';
  // 時計
  let clock = '';
  if (ph === 'game') { const sec = Math.max(0, Math.ceil((me.tl ?? 0) / 1000)); clock = `${String(Math.floor(sec / 60)).padStart(2, '0')}<i>:</i>${String(sec % 60).padStart(2, '0')}`; }
  if ($('clock').innerHTML !== clock) $('clock').innerHTML = clock;
  $('clockBox').classList.toggle('empty', !clock || intro);
  $('clockBox').classList.toggle('fr', !!(ph === 'game' && me.fr));
  $('frenzy').classList.toggle('hidden', !(ph === 'game' && me.fr));
  $('vignette').style.opacity = ph === 'game' && me.fr ? 1 : 0;
  // 暴発ゲージが100%に近いほど、画面の縁をうっすら赤く（50%から出はじめる。暴発したら消える）
  {
    const on = playing && S.role === 'hazmat' && !!S.sym && !(me.burst > 0) && t >= L.burstUntil;
    const k = on ? Math.max(0, Math.min(1, ((me.g || 0) - 50) / 50)) : 0;
    const de = $('dangerEdge');
    const op = (Math.pow(k, 1.6)).toFixed(3);
    if (de.style.opacity !== op) de.style.opacity = op;
    de.classList.toggle('beat', on && (me.g || 0) >= 88);
  }
  // 左上：モード・残りの保菌者・自分
  const showTl = (ph === 'game' || ph === 'countdown') && S.inGame && !intro;
  $('tlInfo').classList.toggle('hidden', !showTl);
  if (showTl && me.hz) {
    $('hzLeft').textContent = String(me.hz[0]).padStart(2, '0');
    $('hzAll').textContent = ' / ' + String(me.hz[1]).padStart(2, '0');
    $('meName').textContent = S.name;
    $('meRole').textContent = S.role === 'watcher' ? '監視員' : '保菌者';
  }
  // ゲージの四角は、スマホもPCも画面の下の真ん中（index.html の #status）
  // カウントダウンの数字は frame() の drawCountdown()（毎フレーム・音と同じ時計）
  // 左下の症状パネル
  const st = $('status');
  st.classList.toggle('hidden', !((playing || (ph === 'countdown' && S.inGame)) && !intro));
  const kb = (k) => `<span class="kk">${k}</span>`;
  if (S.role === 'hazmat' && S.sym && (playing || ph === 'countdown')) {
    const g = me.g || 0;
    const S2 = SYMPTOMS[S.sym];
    const n = Math.round(g / 5);
    const danger = g >= 70, unstable = g >= 30;
    let segs = '';
    for (let i = 0; i < 20; i++) segs += `<i class="${i < n ? 'on' : ''}"></i>`;
    const state = me.burst > 0 ? '暴発中' : danger ? '危険' : unstable ? '不安定' : '安定';
    const extra = [];
    if ((me.mul || 1) > 1.05) extra.push(`<span class="st danger">上昇×${me.mul}</span>`);
    if (me.end > 0) extra.push(`<span class="st ok">我慢中 ${Math.ceil(me.end / 1000)}</span>`);
    if (me.drk > 0) extra.push(`<span class="st ok">ドリンク ${Math.ceil(me.drk / 1000)}</span>`);
    const plus = '<span class="arr" style="margin:0 2px">＋</span>';
    const hints = isTouch ? '' : S2.ctrl === 'level'
      ? `${kb('Q')}<span class="arr">▶</span>${plus}${kb('左')}<span class="arr">▶▶</span>` + (S2.lv.length > 2 ? `${plus}${kb('右')}<span class="arr">▶▶▶</span>` : '')
      : S2.ctrl === 'tap' ? `${kb('Q')}<span class="arr">${S2.act}</span>` : `${kb('Q')}<span class="arr">長押し</span>`;
    st.classList.remove('w');
    // 症状・%・ゲージの3つだけ
    st.innerHTML = `<div class="symRow"><span class="sym">${S2.name}</span><span class="pct${danger ? ' danger' : ''}">${Math.floor(g)}%</span></div>` +
      `<div class="segs${danger ? ' danger' : ''}${g >= 85 ? ' hot' : ''}">${segs}</div>` +
      // ゲージの下の端：ダッシュのスタミナ（細い線）
      `<div class="stam${L.tired ? ' tired' : ''}"><i style="width:${(L.stam * 100).toFixed(1)}%"></i></div>`;
    updateDashBtn();
    // 発散ボタン：押している間は白く光らせ、待ち時間（おなら・げっぷ・くしゃみ）は秒数を重ねる
    const relCd = me.relCd > 0 && !!S2.cd && !S2.rapid, off = relCd || me.burst > 0;
    const rel = $('tbRel');
    if (rel) {
      rel.classList.toggle('cd', off);
      rel.classList.toggle('on', L.relHold || t < L.relAnimUntil);
      setNum(rel, relCd ? Math.ceil(me.relCd / 1000) : '');
      const lab = rel.querySelector('small');
      const want = S2.ctrl === 'level' ? S2.lv[L.relHold ? L.relLv : L.selLv % S2.lv.length] : S2.act;
      if (lab && lab.textContent !== want) lab.textContent = want;
    }
    const lvb = $('tbLv'); if (lvb) lvb.classList.toggle('cd', L.relHold);   // 発散中は段階を変えられない
    const en = $('tbEnd');
    if (en) {
      en.classList.toggle('cd', me.endCd > 0 && !(me.end > 0));
      en.classList.toggle('on', me.end > 0);
      setNum(en, me.end > 0 ? Math.ceil(me.end / 1000) : me.endCd > 0 ? Math.ceil(me.endCd / 1000) : '');
    }
    const kk = $('tbKick'); if (kk) kk.classList.toggle('cd', (me.kcd || 0) > 0);
  } else if (S.role === 'watcher' && (playing || ph === 'countdown')) {
    const b = me.b ?? 3;
    if (playing && S.lastBullets != null && b > S.lastBullets) play('reload', undefined, undefined, { vol: 0.8 });
    S.lastBullets = b;
    let cells = '';
    const bm = me.bm || RULES.bulletsMax;
    for (let i = 0; i < bm; i++) cells += `<i class="${i < b ? '' : 'e'}"></i>`;
    st.classList.add('w');
    // 弾薬カウンター（OUTLIER の画面のように）：白い弾に赤い先が並ぶ。下の端：次の1発までの回復（細い線）。点呼の残りはボタン・キーの所に出す
    st.innerHTML = `<div class="amHd">弾薬カウンター</div><div class="amRow">${cells}</div>` +
      `<div class="stam rg"><i style="width:${b < bm ? ((me.rg || 0) * 100).toFixed(1) : 100}%"></i></div>`;
    const rb = $('tbRoll'); if (rb) { rb.classList.toggle('cd', me.rcd > 0); setNum(rb, me.rcd > 0 ? Math.ceil(me.rcd / 1000) : ''); }
    const sb = $('tbShoot'); if (sb) sb.classList.toggle('cd', b <= 0);
  }
  $('cross').classList.toggle('hidden', !(playing && S.role === 'watcher' && fpMode()));   // カウントダウンの1周の間は出さない
  // 下の中央：今できること（PC）
  let pr = '';
  const P = (k, label, on, off) => `<div class="pr${on ? ' on' : ''}${off ? ' off' : ''}">${kb(k)}<span>${label}</span></div>`;
  if (playing && S.role === 'hazmat' && !intro) {
    const S2 = SYMPTOMS[S.sym];
    if (S2) {
      const relCd = !!S2.cd && !S2.rapid && me.relCd > 0, off = me.burst > 0 || relCd;
      const busy = L.relHold || t < L.relAnimUntil, curLv = L.relHold ? L.relLv : L.relAnimLv;
      const cdKey = relCd ? String(Math.ceil(me.relCd / 1000)) : 'Q';   // 待ち時間はキーの所に秒数を出す
      if (S2.ctrl === 'level') {
        const keysL = ['Q', 'Q＋左', 'Q＋右'];
        S2.lv.forEach((name, i) => { pr += P(keysL[i], name, busy && curLv === i, off); });
      } else if (S2.rapid) pr += P('Q', `連打で${S2.act}`, busy, off);
      else if (S2.ctrl === 'tap') pr += P(cdKey, S2.act, busy, off);
      else if (S.sym === 'fart') pr += P(cdKey, '長押しで長く出す', busy, off);
      else pr += P('Q', S.sym === 'moonwalk' ? '長押し＋移動で後ろ歩き' : `長押しで${S2.act}`, busy, off);
    }
    pr += P(me.endCd > 0 && !(me.end > 0) ? String(Math.ceil(me.endCd / 1000)) : 'R', me.end > 0 ? `我慢中 ${Math.ceil(me.end / 1000)}` : '長押しで我慢', me.end > 0, me.endCd > 0 && !(me.end > 0));
    if (act) pr += P('E', act.label, false, act.off);
  } else if (playing && S.role === 'watcher' && !intro) {
    pr += P('F', me.rcd > 0 ? `点呼 ${Math.ceil(me.rcd / 1000)}` : '点呼', false, me.rcd > 0);
  } else if (ph === 'lobby' && act) pr += P('E', act.label, false, act.off);
  $('prompts').innerHTML = pr;
  // 右下：キーの説明（PC）
  let kh = '';
  const K = (k, label, off) => `<div class="kh2${off ? ' off' : ''}">${kb(k)}<span>${label}</span></div>`;
  if (ph === 'lobby' || (ph === 'game' && S.inGame && S.alive && !intro)) {
    if (S.role === 'watcher' && ph === 'game') kh = K('F', '点呼') + K('左クリック', '射撃') + K('Esc', 'メニュー');
    else kh = K('F', '敬礼') + K('E', '行動', !act) + K('左クリック', 'キック') + K('Esc', 'メニュー');
  }
  $('keyhints').innerHTML = kh;
  const touchUi = isTouch && (ph === 'lobby' || ph === 'game');
  $('menuBtn').classList.toggle('hidden', !touchUi);
  $('recBtn').classList.add('hidden');   // 記録はロビーのタブレットから
  // 観戦
  const spec = (ph === 'game' || ph === 'countdown') && (!S.inGame || !S.alive);
  $('specBar').classList.toggle('hidden', !spec);
  if (spec) {
    const label = specTarget ? `観戦中：${specTarget.name}（${specTarget.role === 'watcher' ? '監視員' : '保菌者'}）` : '観戦中';
    $('specName').textContent = (!S.inGame ? '試合中・次から参加 ／ ' : '') + label;
  }
  // 準備画面のタイマー
  if (ph === 'prep' && S.inGame) {
    const left = Math.max(0, (S.phaseEndsAt - t) / 1000);
    $('prepTimer').textContent = String(Math.ceil(left));
    $('prepTimer').classList.toggle('low', left <= 5);
    $('prepBar').style.width = `${Math.min(100, (left / RULES.prepTime) * 100)}%`;
    renderReels();
  }
}
$('specPrev').addEventListener('click', () => { S.specIdx--; });
$('specNext').addEventListener('click', () => { S.specIdx++; });

// ---- テスト用（オフラインのみ） ----
$('setBotsRow').classList.toggle('hidden', !OFFLINE);
$('dbgSym').innerHTML = Object.entries(SYMPTOMS).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
$('dbgToggle').addEventListener('click', () => $('dbgPanel').classList.toggle('hidden'));
$('dbgBurst').addEventListener('click', () => send({ t: 'dbg', k: 'burst' }));
$('dbgGauge').addEventListener('click', () => send({ t: 'dbg', k: 'gauge', v: 30 }));
$('dbgSym').addEventListener('change', () => { send({ t: 'dbg', k: 'sym', sym: $('dbgSym').value }); $('dbgSym').blur(); });
$('dbgReload').addEventListener('click', () => send({ t: 'dbg', k: 'reload' }));
$('dbgGod').addEventListener('change', () => { send({ t: 'dbg', k: 'god', v: $('dbgGod').checked }); $('dbgGod').blur(); });
if (OFFLINE) document.title = 'LIAR オフライン確認版';

// ---- ロビー ----
$('lobbyMin').addEventListener('click', () => {
  const el = $('lobby');
  el.classList.toggle('min');
  $('lobbyMin').textContent = el.classList.contains('min') ? '＋' : '－';
});
const toggleReady = () => { S.ready = !S.ready; send({ t: 'ready', v: S.ready }); renderLobby(); };
const toggleWatcher = () => { S.wantWatcher = !S.wantWatcher; send({ t: 'wantWatcher', v: S.wantWatcher }); renderLobby(); };
$('btnReady').addEventListener('click', toggleReady);
$('btnWatcher').addEventListener('click', toggleWatcher);
$('barReady').addEventListener('click', toggleReady);
$('barWatcher').addEventListener('click', toggleWatcher);
// ---- ロビーのPC：マッチ設定 ----
// 変えた内容は下書き（setDraft）に入れておき、「OK」（または準備完了・練習開始）で決定。「閉じる」なら取り消し
let setDraft = null;
const SET_LIMIT = { time: [60, 600, 30], npc: [NPC_MIN, NPC_MAX, 5], watchers: [1, 4, 1], bots: [1, MAX_PLAYERS - 1, 1], bullets: [1, 6, 1], regen: [10, 60, 1] };
// 弾が1発回復するまでの秒数は、この中から選ぶ（はじめは23秒）
const REGEN_STEPS = [10, 15, 20, 23, 30, 40, 50, 60];
const fmtMin = (sec) => `${Math.floor(sec / 60)}分${sec % 60 ? '30秒' : ''}`;
const mapName = (id) => (MAP_LIST.find((m) => m.id === id) || MAP_LIST[0]).name;
function settingsOpen() { return !$('settingsModal').classList.contains('hidden'); }
function closeSettings() { $('settingsModal').classList.add('hidden'); setDraft = null; }
function draftChanged() {
  const s = S.lobby && S.lobby.settings;
  return !!(s && setDraft && ['preset', 'time', 'npc', 'watchers', 'bots', 'map', 'bullets', 'regen', 'mute'].some((k) => (setDraft[k] ?? 0) !== (s[k] ?? 0)));
}
function applyDraft() {
  if (!S.host || !setDraft || !draftChanged()) return;
  send({ t: 'settings', preset: setDraft.preset, time: setDraft.time, npc: setDraft.npc, watchers: setDraft.watchers, bots: setDraft.bots, map: setDraft.map, bullets: setDraft.bullets, regen: setDraft.regen, mute: !!setDraft.mute });
}
function renderSettings() {
  const lb = S.lobby;
  if (!lb || !settingsOpen()) return;
  if (!setDraft || !S.host) setDraft = { ...lb.settings };
  const d = setDraft, host = S.host;
  for (const b of $('setPresetTabs').children) { b.classList.toggle('on', b.dataset.v === d.preset); b.disabled = !host; }
  $('setTimeV').textContent = fmtMin(d.time);
  $('setNpcV').textContent = `${d.npc}体`;
  $('setWatchersV').textContent = `${d.watchers}人`;
  $('setBotsV').textContent = `${d.bots || 2}体`;
  $('setMapV').textContent = mapName(d.map);
  $('setMuteV').textContent = d.mute ? 'オン' : 'オフ';
  $('setMuteV').classList.toggle('on', !!d.mute);
  $('setBulletsV').textContent = `${d.bullets ?? RULES.bulletsMax}発`;
  $('setRegenV').textContent = `${d.regen ?? RULES.bulletRegen}秒で1発`;
  for (const el of document.querySelectorAll('#setPanel .stp')) {
    const k = el.dataset.k;
    if (k === 'map' || k === 'mute') { el.children[0].disabled = el.children[2].disabled = !host; continue; }
    const [lo, hi] = SET_LIMIT[k], v = d[k] ?? (k === 'bullets' ? RULES.bulletsMax : k === 'regen' ? RULES.bulletRegen : lo);
    el.children[0].disabled = !host || v <= lo;
    el.children[2].disabled = !host || v >= hi;
  }
  const act = lb.players.filter((p) => p.conn);
  const me = lb.players.find((p) => p.pid === S.pid) || null;
  const solo = !OFFLINE && act.length === 1;
  $('setMode').textContent = OFFLINE ? 'ボット対戦' : solo ? 'ソロ練習' : 'スタンダード';
  $('setPlayersV').textContent = `${act.length} / ${MAX_PLAYERS}人（準備OK ${act.filter((p) => p.ready).length}人）`;
  $('setCodeBox').classList.toggle('hidden', !ROOMS || ROOM.length !== 4);
  $('setCodeV').textContent = ROOM;
  $('setNote').textContent = host ? (OFFLINE ? '' : '変えたら「OK」で決定。「閉じる」で取り消し') : '設定を変えられるのはホストだけです';
  const meReady = me ? me.ready : S.ready, meWW = me ? me.ww : S.wantWatcher;
  $('setWatch').textContent = solo ? `${meWW ? '監視員' : '保菌者'}で練習 ⇄` : `監視員を希望：${meWW ? 'する' : 'しない'}`;
  $('setReady').textContent = meReady ? '準備OK（取り消す）' : solo ? '練習開始' : '準備完了';
  $('setReady').classList.toggle('done', meReady);
  $('setOk').classList.toggle('hidden', !host);
  $('setClose').textContent = host && draftChanged() ? '取り消す' : '閉じる';
}
$('setPresetTabs').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !S.host || !setDraft) return;
  setDraft.preset = b.dataset.v;
  if (PRESETS[b.dataset.v]) { setDraft.time = PRESETS[b.dataset.v].time; setDraft.npc = PRESETS[b.dataset.v].npc; }
  renderSettings();
});
for (const el of document.querySelectorAll('#setPanel .stp')) el.addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b || !S.host || !setDraft) return;
  const k = el.dataset.k;
  if (k === 'map') {
    // マップは順番にまわる（施設 → LIAR HOME → 施設…）
    const i = Math.max(0, MAP_LIST.findIndex((m) => m.id === setDraft.map));
    setDraft.map = MAP_LIST[(i + +b.dataset.d + MAP_LIST.length) % MAP_LIST.length].id;
    renderSettings();
    return;
  }
  if (k === 'mute') { setDraft.mute = !setDraft.mute; renderSettings(); return; }   // ミュートモード：オン・オフを切りかえる
  if (k === 'regen') {
    // 回復の秒数は決まった段階で動く（10・15・20・23・30・40・50・60秒）
    const cur = setDraft.regen ?? RULES.bulletRegen;
    let i = REGEN_STEPS.findIndex((v) => v >= cur); if (i < 0) i = REGEN_STEPS.length - 1;
    if (REGEN_STEPS[i] !== cur && +b.dataset.d < 0) i++;
    setDraft.regen = REGEN_STEPS[Math.max(0, Math.min(REGEN_STEPS.length - 1, i + +b.dataset.d))];
    renderSettings();
    return;
  }
  const [lo, hi, st] = SET_LIMIT[k];
  setDraft[k] = Math.max(lo, Math.min(hi, (setDraft[k] ?? (k === 'bullets' ? RULES.bulletsMax : lo)) + st * +b.dataset.d));
  if (k === 'time' || k === 'npc') setDraft.preset = 'custom';   // 時間やNPCの数を変えたら、自動で「カスタム」
  renderSettings();
});
$('setOk').addEventListener('click', () => { applyDraft(); closeSettings(); });
$('setClose').addEventListener('click', closeSettings);
$('settingsModal').addEventListener('click', (e) => { if (e.target === $('settingsModal')) closeSettings(); });
$('setReady').addEventListener('click', () => { const goReady = !S.ready; applyDraft(); toggleReady(); if (goReady) closeSettings(); });
$('setWatch').addEventListener('click', toggleWatcher);
$('setCopy').addEventListener('click', async () => {
  const link = `${location.origin}/?room=${ROOM}`;
  let ok = false;
  try { await navigator.clipboard.writeText(link); ok = true; } catch { /* */ }
  if (!ok) {
    try { const ta = document.createElement('textarea'); ta.value = link; document.body.appendChild(ta); ta.select(); ok = document.execCommand('copy'); ta.remove(); } catch { /* */ }
  }
  $('setCopy').textContent = ok ? 'コピーしました' : 'コピーできません';
  setTimeout(() => { $('setCopy').textContent = 'コピー'; }, 1600);
});

let monitorKey = '';
function renderLobby() {
  const lb = S.lobby;
  if (!lb) return;
  const mk = JSON.stringify([lb.players.map((p) => [p.name, p.ready, p.ww, p.conn]), lb.settings]);
  if (mk !== monitorKey) { monitorKey = mk; updateMonitor(); }
  const me = lb.players.find((p) => p.pid === S.pid) || null;
  const meReady = me ? me.ready : S.ready;
  S.ready = meReady;
  const meWW = me ? me.ww : S.wantWatcher;
  S.wantWatcher = meWW;
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  $('plist').innerHTML = lb.players.map((p) => {
    const tags = [];
    if (p.host && !OFFLINE) tags.push('<span class="tag">ホスト</span>');
    if (p.bot) tags.push('<span class="tag">ボット</span>');
    if (!p.conn) tags.push('<span class="tag off">切断中</span>');
    else if (lb.phase !== 'lobby') tags.push(p.inGame ? '<span class="tag">試合中</span>' : '<span class="tag">待機</span>');
    else {
      if (p.ww) tags.push('<span class="tag w">監視員希望</span>');
      tags.push(p.ready ? '<span class="tag ok">準備OK</span>' : '<span class="tag">準備中</span>');
    }
    return `<li><span class="n">${esc(p.name)}</span>${tags.join('')}</li>`;
  }).join('');
  $('btnReady').textContent = meReady ? '準備完了を取り消す' : '準備完了';
  $('btnReady').className = meReady ? '' : 'primary';
  const soloN = lb.players.filter((p) => p.conn).length;
  $('barReady').textContent = (meReady ? '準備OK（取り消す）' : !OFFLINE && soloN === 1 ? '準備完了（1人で練習）' : '準備完了') + (isTouch ? '' : '　[Enter]');
  $('barReady').className = meReady ? 'done' : 'primary';
  $('barWatcher').textContent = (meWW ? '監視員希望：する' : '監視員希望：しない') + (isTouch ? '' : '　[V]');
  $('barWatcher').classList.toggle('on', meWW);
  $('btnWatcher').textContent = meWW ? '監視員を希望：する' : '監視員を希望：しない';
  $('btnWatcher').classList.toggle('on', meWW);
  const act = lb.players.filter((p) => p.conn);
  const readyN = act.filter((p) => p.ready).length;
  $('lobbyHint').textContent = OFFLINE
    ? 'はじめての人は、部屋の奥の本の前で「行動」→ 遊び方。ボットと遊べます。ゲーム設定は奥のPCの前で「行動」。監視員をやるなら「監視員を希望：する」にしてから準備完了'
    : (act.length < 2
      ? `2人以上で始められます（${MAX_PLAYERS}人まで）。QRコードからほかの人を招待してください`
      : `全員が準備完了になると始まります（${readyN} / ${act.length}人・${MAX_PLAYERS}人まで）`) + (S.host ? '。ゲーム設定は部屋の奥のPCの前で「行動」' : '') + '。はじめての人は奥の本の前で「行動」→ 遊び方';
  const s = lb.settings;
  const pl = { easy: 'イージー', normal: 'ノーマル', hard: 'ハード', custom: 'カスタム' }[s.preset];
  $('setSummary').textContent = `設定：${mapName(s.map)} ・ ${pl} ・ ${fmtMin(s.time)} ・ NPC ${s.npc}体 ・ 監視員 ${s.watchers}人（弾 ${s.bullets ?? RULES.bulletsMax}発・${s.regen ?? RULES.bulletRegen}秒で1発）`;
  renderSettings();
  updateScreens();
}

let qrLoaded = false;
async function updateLobbyHost() {
  if (ROOMS) {
    // 部屋モード：部屋番号と招待リンク（だれでも招待できる）
    if (qrLoaded || ROOM.length !== 4) return;
    const link = `${location.origin}/?room=${ROOM}`;
    $('qrTitle').textContent = '部屋番号';
    $('roomCode').textContent = ROOM; $('roomCode').classList.remove('hidden');
    $('qrImg').src = `/qr.svg?room=${ROOM}&t=${Date.now()}`;
    $('qrUrl').textContent = link;
    $('qrSelect').classList.add('hidden');
    $('qrNote').textContent = 'この番号を入れるか、QRを読むと入れます（どこのネットからでもOK）';
    // スマホはボタンにかからないよう、番号だけの小さな表示から始める（＋で広げる）
    if (isTouch && !$('qrBox').classList.contains('min')) { $('qrBox').classList.add('min'); $('qrMin').textContent = '＋'; }
    qrLoaded = true;
    return;
  }
  if (OFFLINE || !S.host || qrLoaded) return;
  try {
    const info = await (await fetch('/info', { cache: 'no-store' })).json();
    const addrs = info.addresses || [];
    const sel = $('qrSelect');
    const setIp = (ip) => {
      $('qrImg').src = `/qr.svg?ip=${encodeURIComponent(ip)}&t=${Date.now()}`;
      $('qrUrl').textContent = `http://${ip}:${info.port}/`;
    };
    if (!addrs.length) { $('qrUrl').textContent = 'Wi-Fi（LAN）が見つかりません'; return; }
    sel.innerHTML = addrs.map((a) => `<option value="${a.address}">${a.address}（${a.name}）</option>`).join('');
    sel.classList.toggle('hidden', addrs.length < 2);
    sel.onchange = () => setIp(sel.value);
    setIp(addrs[0].address);
    qrLoaded = true;
  } catch { /* ignore */ }
}

// ---- 準備 ----
function renderPrep() {
  const p = S.prep;
  if (!p) return;
  const isW = p.role === 'watcher';
  $('prepScreen').classList.toggle('watch', isW);
  $('prepTitle').textContent = isW ? 'スポーン地点を選択' : '症状を選択';
  $('watchBox').classList.toggle('hidden', !isW);
  $('piRole').innerHTML = isW ? '<span style="color:#ff6b5e">監視員</span>' : '<span style="color:#e0b45a">保菌者</span>';
  const inf = p.info || {};
  $('piPlayers').textContent = inf.players ? `${inf.players}人（監視員 ${inf.watchers}人）` : '-';
  $('piNpc').textContent = inf.npc ?? '-';
  $('piTime').textContent = inf.time ? fmtTime(inf.time * 1000) : '-';
  $('piMuteRow').classList.toggle('hidden', !S.muteMatch);
  const key = (p.choices || []).join(',');
  if (!isW && key && key !== S.prepKey) {
    S.prepKey = key; S.reelUntil = now() + 1400;
    // カードの絵（全症状ぶん作っておくと、回っている間も絵が変わる）
    (async () => { for (const k of Object.keys(SYMPTOMS)) await symptomPortrait(k, SYMINFO[k], 'color'); renderReels(true); })();
  }
  renderReels(true);
  renderMiniMap();
}
function renderReels(force = false) {
  const p = S.prep;
  if (!p || p.role !== 'hazmat' || !p.choices) return;
  const t = now();
  const spinning = t < S.reelUntil;
  if (!spinning && !force && S.reelDone) return;
  S.reelDone = !spinning;
  const keysAll = Object.keys(SYMPTOMS);
  p.choices.forEach((sym, i) => {
    const el = $('reel' + i);
    el.classList.toggle('spin', spinning);
    el.classList.toggle('sel', !spinning && p.sym === sym);
    const show = spinning ? keysAll[Math.floor(t / 90 + i * 3) % keysAll.length] : sym;
    el.querySelector('.nm').textContent = SYMPTOMS[show].name;
    symptomPortrait(show, SYMINFO[show], 'color').then((url) => { if (url) el.querySelector('.img').style.backgroundImage = `url(${url})`; });
    el.onclick = () => { if (now() < S.reelUntil) return; play('select'); send({ t: 'pickSym', sym }); };
    const q = el.querySelector('.q');   // 記録はロビーのタブレットからだけ見られる
    if (q) q.remove();
  });
}
function renderMiniMap() {
  const p = S.prep;
  const svg = $('miniMap');
  let h = '';
  for (const b of BLOCKS) {
    const sel = p && p.block === b.id;
    const st = `fill="${sel ? 'rgba(111,214,208,0.22)' : 'rgba(255,255,255,0.035)'}" stroke="${sel ? '#6fd6d0' : 'rgba(255,255,255,0.18)'}" stroke-width="${sel ? 0.3 : 0.15}" data-b="${b.id}" style="cursor:pointer"`;
    // 草原のエリアは四角でない（多角形）
    if (b.poly) h += `<polygon points="${b.poly.map(([x, z]) => x.toFixed(2) + ',' + z.toFixed(2)).join(' ')}" ${st}/>`;
    else h += `<rect x="${b.x0 + 0.25}" y="${b.z0 + 0.25}" width="${b.x1 - b.x0 - 0.5}" height="${b.z1 - b.z0 - 0.5}" ${st}/>`;
  }
  // 草原：丘と道
  if (DECOR && DECOR.mounds) for (const m of DECOR.mounds) h += `<ellipse cx="${m.x}" cy="${m.z}" rx="${m.rx * 0.8}" ry="${m.rz * 0.8}" fill="rgba(140,200,120,0.12)" pointer-events="none"/>`;
  if (DECOR && DECOR.roads) for (const r of DECOR.roads) h += `<polyline points="${r.pts.map(([x, z]) => x + ',' + z).join(' ')}" fill="none" stroke="rgba(255,255,255,${r.kind === 'asphalt' ? 0.13 : 0.07})" stroke-width="${r.w}" stroke-linejoin="round" pointer-events="none"/>`;
  for (const b of BOXES) {
    const fill = b.kind === 'zwall' || b.kind === 'iwall' || b.kind === 'hwall' || b.kind === 'tower' ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.16)';
    if (b.round) { h += `<circle cx="${b.x}" cy="${b.z}" r="${b.w / 2}" fill="${fill}" pointer-events="none"/>`; continue; }
    const tf = b.rot ? ` transform="rotate(${(-b.rot * 180) / Math.PI} ${b.x} ${b.z})"` : '';
    h += `<rect x="${b.x - b.w / 2}" y="${b.z - b.d / 2}" width="${b.w}" height="${b.d}" fill="${fill}"${tf} pointer-events="none"/>`;
  }
  if (DECOR && DECOR.path && DECOR.path.length) h += `<polyline points="${DECOR.path.map(([x, z]) => x + ',' + z).join(' ')}" fill="none" stroke="rgba(255,210,31,0.35)" stroke-width="1.2" stroke-linejoin="round" pointer-events="none"/>`;
  h += `<rect x="${-HALF_W}" y="${-HALF_D}" width="${MAP_W}" height="${MAP_D}" fill="none" stroke="rgba(255,255,255,0.6)" stroke-width="0.3" pointer-events="none"/>`;
  for (const b of BLOCKS) {
    const sel = p && p.block === b.id;
    const cx = b.lx !== undefined ? b.lx : (b.x0 + b.x1) / 2, cz = b.lz !== undefined ? b.lz : (b.z0 + b.z1) / 2;
    h += `<text x="${cx}" y="${cz + 0.2}" font-size="2.4" text-anchor="middle" fill="${sel ? '#fff' : 'rgba(255,255,255,0.78)'}" font-weight="900" pointer-events="none">${b.name}</text>`;
    h += `<text x="${cx}" y="${cz + 2.4}" font-size="1.3" text-anchor="middle" fill="rgba(255,255,255,0.45)" font-weight="700" letter-spacing="0.2" pointer-events="none">${b.en}</text>`;
    if (sel) h += `<text x="${cx}" y="${cz - 3}" font-size="1.6" text-anchor="middle" fill="#6fd6d0" font-weight="900" pointer-events="none">▼ ここから</text>`;
  }
  svg.innerHTML = h;
  svg.querySelectorAll('[data-b]').forEach((r) => { r.addEventListener('click', () => { play('select'); send({ t: 'pickBlock', block: r.dataset.b }); }); });
  const sel = p && BLOCKS.find((b) => b.id === p.block);
  $('prepNote').textContent = (sel ? `${sel.name}を選択中。` : '') + '時間切れになると自動で決まります';
}

// ---- 症状記録 ----
let recSym = null;
function openRecord(sym) {
  recSym = sym || S.sym || recSym || Object.keys(SYMPTOMS)[0];
  $('recScreen').classList.remove('hidden');
  if (document.pointerLockElement) { suppressMenu = true; try { document.exitPointerLock(); } catch { /* */ } }
  const keys = Object.keys(SYMPTOMS);
  $('recList').innerHTML = keys.map((k, i) => `<li data-k="${k}"><span class="n">${i + 1}</span><img alt=""><span>${SYMPTOMS[k].name}</span></li>`).join('');
  $('recList').querySelectorAll('li').forEach((li) => {
    li.onclick = () => showRecord(li.dataset.k);
    symptomPortrait(li.dataset.k, SYMINFO[li.dataset.k], 'green').then((u) => { li.querySelector('img').src = u; });
  });
  showRecord(recSym);
}
function showRecord(sym) {
  recSym = sym;
  const keys = Object.keys(SYMPTOMS), info = SYMINFO[sym];
  $('recPage').textContent = `${keys.indexOf(sym) + 1} / ${keys.length}`;
  $('recName').textContent = SYMPTOMS[sym].name;
  $('recTag').textContent = info.tag;
  $('recCtl').textContent = ctrlText(SYMPTOMS[sym]);
  const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  $('recRows').innerHTML = info.rows.map(([k, txt]) => `<div class="rr ${k}"><span class="ic">${ROW_ICON[k]}</span><span>${esc(txt)}</span></div>`).join('');
  $('recList').querySelectorAll('li').forEach((li) => {
    li.classList.toggle('sel', li.dataset.k === sym);
    if (li.dataset.k === sym) li.scrollIntoView({ block: 'nearest' });
  });
  $('recImg').src = '';
  symptomPortrait(sym, info, 'green').then((u) => { if (recSym === sym) $('recImg').src = u; });
}
function closeRecord() { $('recScreen').classList.add('hidden'); }
function recordOpen() { return !$('recScreen').classList.contains('hidden'); }
function stepRecord(d) {
  const keys = Object.keys(SYMPTOMS);
  showRecord(keys[(keys.indexOf(recSym) + d + keys.length) % keys.length]);
}
$('recClose').addEventListener('click', closeRecord);
$('recX').addEventListener('click', closeRecord);

// ---- 遊び方（ロビーの本・メニュー） ----
let howPage = 0;
function openHowto(page = 0) {
  howPage = page;
  $('howScreen').classList.remove('hidden');
  if (document.pointerLockElement) { suppressMenu = true; try { document.exitPointerLock(); } catch { /* */ } }
  $('howDots').innerHTML = HOWTO.map((_, i) => `<i data-i="${i}"></i>`).join('');
  showHowto(page);
}
function showHowto(i) {
  howPage = Math.max(0, Math.min(HOWTO.length - 1, i));
  const p = HOWTO[howPage];
  $('howPage').textContent = `${howPage + 1} / ${HOWTO.length}`;
  $('howTitle').textContent = p.title;
  $('howLines').innerHTML = p.lines.map((l) => `<p>${l}</p>`).join('');
  $('howImg').innerHTML = p.svg;
  $('howDots').querySelectorAll('i').forEach((d, k) => d.classList.toggle('on', k === howPage));
  $('howPrev').disabled = howPage === 0;
  $('howNext').textContent = howPage === HOWTO.length - 1 ? 'とじる' : '次へ ›';
}
function closeHowto() { $('howScreen').classList.add('hidden'); }
function howtoOpen() { return !$('howScreen').classList.contains('hidden'); }
$('howX').addEventListener('click', closeHowto);
$('howPrev').addEventListener('click', () => showHowto(howPage - 1));
$('howNext').addEventListener('click', () => { if (howPage === HOWTO.length - 1) closeHowto(); else showHowto(howPage + 1); });
$('howScreen').addEventListener('click', (e) => { if (e.target === $('howScreen')) closeHowto(); });
window.addEventListener('keydown', (e) => {
  if (!howtoOpen()) return;
  if (e.code === 'KeyA' || e.code === 'ArrowLeft') showHowto(howPage - 1);
  if (e.code === 'KeyD' || e.code === 'ArrowRight' || e.code === 'Space' || e.code === 'Enter') showHowto(howPage + 1);
});
$('recScreen').addEventListener('click', (e) => { if (e.target === $('recScreen')) closeRecord(); });
$('recBtn').addEventListener('click', () => openRecord());

// ---- メニュー ----
let suppressMenu = false;
function openMenu() {
  if (recordOpen() || howtoOpen() || !$('settingsModal').classList.contains('hidden')) return;
  $('menuScreen').classList.remove('hidden');
  $('mHelpText').classList.add('hidden');
}
function closeMenu(relock = true) {
  $('menuScreen').classList.add('hidden');
  if (relock && !isTouch && canvas.requestPointerLock) lockPointer();
}
function menuOpen() { return !$('menuScreen').classList.contains('hidden'); }
$('mResume').addEventListener('click', () => closeMenu());
$('mRecord').addEventListener('click', () => { closeMenu(false); if (S.phase === 'lobby') openRecord(); });
$('mHowto').addEventListener('click', () => { closeMenu(false); openHowto(); });
$('mOpt').addEventListener('click', () => { closeMenu(false); openOpt(); });
$('mHelp').addEventListener('click', () => {
  $('mHelpText').textContent = isTouch
    ? '左下のスティックで移動、画面をなぞって視点\n敬礼：右上の金色のボタン（「Hey!」で光る）\n発散：症状ごとに違う（長押し／段階を選んで押す／1回ずつ）\n我慢：押している間だけ暴発しない（最長5秒）\nキック：前の保菌者を蹴り飛ばす（試合中は保菌者にだけ当たる）\n行動：座る・自販機で飲む・ロビーの本やPC\nチャット：ロビーの左上のボタン\n監視員：射撃・点呼（右上の金色のボタン）'
    : 'WASD 移動 ／ マウス 視点 ／ Shift ダッシュ ／ Space ジャンプ\nF 敬礼 ／ Q 発散（段階を選べる症状は Q＋左／右クリック）／ R 我慢（長押し）／ E 行動\n左クリック キック（試合中は保菌者にだけ当たる）／ Esc メニュー\n症状記録はロビーのタブレットの前で E ／ ロビーで T チャット\n監視員：左クリック 射撃 ／ F 点呼';
  $('mHelpText').classList.toggle('hidden');
  if (!$('mHelpText').classList.contains('hidden')) $('mHelpText').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});
$('mQuit').addEventListener('click', () => {
  const msg = S.practice ? '練習をやめてロビーに戻りますか？'
    : '試合から抜けますか？\n抜けたあとは、試合が終わるまで観戦になります。\n半分以上の人が抜けると、試合は中断されます。';
  if (!confirm(msg)) return;
  closeMenu(false);
  send({ t: 'quit' });
});
$('menuBtn').addEventListener('click', openMenu);
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  if (!locked && !suppressMenu && S.welcomed && (S.phase === 'game' || S.phase === 'lobby') && !recordOpen() && !howtoOpen()) openMenu();
  if (locked) suppressMenu = false;
});

// ---- ロード画面 ----
function showLoading() {
  const p = S.prep || {};
  const isW = p.role === 'watcher';
  $('lsRole').innerHTML = isW ? '<span style="color:#ff6b5e">監視員</span>' : '保菌者';
  $('lsGoal').textContent = isW ? '保菌者を見つけて、全員確保しよう。' : '時間切れまで、NPCのふりを続けよう。';
  const url = crowdPortrait();
  if (url) $('lsImg').style.backgroundImage = `url(${url})`;
  $('loadScreen').classList.remove('hidden');
  play('whoosh');
  clearTimeout(S.loadTimer);
  S.loadUntil = now() + RULES.loadTime * 1000;
  S.loadTimer = setTimeout(() => { $('loadScreen').classList.add('hidden'); updateScreens(); }, RULES.loadTime * 1000);
}

// ---- 結果 ----
function renderResult() {
  const r = S.result;
  if (!r) return;
  const hz = r.winner === 'hazmat';
  const quitN = r.list.filter((p) => p.quit).length;
  if (r.winner === 'none') {
    $('resultTitle').innerHTML = r.practice ? '練習おわり' : '試合中断';
    $('resultSub').textContent = r.practice ? 'ロビーに戻ります' : '半分以上のプレイヤーが抜けたため、試合を中断しました';
  } else {
    $('resultTitle').innerHTML = (r.practice ? '<span style="font-size:0.6em;opacity:0.8">練習</span> ' : '') +
      (hz ? '<span style="color:#f2bd12">保菌者</span>の勝ち！' : '<span style="color:#ff6b5e">監視員</span>の勝ち！');
    const left = r.list.filter((p) => !p.quit);
    const hzLeft = left.some((p) => p.role === 'hazmat'), wLeft = left.some((p) => p.role === 'watcher');
    $('resultSub').textContent = quitN && !hzLeft ? '保菌者がいなくなった' : quitN && !wLeft ? '監視員がいなくなった' : hz ? '時間切れまで逃げ切った' : '保菌者を全員確保した';
  }
  const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  $('resultList').innerHTML = r.list.map((p) => `<li><span class="n">${esc(p.name)}${p.ti ? `<i class="rTi">${esc(titleName(p.ti))}</i>` : ''}</span>` +
    (p.role === 'watcher' ? '<span class="tag w">監視員</span>' : `<span class="tag">${esc(p.sym)}</span>`) +
    (p.quit ? '<span class="tag off">途中で抜けた</span>' : p.role === 'watcher' ? '' : p.alive ? '<span class="tag ok">逃げ切り</span>' : '<span class="tag off">確保</span>') + '</li>').join('');
  renderResultPts();
}

// ------------------------------------------------------------
// ポイントとショップ（ロビーのお店）
// ------------------------------------------------------------
//  ポイントと買った物はサーバーが署名した文字列（S.wallet.w）で、端末に保存する（WALLET_KEY）。部屋に入るとサーバーへ送る。
//  買う・つける・はずすはサーバーに頼み、返ってきた財布（'wallet'）で画面を作りなおす。ロビーの間だけ
S.wallet = { p: 0, o: [], e: {}, w: '' };
const titleName = (id) => (id && SHOP_BY_ID[id] ? SHOP_BY_ID[id].name : '');
function onWallet(m) {
  if (m.w) storeSet(WALLET_KEY, m.w);
  S.wallet = { p: m.p || 0, o: m.o || [], e: m.e || {}, w: m.w || '' };
  if (wcodeWait) { wcodeWait = false; wcodeHint('読みこみました'); }
  if (shopOpen()) renderShop();
  if (wcodeOpen()) renderWCode();
  if (S.phase === 'result') renderResultPts();
}
let shopCat = 'title', shopMsgTimer = 0;
const PREV = new Map();   // 品物の絵（id → 画像のアドレス）
function shopOpen() { return !$('shopPanel').classList.contains('hidden'); }
function openShop() {
  if (document.pointerLockElement) { suppressMenu = true; try { document.exitPointerLock(); } catch { /* */ } }
  $('shopPanel').classList.remove('hidden');
  $('shopMsg').textContent = '';
  renderShop();
}
function closeShop() { $('shopPanel').classList.add('hidden'); }
function shopMsg(text, err) {
  const el = $('shopMsg');
  el.textContent = text; el.classList.toggle('err', !!err);
  clearTimeout(shopMsgTimer); shopMsgTimer = setTimeout(() => { el.textContent = ''; }, 3500);
}
function renderShop() {
  const w = S.wallet, lobby = S.phase === 'lobby';
  $('shopPts').textContent = Math.max(0, w.p).toLocaleString();
  $('shopTabs').innerHTML = SHOP_CATS.map((c) => `<button data-c="${c.id}" class="${c.id === shopCat ? 'on' : ''}">${c.name}</button>`).join('');
  $('shopTabs').querySelectorAll('button').forEach((b) => { b.onclick = () => { shopCat = b.dataset.c; renderShop(); }; });
  const cat = SHOP_CATS.find((c) => c.id === shopCat);
  $('shopNote').textContent = cat.note + (lobby ? '' : '（買う・つけるはロビーで）');
  const list = $('shopList');
  list.innerHTML = '';
  for (const it of SHOP.filter((q) => q.cat === shopCat)) {
    const own = w.o.includes(it.id), on = w.e[shopSlot(it)] === it.id;
    const el = document.createElement('div');
    el.className = 'shopItem' + (own ? ' own' : '') + (on ? ' on' : '');
    const pv = document.createElement('div'); pv.className = 'siPrev';
    if (it.cat === 'title') pv.innerHTML = `<span class="siTitle"></span>`, pv.firstChild.textContent = it.name;
    else {
      const img = document.createElement('img'); img.alt = '';
      pv.appendChild(img);
      const u = PREV.get(it.id);
      if (u) img.src = u;
      else setTimeout(() => { const url = shopPortrait(it.cat, it.id); if (url) { PREV.set(it.id, url); img.src = url; } }, 0);
    }
    if (it.cat === 'ws') {
      // 銃：右下に弾の色、絵を押すと撃つ音と弾ける音
      const fx = document.createElement('span'); fx.className = 'siFx ' + it.id; pv.appendChild(fx);
      pv.classList.add('snd'); pv.title = '音を聞く';
      pv.onclick = () => { play('gun', undefined, undefined, { g: it.snd }); play('shotHit', undefined, undefined, { g: it.snd, delay: 0.28 }); };
    }
    const tx = document.createElement('div'); tx.className = 'siTxt';
    const nm = document.createElement('b'); nm.textContent = it.name;
    if (it.sub) { const sb = document.createElement('i'); sb.textContent = it.sub; nm.appendChild(sb); }
    const pr = document.createElement('span'); pr.textContent = on ? 'つけている' : own ? '持っている' : `${it.price.toLocaleString()} pt`;
    tx.append(nm, pr);
    const bt = document.createElement('button'); bt.className = 'pBtn siBtn' + (own ? '' : ' red');
    bt.textContent = on ? 'はずす' : own ? 'つける' : '買う';
    bt.disabled = !lobby || (!own && w.p < it.price);
    bt.onclick = () => {
      if (!own) { if (w.p < it.price) { shopMsg('ポイントが足りません', true); return; } send({ t: 'buy', id: it.id }); shopMsg(`「${it.name}」を買いました（つけました）`); }
      else if (on) send({ t: 'equip', slot: shopSlot(it), id: null });
      else send({ t: 'equip', slot: shopSlot(it), id: it.id });
    };
    el.append(pv, tx, bt);
    list.appendChild(el);
  }
}
$('shopClose').addEventListener('click', closeShop);
$('shopCode').addEventListener('click', () => openWCode());
// 引きつぎコード：この端末の財布の文字列を見せてコピー／別の端末のコードを読みこむ
function wcodeOpen() { return !$('wcodePanel').classList.contains('hidden'); }
function openWCode() { $('wcodePanel').classList.remove('hidden'); $('wcodeIn').value = ''; $('wcodeHint').textContent = ''; renderWCode(); }
function closeWCode() { $('wcodePanel').classList.add('hidden'); }
function renderWCode() {
  $('wcodeOut').value = S.wallet.w || '';
  $('wcodeNow').textContent = `この端末：${Math.max(0, S.wallet.p).toLocaleString()} pt・品物 ${S.wallet.o.length}こ`;
}
function wcodeHint(text, err) { const el = $('wcodeHint'); el.textContent = text; el.classList.toggle('err', !!err); }
$('wcodeCopy').addEventListener('click', async () => {
  const v = S.wallet.w || '';
  if (!v) return;
  try { await navigator.clipboard.writeText(v); wcodeHint('コピーしました。メモ帳などに貼って保存してください'); }
  catch { const ta = $('wcodeOut'); ta.focus(); ta.select(); try { document.execCommand('copy'); wcodeHint('コピーしました'); } catch { wcodeHint('長押しして「コピー」を選んでください'); } }
});
$('wcodeLoad').addEventListener('click', () => {
  const v = $('wcodeIn').value.trim();
  if (!v) { wcodeHint('コードを貼りつけてください', true); return; }
  wcodeWait = true; send({ t: 'wimport', w: v });
  wcodeHint('読みこんでいます…');
});
let wcodeWait = false;
$('wcodeBack').addEventListener('click', closeWCode);
// 試合のあと：もらったポイントの内訳（結果の画面）
function renderResultPts() {
  const box = $('resultPts'), m = S.lastPts;
  if (!box) return;
  const on = !!m && S.phase === 'result';
  box.classList.toggle('hidden', !on);
  box.parentElement.classList.toggle('hasPts', on);
  if (!on) return;
  const rows = m.rows.filter((r) => r[1] > 0 || /暴発|撃破/.test(r[0]) === false);
  box.innerHTML = `<div class="ptsHead"><span>獲得ポイント</span><b>+${m.total.toLocaleString()} pt</b></div>` +
    `<ul>${rows.map((r) => `<li><span>${r[0]}</span><b>${r[1].toLocaleString()}</b></li>`).join('')}</ul>` +
    `<div class="ptsFoot"><span>${m.why}</span><span>所持 ${Math.max(0, S.wallet.p).toLocaleString()} pt</span></div>`;
}

// ------------------------------------------------------------
// 起動
// ------------------------------------------------------------
buildTouchButtons();
renderHelp();
requestAnimationFrame(frame);
loadTextures();
if (!isTouch) toast('クリックすると視点をマウスで動かせます');
window.__hl = { S, L, gunCfg: GUNCFG, game: () => localGame, kick: () => doKick(), act: () => ({ a: actionInfo(), ui: uiOpen() }), send: (o) => send(o), shoot: () => doShoot(), net: { NET, onSnapMsg, netFrame, sampleBuf, sampleBufSmooth, viewTs }, cam: () => lastCam, ev: (m) => onEvent(m), parts: () => parts, slow: { SLOW, wclock, lag: SLOW_LAG }, glance: { GLANCE, glanceAt, glancePose }, muted: () => isMuted(), openSet: () => openSettings(), draws: () => Object.fromEntries([...Object.entries(SCENES).map(([k, v]) => [k, v.length]), ['lobby', lobbyDraws.length], ['shop', shopDrawN]]),
  topVerts: (k) => SCENES[k].map((d) => [d[0], R.meshCount(d[0]), JSON.stringify(d[2].c || d[2].e || '')]).sort((a, b) => b[1] - a[1]).slice(0, 14),
  verts: () => Object.fromEntries(Object.entries(SCENES).map(([k, v]) => [k, v.reduce((n, d) => n + R.meshCount(d[0]), 0)])) };   // 確認用（オフライン版ではゲーム処理も見られる）
