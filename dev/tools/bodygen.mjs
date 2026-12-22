// 防護服の体を「1枚の皮」として作る（距離の場 → 表面を取り出す → 骨の重みを付ける）
// 出力：public/bodymesh.js（圧縮した頂点データ）
//   node tools/bodygen.mjs
import { writeFileSync } from 'node:fs';
import { Xf } from '../../public/gl.js';
import { boneXfs, REST_P, NB, CHEST_Y, CLAV, ANKLE, WRIST, HIP, THIGH, UPPER, HIP_X, SHO, HEAD_K, KNUCKLE } from '../../public/skel.js';
// 体の比は本物の人（skel.js）。胴の長さは前の0.455→0.43（TK）、頭（フード・顔の窓）は前の HEAD_K 倍、すね・前腕の長さは skel.js から
const TK = SHO[1] / 0.455, HK = HEAD_K, DH = HIP - 0.82, DS = -(ANKLE + 0.33), DW = WRIST + 0.3;

// ---- ベクトル・距離関数 ----
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
function smin(a, b, k) { if (k <= 0) return Math.min(a, b); const h = clamp(0.5 + 0.5 * (b - a) / k, 0, 1); return mix(b, a, h) - k * h * (1 - h); }
function smax(a, b, k) { return -smin(-a, -b, k); }
function cone(px, py, pz, a, b, ra, rb) {
  // 2点間の丸い円すい（半径が変わるカプセル）
  const bx = b[0] - a[0], by = b[1] - a[1], bz = b[2] - a[2];
  const qx = px - a[0], qy = py - a[1], qz = pz - a[2];
  const l2 = bx * bx + by * by + bz * bz;
  const t = clamp((qx * bx + qy * by + qz * bz) / l2, 0, 1);
  const dx = qx - bx * t, dy = qy - by * t, dz = qz - bz * t;
  return Math.hypot(dx, dy, dz) - mix(ra, rb, t);
}
function ell(px, py, pz, c, r) {
  const x = (px - c[0]) / r[0], y = (py - c[1]) / r[1], z = (pz - c[2]) / r[2];
  const k0 = Math.hypot(x, y, z);
  const k1 = Math.hypot(x / r[0], y / r[1], z / r[2]);
  return k1 < 1e-9 ? -Math.min(...r) : k0 * (k0 - 1) / k1;
}
function rbox(px, py, pz, c, h, r) {
  const qx = Math.abs(px - c[0]) - h[0] + r, qy = Math.abs(py - c[1]) - h[1] + r, qz = Math.abs(pz - c[2]) - h[2] + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - r;
}

// ---- 骨（休みの姿勢） ----
const REST = boneXfs(new Xf(), REST_P).map((x) => x.m);
// 点を骨のローカル座標へ（回転＋平行移動の逆）
function toLocal(b, x, y, z, o) {
  const m = REST[b], dx = x - m[12], dy = y - m[13], dz = z - m[14];
  o[0] = m[0] * dx + m[1] * dy + m[2] * dz;
  o[1] = m[4] * dx + m[5] * dy + m[6] * dz;
  o[2] = m[8] * dx + m[9] * dy + m[10] * dz;
  return o;
}
const L = [0, 0, 0];

