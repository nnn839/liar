// サーバーとブラウザの両方で使う定数・マップ・判定関数

export const TICK_HZ = 20;
export const WALK_SPEED = 2.55;     // 早歩き（m/秒）。NPCも同じ速さで歩く（前の1.7の1.5倍）
export const DASH_SPEED = 5.0;      // 保菌者・監視員とも同じ（前の4.2の約1.2倍）
export const CHAR_RADIUS = 0.35;
export const EYE_HEIGHT = 1.6;

export const RULES = {
  gaugeBase: 5,            // 1秒あたり%（ふつうは約20秒で満タン。参考動画のOUTLIERと同じ。症状ごとの倍率あり）
  dashMul: 2,              // ダッシュ中の倍率（参考動画の「×2」）
  watchMul: 2,             // 監視員の近く・視界内の倍率
  frenzyMul: 2,            // 残り30秒の症状暴走
  maxMul: 3,               // 重なっても3倍まで（1秒に15%）
  relHold: 18,             // 長押しだけの症状：押している間 1秒あたり%
  relWeak: 14,             // レベルを選べる症状の「弱」（Q）：1秒あたり%
  relStrong: 26,           // レベルを選べる症状の「強」（Q＋クリック）：速いが目立つ
  singleWeak: 18,          // 1回ずつ出す症状の「弱」：1回あたり%
  singleStrong: 32,        // 1回ずつ出す症状の「強」
  singleTap: 22,           // 短い発散しかできない症状：1回あたり%
  endureTime: 5, endureCd: 20,     // 我慢：押している間だけ（最大5秒）。離すと20秒使えない
  drinkBuy: 1.5, drinkSip: 2.5, drinkEffect: 10, drinkCd: 20,
  nearWatcher: 10, viewDist: 20, viewHalfAngle: Math.PI / 4,
  frenzyTime: 30,
  rollCd: 20, saluteTime: 3, npcSaluteDelay: 0.5,   // 点呼（Hey!）から NPC が敬礼するまでの秒数
  // 保菌者のダッシュのスタミナ：満タンから10秒ダッシュできる。やめて1秒たつと回復しはじめ、12秒で満タン。
  // 使い切ると 25% まで回復するまでダッシュできない（監視員は試合中いつもダッシュ・スタミナ無限）
  staminaTime: 10, staminaRegen: 12, staminaDelay: 1, staminaResume: 0.25,
  shootRange: 10, bulletsMax: 3, bulletRegen: 23, shotCd: 0.6,   // 弾の補充：23秒に1発（以前の30秒の1.3倍の速さ）
  shotRadius: 0.55, shotHeight: 2.0,   // 弾の当たる範囲（人のまわりの円柱）。前は半径0.42・高さ1.9で、少し当たりにくかった
  prepTime: 23, countdown: 3, resultTime: 10, loadTime: 3.5,
  // カウントダウンの前の間（秒）。試合の絵を初めて描くときにスマホが一瞬止まるので、その間に「3」が欠けないように、
  // カウントダウンの場面はこのぶん長くして、「3・2・1」は最後の3秒に出す
  countdownLead: 1.0,
  sneezeKnock: 1, sneezeRadius: 2.5, sneezeAt: 1.6,   // くしゃみの暴発でハクションとなる秒（動き・音・吹き飛ばし）
  kickCd: 1.2, kickRange: 1.4, kickKnock: 1.0,
  // キックが保菌者に当たると、人形のように脱力して吹っ飛ぶ：飛ぶ距離・飛んでいる秒数・起き上がるまでの秒数
  ragdollDist: 3.2, ragdollFly: 0.7, ragdollTime: 2.6,
};
// 飛び蹴り（ジャンプ中にキック。参考動画どおり）：秒数は押してから
//  air：前へ体を水平にして飛ぶ時間（この間に speed m/秒で約3m進み、air の終わりに床に落ちる）
//  slide：落ちてから前へすべる時間、land：丸まり終わる時刻、upAt：起き上がりはじめる時刻、end：終わり
//  reach：飛んでいる間、この距離（m）まで近づいた保菌者に当たる（ロビーではだれにでも）
export const FLYK = { air: 0.5, slide: 0.3, land: 0.8, upAt: 2.05, end: 2.6, speed: 6.5, reach: 1.0 };

// 症状
//  type：hold＝押している間発散 / single＝1回ずつ
//  ctrl：発散ボタンの仕様
//    hold＝長押しだけ（act：ボタンの名前）
//    level＝弱・強を選べる（lv：[弱の名前, 強の名前]。PCは Q／Q＋クリック）
//    tap＝短い発散だけ（act：ボタンの名前。押すたびに1回、次まで待ち時間あり）
//  lvRate：レベルごとの減り方（1秒あたり%）　relRate：長押しの減り方（1秒あたり%）
//  maxHold：長押しの最長秒数（おなら）　relStart：押した瞬間に減る%　cd：次に出せるまでの秒数
//  relAnim：1回ずつ出す症状の動きの秒数（段階ごと）　drainDur：1回でゲージが減りきるまでの秒数（段階ごと。なければすぐ減る）
//  rate：ゲージ上昇の倍率　burst：暴発の秒数　music：暴発で音楽と照明
//  moves：技ごとの発散量の倍率（2秒ごとに技が変わる）　walk：歩きながら発散できる　still：発散中はその場から動けない
//  relAmt：1回で減る%（なければ RULES.singleTap など）　rapid：連打する症状（待ち時間が短いので数字を出さない。走っていても歩きになる）
export const SYMPTOMS = {
  dance:      { name: 'ダンス',         type: 'hold',   ctrl: 'hold', act: '踊る', rate: 1.0,  burst: 8, music: true, walk: true, moves: [0.8, 1.0, 1.3] },
  fart:       { name: 'おなら',         type: 'hold',   ctrl: 'hold', act: 'おなら', sub: '押す長さ', rate: 1.0,  burst: 6, cd: 3, maxHold: 3, relRate: 15, relStart: 16, walk: true },   // 短く「プゥ」でも16%減る
  moonwalk:   { name: 'ムーンウォーク', type: 'hold',   ctrl: 'hold', act: '後ろ歩き', rate: 1.0,  burst: 6, music: true, back: true, relRate: 24 },
  bigbutt:    { name: 'デカ尻',         type: 'hold',   ctrl: 'hold', act: 'お尻振り', rate: 1.0,  burst: 8, walk: true },
  drunk:      { name: '酔っぱらい',     type: 'single', ctrl: 'tap', act: 'げっぷ', rate: 0.5,  burst: 25, cd: 5, walk: true },
  beatbox:    { name: 'ビートボックス', type: 'single', ctrl: 'level', lv: ['小さく', '大きく'], rate: 1.0,  burst: 8, cd: 1.6, relAnim: [0.9, 1.6], drainDur: [0.6, 0.75], music: true, walk: true },
  breakdance: { name: 'ブレイクダンス', type: 'hold',   ctrl: 'level', lv: ['ステップ', '床技', '大技'], lvRate: [11, 19, 30], rate: 1.0,  burst: 8, music: true },
  curse:      { name: '口悪',           type: 'single', ctrl: 'level', lv: ['片手', '両手'], rate: 1.0,  burst: 8, cd: 1.5, relAnim: [1.3, 1.5], drainDur: [0.7, 0.7], walk: true },   // 押すたびに1回（片手「Shut up!」・両手「Fuck you!」）
  sneeze:     { name: 'くしゃみ',       type: 'single', ctrl: 'tap', act: 'くしゃみ', rate: 0.8,  burst: 4, cd: 3, walk: true },
  bulb:       { name: '人間電球',       type: 'hold',   ctrl: 'hold', act: 'ブルブル', rate: 0.8,  burst: 5, walk: true },
  clap:       { name: '拍手',           type: 'single', ctrl: 'tap',  act: '拍手', rate: 1.0,  burst: 5.5, cd: 0.25, relAmt: 5, relAnim: [0.45], walk: true, rapid: true },   // 連打で1回ずつ（1秒に4回まで）。歩きながらできる
};
export const SYMPTOM_KEYS = Object.keys(SYMPTOMS);

