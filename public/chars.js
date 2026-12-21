// 防護服キャラクターの組み立てとポーズ
import { Xf, M4 } from './gl.js';
import { drunkLurch, FLYK } from './shared.js';
import { BODY, QP } from './bodymesh.js';
import { boneXfs, restInverse, NB, HIP } from './skel.js';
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
const BODY_K = 1.1;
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
const GUN_POS = [-0.08, 0.5, 0.22], GUN_TILT = 0.03;      // 胴から見た銃の後ろの端の位置（右へ・上へ・前へ）。台じりを右肩の前に当てる
const AIM_HEAD = [0.4, 0.22, 0.52];                       // 頭はひねった分だけ前へ向け直し、うつむき気味に、首を右（銃の方）へ約30度かしげてスコープをのぞく
const AIM_LL = [0.32, 0.12, 0.3], AIM_RL = [-0.22, 0.14, 0.18];   // 立ち止まった時の足：左足を半歩前、右足を少し後ろ（ひざは軽く曲げる）
const GUN_HOLD = 0.9 / 1.1;                              // 銃の大きさ（BODY_K でかける前。一人称の銃と同じ大きさになる）
const GRIP_PT = [0, -0.11, 0.06], FORE_PT = [0, -0.075, 0.32];   // 銃から見た右手（にぎり）と左手（銃身の下）の場所
function gunPt(p) {
  const m = new Xf().t(GUN_POS[0], GUN_POS[1], GUN_POS[2]).ry(GUN_YAW).rx(GUN_TILT).s(GUN_HOLD).t(p[0], p[1], p[2]).m;
  return [m[12], m[13], m[14]];
}
function handAt(side, A) {
  const fo = new Xf().t(0.215 * side, 0.455, 0).rz(A[1] * side).rx(-A[0]).ry(A[3] * side).t(0, -0.3, 0).rx(-A[2]).t(0, -0.37, 0).m;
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

// ---- 歩き・走り：移動した距離で足を運び、接地中の足は地面に止める ----
const THIGH = 0.42, SHIN = 0.40;
function legIK(fz, fy, hipH) {
  const dy = hipH - fy;
  let d = Math.hypot(fz, dy);
  d = Math.min(d, THIGH + SHIN - 0.002);
  const line = Math.atan2(fz, dy);
  const a = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
  const inner = Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
  return [line + a, Math.PI - inner];
}
function footPath(p, stroke, beta, lift) {
  p = ((p % 1) + 1) % 1;
  if (p < beta) return { z: stroke / 2 - (p / beta) * stroke, y: 0 };
  const u = (p - beta) / (1 - beta);
  return { z: -stroke / 2 + stroke * ease(u), y: lift * Math.sin(Math.PI * u) * (1 - 0.3 * u) };
}
// ch.gp：歩いた距離から決まる足運びの位相、ch.gs：移動の速さ
function gaitPose(P, ch, t, run) {
  // 1周期（2歩）で進む長さ。速くなったぶん歩幅も少し広げる（main.js の足の運びと同じ値）
  const cyc = run ? 2.6 : 1.35, beta = run ? 0.3 : 0.58;
  const gp = ch && ch.gp !== undefined ? ch.gp : t * (run ? 1.8 : 1.55);
  const w = ch && ch.gs !== undefined ? clamp(ch.gs / (run ? 2.0 : 0.6), 0, 1) : 1;
  const stroke = cyc * beta * w, half = Math.max(0.01, stroke / 2);
  const lift = (run ? 0.24 : 0.11) * w;
  const fl = footPath(gp, stroke, beta, lift), fr = footPath(gp + 0.5, stroke, beta, lift);
  // 腰の上下：歩きは両足が着く瞬間に低く、走りは着地で沈んで空中で浮く
  const reach = THIGH + SHIN - 0.01;
  let hip;
  if (!run) {
    const low = Math.sqrt(Math.max(0.3, reach * reach - half * half));
    const top = HIP - 0.015;
    const k = 0.5 + 0.5 * Math.cos(4 * Math.PI * (gp - 0.05));
    hip = top - Math.max(0, top - low + 0.005) * k * w - 0.005;
  } else {
    const k = 0.5 + 0.5 * Math.cos(4 * Math.PI * (gp - 0.15));
    hip = HIP - 0.02 - 0.13 * k * w + 0.03 * (1 - k) * w;
  }
  P.y = hip - HIP;
  const [hl, kl] = legIK(fl.z, fl.y, hip), [hr, kr] = legIK(fr.z, fr.y, hip);
  P.ll = [hl, 0.04, kl]; P.rl = [hr, 0.04, kr];
  // 腕は反対側の足と一緒に振る
  const nl = fl.z / half * w, nr = fr.z / half * w;
  const amp = run ? 0.85 : 0.36;
  P.la = [0.06 - amp * nl, run ? 0.14 : 0.1, (run ? 1.45 : 0.32) + (run ? 0 : 0.22 * Math.max(0, -nl)), 0];
  P.ra = [0.06 - amp * nr, run ? 0.14 : 0.1, (run ? 1.45 : 0.32) + (run ? 0 : 0.22 * Math.max(0, -nr)), 0];
  P.twist = (run ? 0.16 : 0.09) * (nl - nr) / 2;
  P.head[0] = -P.twist * 0.7;
  P.lean = (run ? 0.24 : 0.05) * w + (run ? 0.03 : 0.015) * Math.cos(4 * Math.PI * gp);
  P.side = 0.025 * Math.sin(2 * Math.PI * gp) * w;
}

// ジャンプ：踏み切り → 空中（止まって跳ぶとひざを抱え、走って跳ぶと脚を前後に開く）→ 着地の構え
// 跳んでいる時間は約0.73秒（初速4.4m/s・重力12）
function jumpPose(P, t, ch) {
  const run = clamp(((ch && ch.gs) || 0) - 0.9, 0, 1.4) / 1.4;
  const up = ease(clamp(t / 0.16, 0, 1));                  // 踏み切り
  const tuck = ease(clamp((t - 0.06) / 0.24, 0, 1)) * (1 - ease(clamp((t - 0.42) / 0.26, 0, 1)));   // 空中で縮む
  const fall = ease(clamp((t - 0.42) / 0.28, 0, 1));       // 着地に向けて脚を伸ばす
  // 止まって跳ぶ：腕を振り上げ → ひざを抱える
  const sll = [lerp(lerp(-0.12, 1.15, tuck), 0.35, fall), 0.1 + 0.06 * tuck, lerp(lerp(0.12, 1.75, tuck), 0.45, fall)];
  const srl = [lerp(lerp(-0.08, 1.05, tuck), 0.3, fall), 0.1 + 0.06 * tuck, lerp(lerp(0.1, 1.65, tuck), 0.4, fall)];
  const air = tuck * (1 - fall);
  const sla = [lerp(0.3, 2.7, up * (1 - tuck) * (1 - fall)) + 0.1 * air + 0.25 * fall, 0.3 + 1.0 * air + 0.8 * fall, 0.25 + 0.35 * air + 0.2 * fall, 0];
  // 走って跳ぶ：右足を前、左足を後ろに大きく開く
  const sp = up * (1 - 0.65 * fall);
  const rll = [lerp(0.2, -0.65, sp), 0.06, lerp(0.3, 1.45, sp) * (1 - 0.5 * fall)];
  const rrl = [lerp(0.2, 1.25, sp) - 0.6 * fall, 0.06, lerp(0.3, 0.55, sp)];
  const rla = [lerp(0.2, 1.7, sp), 0.25, lerp(0.4, 0.9, sp), 0];
  const rra = [lerp(0.2, -0.75, sp), 0.3, lerp(0.4, 0.5, sp), 0];
  const mix = (a, b) => a.map((v, i) => lerp(v, b[i], run));
  P.ll = mix(sll, rll); P.rl = mix(srl, rrl);
  P.la = mix(sla, rla); P.ra = mix(sla, rra);
  P.lean = lerp(-0.08 * up * (1 - tuck) + 0.2 * tuck + 0.06 * fall, 0.3 * up - 0.12 * fall, run);
  P.head[1] = lerp(-0.18 * up * (1 - tuck) + 0.08 * tuck, -0.05, run);
  P.twist = run * 0.18 * sp;
  P.y = 0.04 * tuck * (1 - run);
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
// 拍手の手の開き（0＝手が合わさる、1＝いちばん開く）
const clapOpen = (t, at, per) => 0.5 - 0.5 * Math.cos(2 * Math.PI * (t - at) / per);
// 暴発の拍手：勢いよく打ち合わせる形（0＝合わさる、1＝いちばん開く）。合わさった瞬間（u=0）から少しくっつけたまま →
//  大きく開く → 最後に一気に閉じる（閉じる直前がいちばん速い）。前のなめらかな波だと、震えているように見えた
function clapSnap(t, at, per) {
  const u = ((((t - at) / per) % 1) + 1) % 1;
  if (u < 0.1) return 0;
  if (u < 0.5) { const e = (u - 0.1) / 0.4; return 1 - (1 - e) * (1 - e); }
  const v = (u - 0.5) / 0.5;
  return 1 - v * v * v;
}
// 拍手の腕（参考動画どおり）：手を合わせた形＝顔の前で手のひらをそろえる、
// いちばん開いた形＝ひじを横に張って前腕を立て、手を頭の高さで肩より外へ大きく広げる
const CLAP_SHUT = [1.15, 0.3, 1.65, -0.35], CLAP_OPEN = [0.5, 0.95, 1.6, 0.6];
function clapArms(P, t, A = 1) {
  // ch.clapAge：最後にボタンを押してからの秒数（ゲームの中）。ないとき（本の絵など）は一定のリズムでたたく
  const age = P.ch && Number.isFinite(P.ch.clapAge) ? P.ch.clapAge : null;
  const k = ease(clamp(t / (age !== null ? 0.1 : CLAP.relAt), 0, 1));
  const o = age !== null ? (age < CLAP.hit ? 1 - ease(age / CLAP.hit) : ease(clamp((age - CLAP.hit) / CLAP.reopen, 0, 1)))
    : t < CLAP.relAt ? 1 : clapOpen(t, CLAP.relAt, CLAP.rel);
  const rest = [0.05, 0.12, 0.15, 0];
  const arm = CLAP_SHUT.map((v, i) => lerp(rest[i], lerp(v, CLAP_OPEN[i], o), k));
  P.la = arm; P.ra = arm.slice();
  return o;
}
// 飛び蹴り（ジャンプ中にキック。参考動画どおり、足から飛ぶ横向きの飛び蹴り。秒数は shared.js の FLYK）
//  〜0.1秒：空中で体を横に向け、蹴る足のひざを胸へ引きつける → 〜0.2秒：足から前へ蹴り出す（体は横向きで水平。
//  下になった左手は床の方へ、右手は胸の前）→ 〜0.5秒：そのまま足から飛び、落ちる前に手を床へ出す →
//  0.5秒：床に落ちる → 〜0.8秒：転がるようにひざをついて丸まる（頭を床へ）→ 1.55秒まで丸まったまま（ときどき小さく震える）
//  → 「よいしょ」と立ち上がる（全体の 2.6秒は前と同じ）：両手で床を押して四つんばい → 右足を前に出して片ひざ立ち、両手を右ひざに
//  → ひざを押して、前かがみのまま立ち上がる → まっすぐ立つ。立ち上がりながら前へ向き直る
//  spin：体を進む向きから90度横へ回す、roll：横向きのまま倒して水平に（頭が後ろ、足が前）
const FK_SIDE = Math.PI / 2;
const FK_CHAMBER = { spin: FK_SIDE, roll: -0.9, pitch: 0, y: -0.15, lean: 0.2, head: [0, 0.4], la: [0.6, 0.9, 1.0, 0], ra: [0.9, 0.5, 1.6, 0], ll: [1.2, 0.15, 1.9], rl: [1.55, -0.05, 2.15] };
const FK_KICK = { spin: FK_SIDE, roll: -1.35, pitch: 0, y: -0.3, lean: 0.15, head: [0, 0.55], la: [0.2, 1.45, 0.3, 0], ra: [0.75, 0.3, 1.45, 0], ll: [1.25, 0.2, 1.95], rl: [0.05, -0.08, 0.02] };
const FK_CATCH = { spin: FK_SIDE, roll: -1.45, pitch: 0, y: -0.42, lean: 0.3, head: [0, 0.3], la: [0.4, 1.6, 0.1, 0], ra: [1.2, 0.6, 0.6, 0], ll: [0.9, 0.2, 1.5], rl: [0.3, 0, 0.4] };
const FK_BALL = { spin: FK_SIDE, roll: 0, pitch: 0, y: -0.41, lean: 1.75, head: [0.15, 0.35], la: [1.55, 0.42, 1.35, 0], ra: [1.5, 0.4, 1.4, 0], ll: [0.6, 0.12, 2.17], rl: [0.6, 0.12, 2.17] };
// よいしょと立ち上がる：四つんばい → 片ひざ立ちで両手を右ひざに → ひざを押して前かがみで立つ
const FK_HANDS = { spin: FK_SIDE, roll: 0, pitch: 0, y: -0.36, lean: 1.15, head: [0, -0.25], la: [1.2, 0.3, 0.2, 0], ra: [1.2, 0.3, 0.2, 0], ll: [0.1, 0.12, 1.6], rl: [0.1, 0.12, 1.6] };
const FK_HALF = { spin: 0.9, roll: 0, pitch: 0, y: -0.4, lean: 0.55, head: [0, -0.15], la: [0.96, -0.15, 0.6, 0], ra: [0.96, 0.05, 0.6, 0], ll: [0, 0.1, 1.57], rl: [1.5, 0.05, 1.55] };
const FK_PUSH = { spin: 0.3, roll: 0, pitch: 0, y: -0.17, lean: 0.7, head: [0, -0.1], la: [0.85, 0, 0.3, 0], ra: [0.85, 0.05, 0.3, 0], ll: [0.45, 0.06, 0.8], rl: [0.75, 0.06, 0.9] };
const FK_UP = { hands: 1.55, half: 1.78, hold: 2.05, push: 2.17, stand: 2.42 };   // 各段階の始まりの秒
function fkSet(P, A, B, k) {
  for (const n of ['spin', 'roll', 'pitch', 'y', 'lean']) P[n] = lerp(A[n] || 0, B[n] || 0, k);
  for (const n of ['head', 'la', 'ra', 'll', 'rl']) P[n] = A[n].map((v, i) => lerp(v, B[n][i] || 0, k));
}
function flyKickPose(P, t) {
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
  } else if (t < FK_UP.hands) {
    // 丸まったまま（息をして、ときどき小さく震える）
    fkSet(P, FK_BALL, FK_BALL, 0);
    const b = t - F.land;
    P.lean += 0.03 * Math.sin(b * 4.2); P.head[0] += 0.08 * Math.sin(b * 1.7);
    P.roll = 0.03 * Math.sin(b * 23) * Math.max(0, Math.sin(b * 2.4));
  } else if (t < FK_UP.half) fkSet(P, FK_BALL, FK_HANDS, ease((t - FK_UP.hands) / (FK_UP.half - FK_UP.hands)));      // 両手で床を押して四つんばい
  else if (t < FK_UP.hold) fkSet(P, FK_HANDS, FK_HALF, ease((t - FK_UP.half) / (FK_UP.hold - FK_UP.half)));          // 右足を前へ出して片ひざ立ち
  else if (t < FK_UP.push) {
    fkSet(P, FK_HALF, FK_HALF, 0);                                                                                      // 「よい…」：ひざに手をついて、ひと呼吸
    P.y -= 0.025 * Math.sin(((t - FK_UP.hold) / (FK_UP.push - FK_UP.hold)) * Math.PI); P.lean += 0.06 * Math.sin(((t - FK_UP.hold) / (FK_UP.push - FK_UP.hold)) * Math.PI);
  } else if (t < FK_UP.stand) fkSet(P, FK_HALF, FK_PUSH, ease((t - FK_UP.push) / (FK_UP.stand - FK_UP.push)));       // 「…しょ」：ひざを押して立ち上がる
  else fkSet(P, FK_PUSH, basePose(), ease(clamp((t - FK_UP.stand) / (F.end - FK_UP.stand), 0, 1)));                  // まっすぐ立つ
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
  // 撃たれた保菌者：キックと同じように吹っ飛んで、あおむけに倒れたまま（起き上がらない）
  if (kind === 'down') { kind = 'ragdoll'; t = Math.min(t, 1.85); }
  switch (kind) {
    case 'idle': {
      P.lean = 0.02 * s(t * 1.6); P.la[0] = P.ra[0] = 0.05 + 0.03 * s(t * 1.6);
      // ときどきゆっくり左右を見回し、体重を片足に移す（人ごとに時間をずらす。NPC も保菌者も同じ動き）
      const T = (ch && ch.clock !== undefined ? ch.clock : t) + (ch ? idNum(ch.id) * 0.37 : 0);
      const look = s(T * 0.23) * s(T * 0.11 + 1.3);
      P.head[0] += 0.45 * look * Math.abs(look);
      const shift = s(T * 0.17 + 0.6);
      P.side = 0.022 * shift;
      P.ll[2] += 0.07 * Math.max(0, -shift); P.rl[2] += 0.07 * Math.max(0, shift);   // 体重を乗せない方のひざを少し曲げる
      break;
    }
    case 'look':
      P.head[0] = 0.9 * s(t * 1.4); P.twist = 0.15 * s(t * 1.4);
      break;
    case 'walk': gaitPose(P, ch, t, false); break;
    case 'run': gaitPose(P, ch, t, true); break;
    case 'jump': jumpPose(P, t, ch); break;
    case 'land': {
      // 着地：ひざを曲げて受け止め、すっと戻る
      const k = t < 0.07 ? ease(t / 0.07) : 1 - ease(clamp((t - 0.07) / 0.26, 0, 1));
      P.y = -0.17 * k;
      const [h, kn] = legIK(0.06, 0, HIP + P.y);
      P.ll = [h, 0.07, kn]; P.rl = [h, 0.07, kn];
      P.lean = 0.28 * k; P.head[1] = -0.12 * k;
      P.la = [0.35 + 0.45 * k, 0.32 + 0.2 * k, 0.45 + 0.4 * k, 0]; P.ra = [0.35 + 0.45 * k, 0.32 + 0.2 * k, 0.45 + 0.4 * k, 0];
      break;
    }
    case 'sit':
      P.y = -0.37; P.ll = [1.57, 0.08, 1.57]; P.rl = [1.57, 0.08, 1.57];
      P.la = [0.55, 0.15, 0.6]; P.ra = [0.55, 0.15, 0.6]; P.lean = -0.05;
      break;
    case 'salute': {
      // 右目の上へゆっくり手を上げ、少し止めてから右下へ伸ばす
      // 0〜0.6秒：腕を頭の上まで上げる → 〜1.25秒：右目の上で構える → 1.25〜1.75秒：右下へ伸ばす → そのままキープ
      const k1 = ease(clamp(t / 0.6, 0, 1)), k2 = ease(clamp(t / 0.55, 0, 1)), k3 = ease(clamp((t - 0.12) / 0.48, 0, 1));
      const k = ease(clamp((t - 1.25) / 0.5, 0, 1));
      const up = [lerp(2.5, 2.8, k), lerp(-0.5, -1.1, k), lerp(1.7, 1.85, k), lerp(-1.9, -2.7, k)];
      P.ra = [lerp(0.05, up[0], k1), lerp(0.14, up[1], k3), lerp(0.15, up[2], k2), lerp(0, up[3], k3)];
      const st = ease(clamp(t / 0.3, 0, 1));
      P.head[1] = -0.04 * st; P.lean = -0.02 * st;
      P.la = [0.05 * (1 - st), 0.12 - 0.06 * st, 0.15 - 0.1 * st, 0]; P.ll = [0, 0.03 - 0.01 * st, 0]; P.rl = [0, 0.03 - 0.01 * st, 0];
      break;
    }
    case 'drink':
      if (t < 1.5) { P.ra = [1.35, 0.05, 0.25 + 0.2 * s(t * 8)]; }
      else { P.ra = [1.25, 0.25, 2.25]; P.head[1] = -0.35; P.can = true; }
      break;
    case 'knock':
      P.pivot = 0.0; P.pitch = -1.5; P.y = 0.33;
      P.la = [0.4, 1.0, 0.3]; P.ra = [0.4, 1.0, 0.3]; P.ll = [0.1, 0.25, 0.1]; P.rl = [0.1, 0.25, 0.1];
      if (kind === 'knock' && t > 2.3) { const k = ease(clamp((t - 2.3) / 0.7, 0, 1)); P.pitch = lerp(-1.5, 0, k); P.y = lerp(0.33, 0, k); }
      break;
    case 'rel':
      // 歩ける発散は、脚は歩きのまま上半身で発散する
      P.ch = ch;
      if (ch && (ch.gs || 0) > 0.35 && sym !== 'breakdance' && sym !== 'moonwalk') { gaitPose(P, ch, t, false); relUpper(P, sym, t, amp); }
      else relPose(P, sym, t, amp);
      delete P.ch;
      break;
    case 'kick': {
      // 右足の前蹴り（0.65秒）：腰を落として構える → ひざを胸まで引き上げる → 上体を大きく反らせて足裏で押し出す → 下ろす
      const a = ease(clamp(t / 0.1, 0, 1));                 // 構え
      const ch1 = ease(clamp((t - 0.07) / 0.12, 0, 1));     // ひざを引き上げる
      const ex = ease(clamp((t - 0.19) / 0.08, 0, 1));      // 蹴り出す（速く）
      const on = 1 - ease(clamp((t - 0.4) / 0.25, 0, 1));   // 戻す
      P.rl = [lerp(lerp(0.15 * a, 1.8, ch1), 1.5, ex) * on, 0.05, lerp(lerp(0.3 * a, 2.15, ch1), 0.04, ex) * on];
      P.ll = [(0.18 * a - 0.32 * ex) * on, 0.06, (0.35 * a - 0.1 * ex) * on];   // 軸足：ひざを曲げて踏ん張る
      P.y = (-0.07 * a - 0.02 * ex) * on;
      P.lean = (0.12 * a * (1 - ch1) - 0.16 * ch1 - 0.36 * ex) * on;        // 構えで少し前へ、蹴り出しで後ろへ反る
      P.twist = (-0.18 * ch1 + 0.22 * ex) * on; P.side = -0.05 * ex * on;
      P.head[1] = (0.1 * ch1 + 0.25 * ex) * on;                             // 反っても顔は相手へ
      // 腕：構えでこぶしを胸の前に上げ、蹴り出しで横・後ろへ振ってバランスをとる
      P.la = [lerp(0.95 * a, -0.45, ex) * on + 0.05 * (1 - on), lerp(0.3, 1.05, ex) * on + 0.12 * (1 - on), lerp(1.7 * a, 0.35, ex) * on + 0.15 * (1 - on), 0];
      P.ra = [lerp(1.05 * a, -0.6, ex) * on + 0.05 * (1 - on), lerp(0.25, 0.85, ex) * on + 0.12 * (1 - on), lerp(1.8 * a, 0.3, ex) * on + 0.15 * (1 - on), 0];
      break;
    }
    case 'flykick': flyKickPose(P, t); break;
    case 'ragdoll': {
      // キックで吹っ飛ぶ：脱力した人形のように背中から飛び（0〜0.7秒）、あおむけに倒れて手足を投げ出し（〜1.9秒）、起き上がる（〜2.6秒）
      const FLY = 0.7, UP = 1.9, END = 2.6;
      const LIE = { la: [0.35, 1.25, 0.25, 0], ra: [0.15, 0.95, 0.55, 0], ll: [0.12, 0.32, 0.25], rl: [0.05, 0.22, 0.1] };
      const FE = { la: [1.9, 0.55, 0.35, 0], ra: [2.2, 0.4, 0.6, 0], ll: [0.2, 0.18, 0.0], rl: [0.1, 0.25, 0.2] };
      const mixA = (x, y, k) => x.map((v, i) => lerp(v, y[i], k));
      P.pivot = 0;
      if (t < FLY) {
        const u = t / FLY, f = s(u * Math.PI);
        P.pitch = -1.5 * ease(u) - 0.25 * f;          // 少し回りすぎてから落ちる
        P.y = 0.33 * ease(u) + 0.75 * u * (1 - u) * 2;   // 放物線で浮く
        P.roll = 0.35 * f; P.lean = 0.25 * f;
        // 手足は体より遅れて、蹴られた側（前）へなびく
        P.la = [1.9 + 0.3 * s(t * 17), 0.55 + 0.3 * f, 0.35, 0]; P.ra = [2.2 + 0.25 * s(t * 15 + 1), 0.4 + 0.2 * f, 0.6, 0];
        P.ll = [0.2 + 0.9 * f, 0.18, 0.7 * f]; P.rl = [0.1 + 1.2 * f, 0.25, 0.2 + 0.4 * f];
        P.head[1] = 0.55 * f - 0.2 * u;
      } else if (t < UP) {
        // 床に落ちて小さく弾み、手足がばたっと落ちて動かない
        const v = t - FLY, k = ease(clamp(v / 0.3, 0, 1));
        P.pitch = -1.5; P.y = 0.33 + 0.06 * Math.max(0, s(clamp(v / 0.22, 0, 1) * Math.PI));
        P.la = mixA(FE.la, LIE.la, k); P.ra = mixA(FE.ra, LIE.ra, k); P.ll = mixA(FE.ll, LIE.ll, k); P.rl = mixA(FE.rl, LIE.rl, k);
        P.head[0] = 0.55 * k; P.head[1] = -0.1;
      } else {
        // ゆっくり起き上がる
        const k = ease(clamp((t - UP) / (END - UP), 0, 1)), B = basePose();
        P.pitch = lerp(-1.5, 0, k); P.y = lerp(0.33, 0, k);
        P.la = mixA(LIE.la, B.la, k); P.ra = mixA(LIE.ra, B.ra, k); P.ll = mixA(LIE.ll, B.ll, k); P.rl = mixA(LIE.rl, B.rl, k);
        // 手で床を押して、ひざを曲げながら体を起こす
        const m = s(k * Math.PI);
        P.lean += 0.75 * m; P.ll = [P.ll[0] + 0.9 * m, P.ll[1], P.ll[2] + 1.3 * m]; P.rl = [P.rl[0] + 0.7 * m, P.rl[1], P.rl[2] + 1.0 * m];
        P.la = [P.la[0] - 0.5 * m, P.la[1] + 0.3 * m, P.la[2], 0]; P.ra = [P.ra[0] - 0.5 * m, P.ra[1] + 0.3 * m, P.ra[2], 0];
        P.head[0] = 0.55 * (1 - k); P.head[1] = -0.1 * (1 - k) + 0.2 * m;
      }
      break;
    }
    case 'flinch': {
      // 撃たれた NPC：倒れずに、のけぞって少しよろけるだけ（0.7秒）
      const k = s(clamp(t / 0.7, 0, 1) * Math.PI), k2 = s(clamp(t / 0.35, 0, 1) * Math.PI);
      P.lean = -0.32 * k; P.head[1] = -0.25 * k2; P.roll = 0.1 * k * s(t * 11); P.twist = 0.2 * k;
      P.la = [0.35 * k + 0.05, 0.22 * k + 0.12, 0.6 * k + 0.15, 0]; P.ra = [0.25 * k + 0.05, 0.3 * k + 0.12, 0.5 * k + 0.15, 0];
      P.ll = [-0.25 * k, 0.06, 0.15 * k]; P.rl = [0.2 * k, 0.06, 0.35 * k];
      break;
    }
    case 'stumble': {
      // 蹴られてよろける
      const k = Math.sin(clamp(t / 0.9, 0, 1) * Math.PI);
      P.lean = -0.35 * k; P.roll = 0.12 * k * s(t * 9); P.head[1] = 0.3 * k;
      P.la = [0.9 * k, 0.9 * k, 0.4]; P.ra = [1.1 * k, 0.7 * k, 0.3];
      P.ll = [-0.3 * k, 0.1, 0.4 * k]; P.rl = [0.35 * k, 0.1, 0.2 * k];
      break;
    }
    case 'burst': P.ch = ch; burstPose(P, sym, t); delete P.ch; break;
    default: break;
  }
  // 監視員はいつも両手で銃を構える（倒れた時・蹴られて吹っ飛ぶ時は別）。少し前かがみ
  if (ch && ch.type === 'r' && kind !== 'down' && kind !== 'ragdoll') {
    P.ra = RIFLE_R.slice(); P.la = RIFLE_L.slice(); P.lean += 0.1; P.twist += AIM_TWIST;
    P.head = [P.head[0] * 0.3 + AIM_HEAD[0], P.head[1] * 0.3 + AIM_HEAD[1], AIM_HEAD[2]];
    if (kind === 'idle') { P.ll = AIM_LL.slice(); P.rl = AIM_RL.slice(); P.y -= 0.03; }   // 立ち止まったら、左足を半歩前に出して少し腰を落とす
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
function beatSmall(P, t) {
  const s = Math.sin;
  const k = ease(clamp(t / 0.12, 0, 1)) * (1 - ease(clamp((t - 0.7) / 0.2, 0, 1)));
  let pu = 0;
  for (const h of [0.02, 0.35, 0.57]) if (t >= h) pu = Math.max(pu, Math.exp(-(t - h) * 14));
  P.lean = (0.14 + 0.06 * pu) * k; P.y = -0.035 * pu * k;
  P.head[1] = (0.05 + 0.18 * pu) * k; P.head[0] = 0.12 * s(t * 11) * k; P.side = 0.05 * s(t * 11) * k;
  // 両手を口元（バイザーの下）に当てる
  P.ra = [lerp(0.05, 0.9, k), lerp(0.12, -0.2, k), lerp(0.15, 2.2, k), lerp(0, -0.8, k)];
  P.la = [lerp(0.05, 0.95, k), lerp(0.12, -0.15, k), lerp(0.15, 2.15, k), lerp(0, -0.75, k)];
}
function relPose(P, sym, t, A = 1) {
  const s = Math.sin;
  const move = Math.floor(t / 2) % 3;    // 2秒ごとに技が変わる
  switch (sym) {
    case 'dance':
      if (move === 0) {
        P.la = [0.7 + 0.4 * A * s(t * 8), 0.4, 1.3]; P.ra = [0.7 - 0.4 * A * s(t * 8), 0.4, 1.3];
        P.twist = 0.3 * A * s(t * 8); P.y = -0.03 * A * Math.abs(s(t * 8)); P.ll[2] = P.rl[2] = 0.2;
      } else if (move === 1) {
        const up = s(t * 6) > 0;
        P.ra = up ? [2.7, 0.5, 0.1] : [0.5, 0.9, 0.1]; P.la = [0.4, 0.2, 1.6];
        P.side = 0.1 * A * s(t * 6); P.ll = [0.25 * s(t * 6), 0.12, 0.3]; P.rl = [-0.25 * s(t * 6), 0.12, 0.3];
      } else {
        P.la = [1.4, 0.2 + 0.5 * s(t * 7), 1.4 + 0.3 * s(t * 7)]; P.ra = [1.4, 0.2 - 0.5 * s(t * 7), 1.4 - 0.3 * s(t * 7)];
        P.side = 0.16 * A * s(t * 7); P.twist = -0.2 * s(t * 7); P.y = -0.06;
        P.ll = [0.15, 0.2, 0.35]; P.rl = [0.15, 0.2, 0.35];
      }
      break;
    case 'moonwalk': {
      const ph = t * 5 * (A > 1 ? 1.3 : 1);
      P.ll = [-0.25 * s(ph), 0.03, Math.max(0, s(ph)) * 0.6]; P.rl = [0.25 * s(ph), 0.03, Math.max(0, -s(ph)) * 0.6];
      P.lean = -0.08; P.la = [0.15, 0.2, 0.6]; P.ra = [0.15, 0.2, 0.6];
      break;
    }
    case 'breakdance': {
      // 3段階：ステップ（トップロック）→ 床技（6歩）→ 大技（ウィンドミル・フリーズ）
      const level = A > 2 ? 2 : A > 1 ? 1 : 0;
      if (level === 2) {
        const ph = t % 3.2;
        if (ph < 2.0) {
          // ウィンドミル：背中で転がりながら脚を大きく回す
          P.pivot = 0.5; P.y = -0.35; P.pitch = -1.2; P.roll = 0.6 * s(t * 8); P.spin = t * 7;
          P.ll = [0.7, 1.0 + 0.35 * s(t * 8), 0]; P.rl = [0.7, 1.0 - 0.35 * s(t * 8), 0];
          P.la = [1.4, 0.5, 0.2]; P.ra = [1.4, 0.5, 0.2];
        } else {
          // フリーズ：片手で体を支えて止まる
          P.y = -0.45; P.lean = 1.0; P.roll = 0.45; P.ll = [1.5, 0.7, 1.9]; P.rl = [0.5, 0.3, 0.2];
          P.la = [1.7, 0.5, 0.2]; P.ra = [2.6, 1.0, 0.3]; P.head[1] = 0.25;
        }
        break;
      }
      if (level === 0) {
        // トップロック：その場でステップ
        const ph = t * 6;
        P.ll = [0.35 * Math.max(0, s(ph)), 0.15 + 0.15 * s(ph), 0.5 * Math.max(0, s(ph))];
        P.rl = [0.35 * Math.max(0, -s(ph)), 0.15 - 0.15 * s(ph), 0.5 * Math.max(0, -s(ph))];
        P.la = [1.2, 0.3 + 0.3 * s(ph), 1.5]; P.ra = [1.2, 0.3 - 0.3 * s(ph), 1.5]; P.twist = 0.3 * s(ph); P.lean = 0.1;
      } else {
        // 6歩：しゃがんで手をつき、足を回す
        P.y = -0.4; P.ll = [0.9, 0.35 + 0.35 * s(t * 8), 1.5]; P.rl = [0.9, 0.35 - 0.35 * s(t * 8), 1.5]; P.lean = 0.6;
        P.la = [1.0 + 0.7 * s(t * 8), 0.4, 0.4]; P.ra = [1.0 - 0.7 * s(t * 8), 0.4, 0.4]; P.twist = 0.45 * s(t * 8); P.spin = 0.6 * s(t * 4);
      }
      break;
    }
    case 'beatbox': {
      if (A > 1) {
        // 大きく（約1.6秒）：前かがみで片手を口元に、もう片方の腕でリズムを取り、体をひねりながら激しく刻む
        const k = ease(clamp(t / 0.18, 0, 1)) * (1 - ease(clamp((t - 1.35) / 0.25, 0, 1)));
        const ph = t / 0.19, pu = Math.exp(-(ph - Math.floor(ph)) * 4);   // 8分のビートごとの跳ね
        P.lean = (0.62 + 0.1 * pu) * k; P.y = (-0.13 - 0.05 * pu) * k;
        const [h, kn] = legIK(0.06, 0, HIP + P.y);
        P.ll = [h, 0.12, kn]; P.rl = [h, 0.12, kn];
        P.twist = 0.45 * s(t * 4.2) * k; P.spin = 0.35 * s(t * 2.1) * k; P.side = 0.06 * s(t * 8.3) * k;
        P.head[1] = (-0.35 + 0.22 * pu) * k;   // 前かがみでも顔は前へ。ビートでうなずく
        P.ra = [lerp(0.05, 0.9, k), lerp(0.12, -0.2, k), lerp(0.15, 2.2, k), lerp(0, -0.8, k)];   // 片手は口元
        P.la = [lerp(0.05, 0.7 + 0.6 * pu, k), lerp(0.12, 0.55, k), lerp(0.15, 1.3, k), 0];
      } else beatSmall(P, t);
      break;
    }
    case 'bulb':
      P.jitter = 0.03 * A; P.la = [0.25, 0.45 + 0.2 * s(t * 30), 0.2]; P.ra = [0.25, 0.45 - 0.2 * s(t * 30), 0.2];
      P.twist = 0.12 * A * s(t * 26);
      break;
    case 'curse':
      // 中指を立てる（全力は両手で）
      P.ra = [1.25 + 0.12 * s(t * 9), 0.15, 1.35, 0]; P.fingR = true;
      if (A > 1) { P.la = [1.25 + 0.12 * s(t * 9 + 1), 0.15, 1.35, 0]; P.fingL = true; P.lean = 0.12 + 0.05 * s(t * 9); }
      else { P.la = [0.1, 0.1, 0.2, 0]; P.lean = 0.06; }
      P.head[1] = 0.08 * s(t * 5);
      break;
    case 'fart': {
      // 押している間：おしりを突き出して踏ん張る。長くなるほど体がぶるぶる震える
      const k = ease(clamp(t / 0.2, 0, 1)), buri = clamp((t - 0.55) / 0.3, 0, 1);
      P.y = -0.1 * k - 0.03 * buri * Math.abs(s(t * 47)); P.lean = 0.34 * k; P.head[1] = 0.15 * k;
      P.ll = [0.35 * k, 0.14, 0.55 * k]; P.rl = [0.35 * k, 0.14, 0.55 * k];
      P.la = [0.25, 0.25 + 0.2 * k, 0.9 * k, 0]; P.ra = [0.25, 0.25 + 0.2 * k, 0.9 * k, 0];
      P.jitter = 0.012 * buri; P.side = 0.03 * buri * s(t * 30);
      break;
    }
    case 'drunk':
      if (t < 0.7) { P.head[1] = -0.35 * A * Math.sin((t / 0.7) * Math.PI); P.la = [0.9, 0.1, 1.9]; P.lean = -0.08 * A; }
      break;
    case 'sneeze':
      if (t < 0.25) { P.head[1] = -0.25 * A * (t / 0.25); }
      else if (t < 0.45) { P.head[1] = 0.35 * A; P.lean = 0.2 * A; }
      break;
    case 'clap': {
      // その場で顔の前で拍手（体と頭は動かさない）
      clapArms(P, t, A);
      P.lean = 0.03;
      break;
    }
    case 'bigbutt':
      // しゃがんでお尻を振る
      P.y = -0.16; P.lean = 0.38; P.ll = [0.55, 0.22, 0.9]; P.rl = [0.55, 0.22, 0.9];
      P.side = 0.2 * A * s(t * 14); P.twist = 0.22 * A * s(t * 14);
      P.la = [0.7, 0.3, 0.8]; P.ra = [0.7, 0.3, 0.8];
      break;
    default: break;
  }
}

function relUpper(P, sym, t, A = 1) {
  const s = Math.sin;
  const move = Math.floor(t / 2) % 3;
  switch (sym) {
    case 'dance':
      if (move === 1) { const up = s(t * 6) > 0; P.ra = up ? [2.7, 0.5, 0.1, 0] : [0.5, 0.9, 0.1, 0]; P.la = [0.4, 0.2, 1.6, 0]; }
      else if (move === 2) { P.la = [1.4, 0.2 + 0.5 * s(t * 7), 1.4, 0]; P.ra = [1.4, 0.2 - 0.5 * s(t * 7), 1.4, 0]; P.side += 0.1 * s(t * 7); }
      else { P.la = [0.8 + 0.45 * A * s(t * 8), 0.45, 1.35, 0]; P.ra = [0.8 - 0.45 * A * s(t * 8), 0.45, 1.35, 0]; }
      P.twist += 0.25 * s(t * 8); P.y -= 0.025 * Math.abs(s(t * 8)); P.head[1] = 0.08 * s(t * 16);
      break;
    case 'beatbox': {
      // 歩きながら：上半身だけ（「大きく」は止まって刻むので、ここでは小さくと同じ動き）
      const lean0 = P.lean, side0 = P.side; beatSmall(P, t); P.lean += lean0; P.side += side0; P.y = 0;
      break;
    }
    case 'bulb':
      P.jitter = 0.03 * A; P.la = [0.3, 0.45, 0.25, 0]; P.ra = [0.3, 0.45, 0.25, 0]; P.twist += 0.1 * s(t * 26);
      break;
    case 'curse':
      P.ra = [1.25 + 0.12 * s(t * 9), 0.15, 1.35, 0]; P.fingR = true;
      if (A > 1) { P.la = [1.25 + 0.12 * s(t * 9 + 1), 0.15, 1.35, 0]; P.fingL = true; }
      break;
    case 'fart': {
      const k = ease(clamp(t / 0.2, 0, 1)), buri = clamp((t - 0.55) / 0.3, 0, 1);
      P.lean += 0.18 * k; P.y -= 0.03 * k; P.jitter = 0.01 * buri; P.side += 0.03 * buri * s(t * 30);
      break;
    }
    case 'drunk':
      if (t < 0.7) { P.head[1] = -0.35 * A * Math.sin((t / 0.7) * Math.PI); P.la = [0.9, 0.1, 1.9, 0]; }
      break;
    case 'sneeze':
      if (t < 0.25) P.head[1] = -0.25 * A * (t / 0.25);
      else if (t < 0.45) { P.head[1] = 0.35 * A; P.lean += 0.15 * A; }
      break;
    case 'bigbutt':
      P.side += 0.16 * A * s(t * 16); P.twist += 0.18 * A * s(t * 16); P.lean += 0.08;
      break;
    case 'clap': clapArms(P, t, A); break;
    default: break;
  }
}

function burstPose(P, sym, t) {
  const s = Math.sin, c = Math.cos;
  switch (sym) {
    case 'dance': {
      if (t < 5.1) {
        const beat = Math.floor(t * 2) % 2;
        P.ra = beat ? [2.6, 0.7, 0.1] : [0.6, 0.9, 0.1];
        P.la = [0.3, 0.5, 1.9];
        P.twist = 0.35 * s(t * Math.PI * 2); P.side = 0.12 * s(t * Math.PI * 4);
        P.ll = [0.3 * s(t * Math.PI * 2), 0.15, 0.4 + 0.3 * s(t * Math.PI * 4)];
        P.rl = [-0.3 * s(t * Math.PI * 2), 0.15, 0.4 - 0.3 * s(t * Math.PI * 4)];
        P.y = -0.05 * Math.abs(s(t * Math.PI * 4));
      } else {
        P.ra = [3.05, 0.35, 0]; P.la = [0.3, 0.5, 1.9]; P.lean = -0.18; P.side = -0.12;
        P.ll = [0.2, 0.3, 0.1]; P.rl = [-0.1, 0.05, 0];
      }
      break;
    }
    case 'moonwalk': {
      const ph = t * 6;
      const a = s(ph) > 0;
      P.ll = a ? [-0.35, 0.03, 0.05] : [0.05, 0.03, 0.9];
      P.rl = a ? [0.05, 0.03, 0.9] : [-0.35, 0.03, 0.05];
      P.lean = -0.16 + 0.06 * s(t * 3); P.roll = 0.12 * s(t * 2.3); P.head[1] = 0.15;
      P.la = [0.6 + 0.4 * s(t * 5), 0.6 + 0.3 * s(t * 3.3), 0.5, 0]; P.ra = [0.6 - 0.4 * s(t * 5), 0.6 - 0.3 * s(t * 3.3), 0.5, 0];
      break;
    }
    case 'breakdance': {
      if (t < 7.2) t = t % 4.4;            // 滑り回っている間はウィンドミルとヘッドスピンを繰り返す
      if (t < 2.5) {
        // ウィンドミル：背中で転がりながら回る
        P.pivot = 0.5; P.y = -0.35; P.pitch = -1.25; P.roll = 0.6 * s(t * 7); P.spin = t * 6.5;
        P.ll = [0.6, 0.9 + 0.3 * s(t * 7), 0]; P.rl = [0.6, 0.9 - 0.3 * s(t * 7), 0];
        P.la = [1.4, 0.4, 0.2]; P.ra = [1.4, 0.4, 0.2];
      } else if (t < 5.0) {
        // ヘッドスピン：逆立ちで回転
        P.roll = Math.PI; P.y = 0.33; P.spin = (t - 2.5) * 9;
        P.ll = [0.1, 0.55, 0]; P.rl = [0.1, 0.55, 0]; P.la = [2.6, 0.6, 0.6]; P.ra = [2.6, 0.6, 0.6];
      } else {
        // フリーズ：片手逆立ち
        P.roll = Math.PI - 0.35; P.y = 0.15; P.spin = 2.5 * 9;
        P.la = [3.1, 0.1, 0]; P.ra = [1.0, 1.2, 1.2]; P.ll = [0.6, 0.4, 1.2]; P.rl = [-0.3, 0.2, 0.1];
      }
      break;
    }
    case 'beatbox': {
      if (t < 5.2) {
        P.ra = [1.55, 0.05, 2.35]; P.la = [1.45, 0.05, 2.2];
        const b = Math.abs(s(t * Math.PI * 2.4));
        P.head[1] = 0.25 * b - 0.1; P.lean = 0.12 * b; P.y = -0.06 * b; P.side = 0.1 * s(t * Math.PI * 1.2);
        P.ll[2] = P.rl[2] = 0.3 * b; P.ll[0] = P.rl[0] = 0.15 * b;
      } else {
        const k = clamp((t - 5.2) / 0.35, 0, 1);
        P.ra = [lerp(1.5, 0.2, k), lerp(0.4, 0.6, k), 0]; P.la = [0.1, 0.2, 0.2]; P.lean = -0.1; P.head[1] = -0.15;
      }
      break;
    }
    case 'bulb':
      P.la = [3.1, 0.12, 0]; P.ra = [3.1, 0.12, 0]; P.ll = [0, 0, 0]; P.rl = [0, 0, 0];
      P.jitter = 0.01; P.y = 0.04 * Math.abs(s(t * 6));
      break;
    case 'fart': {
      P.y = -0.3; P.lean = 0.42; P.ll = [1.0, 0.35, 1.6]; P.rl = [1.0, 0.35, 1.6];
      P.la = [0.5, 0.8, 0.3]; P.ra = [0.5, 0.8, 0.3]; P.head[1] = -0.2;
      const up = clamp(t / 0.6, 0, 1), down = clamp((t - 4.2) / 1.2, 0, 1);
      P.inflate = 1 + 0.35 * ease(up) * (1 - ease(down)) + 0.03 * s(t * 20) * (1 - down);
      break;
    }
    case 'curse': {
      // キレて両手の中指を突き出し、足を踏み鳴らす
      const ph = t * 5;
      P.fingL = P.fingR = true;
      P.ra = [1.5 + 0.35 * Math.max(0, s(ph)), 0.2, 1.0 - 0.6 * Math.max(0, s(ph)), 0];
      P.la = [1.5 + 0.35 * Math.max(0, -s(ph)), 0.2, 1.0 - 0.6 * Math.max(0, -s(ph)), 0];
      P.lean = 0.22 + 0.08 * s(ph * 2); P.head[0] = 0.25 * s(t * 3.3); P.head[1] = 0.15 * s(ph * 2);
      P.ll = [0.5 * Math.max(0, s(ph)), 0.08, 0.8 * Math.max(0, s(ph))]; P.rl = [0.5 * Math.max(0, -s(ph)), 0.08, 0.8 * Math.max(0, -s(ph))];
      P.y = -0.02 * Math.abs(s(ph));
      break;
    }
    case 'drunk': {
      // 四つんばいで這い回る：右手と左ひざ、左手と右ひざが一緒に前へ出る（進んだ距離で手足を運ぶ）
      const k = ease(clamp(t / 0.8, 0, 1));
      const gs = (P.ch && P.ch.gs) || 0, mv = clamp(gs / 0.5, 0, 1);
      const ph = 2 * Math.PI * (((P.ch && P.ch.gp) || 0) * 1.9);
      const sw = s(ph), lift = (v) => Math.max(0, v);
      P.y = lerp(0, -0.3, k) - 0.02 * mv * Math.abs(c(ph)); P.lean = lerp(0, 1.32, k);
      P.head[1] = lerp(0, -0.7, k) + 0.08 * s(t * 2.1); P.head[0] = (0.25 * s(t * 1.3) + 0.1 * mv * sw) * k;
      P.la = [lerp(0.2, 1.32 + 0.38 * mv * sw, k), 0.14, lerp(0.3, 0.1 + 0.5 * mv * lift(sw), k), 0];
      P.ra = [lerp(0.2, 1.32 - 0.38 * mv * sw, k), 0.14, lerp(0.3, 0.1 + 0.5 * mv * lift(-sw), k), 0];
      P.ll = [lerp(0, 0.05 - 0.35 * mv * sw, k), 0.12, lerp(0, 1.5 + 0.25 * mv * lift(-sw), k)];
      P.rl = [lerp(0, 0.05 + 0.35 * mv * sw, k), 0.12, lerp(0, 1.5 + 0.25 * mv * lift(sw), k)];
      P.roll = (0.08 * s(t * 1.7) + 0.06 * mv * sw) * k; P.twist = 0.1 * mv * sw * k;
      break;
    }
    case 'drunkOld': {
      if (t < 3) {
        const ph = t * 4;
        P.roll = 0.28 * s(t * 2.6); P.head[1] = 0.25 * s(t * 2.1); P.head[0] = 0.3 * s(t * 1.3);
        P.ll = [0.4 * s(ph), 0.2, Math.max(0, -s(ph)) * 0.8]; P.rl = [-0.4 * s(ph), 0.2, Math.max(0, s(ph)) * 0.8];
        P.la = [0.4, 0.8 + 0.3 * s(t * 3), 0.5]; P.ra = [0.6, 0.6, 0.8];
      } else if (t < 4.4) {
        const k = ease(clamp((t - 3) / 1.2, 0, 1));
        P.y = lerp(0, -0.62, k); P.ll = [lerp(0, 1.45, k), 0.25, lerp(0, 0.2, k)]; P.rl = [lerp(0, 1.45, k), 0.25, lerp(0, 0.2, k)];
        P.lean = lerp(0, -0.35, k); P.roll = 0.15 * (1 - k); P.la = [0.3, 0.6, 0.3]; P.ra = [0.3, 0.6, 0.3];
      } else {
        P.y = -0.62; P.ll = [1.45, 0.25, 0.2]; P.rl = [1.45, 0.25, 0.2]; P.lean = -0.35; P.head[0] = 0.2;
        P.la = [0.3, 0.6, 0.3]; P.ra = [2.6, 0.45 + 0.3 * s(t * 9), 0.5];
      }
      break;
    }
    case 'sneeze': {
      if (t < 1.6) {
        const h1 = Math.max(0, s(clamp(t / 0.7, 0, 1) * Math.PI)), h2 = Math.max(0, s(clamp((t - 0.75) / 0.75, 0, 1) * Math.PI));
        const k = Math.max(h1, h2);
        P.head[1] = -0.5 * k; P.lean = -0.2 * k; P.la = [0.5, 0.3, 0.4]; P.ra = [0.5, 0.3, 0.4];
      } else if (t < 2.1) {
        const k = ease(clamp((t - 1.6) / 0.5, 0, 1));
        P.pivot = 0; P.pitch = -1.3 * k; P.y = 0.25 * k; P.lean = 0.5 * (1 - k); P.head[1] = 0.4;
        P.la = [1.6, 0.8, 0.2]; P.ra = [1.6, 0.8, 0.2]; P.ll = [0.9 * k, 0.2, 0]; P.rl = [0.7 * k, 0.2, 0];
      } else {
        P.y = -0.62; P.ll = [1.45, 0.25, 0.15]; P.rl = [1.45, 0.25, 0.15]; P.lean = -0.4;
        P.head[0] = 0.25 * s(t * 3); P.head[1] = 0.15 * s(t * 2.2); P.la = [0.2, 0.7, 0.2]; P.ra = [0.2, 0.7, 0.2];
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
      P.la = arm; P.ra = arm.slice();
      if (up > 0) {
        // 手で床を押して、ひざを曲げながら起き上がる
        const m = s(up * Math.PI);
        P.lean += 0.75 * m; P.ll = [P.ll[0] + 0.9 * m, P.ll[1], P.ll[2] + 1.3 * m]; P.rl = [P.rl[0] + 0.7 * m, P.rl[1], P.rl[2] + 1.0 * m];
        P.la = [P.la[0] - 0.4 * m, P.la[1] + 0.3 * m, P.la[2], 0]; P.ra = [P.ra[0] - 0.4 * m, P.ra[1] + 0.3 * m, P.ra[2], 0];
      }
      break;
    }
    case 'bigbutt': {
      const ph = t * 7.5;
      P.y = -0.62; P.ll = [1.45, 0.15, 0.1 + 0.15 * Math.max(0, s(ph))]; P.rl = [1.45, 0.15, 0.1 + 0.15 * Math.max(0, -s(ph))];
      P.roll = 0.22 * s(ph); P.twist = 0.25 * s(ph); P.lean = 0.1;
      P.la = [0.8, 0.6, 0.5 + 0.3 * s(ph)]; P.ra = [0.8, 0.6, 0.5 - 0.3 * s(ph)];
      break;
    }
    default: break;
  }
}

// 前のポーズから次のポーズへなめらかにつなぐ（キャラごとに状態を持つ）
const ARR = ['head', 'la', 'ra', 'll', 'rl'];
const NUMS = ['y', 'pitch', 'pivot', 'x', 'z', 'lean', 'twist', 'side', 'inflate', 'jitter'];
const ANGS = ['roll', 'spin'];
const wrap = (d) => { while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
export function blendPose(st, target, anim, dt) {
  if (!st.cur) { st.cur = JSON.parse(JSON.stringify(target)); st.anim = anim; st.since = 1; return st.cur; }
  if (anim !== st.anim) { st.anim = anim; st.since = 0; }
  st.since += dt;
  const rate = st.since < 0.4 ? 11 : 26;
  // 歩き・走りは足が滑らないよう、切り替え直後以外はそのまま使う
  // 拍手の暴発も、倒れたあとはそのまま使う（なめらかにすると打ち合わせる勢いが消え、震えているように見えた）
  const k = (st.since >= 0.4 && (anim === 'walk' || anim === 'run')) || (anim === 'burst:clap' && st.since >= CLAP.fall + 0.15) ? 1 : 1 - Math.exp(-dt * rate);
  const cur = st.cur;
  for (const n of NUMS) cur[n] += (target[n] - cur[n]) * k;
  for (const n of ANGS) cur[n] += wrap(target[n] - cur[n]) * k;
  for (const n of ARR) {
    const a = cur[n], b = target[n];
    const len = Math.max(a.length, b.length);
    for (let i = 0; i < len; i++) a[i] = (a[i] || 0) + ((b[i] || 0) - (a[i] || 0)) * k;
  }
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
  let emis = null;
  if (ch.glow > 0.01) {
    const fl = 0.85 + 0.15 * Math.sin(time * 23) * Math.sin(time * 7);
    if (ch.anim === 'burst:bulb') {
      const hc = HSV((time * 0.8) % 1, 0.55, 1);
      emis = hc.map((v) => v * 0.9 * fl);
    } else emis = [1.0 * ch.glow * fl, 0.62 * ch.glow * fl, 0.22 * ch.glow * fl];
  }
  const smooth = emis ? Object.assign({}, smoothBase, { e: emis }) : smoothBase;
  // 服の細かい作り：ぬい目・ファスナー・テープ（色は人ごと）・反射テープ・ベルト・胸の番号札（番号は人ごと）・注意シール・汚れ（gl.js）
  const sid = idNum(ch.id);
  const suit = Object.assign({}, suitBase, emis ? { e: emis } : null, {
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

  const root = new Xf().t(ch.x + jx, (ch.y || 0) + (ch.gy || 0) + jy, ch.z + jz)   // gy：丘の地面の高さ（草原）.s(BODY_K).ry(ch.yaw || 0).t(P.x, P.y, P.z)
    .t(0, P.pivot, 0).ry(P.spin).rz(P.roll).rx(P.pitch).t(0, -P.pivot, 0);

  // 体：1枚の皮（服）と、長靴・手袋（黒）。骨の動きに合わせて曲げる
  const xs = boneXfs(root, P, XFS);
  const inv = restInverse();
  for (let b = 0; b < NB; b++) { M4.mul(xs[b].m, inv[b], TMP); BONE_BUF.set(TMP, b * 16); }
  const meshes = bodyMeshes(R);
  const low = lod >= 1 || R.shadowPass;
  R.drawSkinned(low ? meshes.suitLo : meshes.suit, BONE_BUF, suit);
  R.drawSkinned(low ? meshes.blackLo : meshes.black, BONE_BUF, low ? BLACK_R : BLACK_D);
  // 顔：首の付け根まである、上が広く下がすぼまる黒いバイザー（フードの窓にはまっている）
  R.drawSkinned(low ? meshes.visorLo : meshes.visor, BONE_BUF, VISOR);
  // 大きくなったお尻（デカ尻）
  const butt = Math.max(1, ch.butt || 1);
  if (butt > 1.05) {
    const bw = root.clone().t(0, HIP + 0.0, -0.07 - 0.07 * (butt - 1)).rz(P.side * 0.8).s(0.36 * butt, 0.28 * Math.sqrt(butt), 0.25 * butt);
    R.draw(SPH, bw.m, smooth);
  }
  const torso = xs[1], head = xs[2];
  if (detail) {
    // 胸の排気弁（黒い丸に、まわりの輪）。前は胸の中にうもれて見えなかった
    R.draw('cyl', torso.clone().t(0, 0.36, 0.142).rx(Math.PI / 2 - 0.2).s(0.07, 0.022, 0.07).m, RUBBER);
    R.draw(SPH, torso.clone().t(0, 0.36, 0.165).rx(-0.2).s(0.052, 0.052, 0.022).m, BLACK);
    // 右胸の線量計（黄色い小箱に黒い画面）
    R.draw('box', torso.clone().t(-0.1, 0.33, 0.148).rx(-0.12).ry(-0.25).s(0.05, 0.07, 0.022).m, DOSI);
    R.draw('box', torso.clone().t(-0.1, 0.342, 0.16).rx(-0.12).ry(-0.25).s(0.036, 0.03, 0.004).m, DOSI_SCR);
    // 腰の小物入れ（ベルトの両わき、少し後ろ）
    for (const sd of [1, -1]) R.draw('box', xs[0].clone().t(0.2 * sd, 0.905, -0.03).ry(0.3 * sd).s(0.05, 0.08, 0.095).m, POUCH);
    if (ch.type === 'r') {
      R.draw('box', torso.clone().t(0.12, 0.42, 0.13).rx(-0.3).s(0.12, 0.08, 0.02).m, BADGE);
      R.draw(SPH, head.clone().t(0, 0.2, 0.13).s(0.06).m, LAMP);
    }
  }
  // 手に持つもの・指
  for (const side of [1, -1]) {
    const el = xs[side > 0 ? 8 : 10];
    if ((side < 0 && P.fingR) || (side > 0 && P.fingL)) R.draw('cyl', el.clone().t(0, -0.47, 0.02).s(0.035, 0.15, 0.035).m, BLACK);
    if (P.can && side < 0) R.draw('cyl', el.clone().t(0, -0.38, 0.06).s(0.08, 0.14, 0.08).m, CAN);
  }
  // 監視員の銃：一人称の画面の銃と同じ麻酔銃を、胸の前に両手で構える（胴にくっつけて描くので、腕と一緒に動く）
  if (armed && ch.anim !== 'ragdoll') drawTranqGun(R, xs[1].clone().t(GUN_POS[0], GUN_POS[1], GUN_POS[2]).ry(GUN_YAW).rx(GUN_TILT).s(GUN_HOLD), detail);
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
export const GUN_MUZZLE = 0.68;   // 銃口（後ろの端から）
export function drawTranqGun(R, g, full = true) {
  const M = GUN_MAT;
  const cyl = (x, y, z0, z1, r, mat) => R.draw('cyl', g.clone().t(x, y, z0).rx(Math.PI / 2).s(2 * r, z1 - z0, 2 * r).m, mat);
  const box = (x, y, z, sx, sy, sz, mat) => R.draw('box', g.clone().t(x, y, z).s(sx, sy, sz).m, mat);
  const ball = (x, y, z, sx, sy, sz, mat) => R.draw(full ? 'sphere' : 'sphereLo', g.clone().t(x, y, z).s(sx, sy, sz).m, mat);
  // 胴の太さ（後ろ z=-0.12 で 0.066、前 z=0.52 で 0.054）と、その面の上の x（左の横に貼る物の位置）
  const rad = (z) => 0.066 - (0.066 - 0.054) * clamp((z + 0.12) / 0.64, 0, 1);
  const sideX = (z, y) => Math.sqrt(Math.max(0, rad(z) ** 2 - y * y));
  // 胴（後ろが太く、前へ少し細くなる）・銃身・オレンジの輪・銀色の銃口
  R.draw('limb', g.clone().t(0, 0, 0.52).rx(-Math.PI / 2).s(0.132, 0.64, 0.132).m, M.body);
  ball(0, 0, 0.52, 0.108, 0.108, 0.07, M.body);
  cyl(0, 0, 0.5, 0.63, 0.042, M.body);
  cyl(0, 0, 0.585, 0.603, 0.0465, M.orange);
  cyl(0, 0, 0.63, 0.662, 0.035, M.metal);
  // 上の細い筒・オレンジの留め具
  cyl(0, 0.098, 0.34, 0.6, 0.0155, M.body);
  cyl(0, 0.098, 0.566, 0.584, 0.0195, M.orange);
  // 下：にぎり
  box(0, -0.085, 0.06, 0.04, 0.1, 0.052, M.body);
  if (!full) return;
  cyl(0, 0, -0.17, -0.11, 0.072, M.dark);   // 後ろの輪
  ball(0, 0, 0.662, 0.066, 0.066, 0.024, M.metal);
  cyl(0, 0, 0.662, 0.676, 0.011, M.bore);
  box(0, 0.057, 0.22, 0.026, 0.02, 0.44, M.dark);   // 背の出っぱり
  ball(0, 0.098, 0.34, 0.036, 0.036, 0.05, M.body);   // 筒の後ろの丸いふた
  cyl(0, 0.098, 0.6, 0.608, 0.013, M.metal);
  box(0, 0.077, 0.4, 0.012, 0.03, 0.026, M.body);
  box(0, 0.077, 0.535, 0.012, 0.03, 0.022, M.body);
  // 左の横：うすい黒い枠に青緑の通気口・灰色のパッド・赤い印
  const vz = 0.33;
  box(sideX(vz, 0) - 0.003, -0.004, vz, 0.01, 0.058, 0.085, M.dark);
  for (let i = 0; i < 5; i++) { const y = -0.022 + i * 0.0105; box(sideX(vz, y) + 0.0015, y, vz, 0.004, 0.0048, 0.052, M.teal); }
  ball(sideX(0.13, -0.01) - 0.004, -0.01, 0.13, 0.016, 0.072, 0.12, M.pad);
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
