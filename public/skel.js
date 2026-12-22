// 防護服キャラクターの骨組み（体の形を1枚の皮でおおい、骨に合わせて曲げるための骨の並び）
import { Xf } from './gl.js';

// 体の比は本物の人に合わせてある（身長の比：股関節0.53・ひざ0.285・肩0.82・ひじ0.62・手首0.48。頭は約7.5等身）。
// 身長（フードのてっぺん）は前と同じ約1.78（BODY_K＝1.1 をかけて約1.96m）。前は脚とすねが短く、頭（フード）が大きすぎた
export const HIP = 0.91;
export const NB = 20;
// 骨の番号：0 腰 1 おなか（背骨の下） 2 頭 3/4 左の太もも・すね 5/6 右の太もも・すね 7/8 左の上腕・前腕 9/10 右の上腕・前腕
//  11/12 左右の足（足首から先） 13 胸（背骨の上） 14/15 左右の肩（鎖骨） 16/17 左右の手（手首から先）
//  18/19 左右の指（4本まとめて。指の付け根で曲がる。拍手・敬礼で手を開く）
//  11〜17 は本物の人の動き（motions.js）のために足した骨。角度が0なら、前の11本のときとまったく同じ形になる
export const BONE = { pelvis: 0, torso: 1, head: 2, thighL: 3, shinL: 4, thighR: 5, shinR: 6, upperL: 7, foreL: 8, upperR: 9, foreR: 10,
  footL: 11, footR: 12, chest: 13, clavL: 14, clavR: 15, handL: 16, handR: 17, fingL: 18, fingR: 19 };
// 関節の場所（それぞれ親の骨の座標）
export const CHEST_Y = 0.24;                 // 胸が曲がる所（おなかの骨の上 0.24m）
export const CLAV = [0.06, 0.415, -0.01];    // 鎖骨の付け根（胸の骨の座標。x は左右で符号が変わる）
export const ANKLE = -0.42;                  // 足首（すねの骨の座標）。すねは太ももと同じ長さ（本物の人と同じ）
export const WRIST = -0.25;                  // 手首（前腕の骨の座標）。前腕は上腕より短い（本物の人と同じ）
export const THIGH = 0.42;                   // 太もも（股関節→ひざ）
export const UPPER = 0.32;                   // 上腕（肩→ひじ）
export const HIP_X = 0.09;                   // 股関節の左右の位置（本物の人の股関節の幅）
export const SHO = [0.2, 0.43];              // 肩の関節（胴の骨の座標：左右・高さ）
export const HEAD_AT = [0.66, 0.03];         // 頭（フードの中心）の場所（胴の骨の座標：高さ・前）
export const HEAD_K = 0.68;                  // 頭（フード・顔の窓）の大きさ（前の大きな頭を1として）
export const KNUCKLE = WRIST - 0.085;        // 指の付け根（手の骨の座標）
// 形を作るときの姿勢（腕と脚を少し開く）
export const REST_P = { twist: 0, side: 0, lean: 0, head: [0, 0], inflate: 1, ll: [0, 0.06, 0], rl: [0, 0.06, 0], la: [0, 0.32, 0, 0], ra: [0, 0.32, 0, 0] };