// 酔っぱらいのよろけ：ゲージ50%から目に見えてよろける（0〜1）
export function drunkAmount(g) { return g < 50 ? 0 : 0.45 + 0.55 * Math.min(1, (g - 50) / 50); }
// ときどき横へよろめく：k＝よろめきの強さ（0〜1）、dir＝左右
export function drunkLurch(T) {
  const P = 2.3, n = Math.floor(T / P), u = T / P - n;
  return { k: u < 0.28 ? Math.sin(Math.PI * u / 0.28) : 0, dir: n % 2 ? 1 : -1 };
}

export const PRESETS = {
  easy:   { label: 'イージー', time: 180, npc: 45 },
  normal: { label: 'ノーマル', time: 240, npc: 35 },
  hard:   { label: 'ハード',   time: 300, npc: 25 },
};
export const NPC_MIN = 10, NPC_MAX = 60;

// ---- マップ ----
// 2つのマップ（いつもの「施設」と、家具店の「LIAR HOME」）。どちらも同じ広さ（x -32〜32, z -22〜22）
export const MAP_W = 64, MAP_D = 44, WALL_H = 4.3;   // 天井は高め
export const MAX_PLAYERS = 6;   // 1回の試合に参加できる最大人数（ボットもふくむ）
export const HALF_W = MAP_W / 2, HALF_D = MAP_D / 2;
// マッチ設定で選べるマップ
export const MAP_LIST = [
  { id: 'lab', name: '施設', en: 'FACILITY' },
  { id: 'home', name: 'LIAR HOME', en: 'LIAR HOME' },
];
// 今使っているマップの中身（useMap で入れかわる。ほかのファイルからは同じ名前で読める）
export let ZONES, BLOCKS, BOXES, DOORS, HEADERS, ARCS, ZONE_CUTS_X, ZONE_CUTS_Z, POOL, STAGE, CEIL_LIGHTS, BENCHES, SEATS, VENDING, DECOR;
export let MAP_ID = 'lab';
export const MAPS = {};
let CUR = { zoneOf: () => null };
export function zoneOf(x, z) { return CUR.zoneOf(x, z); }

// 障害物 {x,z,w,d,h,kind}（作っている最中のマップに足していく）
const T = 0.3;
// 軸に沿った壁を、すき間（gaps：中心と幅）を空けて並べる。arch：出入り口の上をアーチにする
function wallLine(axis, at, from, to, gaps, kind, opt = {}) {
  const th = opt.th || T, h = opt.h || WALL_H;
  for (const [c, w] of gaps) {
    DOORS.push(axis === 'x' ? { x: c, z: at } : { x: at, z: c });
    if (kind !== 'ledge' && h >= WALL_H) HEADERS.push({ axis, at, c, w, kind, arch: opt.arch ?? kind === 'zwall' });
  }
  const cuts = gaps.map(([c, w]) => [c - w / 2, c + w / 2]).sort((a, b) => a[0] - b[0]);
  let a = from;
  for (const [g0, g1] of [...cuts, [to, to]]) {
    if (g0 - a > 0.2) {
      const mid = (a + g0) / 2, len = g0 - a;
      BOXES.push(axis === 'x' ? { x: mid, z: at, w: len, d: th, h, kind } : { x: at, z: mid, w: th, d: len, h, kind });
    }
    a = g1;
  }
}
const P = (x, z, w, d, kind, extra = {}) => BOXES.push({ x, z, w, d, h: WALL_H, kind, ...extra });
const O = (x, z, w, d, h, kind, extra = {}) => BOXES.push({ x, z, w, d, h, kind, ...extra });
// 斜めの壁：2点を結ぶ。rot はy軸まわりの回転（箱のローカルxが壁の向き）
function segWall(x1, z1, x2, z2, kind = 'iwall', extra = {}) {
  const dx = x2 - x1, dz = z2 - z1, len = Math.hypot(dx, dz);
  BOXES.push({ x: (x1 + x2) / 2, z: (z1 + z2) / 2, w: len, d: T, h: WALL_H, kind, rot: Math.atan2(-dz, dx), ...extra });
}
// 曲がった壁：中心(cx,cz)・半径r・角度a0〜a1（点＝中心＋r(cos a, sin a)）。当たり判定は短い斜めの壁の列、見た目はなめらかな曲面
function arcWall(cx, cz, r, a0, a1, kind = 'iwall', h = WALL_H) {
  const n = Math.max(3, Math.ceil((Math.abs(a1 - a0) * r) / 0.6));
  const id = ARCS.length, am = (a0 + a1) / 2;
  ARCS.push({ cx, cz, r, a0, a1, h, kind, zone: zoneOf(cx + Math.cos(am) * r, cz + Math.sin(am) * r) });
  for (let i = 0; i < n; i++) {
    const t0 = a0 + ((a1 - a0) * i) / n, t1 = a0 + ((a1 - a0) * (i + 1)) / n;
    const x0 = cx + Math.cos(t0) * r, z0 = cz + Math.sin(t0) * r, x1 = cx + Math.cos(t1) * r, z1 = cz + Math.sin(t1) * r;
    const ex = (x1 - x0) * 0.04, ez = (z1 - z0) * 0.04;   // つなぎ目にすき間ができないよう少し重ねる
    segWall(x0 - ex, z0 - ez, x1 + ex, z1 + ez, kind, { h, arc: id });
  }
}
// 丸い柱
const COL = (x, z, dia, kind, h = WALL_H) => BOXES.push({ x, z, w: dia, d: dia, h, kind, round: true });

// マップを作りはじめる（zoneFn：その点がどのエリアか）
function beginMap(zoneFn) {
  BOXES = []; DOORS = []; HEADERS = []; ARCS = []; CEIL_LIGHTS = []; BENCHES = []; SEATS = []; VENDING = [];
  ZONES = {}; POOL = null; STAGE = null; ZONE_CUTS_X = []; ZONE_CUTS_Z = []; DECOR = {};
  CUR = { zoneOf: zoneFn };
}
// いす・自販機の当たり判定と座席を足して、マップを登録する
function finishMap(id) {
  for (const b of BENCHES) BOXES.push({ x: b.x, z: b.z, w: b.w, d: b.d, h: 0.45, kind: 'bench', face: b.face, style: b.style, tint: b.tint });
  // 座席：いす1列に3席
  BENCHES.forEach((b, bi) => {
    for (const off of [-0.7, 0, 0.7]) {
      const sx = b.x + (b.w > b.d ? off : 0);
      const sz = b.z + (b.w > b.d ? 0 : off);
      SEATS.push({
        id: SEATS.length, bench: bi, x: sx, z: sz, face: b.face,
        ax: sx + Math.sin(b.face) * 0.75, az: sz + Math.cos(b.face) * 0.75,
      });
    }
  });
  // 自販機（face：正面の向き）
  for (const v of VENDING) {
    const side = Math.abs(Math.sin(v.face)) > 0.5;
    BOXES.push({ x: v.x, z: v.z, w: side ? 0.8 : 1.0, d: side ? 1.0 : 0.8, h: 1.9, kind: 'vending', face: v.face });
    v.ax = v.x + Math.sin(v.face) * 0.95;
    v.az = v.z + Math.cos(v.face) * 0.95;
  }
  // スポーン地点の選択はエリア単位
  BLOCKS = Object.entries(ZONES).map(([zid, z]) => ({ id: zid, name: z.name, en: z.en, x0: z.x0, x1: z.x1, z0: z.z0, z1: z.z1 }));
  MAPS[id] = { id, zoneOf: CUR.zoneOf, ZONES, BLOCKS, BOXES, DOORS, HEADERS, ARCS, ZONE_CUTS_X, ZONE_CUTS_Z, POOL, STAGE, CEIL_LIGHTS, BENCHES, SEATS, VENDING, DECOR };
}
// 使うマップを切りかえる（サーバーでは部屋ごとに、処理の入口で呼ぶ）
export function useMap(id) {
  const m = MAPS[id] || MAPS.lab;
  if (CUR === m) return m;
  CUR = m; MAP_ID = m.id;
  ({ ZONES, BLOCKS, BOXES, DOORS, HEADERS, ARCS, ZONE_CUTS_X, ZONE_CUTS_Z, POOL, STAGE, CEIL_LIGHTS, BENCHES, SEATS, VENDING, DECOR } = m);
  return m;
}

