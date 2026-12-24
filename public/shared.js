// サーバーとブラウザの両方で使う定数・マップ・判定関数

export const TICK_HZ = 20;
export const WALK_SPEED = 2.25;     // 本物の人のきびきびした早歩き（m/秒。1分に約138歩）。NPCも同じ速さで歩く（2.55はジョギングの速さで不自然、1.8はふつうの歩き、2.05もまだ少しゆっくりに見えた）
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
  // 最後の保菌者が撃たれて終わったときは、締めのカメラ（スローモーションを入れて約5.5秒）のぶん結果の場面を長くする（結果画面はいつもどおり約10秒見られる）
  finaleTime: 5.5,
  // カウントダウンの前の間（秒）。試合の絵を初めて描くときにスマホが一瞬止まるので、その間に「3」が欠けないように、
  // カウントダウンの場面はこのぶん長くして、「3・2・1」は最後の3秒に出す
  countdownLead: 1.0,
  sneezeKnock: 1, sneezeRadius: 2.5, sneezeAt: 1.6,   // くしゃみの暴発でハクションとなる秒（動き・音・吹き飛ばし）
  kickCd: 1.2, kickRange: 1.4, kickKnock: 1.0,
  // キックが保菌者に当たると、人形のように脱力して吹っ飛ぶ：飛ぶ距離・飛んでいる秒数・起き上がるまでの秒数
  ragdollDist: 4.8, ragdollFly: 0.7, ragdollTime: 2.6,
};
// 飛び蹴り（ジャンプ中にキック。参考動画どおり）：秒数は押してから
//  air：前へ体を水平にして飛ぶ時間（この間に speed m/秒で約3m進み、air の終わりに床に落ちる）
//  slide：落ちてから前へすべる時間、land：丸まり終わる時刻、upAt：起き上がりはじめる時刻、end：終わり
//  reach：飛んでいる間、この距離（m）まで近づいた保菌者に当たる（ロビーではだれにでも）
export const FLYK = { air: 0.5, slide: 0.3, land: 0.8, upAt: 1.1, end: 2.6, speed: 6.5, reach: 1.0 };
// 席から立ち上がる（ユーザーの希望：0.5秒くらいかけて）：time 秒。体（腰の真下）は席から前へ fwd m 動く。
//  前かがみで腰を足の上へ出して立ち（0.44m）、最後に小さく1歩ずつ前へ（席の当たり判定の外＝0.66m まで）
//  立ち上がる間は動けない（main.js）。NPC・ボットも同じ（core.js の 'standup'）。姿は chars.js の standUpPose()
export const STAND = { time: 0.5, fwd: 0.66 };
const sm01 = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
// 立ち上がりの u（0〜1）で、体が席から前へ動いた距離（m）
export function standDist(u) { return 0.44 * sm01(u / 0.55) + (STAND.fwd - 0.44) * sm01((u - 0.5) / 0.45); }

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
  { id: 'meadow', name: '草原', en: 'MEADOW' },
];
// 今使っているマップの中身（useMap で入れかわる。ほかのファイルからは同じ名前で読める）
export let ZONES, BLOCKS, BOXES, DOORS, HEADERS, ARCS, ZONE_CUTS_X, ZONE_CUTS_Z, POOL, STAGE, CEIL_LIGHTS, BENCHES, SEATS, VENDING, DECOR;
export let MAP_ID = 'lab';
export const MAPS = {};
let CUR = { zoneOf: () => null };
export function zoneOf(x, z) { return CUR.zoneOf(x, z); }
// 地面の高さ（屋外マップ「草原」の丘）。屋内のマップはいつも0。人の y は「地面からの高さ」で、描くときにこれを足す
export function groundY(x, z) { return CUR.ground ? CUR.ground(x, z) : 0; }
export function hasGround() { return !!CUR.ground; }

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