const Z3 = [0, 0, 0];
// ポーズ P から各骨の変換（Xf）を作る。root は足元の位置・向き・全体の回転
//  P.ll/rl = [前への上げ, 横への開き, ひざ, 太もものひねり]、P.la/ra = [前への上げ, 横への開き, ひじ, 上腕のひねり]
//  P.chest = [胸のひねり, 横の曲げ, 前の曲げ]（おなかに対して）、P.lc/rc = [肩を上げる, 肩を前へ]
//  P.lf/rf = [足首（＋でつま先が下）, 足首の横の傾き]、P.lh/rh = [手首（＋で手のひら側へ）, 手首の横]
//  P.lfo/rfo = 指を開く角度（0＝軽くにぎった形のまま、0.35 くらいでまっすぐ）
export function boneXfs(root, P, out = new Array(NB)) {
  const inf = P.inflate || 1;
  out[0] = root.clone();
  const torso = root.clone().t(0, HIP + 0.05, 0).ry(P.twist || 0).rz(P.side || 0).rx(P.lean || 0);
  const C = P.chest || Z3;
  const chest = C[0] || C[1] || C[2] ? torso.clone().t(0, CHEST_Y, 0).ry(C[0]).rz(C[1]).rx(C[2]).t(0, -CHEST_Y, 0) : torso.clone();
  const head = chest.clone().t(0, HEAD_AT[0], HEAD_AT[1]).ry(P.head[0]).rx(P.head[1]).rz(P.head[2] || 0);   // head[2]：首をかしげる（監視員がスコープをのぞく時など）
  out[2] = inf !== 1 ? head.s(Math.sqrt(inf), 1, Math.sqrt(inf)) : head;
  for (const side of [1, -1]) {
    const L = side > 0 ? P.ll : P.rl;
    const th = root.clone().t(HIP_X * side, HIP, 0).rz(L[1] * side).rx(-L[0]);
    if (L[3]) th.ry(L[3] * side);
    const sh = th.clone().t(0, -THIGH, 0).rx(L[2]);
    const F = (side > 0 ? P.lf : P.rf) || Z3;
    const ft = F[0] || F[1] ? sh.clone().t(0, ANKLE, 0).rx(F[0]).rz((F[1] || 0) * side).t(0, -ANKLE, 0) : sh.clone();
    const K = (side > 0 ? P.lc : P.rc) || Z3;
    const cl = K[0] || K[1] ? chest.clone().t(CLAV[0] * side, CLAV[1], CLAV[2]).rz(K[0] * side).ry(-(K[1] || 0) * side).t(-CLAV[0] * side, -CLAV[1], -CLAV[2]) : chest.clone();
    const A = side > 0 ? P.la : P.ra;
    const up = cl.clone().t(SHO[0] * side * inf, SHO[1], 0).rz(A[1] * side).rx(-A[0]).ry((A[3] || 0) * side);
    const fo = up.clone().t(0, -UPPER, 0).rx(-A[2]);
    const W = (side > 0 ? P.lh : P.rh) || Z3;
    // 手首：W[2]＝前腕の向きのまわりのひねり（手のひらの向き。0＝手のひらが後ろ、+1.57＝太ももの方）、W[0]＝曲げ、W[1]＝横の曲げ
    const hd = W[0] || W[1] || W[2] ? fo.clone().t(0, WRIST, 0).ry((W[2] || 0) * side).rx(-W[0]).rz((W[1] || 0) * side).t(0, -WRIST, 0) : fo.clone();
    const o = side > 0 ? 3 : 5; out[o] = th; out[o + 1] = sh;
    const a = side > 0 ? 7 : 9; out[a] = up; out[a + 1] = fo;
    out[side > 0 ? 11 : 12] = ft;
    out[side > 0 ? 14 : 15] = inf !== 1 ? cl.clone().s(inf, 1, inf) : cl;
    out[side > 0 ? 16 : 17] = hd;
    const fo2 = (side > 0 ? P.lfo : P.rfo) || 0;
    out[side > 0 ? 18 : 19] = fo2 ? hd.clone().t(0, KNUCKLE, 0).rx(-fo2).t(0, -KNUCKLE, 0) : hd;
  }
  out[1] = inf !== 1 ? torso.s(inf, 1, inf) : torso;
  out[13] = inf !== 1 ? chest.s(inf, 1, inf) : chest;
  return out;
}
// 回転と平行移動だけの行列の逆
export function invRigid(m, o = new Float32Array(16)) {
  o[0] = m[0]; o[1] = m[4]; o[2] = m[8]; o[3] = 0;
  o[4] = m[1]; o[5] = m[5]; o[6] = m[9]; o[7] = 0;
  o[8] = m[2]; o[9] = m[6]; o[10] = m[10]; o[11] = 0;
  o[12] = -(m[0] * m[12] + m[1] * m[13] + m[2] * m[14]);
  o[13] = -(m[4] * m[12] + m[5] * m[13] + m[6] * m[14]);
  o[14] = -(m[8] * m[12] + m[9] * m[13] + m[10] * m[14]);
  o[15] = 1;
  return o;
}
let REST_INV = null;
export function restInverse() {
  if (REST_INV) return REST_INV;
  const xs = boneXfs(new Xf(), REST_P);
  REST_INV = xs.map((x) => invRigid(x.m));
  return REST_INV;
}