// ============================================================
// マップ1「施設」（屋内施設1フロア）
// 6つのエリア（3列×2段）
//   北：バックルーム（薄暗い黄色の迷路）・病院（明るい白）・プール（天窓の光）
//   南：駐車場（暗いオレンジの灯り）・ロビー（作品が並ぶアトリウム）・パーティールーム（暗がりにネオン）
// ============================================================
function buildLab() {
const XC = 11;   // 列の境目（x = ±11）
const ZGRID = [['back', 'hosp', 'pool'], ['park', 'hall', 'party']];
beginMap((x, z) => ZGRID[z < 0 ? 0 : 1][x < -XC ? 0 : x < XC ? 1 : 2]);
ZONES = {
  back:  { name: 'バックルーム',     en: 'BACKROOMS',  x0: -32, x1: -XC, z0: -22, z1: 0 },
  hosp:  { name: '病院',             en: 'HOSPITAL',   x0: -XC, x1: XC,  z0: -22, z1: 0 },
  pool:  { name: 'プール',           en: 'POOL',       x0: XC,  x1: 32,  z0: -22, z1: 0 },
  park:  { name: '駐車場',           en: 'PARKING',    x0: -32, x1: -XC, z0: 0,   z1: 22 },
  hall:  { name: 'ロビー',           en: 'LOBBY',      x0: -XC, x1: XC,  z0: 0,   z1: 22 },
  party: { name: 'パーティールーム', en: 'PARTY ROOM', x0: XC,  x1: 32,  z0: 0,   z1: 22 },
};

// 壁の分け目（エリアの境目で壁紙を変える）
ZONE_CUTS_X = [-XC, XC]; ZONE_CUTS_Z = [0];

// エリアの境目
wallLine('z', -XC, -HALF_D, HALF_D, [[-16, 3], [-6, 3.2], [6, 3.2], [16, 3]], 'zwall');
wallLine('z', XC, -HALF_D, HALF_D, [[-15, 3], [-4.5, 3.2], [5, 3.2], [15.5, 3]], 'zwall');
wallLine('x', 0, -HALF_W, -XC - 0.15, [[-26, 3], [-17, 3]], 'zwall');
wallLine('x', 0, -XC + 0.15, XC - 0.15, [[-5.5, 3.2], [5.5, 3.2]], 'zwall');
wallLine('x', 0, XC + 0.15, HALF_W, [[17, 3], [26, 3]], 'zwall');

// バックルーム：黄色い壁の迷路（行き止まりと抜け道）
P(-26, -17.5, T, 7, 'iwall'); P(-15.5, -17, T, 6, 'iwall');
P(-28.5, -8, 5, T, 'iwall'); P(-19, -5.5, T, 5, 'iwall'); P(-14, -9, 5, T, 'iwall');
P(-25, -3, 4, T, 'iwall'); P(-29.5, -14.5, 3, T, 'iwall'); P(-22, -8.3, T, 3.4, 'iwall');
O(-31.0, -17.5, 1.1, 1.1, 1.35, 'ibc'); O(-18.5, -14.6, 1.1, 1.1, 1.35, 'ibc'); O(-12.6, -20.5, 1.1, 1.1, 1.35, 'ibc');
O(-23.6, -10.6, 1.1, 1.1, 1.35, 'ibc');
O(-31.6, -1.4, 0.45, 0.45, 0.7, 'bin'); O(-12.2, -1.2, 0.45, 0.45, 0.7, 'bin');
O(-27.4, -0.9, 0.9, 0.12, 1.6, 'notice', { face: Math.PI });
// 斜めの壁と、ゆるく曲がった壁（まっすぐな迷路にしない）
segWall(-22.8, -17.6, -20.2, -20.2); segWall(-15.0, -11.6, -12.8, -13.8);
// まん中の長い壁は、北へゆるくふくらんだ曲面（両はしは x=-25 と -18）
arcWall(-21.5, -8.0, 5.7, Math.atan2(-4.5, -3.5), Math.atan2(-4.5, 3.5));

// 病院：北側に処置室（ベッドとカーテン）、手前に待合いと受付
wallLine('x', -15, -XC + 0.15, XC - 0.15, [[-7.5, 2.4], [0, 2.4], [7.5, 2.4]], 'iwall');
P(-3.8, -18.5, T, 7, 'iwall'); P(3.8, -18.5, T, 7, 'iwall');
O(-8.5, -20.6, 1.0, 2.1, 0.7, 'bed'); O(-5.6, -20.6, 1.0, 2.1, 0.7, 'bed');
O(-1.2, -20.6, 1.0, 2.1, 0.7, 'bed'); O(1.4, -20.6, 1.0, 2.1, 0.7, 'bed');
O(6.0, -20.6, 1.0, 2.1, 0.7, 'bed'); O(8.8, -20.6, 1.0, 2.1, 0.7, 'bed');
O(-7.05, -20.5, 0.08, 2.2, 1.9, 'curtain'); O(7.4, -20.5, 0.08, 2.2, 1.9, 'curtain'); O(0.1, -20.5, 0.08, 2.2, 1.9, 'curtain');
O(-9.8, -16.2, 0.7, 1.1, 1.0, 'cart'); O(9.9, -16.3, 0.7, 1.1, 1.0, 'cart');
O(0, -3.2, 5, 1, 1.05, 'counter'); O(-2.9, -2.1, 1, 2.2, 1.05, 'counter');
COL(-8.5, -6, 0.85, 'pillar'); COL(8.5, -6, 0.85, 'pillar');
// 待合いの奥の角は斜めに落とす
segWall(-11, -12.2, -8.85, -14.85); segWall(11, -12.2, 8.85, -14.85);
O(10.4, -1.2, 0.45, 0.45, 1.15, 'cooler'); O(-10.4, -10.9, 0.45, 0.45, 0.7, 'bin');
O(-9.6, -1.1, 1, 1, 1.2, 'planter');

// プール：水を抜いたプール（縁は低い段。はしごの所から出入り）と飛び込み台・監視台
const PX0 = 15.5, PX1 = 28, PZ0 = -16, PZ1 = -6.5;
POOL = { x0: PX0, x1: PX1, z0: PZ0, z1: PZ1 };
wallLine('x', PZ0, PX0, PX1, [[21.75, 2.2]], 'ledge');
wallLine('x', PZ1, PX0, PX1, [[18.5, 2.2], [25, 2.2]], 'ledge');
wallLine('z', PX0, PZ0, PZ1, [[-11, 2.2]], 'ledge');
wallLine('z', PX1, PZ0, PZ1, [], 'ledge');
for (const b of BOXES) if (b.kind === 'ledge') b.h = 0.5;
O(29.6, -11.2, 0.9, 0.9, 1.9, 'lifechair');
O(21.75, -18.6, 0.8, 2.6, 0.55, 'board');
O(30.9, -1.2, 1, 1, 1.2, 'planter');
// 奥の2つの角は丸い壁
arcWall(14.2, -18.8, 3.2, Math.PI, Math.PI * 1.5); arcWall(28.8, -18.8, 3.2, -Math.PI / 2, 0);
// プールサイドの丸い柱
for (const x of [17.5, 22, 26.5]) COL(x, -3.3, 0.7, 'pcol');
O(13.5, -1.4, 0.9, 0.12, 1.6, 'notice', { face: Math.PI });
O(31.6, -3.6, 0.45, 0.45, 1.15, 'cooler');

// 駐車場：止まった車・太い柱・コーン
for (const [x, z, f, r] of [[-28.2, 3.4, 0, 0], [-24.8, 3.4, 0, 0], [-18.8, 3.4, 0, 0], [-27.6, 18.4, 1, 0.42], [-21.4, 18.4, 1, 0.42], [-15.2, 18.4, 1, 0.42]]) O(x, z, 1.9, 4.3, 1.45, 'car', { face: f ? Math.PI : 0, rot: r, tint: Math.abs(Math.round(x * 7 + z)) % 4 });
// 西のはしは丸い階段室の壁（ふくらんだ曲面）
arcWall(-32.2, 11, 3.4, -Math.PI * 0.44, Math.PI * 0.44);
for (const [x, z] of [[-27.3, 11], [-20.5, 11], [-13.7, 11]]) O(x, z, 0.9, 0.9, WALL_H, 'cpillar');
for (const [x, z] of [[-22.2, 8.6], [-21.4, 8.8], [-16.4, 13.6], [-25, 13.9]]) O(x, z, 0.38, 0.38, 0.6, 'cone');
O(-12.4, 1.6, 1.1, 1.1, 1.35, 'ibc'); O(-31.4, 6.4, 0.45, 0.45, 0.7, 'bin');

// ロビー：作品が並ぶアトリウム（大きな赤い輪・傾いた立方体・巨大な防護服の頭）と受付
O(-2.45, 12, 0.7, 0.7, WALL_H, 'ringfoot'); O(2.45, 12, 0.7, 0.7, WALL_H, 'ringfoot');
O(-6.6, 17, 2.2, 2.2, 2.6, 'cubes');
O(6.4, 16.6, 2.6, 2.6, 2.9, 'head');
O(0, 20.6, 4.4, 1, 1.05, 'counter');
O(-9.6, 1.4, 1, 1, 1.2, 'planter'); O(9.6, 1.4, 1, 1, 1.2, 'planter'); O(-9.8, 20.8, 1, 1, 1.2, 'planter'); O(9.8, 20.8, 1, 1, 1.2, 'planter');
O(-4.6, 5.4, 0.9, 0.12, 1.6, 'notice', { face: 0 });
// 作品の後ろの、ゆるく曲がった展示壁
arcWall(-6.6, 17, 3.0, Math.PI * 0.55, Math.PI * 1.45); arcWall(6.4, 16.6, 3.2, -Math.PI * 0.45, Math.PI * 0.45);
// 入口まわりの丸い柱（列柱）
for (const x of [-7.8, 7.8]) for (const z of [4.2, 11.6]) COL(x, z, 0.8, 'hcol');

// パーティールーム：丸いステージ・DJブース・丸テーブル・模様の柱
STAGE = { x: 22.5, z: 12.5, r: 4.2 };
O(22.5, 18.4, 3.2, 0.9, 1.05, 'djbooth');
for (const [x, z] of [[14.5, 4.5], [30, 4.5], [15.2, 18.6], [29.6, 18.6]]) COL(x, z, 1.1, 'mpillar');
// DJの後ろの曲がった壁と、手前の2つの角の丸い壁
arcWall(STAGE.x, STAGE.z, 7.4, Math.PI * 0.32, Math.PI * 0.68);
arcWall(14.2, 18.8, 3.2, Math.PI / 2, Math.PI); arcWall(28.8, 18.8, 3.2, 0, Math.PI / 2);
for (const [x, z] of [[16, 8.5], [28.5, 8], [17, 15.6], [28.8, 14.6]]) O(x, z, 0.9, 0.9, 1.0, 'table');
O(12.6, 11.5, 0.12, 3, 1.7, 'screen'); O(31.2, 2.0, 0.45, 0.45, 1.15, 'cooler');

// 天井照明（エリアごとに形と色を変える）
for (let x = -29.5; x < -12; x += 4.5) for (let z = -19.5; z < -1; z += 4.5) CEIL_LIGHTS.push({ x, z, kind: 'panel', warm: 1 });
for (let x = -8.5; x < 10; x += 4.25) for (let z = -12.5; z < -1; z += 4) CEIL_LIGHTS.push({ x, z, kind: 'panel' });
for (const x of [-7.5, 0, 7.5]) CEIL_LIGHTS.push({ x, z: -19, kind: 'panel' });
for (const [x, z] of [[17, -11.25], [26.5, -11.25]]) CEIL_LIGHTS.push({ x, z, kind: 'sky' });
for (let x = -29; x < -12; x += 6.8) for (const z of [7, 15]) CEIL_LIGHTS.push({ x, z, kind: 'tube' });
for (const [x, z] of [[-5.5, 4], [5.5, 4], [0, 8], [-6.6, 13], [6.4, 13], [0, 17]]) CEIL_LIGHTS.push({ x, z, kind: 'spot' });
for (const [x, z] of [[16, 4], [29, 4], [16, 19], [29, 19]]) CEIL_LIGHTS.push({ x, z, kind: 'round' });

// 待合いす（3席つながり。face：座ったときの向き）
BENCHES = [
  { x: -29.5, z: -21.62, w: 2.1, d: 0.6, face: 0 },
  { x: -17.5, z: -1.6, w: 2.1, d: 0.6, face: Math.PI },
  { x: -5, z: -9.2, w: 2.1, d: 0.6, face: 0 },
  { x: -5, z: -10.0, w: 2.1, d: 0.6, face: Math.PI },
  { x: 2.5, z: -9.2, w: 2.1, d: 0.6, face: 0 },
  { x: 2.5, z: -10.0, w: 2.1, d: 0.6, face: Math.PI },
  { x: 14.2, z: -4, w: 0.6, d: 2.1, face: Math.PI / 2 },
  { x: 31.62, z: -16, w: 0.6, d: 2.1, face: -Math.PI / 2 },
  { x: -3.2, z: 8.6, w: 2.1, d: 0.6, face: Math.PI },
  { x: 3.2, z: 8.6, w: 2.1, d: 0.6, face: Math.PI },
  { x: 0, z: 15.4, w: 2.1, d: 0.6, face: 0 },
  { x: 13.2, z: 14.6, w: 0.6, d: 2.1, face: Math.PI / 2 },
  { x: 31.62, z: 11.8, w: 0.6, d: 2.1, face: -Math.PI / 2 },
];
// 自販機（face：正面の向き）
VENDING = [
  { x: -31.55, z: -11, face: Math.PI / 2 },
  { x: 10.45, z: -10.5, face: -Math.PI / 2 },
  { x: 31.55, z: -7.4, face: -Math.PI / 2 },
  { x: -31.55, z: 16.2, face: Math.PI / 2 },
  { x: -10.45, z: 10.5, face: Math.PI / 2 },
  { x: 31.55, z: 6.5, face: -Math.PI / 2 },
];
finishMap('lab');
}

