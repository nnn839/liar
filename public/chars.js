// 防護服キャラクターの組み立てとポーズ
import { Xf, M4 } from './gl.js';
import { drunkLurch, FLYK, WALK_SPEED, DASH_SPEED, STAND, standDist } from './shared.js';
import { BODY, QP } from './bodymesh.js';
import { boneXfs, restInverse, NB, HIP, SHO, UPPER, WRIST, HEAD_K, THIGH, ANKLE, HIP_X, CLAV } from './skel.js';
import { MOTIONS, MOTION_FPS, MOTION_CH, MOTION_SCALE } from './motions.js';

// ---- 本物の人の動き（CMU モーションキャプチャを dev/tools/mocap.py で LIAR の骨に移したもの） ----
const MO = {};
function motion(name) {
  if (MO[name] !== undefined) return MO[name];
  const m = MOTIONS[name];
  if (!m) return (MO[name] = null);
  // d：チャンネルごとに n こ、1つ前のこまからの差（整数）。足し合わせて元にもどす
  const n = m.n, ch = {};
  MOTION_CH.forEach((c, k) => {
    const sc = MOTION_SCALE[c] || 1000, a = new Float32Array(n);
    let v = 0;
    for (let f = 0; f < n; f++) { v += m.d[k * n + f]; a[f] = v / sc; }
    ch[c] = a;
  });
  return (MO[name] = { n, loop: m.loop, fps: m.fps || MOTION_FPS, dur: (n - 1) / (m.fps || MOTION_FPS), ch, list: MOTION_CH.map((c) => ch[c]) });
}
export const motionDur = (name) => { const m = motion(name); return m ? m.dur : 0; };
// P に動きを入れる。t：秒（くり返す動きは1周期を回る）、phase：0〜1 の位相（歩き・走りは進んだ距離から）
//  w：まぜる強さ（1＝そのまま、0＝今の P のまま）。part：'upper' なら上半身だけ（歩きながらの踊りなど）
// チャンネルの並び（MOTION_CH の何番目か）。P の名前 → データの番号
const CI = {}; MOTION_CH.forEach((c, k) => { CI[c] = k; });
const MP_ROOT = ['x', 'y', 'z', 'spin', 'roll', 'pitch'].map((c) => [c, CI[c]]);
const mpGroup = (list) => list.map(([key, pre, len]) => [key, len, Array.from({ length: len }, (_, k) => CI[pre + k])]);
const MP_LIMB = mpGroup([['ll', 'll', 4], ['rl', 'rl', 4], ['lf', 'lf', 2], ['rf', 'rf', 2]]);
const MP_UP = mpGroup([['chest', 'ch', 3], ['head', 'h', 3], ['la', 'la', 4], ['ra', 'ra', 4], ['lc', 'lc', 2], ['rc', 'rc', 2], ['lh', 'lh', 3], ['rh', 'rh', 3]]);
const CI_TW = CI.twist, CI_SD = CI.side, CI_LN = CI.lean, CI_PT = CI.pitch;
const MP_NO = {};
// スローモーションの間は、こまとこまの間を前後のこまも使った曲線（Catmull-Rom）でつなぐ（main.js の setMotionCubic）。
//  ふつうの速さでは直線でつないでも目立たないが、7分の1の速さでは こまごとに動きの速さが変わって「かくかく」見えた
let MP_CUBIC = false, mpH = null;
export function setMotionCubic(v) { MP_CUBIC = !!v; }
// 直線のかわりに使う：a[i]→a[j] の間の u の所（i0・j1 は前後のこま）
const mpCR = (a, i0, i, j, j1, u) => {
  const p0 = a[i0], p1 = a[i], p2 = a[j], p3 = a[j1];
  return p1 + 0.5 * u * (p2 - p0 + u * (2 * p0 - 5 * p1 + 4 * p2 - p3 + u * (3 * (p1 - p2) + p3 - p0)));
};
export function motionPose(P, name, t, o = MP_NO) {
  const m = motion(name);
  if (!m) return false;
  const n = m.n, L = m.list;
  let f = o.phase !== undefined ? o.phase * (n - 1) : t * m.fps;
  if (m.loop) f = ((f % (n - 1)) + (n - 1)) % (n - 1); else f = Math.max(0, Math.min(n - 1, f));
  const i = Math.floor(f), u = f - i, j = Math.min(i + 1, n - 1);
  if (MP_CUBIC && n > 3 && u > 0) {
    // 前後のこま（くり返す動きは、終わりのこま＝はじめのこまとしてつなぐ）
    const i0 = i > 0 ? i - 1 : m.loop ? n - 2 : 0, j1 = j < n - 1 ? j + 1 : m.loop ? 1 : n - 1;
    mpH = (a) => mpCR(a, i0, i, j, j1, u);
  } else mpH = null;
  const w = o.w === undefined ? 1 : o.w;
  const upper = o.part === 'upper', lower = o.part === 'lower';
  const groups = upper ? null : MP_LIMB;
  if (!upper) {
    P.pivot = HIP;
    for (let g = 0; g < 6; g++) { const [c, k] = MP_ROOT[g], a = L[k], x = P[c] || 0; P[c] = x + (mpV(a, i, j, u) - x) * w; }
    mpFill(P, groups, L, i, j, u, w);
  }
  if (lower) return true;
  let a = L[CI_TW], x = P.twist || 0; P.twist = x + (mpV(a, i, j, u) - x) * w;
  a = L[CI_SD]; x = P.side || 0; P.side = x + (mpV(a, i, j, u) - x) * w;
  a = L[CI_LN]; let ln = mpV(a, i, j, u);
  // fold：上半身だけのとき、腰の前後の傾きを胸の傾きに足す（座った人の上半身など）
  if (upper && o.fold) { a = L[CI_PT]; ln += mpV(a, i, j, u); }
  x = P.lean || 0; P.lean = x + (ln - x) * w;
  mpFill(P, MP_UP, L, i, j, u, w);
  return true;
}
const mpV = (a, i, j, u) => (mpH ? mpH(a) : a[i] + (a[j] - a[i]) * u);
function mpFill(P, groups, L, i, j, u, w) {
  for (let g = 0; g < groups.length; g++) {
    const [key, len, idx] = groups[g];
    let a = P[key];
    if (!a) a = P[key] = len === 4 ? [0, 0, 0, 0] : len === 3 ? [0, 0, 0] : [0, 0];
    else if (a.length < len) { a = P[key] = a.concat(len - a.length === 1 ? [0] : len - a.length === 2 ? [0, 0] : [0, 0, 0]); }
    for (let k = 0; k < len; k++) { const c = L[idx[k]], x = a[k] || 0; a[k] = x + (mpV(c, i, j, u) - x) * w; }
  }
}
// 動きのデータを、くり返し使う（くり返しでない動きは、終わりとはじめを fade 秒でまぜてつなぐ）
function cyc(P, name, t, o = {}) {
  const d = motionDur(name);
  if (!d) return false;
  const fade = o.fade === undefined ? 0.35 : o.fade, len = d - fade;
  const u = ((t % len) + len) % len;
  if (u < fade && t >= fade) {
    motionPose(P, name, len + u, o);
    return motionPose(P, name, u, { ...o, w: (o.w === undefined ? 1 : o.w) * ease(u / fade) });
  }
  return motionPose(P, name, u, o);
}
// ゲームの秒 → 動きの秒（keys：[[ゲームの秒, 動きの秒], ...] の間を直線で）
function warp(t, keys) {
  if (t <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    const [a, x] = keys[i - 1], [b, y] = keys[i];
    if (t <= b) return x + (y - x) * (t - a) / (b - a);
  }
  return keys[keys.length - 1][1];
}
// 2つのポーズをまぜる（P ← P と Q の間。k＝0 で P のまま、1 で Q）
function mixPose(P, Q, k) {
  for (const n of ['y', 'pitch', 'pivot', 'x', 'z', 'lean', 'twist', 'side', 'inflate', 'jitter']) {
    if (Q[n] !== undefined) P[n] = lerp(P[n] || 0, Q[n], k);
  }
  for (const n of ['roll', 'spin']) {
    if (Q[n] === undefined) continue;
    let d = Q[n] - (P[n] || 0);
    while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2;
    P[n] = (P[n] || 0) + d * k;
  }
  for (const n of ['head', 'la', 'ra', 'll', 'rl', 'chest', 'lc', 'rc', 'lf', 'rf', 'lh', 'rh']) {
    const a = P[n] || [], b = Q[n] || [];
    if (!P[n] && !Q[n]) continue;
    const len = Math.max(a.length, b.length);
    const r = [];
    for (let i = 0; i < len; i++) r.push(lerp(a[i] || 0, b[i] || 0, k));
    P[n] = r;
  }
  for (const n of ['can', 'fingL', 'fingR', 'strong']) if (Q[n] !== undefined && k > 0.5) P[n] = Q[n];
  return P;
}
// 腕を自分で決めるとき：動きのデータの肩（鎖骨）・手首の動きを消す
function armsOwn(P, side, k = 1) {
  const f = (a) => (a && k < 1 ? a.map((v) => v * (1 - k)) : null);
  if (side !== 'r') { P.lc = f(P.lc); P.lh = f(P.lh); }
  if (side !== 'l') { P.rc = f(P.rc); P.rh = f(P.rh); }
}
// 腕を目の形へ（k＝0 で今の腕のまま、1 で目の形）
const toArm = (a, b, k) => [0, 1, 2, 3].map((i) => lerp((a && a[i]) || 0, b[i] || 0, k));
// 立ち止まっているときの動き（待つ人）の時刻。人ごとにずらす（NPC も保菌者も同じ）
const idleT = (ch, t) => (ch && ch.clock !== undefined ? ch.clock : t) + (ch ? idNum(ch.id) * 0.37 : 0);

// 保菌者・NPC はベージュ、監視員は赤
// ゴムの防護服（黄土色）。監視員は赤。プラスチックのような強い光の点・写り込みはおさえて、
// ぼんやり広いつやにする（gl.js の rub：近くの人は表面の細かいざらつきも）
const SUIT = {
  y: { c: [0.68, 0.46, 0.24], s: 0.5, h: 30, r: 0.11, b: 0.07, ao: 1 },
  r: { c: [0.76, 0.1, 0.06], s: 0.5, h: 30, r: 0.1, b: 0.08, ao: 1 },
};
const SUIT_SMOOTH = {
  y: { c: [0.7, 0.48, 0.25], s: 0.5, h: 30, r: 0.11, ao: 1, suit: 0.3 },
  r: { c: [0.78, 0.11, 0.07], s: 0.5, h: 30, r: 0.1, ao: 1, suit: 0.3 },
};
// 体の大きさ（骨組みはそのままで、全体を少し大きくして人の背丈にする）
export const BODY_K = 1.1;
const BLACK = { c: [0.025, 0.025, 0.03], s: 1.1, h: 110, r: 0.7, ao: 1 };
// 長靴・手袋の細かい作り（靴底・溝・はき口・手袋のふち）。遠くの人と影は省く
const BLACK_D = { c: [0.035, 0.035, 0.04], s: 0.4, h: 26, r: 0.09, ao: 1, suit: 2 };   // ゴムの長靴・手袋（近くの人）
const BLACK_R = { c: [0.035, 0.035, 0.04], s: 0.4, h: 26, r: 0.09, ao: 1 };            // 同じ（遠くの人）
// 手首・足首のテープの色（人ごとに id で決める。NPC も保菌者も同じ決め方なので、見た目で見分けられない）
const TAPE_COLORS = [[0.26, 0.27, 0.29], [0.85, 0.68, 0.1], [0.07, 0.07, 0.08], [0.2, 0.34, 0.66]];   // 白っぽい色は使わない
const RUBBER = { c: [0.05, 0.05, 0.055], s: 0.25, h: 30, r: 0.2, ao: 1 };
const SOLE = { c: [0.16, 0.16, 0.17], s: 0.1, h: 10, ao: 1 };
const TAPE = { c: [0.45, 0.46, 0.48], s: 0.4, h: 40, r: 0.3, ao: 1 };
const VISOR = { c: [0.008, 0.008, 0.01], s: 1.6, h: 140, r: 0.45 };
const BADGE = { c: [0.95, 0.95, 0.93], s: 0.2, h: 20, ao: 1 };
const LAMP = { c: [1, 1, 0.9], e: [1, 0.98, 0.85], ns: 1 };
const CAN = { c: [0.15, 0.35, 0.85], s: 0.8, h: 60, r: 0.6 };
const DOSI = { c: [0.9, 0.72, 0.08], s: 0.5, h: 40, r: 0.2, ao: 1 };     // 線量計
const DOSI_SCR = { c: [0.05, 0.12, 0.08], e: [0.03, 0.12, 0.06], s: 1.2, h: 90 };
const POUCH = { c: [0.12, 0.12, 0.13], s: 0.3, h: 24, ao: 1 };           // 腰の小物入れ

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const ease = (t) => t * t * (3 - 2 * t);
const lerp = (a, b, t) => a + (b - a) * t;
const clampN = (v, a, b) => Math.max(a, Math.min(b, v));

// ---- 監視員の構え（いつも銃を肩の高さに構え、スコープをのぞきながら歩く。参考：OUTLIER の監視員・本物のライフルの構え）----
//  体は正面を向けず、銃を持つ右肩を引いて上半身を右へ約30度ひねる（AIM_TWIST）。銃はそのぶん逆にふって、まっすぐ前を向く（GUN_YAW）。
//  立ち止まっているときは、前で銃をささえる左手の側の左足を半歩前に出し、右足を少し引く（AIM_LL・AIM_RL）。
//  銃は胴（torso）にくっつけて描く（GUN_POS・GUN_YAW・GUN_TILT）。右手は銃のにぎり、左手は銃身の下をささえる。
//  腕の角度は、手がその場所に来るように起動時に1回だけ計算する（RIFLE_R・RIFLE_L）
const AIM_TWIST = -0.5, GUN_YAW = 0.5;                     // 上半身を右へひねる／銃は胴から見て左前へ（＝まっすぐ前）
const GUN_POS = [-0.08, SHO[1] + 0.045, 0.22], GUN_TILT = 0.03;      // 胴から見た銃の後ろの端の位置（右へ・上へ・前へ）。台じりを右肩の前に当てる
const AIM_HEAD = [0.4, 0.22, 0.52];                       // 頭はひねった分だけ前へ向け直し、うつむき気味に、首を右（銃の方）へ約30度かしげてスコープをのぞく
const AIM_LL = [0.32, 0.12, 0.3], AIM_RL = [-0.22, 0.14, 0.18];   // 立ち止まった時の足：左足を半歩前、右足を少し後ろ（ひざは軽く曲げる）
const GUN_HOLD = 0.9 / 1.1;                              // 銃の大きさ（BODY_K でかける前。一人称の銃と同じ大きさになる）
const GRIP_PT = [0, -0.11, 0.06], FORE_PT = [0, -0.075, 0.32];   // 銃から見た右手（にぎり）と左手（銃身の下）の場所
function gunPt(p) {
  const m = new Xf().t(GUN_POS[0], GUN_POS[1], GUN_POS[2]).ry(GUN_YAW).rx(GUN_TILT).s(GUN_HOLD).t(p[0], p[1], p[2]).m;
  return [m[12], m[13], m[14]];
}
function handAt(side, A) {
  const fo = new Xf().t(SHO[0] * side, SHO[1], 0).rz(A[1] * side).rx(-A[0]).ry(A[3] * side).t(0, -UPPER, 0).rx(-A[2]).t(0, WRIST - 0.07, 0).m;
  return [fo[12], fo[13], fo[14]];
}
// 手が tgt に来る腕の角度 [前へ, 横へ, ひじ, ねじり]。ひじが体にめりこまないよう、横へ（ひじを外へ）を少し好む
function solveArm(side, tgt, starts) {
  const lo = [-0.3, 0.05, 0, -1.4], hi = [2.6, 1.4, 2.5, 1.4];
  let best = null, bc = Infinity;
  for (const A0 of starts) {
    const A = A0.slice();
    const cost = (a) => { const h = handAt(side, a); return (h[0] - tgt[0]) ** 2 + (h[1] - tgt[1]) ** 2 + (h[2] - tgt[2]) ** 2 + 0.002 * (a[1] - A0[1]) ** 2 + 0.001 * a[3] ** 2; };
    let c = cost(A);
    for (let step = 0.4; step > 1e-4; step *= 0.6) {
      for (let it = 0; it < 60; it++) {
        let moved = false;
        for (let i = 0; i < 4; i++) for (const d of [step, -step]) {
          const b = A.slice(); b[i] = clampN(b[i] + d, lo[i], hi[i]);
          const cb = cost(b);
          if (cb < c) { c = cb; A[i] = b[i]; moved = true; }
        }
        if (!moved) break;
      }
    }
    if (c < bc) { bc = c; best = A; }
  }
  return best;
}
const RIFLE_R = solveArm(-1, gunPt(GRIP_PT), [[0.6, 0.6, 1.7, 0.8], [0.6, 0.6, 1.7, -0.8], [0.9, 0.5, 1.4, 0]]);
const RIFLE_L = solveArm(1, gunPt(FORE_PT), [[1.0, 0.1, 0.6, -0.4], [1.0, 0.1, 0.6, 0.4], [0.8, 0.2, 0.9, 0]]);