// 背負い物（服の下の四角いボンベ入れ）：胴のローカル座標。参考動画のように、フードのすぐ下からおしりの下まで・肩はばくらい
function packSDF(tx, ty, tz) {
  const c = Math.cos(0.05), s = Math.sin(0.05);
  const py = ty - 0.2 * TK, pz = tz + 0.235;
  const ry = py * c - pz * s, rz = py * s + pz * c;
  return rbox(tx, ry, rz, [0, 0, 0], [0.21, 0.37 * TK, 0.115], 0.075);
}
// 顔の窓（黒いバイザー）：頭のローカル座標。上が広く下がすぼまる卵形で、首の付け根まで
const FACE = { cy: -0.035 * HK, ry: 0.205 * HK, rx: 0.152 * HK, taper: 0.16 };
function faceOutline(x, y) {
  const v = clamp((y - FACE.cy) / FACE.ry, -1, 1);
  const rx = FACE.rx * (1 + FACE.taper * v);
  return (Math.hypot(x / rx, (y - FACE.cy) / FACE.ry) - 1) * Math.min(rx, FACE.ry);
}
// バイザーの表面（ゆるい卵形のふくらみ）。フードの表面より少し奥
const faceFront = (x, y, z) => ell(x, y, z, [0, -0.06 * HK, -0.03 * HK], [0.215 * HK, 0.34 * HK, 0.22 * HK]);
const HL = [0, 0, 0];
function faceCut(x, y, z, raw) {
  toLocal(2, x, y, z, HL);
  const [hx, hy, hz] = HL;
  // 表面は「ふくらみ」と「服の表面から1.6cm奥」のうち奥のほう（窓の中はかならずくぼむ）
  return { o: faceOutline(hx, hy), f: Math.max(faceFront(hx, hy, hz), raw + 0.013), z: hz };
}
// 服：生の形から顔の窓をくりぬく（くぼみのふちは丸める）
function suitSDF(x, y, z) {
  const d = suitRaw(x, y, z);
  const c = faceCut(x, y, z, d);
  const cav = Math.max(c.o, -(c.f + 0.012), -c.z);   // バイザーの表面より1.2cm奥までくりぬく（重なってちらつかないように）
  return smax(d, -cav, 0.028);
}
// バイザー：窓より少し大きく（ふちの下にもぐる）、表面は faceFront、厚さ3.5cm。服の生の形からははみ出さない
function visorSDF(x, y, z) {
  const c = faceCut(x, y, z, suitRaw(x, y, z));
  return Math.max(c.o - 0.014, c.f, -(c.f + 0.035), -c.z);
}