// マップを作りはじめる（zoneFn：その点がどのエリアか、ground：地面の高さ。屋内はなし＝0）
function beginMap(zoneFn, ground = null) {
  BOXES = []; DOORS = []; HEADERS = []; ARCS = []; CEIL_LIGHTS = []; BENCHES = []; SEATS = []; VENDING = [];
  ZONES = {}; POOL = null; STAGE = null; ZONE_CUTS_X = []; ZONE_CUTS_Z = []; DECOR = {};
  CUR = { zoneOf: zoneFn, ground };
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
  BLOCKS = Object.entries(ZONES).map(([zid, z]) => ({ id: zid, name: z.name, en: z.en, x0: z.x0, x1: z.x1, z0: z.z0, z1: z.z1, poly: z.poly, lx: z.lx, lz: z.lz }));
  // 丘の上の物は、その足もとの高さ（y0）から立つ（弾の当たり判定に使う）
  if (CUR.ground) for (const b of BOXES) if (b.y0 === undefined) b.y0 = CUR.ground(b.x, b.z);
  MAPS[id] = { id, zoneOf: CUR.zoneOf, ground: CUR.ground, ZONES, BLOCKS, BOXES, DOORS, HEADERS, ARCS, ZONE_CUTS_X, ZONE_CUTS_Z, POOL, STAGE, CEIL_LIGHTS, BENCHES, SEATS, VENDING, DECOR };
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

// ============================================================
// マップ3「草原」（屋外。参考：OUTLIER の草原）
//  真ん中に鐘楼（ベルタワー）。まわりの丘の上に民家（中に入って隠れられる）。外周はコンクリートの壁、東西南北に大きな鉄の門。
//  丘の起伏があり見通しがよい（遠くから監視員に見られやすい）。広さはほかのマップと同じ（64m×44m）
//  エリア：真ん中の楕円が「鐘楼」、まわりを角度で5つに分ける（北＝画面の上＝ -z）
// ============================================================
const MZ = { rx: 12.5, rz: 9.2, cuts: [25, 95, 160, 215, 295], keys: ['sky', 'picnic', 'stall', 'gazebo', 'statue'] };
function meadowZone(x, z) {
  if ((x / MZ.rx) ** 2 + (z / MZ.rz) ** 2 < 1) return 'tower';
  let a = (Math.atan2(-z, x) * 180) / Math.PI;
  if (a < MZ.cuts[0]) a += 360;
  for (let i = MZ.cuts.length - 1; i >= 0; i--) if (a >= MZ.cuts[i]) return MZ.keys[i];
  return MZ.keys[0];
}
// 丘：楕円の小山。真ん中の平らな所（p：半径の割合）から、なめらかに0まで下がる。重なる所は高い方
const MOUNDS = [
  { x: 19, z: -14, rx: 9.5, rz: 7.5, h: 2.6, p: 0.5 },     // 空の家の丘（いちばん高い）
  { x: -12, z: -15.5, rx: 8.5, rz: 6.5, h: 2.0, p: 0.5 },  // ピクニック広場の丘の家
  { x: -23, z: 14.5, rx: 8.5, rz: 7, h: 2.0, p: 0.5 },     // 屋台の南の丘の家
  { x: -9, z: 16.5, rx: 7.5, rz: 5.5, h: 1.8, p: 0.5 },    // 東屋の西の丘の家
  { x: 15, z: 16.5, rx: 8, rz: 5.5, h: 1.8, p: 0.5 },      // 銅像の南の丘の家
  { x: 26, z: -6.5, rx: 5, rz: 3.8, h: 1.3, p: 0.22 },     // 車がささった小山
  { x: 7, z: -18, rx: 4.6, rz: 3.6, h: 1.4, p: 0.3 },      // 高い小屋の小山
  { x: -28.5, z: -5.2, rx: 3.6, rz: 2.8, h: 1.0, p: 0.2 }, // 西の小山
];
function meadowGround(x, z) {
  let y = 0;
  for (const m of MOUNDS) {
    const q = Math.hypot((x - m.x) / m.rx, (z - m.z) / m.rz);
    if (q >= 1) continue;
    const u = q <= m.p ? 1 : (1 - q) / (1 - m.p);
    const v = m.h * u * u * (3 - 2 * u);
    if (v > y) y = v;
  }
  return y;
}
// ミニマップのエリアの形（多角形）と名前の位置
function meadowZoneShapes() {
  const deg = Math.PI / 180;
  const ell = (a) => { const c = Math.cos(a * deg), s = Math.sin(a * deg), k = 1 / Math.hypot(c / MZ.rx, s / MZ.rz); return [c * k, -s * k]; };
  const edge = (a) => { const c = Math.cos(a * deg), s = Math.sin(a * deg), k = Math.min(HALF_W / Math.max(1e-6, Math.abs(c)), HALF_D / Math.max(1e-6, Math.abs(s))); return [c * k, -s * k]; };
  const corners = [[HALF_W, -HALF_D], [-HALF_W, -HALF_D], [-HALF_W, HALF_D], [HALF_W, HALF_D]].map(([x, z]) => [(Math.atan2(-z, x) * 180) / Math.PI, x, z]);
  const out = {};
  const ring = []; for (let a = 0; a < 360; a += 6) ring.push(ell(a));
  out.tower = ring;
  MZ.keys.forEach((k, i) => {
    const a0 = MZ.cuts[i], a1 = i + 1 < MZ.cuts.length ? MZ.cuts[i + 1] : MZ.cuts[0] + 360;
    const pts = [];
    for (let a = a0; a < a1; a += 5) pts.push(ell(a));
    pts.push(ell(a1), edge(a1));
    const cs = corners.map(([ca, x, z]) => [ca < a0 ? ca + 360 : ca, x, z]).filter(([ca]) => ca > a0 && ca < a1).sort((p, q) => q[0] - p[0]);
    for (const [, x, z] of cs) pts.push([x, z]);
    pts.push(edge(a0));
    out[k] = pts;
  });
  return out;
}
function buildMeadow() {
beginMap(meadowZone, meadowGround);
const SH = meadowZoneShapes();
const lab = (a, f) => { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); return [c * f, -s * f]; };
const Z = (name, en, k, a, f) => {
  const pts = SH[k], xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]);
  const [lx, lz] = k === 'tower' ? [0, 5.2] : lab(a, f);
  ZONES[k] = { name, en, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs), poly: pts, lx, lz };
};
Z('鐘楼', 'BELL TOWER', 'tower');
Z('空の家', 'SKY HOUSE', 'sky', 58, 20);
Z('ピクニック広場', 'PICNIC', 'picnic', 128, 21);
Z('屋台', 'FOOD STALL', 'stall', 187, 21);
Z('東屋', 'GAZEBO', 'gazebo', 255, 15.5);
Z('銅像', 'STATUE', 'statue', 340, 21);
const G = meadowGround;
DECOR = { mounds: MOUNDS, houses: [], ceils: [], roads: [], lamps: [], poles: [], fences: [], trees: [], grassSeed: 7, gates: [], signs: [], navPts: [] };

