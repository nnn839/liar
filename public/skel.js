// 防護服キャラクターの骨組み（体の形を1枚の皮でおおい、骨に合わせて曲げるための骨の並び）
import { Xf } from './gl.js';

export const HIP = 0.82;
export const NB = 11;
// 骨の番号：0 腰 1 胴 2 頭 3/4 左の太もも・すね 5/6 右の太もも・すね 7/8 左の上腕・前腕 9/10 右の上腕・前腕
export const BONE = { pelvis: 0, torso: 1, head: 2, thighL: 3, shinL: 4, thighR: 5, shinR: 6, upperL: 7, foreL: 8, upperR: 9, foreR: 10 };
// 形を作るときの姿勢（腕と脚を少し開く）
export const REST_P = { twist: 0, side: 0, lean: 0, head: [0, 0], inflate: 1, ll: [0, 0.06, 0], rl: [0, 0.06, 0], la: [0, 0.32, 0, 0], ra: [0, 0.32, 0, 0] };

// ポーズ P から各骨の変換（Xf）を作る。root は足元の位置・向き・全体の回転
export function boneXfs(root, P, out = new Array(NB)) {
  const inf = P.inflate || 1;
  out[0] = root.clone();
  const torso = root.clone().t(0, HIP + 0.05, 0).ry(P.twist || 0).rz(P.side || 0).rx(P.lean || 0);
  const head = torso.clone().t(0, 0.67, 0.03).ry(P.head[0]).rx(P.head[1]).rz(P.head[2] || 0);   // head[2]：首をかしげる（監視員がスコープをのぞく時など）
  out[2] = inf !== 1 ? head.s(Math.sqrt(inf), 1, Math.sqrt(inf)) : head;
  for (const side of [1, -1]) {
    const L = side > 0 ? P.ll : P.rl;
    const th = root.clone().t(0.12 * side, HIP, 0).rz(L[1] * side).rx(-L[0]);
    const sh = th.clone().t(0, -0.42, 0).rx(L[2]);
    const A = side > 0 ? P.la : P.ra;
    const up = torso.clone().t(0.215 * side * inf, 0.455, 0).rz(A[1] * side).rx(-A[0]).ry((A[3] || 0) * side);
    const fo = up.clone().t(0, -0.3, 0).rx(-A[2]);
    const o = side > 0 ? 3 : 5; out[o] = th; out[o + 1] = sh;
    const a = side > 0 ? 7 : 9; out[a] = up; out[a + 1] = fo;
  }
  out[1] = inf !== 1 ? torso.s(inf, 1, inf) : torso;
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