// ---- 服の形（骨ごとのローカル座標） ----
// 腰(0)：骨の原点は足元。胴(1)：腰+0.05。頭(2)：首の上。太もも・すね・上腕・前腕：関節が原点で下(-y)へのびる
function suitRaw(x, y, z, withPack = true) {
  let d, t;
  // 腰・お尻
  toLocal(0, x, y, z, L);
  // 腰・お尻は細めに（腰が張って、くびれのある女性の形に見えないように。参考の OUTLIER の服は、肩から足首までまっすぐな寸胴）
  d = ell(L[0], L[1], L[2], [0, 0.85 + DH, -0.01], [0.17, 0.14, 0.132]);
  d = smin(d, ell(L[0], L[1], L[2], [0, 0.805 + DH, -0.055], [0.152, 0.13, 0.1]), 0.05);
  // 胴：おなか・胸・肩・首（フードのすそ）・背負い物
  toLocal(1, x, y, z, L);
  const [tx, ty, tz] = L;
  // おなかは太め（くびれを作らない）、胸は広め
  let tor = ell(tx, ty, tz, [0, 0.1 * TK, 0], [0.19, 0.18 * TK, 0.134]);
  tor = smin(tor, ell(tx, ty, tz, [0, 0.31 * TK, 0.005], [0.222, 0.205 * TK, 0.145]), 0.09);
  tor = smin(tor, cone(tx, ty, tz, [-SHO[0] + 0.024, SHO[1] - 0.015, -0.012], [SHO[0] - 0.024, SHO[1] - 0.015, -0.012], 0.086, 0.086), 0.08);
  // 首：フードのすそ（肩から頭へ。頭が小さくなったぶん細く）
  tor = smin(tor, cone(tx, ty, tz, [0, SHO[1] - 0.005, -0.012], [0, SHO[1] + 0.15, 0.012], 0.15, 0.095), 0.07);
  if (withPack) tor = smin(tor, packSDF(tx, ty, tz), 0.04);
  // 腰まわりのしわ（ななめに数本）
  const waist = Math.max(0, 1 - Math.abs(ty - 0.04 * TK) / 0.12);
  tor += 0.0032 * Math.sin((ty + 0.18 * tx) * 58) * waist;
  d = smin(d, tor, 0.07);
  // 頭：卵形のフード＋後ろへ少しとがる頭頂（顔の窓は suitSDF でくりぬく）
  toLocal(2, x, y, z, L);
  // 頭（フード）は本物の人の頭より少し大きいくらい（約7等身。前は大きすぎた）
  let hd = ell(L[0], L[1], L[2], [0, 0, 0], [0.188 * HK, 0.238 * HK, 0.2 * HK]);
  hd = smin(hd, ell(L[0], L[1], L[2], [0, 0.07 * HK, -0.075 * HK], [0.152 * HK, 0.175 * HK, 0.162 * HK]), 0.06 * HK);
  // あご〜首の前：フードの前をなだらかに胸までつなぐ（バイザーを首の付け根まで入れるため）
  hd = smin(hd, ell(L[0], L[1], L[2], [0, -0.15 * HK, 0.05 * HK], [0.165 * HK, 0.15 * HK, 0.125 * HK]), 0.06 * HK);
  d = smin(d, hd, 0.07);
  // 脚
  for (const [th, sh] of [[3, 4], [5, 6]]) {
    toLocal(th, x, y, z, L);
    // 太ももは付け根を細く・内側へ寄せて、ひざまでまっすぐな筒に（太ももが張ると、腰の広い女性の形に見えた）
    let lg = cone(L[0], L[1], L[2], [0, 0.04, 0], [0, -THIGH, 0.006], 0.11, 0.1);
    const kneeFold = Math.max(0, 1 - Math.abs(L[1] + 0.33) / 0.1);
    lg += 0.0045 * Math.sin(L[1] * 72 + 1.7 * Math.sin(Math.atan2(L[2], L[0]) * 2)) * kneeFold;
    toLocal(sh, x, y, z, L);
    // すね：長靴の中まで（長靴の口はすねの -0.13−DS）
    let sn = cone(L[0], L[1], L[2], [0, 0, 0.006], [0, -0.2 - DS, 0], 0.1, 0.094);
    sn = smin(sn, cone(L[0], L[1], L[2], [0, -0.17 - DS, 0], [0, -0.228 - DS, 0.004], 0.104, 0.101), 0.02);
    const shinFold = Math.max(0, 1 - Math.abs(L[1] + 0.1) / 0.12);
    sn += 0.004 * Math.sin(L[1] * 80 + 1.4 * Math.sin(Math.atan2(L[2], L[0]) * 3)) * shinFold;
    lg = smin(lg, sn, 0.04);
    d = smin(d, lg, th === 3 ? 0.055 : 0.055);
  }
  // 腕
  for (const [up, fo] of [[7, 8], [9, 10]]) {
    toLocal(up, x, y, z, L);
    let ar = cone(L[0], L[1], L[2], [0, 0.0, 0], [0, -UPPER, 0], 0.09, 0.077);
    toLocal(fo, x, y, z, L);
    let fa = cone(L[0], L[1], L[2], [0, 0, 0], [0, -0.272 + DW, 0.005], 0.077, 0.066);
    const elFold = Math.max(0, 1 - Math.abs(L[1] + 0.02) / 0.1);
    fa += 0.004 * Math.sin(L[1] * 85 + 1.5 * Math.sin(Math.atan2(L[2], L[0]) * 2)) * elFold;
    ar = smin(ar, fa, 0.035);
    d = smin(d, ar, 0.045);
  }
  return d;
}