// ---- 真ん中：鐘楼と石の広場 ----
O(0, 0, 4.4, 4.4, 15, 'tower');
for (const [x, z, f] of [[-4.6, -6.9, 0], [4.6, -6.9, 0], [-4.6, 6.9, Math.PI], [4.6, 6.9, Math.PI]]) BENCHES.push({ x, z, w: 2.1, d: 0.6, face: f, style: 'park' });
O(-7.4, -2.6, 0.55, 0.55, 1.0, 'mbin'); O(7.4, 2.6, 0.55, 0.55, 1.0, 'mbin');

// ---- 道：鐘楼のまわりの環状の道と、東西の門へのアスファルト。南北は砂利の小道 ----
{
  const ring = []; for (let a = 0; a <= 360; a += 6) ring.push([Math.cos(a * Math.PI / 180) * 14.5, Math.sin(a * Math.PI / 180) * 10.5]);
  DECOR.roads.push({ pts: ring, w: 3.6, kind: 'asphalt', loop: true });
  DECOR.roads.push({ pts: [[14.3, 0], [20, 0.6], [26, -0.4], [32.5, 0]], w: 3.6, kind: 'asphalt' });
  DECOR.roads.push({ pts: [[-14.3, 0], [-20, -0.6], [-26, 0.4], [-32.5, 0]], w: 3.6, kind: 'asphalt' });
  DECOR.roads.push({ pts: [[0, -10.3], [0.4, -16], [0, -22.5]], w: 2.2, kind: 'gravel' });
  DECOR.roads.push({ pts: [[0, 10.3], [-0.4, 16], [0, 22.5]], w: 2.2, kind: 'gravel' });
}