// 1周期（2歩）で進む長さ（m）。main.js の足の運び（gp）と mocap_clips.json の stride（÷1.1）と同じ
export const GAIT_CYC = { walk: 1.96, run: 3.0 };   // 1周期（2歩）で進む長さ（m）。本物の人の歩幅（歩き：歩幅0.98m・1秒に約2.3歩・走り：1秒に約3.3歩）
function footPath(p, stroke, beta, lift) {
  p = ((p % 1) + 1) % 1;
  if (p < beta) return { z: stroke / 2 - (p / beta) * stroke, y: 0 };
  const u = (p - beta) / (1 - beta);
  return { z: -stroke / 2 + stroke * ease(u), y: lift * Math.sin(Math.PI * u) * (1 - 0.3 * u) };
}
// 歩き・走り：本物の人の1周期を、進んだ距離 gp で回す（歩幅は GAIT_CYC に合わせてある）。ゆっくりの時は立ち姿へまぜる
function walkPose(P, ch, t, run) {
  const gp = ch && ch.gp !== undefined ? ch.gp : t * (run ? DASH_SPEED / GAIT_CYC.run : WALK_SPEED / GAIT_CYC.walk);
  const w = ch && ch.gs !== undefined ? clamp(ch.gs / (run ? 2.0 : 0.8), 0, 1) : 1;
  motionPose(P, run ? 'run' : 'walk', 0, { phase: ((gp % 1) + 1) % 1, w });
}
// ジャンプ：ゲームで空中にいる秒数（初速4.4m/s・重力12）と、動きのデータの空中の秒数（止まって跳ぶ・走って跳ぶ）
const JUMP_AIR = 0.73, JUMP_SRC = { st: 0.5, run: 0.65 };
// キック：動きのデータ（0.8秒）を、ゲームのキック（0.65秒）に合わせて少し速く
const KICK_SPEED = 0.8 / 0.65;
// 自販機：0〜0.45秒 ボタンを押す、0.45〜1.5秒 かがんで缶を取る、1.5〜4秒 飲む
const DR = { pick: 0.45, sip: 1.5, end: 4.0 };
function drinkPart(P, t, ch, part) {
  if (part === 0) {
    motionPose(P, 'attention', idleT(ch, t)); armsOwn(P, 'r');
    P.ra = [1.35, 0.05, 0.3 + 0.25 * Math.max(0, Math.sin(t * 13)), 0];
  } else if (part === 1) motionPose(P, 'pickup', warp(t, [[DR.pick, 0.15], [DR.sip, 1.5]]));
  else motionPose(P, 'sip', warp(t, [[DR.sip, 0.15], [DR.end, 3.45]]));
}
function drinkPose(P, t, ch) {
  const part = t < DR.pick ? 0 : t < DR.sip ? 1 : 2;
  drinkPart(P, t, ch, part);
  const u = t - (part === 1 ? DR.pick : DR.sip);
  if (part > 0 && u < 0.25) {
    const Q = basePose(); drinkPart(Q, t, ch, part - 1);
    Object.assign(P, mixPose(Q, P, ease(u / 0.25)));
  }
  P.can = t > 1.0;   // かがんで取り出し口に手が届いたら、缶を持つ
}
// キックで吹っ飛ぶ：本物の人が足をすくわれて背中から倒れる動き（0〜0.7秒で床へ）→ あおむけ → 本物の人があおむけから起き上がる動き
//  stay：撃たれた保菌者（起き上がらない）
const RAG = { up0: 1.05, up1: 2.4, end: 2.6 };
// 蹴られた・撃たれたときのぶっ飛び方（2026-12-24。ユーザー：「回転するのをやめて。普通に後方に飛ばされ、背中から床に勢いよく着地する感じで」）：
//  当たった瞬間に体が「く」の字に折れる（腰が後ろへ押され、手足は前へ残る）→ そのまま後ろへ飛びながら、だんだんあおむけに倒れ
//  （回らない。約0.45m 浮く）→ 背中から床にたたきつけられる（頭・手足が床へはねる・小さく弾む）→ ぐったり → （そのあと起き上がる／撃たれたときは倒れたまま）
//  横に飛ぶ距離・速さはサーバー（RULES.ragdollDist・ragdollFly）。前は宙で後ろへ1回転していた
export const RF = { fly: 0.6, bounce: 0.76, settle: 1.0, h: 0.45, lieP: -1.78, lieY: -0.65 };
function ragFly(P, t) {
  const s = Math.sin;
  if (t < RF.fly) {
    const u = t / RF.fly;
    // 体の傾き：はじめはほとんど立ったまま腰から後ろへ持っていかれ、落ちる直前にあおむけ（水平）になる
    const k = Math.pow(u, 1.55);
    P.pivot = HIP;
    P.pitch = RF.lieP * k;
    P.y = RF.lieY * k + RF.h * 4 * u * (1 - u);
    P.roll = 0;
    const imp = ease(clamp(t / 0.08, 0, 1));   // 当たった瞬間に「く」の字へ
    const open = ease(clamp((u - 0.55) / 0.45, 0, 1));   // 落ちる前に体が開いて、背中から床へ
    const w = 0.06 * s(t * 23), w2 = 0.06 * s(t * 19 + 1.7);   // 少しだけ揺れる（ばたつかせない）
    // 「く」の字：腰が後ろへ押され、胸・頭は前へ折れ、手足は前へ残る
    P.lean = imp * (0.5 - 0.45 * open);
    P.head = [0, imp * (0.45 - 0.75 * open)];   // 頭は前へ振られ、着く前にうしろへ（床に打ちつける）
    P.la = [imp * (1.05 + 0.75 * open) + w, imp * (0.45 + 0.45 * open), imp * (0.6 - 0.35 * open), 0];
    P.ra = [imp * (1.0 + 0.75 * open) - w2, imp * (0.45 + 0.45 * open), imp * (0.6 - 0.35 * open), 0];
    P.ll = [imp * (0.75 - 0.35 * open) + w2, 0.05 + 0.1 * imp, imp * (0.4 - 0.25 * open), 0];
    P.rl = [imp * (0.65 - 0.3 * open) - w, 0.05 + 0.1 * imp, imp * (0.45 - 0.25 * open), 0];
    P.lfo = P.rfo = 0.3 * imp;
    return;
  }
  // 背中から床にたたきつけられる：体が小さく弾み、手足と頭は床へはねてから、ぐったり
  motionPose(P, 'fall_back', 0.95 + (t - RF.fly) * 0.6);
  const b = t - RF.fly, bt = RF.bounce - RF.fly;
  if (b < bt) { const v = b / bt; P.y += 0.11 * 4 * v * (1 - v); P.pitch += 0.12 * s(v * Math.PI); }
  const hit = Math.exp(-b * 9), flop = hit * s(b * 30);
  // 着いた瞬間：脚は勢いで上へはね上がり、腕は床にたたきつけられて弾み、頭は床で小さくはねる
  P.ll = [P.ll[0] + 0.75 * hit * Math.max(0, s(b * 14)) + 0.25 * flop, P.ll[1], P.ll[2] + 0.35 * flop, P.ll[3] || 0];
  P.rl = [P.rl[0] + 0.65 * hit * Math.max(0, s(b * 14 + 0.3)) - 0.25 * flop, P.rl[1], P.rl[2] + 0.35 * flop, P.rl[3] || 0];
  P.la = [P.la[0] + 0.55 * flop, P.la[1] + 0.4 * flop, P.la[2], P.la[3] || 0]; P.ra = [P.ra[0] - 0.5 * flop, P.ra[1] + 0.4 * flop, P.ra[2], P.ra[3] || 0];
  P.head[1] += 0.35 * flop;
}
function ragdollPose(P, t, stay) {
  const ft = warp(t, [[RF.settle, 0.95 + (RF.settle - RF.fly) * 0.6], [3, 2.9]]);
  if (t < RF.settle) { ragFly(P, t); return; }
  if (stay || t < RAG.up0) { motionPose(P, 'fall_back', ft); return; }
  motionPose(P, 'getup_back', warp(t, [[RAG.up0, 0.15], [RAG.up1, 2.75]]));
  const u = t - RAG.up0;
  if (u < 0.3) { const Q = basePose(); motionPose(Q, 'fall_back', ft); Object.assign(P, mixPose(Q, P, ease(u / 0.3))); }
  // 最後は、まっすぐ立った形へ（元の人は起き上がったあと前かがみで構えていた）
  const e = ease(clamp((t - 2.2) / (RAG.end - 2.2), 0, 1));
  if (e > 0) mixPose(P, basePose(), e);
}

function basePose() {
  return {
    y: 0, pitch: 0, roll: 0, spin: 0, pivot: HIP, x: 0, z: 0,
    lean: 0, twist: 0, side: 0, head: [0, 0],
    la: [0.05, 0.12, 0.15, 0], ra: [0.05, 0.12, 0.15, 0],
    ll: [0, 0.03, 0], rl: [0, 0.03, 0],
    inflate: 1, jitter: 0, can: false, butt: 1,
  };
}