// ---- 黒い部分：長靴（すねの骨）と手袋（前腕の骨） ----
function bootSDF(x, y, z, sh) {
  toLocal(sh, x, y, z, L);
  const [lx, ly, lz] = L;
  let d = cone(lx, ly, lz, [0, -0.13 - DS, 0.004], [0, -0.345 - DS, 0.01], 0.086, 0.079);
  d = smin(d, cone(lx, ly, lz, [0, -0.355 - DS, -0.045], [0, -0.365 - DS, 0.12], 0.058, 0.05), 0.04);
  d = smin(d, ell(lx, ly, lz, [0, -0.37 - DS, 0.145], [0.052, 0.042, 0.062]), 0.03);
  // ひざ側のはき口を少し太く
  d = smin(d, cone(lx, ly, lz, [0, -0.135 - DS, 0.004], [0, -0.16 - DS, 0.004], 0.09, 0.088), 0.01);
  return Math.max(d, -(ly + 0.405 + DS));   // 靴底は平ら
}
const GLOVE_FING = [[-0.031, 0.066], [-0.01, 0.08], [0.011, 0.083], [0.031, 0.072]];   // 指（横の位置・長さ）
function gloveSDF(x, y, z, fo, side) {
  toLocal(fo, x, y, z, L);
  const [lx, ly, lz] = L;
  let d = cone(lx, ly, lz, [0, -0.255 + DW, 0], [0, -0.3 + DW, 0.004], 0.068, 0.058);
  d = smin(d, ell(lx, ly, lz, [0, -0.345 + DW, 0.008], [0.05, 0.068, 0.031]), 0.025);
  // 指（4本をそろえて、手のひらの側（-z）へ軽く曲げる。力を抜いた男の人の手）と親指（人さし指のわきに、手のひら側へ寄せる）
  //  前は指が手の甲の側へ反り、親指が外へ立っていて、手をひらひらさせているように見えた
  const fing = GLOVE_FING;
  for (const [o, len] of fing) {
    const fx = o * side, mid = -0.385 + DW - len * 0.5, tip = -0.385 + DW - len;
    d = smin(d, cone(lx, ly, lz, [fx, -0.385 + DW, 0.004], [fx * 1.02, mid, -0.008], 0.0148, 0.0136), 0.008);
    d = smin(d, cone(lx, ly, lz, [fx * 1.02, mid, -0.008], [fx * 1.02, tip + 0.004, -0.03], 0.0136, 0.0122), 0.006);
  }
  d = smin(d, cone(lx, ly, lz, [-0.04 * side, -0.33 + DW, -0.006], [-0.05 * side, -0.4 + DW, -0.03], 0.016, 0.0135), 0.012);
  return d;
}
function blackSDF(x, y, z) {
  return Math.min(bootSDF(x, y, z, 4), bootSDF(x, y, z, 6), gloveSDF(x, y, z, 8, 1), gloveSDF(x, y, z, 10, -1));
}

// ---- 表面の取り出し（Surface Nets） ----
function surfaceNets(f, bmin, bmax, cell) {
  const nx = Math.ceil((bmax[0] - bmin[0]) / cell) + 1, ny = Math.ceil((bmax[1] - bmin[1]) / cell) + 1, nz = Math.ceil((bmax[2] - bmin[2]) / cell) + 1;
  const val = new Float32Array(nx * ny * nz);
  const idx = (i, j, k) => (k * ny + j) * nx + i;
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    val[idx(i, j, k)] = f(bmin[0] + i * cell, bmin[1] + j * cell, bmin[2] + k * cell);
  }
  const vid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i, j, k) => (k * (ny - 1) + j) * (nx - 1) + i;
  const P = [];
  const EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const corner = (c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1];
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const v = [];
    let mask = 0;
    for (let c = 0; c < 8; c++) { const [a, b, e] = corner(c); const s = val[idx(i + a, j + b, k + e)]; v.push(s); if (s < 0) mask |= 1 << c; }
    if (mask === 0 || mask === 255) continue;
    let sx = 0, sy = 0, sz = 0, n = 0;
    for (const [a, b] of EDGES) {
      if ((v[a] < 0) === (v[b] < 0)) continue;
      const t = v[a] / (v[a] - v[b]);
      const ca = corner(a), cb = corner(b);
      sx += ca[0] + (cb[0] - ca[0]) * t; sy += ca[1] + (cb[1] - ca[1]) * t; sz += ca[2] + (cb[2] - ca[2]) * t; n++;
    }
    vid[cid(i, j, k)] = P.length / 3;
    P.push(bmin[0] + (i + sx / n) * cell, bmin[1] + (j + sy / n) * cell, bmin[2] + (k + sz / n) * cell);
  }
  // 面：符号が変わる辺ごとに、その辺を囲む4つのセルの頂点で四角形
  const T = [];
  const quad = (a, b, c, d, flip) => { if (a < 0 || b < 0 || c < 0 || d < 0) return; if (flip) T.push(a, c, b, a, d, c); else T.push(a, b, c, a, c, d); };
  for (let k = 1; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = val[idx(i, j, k)], b = val[idx(i + 1, j, k)];
    if ((a < 0) === (b < 0)) continue;
    quad(vid[cid(i, j - 1, k - 1)], vid[cid(i, j, k - 1)], vid[cid(i, j, k)], vid[cid(i, j - 1, k)], a < 0);
  }
  for (let k = 1; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = val[idx(i, j, k)], b = val[idx(i, j + 1, k)];
    if ((a < 0) === (b < 0)) continue;
    quad(vid[cid(i - 1, j, k - 1)], vid[cid(i - 1, j, k)], vid[cid(i, j, k)], vid[cid(i, j, k - 1)], a < 0);
  }
  for (let k = 0; k < nz - 1; k++) for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) {
    const a = val[idx(i, j, k)], b = val[idx(i, j, k + 1)];
    if ((a < 0) === (b < 0)) continue;
    quad(vid[cid(i - 1, j - 1, k)], vid[cid(i, j - 1, k)], vid[cid(i, j, k)], vid[cid(i - 1, j, k)], a < 0);
  }
  return { P, T };
}