// ---- 丘の上の民家（中に入れる）：壁は扉のすき間を空けて並べ、天井の高さを覚える（カメラが屋根を抜けないように）----
// doors：[辺, 辺の真ん中からのずれ]（N＝-z の辺、S＝+z、W＝-x、E＝+x）
function house(id, cx, cz, w, d, doors, opt = {}) {
  const y0 = G(cx, cz), h = opt.h || 2.9, th = 0.2;
  const gap = (side) => doors.filter((q) => q[0] === side).map((q) => [q[1], 1.4]);
  const line = (axis, at, from, to, gaps) => {
    const cuts = gaps.map(([c, gw]) => [c - gw / 2, c + gw / 2]).sort((a, b) => a[0] - b[0]);
    let a = from;
    for (const [g0, g1] of [...cuts, [to, to]]) {
      if (g0 - a > 0.15) {
        const mid = (a + g0) / 2, len = g0 - a;
        BOXES.push(axis === 'x' ? { x: mid, z: at, w: len, d: th, h, kind: 'hwall', y0, house: id } : { x: at, z: mid, w: th, d: len, h, kind: 'hwall', y0, house: id });
      }
      a = g1;
    }
    for (const [c] of gaps) {   // c はもう世界の座標。NPC の道：扉の真ん中と、その内と外（まっすぐ通れるように）
      DOORS.push(axis === 'x' ? { x: c, z: at } : { x: at, z: c });
      for (const o of [-0.95, 0.95]) DECOR.navPts.push(axis === 'x' ? { x: c, z: at + o } : { x: at + o, z: c });
    }
  };
  const x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
  line('x', z0, x0, x1, gap('N').map(([c, gw]) => [cx + c, gw]));
  line('x', z1, x0, x1, gap('S').map(([c, gw]) => [cx + c, gw]));
  line('z', x0, z0 + th / 2, z1 - th / 2, gap('W').map(([c, gw]) => [cz + c, gw]));
  line('z', x1, z0 + th / 2, z1 - th / 2, gap('E').map(([c, gw]) => [cz + c, gw]));
  // 屋根：棟（てっぺんの線）は長い辺にそう（roofYaw があれば向きを変える）。見た目の壁の高さ wallTop と屋根の高さ rise
  const ridgeX = (w >= d) !== !!opt.roofYaw, span = ridgeX ? d : w, wallTop = y0 + (opt.tall ? 5.6 : h), rise = 0.5 * (span / 2 + 0.4);
  DECOR.houses.push({ id, x: cx, z: cz, w, d, y: y0, h, doors, color: opt.color || 0, tall: !!opt.tall, ridgeX, wallTop, rise });
  // 天井から屋根のてっぺんまで：カメラはここに入らない・弾もここで止まる
  DECOR.ceils.push({ x0, x1, z0, z1, y: y0 + 2.75, top: wallTop + rise + 0.3 });
  return { x0, x1, z0, z1, y0 };
}
// 家の中の物（当たり判定あり）
const inside = (k, x, z, w, d, h, extra = {}) => O(x, z, w, d, h, k, { y0: G(x, z), ...extra });
{
  // 空の家（北東のいちばん高い丘・2階建ての見た目。中は1階だけ）
  const H = house('sky', 19, -14, 7.0, 5.6, [['W', 0.6], ['E', -0.9]], { color: 0, tall: true, h: 2.9 });
  inside('htable', 20.4, -14.3, 1.3, 0.8, 0.76); inside('hshelf', 21.2, -16.4, 1.8, 0.42, 1.9); inside('hshelf', 16.2, -16.4, 1.2, 0.42, 1.2, { tint: 1 });
  BENCHES.push({ x: 18.3, z: -11.66, w: 2.1, d: 0.6, face: Math.PI, style: 'sofa', tint: 2 });
  O(16.4, -10.6, 0.3, 0.3, 1.15, 'mailbox', { face: Math.PI / 2 });
  // ピクニック広場の丘の家
  house('picnic', -12, -15.5, 6.4, 5.2, [['S', 0.5], ['W', -0.6]], { color: 1 });
  inside('htable', -11.4, -15.0, 1.2, 0.8, 0.76); inside('hshelf', -10.0, -17.75, 1.6, 0.42, 1.9, { tint: 2 });
  BENCHES.push({ x: -13.0, z: -17.66, w: 2.1, d: 0.6, face: 0, style: 'sofa', tint: 4 });
  O(-10.2, -12.3, 0.3, 0.3, 1.15, 'mailbox', { face: Math.PI });
  // 屋台の南の丘の家
  house('stallh', -23, 14.5, 6.4, 5.2, [['E', -0.4], ['W', 0.7]], { color: 2, roofYaw: Math.PI / 2 });
  inside('htable', -22.4, 15.2, 1.2, 0.8, 0.76); inside('hshelf', -23.2, 16.75, 1.8, 0.42, 1.9);
  BENCHES.push({ x: -24.4, z: 12.36, w: 2.1, d: 0.6, face: 0, style: 'sofa', tint: 1 });
  O(-19.1, 12.6, 0.3, 0.3, 1.15, 'mailbox', { face: Math.PI / 2 });
  // 東屋の西の丘の家
  house('gazh', -9, 16.5, 6.0, 4.8, [['N', 0.4], ['W', 0.3]], { color: 3 });
  inside('htable', -9.0, 16.3, 1.2, 0.8, 0.76); inside('hshelf', -7.0, 18.55, 1.4, 0.42, 1.9, { tint: 1 });
  BENCHES.push({ x: -10.6, z: 18.44, w: 2.1, d: 0.6, face: Math.PI, style: 'sofa', tint: 3 });
  O(-7.2, 13.6, 0.3, 0.3, 1.15, 'mailbox', { face: Math.PI });
  // 銅像の南の丘の家
  house('stath', 15, 16.5, 6.0, 4.8, [['N', -0.5], ['E', 0.4]], { color: 4 });
  inside('htable', 15.0, 16.2, 1.2, 0.8, 0.76); inside('hshelf', 16.0, 18.55, 1.6, 0.42, 1.9, { tint: 2 });
  BENCHES.push({ x: 13.3, z: 18.44, w: 2.1, d: 0.6, face: Math.PI, style: 'sofa', tint: 0 });
  O(12.6, 13.6, 0.3, 0.3, 1.15, 'mailbox', { face: Math.PI });
}