// 拍手：発散は約0.26秒に1回（1秒に約4回。最初は0.2秒）、暴発はあおむけで約0.27秒に1回（手と足で同時）。音（main.js）もこの時刻に合わせる
// hit：ボタンを押してから手が合わさるまでの秒数、reopen：そのあと開き直すまでの秒数（連打のとき）
export const CLAP = { rel: 0.26, relAt: 0.2, hit: 0.08, reopen: 0.15, burst: 0.27, fall: 0.55, upAt: 4.85, end: 5.5 };
// 暴発中に今までに手（と足）を合わせた回数（音を鳴らすため）。暴発でなければ -1
// （ふつうの拍手は1回ずつボタンで出すので、音もボタン・サーバーの知らせで鳴らす）
export function clapCount(anim, t) {
  if (!anim || anim !== 'burst:clap') return -1;
  return t < CLAP.fall || t > CLAP.upAt ? -1 : Math.floor((t - CLAP.fall) / CLAP.burst);
}
// 暴発の拍手：勢いよく打ち合わせる形（0＝合わさる、1＝いちばん開く）。合わさった瞬間（u=0）から少しくっつけたまま →
//  大きく開く → 最後に一気に閉じる（閉じる直前がいちばん速い）。前のなめらかな波だと、震えているように見えた
function clapSnap(t, at, per) {
  const u = ((((t - at) / per) % 1) + 1) % 1;
  if (u < 0.1) return 0;
  if (u < 0.5) { const e = (u - 0.1) / 0.4; return 1 - (1 - e) * (1 - e); }
  const v = (u - 0.5) / 0.5;
  return 1 - v * v * v;
}
// ---- 手を決まった場所へ（胴の座標）：腕の角度と、手のひらの向き（手首のひねり）を起動時に計算する ----
function foXf(side, A) { return new Xf().t(SHO[0] * side, SHO[1], 0).rz(A[1] * side).rx(-A[0]).ry(A[3] * side).t(0, -UPPER, 0).rx(-A[2]); }
// 手のひらの真ん中が tgt に、前腕が fdir の向きになる腕の角度（ひじは体から少しはなす）
function solveArmTo(side, tgt, fdir, starts) {
  const lo = [-0.3, 0.05, 0, -1.4], hi = [2.6, 1.4, 2.5, 1.4];
  const fl = Math.hypot(...fdir), fd = fdir.map((v) => v / fl);
  const cost = (a) => {
    const m = foXf(side, a).m, px = m[12] + m[4] * (WRIST - 0.045), py = m[13] + m[5] * (WRIST - 0.045), pz = m[14] + m[6] * (WRIST - 0.045);
    const dot = -(m[4] * fd[0] + m[5] * fd[1] + m[6] * fd[2]);   // 前腕は -y の向き
    return (px - tgt[0]) ** 2 + (py - tgt[1]) ** 2 + (pz - tgt[2]) ** 2 + 0.02 * (1 - dot) + 0.0005 * a[3] ** 2;
  };
  let best = null, bc = Infinity;
  for (const A0 of starts) {
    const A = A0.slice(); let c = cost(A);
    for (let step = 0.4; step > 1e-4; step *= 0.6) for (let it = 0; it < 60; it++) {
      let moved = false;
      for (let i = 0; i < 4; i++) for (const d of [step, -step]) { const b = A.slice(); b[i] = clampN(b[i] + d, lo[i], hi[i]); const cb = cost(b); if (cb < c) { c = cb; A[i] = b[i]; moved = true; } }
      if (!moved) break;
    }
    if (c < bc) { bc = c; best = A; }
  }
  return best;
}
// 手のひら（手の骨の -z）を n の向きにする手首のひねり（P.lh/rh の [2]）
function palmTwist(side, A, n) {
  const m = foXf(side, A).m;
  const vx = m[0] * n[0] + m[1] * n[1] + m[2] * n[2], vz = m[8] * n[0] + m[9] * n[1] + m[10] * n[2];
  return Math.atan2(-vx, -vz) * side;
}
// 拍手の腕：本物の人の拍手。胸の前で、手のひらを向かい合わせ、指をのばして打ち合わせる（前は顔の前で手をにぎったまま合わせていて、拍手に見えなかった）
//  SHUT＝手のひらが合わさった形、OPEN＝いちばん開いた形（手と手の間は約35cm）。前腕は前上へ、ひじは少し外へ
const CLAP_Y = SHO[1] - 0.06, CLAP_Z = 0.34, CLAP_FD = (sd) => [-0.32 * sd, 0.62, 0.72];
const CLAP_SHUT = solveArmTo(1, [0.034, CLAP_Y, CLAP_Z], CLAP_FD(1), [[0.6, 0.35, 1.7, -0.6], [0.8, 0.2, 1.4, -0.3], [0.5, 0.5, 1.9, -0.9]]);
// 勢いよくたたく（ユーザーの希望）：大きく開いて（手と手の間は約50cm、ひじも外へ）、閉じる直前がいちばん速い
const CLAP_OPEN = solveArmTo(1, [0.27, CLAP_Y + 0.03, CLAP_Z - 0.06], [0.06, 0.6, 0.8], [CLAP_SHUT.slice(), [0.6, 0.4, 1.6, -0.2], [0.5, 0.6, 1.5, 0]]);
const CLAP_TW = [palmTwist(1, CLAP_SHUT, [-0.98, 0.0, 0.2]), palmTwist(1, CLAP_OPEN, [-0.82, 0.0, 0.57])];
const CLAP_FING = 0.42;   // 指をのばす（P.lfo/rfo）
// 座るときの腕：手のひらを太ももの上に置く（胴の座標）
const SIT_ARM = solveArmTo(1, [0.14, 0.13, 0.28], [0.04, -0.3, 1], [[0.6, 0.15, 1.0, 0], [0.8, 0.2, 1.2, -0.3]]);
const SIT_TW = palmTwist(1, SIT_ARM, [0, -1, 0]);
// 人間電球の暴発の「けのび」：腕をまっすぐ頭の上へ（ひじはのばす）。手のひらの真ん中が体のまん中に来るように内へ倒し、
//  左手は少し後ろ・右手は少し前にして重ねる（手のひらは前）
//  腕を真上へ上げると肩も上がる（本物の人の肩甲骨）：鎖骨を STREAM_CLAV だけ上げる（服の肩がとがって見えないように）
const STREAM_CLAV = 0.55;
const STREAM_SX = CLAV[0] + (SHO[0] - CLAV[0]) * Math.cos(STREAM_CLAV) - (SHO[1] - CLAV[1]) * Math.sin(STREAM_CLAV);
const STREAM_A1 = Math.asin((STREAM_SX - 0.01) / (UPPER - WRIST + 0.045)) - STREAM_CLAV;
const STREAM_L = [Math.PI + 0.03, STREAM_A1, 0, 0], STREAM_R = [Math.PI - 0.03, STREAM_A1, 0, 0];
const STREAM_TW = [palmTwist(1, STREAM_L, [0, 0, 1]), palmTwist(1, STREAM_R, [0, 0, 1])];
const STREAM_TOE = 0.62;   // つま先立ちの足首の角度
const BCLAP_TW = [palmTwist(1, [1.45, -0.44, 0.3, 0], [-1, 0, 0]), palmTwist(1, [1.25, 0.91, 0.9, 0], [-0.7, 0, 0.7])];   // 暴発（あおむけ）の拍手の手のひらの向き
function clapArms(P, t, A = 1) {
  // ch.clapAge：最後にボタンを押してからの秒数（ゲームの中）。ないとき（本の絵など）は一定のリズムでたたく
  const age = P.ch && Number.isFinite(P.ch.clapAge) ? P.ch.clapAge : null;
  const k = ease(clamp(t / (age !== null ? 0.1 : CLAP.relAt), 0, 1));
  // 閉じるときは加速して（当たる瞬間がいちばん速い）、当たったら少しだけくっつけたまま → すばやく開く
  const o = age !== null ? (age < CLAP.hit ? 1 - Math.pow(age / CLAP.hit, 2.2)
    : age < CLAP.hit + 0.025 ? 0 : 1 - Math.pow(1 - clamp((age - CLAP.hit - 0.025) / CLAP.reopen, 0, 1), 2))
    : t < CLAP.relAt ? 1 : clapSnap(t, CLAP.relAt, CLAP.rel);
  const rest = [0.05, 0.12, 0.15, 0];
  const arm = CLAP_SHUT.map((v, i) => lerp(rest[i], lerp(v, CLAP_OPEN[i], o), k));
  armsOwn(P);
  P.la = arm; P.ra = arm.slice();
  const tw = lerp(0, lerp(CLAP_TW[0], CLAP_TW[1], o), k);
  P.lh = [0, 0, tw]; P.rh = [0, 0, tw];
  P.lfo = P.rfo = CLAP_FING * k;
  return o;
}
// ---- 座る（座っている形と、立った形から座るまでの約1秒） ----
//  SIT_TURN 秒で席の前へ向きを変え（足を小さく2歩）、そこから腰を後ろへ引きながら前かがみで下ろし、いすに座ってから体を起こす。
//  足は座ったときの場所（腰の前 SIT_FWD）から動かさないので、立ちはじめの体（腰の真下）は席より SIT_FWD だけ前（P.z）。
//  向きを変える間の体の場所は main.js が合わせる（sitFwd を使う）
export const SIT_IN = 1.0, SIT_TURN = 0.3;
const SIT_FWD = 0.4, SIT_LEGS = [1.665, 0.1, 1.665, 0];
const sitS = (t) => clamp((t - SIT_TURN) / (SIT_IN - SIT_TURN), 0, 1);
// 座りはじめの、体の前へのずれ（席から見て、BODY_K をかける前）
export function sitFwd(t) { return t >= SIT_IN ? 0 : SIT_FWD * (1 - ease(clamp(sitS(t) * 1.3, 0, 1))); }
function sitPose(P, t, ch) {
  P.y = 0.45 - HIP; P.ll = SIT_LEGS.slice(); P.rl = SIT_LEGS.slice();
  motionPose(P, 'idle', idleT(ch, t), { part: 'upper' });
  P.lean = 0.06 + 0.5 * P.lean; P.twist *= 0.5;
  armsOwn(P); P.la = SIT_ARM.slice(); P.ra = SIT_ARM.slice(); P.lh = [0, 0, SIT_TW]; P.rh = [0, 0, SIT_TW];
}
function sitDown(P, t, ch) {
  const S = {}; sitPose(S, SIT_IN, ch);       // 座り終わりの形
  motionPose(P, 'idle', idleT(ch, t));          // 立った形（本物の人がじっと立つ動き）
  const s = sitS(t);
  P.z = sitFwd(t);
  const yt = ease(clamp((s - 0.05) / 0.95, 0, 1));
  P.y = lerp(P.y, S.y, yt);
  // 足首は、座ったときの場所（腰の前・少し開く）から動かさない
  for (const side of [1, -1]) {
    const T = { y: P.y }; legTo(T, side, 0.125 * side, 0.07, SIT_FWD + 0.018 - P.z, 0);
    const L = side > 0 ? T.ll : T.rl, F = side > 0 ? T.lf : T.rf;
    // 向きを変える間は、足を小さく踏みかえる（左 → 右）
    const st = side > 0 ? clamp(t / 0.15, 0, 1) : clamp((t - 0.13) / 0.15, 0, 1), up = Math.sin(Math.PI * st) * (t < SIT_TURN ? 1 : 0);
    L[0] += 0.28 * up; L[2] += 0.55 * up;
    // 座り終わる直前に、座った形の脚へなめらかにつなぐ
    const e = ease(clamp((s - 0.8) / 0.2, 0, 1));
    const out = toArm(L, SIT_LEGS, e), fo = [lerp(F[0] + 0.27 * up, 0, e), 0];
    if (side > 0) { P.ll = out; P.lf = fo; } else { P.rl = out; P.rf = fo; }
  }
  // 上半身：腰を引きながら前かがみ（いちばん深い所で約30度）→ いすに座って体を起こす。顔は前へ
  const bend = 0.5 * Math.sin(Math.PI * clamp(s * 1.12, 0, 1));
  P.lean = lerp(P.lean, S.lean, ease(s)) + bend;
  P.head[1] = lerp(P.head[1], S.head[1], ease(s)) - 0.55 * bend;
  P.twist = lerp(P.twist, S.twist, ease(s));
  // 腕：少し前へ出してつり合いをとり、最後に太ももの上へ
  const ak = ease(s);
  armsOwn(P, null, ak);
  P.la = toArm(P.la, SIT_ARM, ak); P.ra = toArm(P.ra, SIT_ARM, ak);
  P.la[0] += 0.45 * bend; P.ra[0] += 0.45 * bend;
  P.lh = [0, 0, SIT_TW * ak]; P.rh = [0, 0, SIT_TW * ak];
}
// 立ち上がる（ユーザーの希望：0.5秒くらいかけて）：手を太ももに置いたまま前かがみになって腰を足の上へ出し（体は席から前へ動く。
//  その場所は main.js・core.js が standDist で動かす）、ひざをのばして立ち、体を起こす。最後に右・左と小さく1歩ずつ前へ出て、ふつうに立つ
function standUpPose(P, t, ch) {
  const u = clamp(t / STAND.time, 0, 1);
  const S0 = {}; sitPose(S0, SIT_IN, ch);        // 座った形
  motionPose(P, 'idle', idleT(ch, t));             // 立ち終わりの形（本物の人がじっと立つ動き）
  const I = { y: P.y, ll: P.ll.slice(), rl: P.rl.slice(), lf: P.lf ? P.lf.slice() : [0, 0], rf: P.rf ? P.rf.slice() : [0, 0],
    la: P.la.slice(), ra: P.ra.slice(), lh: P.lh ? P.lh.slice() : [0, 0, 0], rh: P.rh ? P.rh.slice() : [0, 0, 0], lean: P.lean, head: P.head.slice(), twist: P.twist };
  const r = standDist(u) / BODY_K, r1 = standDist(1) / BODY_K;   // 体が席から前へ動いた距離（BODY_K をかける前）
  P.y = lerp(S0.y, I.y, ease(clamp((u - 0.16) / 0.62, 0, 1)));
  const z0 = SIT_FWD + 0.018;                      // 座っていたときの足首（席から見て）
  for (const side of [1, -1]) {
    const a = side < 0 ? 0.5 : 0.7, q = clamp((u - a) / 0.25, 0, 1), sp = ease(q), lift = 0.07 * Math.sin(Math.PI * q);
    const T = { y: P.y }; legTo(T, side, lerp(0.125, 0.1, sp) * side, 0.07 + lift, lerp(z0, r1, sp) - r, 0);
    let L = side > 0 ? T.ll : T.rl, F = side > 0 ? T.lf : T.rf;
    // はじめは座った脚から、終わりは立った脚へなめらかにつなぐ
    const e0 = 1 - ease(clamp(u / 0.12, 0, 1)), e1 = ease(clamp((u - 0.85) / 0.15, 0, 1));
    L = toArm(toArm(L, SIT_LEGS, e0), side > 0 ? I.ll : I.rl, e1);
    const f0 = lerp(F[0] * (1 - e0), (side > 0 ? I.lf : I.rf)[0], e1);
    if (side > 0) { P.ll = L; P.lf = [f0, 0]; } else { P.rl = L; P.rf = [f0, 0]; }
  }
  // 上半身：前かがみ（腰が席から離れる所でいちばん深く、約30度）→ 体を起こす。顔は前へ
  const bend = 0.52 * Math.sin(Math.PI * clamp(u / 0.72, 0, 1)), uk = ease(clamp(u / 0.85, 0, 1));
  P.lean = lerp(S0.lean, I.lean, uk) + bend;
  P.head = [lerp(S0.head[0], I.head[0], uk), lerp(S0.head[1], I.head[1], uk) - 0.55 * bend, lerp(S0.head[2] || 0, I.head[2] || 0, uk)];
  P.twist = lerp(S0.twist, I.twist, uk);
  // 腕：手を太ももについて押し、立ちながら体のわきへ
  const ak = ease(clamp((u - 0.3) / 0.55, 0, 1));
  armsOwn(P);
  P.la = toArm(SIT_ARM, I.la, ak); P.ra = toArm(SIT_ARM, I.ra, ak);
  P.lh = [lerp(0, I.lh[0], ak), lerp(0, I.lh[1], ak), lerp(SIT_TW, I.lh[2], ak)]; P.rh = [lerp(0, I.rh[0], ak), lerp(0, I.rh[1], ak), lerp(SIT_TW, I.rh[2], ak)];
}
// ---- 脚の IK：足首を、足元の座標（体のまわりの回転なし）で target の場所へ。足の向き pitch（＋でつま先が下） ----
function legTo(P, side, ax, ay, az, pitch = 0) {
  const T = THIGH, S2 = -ANKLE;
  const hx = HIP_X * side, hy = HIP + (P.y || 0);
  let dx = ax - hx, dy = ay - hy, dz = az;
  let D = Math.hypot(dx, dy, dz);
  const Dm = (T + S2) * 0.999;
  if (D > Dm) { const f = Dm / D; dx *= f; dy *= f; dz *= f; D = Dm; }
  const ck = clamp((D * D - T * T - S2 * S2) / (2 * T * S2), -1, 1), k = Math.acos(ck);
  const beta = Math.atan2(S2 * Math.sin(k), T + S2 * Math.cos(k));
  const g = Math.asin(clamp(dz / D, -1, 1)), al = Math.atan2(dx, -dy);
  const f = g + beta;
  const L = [f, al * side, k, 0];
  if (side > 0) { P.ll = L; P.lf = [pitch + f - k, 0]; } else { P.rl = L; P.rf = [pitch + f - k, 0]; }
}
// ムーンウォーク（マイケル・ジャクソン）：前を向いたまま後ろへすべる。片足は平らに床をすべって後ろへ、
//  もう片方はかかとを上げてつま先で立つ（床から動かない）。後ろへすべった足がつま先立ちになり、つま先立ちの足はかかとを下ろして、交代する。
//  cyc：1周期（2歩）の秒数、amp：足の前後の動きの半分（体から見て）。前は後ろを見ながら歩く人の動きで、こわごわ歩いているように見えた
const MW = { toe: 0.85, pop: 0.07, x: 0.08, ball: 0.13, sole: 0.075 };
function moonwalkPose(P, t, ch, cyc, amp) {
  motionPose(P, 'attention', idleT(ch, t), { part: 'upper' });
  armsOwn(P);
  P.spin = 0; P.roll = 0; P.pitch = 0; P.x = 0; P.z = 0;
  const u = t / cyc;
  const pop = Math.abs(((u * 2) % 1) - 0.5) < MW.pop ? 1 : 0;
  P.y = -0.022 - 0.01 * Math.cos(u * 4 * Math.PI);
  for (const side of [1, -1]) {
    const v = (((u + (side > 0 ? 0 : 0.5)) % 1) + 1) % 1;
    // つま先の付け根（床につく所）の前後：すべる間は前→後ろ、つま先立ちの間は後ろ→前（体が後ろへ動くので）
    const bz = v < 0.5 ? amp - 4 * amp * v : -amp + 4 * amp * (v - 0.5);
    // かかとの上げ下げ：すべり始めにかかとを下ろし、すべり終わりにぽんと上げる
    //  （つま先立ちの足は体が下がるにつれて前へ来るので、前へ来るほどかかとを少しずつ下げる。足首は人の体で曲がる範囲に）
    const pe = lerp(MW.toe, 0.42, clamp((v - 0.5 - MW.pop) / (0.5 - MW.pop), 0, 1));
    const p = v < MW.pop ? 0.42 * (1 - ease(v / MW.pop)) : v < 0.5 ? 0 : v < 0.5 + MW.pop ? MW.toe * ease((v - 0.5) / MW.pop) : pe;
    const ay = 0.07 + MW.sole * (Math.cos(p) - 1) + MW.ball * Math.sin(p) + 0.005;
    const az = bz - MW.ball * Math.cos(p) + MW.sole * Math.sin(p) + MW.ball;
    legTo(P, side, MW.x * side, ay, az, p);
  }
  // 上半身：まっすぐ少し前へ。腕はマイケル・ジャクソンの形（mjArms）。肩が足の交代に合わせて小さく動く
  const sw = Math.sin(u * 2 * Math.PI);
  P.lean = 0.07 + 0.3 * (P.lean || 0); P.twist = 0.06 * sw; P.chest = [0.05 * sw, 0, 0];
  mjArms(P, u);
  P.head[1] = (P.head[1] || 0) * 0.3 + 0.07 + 0.04 * pop;   // 頭は少し前へ。足が入れかわる時に小さくうなずく
}
// ムーンウォークの腕（マイケル・ジャクソン）：ひじを曲げて、手は腰の前（ベルトの高さ）。指は軽く開き、手のひらは下・内向き。
//  歩みに合わせて、手首から先を小さく上下にはずませる（左右は交代）。肩は少しすくめ、頭は少し前へ
const MJ_LO = solveArmTo(1, [0.13, -0.07, 0.25], [-0.3, -0.15, 1], [[0.5, 0.2, 1.4, -0.3], [0.7, 0.3, 1.2, 0], [0.4, 0.15, 1.7, -0.6]]);
const MJ_HI = solveArmTo(1, [0.13, 0.01, 0.27], [-0.3, 0.2, 1], [MJ_LO.slice(), [0.6, 0.2, 1.7, -0.3]]);
const MJ_TW = [palmTwist(1, MJ_LO, [-0.45, -0.88, 0.1]), palmTwist(1, MJ_HI, [-0.45, -0.85, 0.2])];
// 暴発の決めポーズ：右手で帽子のつば（フードのおでこ）をつまみ、左腕は体の横へ下ろして指を開く
const MJ_HAT = solveArmTo(1, [0.035, 0.79, 0.17], [-0.85, 0.15, 0.5], [[1.9, 0.9, 1.9, -0.5], [2.1, 0.6, 2.2, 0], [1.6, 1.1, 1.6, -0.8]]);
const MJ_HAT_TW = palmTwist(1, MJ_HAT, [0, -0.6, -0.8]);
const MJ_DOWN = [0.12, 0.42, 0.3, 0], MJ_DOWN_TW = palmTwist(1, MJ_DOWN, [0, 0, -1]);
function mjArms(P, u) {
  for (const side of [1, -1]) {
    const w = 0.5 + 0.5 * Math.sin(2 * Math.PI * (u * 2 + (side > 0 ? 0 : 0.5)));   // 1歩ごとに上下（左右は交代）
    const A = MJ_LO.map((v, i) => lerp(v, MJ_HI[i], w));
    if (side > 0) { P.la = A; P.lh = [0, 0, lerp(MJ_TW[0], MJ_TW[1], w)]; } else { P.ra = A; P.rh = [0, 0, lerp(MJ_TW[0], MJ_TW[1], w)]; }
  }
  P.lfo = P.rfo = 0.16;          // 指は軽く開く
  P.lc = [0.07, 0]; P.rc = [0.07, 0];   // 肩を少しすくめる
}
// つま先立ち（両足のかかとを上げ、ひざを少し曲げて脚をそろえる）。a＝まぜる強さ。まぜた強さを返す
function toeStand(P, a) {
  if (a <= 0) return 0;
  const p = 0.8;   // 足首は人の体で曲がる範囲（つま先立ちでも約50度まで）。ひざを少し曲げてすねを前へ
  const ay = 0.07 + MW.sole * (Math.cos(p) - 1) + MW.ball * Math.sin(p) + 0.005, az = -MW.ball * Math.cos(p) + MW.sole * Math.sin(p) + MW.ball - 0.05;
  P.y -= 0.05 * a;
  const T = Object.assign({}, P); legTo(T, 1, 0.06, ay, az, p); legTo(T, -1, -0.06, ay, az, p);
  P.ll = toArm(P.ll, T.ll, a); P.rl = toArm(P.rl, T.rl, a); P.lf = [lerp(P.lf ? P.lf[0] : 0, T.lf[0], a), 0]; P.rf = [lerp(P.rf ? P.rf[0] : 0, T.rf[0], a), 0];
  return a;
}
// キック（0.65秒）：はっきり「蹴った」とわかる前蹴り。右ひざを胸の高さまで引き上げ → 足の裏で前へまっすぐ押し出す（足は腰の高さ、
//  体は後ろへ傾けてつり合いをとり、左手は前で構え、右手は後ろへ振る）→ すぐ引きもどして → 足を元の場所へ下ろす。
//  前は本物の人の空手の前蹴り（135_04）を使っていたが、構えから大きく前へ踏み出すのが目立ち、蹴ったように見えなかった
//  当たり（サーバー）はボタンを押した時なので、足は0.16秒で伸びきる
const KICK_K = [
  // 時刻, 右脚（蹴る）[前へ上げ, 横, ひざ], 右足首, 左脚（軸）, 体の傾き, 腰の上下, 左腕, 右腕, 頭のうなずき
  { t: 0.0, rl: [0, 0.03, 0.02], rf: 0, ll: [0, 0.03, 0.02], lean: 0, y: 0, la: [0.05, 0.12, 0.15, 0], ra: [0.05, 0.12, 0.15, 0], h: 0 },
  { t: 0.09, rl: [1.75, 0.06, 2.2], rf: -0.25, ll: [0.06, 0.04, 0.22], lean: -0.12, y: -0.03, la: [0.95, 0.3, 1.95, -0.45], ra: [0.75, 0.35, 1.8, -0.3], h: 0.1 },
  { t: 0.17, rl: [1.62, 0.03, 0.06], rf: -0.5, ll: [0.1, 0.04, 0.28], lean: -0.34, y: -0.04, la: [1.05, 0.25, 1.75, -0.45], ra: [-0.45, 0.4, 0.55, 0], h: 0.22 },
  { t: 0.3, rl: [1.62, 0.03, 0.04], rf: -0.5, ll: [0.1, 0.04, 0.28], lean: -0.34, y: -0.04, la: [1.05, 0.25, 1.75, -0.45], ra: [-0.45, 0.4, 0.55, 0], h: 0.22 },
  { t: 0.42, rl: [1.55, 0.06, 2.0], rf: -0.2, ll: [0.06, 0.04, 0.22], lean: -0.1, y: -0.03, la: [0.9, 0.3, 1.9, -0.45], ra: [0.6, 0.35, 1.7, -0.3], h: 0.1 },
  { t: 0.65, rl: [0, 0.03, 0.02], rf: 0, ll: [0, 0.03, 0.02], lean: 0, y: 0, la: [0.05, 0.12, 0.15, 0], ra: [0.05, 0.12, 0.15, 0], h: 0 },
];
function kickPose(P, t, ch) {
  motionPose(P, 'attention', idleT(ch, t));
  armsOwn(P);
  let i = 0;
  while (i < KICK_K.length - 2 && t > KICK_K[i + 1].t) i++;
  const A = KICK_K[i], B = KICK_K[i + 1], k = ease(clamp((t - A.t) / (B.t - A.t), 0, 1));
  const L3 = (a, b) => [0, 1, 2, 3].map((j) => lerp(a[j] || 0, b[j] || 0, k));
  P.rl = L3(A.rl, B.rl); P.ll = L3(A.ll, B.ll); P.la = L3(A.la, B.la); P.ra = L3(A.ra, B.ra);
  P.rf = [lerp(A.rf, B.rf, k), 0]; P.lf = [lerp(A.ll[2], B.ll[2], k) * -0.5 + 0, 0];   // 軸足：ひざを曲げたぶん足首を曲げて、足の裏を床に
  P.lean += lerp(A.lean, B.lean, k); P.y += lerp(A.y, B.y, k); P.head[1] += lerp(A.h, B.h, k);
}
// 飛び蹴り（ジャンプ中にキック。参考動画どおり、足から飛ぶ横向きの飛び蹴り。秒数は shared.js の FLYK）
//  〜0.1秒：空中で体を横に向け、蹴る足のひざを胸へ引きつける → 〜0.2秒：足から前へ蹴り出す（体は横向きで水平。
//  下になった左手は床の方へ、右手は胸の前）→ 〜0.5秒：そのまま足から飛び、落ちる前に手を床へ出す →
//  0.5秒：床に落ちる → 〜0.8秒：転がるようにひざをついて丸まる（頭を床へ）→ 1.1秒まで丸まったまま（小さく震える）
//  → 本物の人がうつぶせから「よいしょ」と起き上がる動き（四つんばい → ひざをついて体を起こす → ひざに手をついて立つ）。
//  全体の 2.6秒は前と同じ。起き上がりながら前へ向き直る（FK_GET）
//  spin：体を進む向きから90度横へ回す、roll：横向きのまま倒して水平に（頭が後ろ、足が前）
const FK_SIDE = Math.PI / 2;
const FK_DY = 0.82 - HIP;   // 腰の高さ（脚が長くなったぶん下げる。形は前の体で作った）
const FK_CHAMBER = { spin: FK_SIDE, roll: -0.9, pitch: 0, y: -0.15 + FK_DY, lean: 0.2, head: [0, 0.4], la: [0.6, 0.9, 1.0, 0], ra: [0.9, 0.5, 1.6, 0], ll: [1.2, 0.15, 1.9], rl: [1.55, -0.05, 2.15] };
const FK_KICK = { spin: FK_SIDE, roll: -1.35, pitch: 0, y: -0.3 + FK_DY, lean: 0.15, head: [0, 0.55], la: [0.2, 1.45, 0.3, 0], ra: [0.75, 0.3, 1.45, 0], ll: [1.25, 0.2, 1.95], rl: [0.05, -0.08, 0.02] };
const FK_CATCH = { spin: FK_SIDE, roll: -1.45, pitch: 0, y: -0.42 + FK_DY, lean: 0.3, head: [0, 0.3], la: [0.4, 1.6, 0.1, 0], ra: [1.2, 0.6, 0.6, 0], ll: [0.9, 0.2, 1.5], rl: [0.3, 0, 0.4] };
const FK_BALL = { spin: FK_SIDE, roll: 0, pitch: 0, y: -0.41 + FK_DY, lean: 1.75, head: [0.15, 0.35], la: [1.55, 0.42, 1.35, 0], ra: [1.5, 0.4, 1.4, 0], ll: [0.6, 0.12, 2.17], rl: [0.6, 0.12, 2.17] };
function fkSet(P, A, B, k) {
  for (const n of ['spin', 'roll', 'pitch', 'y', 'lean']) P[n] = lerp(A[n] || 0, B[n] || 0, k);
  for (const n of ['head', 'la', 'ra', 'll', 'rl']) P[n] = A[n].map((v, i) => lerp(v, B[n][i] || 0, k));
}
// 起き上がり（1.1〜2.6秒）：本物の人がうつぶせから「よいしょ」と起き上がる動き（四つんばい → ひざをついて体を起こす →
//  ひざに手をついて立ち上がる）。丸まった形からまぜて入り、起き上がりながら横向きから前へ向き直る。全体の 2.6秒は前と同じ
const FK_GET = { from: 1.1, to: 2.45, src0: 0.9, src1: 2.4, fade: 0.3 };
function flyKickPose(P, t) {
  if (t < FK_GET.from) { flyAir(P, t); return; }
  const u = t - FK_GET.from;
  motionPose(P, 'getup_face', warp(t, [[FK_GET.from, FK_GET.src0], [FK_GET.to, FK_GET.src1]]));
  P.spin += FK_SIDE * (1 - ease(clamp(u / (FK_GET.to - FK_GET.from), 0, 1)));
  if (u < FK_GET.fade) { const Q = basePose(); flyAir(Q, FK_GET.from - 0.01); Object.assign(P, mixPose(Q, P, ease(u / FK_GET.fade))); }
  const e = ease(clamp((t - 2.3) / (FLYK.end - 2.3), 0, 1));   // 最後は、まっすぐ立った形へ
  if (e > 0) mixPose(P, basePose(), e);
}
// 空中〜着地して丸まるまで（参考動画どおりの、足から飛ぶ横向きの飛び蹴り）
function flyAir(P, t) {
  const F = FLYK;
  if (t < 0.1) fkSet(P, basePose(), FK_CHAMBER, ease(t / 0.1));                          // 横を向いて、ひざを引きつける
  else if (t < 0.2) fkSet(P, FK_CHAMBER, FK_KICK, ease((t - 0.1) / 0.1));                  // 足から蹴り出す
  else if (t < F.air - 0.14) {
    fkSet(P, FK_KICK, FK_KICK, 0);                                                         // 足を伸ばしたまま飛ぶ
    P.ll[2] += 0.15 * Math.sin((t - 0.2) * 18);                                            // 曲げた足を少し動かす
  } else if (t < F.air) fkSet(P, FK_KICK, FK_CATCH, ease((t - (F.air - 0.14)) / 0.14));   // 落ちる前に手を床へ
  else if (t < F.land) {
    // 床に落ちて、転がるようにひざをついて丸まる（小さく弾む）
    const k = ease(clamp((t - F.air) / (F.land - F.air), 0, 1));
    fkSet(P, FK_CATCH, FK_BALL, k);
    P.y += 0.05 * Math.sin(clamp((t - F.air) / 0.18, 0, 1) * Math.PI);
  } else {
    // 丸まったまま（息をして、小さく震える）
    fkSet(P, FK_BALL, FK_BALL, 0);
    const b = t - F.land;
    P.lean += 0.03 * Math.sin(b * 4.2); P.head[0] += 0.08 * Math.sin(b * 1.7);
    P.roll = 0.03 * Math.sin(b * 23) * Math.max(0, Math.sin(b * 2.4));
  }
}
// キャラの id（'c1a2b3c4' のような文字）を、揺れのずらしなどに使う数に（0〜999）
export function idNum(id) {
  if (typeof id === 'number') return id;
  const s = String(id || '');
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 1000;
}
// anim名と経過秒tからポーズを作る
export function poseFor(anim, t, ch) {
  const P = basePose();
  const s = Math.sin, c = Math.cos;
  let [kind, sym] = anim.includes(':') ? anim.split(':') : [anim, ''];
  let amp = 1;
  if (kind === 'relS') { kind = 'rel'; amp = 1.6; P.strong = true; }
  else if (kind === 'relX') { kind = 'rel'; amp = 2.2; P.strong = true; }   // 3段階目（ブレイクダンスの大技）
  switch (kind) {
    case 'idle': {
      // 本物の人がじっと立っている動き（息・小さな体重の移動）に、ときどきゆっくり左右を見回す首を足す。
      // 人ごとに時間をずらす（NPC も保菌者も同じ）
      const T = idleT(ch, t);
      motionPose(P, 'idle', T);
      const look = s(T * 0.23) * s(T * 0.11 + 1.3);
      P.head[0] += 0.45 * look * Math.abs(look);
      break;
    }
    case 'look': {
      // じっと立つ人の動きに、ゆっくり左右を見回す首と胸の向きを足す
      motionPose(P, 'idle', idleT(ch, t));
      const k = ease(clamp(t / 0.5, 0, 1)), sw = s(t * 1.4) * k;
      P.head[0] += 0.7 * sw; P.chest[0] += 0.16 * sw; P.twist += 0.08 * sw;
      break;
    }
    case 'walk': case 'run': {
      // 本物の人の歩き・走り（1周期を、進んだ距離 gp で回す。歩幅は GAIT_CYC に合わせてある）。ゆっくりの時は立ち姿へまぜる
      walkPose(P, ch, t, kind === 'run');
      break;
    }
    case 'mo': if (ch && ch.gs) motionPose(P, sym, 0, { phase: ((ch.gp % 1) + 1) % 1 }); else motionPose(P, sym, t); break;   // 動きのデータをそのまま（確かめる用。gs があれば歩きと同じく進んだ距離で回す）
    case 'jump': {
      // 本物の人のジャンプ（空中の間だけ。高さはゲームの重力で決まる）。止まって跳ぶ／走って跳ぶ（両足を前後に開く）をまぜる
      const run = clamp(((ch && ch.gs) || 0) - 0.9, 0, 1.4) / 1.4, u = clamp(t / JUMP_AIR, 0, 1);
      motionPose(P, 'jump_st', u * JUMP_SRC.st);
      if (run > 0) motionPose(P, 'jump_run', u * JUMP_SRC.run, { w: run });
      break;
    }
    case 'land': {
      // 着地：同じジャンプの、床についたあと（ひざで受け止める）
      const run = clamp(((ch && ch.gs) || 0) - 0.9, 0, 1.4) / 1.4, u = clamp(t, 0, 0.36);
      motionPose(P, 'jump_st', JUMP_SRC.st + u);
      if (run > 0) motionPose(P, 'jump_run', JUMP_SRC.run + u, { w: run });
      break;
    }
    case 'sit':
      // 座る：脚はいすに合わせた形、上半身は本物の人が座っている動き（人ごとに時間をずらす）
      // 腰は前と同じ高さ（0.45）。すねが長いので、ひざを少し上げて足の裏を床に
      // 上半身は、本物の人がじっと立っているときの小さな動き（息・小さな体重の移動）だけ。手は太ももの上に置く
      // （前は「高い所に座る」動きの0.9秒をくり返していて、体を前後にゆらし腕も動いて、せわしなく見えた）
      // 座りはじめの SIT_IN 秒は、立った形から腰を下ろす（sitDown）
      if (t < SIT_IN) { sitDown(P, t, ch); break; }
      sitPose(P, t, ch);
      break;
    case 'standup':
      // 席から立ち上がる（STAND.time 秒）
      standUpPose(P, t, ch);
      break;
    case 'salute': {
      // 本物の人の「気をつけ」の立ち方に、敬礼の右腕：右目の上へゆっくり手を上げ、少し止めてから右下へ伸ばす
      // 0〜0.6秒：腕を頭の上まで上げる → 〜1.25秒：右目の上で構える → 1.25〜1.75秒：右下へ伸ばす → そのままキープ
      motionPose(P, 'attention', idleT(ch, t));
      armsOwn(P);
      const k1 = ease(clamp(t / 0.6, 0, 1)), k2 = ease(clamp(t / 0.55, 0, 1)), k3 = ease(clamp((t - 0.12) / 0.48, 0, 1));
      const k = ease(clamp((t - 1.25) / 0.5, 0, 1));
      const up = [lerp(2.5, 2.8, k), lerp(-0.5, -1.1, k), lerp(1.7, 1.85, k), lerp(-1.9, -2.7, k)];
      P.ra = [lerp(0.05, up[0], k1), lerp(0.14, up[1], k3), lerp(0.15, up[2], k2), lerp(0, up[3], k3)];
      const st = ease(clamp(t / 0.3, 0, 1));
      P.head[1] -= 0.04 * st; P.lean -= 0.02 * st;
      P.la = [0.05 * (1 - st), 0.12 - 0.06 * st, 0.15 - 0.1 * st, 0];
      break;
    }
    case 'drink':
      // 自販機：ボタンを押す → かがんで取り出し口から缶を取る（本物の人の「拾う」動き）→ 缶を口へ運んで飲む（本物の人の「飲む」動き）
      drinkPose(P, t, ch);
      break;
    case 'knock':
      P.pivot = 0.0; P.pitch = -1.5; P.y = 0.33;
      P.la = [0.4, 1.0, 0.3]; P.ra = [0.4, 1.0, 0.3]; P.ll = [0.1, 0.25, 0.1]; P.rl = [0.1, 0.25, 0.1];
      if (t > 2.3) { const k = ease(clamp((t - 2.3) / 0.7, 0, 1)); P.pitch = lerp(-1.5, 0, k); P.y = lerp(0.33, 0, k); }
      break;
    case 'rel':
      // 歩ける発散は、脚は歩きのまま上半身で発散する
      P.ch = ch;
      if (ch && (ch.gs || 0) > 0.35 && sym !== 'breakdance' && sym !== 'moonwalk') { walkPose(P, ch, t, false); relUpper(P, sym, t, amp); }
      else relPose(P, sym, t, amp);
      delete P.ch;
      break;
    case 'kick': kickPose(P, t, ch); break;
    case 'flykick': flyKickPose(P, t); break;
    case 'ragdoll': ragdollPose(P, t, false); break;
    case 'down': ragdollPose(P, t, true); break;   // 撃たれた保菌者：同じように倒れて、あおむけのまま（起き上がらない）
    case 'flinch': {
      // 撃たれた NPC：倒れずに、のけぞって少しよろけるだけ（0.7秒）。本物の人のよろける動きを弱めてまぜる
      motionPose(P, 'idle', idleT(ch, t));
      const env = s(clamp(t / 0.7, 0, 1) * Math.PI), k2 = s(clamp(t / 0.35, 0, 1) * Math.PI);
      motionPose(P, 'stumble', 0.1 + t * 0.9, { w: 0.55 * env });
      P.lean -= 0.28 * env; P.head[1] -= 0.22 * k2; P.twist += 0.15 * env;
      break;
    }
    case 'stumble':
      // 蹴られてよろける（本物の人がよろけて、腕を振ってバランスをとる動き。0.9秒）
      motionPose(P, 'stumble', t * 1.3);
      break;
    case 'burst': P.ch = ch; burstPose(P, sym, t); delete P.ch; break;
    default: break;
  }
  // 監視員はいつも両手で銃を構える（倒れた時・蹴られて吹っ飛ぶ時は別）。少し前かがみ
  if (ch && ch.type === 'r' && kind !== 'down' && kind !== 'ragdoll') {
    P.ra = RIFLE_R.slice(); P.la = RIFLE_L.slice(); P.lean += 0.1; P.twist += AIM_TWIST;
    P.lc = P.rc = P.lh = P.rh = null;   // 肩・手首はそのまま（手が銃からはなれないように）
    if (P.chest) P.chest = [P.chest[0] * 0.3, P.chest[1] * 0.3, P.chest[2] * 0.3];
    P.head = [P.head[0] * 0.3 + AIM_HEAD[0], P.head[1] * 0.3 + AIM_HEAD[1], AIM_HEAD[2]];
    if (kind === 'idle') { P.ll = AIM_LL.slice(); P.rl = AIM_RL.slice(); P.y -= 0.03; }   // 立ち止まったら、左足を半歩前に出して少し腰を落とす
    // 撃った反動（ch.recoil：撃ってからの秒数。main.js）：上半身がぐっと後ろへ押され、銃口がはね上がる → 0.4秒でもどる
    const rc = ch.recoil;
    if (rc !== undefined && rc < 0.45) {
      const k = rc < 0.04 ? rc / 0.04 : Math.pow(1 - (rc - 0.04) / 0.41, 2);
      P.lean -= 0.13 * k; P.head[1] -= 0.05 * k; P.y -= 0.01 * k;
    }
  }
  if (ch && ch.sway > 0 && kind !== 'burst' && kind !== 'down' && kind !== 'sit' && kind !== 'ragdoll') {
    // 酔っぱらいの兆候：上半身がぐらぐら揺れ、ときどき横へよろめく（腕でバランスをとる）
    const T = ch.clock !== undefined ? ch.clock : t, w = ch.sway, lu = drunkLurch(T);
    const lk = lu.k * lu.dir;
    P.roll += w * (0.14 * s(T * 2.1) + 0.32 * lk);
    P.side += w * (0.06 * s(T * 1.6) + 0.12 * lk);
    P.lean += w * (0.07 * s(T * 1.3 + 2) + 0.05 * lu.k);
    P.head[0] += w * 0.3 * s(T * 1.1); P.head[1] += w * (0.16 * s(T * 1.7) - 0.08);
    const flail = w * lu.k;
    P.la = [P.la[0] + 0.5 * flail, (P.la[1] || 0) + (0.25 + 0.9 * flail * (lu.dir > 0 ? 1 : 0.4)) * w, (P.la[2] || 0) + 0.2 * w, P.la[3] || 0];
    P.ra = [P.ra[0] + 0.5 * flail, (P.ra[1] || 0) + (0.25 + 0.9 * flail * (lu.dir < 0 ? 1 : 0.4)) * w, (P.ra[2] || 0) + 0.2 * w, P.ra[3] || 0];
    // よろめく側の足を外へ踏み出す
    if (lu.dir > 0) P.rl = [P.rl[0], (P.rl[1] || 0) + 0.3 * flail, P.rl[2]]; else P.ll = [P.ll[0], (P.ll[1] || 0) + 0.3 * flail, P.ll[2]];
  }
  return P;
}