// 法線（距離の場の勾配）と、向きのそろえ
function finish(mesh, f) {
  const { P, T } = mesh, nv = P.length / 3, N = new Float32Array(nv * 3);
  const e = 0.002;
  for (let v = 0; v < nv; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    const gx = f(x + e, y, z) - f(x - e, y, z), gy = f(x, y + e, z) - f(x, y - e, z), gz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    N[v * 3] = gx / l; N[v * 3 + 1] = gy / l; N[v * 3 + 2] = gz / l;
  }
  // 三角形の向きを法線にそろえる（表＝反時計回り）
  let flipped = 0;
  for (let t = 0; t < T.length; t += 3) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    const nn = (N[a] + N[b] + N[c]) * cx + (N[a + 1] + N[b + 1] + N[c + 1]) * cy + (N[a + 2] + N[b + 2] + N[c + 2]) * cz;
    if (nn < 0) { const s = T[t + 1]; T[t + 1] = T[t + 2]; T[t + 2] = s; flipped++; }
  }
  mesh.N = N;
  mesh.flipped = flipped;
  return mesh;
}

// ---- 骨の重み ----
// 骨の線分（ローカル座標）と、となり合う骨
// 11〜17（足・胸・鎖骨・手）は本物の人の動きのために足した骨。休みの形では親の骨と同じ座標
const SEG = [
  [[0, 0.76 + DH, 0], [0, 0.93 + DH, 0]],
  [[0, 0.06, 0], [0, CHEST_Y + 0.02, 0]],                        // 1 おなか
  [[0, -0.1 * HK, 0], [0, 0.12 * HK, -0.02 * HK]],
  [[0, 0, 0], [0, -THIGH, 0]], [[0, 0, 0], [0, ANKLE, 0.02]],
  [[0, 0, 0], [0, -THIGH, 0]], [[0, 0, 0], [0, ANKLE, 0.02]],
  [[0, 0, 0], [0, -UPPER, 0]], [[0, 0, 0], [0, WRIST, 0]],
  [[0, 0, 0], [0, -UPPER, 0]], [[0, 0, 0], [0, WRIST, 0]],
  [[0, ANKLE - 0.03, -0.02], [0, ANKLE - 0.05, 0.14]], [[0, ANKLE - 0.03, -0.02], [0, ANKLE - 0.05, 0.14]],   // 11/12 足
  [[0, CHEST_Y + 0.04, 0], [0, 0.52 * TK, 0]],                        // 13 胸
  [[CLAV[0], CLAV[1], CLAV[2]], [SHO[0] - 0.015, SHO[1], 0]], [[-CLAV[0], CLAV[1], CLAV[2]], [-SHO[0] + 0.015, SHO[1], 0]],   // 14/15 鎖骨（肩）
  [[0, WRIST - 0.02, 0], [0, WRIST - 0.12, 0.01]], [[0, WRIST - 0.02, 0], [0, WRIST - 0.12, 0.01]],                   // 16/17 手
  [[0, KNUCKLE, 0], [0, KNUCKLE - 0.08, -0.02]], [[0, KNUCKLE, 0], [0, KNUCKLE - 0.08, -0.02]],                     // 18/19 指
];
// 骨の太さ（距離をこれで割ってから比べる。胴の横の皮が腕にくっつかないように）
const BR = [0.17, 0.19, 0.2 * HK, 0.115, 0.098, 0.115, 0.098, 0.086, 0.074, 0.086, 0.074, 0.07, 0.07, 0.2, 0.075, 0.075, 0.06, 0.06, 0.03, 0.03];
const ADJ = { 0: [1, 3, 5], 1: [0, 13], 13: [1, 2, 14, 15], 2: [13], 14: [13, 7], 15: [13, 9], 3: [0, 4], 4: [3, 11], 11: [4], 5: [0, 6], 6: [5, 12], 12: [6],
  7: [14, 8, 13], 8: [7, 16], 16: [8, 18], 9: [15, 10, 13], 10: [9, 17], 17: [10, 19], 18: [16], 19: [17] };