// ---- 空の家：高い柱の上の小屋（見た目と柱だけ。上には登れない）・送電の鉄塔 ----
for (const [x, z] of [[5.6, -19.2], [8.4, -19.2], [5.6, -16.6], [8.4, -16.6]]) COL(x, z, 0.24, 'stilt', 5.2);
DECOR.stiltHouse = { x: 7, z: -17.9, w: 3.4, d: 3.0, y: G(7, -17.9) + 5.2 };
O(27.8, -17.5, 3.0, 3.0, 16, 'pylon');

// ---- ピクニック広場（北西）：テーブル・木・バーベキュー・敷物 ----
for (const [x, z, r] of [[-25.5, -15.2, 0.2], [-21.6, -10.8, -0.3], [-27.2, -9.6, 0.5]]) O(x, z, 2.0, 1.7, 0.78, 'ptable', { rot: r });
for (const [x, z] of [[-30.2, -19.6], [-19.8, -20.4], [-30.4, -13.4], [-17.6, -7.6]]) COL(x, z, 0.55, 'tree', 6.5);
O(-28.6, -16.8, 0.9, 0.6, 1.0, 'bbq');
BENCHES.push({ x: -23.2, z: -19.4, w: 2.1, d: 0.6, face: 0, style: 'park' });

// ---- 屋台（西）：道ぞいの屋台とキッチンカー・テーブル ----
O(-25.2, 5.4, 3.0, 2.0, 2.6, 'stall', { face: Math.PI, tint: 0 });
O(-20.4, 5.4, 3.0, 2.0, 2.6, 'stall', { face: Math.PI, tint: 1 });
O(-18.4, -5.0, 4.6, 2.1, 2.7, 'ftruck', { face: 0 });
for (const [x, z] of [[-22.8, 8.8], [-18.2, 9.4], [-27.4, 8.6]]) COL(x, z, 0.8, 'ftable', 1.05);
O(-14.6, -7.4, 1.0, 0.8, 1.3, 'ybox'); O(-29.6, 2.9, 0.55, 0.55, 1.0, 'mbin');

// ---- 東屋（南）：木の東屋（柱・手すり・中にベンチ）と白い柵 ----
{
  const gx = 5, gz = 15.2, R = 2.5;
  for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; COL(gx + Math.cos(a) * R, gz + Math.sin(a) * R, 0.28, 'gpost', 3.0); }
  for (let i = 0; i < 6; i++) {
    if (i === 4 || i === 1) continue;   // 北と南の入口（柱のあいだがまっすぐ空く）
    const a0 = (i / 6) * Math.PI * 2, a1 = a0 + Math.PI / 3;
    segWall(gx + Math.cos(a0) * R, gz + Math.sin(a0) * R, gx + Math.cos(a1) * R, gz + Math.sin(a1) * R, 'grail', { h: 0.9 });
  }
  // ベンチは西と東の手すりに背中をつける（うしろにすき間を作らない）
  BENCHES.push({ x: gx - 1.5, z: gz, w: 0.6, d: 1.6, face: Math.PI / 2, style: 'park' });
  BENCHES.push({ x: gx + 1.5, z: gz, w: 0.6, d: 1.6, face: -Math.PI / 2, style: 'park' });
  DECOR.gazebo = { x: gx, z: gz, r: R };
}
for (const [x0, z0, x1, z1] of [[-7.4, 21.2, -4.4, 21.2], [8.6, 21.0, 9.8, 18.6], [-19.0, 19.8, -16.0, 21.2]]) segWall(x0, z0, x1, z1, 'pfence', { h: 0.95 });

// ---- 銅像（東）：台の上の銅像・天球儀・ベンチ・車がささった小山 ----
O(24.5, 7.2, 2.2, 2.2, 1.3, 'statue');
COL(20.6, 4.2, 0.7, 'globe', 2.8);
BENCHES.push({ x: 24.5, z: 10.4, w: 2.1, d: 0.6, face: Math.PI, style: 'park' });
O(26.0, -6.8, 1.9, 1.7, 2.6, 'scar');
O(28.6, 16.2, 3.0, 3.0, 16, 'pylon');