// ============================================================
// マップ2「LIAR HOME」（北欧風の大きな家具店の中）
// 床の矢印にそって一方通行でぐるっと回る：入口 → リビング → ベッドルーム → レストラン → マーケットホール → セルフ倉庫 → レジ → 出口
// ところどころに「SHORTCUT（近道）」のすき間がある。マップの中の文字は英語だけ
//   北：リビング（ソファの部屋とキッチン）・ベッドルーム（ベッド・たんす・机）・レストラン
//   南：レジ（入口と出口・ビストロ）・セルフ倉庫（背の高い棚）・マーケットホール（番号つきの売り場）
// ============================================================
function buildHome() {
const XC = 11;
const ZG = [['living', 'bed', 'food'], ['exit', 'ware', 'market']];
beginMap((x, z) => ZG[z < 0 ? 0 : 1][x < -XC ? 0 : x < XC ? 1 : 2]);
ZONES = {
  living: { name: 'リビング',         en: 'LIVING ROOMS', x0: -32, x1: -XC, z0: -22, z1: 0 },
  bed:    { name: 'ベッドルーム',     en: 'BEDROOMS',     x0: -XC, x1: XC,  z0: -22, z1: 0 },
  food:   { name: 'レストラン',       en: 'RESTAURANT',   x0: XC,  x1: 32,  z0: -22, z1: 0 },
  exit:   { name: 'レジ',             en: 'CHECKOUT',     x0: -32, x1: -XC, z0: 0,   z1: 22 },
  ware:   { name: 'セルフ倉庫',       en: 'SELF-SERVE',   x0: -XC, x1: XC,  z0: 0,   z1: 22 },
  market: { name: 'マーケットホール', en: 'MARKET HALL',  x0: XC,  x1: 32,  z0: 0,   z1: 22 },
};
ZONE_CUTS_X = [-XC, XC]; ZONE_CUTS_Z = [0];
DECOR = { rugs: [], signs: [], panels: [], path: [], shortcuts: [], aisles: [] };
// NPC が集まりやすいエリア（ぶらぶら歩くときの行き先の重み）
DECOR.busy = { market: 3, food: 1.4 };
const flat = { arch: false };
// 仕切り（天井まで届かない白い壁）：h 3.0、厚さ 0.2
const part = (axis, at, from, to, gaps = [], h = 3.0, th = 0.2, kind = 'pwall') => wallLine(axis, at, from, to, gaps, kind, { h, th });
// 近道のすき間（看板つき）
const shortcut = (x, z, axis) => DECOR.shortcuts.push({ x, z, axis });

// ---- エリアの境目（天井まで届く壁。出入り口は平ら）----
wallLine('z', -XC, -HALF_D, HALF_D, [[-18.5, 3.4], [-6.95, 2.2], [3, 3.0], [12, 3.4]], 'zwall', flat);
wallLine('z', XC, -HALF_D, HALF_D, [[-15, 2.4], [-4, 3.4], [6, 2.4], [18, 3.4]], 'zwall', flat);
wallLine('x', 0, -HALF_W, -XC - 0.15, [[-26.9, 3.4], [-16, 2.4]], 'zwall', flat);
wallLine('x', 0, -XC + 0.15, XC - 0.15, [[-2, 2.6]], 'zwall', flat);
wallLine('x', 0, XC + 0.15, HALF_W, [[16, 2.4], [28.5, 3.6]], 'zwall', flat);
shortcut(-11, 3, 'z'); shortcut(-11, -6.95, 'z'); shortcut(11, -15, 'z'); shortcut(11, 6, 'z'); shortcut(-16, 0, 'x'); shortcut(-2, 0, 'x'); shortcut(16, 0, 'x');

// ---- リビング（北西）：3本の通路をS字に。ソファの部屋（座れる）とキッチン ----
part('z', -25, -15, -0.15, [[-6.5, 2.2]]); shortcut(-25, -6.5, 'z');
part('z', -18, -21.85, -5, [[-17, 2.2]]); shortcut(-18, -17, 'z');
// 西の通路：外壁ぞいの3つの部屋（仕切り）
part('x', -7.5, -31.85, -28.8, [], 2.6, 0.15); part('x', -14.5, -31.85, -28.8, [], 2.6, 0.15);
for (const [zc, tint] of [[-3.8, 0], [-11, 1], [-18.2, 2]]) {
  BENCHES.push({ x: -31.62, z: zc, w: 0.6, d: 2.1, face: Math.PI / 2, style: 'sofa', tint });
  O(-29.6, zc, 0.55, 1.0, 0.42, 'ctable');
  DECOR.rugs.push({ x: -30.1, z: zc, w: 2.6, d: 3.2, tint });
  DECOR.panels.push({ side: 'W', pos: zc, w: 5.6, tint });
}
O(-30.9, -6.5, 0.75, 0.75, 0.8, 'armchair', { face: Math.PI / 2 }); COL(-31.5, -1.1, 0.42, 'flamp', 1.7);
O(-29.4, -7.1, 0.8, 0.32, 2.0, 'bookcase', { face: Math.PI });
O(-30.9, -13.5, 0.75, 0.75, 0.8, 'armchair', { face: Math.PI / 2 }); COL(-31.5, -8.4, 0.42, 'flamp', 1.7);
COL(-31.5, -15.4, 0.42, 'flamp', 1.7); O(-31.2, -21.1, 0.9, 0.9, 1.5, 'hplant', { v: 0 });
// 真ん中の通路：キッチン（L2の西側）
part('x', -10, -20.9, -18.1, [], 2.6, 0.15); part('x', -15, -20.9, -18.1, [], 2.6, 0.15);
for (const zc of [-12.3, -7.8]) {
  O(-18.45, zc, 0.6, 3.4, 0.92, 'kcounter', { face: -Math.PI / 2 });
  DECOR.panels.push({ x: -18.12, z: zc - (zc < -10 ? 0.6 : -0.6), w: 4.6, face: -Math.PI / 2, tint: 3 });
}
O(-18.5, -14.5, 0.7, 0.7, 1.9, 'fridge', { face: -Math.PI / 2 }); O(-18.5, -5.55, 0.7, 0.7, 1.9, 'fridge', { face: -Math.PI / 2 });
O(-20.3, -12.5, 0.8, 1.2, 0.76, 'dtable'); O(-20.3, -7.5, 0.8, 1.2, 0.76, 'dtable');
O(-24.4, -19.5, 0.8, 0.8, 1.7, 'hplant', { v: 1 }); O(-24.4, -1.2, 0.8, 0.8, 1.2, 'hplant', { v: 2 });
// 東の通路：もう2つのソファの部屋
part('x', -15.5, -13.9, -11.15, [], 2.6, 0.15); part('x', -8.3, -13.9, -11.15, [], 2.6, 0.15);
for (const [zc, tint] of [[-11.9, 3], [-4.6, 4]]) {
  BENCHES.push({ x: -11.47, z: zc, w: 0.6, d: 2.1, face: -Math.PI / 2, style: 'sofa', tint });
  O(-13.4, zc, 0.55, 1.0, 0.42, 'ctable');
  DECOR.rugs.push({ x: -12.9, z: zc, w: 2.6, d: 3.2, tint: tint + 1 });
  DECOR.panels.push({ side: 'E', x: -11.15, pos: zc > -6 ? -3.6 : zc, w: zc > -6 ? 4.3 : 6.6, tint });
}
O(-12.6, -7.9, 0.8, 0.32, 2.0, 'bookcase', { face: 0 }); O(-17.65, -12.6, 0.4, 1.5, 1.5, 'cubeshelf', { face: Math.PI / 2 }); O(-17.65, -9.2, 0.4, 1.5, 1.5, 'cubeshelf', { face: Math.PI / 2 }); COL(-11.6, -14.8, 0.42, 'flamp', 1.7); COL(-11.6, -1.4, 0.42, 'flamp', 1.7);
O(-12.0, -9.3, 0.75, 0.75, 0.8, 'armchair', { face: -Math.PI / 2 });

// マネキン
COL(-29.4, -13.75, 0.5, 'mannequin', 1.8); BOXES[BOXES.length - 1].face = 0.6;
COL(-13.3, -14.75, 0.5, 'mannequin', 1.8); BOXES[BOXES.length - 1].face = -2.2; BOXES[BOXES.length - 1].tint = 1;
COL(-19.25, -8.8, 0.5, 'mannequin', 1.8); BOXES[BOXES.length - 1].face = Math.PI / 2;
// 入口：鉛筆とメジャーの台・カートの列
O(-28.3, 4.1, 0.6, 0.36, 1.15, 'pencilbox');
O(-20.6, 3.85, 2.0, 0.7, 1.05, 'cartrow');

// ---- ベッドルーム（北の真ん中）：横の通路を3本。ベッド（足もとのベンチに座れる）・たんす・机 ----
part('x', -15, -8.75, 6, [[-2.5, 2.2]]); shortcut(-2.5, -15, 'x'); shortcut(-9.8, -15, 'x');
part('x', -8, -6, 10.85, [[3, 2.2]]); shortcut(3, -8, 'x');
for (const x of [-8.4, -3.6, 1.2, 6]) part('z', x, -21.85, -18.6, [], 2.6, 0.15);
for (const [xc, tint] of [[-6, 0], [-1.2, 2], [3.6, 4]]) {
  O(xc, -20.75, 1.6, 2.1, 0.55, 'hbed', { tint });
  O(xc - 1.15, -21.55, 0.45, 0.4, 0.55, 'nstand'); O(xc + 1.15, -21.55, 0.45, 0.4, 0.55, 'nstand');
  BENCHES.push({ x: xc, z: -19.38, w: 2.1, d: 0.5, face: 0, style: 'bedbench', tint });
  DECOR.panels.push({ side: 'N', pos: xc, w: 4.5, tint: tint + 5 });
}
O(-7.3, -14.55, 2.0, 0.6, 2.2, 'wardrobe', { face: 0 }); O(1.5, -14.55, 2.0, 0.6, 2.2, 'wardrobe', { face: 0, tint: 1 });
O(4.3, -14.6, 1.2, 0.5, 0.9, 'dresser', { face: 0 });
COL(9.7, -6.55, 1.2, 'bigbear', 1.5);
O(-3.6, -7.45, 1.4, 0.7, 0.75, 'desk', { face: Math.PI });
COL(-5.9, -14.15, 0.5, 'mannequin', 1.8); BOXES[BOXES.length - 1].face = 0.3; BOXES[BOXES.length - 1].tint = 2; O(7.6, -7.45, 1.4, 0.7, 0.75, 'desk', { face: Math.PI });
O(-7.2, -1.4, 1.3, 2.0, 0.9, 'dset'); O(7.4, -1.4, 1.3, 2.0, 0.9, 'dset');
BENCHES.push({ x: 2.0, z: -0.47, w: 2.1, d: 0.6, face: Math.PI, style: 'sofa', tint: 5 });
O(9.9, -21.1, 0.9, 0.9, 1.5, 'hplant', { v: 0 }); O(-10.1, -21.2, 0.8, 0.8, 1.7, 'hplant', { v: 1 });

// ---- レストラン（北東）：料理のカウンター・テーブル席・壁ぞいのベンチ ----
O(20, -21.2, 11, 1.0, 1.0, 'fcounter');
O(27.6, -19.4, 1.3, 0.7, 1.0, 'cashier'); O(13.4, -20.9, 0.7, 0.6, 1.1, 'traystack');
for (const x of [15.8, 20.2, 24.6]) for (const z of [-14.2, -9.8, -5.4]) O(x, z, 1.3, 2.0, 0.9, 'dset', { food: 1 });
BENCHES.push({ x: 31.62, z: -14, w: 0.6, d: 2.1, face: -Math.PI / 2, style: 'diner' });
BENCHES.push({ x: 31.62, z: -8.6, w: 0.6, d: 2.1, face: -Math.PI / 2, style: 'diner' });
BENCHES.push({ x: 22, z: -0.47, w: 2.1, d: 0.6, face: Math.PI, style: 'diner' });
O(31.5, -2.6, 0.5, 1.4, 1.8, 'trayrack');
O(12.0, -10, 0.9, 0.9, 1.5, 'hplant', { v: 0 });

// ---- マーケットホール（南東）：棚の列でS字に。13〜22番の売り場 ----
part('z', 25, 0.15, 16, [[2.45, 2.3], [9, 2.4]], 2.2, 0.9, 'mshelf'); shortcut(25, 2.45, 'z'); shortcut(25, 9, 'z');
part('z', 18, 6, 21.85, [[13, 2.4]], 2.2, 0.9, 'mshelf'); shortcut(18, 13, 'z');
O(31.3, 4.6, 0.8, 4.0, 2.0, 'wshelf', { face: -Math.PI / 2 }); O(31.3, 11.4, 0.8, 4.0, 2.0, 'wshelf', { face: -Math.PI / 2, tint: 1 });
O(26.8, 6.0, 1.3, 1.3, 0.75, 'plushbin', { toy: 'bear' }); O(26.6, 13.4, 1.0, 1.6, 0.8, 'mtable', { tint: 0 });
O(31.4, 17.4, 0.3, 2.4, 2.0, 'textile');
O(19.4, 20.9, 1.2, 1.2, 0.8, 'mbin', { tint: 1 }); O(24.6, 21.0, 1.2, 1.2, 0.8, 'mbin', { tint: 2 });
O(19.4, 10.4, 1.0, 1.6, 0.8, 'mtable', { tint: 1 }); O(19.4, 16.6, 1.3, 1.3, 0.75, 'plushbin', { toy: 'heart' });
for (const x of [13.7, 16.3, 21.0]) COL(x, 2.6, 0.7, 'lampstand', 1.7);
O(12.7, 9.2, 1.6, 2.2, 0.45, 'rugpile'); O(12.3, 15.2, 1.0, 1.2, 1.6, 'framestand');
O(13.4, 21.3, 1.4, 1.0, 1.2, 'plantstand'); O(16.9, 21.2, 0.9, 0.9, 1.5, 'hplant', { v: 0 }); O(15.5, 21.35, 0.8, 0.8, 1.7, 'hplant', { v: 1 });
for (const [n, label, x, z] of [[13, 'COOKING', 28.7, 3.6], [14, 'TABLEWARE', 28.7, 10.4], [15, 'TEXTILES', 28.7, 16.8], [16, 'BEDDING', 22.3, 19.6],
  [17, 'BATHROOM', 21.6, 13.6], [18, 'STORAGE', 21.6, 8.6], [19, 'LIGHTING', 18.7, 2.8], [20, 'RUGS', 14.6, 7.0], [21, 'FRAMES', 14.6, 12.6], [22, 'PLANTS', 14.6, 17.8]]) {
  DECOR.signs.push({ n, label, x, z });
}

// ---- セルフ倉庫（南の真ん中）：天井近くまである棚の列。通路の番号 ----
[-6.6, -2.2, 2.2, 6.6].forEach((x, i) => { O(x, 9, 1.1, 10, 3.8, 'rack', { tint: i }); DECOR.aisles.push({ n: 31 + i, x, z0: 4, z1: 14 }); });
for (const [x, z, r] of [[-5.2, 15.6, 0.2], [-1.0, 20.6, -0.1], [3.4, 15.4, 0.35], [7.6, 20.6, 0]]) O(x, z, 1.2, 1.0, 1.2, 'pallet', { rot: r });
O(-8.8, 1.6, 0.7, 1.4, 1.0, 'trolley'); O(9.3, 15.4, 0.7, 1.4, 1.0, 'trolley', { rot: 0.4 });
BENCHES.push({ x: 4, z: 21.62, w: 2.1, d: 0.6, face: Math.PI, style: 'plain' });

// ---- レジ（南西）：北は入口の通路、南はレジの列・ビストロ・出口 ----
part('x', 4.5, -31.85, -15);
for (const z of [7.5, 10.5, 13.5, 16.5]) O(-21, z, 3.2, 0.8, 0.95, 'checkout', { lane: Math.round((z - 4.5) / 3) });
O(-31.4, 10, 0.8, 3.0, 1.05, 'bistro');
COL(-27.2, 8.6, 0.7, 'hightable', 1.05); COL(-27.2, 12.4, 0.7, 'hightable', 1.05);
BENCHES.push({ x: -27, z: 21.62, w: 2.1, d: 0.6, face: Math.PI, style: 'plain' });
BENCHES.push({ x: -27.5, z: 4.92, w: 2.1, d: 0.6, face: 0, style: 'plain' });
O(-15.4, 7.2, 1.3, 1.3, 0.75, 'plushbin', { toy: 'heart' }); O(-15.4, 18.2, 1.3, 1.3, 0.75, 'plushbin', { toy: 'bear' });
O(-30.4, 3.5, 0.7, 0.5, 1.0, 'bagstand'); O(-13.2, 20.8, 0.7, 0.5, 1.0, 'bagstand');
O(-24.5, 1.0, 0.9, 0.9, 1.5, 'hplant', { v: 0 }); O(-31.2, 21.2, 0.8, 0.8, 1.2, 'hplant', { v: 2 });

// 床の通り道（矢印の向きに進む）
DECOR.path = [[-30.5, 2.3], [-26.9, 2.3], [-26.9, -18.3], [-22.9, -18.3], [-22.9, -2.6], [-15.9, -2.6], [-15.9, -18.5], [-11, -18.5],
  [8.4, -16.85], [8.4, -10.25], [-8.5, -10.25], [-8.5, -4.5], [11, -4.5], [13.2, -4.5], [13.2, -17.4], [29.8, -17.4], [29.8, -1.2], [29.1, 0.2],
  [29.1, 19.2], [22.2, 19.2], [22.2, 4.4], [15.5, 4.4], [15.5, 18], [11, 18], [-9.1, 18], [-9.1, 12], [-11, 12], [-26, 12], [-29.4, 15.4], [-30.6, 18.6]];
// 外の出入口（飾り）
DECOR.doors = [{ side: 'W', pos: 2.3, sign: 'entrance' }, { side: 'W', pos: 18.6, sign: 'exit' }];

// ---- 天井照明 ----
for (let x = -29; x < -12; x += 4) for (let z = -20; z < -1; z += 4.5) CEIL_LIGHTS.push({ x, z, kind: 'spot' });
for (let x = -8.5; x < 10; x += 4.5) for (const z of [-19.5, -12, -4.5]) CEIL_LIGHTS.push({ x, z, kind: 'spot' });
for (const x of [15.8, 20.2, 24.6]) for (const z of [-14.2, -9.8, -5.4]) CEIL_LIGHTS.push({ x, z, kind: 'pendant' });
for (const x of [14, 20, 26]) CEIL_LIGHTS.push({ x, z: -19, kind: 'panel' });
for (let x = 13.5; x < 32; x += 4.5) for (let z = 2.5; z < 22; z += 4.5) CEIL_LIGHTS.push({ x, z, kind: 'panel' });
for (const x of [-9.1, -4.4, 0, 4.4, 9.1]) for (const z of [3, 9, 15, 20]) CEIL_LIGHTS.push({ x, z, kind: 'ftube' });
for (let x = -29; x < -12; x += 4.5) for (const z of [2.3, 8, 12.5, 17, 20.5]) CEIL_LIGHTS.push({ x, z, kind: 'panel' });

// 自販機（ドリンク）
VENDING = [
  { x: -25.55, z: -11, face: -Math.PI / 2 },
  { x: 10.45, z: -11, face: -Math.PI / 2 },
  { x: 31.55, z: -18.6, face: -Math.PI / 2 },
  { x: -31.55, z: 6.4, face: Math.PI / 2 },
  { x: -10.45, z: 18.2, face: Math.PI / 2 },
  { x: 31.55, z: 20.4, face: -Math.PI / 2 },
];
finishMap('home');
}