// ビートボックス「小さく」（約0.9秒）：口元に両手を当て、少し前かがみで「ブッ … チッ・パッ！」（音の0 / 0.33 / 0.55秒）に合わせてうなずく
//  （今の体の動き＝本物の人の立ち姿・歩きに足す）
function beatSmall(P, t) {
  const s = Math.sin;
  const k = ease(clamp(t / 0.12, 0, 1)) * (1 - ease(clamp((t - 0.7) / 0.2, 0, 1)));
  let pu = 0;
  for (const h of [0.02, 0.35, 0.57]) if (t >= h) pu = Math.max(pu, Math.exp(-(t - h) * 14));
  P.lean += (0.14 + 0.06 * pu) * k; P.y += -0.035 * pu * k;
  P.head[1] += (0.05 + 0.18 * pu) * k; P.head[0] += 0.12 * s(t * 11) * k; P.side += 0.05 * s(t * 11) * k;
  // 両手を口元（バイザーの下）に当てる
  armsOwn(P, null, k);
  P.ra = toArm(P.ra, [0.9, -0.2, 2.2, -0.8], k);
  P.la = toArm(P.la, [0.95, -0.15, 2.15, -0.75], k);
}
// ダンスの発散：2秒ごとに技が変わる（本物の人の踊り：ツイスト → チキンダンス → キャベツパッチ）。技の変わり目は0.3秒でまぜる
//  part：'upper' なら上半身だけ（歩きながら）
const DANCE_MOVES = [['dance_twist', 0.4], ['dance_chicken', 0.0], ['dance_cabbage', 0.8]];
function danceMove(P, t, A, part) {
  t = Math.max(0, t || 0);   // 通信のゆれで始まる前の時刻（マイナス）が来ても止まらないように
  const sp = A > 1 ? 1.2 : 1, m = Math.floor(t / 2), u = t - m * 2;
  const [nm, f0] = DANCE_MOVES[m % 3];
  if (m > 0 && u < 0.3) {
    const [pn, pf] = DANCE_MOVES[(m - 1) % 3];
    motionPose(P, pn, pf + (2 + u) * sp, { part });
    motionPose(P, nm, f0 + u * sp, { part, w: ease(u / 0.3) });
  } else motionPose(P, nm, f0 + u * sp, { part });
}
// 酔っぱらいの四つんばい：1周期（右手・左手・両ひざ）で進む長さ（m。mocap_clips.json の crawl の stride と同じ）
const CRAWL_CYC = 0.33;
// げっぷ（0.7秒）：頭を後ろへ反らし、左手を胸に
function burp(P, t, A) {
  if (t >= 0.7) return;
  const e = Math.sin((t / 0.7) * Math.PI);
  P.head[1] -= 0.35 * A * e; P.lean -= 0.08 * A * e;
  if (P.chest) P.chest[2] -= 0.1 * e;
  armsOwn(P, 'l', e); P.la = toArm(P.la, [0.9, 0.1, 1.9, 0], e);
}
// くしゃみ（小）：「ハッ…」と息を吸って胸と頭を反らし（〜0.25秒）、「クシュン！」で体ごと前へ折れ、両手を顔へ
function sneezeSmall(P, t, A) {
  const inh = t < 0.25 ? ease(t / 0.25) : 0;
  const out = t >= 0.25 ? Math.exp(-(t - 0.25) * 6) * ease(clamp((t - 0.25) / 0.05, 0, 1)) : 0;
  P.head[1] += (-0.3 * inh + 0.45 * out) * A; P.lean += 0.2 * out * A; P.y -= 0.03 * out * A;
  if (P.chest) P.chest[2] += (-0.12 * inh + 0.22 * out) * A;
  const k = Math.max(inh * 0.3, out);
  armsOwn(P, null, k);
  P.la = toArm(P.la, [1.1, 0.0, 2.1, -0.5], out); P.ra = toArm(P.ra, [1.1, 0.0, 2.1, -0.5], out);
}
function relPose(P, sym, t, A = 1) {
  const s = Math.sin, ch = P.ch;
  switch (sym) {
    case 'dance': danceMove(P, t, A); break;
    case 'moonwalk': moonwalkPose(P, t, ch, A > 1 ? 0.8 : 0.9, 0.235); break;   // マイケル・ジャクソンのムーンウォーク
    case 'breakdance': {
      // 3段階（本物のブレイクダンサー）：トップロック（立ってステップ）→ フットワーク（床技）→ パワームーブ（大技）
      const level = A > 2 ? 2 : A > 1 ? 1 : 0;
      cyc(P, ['bd_top', 'bd_floor', 'bd_power'][level], t);
      break;
    }
    case 'beatbox': {
      if (A > 1) {
        // 大きく（約1.6秒）：本物の人のステップでリズムに乗り、前かがみで片手を口元に、もう片方の腕でリズムを取って激しく刻む
        const k = ease(clamp(t / 0.18, 0, 1)) * (1 - ease(clamp((t - 1.35) / 0.25, 0, 1)));
        motionPose(P, 'attention', idleT(ch, t));
        cyc(P, 'bd_top', t + 1.0, { part: 'lower', w: k });
        const ph = t / 0.19, pu = Math.exp(-(ph - Math.floor(ph)) * 4);   // 8分のビートごとの跳ね
        P.lean += (0.55 + 0.1 * pu) * k; P.y -= 0.05 * pu * k;
        P.twist += 0.35 * s(t * 4.2) * k; P.side += 0.05 * s(t * 8.3) * k;
        P.head[1] += (-0.3 + 0.22 * pu) * k;   // 前かがみでも顔は前へ。ビートでうなずく
        armsOwn(P, null, k);
        P.ra = toArm(P.ra, [0.9, -0.2, 2.2, -0.8], k);   // 片手は口元
        P.la = toArm(P.la, [0.7 + 0.6 * pu, 0.55, 1.3, 0], k);
      } else { motionPose(P, 'attention', idleT(ch, t)); beatSmall(P, t); }
      break;
    }
    case 'bulb':
      motionPose(P, 'attention', idleT(ch, t)); armsOwn(P);
      P.jitter = 0.03 * A; P.la = [0.25, 0.45 + 0.2 * s(t * 30), 0.2, 0]; P.ra = [0.25, 0.45 - 0.2 * s(t * 30), 0.2, 0];
      P.twist += 0.12 * A * s(t * 26);
      break;
    case 'curse':
      // 中指を立てる（全力は両手で）。体は本物の人が怒っている動き
      cyc(P, 'angry', t + 1.3);
      armsOwn(P, A > 1 ? null : 'r');
      P.ra = [1.25 + 0.12 * s(t * 9), 0.15, 1.35, 0]; P.fingR = true;
      if (A > 1) { P.la = [1.25 + 0.12 * s(t * 9 + 1), 0.15, 1.35, 0]; P.fingL = true; P.lean += 0.1 + 0.05 * s(t * 9); }
      else P.lean += 0.06;
      P.head[1] += 0.08 * s(t * 5);
      break;
    case 'fart': {
      // 押している間：本物の人がしゃがみかける形で腰を落とし、おしりを突き出して踏ん張る。長くなるほど体がぶるぶる震える
      const k = ease(clamp(t / 0.25, 0, 1)), buri = clamp((t - 0.55) / 0.3, 0, 1);
      motionPose(P, 'squat', 0.45 * k);
      P.pitch += 0.14 * k; P.head[1] += 0.12 * k;
      // 出た瞬間の「プッ」：おしりがぐっと後ろへ突き出て、頭が小さくのけぞる（短押しでも見える）
      const pop = Math.exp(-(((t - 0.13) / 0.08) ** 2));
      P.pitch += 0.12 * pop; P.lean += 0.06 * pop; P.head[1] -= 0.16 * pop; P.y += 0.015 * pop;
      P.y -= 0.03 * buri * Math.abs(s(t * 47)); P.jitter = 0.012 * buri; P.side += 0.03 * buri * s(t * 30);
      break;
    }
    case 'drunk': motionPose(P, 'idle', idleT(ch, t)); burp(P, t, A); break;
    case 'sneeze': motionPose(P, 'idle', idleT(ch, t)); sneezeSmall(P, t, A); break;
    case 'clap': {
      // その場で顔の前で拍手（体と頭は動かさない）
      clapArms(P, t, A);
      P.lean = 0.03;
      break;
    }
    case 'bigbutt':
      // 本物の人がしゃがみかけた形で、お尻を突き出して振る
      motionPose(P, 'squat', 0.35);
      P.pitch += 0.25;
      P.side += 0.2 * A * s(t * 14); P.twist += 0.22 * A * s(t * 14);
      break;
    default: break;
  }
}

// 歩きながらの発散：脚は本物の人の歩き、上半身で発散する
function relUpper(P, sym, t, A = 1) {
  const s = Math.sin;
  switch (sym) {
    case 'dance': danceMove(P, t, A, 'upper'); P.y -= 0.02 * Math.abs(s(t * 8)); break;
    case 'beatbox': beatSmall(P, t); break;   // 「大きく」は止まって刻むので、ここでは小さくと同じ動き
    case 'bulb':
      armsOwn(P); P.jitter = 0.03 * A; P.la = [0.3, 0.45, 0.25, 0]; P.ra = [0.3, 0.45, 0.25, 0]; P.twist += 0.1 * s(t * 26);
      break;
    case 'curse':
      armsOwn(P, A > 1 ? null : 'r');
      P.ra = [1.25 + 0.12 * s(t * 9), 0.15, 1.35, 0]; P.fingR = true;
      if (A > 1) { P.la = [1.25 + 0.12 * s(t * 9 + 1), 0.15, 1.35, 0]; P.fingL = true; }
      break;
    case 'fart': {
      const k = ease(clamp(t / 0.2, 0, 1)), buri = clamp((t - 0.55) / 0.3, 0, 1), pop = Math.exp(-(((t - 0.13) / 0.08) ** 2));
      P.lean += 0.18 * k + 0.08 * pop; P.y -= 0.03 * k; P.jitter = 0.01 * buri; P.side += 0.03 * buri * s(t * 30); P.head[1] -= 0.14 * pop;
      break;
    }
    case 'drunk': burp(P, t, A); break;
    case 'sneeze': sneezeSmall(P, t, A); break;
    case 'bigbutt':
      P.side += 0.16 * A * s(t * 16); P.twist += 0.18 * A * s(t * 16); P.lean += 0.08;
      break;
    case 'clap': clapArms(P, t, A); break;
    default: break;
  }
}