// ---- 街灯・電柱・道路標識・ごみ箱・黄色い箱 ----
for (const [x, z] of [[11.2, -6.6], [-11.2, 6.6], [16.6, 2.6], [-16.6, -2.6], [26, 2.6], [-26, -2.6], [2.4, -13.4], [-2.4, 13.4]]) { COL(x, z, 0.2, 'lamp', 4.6); DECOR.lamps.push({ x, z }); }
{
  const ps = [];
  for (let a = 20; a < 360; a += 52) ps.push([Math.cos(a * Math.PI / 180) * 17.6, Math.sin(a * Math.PI / 180) * 12.9]);
  for (const [x, z] of ps) COL(x, z, 0.3, 'ppole', 7.4);
  DECOR.poles = ps;
}
for (const [x, z, r] of [[11.6, 6.2, -0.6], [-11.6, -6.2, 2.5], [29.6, 2.8, 3.14]]) { COL(x, z, 0.12, 'rsign', 2.4); BOXES[BOXES.length - 1].face = r; }
for (const [x, z] of [[9.8, -8.6], [-27.2, 19.6], [21.2, -2.8], [-6.4, -12.4]]) O(x, z, 1.0, 0.8, 1.3, 'ybox');

// 自販機（各エリアに1台）
VENDING = [
  { x: -6.9, z: -4.0, face: Math.PI / 2 },
  { x: 31.55, z: -10.6, face: -Math.PI / 2 },
  { x: -31.55, z: -17.4, face: Math.PI / 2 },
  { x: -31.55, z: 5.6, face: Math.PI / 2 },
  { x: -2.6, z: 21.55, face: Math.PI },
  { x: 31.55, z: 11.4, face: -Math.PI / 2 },
];
// 外周の門（飾り。開かない）
DECOR.gates = [{ side: 'N', pos: 0 }, { side: 'S', pos: 0 }, { side: 'W', pos: 0 }, { side: 'E', pos: 0 }];
finishMap('meadow');
}

buildLab();
buildHome();
buildMeadow();
useMap('lab');