function segDist(b, x, y, z) {
  toLocal(b, x, y, z, L);
  const [a, c] = SEG[b];
  return cone(L[0], L[1], L[2], a, c, 0, 0);
}
function skin(mesh, forced) {
  const { P } = mesh, nv = P.length / 3;
  const B0 = new Uint8Array(nv), B1 = new Uint8Array(nv), W0 = new Uint8Array(nv);
  for (let v = 0; v < nv; v++) {
    const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
    if (forced) { const f = forced(x, y, z); if (Array.isArray(f)) { B0[v] = f[0]; B1[v] = f[1]; W0[v] = Math.round(f[2] * 255); } else { B0[v] = B1[v] = f; W0[v] = 255; } continue; }
    const d = [];
    for (let b = 0; b < NB; b++) d.push(Math.max(0.02, segDist(b, x, y, z)) / BR[b]);
    let b0 = 0;
    for (let b = 1; b < NB; b++) if (d[b] < d[b0]) b0 = b;
    let b1 = ADJ[b0][0];
    for (const b of ADJ[b0]) if (d[b] < d[b1]) b1 = b;
    const p0 = Math.pow(d[b0], 6), p1 = Math.pow(d[b1], 6);
    let w = p1 / (p0 + p1);
    if (w > 0.985) w = 1;
    B0[v] = b0; B1[v] = b1; W0[v] = Math.round(w * 255);
  }
  Object.assign(mesh, { B0, B1, W0 });
  return mesh;
}

// ---- 書き出し（16bitの位置・8bitの法線・骨の番号と重み・16bitの三角形） ----
const QP = 16000;
function pack(mesh) {
  const nv = mesh.P.length / 3;
  if (nv > 65535) throw new Error('too many vertices ' + nv);
  const pos = new Int16Array(nv * 3), nrm = new Int8Array(nv * 3), sk = new Uint8Array(nv * 3);
  for (let i = 0; i < nv * 3; i++) { pos[i] = Math.round(mesh.P[i] * QP); nrm[i] = Math.round(mesh.N[i] * 127); }
  for (let v = 0; v < nv; v++) { sk[v * 3] = mesh.B0[v]; sk[v * 3 + 1] = mesh.B1[v]; sk[v * 3 + 2] = mesh.W0[v]; }
  const idx = new Uint16Array(mesh.T);
  const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64');
  return { n: nv, t: idx.length / 3, pos: b64(pos), nrm: b64(nrm), sk: b64(sk), idx: b64(idx) };
}
function merge(a, b) {
  const off = a.P.length / 3;
  return { P: a.P.concat(b.P), T: a.T.concat(b.T.map((i) => i + off)) };
}