buildLab();
buildHome();
useMap('lab');

// ---- ロビー（試合前の部屋：x -9〜9, z -6.5〜6.5。バックルーム風）----
export const LOBBY = { hw: 9, hd: 6.5 };
export const LOBBY_PC = { x: -3.5, z: 5.75, ax: -3.5, az: 4.6 };
// 遊び方の本（書見台）：はじめての人向けの説明を開く
export const LOBBY_BOOK = { x: 4.3, z: 5.55, ax: 4.3, az: 4.55 };
// 記録のタブレット（症状の記録はロビーのここでだけ見られる）
export const LOBBY_TABLET = { x: 6.6, z: 5.75, ax: 6.6, az: 4.75 };
export const LOBBY_BOXES = [
  { x: -3.5, z: 5.75, w: 2.2, d: 0.8, h: 0.78, kind: 'desk' },
  { x: -3.5, z: 6.25, w: 4.4, d: 0.5, h: 2.3, kind: 'tvwall' },
  { x: 6.3, z: -4.6, w: 2.4, d: 2.2, h: 1.3, kind: 'chairpile' },
  { x: -7.8, z: -5.7, w: 1.1, d: 1.1, h: 1.35, kind: 'ibc' },
  { x: -6.6, z: -5.7, w: 1.1, d: 1.1, h: 1.35, kind: 'ibc' },
  { x: 1.4, z: 5.4, w: 0.6, d: 0.6, h: 1.15, kind: 'pedestal' },
  { x: 4.3, z: 5.55, w: 0.7, d: 0.55, h: 1.1, kind: 'lectern' },
  { x: 6.6, z: 5.75, w: 0.5, d: 0.45, h: 1.1, kind: 'tabstand' },
  { x: 8.38, z: 2.2, w: 0.6, d: 2.1, h: 0.45, kind: 'bench', face: -Math.PI / 2 },
  { x: -8.4, z: 5.9, w: 1, d: 1, h: 1.2, kind: 'planter' },
  { x: 8.4, z: 5.9, w: 1, d: 1, h: 1.2, kind: 'planter' },
  { x: 0.8, z: -6.1, w: 0.9, d: 0.12, h: 1.6, kind: 'notice', face: 0 },
];