// ---- ポイントとショップ（ユーザーの希望。2026-12-23）----
// ポイントは試合が終わるとサーバーが計算する（core.js の awardPoints）。たまったポイントで、ロビーのお店（LOBBY_SHOP）の物を買う。
//  買った物とポイントはサーバーが署名して端末に保存（書きかえるとつかえない）。引きつぎコードで別の端末へ移せる
export const PTS = {
  aliveRate: 0.5,     // 保菌者：生きのこった1秒ごと（5分で150）
  nearRate: 0.5,      // 監視員の近く（RULES.nearWatcher m 以内）にいた1秒ごと
  viewRate: 0.5,      // 監視員の視界に入っていた1秒ごと（近くと同時なら両方）
  riskyRelief: 0.6,   // 監視員の近く・視界の中で発散して、ゲージを1%へらすごと（バレそうな発散）
  burst: 30,          // 暴発1回
  caughtK: 0.5,       // 撃破されたら、ためたポイントの50%
  wTime: 0.25,        // 監視員：見はった1秒ごと（5分で75）
  wCatch: 80,         // 監視員：保菌者を1人撃破
  wLoseK: 0.75,       // 監視員が負けたら75%（勝ちは100%）
  practiceK: 0.3,     // 1人の練習（ボット相手）は3割
};
// お店の品物の種類（slot＝つける場所。種類ごとに1つ）。症状の見た目は売らない（ユーザーの希望）
export const SHOP_CATS = [
  { id: 'title', name: '称号', note: 'ロビー・名前・結果に出る' },
  { id: 'la', name: 'ロビーの帽子', note: 'ロビーでだけ見える（試合では NPC と同じ姿）' },
  { id: 'wa', name: '監視員の装備', note: '監視員のとき、試合でも見える' },
  { id: 'ws', name: '銃', note: '監視員の麻酔銃。銃の形と色・弾の色・弾け方・音が変わる（絵を押すと音を聞ける）' },
];
// 品物：id（短い英数字。保存するので変えない）・cat・name・price
export const SHOP = [
  { id: 't1', cat: 'title', name: 'かくれんぼ名人', price: 150 },
  { id: 't2', cat: 'title', name: '無症状', price: 200 },
  { id: 't3', cat: 'title', name: '鉄の我慢', price: 250 },
  { id: 't4', cat: 'title', name: 'ガスもれ注意', price: 300 },
  { id: 't5', cat: 'title', name: '歩く電球', price: 300 },
  { id: 't6', cat: 'title', name: 'ムーンウォーカー', price: 300 },
  { id: 't7', cat: 'title', name: '名監視員', price: 350 },
  { id: 't8', cat: 'title', name: '百発百中', price: 450 },
  { id: 't9', cat: 'title', name: '伝説の保菌者', price: 800 },
  { id: 't10', cat: 'title', name: 'THE LIAR', price: 1200 },
  // 2026-12-24 にふやした（ユーザー：「ショップの売るものを今の倍くらいに」）
  { id: 't11', cat: 'title', name: 'NPCのふり', price: 150 },
  { id: 't12', cat: 'title', name: '自販機の常連', price: 200 },
  { id: 't13', cat: 'title', name: 'くしゃみ大魔王', price: 250 },
  { id: 't14', cat: 'title', name: '拍手喝采', price: 250 },
  { id: 't15', cat: 'title', name: '飛び蹴り師範', price: 350 },
  { id: 't16', cat: 'title', name: '見逃しません', price: 350 },
  { id: 't17', cat: 'title', name: '完全犯罪', price: 450 },
  { id: 't18', cat: 'title', name: '最後のひとり', price: 600 },
  { id: 't19', cat: 'title', name: '防護服の王', price: 900 },
  { id: 't20', cat: 'title', name: 'LIAR OF THE YEAR', price: 1500 },
  { id: 'la1', cat: 'la', name: 'パーティー帽', price: 200 },
  { id: 'la2', cat: 'la', name: 'ねこみみ', price: 300 },
  { id: 'la3', cat: 'la', name: 'ヘッドホン', price: 300 },
  { id: 'la4', cat: 'la', name: '花かんむり', price: 400 },
  { id: 'la5', cat: 'la', name: '天使の輪', price: 500 },
  { id: 'la6', cat: 'la', name: '王冠', price: 700 },
  { id: 'la7', cat: 'la', name: 'サンタ帽', price: 250 },
  { id: 'la8', cat: 'la', name: 'サングラス', price: 300 },
  { id: 'la9', cat: 'la', name: 'あくまのつの', price: 400 },
  { id: 'la10', cat: 'la', name: 'プロペラ帽', price: 450 },
  { id: 'la11', cat: 'la', name: 'シルクハット', price: 550 },
  { id: 'la12', cat: 'la', name: 'アフロ', price: 800 },
  { id: 'wa1', cat: 'wa', name: 'ヘッドセット', price: 250 },
  { id: 'wa2', cat: 'wa', name: '警察帽', price: 350 },
  { id: 'wa3', cat: 'wa', name: 'アンテナ', price: 350 },
  { id: 'wa4', cat: 'wa', name: '酸素ボンベ', price: 450 },
  { id: 'wa5', cat: 'wa', name: '肩の回転灯', price: 650 },
  { id: 'wa6', cat: 'wa', name: '保安官バッジ', price: 250 },
  { id: 'wa7', cat: 'wa', name: '金の肩章', price: 300 },
  { id: 'wa8', cat: 'wa', name: 'ベレー帽', price: 350 },
  { id: 'wa9', cat: 'wa', name: '暗視ゴーグル', price: 500 },
  { id: 'wa10', cat: 'wa', name: 'ジェットパック', price: 800 },
  // 銃（ユーザーの希望「武器によって音やエフェクトも色も変えて」）：銃の色・弾の色と弾け方（main.js の SHOT_PAL）・撃つ音と弾ける音（snd。audio.js）
  { id: 'ws1', cat: 'ws', name: 'レッド', sub: 'ほのおの弾', snd: 'red', price: 300 },
  { id: 'ws2', cat: 'ws', name: 'ミリタリー', sub: 'どくガスの弾', snd: 'military', price: 300 },
  { id: 'ws3', cat: 'ws', name: 'シルバー', sub: 'こおりの弾', snd: 'silver', price: 500 },
  { id: 'ws4', cat: 'ws', name: 'ネオン', sub: 'にじ色の弾', snd: 'neon', price: 600 },
  { id: 'ws5', cat: 'ws', name: 'ゴールド', sub: '金色の弾', snd: 'gold', price: 800 },
  { id: 'ws6', cat: 'ws', name: 'アクア', sub: 'みずの弾', snd: 'aqua', price: 350 },
  { id: 'ws7', cat: 'ws', name: 'サクラ', sub: '花びらの弾', snd: 'sakura', price: 450 },
  { id: 'ws8', cat: 'ws', name: 'ピンク', sub: 'ハートの弾', snd: 'pink', price: 500 },
  { id: 'ws9', cat: 'ws', name: 'ハナビ', sub: '花火の弾', snd: 'hanabi', price: 650 },
  { id: 'ws10', cat: 'ws', name: 'シャドウ', sub: 'やみの弾', snd: 'shadow', price: 1000 },
];
// 前の「弾のエフェクト」（wf1〜5）は銃にまとめた。持っていた人は近い銃に入れかえる（もう持っている銃なら、その値段のポイントを返す）
//  [入れかえる銃, 前の値段]。core.js の walletParse が使う
export const SHOP_OLD = { wf1: ['ws3', 300], wf2: ['ws4', 400], wf3: ['ws5', 500], wf4: ['ws4', 600], wf5: ['ws3', 700] };
export const SHOP_BY_ID = Object.fromEntries(SHOP.map((it) => [it.id, it]));
// 品物をつける場所（財布の e のキー）
export const shopSlot = (it) => it.cat;