function burstPose(P, sym, t) {
  const s = Math.sin, ch = P.ch;
  switch (sym) {
    case 'dance': motionPose(P, 'dance', t); break;   // 本物の人の踊り（マカレナ）
    case 'moonwalk': {
      // 暴発：ムーンウォークで後ろへ滑り回り、2秒ごとにくるっと1回転してつま先立ちで決める（マイケル・ジャクソン）
      const m = t % 2.0;
      if (m < 1.3) moonwalkPose(P, t, ch, 0.6, 0.26);
      else {
        // くるっと回って（0.45秒）、つま先立ちで止まる（0.25秒）
        const u = m - 1.3, sp = ease(clamp(u / 0.45, 0, 1)), toe = ease(clamp((u - 0.35) / 0.12, 0, 1));
        moonwalkPose(P, 1.3 + Math.floor(t / 2.0) * 2.0, ch, 0.6, 0.26);
        P.spin += 2 * Math.PI * sp;
        const a = toeStand(P, toe);
        // 決め：右手で帽子のつば（フードのおでこ）をつまみ、左腕は体の横へ下ろして指を開く。頭は少し下げて右へかしげる
        P.ra = toArm(P.ra, MJ_HAT, a); P.rh = [0, 0, lerp(P.rh ? P.rh[2] : 0, MJ_HAT_TW, a)];
        P.la = toArm(P.la, MJ_DOWN, a); P.lh = [0, 0, lerp(P.lh ? P.lh[2] : 0, MJ_DOWN_TW, a)];
        P.rfo = lerp(P.rfo, 0.05, a); P.lfo = lerp(P.lfo, 0.42, a);
        P.lc = [lerp(P.lc[0], 0, a), 0]; P.rc = [lerp(P.rc[0], 0.12, a), 0];
        P.head[1] += 0.1 * a; P.head[2] = -0.16 * a;
      }
      break;
    }
    case 'breakdance': motionPose(P, 'bd_seq', t); break;   // 本物のブレイクダンサーの床技〜大技の流れ
    case 'beatbox': {
      // 本物の人のステップでリズムに乗りながら、両手を口元に当てて刻む → 最後に前を指さす
      const k = 1 - ease(clamp((t - 5.2) / 0.35, 0, 1));
      motionPose(P, 'attention', idleT(ch, t));
      cyc(P, 'bd_top', t, { w: k });
      const b = Math.abs(s(t * Math.PI * 2.4));
      armsOwn(P);
      if (k > 0) {
        P.ra = toArm([0.2, 0.6, 0, 0], [1.55, 0.05, 2.35, 0], k); P.la = toArm([0.1, 0.2, 0.2, 0], [1.45, 0.05, 2.2, 0], k);
        P.head[1] += (0.25 * b - 0.1) * k; P.lean += 0.12 * b * k;
      } else { P.ra = [0.2, 0.6, 0, 0]; P.la = [0.1, 0.2, 0.2, 0]; P.lean -= 0.1; P.head[1] -= 0.15; }
      break;
    }
    case 'bulb': {
      // 水泳の「けのび」の形（ユーザーの希望。前は両腕を V の字に上げていて、ポーズが変と言われた）：
      //  両腕を頭の上へまっすぐのばして手を重ね（右手が前・左手がその後ろ、手のひらは前、指はのばす）、頭は腕の間。
      //  脚をそろえてつま先立ちになり、体は1本の棒のようにまっすぐ。光っている間はそのまま止まる（小さく震えるだけ）
      motionPose(P, 'attention', idleT(ch, t));
      armsOwn(P);
      const k = ease(clamp(t / 0.35, 0, 1)), tk = ease(clamp((t - 0.12) / 0.3, 0, 1));
      P.la = toArm(P.la, STREAM_L, k); P.ra = toArm(P.ra, STREAM_R, k);
      P.lh = [0, 0, STREAM_TW[0] * k]; P.rh = [0, 0, STREAM_TW[1] * k];
      P.lfo = P.rfo = 0.42 * k;   // 指をそろえてのばす
      P.lc = [STREAM_CLAV * k, 0]; P.rc = [STREAM_CLAV * k, 0];
      P.lean = lerp(P.lean, -0.015, k); P.twist *= 1 - k; P.side *= 1 - k; P.chest = [0, 0, 0];
      P.head = [lerp(P.head[0], 0, k), lerp(P.head[1], 0.1, k), 0];   // あごを少し引いて、頭を腕の間に
      P.spin *= 1 - k; P.roll *= 1 - k; P.x *= 1 - k; P.z *= 1 - k;
      if (tk > 0) {
        // つま先立ち（かかとを上げ、ひざをのばして脚をそろえる）。少しだけ伸び上がったり戻ったりする
        const p = STREAM_TOE * tk, ay = 0.07 + MW.sole * (Math.cos(p) - 1) + MW.ball * Math.sin(p) + 0.005;
        const az = -MW.ball * Math.cos(p) + MW.sole * Math.sin(p) + MW.ball;
        const T = Object.assign({}, P);
        T.y = lerp(P.y, ay - 0.08 + 0.006 * s(t * 2.4), tk);
        legTo(T, 1, 0.055, ay, az, p); legTo(T, -1, -0.055, ay, az, p);
        P.y = T.y; P.ll = toArm(P.ll, T.ll, tk); P.rl = toArm(P.rl, T.rl, tk);
        P.lf = [lerp(P.lf ? P.lf[0] : 0, T.lf[0], tk), 0]; P.rf = [lerp(P.rf ? P.rf[0] : 0, T.rf[0], tk), 0];
      }
      P.jitter = 0.004;
      break;
    }
    case 'fart': {
      // 本物の人が深くしゃがむ形で踏ん張り、服がふくらむ
      motionPose(P, 'squat', warp(t, [[0, 0], [0.7, 1.55]]));
      P.head[1] -= 0.2;
      const up = clamp(t / 0.6, 0, 1), down = clamp((t - 4.2) / 1.2, 0, 1);
      P.inflate = 1 + 0.35 * ease(up) * (1 - ease(down)) + 0.03 * s(t * 20) * (1 - down);
      break;
    }
    case 'curse':
      // キレて、両手の中指を立てたまま本物の人が怒って腕を振り回す動き（ずかずか歩く）
      walkPose(P, ch, t, false);
      cyc(P, 'angry', t * 1.2, { part: 'upper' });
      {
        // 腕は左右交互に、中指を前へ突き出す
        const ph = t * 5;
        armsOwn(P);
        P.ra = [1.5 + 0.35 * Math.max(0, s(ph)), 0.2, 1.0 - 0.6 * Math.max(0, s(ph)), 0];
        P.la = [1.5 + 0.35 * Math.max(0, -s(ph)), 0.2, 1.0 - 0.6 * Math.max(0, -s(ph)), 0];
        P.lean += 0.15 + 0.06 * s(ph * 2); P.head[1] += 0.12 * s(ph * 2);
      }
      P.fingL = P.fingR = true;
      break;
    case 'drunk': {
      // 四つんばいで這い回る（本物の人がはう動き。進んだ距離で手足を運ぶ）。はじめの0.8秒で前へ崩れて手をつく
      const k = ease(clamp(t / 0.8, 0, 1)), dist = ((ch && ch.gp) || 0) * GAIT_CYC.walk;
      motionPose(P, 'crawl', 0, { phase: (((dist / CRAWL_CYC) % 1) + 1) % 1 });
      if (k < 1) { const Q = basePose(); motionPose(Q, 'idle', idleT(ch, t)); Object.assign(P, mixPose(Q, P, k)); }
      break;
    }
    case 'sneeze': {
      // 大きく2回息を吸って（〜1.6秒）→ 大くしゃみで後ろへ吹っ飛んで倒れる（本物の人が背中から倒れる動き）→ 床に座りこんで、ぼうっと頭を揺らす
      if (t < 1.6) {
        motionPose(P, 'attention', idleT(ch, t));
        const h1 = Math.max(0, s(clamp(t / 0.7, 0, 1) * Math.PI)), h2 = Math.max(0, s(clamp((t - 0.75) / 0.75, 0, 1) * Math.PI));
        const k = Math.max(h1, h2);
        P.head[1] -= 0.5 * k; P.lean -= 0.2 * k; if (P.chest) P.chest[2] -= 0.15 * k;
        armsOwn(P, null, k); P.la = toArm(P.la, [0.5, 0.3, 0.4, 0], k); P.ra = toArm(P.ra, [0.5, 0.3, 0.4, 0], k);
      } else if (t < 2.15) {
        motionPose(P, 'fall_back', warp(t, [[1.6, 0.12], [2.15, 0.62]]));
      } else {
        motionPose(P, 'getup_back', 0.75 + 0.08 * s(t * 1.3));
        P.head[0] += 0.25 * s(t * 3); P.head[1] += 0.15 * s(t * 2.2);
        const u = t - 2.15;
        if (u < 0.4) { const Q = basePose(); motionPose(Q, 'fall_back', 0.62 + u); Object.assign(P, mixPose(Q, P, ease(u / 0.4))); }
      }
      break;
    }
    case 'clap': {
      // 背中から倒れて、あおむけで手と足の両方で拍手し続ける（左右には揺れない）→ 起き上がる
      const C = CLAP, k = ease(clamp(t / C.fall, 0, 1)), up = ease(clamp((t - C.upAt) / (C.end - C.upAt), 0, 1)), lie = k * (1 - up);
      const o = t < C.fall ? 1 : clapSnap(t, C.fall, C.burst);
      // 打ち合わせた瞬間の小さな反動（体と頭がピクッと動く）
      const ph = t < C.fall ? 1 : ((((t - C.fall) / C.burst) % 1) + 1) % 1, hit = Math.max(0, 1 - ph / 0.12) * lie;
      P.pivot = 0; P.pitch = -1.42 * lie; P.y = 0.31 * lie + 0.018 * hit;
      P.head[1] = 0.45 * lie + 0.08 * hit;   // 頭は少し起こしたまま
      // 足も上に伸ばして、手と同じ時に足の裏（くつ）を勢いよく打ち合わせる（大きく開いて、ひざも少し曲げる）
      const leg = [lerp(0, 1.5 - 0.15 * o, lie), lerp(0, -0.02 + 0.8 * o, lie), lerp(0, 0.12 + 0.55 * o, lie)];
      P.ll = leg; P.rl = leg.slice();
      // 手は胸の上で、腕を横へ大きく開いてから勢いよく打ち合わせる
      const arm = [lerp(0.3, 1.45 - 0.2 * o, lie), lerp(0.5, -0.44 + 1.35 * o, lie), lerp(0.3, 0.3 + 0.6 * o, lie), 0];
      armsOwn(P); P.la = arm; P.ra = arm.slice();
      // 手のひらを向かい合わせ、指をのばして打ち合わせる
      const tw = lerp(0, lerp(BCLAP_TW[0], BCLAP_TW[1], o), lie);
      P.lh = [0, 0, tw]; P.rh = [0, 0, tw]; P.lfo = P.rfo = CLAP_FING * lie;
      if (up > 0) {
        // 手で床を押して、ひざを曲げながら起き上がる
        const m = s(up * Math.PI);
        P.lean += 0.75 * m; P.ll = [P.ll[0] + 0.9 * m, P.ll[1], P.ll[2] + 1.3 * m]; P.rl = [P.rl[0] + 0.7 * m, P.rl[1], P.rl[2] + 1.0 * m];
        P.la = [P.la[0] - 0.4 * m, P.la[1] + 0.3 * m, P.la[2], 0]; P.ra = [P.ra[0] - 0.4 * m, P.ra[1] + 0.3 * m, P.ra[2], 0];
      }
      break;
    }
    case 'bigbutt': {
      // 本物の人が深くしゃがんだ形で、お尻を左右に振りながら少しずつ前へ
      const ph = t * 7.5;
      motionPose(P, 'squat', warp(t, [[0, 0], [0.6, 1.5]]));
      P.roll += 0.22 * s(ph); P.twist += 0.25 * s(ph); P.pitch += 0.1;
      P.ll[2] += 0.15 * Math.max(0, s(ph)); P.rl[2] += 0.15 * Math.max(0, -s(ph));
      break;
    }
    default: break;
  }
}

// 前のポーズから次のポーズへなめらかにつなぐ（キャラごとに状態を持つ）
const ARR = ['head', 'la', 'ra', 'll', 'rl', 'chest', 'lc', 'rc', 'lf', 'rf', 'lh', 'rh'];
const NUMS = ['y', 'pivot', 'x', 'z', 'lean', 'twist', 'side', 'inflate', 'jitter'];
const ANGS = ['roll', 'spin', 'pitch'];   // 角度（1回転しても、逆に回って戻らないように）
const FINGS = ['lfo', 'rfo'];   // 指を開く角度（ないときは0）
const Z4 = [0, 0, 0, 0];
const wrap = (d) => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
export function blendPose(st, target, anim, dt) {
  if (!st.cur) { st.cur = JSON.parse(JSON.stringify(target)); st.anim = anim; st.since = 1; return st.cur; }
  if (anim !== st.anim) { st.prevAnim = st.anim; st.anim = anim; st.since = 0; }
  st.since += dt;
  const rate = st.since < 0.4 ? 11 : 26;
  // 歩き・走りは足が滑らないよう、切り替え直後以外はそのまま使う
  // 拍手の暴発も、倒れたあとはそのまま使う（なめらかにすると打ち合わせる勢いが消え、震えているように見えた）
  // 吹っ飛ぶ・倒れる間も、そのまま使う（なめらかにすると回転が遅れて小さくなる）
  // 座った形から立ち上がる間も、そのまま使う（はじめの形は座った形と同じ。なめらかにすると、前へ動く体に足が遅れてすべる）
  const k = (st.since >= 0.4 && (anim === 'walk' || anim === 'run')) || (anim === 'burst:clap' && st.since >= CLAP.fall + 0.15) || ((anim === 'ragdoll' || anim === 'down') && st.since >= 0.03) || (anim === 'standup' && st.prevAnim === 'sit') ? 1 : 1 - Math.exp(-dt * rate);
  const cur = st.cur;
  for (const n of NUMS) cur[n] += (target[n] - cur[n]) * k;
  for (const n of ANGS) cur[n] += wrap(target[n] - cur[n]) * k;
  for (const n of ARR) {
    if (!target[n] && !cur[n]) continue;
    if (!cur[n]) cur[n] = [0, 0, 0, 0];
    const a = cur[n], b = target[n] || Z4;
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i++) a[i] = (a[i] || 0) + ((b[i] || 0) - (a[i] || 0)) * k;
  }
  for (const n of FINGS) cur[n] = (cur[n] || 0) + ((target[n] || 0) - (cur[n] || 0)) * k;
  if (anim === 'sit') { cur.x = target.x; cur.z = target.z; }   // 座りはじめの体の前後のずれ（main.js が体の場所を合わせている）
  cur.can = target.can;
  return cur;
}

const HSV = (h, sat, v) => {
  const f = (n) => { const k = (n + h * 6) % 6; return v - v * sat * Math.max(0, Math.min(k, 4 - k, 1)); };
  return [f(5), f(3), f(1)];
};
export { HSV };