const t0 = Date.now();
const SUIT_MIN = [-0.52, 0.12, -0.48], SUIT_MAX = [0.52, 1.84, 0.32];   // 身長は前と同じ
function build(cellSuit, cellBoot, cellGlove) {
  const suit = skin(finish(surfaceNets(suitSDF, SUIT_MIN, SUIT_MAX, cellSuit), suitSDF));
  // 背負い物の頂点は胴の骨だけで動かす（箱が曲がらないように）
  {
    const { P } = suit, nv = P.length / 3;
    let n = 0;
    for (let v = 0; v < nv; v++) {
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      toLocal(1, x, y, z, L);
      const bp = packSDF(L[0], L[1], L[2]);
      if (bp < suitRaw(x, y, z, false) - 0.008) { suit.B0[v] = 13; suit.B1[v] = 13; suit.W0[v] = 255; n++; }   // 背負い物は胸の骨で（曲がらない箱）
    }
    console.log('pack verts', n);
  }
  // バイザー（顔の黒い窓）：まわりの服と同じ重みで曲がる
  const visor = skin(finish(surfaceNets(visorSDF, [-0.17, 1.38, -0.02], [0.17, 1.78, 0.22], cellBoot * 1.0), visorSDF));
  // 黒：長靴2つ＋手袋2つを、それぞれ小さな範囲で細かく取り出す
  const parts = [];
  for (const [sh, x] of [[4, 0.14], [6, -0.14]]) {
    const f = (px, py, pz) => bootSDF(px, py, pz, sh);
    // 長靴：足首より下（と、つま先の方）は足の骨、上はすねの骨。足首のまわりはまぜて、なめらかに曲げる
    const ft = sh === 4 ? 11 : 12;
    parts.push(skin(finish(surfaceNets(f, [x - 0.13, -0.02, -0.14], [x + 0.13, 0.32, 0.25], cellBoot), f), (px, py, pz) => {
      toLocal(sh, px, py, pz, L);
      const k = clamp((ANKLE + 0.015 - L[1]) / 0.05, 0, 1), kz = clamp((L[2] - 0.05) / 0.05, 0, 1);
      const w = Math.max(k, kz * clamp((ANKLE + 0.04 - L[1]) / 0.04, 0, 1));
      return [sh, ft, 1 - w];
    }));
  }
  for (const [fo, side, x] of [[8, 1, 0.4], [10, -1, -0.4]]) {
    const f = (px, py, pz) => gloveSDF(px, py, pz, fo, side);
    // 手袋：手首より先は手の骨、そで口は前腕の骨（手首のまわりはまぜる）
    const hd = fo === 8 ? 16 : 17;
    const fg = fo === 8 ? 18 : 19;
    parts.push(skin(finish(surfaceNets(f, [x - 0.17, 0.56, -0.12], [x + 0.17, 0.95, 0.14], cellGlove), f), (px, py, pz) => {
      toLocal(fo, px, py, pz, L);
      // 4本の指は指の骨（指の付け根でまげる）。親指より指に近い所だけ（親指は手の骨のまま）
      const [lx, ly, lz] = L;
      if (ly < KNUCKLE + 0.012) {
        let dF = 1e9;
        for (const [o] of GLOVE_FING) dF = Math.min(dF, cone(lx, ly, lz, [o * side, KNUCKLE, 0.004], [o * side * 1.02, KNUCKLE - 0.09, -0.03], 0, 0));
        const dT = cone(lx, ly, lz, [-0.04 * side, -0.33 + DW, -0.006], [-0.05 * side, -0.4 + DW, -0.03], 0, 0);
        if (dF < dT) { const w = clamp((KNUCKLE + 0.012 - ly) / 0.024, 0, 1); return [hd, fg, 1 - w]; }
      }
      const w = clamp((WRIST + 0.005 - ly) / 0.05, 0, 1);
      return [fo, hd, 1 - w];
    }));
  }
  let black = parts[0];
  for (let i = 1; i < parts.length; i++) {
    const m = merge(black, parts[i]);
    const off = black.P.length / 3;
    m.N = new Float32Array([...black.N, ...parts[i].N]);
    m.B0 = new Uint8Array([...black.B0, ...parts[i].B0]); m.B1 = new Uint8Array([...black.B1, ...parts[i].B1]); m.W0 = new Uint8Array([...black.W0, ...parts[i].W0]);
    black = m;
    void off;
  }
  return { suit, black, visor };
}
const hi = build(0.016, 0.013, 0.0085);
const lo = build(0.03, 0.022, 0.012);
const out = { suit: pack(hi.suit), black: pack(hi.black), visor: pack(hi.visor), suitLo: pack(lo.suit), blackLo: pack(lo.black), visorLo: pack(lo.visor) };
for (const [k, v] of Object.entries(out)) console.log(k, 'verts', v.n, 'tris', v.t);
console.log('flipped', hi.suit.flipped, hi.black.flipped, 'time', Date.now() - t0, 'ms');
const js = `// 自動生成（tools/bodygen.mjs）。防護服の体の形（1枚の皮）と骨の重み\nexport const QP = ${QP};\nexport const BODY = ${JSON.stringify(out)};\n`;
writeFileSync(new URL('../../public/bodymesh.js', import.meta.url), js);
console.log('bytes', js.length);