// ---- 判定 ----
// 箱は {x,z,w,d,h}。rot があれば y軸まわりに回した箱、round があれば丸い柱（直径 w）
// 世界の点 → 箱のローカル（中心からの、箱の向きにそった座標）
function boxLocal(b, x, z) {
  const dx = x - b.x, dz = z - b.z;
  if (!b.rot) return [dx, dz];
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  return [c * dx - s * dz, s * dx + c * dz];
}
// ローカルの向き → 世界の向き
function boxWorld(b, lx, lz) {
  if (!b.rot) return [lx, lz];
  const c = Math.cos(b.rot), s = Math.sin(b.rot);
  return [lx * c + lz * s, lz * c - lx * s];
}
export function inBox(x, z, b, pad = 0) {
  if (b.round) return Math.hypot(x - b.x, z - b.z) < b.w / 2 + pad;
  const [lx, lz] = boxLocal(b, x, z);
  return Math.abs(lx) < b.w / 2 + pad && Math.abs(lz) < b.d / 2 + pad;
}

// 円（半径r）を壁・障害物から押し出す。ignoreBench=trueならベンチ無視
// 大きく動くとき（蹴られて飛ぶ・滑り回る）は、細かく区切って壁を抜けないようにする
export function sweepCollide(x0, z0, x1, z1, r = CHAR_RADIUS, opts = {}) {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(d / 0.15));
  let x = x0, z = z0;
  for (let i = 1; i <= n; i++) [x, z] = collide(x + (x1 - x0) / n, z + (z1 - z0) / n, r, opts);
  return [x, z];
}
// 体の当たり判定：2人の中心がこの距離より近づかない
export const BODY_GAP = 0.6;
export function collide(x, z, r = CHAR_RADIUS, opts = {}) {
  const lobby = opts.map === 'lobby';
  const hw = lobby ? LOBBY.hw : HALF_W, hd = lobby ? LOBBY.hd : HALF_D;
  x = Math.max(-hw + r, Math.min(hw - r, x));
  z = Math.max(-hd + r, Math.min(hd - r, z));
  for (let iter = 0; iter < 2; iter++) {
    for (const b of (lobby ? LOBBY_BOXES : BOXES)) {
      if (opts.ignoreBench && b.kind === 'bench') continue;
      if (opts.y !== undefined && opts.y > b.h) continue;
      if (b.round) {
        // 丸い柱：中心から押し出す
        const dx = x - b.x, dz = z - b.z, d = Math.hypot(dx, dz), rr = b.w / 2 + r;
        if (d < rr) {
          if (d > 1e-6) { x = b.x + (dx / d) * rr; z = b.z + (dz / d) * rr; } else x = b.x + rr;
        }
        continue;
      }
      const hx = b.w / 2, hz = b.d / 2;
      const [lx, lz] = boxLocal(b, x, z);
      const cx = Math.max(-hx, Math.min(hx, lx));
      const cz = Math.max(-hz, Math.min(hz, lz));
      const dx = lx - cx, dz = lz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        let nx, nz;
        if (d2 > 1e-8) {
          const d = Math.sqrt(d2);
          nx = cx + (dx / d) * r; nz = cz + (dz / d) * r;
        } else {
          // 中心が箱の中：近い辺へ押し出す
          const px = hx - Math.abs(lx), pz = hz - Math.abs(lz);
          nx = lx; nz = lz;
          if (px < pz) nx = Math.sign(lx || 1) * (hx + r);
          else nz = Math.sign(lz || 1) * (hz + r);
        }
        const [wx, wz] = boxWorld(b, nx, nz);
        x = b.x + wx; z = b.z + wz;
      }
    }
  }
  return [x, z];
}