// 1体描画。ch = {x,y,z,yaw,type,anim,animT,glow,butt,sway,flags}
export function drawChar(R, ch, time, lod = 0) {
  const P = ch.pose || poseFor(ch.anim || 'idle', ch.animT || 0, ch);
  const armed = ch.type === 'r' && !(ch.anim || '').startsWith('down');
  const detail = !R.shadowPass && lod === 0;
  const SPH = lod >= 1 || R.shadowPass ? 'sphereLo' : 'sphere';
  const suitBase = SUIT[ch.type] || SUIT.y;
  const smoothBase = SUIT_SMOOTH[ch.type] || SUIT_SMOOTH.y;
  // 人間電球（参考：OUTLIER）：ゲージがたまるほど、服が中から光るような黄色になる（影は残す）。
  //  発散（ブルブル）中は電気がチカチカと不安定に光る。暴発は体じゅうが真っ白に光る（長靴・手袋・顔の窓も）
  let emis = null, tint = null, hot = false;
  if (ch.glow > 0.01) {
    const g = Math.min(1, ch.glow), a = ch.anim || '';
    if (a === 'burst:bulb') {
      hot = true;
      const fl = 0.93 + 0.07 * Math.sin(time * 31) * Math.sin(time * 9);
      emis = [1.55 * fl, 1.55 * fl, 1.48 * fl]; tint = [1, 1, 0.97];
    } else {
      const rel = a.startsWith('rel') && a.endsWith(':bulb');
      const fl = rel ? 0.35 + 0.65 * Math.abs(Math.sin(time * 37) * Math.sin(time * 11.3)) : 0.9 + 0.1 * Math.sin(time * 23) * Math.sin(time * 7);
      emis = [0.6 * g * fl, 0.44 * g * fl, 0.05 * g * fl];
      tint = [0.98, 0.8, 0.16].map((v, i) => lerp(suitBase.c[i], v, 0.7 * g));
    }
  }
  const smooth = emis ? Object.assign({}, smoothBase, { e: emis }, tint ? { c: tint } : null) : smoothBase;
  // 服の細かい作り：ぬい目・ファスナー・テープ（色は人ごと）・反射テープ・ベルト・胸の番号札（番号は人ごと）・注意シール・汚れ（gl.js）
  const sid = idNum(ch.id);
  const suit = Object.assign({}, suitBase, emis ? { e: emis } : null, tint ? { c: tint } : null, {
    suit: lod > 0 || R.shadowPass ? 0.6 : 1,
    acc: ch.type === 'r' ? TAPE_COLORS[2] : TAPE_COLORS[sid % TAPE_COLORS.length],
    tag: (sid * 37 + 11) % 100,
  });

  let jx = 0, jz = 0, jy = 0;
  if (P.jitter) { jx = (Math.random() - 0.5) * P.jitter * 2; jz = (Math.random() - 0.5) * P.jitter * 2; jy = (Math.random() - 0.5) * P.jitter; }
  // 我慢中：よく見るとわかるくらいの、小さく細かい震え（前は1フレームごとにランダムに±1.2cm で目立ちすぎた）
  if (ch.flags & 1) {
    const ph = idNum(ch.id) * 1.7;   // id は 'c1a2b3c4' のような文字（そのまま掛け算すると NaN になり、体が消えていた）
    jx += 0.0035 * Math.sin(time * 52 + ph) + 0.0015 * Math.sin(time * 83 + ph * 2);
    jz += 0.0035 * Math.sin(time * 47 + ph * 1.3) + 0.0015 * Math.sin(time * 91 + ph);
  }

  // gy：丘の地面の高さ（草原）
  const root = new Xf().t(ch.x + jx, (ch.y || 0) + (ch.gy || 0) + jy, ch.z + jz).s(BODY_K).ry(ch.yaw || 0).t(P.x, P.y, P.z)
    .t(0, P.pivot, 0).ry(P.spin).rz(P.roll).rx(P.pitch).t(0, -P.pivot, 0);

  // 体：1枚の皮（服）と、長靴・手袋（黒）。骨の動きに合わせて曲げる
  const xs = boneXfs(root, P, XFS);
  const inv = restInverse();
  for (let b = 0; b < NB; b++) { M4.mul(xs[b].m, inv[b], TMP); BONE_BUF.set(TMP, b * 16); }
  const meshes = bodyMeshes(R);
  const low = lod >= 1 || R.shadowPass;
  R.drawSkinned(low ? meshes.suitLo : meshes.suit, BONE_BUF, suit);
  const blk = low ? BLACK_R : BLACK_D;
  R.drawSkinned(low ? meshes.blackLo : meshes.black, BONE_BUF, hot ? Object.assign({}, blk, { c: [1, 1, 0.97], e: emis }) : blk);
  // 顔：首の付け根まである、上が広く下がすぼまる黒いバイザー（フードの窓にはまっている）
  R.drawSkinned(low ? meshes.visorLo : meshes.visor, BONE_BUF, hot ? Object.assign({}, VISOR, { c: [1, 1, 0.97], e: emis.map((v) => v * 0.9) }) : VISOR);
  // 大きくなったお尻（デカ尻）
  const butt = Math.max(1, ch.butt || 1);
  if (butt > 1.05) {
    const bw = root.clone().t(0, HIP + 0.0, -0.07 - 0.07 * (butt - 1)).rz(P.side * 0.8).s(0.36 * butt, 0.28 * Math.sqrt(butt), 0.25 * butt);
    R.draw(SPH, bw.m, smooth);
  }
  const torso = xs[13], head = xs[2];   // 胸の物は胸の骨（13）に付ける
  if (detail) {
    // 胸の排気弁（黒い丸に、まわりの輪）。前は胸の中にうもれて見えなかった
    R.draw('cyl', torso.clone().t(0, 0.34, 0.142).rx(Math.PI / 2 - 0.2).s(0.07, 0.022, 0.07).m, RUBBER);
    R.draw(SPH, torso.clone().t(0, 0.34, 0.165).rx(-0.2).s(0.052, 0.052, 0.022).m, BLACK);
    // 右胸の線量計（黄色い小箱に黒い画面）
    R.draw('box', torso.clone().t(-0.1, 0.312, 0.148).rx(-0.12).ry(-0.25).s(0.05, 0.07, 0.022).m, DOSI);
    R.draw('box', torso.clone().t(-0.1, 0.324, 0.16).rx(-0.12).ry(-0.25).s(0.036, 0.03, 0.004).m, DOSI_SCR);
    // 腰の小物入れ（ベルトの両わき、少し後ろ）
    for (const sd of [1, -1]) R.draw('box', xs[0].clone().t(0.195 * sd, HIP + 0.085, -0.03).ry(0.3 * sd).s(0.05, 0.08, 0.095).m, POUCH);
    if (ch.type === 'r') {
      R.draw('box', torso.clone().t(0.12, 0.395, 0.13).rx(-0.3).s(0.12, 0.08, 0.02).m, BADGE);
      R.draw(SPH, head.clone().t(0, 0.2 * HEAD_K, 0.13 * HEAD_K).s(0.05).m, LAMP);
    }
  }
  // 手に持つもの・指
  for (const side of [1, -1]) {
    const el = xs[side > 0 ? 16 : 17];   // 手の骨（手首から先）
    if ((side < 0 && P.fingR) || (side > 0 && P.fingL)) R.draw('cyl', el.clone().t(0, WRIST - 0.17, 0.0).s(0.035, 0.15, 0.035).m, BLACK);
    if (P.can && side < 0) R.draw('cyl', el.clone().t(0, WRIST - 0.08, -0.05).s(0.08, 0.14, 0.08).m, CAN);
  }
  // お店で買った見た目（ch.lk）：ロビーの帽子（'la1'）、監視員の装備と銃の色（'wa2.ws5'。どちらかは空のことも）
  let skin = '';
  if (ch.lk) {
    const [acc, s] = String(ch.lk).split('.');
    if (acc) drawShopAcc(R, acc, head, torso, time, low);
    skin = s || '';
  }
  // 監視員の銃：一人称の画面の銃と同じ麻酔銃を、胸の前に両手で構える（胴にくっつけて描くので、腕と一緒に動く）
  if (armed && ch.anim !== 'ragdoll') drawTranqGun(R, xs[13].clone().t(GUN_POS[0], GUN_POS[1], GUN_POS[2]).ry(GUN_YAW).rx(GUN_TILT).s(GUN_HOLD), detail, skin);
}
// ロビーのショップの棚に飾る：マネキンの頭（head：頭の骨の場所。+z が顔の前）に、帽子・装備をかぶせる
export function drawShopShowcase(R, id, head, time = 0) { drawShopAcc(R, id, head, head, time, true); }
export const SHOWCASE_HEAD = { side: HSIDE_K(), top: 0.238 * HEAD_K, front: 0.2 * HEAD_K };
function HSIDE_K() { return 0.188 * HEAD_K; }
// ---- お店で買った見た目 ----
// 帽子・装備の素材
const ACC = {
  pink: { c: [0.95, 0.32, 0.58], s: 0.4, h: 30 },
  white: { c: [0.95, 0.95, 0.93], s: 0.3, h: 20 },
  yellow: { c: [0.98, 0.78, 0.14], s: 0.5, h: 40 },
  black: { c: [0.04, 0.04, 0.05], s: 0.7, h: 70, r: 0.2 },
  earPink: { c: [0.95, 0.56, 0.66], s: 0.2, h: 16 },
  red: { c: [0.78, 0.07, 0.06], s: 0.8, h: 70, r: 0.2 },
  gold: { c: [0.86, 0.62, 0.16], s: 1.5, h: 140, r: 0.7 },
  halo: { c: [1, 0.88, 0.45], e: [0.75, 0.6, 0.2], s: 1.0, h: 60 },
  leaf: { c: [0.18, 0.5, 0.2], s: 0.3, h: 20 },
  navy: { c: [0.05, 0.07, 0.17], s: 0.5, h: 40 },
  silver: { c: [0.62, 0.64, 0.68], s: 1.3, h: 120, r: 0.55 },
  tank: { c: [0.9, 0.78, 0.12], s: 1.0, h: 90, r: 0.3 },
  gemR: { c: [0.85, 0.05, 0.1], e: [0.2, 0, 0.02], s: 1.6, h: 160, r: 0.6 },
  gemB: { c: [0.1, 0.25, 0.9], e: [0, 0.04, 0.2], s: 1.6, h: 160, r: 0.6 },
  // 2026-12-24 にふやした品物
  fur: { c: [0.97, 0.97, 0.95], s: 0.1, h: 8 },
  lens: { c: [0.02, 0.02, 0.03], s: 2.2, h: 220, r: 1.1 },
  horn: { c: [0.72, 0.04, 0.05], s: 1.3, h: 120, r: 0.35 },
  blue: { c: [0.1, 0.32, 0.85], s: 0.4, h: 30 },
  hat: { c: [0.03, 0.03, 0.035], s: 0.35, h: 30, r: 0.1 },
  afro: { c: [0.2, 0.12, 0.07], s: 0.08, h: 6 },
  beret: { c: [0.36, 0.05, 0.08], s: 0.15, h: 10 },
  nvgGlow: { c: [0.3, 1, 0.35], e: [0.35, 1.3, 0.4], s: 1.5, h: 140 },
  gunmetal: { c: [0.16, 0.17, 0.19], s: 1.0, h: 90, r: 0.35 },
};
const FLOWER = [[0.98, 0.55, 0.7], [1, 0.92, 0.3], [0.95, 0.95, 0.95], [0.75, 0.55, 0.98], [1, 0.6, 0.3]];
// 頭の大きさ：フードは頭の骨のまわりの だ円（横 0.188・たて 0.238・前 0.2 に HEAD_K をかけた大きさ）
const HTOP = 0.245 * HEAD_K, HSIDE = 0.188 * HEAD_K;
// ヘッドホン（バンドと耳あて）。mic：監視員のヘッドセット（口の前へのびるマイク）
function headphones(R, head, cup, band, SPH, mic) {
  for (let i = 0; i <= 8; i++) {   // 頭の上をこえるバンド（小さな箱を弧に並べる）
    const a = -Math.PI / 2 + (i / 8) * Math.PI, rx = HSIDE + 0.025, ry = HTOP - 0.005;
    R.draw('box', head.clone().t(Math.sin(a) * rx, Math.cos(a) * ry * 0.95 - 0.005, -0.005).rz(-a).s(0.03, 0.026, 0.035).m, band);
  }
  for (const sd of [1, -1]) {
    const f = head.clone().t(sd * (HSIDE + 0.012), -0.01, 0.0).rz(Math.PI / 2);
    R.draw('cyl', f.clone().t(0, -0.035 * sd - 0.015, 0).s(0.095, 0.04, 0.095).m, cup);
    R.draw('cyl', f.clone().t(0, sd > 0 ? 0.005 : -0.03, 0).s(0.075, 0.025, 0.075).m, band);
  }
  if (mic) {
    const m = head.clone().t(HSIDE + 0.03, -0.035, 0.02).ry(-0.55).rx(0.35);
    R.draw('cyl', m.clone().rx(Math.PI / 2).s(0.012, 0.14, 0.012).m, band);
    R.draw(SPH, m.clone().t(0, 0, 0.145).s(0.032).m, cup);
  }
}
function drawShopAcc(R, id, head, torso, time, low) {
  const SPH = low ? 'sphereLo' : 'sphere';
  switch (id) {
    case 'la1': {   // パーティー帽：ピンクの円すいに黄色い帯、てっぺんに白いぽんぽん
      const f = head.clone().t(0.015, HTOP - 0.03, -0.012).rz(-0.2).rx(-0.08);
      R.draw('cone', f.clone().s(0.14, 0.23, 0.14).m, ACC.pink);
      R.draw('cyl', f.clone().t(0, 0.02, 0).s(0.126, 0.022, 0.126).m, ACC.yellow);
      R.draw(SPH, f.clone().t(0, 0.235, 0).s(0.05).m, ACC.white);
      break;
    }
    case 'la2':   // ねこみみ：黒い三角の耳、内側はピンク
      for (const sd of [1, -1]) {
        const f = head.clone().t(sd * 0.075, HTOP - 0.035, -0.01).rz(-sd * 0.38);
        R.draw('cone', f.clone().s(0.1, 0.11, 0.055).m, ACC.black);
        R.draw('cone', f.clone().t(0, 0.012, 0.018).s(0.06, 0.075, 0.025).m, ACC.earPink);
      }
      break;
    case 'la3': headphones(R, head, ACC.red, ACC.black, SPH, false); break;   // ヘッドホン（赤い耳あて）
    case 'la4': {   // 花かんむり：頭の上のほうを花と葉でひとまわり
      const y = 0.13 * HEAD_K, rx = 0.165 * HEAD_K, rz = 0.18 * HEAD_K;
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2, x = Math.sin(a) * rx, z = Math.cos(a) * rz - 0.012;
        R.draw(SPH, head.clone().t(x, y, z).ry(a).s(0.05, 0.022, 0.03).m, ACC.leaf);
        if (i % 2 === 0) R.draw(SPH, head.clone().t(x * 1.04, y + 0.008, z * 1.04).s(0.042).m, { c: FLOWER[(i / 2) % FLOWER.length], s: 0.3, h: 20 });
      }
      break;
    }
    case 'la5': {   // 天使の輪：頭の上にうかぶ光る輪（少しゆれる）
      const y = HTOP + 0.075 + 0.008 * Math.sin(time * 2.2);
      for (let i = 0; i < 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        R.draw(SPH, head.clone().t(Math.sin(a) * 0.105, y, Math.cos(a) * 0.105 - 0.01).s(0.034, 0.024, 0.034).m, ACC.halo);
      }
      break;
    }
    case 'la6': {   // 王冠：金の輪にとがった先と、赤と青の宝石
      const f = head.clone().t(0, HTOP - 0.045, -0.01);
      R.draw('cyl', f.clone().s(0.17, 0.05, 0.17).m, ACC.gold);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        R.draw('cone', f.clone().t(Math.sin(a) * 0.072, 0.048, Math.cos(a) * 0.072).s(0.045, 0.06, 0.045).m, ACC.gold);
        R.draw(SPH, f.clone().t(Math.sin(a) * 0.087, 0.026, Math.cos(a) * 0.087).s(0.022).m, i % 2 ? ACC.gemB : ACC.gemR);
      }
      break;
    }
    case 'wa1': headphones(R, head, ACC.black, ACC.black, SPH, true); break;   // ヘッドセット（黒・マイクつき）
    case 'wa2': {   // 警察帽：紺の帽子に黒いつばと金のバッジ
      const f = head.clone().t(0, HTOP - 0.05, -0.005).rx(-0.08);
      R.draw('cyl', f.clone().s(0.25, 0.06, 0.26).m, ACC.navy);
      R.draw('cyl', f.clone().t(0, 0.055, -0.008).s(0.29, 0.03, 0.3).m, ACC.navy);
      R.draw('cyl', f.clone().t(0, 0.015, 0).s(0.255, 0.012, 0.265).m, ACC.black);
      R.draw('box', f.clone().t(0, 0.004, 0.14).rx(0.3).s(0.2, 0.012, 0.085).m, ACC.black);
      R.draw('box', f.clone().t(0, 0.05, 0.142).s(0.04, 0.04, 0.008).m, ACC.gold);
      break;
    }
    case 'wa3': {   // アンテナ：頭の上に細い棒、先の赤い玉が点滅
      const f = head.clone().t(0.035, HTOP - 0.01, -0.03).rz(-0.08);
      R.draw('cyl', f.clone().s(0.012, 0.24, 0.012).m, ACC.silver);
      R.draw('cyl', f.clone().s(0.035, 0.02, 0.035).m, ACC.black);
      const on = Math.sin(time * 6) > 0 ? 1 : 0.15;
      R.draw(SPH, f.clone().t(0, 0.25, 0).s(0.045).m, { c: [0.9, 0.1, 0.08], e: [1.4 * on, 0.1 * on, 0.06 * on], s: 1, h: 80 });
      break;
    }
    case 'wa4':   // 酸素ボンベ：背中の背負い板の外に、黄色いボンベ2本と銀の弁
      for (const sd of [1, -1]) {
        const f = torso.clone().t(sd * 0.07, 0.02, -0.43);
        R.draw('cyl', f.clone().s(0.105, 0.38, 0.105).m, ACC.tank);
        R.draw(SPH, f.clone().t(0, 0.38, 0).s(0.105, 0.07, 0.105).m, ACC.tank);
        R.draw('cyl', f.clone().t(0, 0.4, 0).s(0.035, 0.06, 0.035).m, ACC.silver);
      }
      for (const y of [0.12, 0.34]) R.draw('box', torso.clone().t(0, y, -0.43).s(0.27, 0.035, 0.12).m, ACC.black);   // 留め具
      break;
    case 'wa5': {   // 肩の回転灯：右肩に赤いランプ。中の光がくるくる回る
      const f = torso.clone().t(-0.16, 0.53, -0.1);
      R.draw('cyl', f.clone().s(0.14, 0.045, 0.14).m, ACC.black);
      const a = time * 9, k = 0.5 + 0.5 * Math.max(0, Math.cos(a));   // 光が回って、こちらを向くと明るい
      R.draw(SPH, f.clone().t(0, 0.045, 0).s(0.13, 0.14, 0.13).m, { c: [1, 0.3, 0.1], e: [1.5 * k, 0.25 * k, 0.06 * k], s: 1.4, h: 140, r: 0.5 });
      R.draw('box', f.clone().t(0, 0.11, 0).ry(a).s(0.15, 0.025, 0.025).m, { c: [1, 0.6, 0.3], e: [2.4, 0.8, 0.3] });
      break;
    }
    // ---- 2026-12-24 にふやした品物（ロビーの帽子）----
    case 'la7': {   // サンタ帽：赤い帽子の先が後ろへたれて、白いふちと白いぽんぽん
      const f = head.clone().t(0, HTOP - 0.07, -0.012).rx(-0.12);
      R.draw(SPH, f.clone().t(0, 0.03, 0).s(0.25, 0.17, 0.255).m, ACC.red);   // 頭にかぶる丸いところ
      const mid = f.clone().t(0.01, 0.09, -0.02).rx(-0.3).rz(-0.45);
      R.draw('cone', mid.clone().s(0.17, 0.13, 0.17).m, ACC.red);
      const tip = mid.clone().t(0, 0.1, 0).rz(-1.2).rx(-0.2);   // 先は横へたれる
      R.draw('cone', tip.clone().s(0.1, 0.15, 0.1).m, ACC.red);
      R.draw(SPH, tip.clone().t(0, 0.15, 0).s(0.07).m, ACC.fur);
      R.draw('cyl', f.clone().t(0, -0.012, 0).s(0.275, 0.065, 0.28).m, ACC.fur);
      break;
    }
    case 'la8': {   // サングラス：顔の窓の上に、黒いレンズ2つとふち・つる
      const f = head.clone().t(0, 0.03 * HEAD_K, 0.2 * HEAD_K + 0.006);
      for (const sd of [1, -1]) {
        R.draw('box', f.clone().t(sd * 0.047, 0, 0).ry(sd * 0.12).s(0.078, 0.05, 0.014).m, ACC.black);
        R.draw('box', f.clone().t(sd * 0.047, -0.001, 0.006).ry(sd * 0.12).s(0.066, 0.04, 0.006).m, ACC.lens);
        R.draw('box', f.clone().t(sd * 0.1, 0.012, -0.05).ry(sd * 0.25).s(0.008, 0.008, 0.11).m, ACC.black);   // つる
      }
      R.draw('box', f.clone().t(0, 0.012, 0.002).s(0.022, 0.008, 0.008).m, ACC.black);   // 鼻のところ
      break;
    }
    case 'la9':   // あくまのつの：赤いつのが2本、外へ開いてから先が内へ曲がる
      for (const sd of [1, -1]) {
        const f = head.clone().t(sd * 0.07, HTOP - 0.04, 0.02).rz(-sd * 0.5).rx(0.12);
        R.draw('cone', f.clone().s(0.065, 0.085, 0.065).m, ACC.horn);
        R.draw('cone', f.clone().t(0, 0.06, 0).rz(sd * 0.75).s(0.04, 0.075, 0.04).m, ACC.horn);
      }
      break;
    case 'la10': {   // プロペラ帽：青い帽子に赤と黄色の線、てっぺんのプロペラがくるくる回る
      const f = head.clone().t(0, HTOP - 0.075, -0.01);
      R.draw(SPH, f.clone().s(0.27, 0.19, 0.285).m, ACC.blue);
      for (let i = 0; i <= 8; i++) {   // 頭の上をこえる2本の線
        const a = -Math.PI / 2 + (i / 8) * Math.PI;
        R.draw('box', f.clone().t(Math.sin(a) * 0.136, Math.cos(a) * 0.096, 0).rz(-a).s(0.03, 0.012, 0.03).m, ACC.red);
        R.draw('box', f.clone().t(0, Math.cos(a) * 0.096, Math.sin(a) * 0.143).rx(a).s(0.03, 0.012, 0.03).m, ACC.yellow);
      }
      R.draw('cyl', f.clone().t(0, 0.09, 0).s(0.014, 0.06, 0.014).m, ACC.silver);
      const p = f.clone().t(0, 0.15, 0).ry(time * 16);
      for (const sd of [1, -1]) R.draw('box', p.clone().t(sd * 0.075, 0, 0).rx(sd * 0.3).s(0.14, 0.008, 0.04).m, sd > 0 ? ACC.red : ACC.yellow);
      R.draw(SPH, p.clone().s(0.03).m, ACC.yellow);
      break;
    }
    case 'la11': {   // シルクハット：黒くて背の高い帽子に赤い帯
      const f = head.clone().t(0.005, HTOP - 0.025, -0.01).rz(-0.08).rx(-0.08);
      R.draw('cyl', f.clone().s(0.31, 0.012, 0.32).m, ACC.hat);
      R.draw('cyl', f.clone().t(0, 0.008, 0).s(0.2, 0.22, 0.205).m, ACC.hat);
      R.draw('cyl', f.clone().t(0, 0.012, 0).s(0.205, 0.04, 0.21).m, ACC.red);
      break;
    }
    case 'la12': {   // アフロ：もじゃもじゃの大きな丸い髪（顔の窓はあけておく）
      R.draw(SPH, head.clone().t(0, 0.1, -0.035).s(0.4, 0.36, 0.38).m, ACC.afro);
      for (let i = 0; i < 40; i++) {
        const u = (i + 0.5) / 40, y = 1 - u * 1.4, r = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.39996 + 1.2;
        const x = Math.sin(a) * r, z = Math.cos(a) * r;
        if (z > 0.3 && y < 0.6) continue;   // 顔の前
        R.draw(SPH, head.clone().t(x * 0.19, 0.1 + y * 0.18, z * 0.18 - 0.035).s(0.1 + 0.018 * ((i * 7) % 3)).m, ACC.afro);
      }
      break;
    }
    // ---- 2026-12-24 にふやした品物（監視員の装備）----
    case 'wa6': {   // 保安官バッジ：左の胸に金の星
      const f = torso.clone().t(0.1, 0.45, 0.13).rx(-0.2).ry(0.35).s(1.3);
      for (let i = 0; i < 5; i++) R.draw('cone', f.clone().rz((i / 5) * Math.PI * 2).s(0.032, 0.05, 0.01).m, ACC.gold);
      R.draw('cyl', f.clone().rx(Math.PI / 2).s(0.05, 0.012, 0.05).m, ACC.gold);
      for (let i = 0; i < 5; i++) R.draw(SPH, f.clone().rz((i / 5) * Math.PI * 2).t(0, 0.05, 0).s(0.012).m, ACC.gold);
      break;
    }
    case 'wa7':   // 肩章：両肩に金の板と、下がったふさ
      for (const sd of [1, -1]) {
        const f = torso.clone().t(sd * 0.165, 0.545, -0.03).rz(-sd * 0.25);
        R.draw(SPH, f.clone().s(0.15, 0.035, 0.12).m, ACC.gold);
        R.draw(SPH, f.clone().t(-sd * 0.05, 0.016, 0).s(0.03, 0.02, 0.03).m, ACC.silver);   // ボタン
        for (let i = 0; i < 7; i++) {
          const z = -0.05 + (i / 6) * 0.1;
          R.draw('cyl', f.clone().t(sd * 0.068, -0.07, z).s(0.014, 0.07, 0.014).m, ACC.gold);
        }
      }
      break;
    case 'wa8': {   // ベレー帽：えんじ色のぺたんとした帽子を横にかたむけ、前に金のバッジ
      const f = head.clone().t(-0.02, HTOP - 0.045, -0.015).rz(0.2).rx(-0.06);
      R.draw(SPH, f.clone().t(-0.02, 0.02, 0).s(0.245, 0.1, 0.25).m, ACC.beret);
      R.draw('cyl', f.clone().t(0, -0.02, 0).s(0.235, 0.035, 0.245).m, ACC.black);
      R.draw('box', f.clone().t(0.06, 0.0, 0.118).rx(-0.35).s(0.032, 0.038, 0.008).m, ACC.gold);
      break;
    }
    case 'wa9': {   // 暗視ゴーグル：おでこの留め具から、顔の前に緑に光る2本の筒
      const f = head.clone().t(0, 0.035 * HEAD_K, 0.2 * HEAD_K);
      R.draw('box', head.clone().t(0, HTOP - 0.03, 0.1).rx(0.6).s(0.06, 0.03, 0.05).m, ACC.gunmetal);   // おでこの留め具
      R.draw('box', f.clone().t(0, 0.05, 0.02).s(0.05, 0.05, 0.04).m, ACC.gunmetal);
      for (const sd of [1, -1]) {
        R.draw('cyl', f.clone().t(sd * 0.035, 0, 0.0).rx(Math.PI / 2).s(0.045, 0.075, 0.045).m, ACC.black);
        R.draw('cyl', f.clone().t(sd * 0.035, 0, 0.076).rx(Math.PI / 2).s(0.036, 0.004, 0.036).m, ACC.nvgGlow);
      }
      for (let i = 0; i <= 8; i++) {   // 頭のまわりのベルト
        const a = (i / 8) * Math.PI;
        R.draw('box', head.clone().t(Math.cos(a) * (HSIDE + 0.008), 0.04 * HEAD_K, -Math.sin(a) * (0.2 * HEAD_K + 0.006)).ry(Math.PI / 2 - a).s(0.035, 0.022, 0.012).m, ACC.black);
      }
      break;
    }
    case 'wa10': {   // ジェットパック：背中に銀の筒2本（先は赤）、下から炎がちらちら
      const f = torso.clone().t(0, 0.05, -0.45);
      R.draw('box', f.clone().t(0, 0.2, 0.03).s(0.14, 0.3, 0.08).m, ACC.gunmetal);
      for (const sd of [1, -1]) {
        const g = f.clone().t(sd * 0.085, 0, 0);
        R.draw('cyl', g.clone().s(0.1, 0.38, 0.1).m, ACC.silver);
        R.draw('cone', g.clone().t(0, 0.38, 0).s(0.1, 0.1, 0.1).m, ACC.red);
        R.draw('cone', g.clone().rx(Math.PI).s(0.08, 0.06, 0.08).m, ACC.gunmetal);   // 下のふき出し口
        const fl = 0.09 + 0.035 * Math.sin(time * 31 + sd * 2) + 0.02 * Math.sin(time * 47);
        R.draw('cone', g.clone().t(0, -0.055, 0).rx(Math.PI).s(0.055, fl, 0.055).m, { c: [1, 0.55, 0.15], e: [1.6, 0.6, 0.12], s: 0, h: 8 });
      }
      break;
    }
    default: break;
  }
}
// 監視員の麻酔銃（一人称の画面の銃と、ほかの人から見た手の銃で同じ形）
//  黒い胴・オレンジの輪・銀色の銃口・上の細い筒（後ろは丸いふた、前にオレンジの留め具）・左の横に青緑の通気口と灰色のパッド
//  g：銃の向き（+z が銃口の向き、+y が上、z=0 が後ろの端あたり）。full=false（遠く・影）は細かい部品を省く
export const GUN_MAT = {
  body: { c: [0.028, 0.028, 0.032], s: 0.9, h: 90, r: 0.18 },
  dark: { c: [0.05, 0.05, 0.055], s: 0.2, h: 16 },
  pad: { c: [0.27, 0.28, 0.3], s: 0.25, h: 20 },
  orange: { c: [0.95, 0.38, 0.1], s: 0.5, h: 40 },
  metal: { c: [0.48, 0.5, 0.53], s: 1.0, h: 120, r: 0.45 },
  teal: { c: [0.1, 0.55, 0.57], e: [0.02, 0.22, 0.24], s: 0.3, h: 20 },
  red: { c: [0.85, 0.16, 0.1], s: 0.3, h: 20 },
  bore: { c: [0.01, 0.01, 0.012], s: 0, h: 8 },
};
// 銃の色（お店の品物）：麻酔銃の素材を置きかえる
const gm = (o) => Object.assign({}, GUN_MAT, o);
export const GUN_SKINS = {
  ws1: gm({ body: { c: [0.5, 0.05, 0.04], s: 1.0, h: 90, r: 0.25 }, orange: { c: [0.95, 0.92, 0.88], s: 0.5, h: 40 } }),   // レッド
  ws2: gm({ body: { c: [0.17, 0.19, 0.09], s: 0.4, h: 30, r: 0.05 }, dark: { c: [0.09, 0.1, 0.05], s: 0.2, h: 16 },
    orange: { c: [0.5, 0.42, 0.26], s: 0.3, h: 20 }, teal: { c: [0.3, 0.33, 0.18], s: 0.2, h: 16 } }),   // ミリタリー
  ws3: gm({ body: { c: [0.58, 0.6, 0.64], s: 1.6, h: 150, r: 0.75 }, dark: { c: [0.3, 0.31, 0.34], s: 1, h: 90, r: 0.4 },
    orange: { c: [0.12, 0.12, 0.14], s: 0.8, h: 70 } }),   // シルバー
  ws4: gm({ body: { c: [0.03, 0.03, 0.05], s: 1.0, h: 100, r: 0.3 }, orange: { c: [1, 0.2, 0.75], e: [1.2, 0.15, 0.8], s: 0.6, h: 50 },
    teal: { c: [0.2, 0.95, 1], e: [0.25, 1.2, 1.4], s: 0.4, h: 30 }, red: { c: [0.2, 0.95, 1], e: [0.25, 1.2, 1.4] } }),   // ネオン
  ws5: gm({ body: { c: [0.82, 0.58, 0.14], s: 1.7, h: 160, r: 0.8 }, dark: { c: [0.45, 0.3, 0.07], s: 1.2, h: 110, r: 0.5 },
    metal: { c: [0.95, 0.85, 0.5], s: 1.8, h: 180, r: 0.9 }, orange: { c: [0.55, 0.05, 0.05], s: 1, h: 90 } }),   // ゴールド
  // 2026-12-24 にふやした銃
  ws6: gm({ body: { c: [0.08, 0.5, 0.72], s: 1.5, h: 140, r: 0.6 }, dark: { c: [0.05, 0.26, 0.4], s: 1, h: 90, r: 0.3 },
    orange: { c: [0.92, 0.97, 1], s: 0.8, h: 60 }, teal: { c: [0.55, 0.95, 1], e: [0.2, 0.6, 0.8], s: 0.6, h: 40 } }),   // アクア
  ws7: gm({ body: { c: [0.96, 0.72, 0.8], s: 0.8, h: 70, r: 0.2 }, dark: { c: [0.62, 0.36, 0.44], s: 0.5, h: 40 },
    orange: { c: [1, 0.96, 0.97], s: 0.5, h: 40 }, metal: { c: [0.88, 0.64, 0.55], s: 1.6, h: 150, r: 0.7 }, teal: { c: [0.98, 0.5, 0.66], s: 0.4, h: 30 } }),   // サクラ
  ws8: gm({ body: { c: [0.9, 0.12, 0.48], s: 1.4, h: 130, r: 0.45 }, dark: { c: [0.5, 0.05, 0.25], s: 0.8, h: 60 },
    orange: { c: [1, 0.86, 0.93], s: 0.6, h: 50 }, teal: { c: [1, 0.45, 0.75], e: [0.9, 0.2, 0.5], s: 0.5, h: 40 } }),   // ピンク
  ws9: gm({ body: { c: [0.05, 0.07, 0.2], s: 1.1, h: 110, r: 0.35 }, dark: { c: [0.03, 0.04, 0.1], s: 0.5, h: 40 },
    orange: { c: [1, 0.72, 0.18], s: 1.2, h: 110, r: 0.5 }, metal: { c: [0.95, 0.8, 0.4], s: 1.7, h: 170, r: 0.8 },
    teal: { c: [1, 0.3, 0.35], e: [1.1, 0.25, 0.3], s: 0.5, h: 40 }, red: { c: [0.35, 0.75, 1], e: [0.3, 0.7, 1.1] } }),   // ハナビ
  ws10: gm({ body: { c: [0.018, 0.012, 0.028], s: 0.35, h: 30, r: 0.08 }, dark: { c: [0.01, 0.008, 0.016], s: 0.2, h: 16 },
    orange: { c: [0.45, 0.1, 0.85], e: [0.55, 0.12, 1.0], s: 0.5, h: 40 }, metal: { c: [0.14, 0.12, 0.17], s: 0.9, h: 90, r: 0.3 },
    teal: { c: [0.5, 0.15, 0.95], e: [0.6, 0.15, 1.1], s: 0.4, h: 30 }, red: { c: [0.5, 0.15, 0.95], e: [0.6, 0.15, 1.1] } }),   // シャドウ
};
export const GUN_MUZZLE = 0.68;   // 銃口（後ろの端から）。お店の銃は形ごとにちがう（gunMuzzle）
// 銃の形（2026-12-24。ユーザー：「銃はそれぞれ見た目が変わるようにして欲しい」）：色だけでなく、銃ごとに部品と形を変える。
//  noBarrel＝ふつうの銃身・銃口を描かない、noTop＝上の細い筒を描かない、noPad＝左の灰色のパッドを描かない、mz＝銃口の z。
//  右手のにぎり（z 0.06 の下）と左手（z 0.32 の下 GRIP_PT・FORE_PT）の所はあけておく（アクアのポンプ・ミリタリーの前のにぎりは左手で持つ）。
//  full=false（遠く）は大きな形だけ描く（遠くから見ても形のちがいがわかるように）。
const GX = {
  copper: { c: [0.78, 0.42, 0.2], s: 1.5, h: 140, r: 0.6 },
  brass: { c: [0.85, 0.66, 0.3], s: 1.4, h: 130, r: 0.6 },
  white: { c: [0.93, 0.94, 0.95], s: 0.7, h: 50 },
  cream: { c: [0.98, 0.94, 0.9], s: 0.5, h: 40 },
  rail: { c: [0.06, 0.065, 0.06], s: 0.5, h: 40 },
  yellow: { c: [0.95, 0.75, 0.1], s: 0.4, h: 30 },
  redDot: { c: [1, 0.15, 0.1], e: [1.6, 0.15, 0.1], s: 0, h: 8 },
  flame: { c: [1, 0.55, 0.15], e: [1.5, 0.55, 0.1], s: 0, h: 8 },
  pilot: { c: [0.3, 0.55, 1], e: [0.25, 0.55, 1.4], s: 0, h: 8 },
  fuel: { c: [0.72, 0.06, 0.04], s: 1.1, h: 100, r: 0.3 },
  gauge: { c: [0.96, 0.96, 0.92], s: 0.3, h: 20 },
  needle: { c: [0.9, 0.1, 0.08], s: 0.2, h: 10 },
  zap: { c: [0.55, 0.85, 1], e: [0.6, 1.1, 1.6], s: 0.3, h: 20 },
  capsule: { c: [0.45, 0.85, 1], e: [0.15, 0.45, 0.7], s: 2, h: 200, r: 1 },
  ice: { c: [0.75, 0.92, 1], e: [0.08, 0.16, 0.22], s: 2.2, h: 220, r: 1.1 },
  neonP: { c: [1, 0.25, 0.78], e: [1.3, 0.2, 0.9], s: 0.4, h: 30 },
  neonC: { c: [0.25, 0.95, 1], e: [0.3, 1.2, 1.5], s: 0.4, h: 30 },
  gem: { c: [0.85, 0.05, 0.12], e: [0.25, 0, 0.04], s: 2.4, h: 240, r: 1 },
  gemB: { c: [0.1, 0.3, 0.95], e: [0, 0.05, 0.25], s: 2.4, h: 240, r: 1 },
  velvet: { c: [0.42, 0.04, 0.08], s: 0.15, h: 10 },
  water: { c: [0.35, 0.75, 1], e: [0.06, 0.2, 0.32], s: 2.2, h: 220, r: 1.0 },
  waterDk: { c: [0.1, 0.42, 0.85], e: [0.02, 0.1, 0.22], s: 2, h: 200, r: 0.9 },
  aquaOr: { c: [1, 0.55, 0.1], s: 0.8, h: 60 },
  bark: { c: [0.22, 0.13, 0.09], s: 0.15, h: 10 },
  petal: { c: [1, 0.72, 0.84], s: 0.4, h: 30 },
  petalDk: { c: [0.95, 0.5, 0.68], s: 0.4, h: 30 },
  pollen: { c: [1, 0.85, 0.3], s: 0.3, h: 20 },
  charm: { c: [0.85, 0.12, 0.2], s: 0.5, h: 40 },
  heart: { c: [1, 0.2, 0.55], e: [0.35, 0.03, 0.15], s: 1.2, h: 110, r: 0.35 },
  pearl: { c: [1, 0.95, 0.97], s: 1.6, h: 150, r: 0.6 },
  ribbon: { c: [1, 0.55, 0.78], s: 0.6, h: 50 },
  paperR: { c: [0.86, 0.12, 0.12], s: 0.3, h: 20 },
  paperB: { c: [0.12, 0.32, 0.85], s: 0.3, h: 20 },
  paperG: { c: [0.15, 0.65, 0.25], s: 0.3, h: 20 },
  paperY: { c: [0.98, 0.78, 0.15], s: 0.3, h: 20 },
  fuse: { c: [0.55, 0.42, 0.25], s: 0.2, h: 10 },
  spark: { c: [1, 0.8, 0.3], e: [1.6, 1.0, 0.3], s: 0, h: 8 },
  blade: { c: [0.06, 0.05, 0.08], s: 1.6, h: 160, r: 0.55 },
  voidGlow: { c: [0.55, 0.15, 1], e: [0.75, 0.2, 1.4], s: 0.3, h: 20 },
};
// 形ごとの部品。H＝描く道具（cyl・box・ball・cone・seg・ring・rad・sideX）
const GUN_SHAPES = {
  // レッド：火炎放射器。上に赤い燃料タンク（白い帯・圧力計）・ホース、銃身に放熱のひれ、先は広がった噴き口、下に青い種火
  ws1: { noBarrel: 1, noTop: 1, mz: 0.75, draw(H, M, full) {
    H.cyl(0, 0, 0.5, 0.64, 0.034, M.dark);
    for (let i = 0; i < 5; i++) H.cyl(0, 0, 0.52 + i * 0.024, 0.528 + i * 0.024, 0.052, M.metal);
    H.cone(0, 0, 0.75, 0.115, 0.062, true, M.metal);   // 噴き口（前が広い）
    H.cyl(0, 0, 0.735, 0.742, 0.048, M.bore);
    H.cyl(0, 0.104, -0.06, 0.3, 0.039, GX.fuel);   // 燃料タンク（一人称で前が見えるように、あまり大きくしない）
    H.ball(0, 0.104, -0.06, 0.078, 0.078, 0.05, GX.fuel); H.ball(0, 0.104, 0.3, 0.078, 0.078, 0.05, GX.fuel);
    for (const z of [0.02, 0.22]) H.cyl(0, 0.104, z, z + 0.022, 0.041, GX.white);
    if (!full) return;
    for (const z of [0.04, 0.24]) H.box(0, 0.075, z, 0.02, 0.03, 0.02, M.dark);
    H.seg([0, 0.104, 0.34], [0, 0.06, 0.52], 0.009, M.dark);   // ホース
    H.cyl(0.048, 0.104, 0.12, 0.13, 0.026, M.metal, 'x'); H.cyl(0.055, 0.104, 0.12, 0.13, 0.02, GX.gauge, 'x');   // 圧力計
    H.box(0.0605, 0.11, 0.125, 0.002, 0.015, 0.003, GX.needle);
    H.box(0, -0.05, 0.71, 0.014, 0.02, 0.03, M.metal); H.cone(0, -0.05, 0.725, 0.03, 0.014, false, GX.pilot);   // 種火
  } },
  // ミリタリー：長い消音器・上のレールと赤い点の照準・横のガスの缶（黄色い帯）・前のにぎり・角ばった台じり
  ws2: { noBarrel: 1, noTop: 1, noPad: 1, mz: 0.82, draw(H, M, full) {
    H.cyl(0, 0, 0.5, 0.8, 0.036, M.dark);
    H.cyl(0, 0, 0.8, 0.812, 0.03, M.body);
    H.box(0, 0.074, 0.22, 0.03, 0.014, 0.42, GX.rail);   // レール
    H.box(0, 0.105, 0.22, 0.036, 0.042, 0.075, M.body);   // 照準
    H.cyl(0.072, -0.005, 0.175, 0.23, 0.052, M.teal, 'x');   // ガスの缶（横）
    H.box(0, -0.105, 0.36, 0.024, 0.075, 0.03, M.body);   // 前のにぎり
    H.box(0, -0.01, -0.24, 0.036, 0.08, 0.16, M.body); H.box(0, -0.03, -0.33, 0.04, 0.12, 0.025, M.dark);   // 台じり
    if (!full) return;
    for (let i = 0; i < 9; i++) H.box(0, 0.083, 0.04 + i * 0.045, 0.034, 0.006, 0.014, GX.rail);
    H.cyl(0, 0.105, 0.258, 0.262, 0.012, GX.redDot);
    for (let i = 0; i < 4; i++) H.box(0.0, 0.035, 0.58 + i * 0.05, 0.016, 0.006, 0.025, M.body);
    H.cyl(0.072, -0.005, 0.196, 0.209, 0.054, GX.yellow, 'x');
    H.cyl(0.1, -0.005, 0.198, 0.207, 0.022, M.dark, 'x');
  } },
  // シルバー：電気とこおりの銃。銃身は銅のコイル3つ、先に2本の電極（青く光る先）、上に光る液のカプセル、後ろにこおりのとげ
  ws3: { noBarrel: 1, noTop: 1, mz: 0.76, draw(H, M, full) {
    H.cyl(0, 0, 0.5, 0.72, 0.02, M.metal);
    for (let i = 0; i < 3; i++) H.cyl(0, 0, 0.53 + i * 0.05, 0.555 + i * 0.05, 0.05, GX.copper);
    for (const sd of [1, -1]) { H.box(sd * 0.03, 0, 0.7, 0.008, 0.012, 0.11, M.metal); H.ball(sd * 0.03, 0, 0.755, 0.022, 0.022, 0.022, GX.zap); }
    H.ball(0, 0, 0.73, 0.03, 0.03, 0.03, GX.zap);
    H.cyl(0, 0.108, 0.16, 0.44, 0.026, GX.capsule);   // 光るカプセル
    H.ball(0, 0.108, 0.16, 0.06, 0.06, 0.03, M.metal); H.ball(0, 0.108, 0.44, 0.06, 0.06, 0.03, M.metal);
    for (const [a, b] of [[0.7, -0.4], [0, -0.7], [-0.7, -0.4]]) H.coneDir([0, 0, -0.16], [Math.sin(a) * 0.5, 0.6, -1], 0.12, 0.032, GX.ice);   // こおりのとげ
    if (!full) return;
    for (const z of [0.2, 0.4]) H.box(0, 0.08, z, 0.016, 0.03, 0.016, M.metal);
    for (let i = 0; i < 3; i++) H.cyl(0, 0.108, 0.22 + i * 0.07, 0.226 + i * 0.07, 0.028, M.metal);
    H.coneDir([0.05, 0.03, 0.05], [1, 0.8, -0.6], 0.06, 0.018, GX.ice);
  } },
  // ネオン：近未来の銃。横に光る線（ピンクと水色）、銃口に光る輪、上にサメのひれ、光る四角い照準、下に光る刃
  ws4: { noTop: 1, mz: 0.68, draw(H, M, full) {
    for (const sd of [1, -1]) { H.box(sd * 0.064, 0.012, 0.2, 0.004, 0.008, 0.62, GX.neonP); H.box(sd * 0.06, -0.025, 0.24, 0.004, 0.006, 0.5, GX.neonC); }
    H.cyl(0, 0, 0.6, 0.612, 0.056, GX.neonC); H.cyl(0, 0, 0.55, 0.558, 0.06, GX.neonP);
    H.box(0, 0.09, 0.06, 0.01, 0.07, 0.15, M.body, -0.55);   // ひれ
    H.box(0, -0.07, 0.48, 0.01, 0.035, 0.2, M.body, 0.35);   // 下の刃
    if (!full) return;
    H.box(0, -0.084, 0.48, 0.003, 0.012, 0.18, GX.neonP, 0.35);
    const sy = 0.13, sz = 0.32;   // 照準の光る四角
    H.box(0, sy + 0.025, sz, 0.004, 0.004, 0.004, GX.neonC);
    for (const sd of [1, -1]) { H.box(sd * 0.025, sy, sz, 0.004, 0.05, 0.004, GX.neonC); H.box(0, sy + sd * 0.025, sz, 0.05, 0.004, 0.004, GX.neonC); }
    H.box(0, 0.09, sz, 0.012, 0.03, 0.012, M.body);
    H.box(0, 0.095, 0.06, 0.004, 0.05, 0.12, GX.neonC, -0.55);
  } },
  // ゴールド：らっぱ銃。先が大きく広がる金の銃口、金の帯、横に赤い宝石、ベルベットの台じり、金のスコープ
  ws5: { noBarrel: 1, noTop: 1, mz: 0.8, draw(H, M, full) {
    H.cyl(0, 0, 0.5, 0.69, 0.034, M.metal);
    H.cone(0, 0, 0.8, 0.14, 0.072, true, M.metal);
    H.cyl(0, 0, 0.79, 0.796, 0.06, M.dark);
    for (const z of [0.54, 0.62, 0.68]) H.cyl(0, 0, z, z + 0.012, 0.042, M.dark);
    H.box(0, -0.02, -0.25, 0.04, 0.09, 0.17, GX.velvet, 0.25); H.box(0, -0.055, -0.35, 0.045, 0.12, 0.03, M.metal, 0.25);   // 台じり
    H.cyl(0, 0.11, 0.2, 0.46, 0.022, M.metal);   // スコープ
    if (!full) return;
    H.ball(H.sideX(0.25, 0) + 0.008, 0, 0.25, 0.034, 0.034, 0.034, GX.gem);
    H.ball(-H.sideX(0.25, 0) - 0.008, 0, 0.25, 0.034, 0.034, 0.034, GX.gemB);
    for (const z of [0.25, 0.41]) { H.cyl(0, 0.11, z, z + 0.012, 0.027, M.dark); H.box(0, 0.08, z + 0.006, 0.014, 0.03, 0.014, M.metal); }
    H.cyl(0, 0.11, 0.46, 0.464, 0.016, GX.gem);
    for (let i = 0; i < 4; i++) H.ball(0, 0.068, 0.02 + i * 0.1, 0.018, 0.012, 0.018, M.metal);
  } },
  // アクア：水鉄砲。上に大きな水のタンク（水の線・オレンジのふた）、太い白い銃身にオレンジの先、左手のポンプ、タンクから銃身への管
  ws6: { noBarrel: 1, noTop: 1, noPad: 1, mz: 0.77, draw(H, M, full) {
    H.cyl(0, 0, 0.5, 0.7, 0.036, GX.white);
    H.cone(0, 0, 0.7, 0.06, 0.05, false, GX.aquaOr);
    H.cyl(0, 0.116, -0.04, 0.3, 0.05, GX.water);   // 水のタンク（一人称で前が見えるように、あまり大きくしない）
    H.ball(0, 0.116, -0.04, 0.1, 0.1, 0.07, GX.water); H.ball(0, 0.116, 0.3, 0.1, 0.1, 0.07, GX.water);
    H.cyl(0, -0.085, 0.26, 0.44, 0.032, GX.aquaOr);   // ポンプ
    if (!full) return;
    H.cyl(0, 0.116, 0.1, 0.12, 0.052, GX.waterDk); H.cyl(0, 0.116, 0.18, 0.19, 0.052, GX.waterDk);
    H.cyl(0, 0.172, 0.05, 0.075, 0.02, GX.aquaOr, 'y');   // ふた
    for (const z of [0.02, 0.26]) H.box(0, 0.075, z, 0.03, 0.03, 0.03, GX.white);
    for (let i = 0; i < 4; i++) H.cyl(0, -0.085, 0.29 + i * 0.04, 0.3 + i * 0.04, 0.035, M.dark);
    H.cyl(0, -0.06, 0.44, 0.6, 0.009, M.metal);
    H.seg([0, 0.1, 0.34], [0, 0.03, 0.55], 0.011, GX.waterDk);
    H.cyl(0, 0, 0.756, 0.762, 0.016, M.bore);
  } },
  // サクラ：銃に巻きつく桜の枝と花、銃口のまわりに花びら、後ろにお守り
  ws7: { mz: 0.68, draw(H, M, full) {
    const P = [[0.05, 0.05, -0.1], [0.065, 0.02, 0.06], [0.03, 0.065, 0.2], [-0.035, 0.065, 0.34], [-0.055, 0.03, 0.48], [-0.03, 0.045, 0.6]];
    for (let i = 0; i < P.length - 1; i++) H.seg(P[i], P[i + 1], 0.008, GX.bark);
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; H.ball(Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0.665, 0.04, 0.04, 0.012, i % 2 ? GX.petal : GX.petalDk); }
    if (!full) {
      for (const k of [1, 3, 5]) H.ball(P[k][0], P[k][1] + 0.01, P[k][2], 0.04, 0.04, 0.04, GX.petal);
      return;
    }
    for (const [k, sc] of [[1, 1], [2, 0.8], [3, 1.1], [4, 0.85], [5, 1]]) H.flower(P[k][0], P[k][1] + 0.012, P[k][2], 0.032 * sc);
    H.ball(0.048, 0.07, 0.13, 0.014, 0.018, 0.014, GX.petalDk); H.ball(-0.06, 0.06, 0.42, 0.014, 0.018, 0.014, GX.petalDk);   // つぼみ
    H.seg([0, -0.05, -0.15], [0, -0.13, -0.17], 0.003, GX.charm);   // お守り
    H.box(0, -0.16, -0.17, 0.006, 0.05, 0.035, GX.charm); H.box(0, -0.15, -0.17, 0.007, 0.01, 0.036, GX.pollen);
  } },
  // ピンク：先がハートの形の銃。上に小さなハートの照準、後ろにリボン、横に真珠
  ws8: { noBarrel: 1, noTop: 1, mz: 0.76, draw(H, M, full) {
    H.cyl(0, 0, 0.5, 0.66, 0.036, GX.cream);
    H.heart(0, 0.005, 0.71, 0.11, 0.045, GX.heart);
    H.ball(0, 0.03, -0.13, 0.11, 0.06, 0.03, GX.ribbon);   // リボン
    H.heart(0, 0.11, 0.38, 0.04, 0.02, GX.heart);
    if (!full) return;
    H.cyl(0, 0, 0.6, 0.612, 0.04, GX.heart);
    for (const sd of [1, -1]) H.ball(sd * 0.065, 0.06, -0.15, 0.07, 0.05, 0.02, GX.ribbon);
    H.ball(0, 0.03, -0.14, 0.03, 0.03, 0.03, GX.heart);
    for (const sd of [1, -1]) H.seg([sd * 0.01, 0.02, -0.15], [sd * 0.04, -0.06, -0.17], 0.01, GX.ribbon);
    H.box(0, 0.08, 0.38, 0.012, 0.03, 0.012, GX.cream);
    for (let i = 0; i < 4; i++) H.ball(H.sideX(0.08 + i * 0.09, 0.03) + 0.004, 0.03, 0.08 + i * 0.09, 0.014, 0.014, 0.014, GX.pearl);
    H.cyl(0, 0, 0.745, 0.752, 0.016, M.bore);
  } },
  // ハナビ：花火の筒を4本たばねた銃（色の紙を巻いた筒）、上に火のついた導火線、紙ひもの帯
  ws9: { noBarrel: 1, noTop: 1, mz: 0.72, draw(H, M, full) {
    const T = [[0.026, 0.026, GX.paperR], [-0.026, 0.026, GX.paperB], [0.026, -0.026, GX.paperG], [-0.026, -0.026, GX.paperY]];
    for (const [x, y, mat] of T) { H.cyl(x, y, 0.44, 0.72, 0.024, mat); }
    H.cyl(0, 0, 0.5, 0.52, 0.062, M.metal); H.cyl(0, 0, 0.64, 0.656, 0.062, M.metal);
    H.seg([0, 0.07, 0.18], [0.01, 0.12, 0.12], 0.005, GX.fuse); H.seg([0.01, 0.12, 0.12], [-0.005, 0.15, 0.05], 0.005, GX.fuse);
    H.ball(-0.005, 0.155, 0.045, 0.024, 0.024, 0.024, GX.spark);
    if (!full) return;
    for (const [x, y, mat] of T) { H.cyl(x, y, 0.718, 0.724, 0.016, M.bore); H.cyl(x, y, 0.58, 0.6, 0.0255, mat === GX.paperY ? GX.paperR : GX.paperY); }
    for (let i = 0; i < 3; i++) H.box(H.sideX(0.1 + i * 0.12, 0) + 0.002, 0, 0.1 + i * 0.12, 0.004, 0.02, 0.02, GX.paperY, 0.78);
    for (const [dx, dy] of [[0.03, 0.02], [-0.02, 0.03], [0.02, -0.025], [-0.03, -0.01]]) H.ball(-0.005 + dx, 0.155 + dy, 0.045, 0.006, 0.006, 0.006, GX.spark);
  } },
  // シャドウ：黒い刃の銃。ひし形の銃身、上に後ろへ反ったとげ、下に三日月の刃、横に紫に光る玉
  ws10: { noBarrel: 1, noTop: 1, noPad: 1, mz: 0.78, draw(H, M, full) {
    H.box(0, 0, 0.62, 0.05, 0.05, 0.26, GX.blade, 0, Math.PI / 4);
    H.coneDir([0, 0, 0.75], [0, 0, 1], 0.05, 0.05, GX.blade, Math.PI / 4);
    for (let i = 0; i < 3; i++) H.coneDir([0, 0.055, 0.05 + i * 0.14], [0, 0.9, -1], 0.1 - i * 0.015, 0.03, GX.blade, 0, 0.3);   // とげ
    for (let i = 0; i < 5; i++) { const a = -0.55 + i * 0.28; H.box(0, -0.075 - Math.cos(a) * 0.035, 0.6 + Math.sin(a) * 0.12, 0.008, 0.02, 0.06, GX.blade, -a); }   // 三日月の刃
    H.ball(H.sideX(0.2, 0) + 0.01, 0, 0.2, 0.05, 0.05, 0.05, GX.voidGlow);
    if (!full) return;
    H.cyl(H.sideX(0.2, 0) + 0.004, 0, 0.18, 0.22, 0.04, GX.blade, 'x');
    H.ball(-H.sideX(0.2, 0) - 0.01, 0, 0.2, 0.035, 0.035, 0.035, GX.voidGlow);
    H.cyl(0, 0, 0.765, 0.785, 0.014, GX.voidGlow);
    for (const sd of [1, -1]) H.box(sd * 0.026, 0.0, 0.62, 0.003, 0.006, 0.24, GX.voidGlow, 0, Math.PI / 4);
  } },
};
export const gunMuzzle = (skin) => (GUN_SHAPES[skin] ? GUN_SHAPES[skin].mz : GUN_MUZZLE);
// 銃の前後のはし（銃の z。売り場の板に銃をならべるときに使う）。形の箱の角から測る
const GUN_EXT = new Map();
export function gunExtent(skin = '') {
  if (GUN_EXT.has(skin)) return GUN_EXT.get(skin);
  let z0 = 9, z1 = -9;
  const rec = { draw: (mesh, m) => {
    const ys = mesh === 'box' || mesh === 'sphere' || mesh === 'sphereLo' ? [-0.5, 0.5] : [0, 1];
    for (const x of [-0.5, 0.5]) for (const y of ys) for (const zz of [-0.5, 0.5]) { const z = m[2] * x + m[6] * y + m[10] * zz + m[14]; z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  } };
  drawTranqGun(rec, new Xf(), true, skin);
  const e = [z0, z1];
  GUN_EXT.set(skin, e);
  return e;
}
export function drawTranqGun(R, g, full = true, skin = '') {
  const M = GUN_SKINS[skin] || GUN_MAT;   // 銃の色（お店）
  const SH = GUN_SHAPES[skin] || {};       // 銃の形（お店）
  // ax：筒の向き（ふつうは z。'x' は横向き、'y' は上向き）
  const cyl = (x, y, z0, z1, r, mat, ax = 'z') => {
    // 'x'・'y'：z0〜z1 のまん中の z に、太さ（長さ）z1-z0 の円盤・筒を、x・y の所を中心に置く
    if (ax === 'x') return R.draw('cyl', g.clone().t(x, y, (z0 + z1) / 2).rz(-Math.PI / 2).t(0, -(z1 - z0) / 2, 0).s(2 * r, z1 - z0, 2 * r).m, mat);
    if (ax === 'y') return R.draw('cyl', g.clone().t(x, y - (z1 - z0) / 2, (z0 + z1) / 2).s(2 * r, z1 - z0, 2 * r).m, mat);
    R.draw('cyl', g.clone().t(x, y, z0).rx(Math.PI / 2).s(2 * r, z1 - z0, 2 * r).m, mat);
  };
  const box = (x, y, z, sx, sy, sz, mat, pitch = 0, roll = 0) => R.draw('box', g.clone().t(x, y, z).rx(pitch).rz(roll).s(sx, sy, sz).m, mat);
  const ball = (x, y, z, sx, sy, sz, mat) => R.draw(full ? 'sphere' : 'sphereLo', g.clone().t(x, y, z).s(sx, sy, sz).m, mat);
  // 円すい：back＝true なら z の所が広い口で後ろへ細くなる（らっぱの口）、false なら z から前へとがる
  const cone = (x, y, z, h, r, back, mat) => R.draw('cone', g.clone().t(x, y, z).rx(back ? -Math.PI / 2 : Math.PI / 2).s(2 * r, h, 2 * r).m, mat);
  const orient = (a, d) => { const l = Math.hypot(d[0], d[1], d[2]) || 1, yaw = Math.atan2(d[0], d[2]), pitch = Math.atan2(d[1], Math.hypot(d[0], d[2])); return g.clone().t(a[0], a[1], a[2]).ry(yaw).rx(Math.PI / 2 - pitch); };
  // 向き d へとがる円すい（roll：横につぶす向き、flat：横の太さの割合）
  const coneDir = (a, d, h, r, mat, roll = 0, flat = 1) => R.draw('cone', orient(a, d).ry(roll).s(2 * r * flat, h, 2 * r).m, mat);
  const seg = (a, b, r, mat) => { const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]]; R.draw('cyl', orient(a, d).s(2 * r, Math.hypot(d[0], d[1], d[2]), 2 * r).m, mat); };
  // ハート（横を向く。銃の左右どちらから見てもハートの形）：2つの丸と下のとがり
  const heart = (x, y, z, w, d, mat) => {
    const f = g.clone().t(x, y, z).ry(Math.PI / 2);
    for (const sd of [-1, 1]) R.draw(full ? 'sphere' : 'sphereLo', f.clone().t(sd * 0.27 * w, 0.14 * w, 0).s(0.6 * w, 0.6 * w, d).m, mat);
    R.draw('box', f.clone().t(0, -0.12 * w, 0).rz(Math.PI / 4).s(0.56 * w, 0.56 * w, d * 0.8).m, mat);
  };
  const flower = (x, y, z, r) => {   // 桜の花（5まいの花びらと黄色いまん中）
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; ball(x + Math.cos(a) * r * 0.75, y + 0.004, z + Math.sin(a) * r * 0.75, r * 1.1, r * 0.35, r * 1.1, i % 2 ? GX.petal : GX.petalDk); }
    ball(x, y + 0.008, z, r * 0.5, r * 0.4, r * 0.5, GX.pollen);
  };
  // 胴の太さ（後ろ z=-0.12 で 0.066、前 z=0.52 で 0.054）と、その面の上の x（左の横に貼る物の位置）
  const rad = (z) => 0.066 - (0.066 - 0.054) * clamp((z + 0.12) / 0.64, 0, 1);
  const sideX = (z, y) => Math.sqrt(Math.max(0, rad(z) ** 2 - y * y));
  // 胴（後ろが太く、前へ少し細くなる）・銃身・オレンジの輪・銀色の銃口
  R.draw('limb', g.clone().t(0, 0, 0.52).rx(-Math.PI / 2).s(0.132, 0.64, 0.132).m, M.body);
  ball(0, 0, 0.52, 0.108, 0.108, 0.07, M.body);
  if (!SH.noBarrel) {
    cyl(0, 0, 0.5, 0.63, 0.042, M.body);
    cyl(0, 0, 0.585, 0.603, 0.0465, M.orange);
    cyl(0, 0, 0.63, 0.662, 0.035, M.metal);
  }
  // 上の細い筒・オレンジの留め具
  if (!SH.noTop) {
    cyl(0, 0.098, 0.34, 0.6, 0.0155, M.body);
    cyl(0, 0.098, 0.566, 0.584, 0.0195, M.orange);
  }
  // 下：にぎり
  box(0, -0.085, 0.06, 0.04, 0.1, 0.052, M.body);
  if (SH.draw) SH.draw({ cyl, box, ball, cone, coneDir, seg, heart, flower, rad, sideX }, M, full);
  if (!full) return;
  cyl(0, 0, -0.17, -0.11, 0.072, M.dark);   // 後ろの輪
  if (!SH.noBarrel) { ball(0, 0, 0.662, 0.066, 0.066, 0.024, M.metal); cyl(0, 0, 0.662, 0.676, 0.011, M.bore); }
  box(0, 0.057, 0.22, 0.026, 0.02, 0.44, M.dark);   // 背の出っぱり
  if (!SH.noTop) {
    ball(0, 0.098, 0.34, 0.036, 0.036, 0.05, M.body);   // 筒の後ろの丸いふた
    cyl(0, 0.098, 0.6, 0.608, 0.013, M.metal);
    box(0, 0.077, 0.4, 0.012, 0.03, 0.026, M.body);
    box(0, 0.077, 0.535, 0.012, 0.03, 0.022, M.body);
  }
  // 左の横：うすい黒い枠に青緑の通気口・灰色のパッド・赤い印
  const vz = 0.33;
  box(sideX(vz, 0) - 0.003, -0.004, vz, 0.01, 0.058, 0.085, M.dark);
  for (let i = 0; i < 5; i++) { const y = -0.022 + i * 0.0105; box(sideX(vz, y) + 0.0015, y, vz, 0.004, 0.0048, 0.052, M.teal); }
  if (!SH.noPad) ball(sideX(0.13, -0.01) - 0.004, -0.01, 0.13, 0.016, 0.072, 0.12, M.pad);
  box(sideX(0.235, -0.03) + 0.001, -0.03, 0.235, 0.004, 0.008, 0.013, M.red);
}
const XFS = new Array(NB), BONE_BUF = new Float32Array(NB * 16), TMP = new Float32Array(16);
// 圧縮した体のデータを解いて、レンダラーごとに1回だけ作る
const MESH_CACHE = new WeakMap();
function b64(s) {
  if (typeof atob === 'function') { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
  return new Uint8Array(Buffer.from(s, 'base64'));
}
function decode(d) {
  const pb = b64(d.pos), nb = b64(d.nrm), sb = b64(d.sk), ib = b64(d.idx);
  const p16 = new Int16Array(pb.buffer, pb.byteOffset, d.n * 3), n8 = new Int8Array(nb.buffer, nb.byteOffset, d.n * 3);
  const pos = new Float32Array(d.n * 3), nrm = new Float32Array(d.n * 3), sk = new Float32Array(d.n * 4);
  for (let i = 0; i < d.n * 3; i++) { pos[i] = p16[i] / QP; nrm[i] = n8[i] / 127; }
  for (let v = 0; v < d.n; v++) { sk[v * 4] = sb[v * 3]; sk[v * 4 + 1] = sb[v * 3 + 1]; sk[v * 4 + 2] = sb[v * 3 + 2] / 255; }
  const idx = new Uint16Array(ib.buffer.slice(ib.byteOffset, ib.byteOffset + d.t * 6));
  return { n: d.n, pos, nrm, sk, idx };
}
function bodyMeshes(R) {
  let m = MESH_CACHE.get(R);
  if (m) return m;
  m = { suit: R.makeSkinned(decode(BODY.suit)), black: R.makeSkinned(decode(BODY.black)), visor: R.makeSkinned(decode(BODY.visor)),
    suitLo: R.makeSkinned(decode(BODY.suitLo)), blackLo: R.makeSkinned(decode(BODY.blackLo)), visorLo: R.makeSkinned(decode(BODY.visorLo)) };
  MESH_CACHE.set(R, m);
  return m;
}

// 床に落とす接地影（シャドウマップが使えないとき用）
export function drawBlob(R, ch) {
  const s = 1.0 - Math.min(0.5, ch.y || 0);
  R.draw('disc', new Xf().t(ch.x, 0.015 + (ch.gy || 0), ch.z).s(s, 1, s).m, { c: [0, 0, 0], a: 0.3, u: 1 });
}