// ---- ロビー（試合前の部屋：x -9〜9, z -6.5〜6.5。バックルーム風）----
export const LOBBY = { hw: 9, hd: 6.5 };
export const LOBBY_PC = { x: -3.5, z: 5.75, ax: -3.5, az: 4.6 };
// 遊び方の本（書見台）：はじめての人向けの説明を開く
export const LOBBY_BOOK = { x: 4.3, z: 5.55, ax: 4.3, az: 4.55 };
// 記録のタブレット（症状の記録はロビーのここでだけ見られる）
export const LOBBY_TABLET = { x: 6.6, z: 5.75, ax: 6.6, az: 4.75 };
// ショップ（西の壁に埋めこんだ売り場。ポイントで品物を買う・つける）：壁に穴（z0〜z1・高さ oh）をあけ、奥（back まで）に品物の棚、
//  手前にカウンター（当たり判定は LOBBY_BOXES の 'shop'）。top：中の天井。ax・az：カウンターの前（ここで「行動」）
export const LOBBY_SHOP = { x: -9, z: -2.9, ax: -7.8, az: -2.9, z0: -4.45, z1: -1.35, oh: 2.6, back: -10.9, top: 2.95 };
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
  { x: -8.8, z: -2.9, w: 0.4, d: 3.1, h: 1.05, kind: 'shop' },   // ショップのカウンター（部屋にはみ出した所）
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
  // 丘（草原）：目の高さどうしを結んだ線が、とちゅうの地面の下に入ったら見えない
  if (CUR.ground) {
    const g = CUR.ground, ya = g(x1, z1) + 1.5, yb = g(x2, z2) + 1.5, L = Math.hypot(x2 - x1, z2 - z1), n = Math.ceil(L / 0.6);
    for (let i = 1; i < n; i++) { const t = i / n; if (g(x1 + (x2 - x1) * t, z1 + (z2 - z1) * t) > ya + (yb - ya) * t - 0.15) return true; }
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
      if (t >= 0 && t < best) { const y = oy + dy * t, y0 = b.y0 || 0; if (y >= y0 && y <= y0 + b.h) best = t; }
      continue;
    }
    const y0 = b.y0 || 0;
    if (b.rot) {
      // ローカルに直したレイで調べる
      const c = Math.cos(b.rot), s = Math.sin(b.rot);
      const lox = c * (ox - b.x) - s * (oz - b.z), loz = s * (ox - b.x) + c * (oz - b.z);
      const ldx = c * dx - s * dz, ldz = s * dx + c * dz;
      const sv = [ox, oz, dx, dz];
      ox = lox; oz = loz; dx = ldx; dz = ldz;
      test(-b.w / 2, b.w / 2, y0, y0 + b.h, -b.d / 2, b.d / 2);
      [ox, oz, dx, dz] = sv;
      continue;
    }
    test(b.x - b.w / 2, b.x + b.w / 2, y0, y0 + b.h, b.z - b.d / 2, b.z + b.d / 2);
  }
  // 家の天井と屋根（草原）：屋根の上から撃っても中の人には当たらない
  if (CUR.ground && DECOR && DECOR.ceils) for (const c of DECOR.ceils) test(c.x0, c.x1, c.y, c.top || c.y + 2, c.z0, c.z1);
  // 床（屋外のマップは丘の地面：少しずつ進んで、地面より下に入ったところ）
  if (CUR.ground) {
    let prev = 0;
    for (let t = 0.25; t < best; t += 0.25) {
      const x = ox + dx * t, z = oz + dz * t;
      if (oy + dy * t < CUR.ground(x, z)) { best = Math.max(prev, t - 0.25); break; }
      prev = t;
    }
  } else if (dy < 0) { const t = -oy / dy; if (t >= 0 && t < best) best = t; }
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