// 線分（x1,z1)-(x2,z2) が箱と交差するか（2D）。minH以上の高さの箱だけ
export function segmentBlocked(x1, z1, x2, z2, minH = 1.7, pad = 0) {
  for (const b of BOXES) {
    if (b.h < minH) continue;
    if (segBox(x1, z1, x2, z2, b, pad)) return true;
  }
  return false;
}

export function segBox(x1, z1, x2, z2, b, pad = 0) {
  if (b.round) {
    // 線分と円：中心から線分までの距離
    const ux = x2 - x1, uz = z2 - z1, l2 = ux * ux + uz * uz;
    const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((b.x - x1) * ux + (b.z - z1) * uz) / l2)) : 0;
    return Math.hypot(x1 + ux * t - b.x, z1 + uz * t - b.z) < b.w / 2 + pad;
  }
  if (b.rot) {
    // 箱のローカルに直して、中心0の箱として調べる
    [x1, z1] = boxLocal(b, x1, z1); [x2, z2] = boxLocal(b, x2, z2);
    b = { x: 0, z: 0, w: b.w, d: b.d };
  }
  const minX = b.x - b.w / 2 - pad, maxX = b.x + b.w / 2 + pad;
  const minZ = b.z - b.d / 2 - pad, maxZ = b.z + b.d / 2 + pad;
  let t0 = 0, t1 = 1;
  const dx = x2 - x1, dz = z2 - z1;
  const clip = (p, q) => {
    if (Math.abs(p) < 1e-12) return q >= 0;
    const r = q / p;
    if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; }
    else { if (r < t0) return false; if (r < t1) t1 = r; }
    return true;
  };
  return clip(-dx, x1 - minX) && clip(dx, maxX - x1) && clip(-dz, z1 - minZ) && clip(dz, maxZ - z1) && t0 <= t1;
}

// 3Dレイと箱の交差距離（なければInfinity）。外周の壁も含む
export function rayWallDist(ox, oy, oz, dx, dy, dz, maxT) {
  let best = maxT;
  const test = (minX, maxX, minY, maxY, minZ, maxZ) => {
    let t0 = 0, t1 = best;
    const ax = [[ox, dx, minX, maxX], [oy, dy, minY, maxY], [oz, dz, minZ, maxZ]];
    for (const [o, d, mn, mx] of ax) {
      if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) return; continue; }
      let ta = (mn - o) / d, tb = (mx - o) / d;
      if (ta > tb) [ta, tb] = [tb, ta];
      t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
      if (t0 > t1) return;
    }
    if (t0 < best) best = t0;
  };
  for (const b of BOXES) {
    if (b.round) {
      // 丸い柱：横から当たるところ（上下は柱の高さの中だけ）
      const ex = ox - b.x, ez = oz - b.z, R = b.w / 2;
      const A = dx * dx + dz * dz, B = 2 * (ex * dx + ez * dz), C = ex * ex + ez * ez - R * R;
      if (A < 1e-12) continue;
      const disc = B * B - 4 * A * C;
      if (disc < 0) continue;
      const t = (-B - Math.sqrt(disc)) / (2 * A);
      if (t >= 0 && t < best) { const y = oy + dy * t; if (y >= 0 && y <= b.h) best = t; }
      continue;
    }
    if (b.rot) {
      // ローカルに直したレイで調べる
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const lox = c * (ox - b.x) - s * (oz - b.z), loz = s * (ox - b.x) + c * (oz - b.z);
      const ldx = c * dx - s * dz, ldz = s * dx + c * dz;
      const sv = [ox, oz, dx, dz];
      ox = lox; oz = loz; dx = ldx; dz = ldz;
      test(-b.w / 2, b.w / 2, 0, b.h, -b.d / 2, b.d / 2);
      [ox, oz, dx, dz] = sv;
      continue;
    }
    test(b.x - b.w / 2, b.x + b.w / 2, 0, b.h, b.z - b.d / 2, b.z + b.d / 2);
  }
  // 床
  if (dy < 0) { const t = -oy / dy; if (t >= 0 && t < best) best = t; }
  return best;
}

export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function blockOf(x, z) {
  return BLOCKS.find((b) => b.id === zoneOf(x, z)) || BLOCKS[0];
}
