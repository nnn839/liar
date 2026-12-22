// 小さなWebGL描画エンジン（外部ライブラリなし）
// 影（シャドウマップ）、テクスチャ、環境反射、シワの凹凸、トーンマッピングに対応

// ---------- 行列（列優先 Float32Array(16)） ----------
export const M4 = {
  ident() { const m = new Float32Array(16); m[0] = m[5] = m[10] = m[15] = 1; return m; },
  mul(a, b, out = new Float32Array(16)) {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k];
      out[i * 4 + j] = s;
    }
    return out;
  },
  persp(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
    m[0] = f / aspect; m[5] = f; m[10] = (far + near) / (near - far); m[11] = -1; m[14] = (2 * far * near) / (near - far);
    return m;
  },
  ortho(l, r, b, t, n, f) {
    const m = new Float32Array(16);
    m[0] = 2 / (r - l); m[5] = 2 / (t - b); m[10] = -2 / (f - n);
    m[12] = -(r + l) / (r - l); m[13] = -(t + b) / (t - b); m[14] = -(f + n) / (f - n); m[15] = 1;
    return m;
  },
  lookAt(e, t, u) {
    let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2];
    let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
    let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx;
    l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
    const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
    const m = new Float32Array(16);
    m[0] = xx; m[1] = yx; m[2] = zx; m[4] = xy; m[5] = yy; m[6] = zy; m[8] = xz; m[9] = yz; m[10] = zz;
    m[12] = -(xx * e[0] + xy * e[1] + xz * e[2]);
    m[13] = -(yx * e[0] + yy * e[1] + yz * e[2]);
    m[14] = -(zx * e[0] + zy * e[1] + zz * e[2]);
    m[15] = 1;
    return m;
  },
};

// 変換を積み上げる小さなヘルパー（その場で右から掛ける）
export class Xf {
  constructor(m) { this.m = m ? new Float32Array(m) : M4.ident(); }
  clone() { return new Xf(this.m); }
  t(x, y, z) { const m = this.m; m[12] += m[0] * x + m[4] * y + m[8] * z; m[13] += m[1] * x + m[5] * y + m[9] * z; m[14] += m[2] * x + m[6] * y + m[10] * z; return this; }
  s(x, y = x, z = x) { const m = this.m; for (let i = 0; i < 4; i++) { m[i] *= x; m[4 + i] *= y; m[8 + i] *= z; } return this; }
  rx(a) { if (!a) return this; const c = Math.cos(a), s = Math.sin(a), m = this.m; for (let i = 0; i < 4; i++) { const y = m[4 + i], z = m[8 + i]; m[4 + i] = y * c + z * s; m[8 + i] = z * c - y * s; } return this; }
  ry(a) { if (!a) return this; const c = Math.cos(a), s = Math.sin(a), m = this.m; for (let i = 0; i < 4; i++) { const x = m[i], z = m[8 + i]; m[i] = x * c - z * s; m[8 + i] = x * s + z * c; } return this; }
  rz(a) { if (!a) return this; const c = Math.cos(a), s = Math.sin(a), m = this.m; for (let i = 0; i < 4; i++) { const x = m[i], y = m[4 + i]; m[i] = x * c + y * s; m[4 + i] = y * c - x * s; } return this; }
}

// ---------- メッシュ生成（位置・法線・UV） ----------
function boxGeo() {
  const p = [], n = [], uv = [];
  const faces = [
    [[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]],
    [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]],
  ];
  for (const [nn, u, v] of faces) {
    const c = (a, b) => [0.5 * (nn[0] + a * u[0] + b * v[0]), 0.5 * (nn[1] + a * u[1] + b * v[1]), 0.5 * (nn[2] + a * u[2] + b * v[2])];
    const q = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
    const pts = q.map(([a, b]) => c(a, b));
    const e1 = pts[1].map((x, i) => x - pts[0][i]), e2 = pts[2].map((x, i) => x - pts[0][i]);
    const cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    const flip = cr[0] * nn[0] + cr[1] * nn[1] + cr[2] * nn[2] < 0;
    const order = flip ? [0, 2, 1, 3, 5, 4] : [0, 1, 2, 3, 4, 5];
    for (const i of order) { p.push(...pts[i]); n.push(...nn); uv.push((q[i][0] + 1) / 2, (q[i][1] + 1) / 2); }
  }
  return { p, n, uv };
}
function sphereGeo(lat = 16, lon = 24) {
  const p = [], n = [], uv = [];
  const pt = (i, j) => {
    const th = (i / lat) * Math.PI, ph = (j / lon) * Math.PI * 2;
    return [Math.sin(th) * Math.sin(ph), Math.cos(th), Math.sin(th) * Math.cos(ph)];
  };
  for (let i = 0; i < lat; i++) for (let j = 0; j < lon; j++) {
    const idx = [[i, j], [i + 1, j], [i + 1, j + 1], [i, j], [i + 1, j + 1], [i, j + 1]];
    for (const [a, b] of idx) { const v = pt(a, b); p.push(v[0] * 0.5, v[1] * 0.5, v[2] * 0.5); n.push(...v); uv.push(b / lon, a / lat); }
  }
  return { p, n, uv };
}
function cylGeo(seg = 18) {
  const p = [], n = [], uv = [];
  for (let j = 0; j < seg; j++) {
    const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
    const x0 = Math.sin(a0) * 0.5, z0 = Math.cos(a0) * 0.5, x1 = Math.sin(a1) * 0.5, z1 = Math.cos(a1) * 0.5;
    const n0 = [Math.sin(a0), 0, Math.cos(a0)], n1 = [Math.sin(a1), 0, Math.cos(a1)];
    const u0 = j / seg, u1 = (j + 1) / seg;
    p.push(x0, 0, z0, x1, 0, z1, x1, 1, z1, x0, 0, z0, x1, 1, z1, x0, 1, z0);
    n.push(...n0, ...n1, ...n1, ...n0, ...n1, ...n0);
    uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
    p.push(0, 1, 0, x0, 1, z0, x1, 1, z1); n.push(0, 1, 0, 0, 1, 0, 0, 1, 0); uv.push(0.5, 0.5, 0, 0, 1, 0);
    p.push(0, 0, 0, x1, 0, z1, x0, 0, z0); n.push(0, -1, 0, 0, -1, 0, 0, -1, 0); uv.push(0.5, 0.5, 0, 0, 1, 0);
  }
  return { p, n, uv };
}
function discGeo(seg = 28) {
  const p = [], n = [], uv = [];
  for (let j = 0; j < seg; j++) {
    const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
    p.push(0, 0, 0, Math.sin(a0) * 0.5, 0, Math.cos(a0) * 0.5, Math.sin(a1) * 0.5, 0, Math.cos(a1) * 0.5);
    n.push(0, 1, 0, 0, 1, 0, 0, 1, 0);
    uv.push(0.5, 0.5, 0.5 + Math.sin(a0) * 0.5, 0.5 + Math.cos(a0) * 0.5, 0.5 + Math.sin(a1) * 0.5, 0.5 + Math.cos(a1) * 0.5);
  }
  return { p, n, uv };
}
function coneGeo(seg = 24) {
  const p = [], n = [], uv = [];
  for (let j = 0; j < seg; j++) {
    const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
    p.push(0, 1, 0, Math.sin(a0) * 0.5, 0, Math.cos(a0) * 0.5, Math.sin(a1) * 0.5, 0, Math.cos(a1) * 0.5);
    n.push(0, 1, 0, Math.sin(a0), 0.3, Math.cos(a0), Math.sin(a1), 0.3, Math.cos(a1));
    uv.push(0.5, 1, j / seg, 0, (j + 1) / seg, 0);
  }
  return { p, n, uv };
}
// 輪（床に描く波紋用）
function ringGeo(inner = 0.42, seg = 40) {
  const p = [], n = [], uv = [];
  for (let j = 0; j < seg; j++) {
    const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
    const o0 = [Math.sin(a0) * 0.5, Math.cos(a0) * 0.5], o1 = [Math.sin(a1) * 0.5, Math.cos(a1) * 0.5];
    const i0 = [o0[0] * inner * 2, o0[1] * inner * 2], i1 = [o1[0] * inner * 2, o1[1] * inner * 2];
    p.push(i0[0], 0, i0[1], o0[0], 0, o0[1], o1[0], 0, o1[1], i0[0], 0, i0[1], o1[0], 0, o1[1], i1[0], 0, i1[1]);
    for (let k = 0; k < 6; k++) { n.push(0, 1, 0); uv.push(0, 0); }
  }
  return { p, n, uv };
}
// 先細りの円柱（y=0 の半径 0.5*ratio、y=1 の半径 0.5）。手足用
function taperGeo(ratio = 0.8, seg = 20) {
  const p = [], n = [], uv = [];
  const r0 = 0.5 * ratio, r1 = 0.5, slope = (r1 - r0);
  for (let j = 0; j < seg; j++) {
    const a0 = (j / seg) * Math.PI * 2, a1 = ((j + 1) / seg) * Math.PI * 2;
    const s0 = Math.sin(a0), c0 = Math.cos(a0), s1 = Math.sin(a1), c1 = Math.cos(a1);
    const nl = Math.hypot(1, slope);
    const n0 = [s0 / nl, -slope / nl, c0 / nl], n1 = [s1 / nl, -slope / nl, c1 / nl];
    p.push(s0 * r0, 0, c0 * r0, s1 * r0, 0, c1 * r0, s1 * r1, 1, c1 * r1, s0 * r0, 0, c0 * r0, s1 * r1, 1, c1 * r1, s0 * r1, 1, c0 * r1);
    n.push(...n0, ...n1, ...n1, ...n0, ...n1, ...n0);
    uv.push(j / seg, 0, (j + 1) / seg, 0, (j + 1) / seg, 1, j / seg, 0, (j + 1) / seg, 1, j / seg, 1);
  }
  return { p, n, uv };
}
// +z向きの1x1の板（デカール・看板用）
function quadGeo() {
  return {
    p: [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0],
    n: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1],
    uv: [0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1],
  };
}

const HEAD = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
`;
// uSkin=1 のときは、骨の行列（uBones）2本を重みでまぜて曲げる（防護服の体）
const SKIN = `
attribute vec4 aSk;
uniform mat4 uBones[20]; uniform float uSkin;
mat4 skinMat(mat4 base){
  if (uSkin < 0.5) return base;
  return uBones[int(aSk.x + 0.5)] * aSk.z + uBones[int(aSk.y + 0.5)] * (1.0 - aSk.z);
}`;
const VS = SKIN + `
attribute vec3 aPos; attribute vec3 aNor; attribute vec2 aUV;
uniform mat4 uModel; uniform mat4 uVP; uniform mat3 uNM; uniform mat4 uLVP;
varying vec3 vW; varying vec3 vN; varying vec2 vUV; varying vec3 vLP; varying vec4 vSh;
varying vec3 vTx; varying vec3 vTz;
void main(){
  mat4 M = skinMat(uModel);
  vec4 w = M * vec4(aPos, 1.0);
  vW = w.xyz; vN = uSkin > 0.5 ? mat3(M) * aNor : uNM * aNor; vUV = aUV; vLP = aPos;
  vTx = mat3(M) * vec3(1.0, 0.0, 0.0); vTz = mat3(M) * vec3(0.0, 0.0, 1.0);
  vSh = uLVP * w;
  gl_Position = uVP * w;
}`;
const FS = HEAD + `
varying vec3 vW; varying vec3 vN; varying vec2 vUV; varying vec3 vLP; varying vec4 vSh;
varying vec3 vTx; varying vec3 vTz;
uniform vec3 uColor; uniform vec3 uEmis; uniform vec3 uCam;
uniform float uSpec; uniform float uShin; uniform float uAlpha; uniform float uUnlit; uniform float uBW;
uniform float uRefl; uniform float uBump; uniform float uAOy;
uniform float uTexMode; uniform vec2 uTexScale; uniform vec2 uTexOff; uniform sampler2D uTex;
uniform sampler2D uShadow; uniform float uShOn; uniform float uShTex; uniform float uShQ;
uniform vec3 uL1; uniform vec3 uL2;
uniform vec4 uPL[6]; uniform vec3 uPLC[6];
uniform vec3 uFog; uniform vec2 uFogR; uniform float uExpo;
uniform float uFade; uniform sampler2D uLM; uniform vec4 uLMR; uniform float uLMOn; uniform float uRim; uniform float uOut;
uniform float uSuit; uniform vec3 uAcc; uniform float uTag;
uniform float uTexA;   // 1＝絵のすきとおり（α）を使う（床・壁のしみなど。重ねて描くときだけ）
// ---- 防護服の細かい作り（uSuit：1＝服、2＝長靴・手袋。0.6＝遠くの人：細かい模様は省く。0.3＝ゴムの光り方だけ） ----
//  形を作った時の姿勢（vLP）の上に、ぬい目・ファスナー・テープ・反射テープ・ベルト・番号札・注意シール・汚れを描く
float sHash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float sNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(sHash(i), sHash(i + vec2(1.0, 0.0)), f.x), mix(sHash(i + vec2(0.0, 1.0)), sHash(i + vec2(1.0, 1.0)), f.x), f.y); }
float band(float v, float a, float b, float aa){ return smoothstep(a - aa, a, v) * (1.0 - smoothstep(b, b + aa, v)); }
float lineAt(float v, float c, float w, float aa){ return 1.0 - smoothstep(w, w + aa, abs(v - c)); }
float segD(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
float dcode(float d){ if (d < 0.5) return 63.0; if (d < 1.5) return 6.0; if (d < 2.5) return 91.0; if (d < 3.5) return 79.0; if (d < 4.5) return 102.0;
  if (d < 5.5) return 109.0; if (d < 6.5) return 125.0; if (d < 7.5) return 7.0; if (d < 8.5) return 127.0; return 111.0; }
float sbit(float c, float i){ return mod(floor(c / exp2(i) + 0.001), 2.0); }
// 7セグの数字（p は 横0〜1・縦0〜1.8）。線の上なら 1
float digit7(vec2 p, float d){
  float c = dcode(d), w = 0.14, r = 0.0;
  r = max(r, sbit(c, 0.0) * step(segD(p, vec2(0.15, 1.65), vec2(0.85, 1.65)), w));
  r = max(r, sbit(c, 1.0) * step(segD(p, vec2(0.85, 1.65), vec2(0.85, 0.9)), w));
  r = max(r, sbit(c, 2.0) * step(segD(p, vec2(0.85, 0.9), vec2(0.85, 0.15)), w));
  r = max(r, sbit(c, 3.0) * step(segD(p, vec2(0.15, 0.15), vec2(0.85, 0.15)), w));
  r = max(r, sbit(c, 4.0) * step(segD(p, vec2(0.15, 0.15), vec2(0.15, 0.9)), w));
  r = max(r, sbit(c, 5.0) * step(segD(p, vec2(0.15, 0.9), vec2(0.15, 1.65)), w));
  r = max(r, sbit(c, 6.0) * step(segD(p, vec2(0.15, 0.9), vec2(0.85, 0.9)), w));
  return r;
}
// 4x4のディザ：カメラに近い人を「すかして」奥を見せる
float bay2(vec2 a){ a = floor(a); return fract(dot(a, vec2(0.5, a.y * 0.75))); }

vec3 toLin(vec3 c){ return c * c * (c * 0.305 + 0.683) + c * 0.012; }
float unpack(vec4 c){ return dot(c, vec4(1.0/16777216.0, 1.0/65536.0, 1.0/256.0, 1.0)); }
float shadowAt(vec2 uv, float z){ return z > unpack(texture2D(uShadow, uv)) ? 0.0 : 1.0; }
float shadowBil(vec2 uv, float z){
  vec2 st = uv * uShTex - 0.5;
  vec2 f = fract(st);
  vec2 b = (floor(st) + 0.5) / uShTex;
  float o = 1.0 / uShTex;
  float a = shadowAt(b, z), bb = shadowAt(b + vec2(o, 0.0), z), c = shadowAt(b + vec2(0.0, o), z), d = shadowAt(b + vec2(o, o), z);
  return mix(mix(a, bb, f.x), mix(c, d, f.x), f.y);
}
vec3 env(vec3 R){
  float up = R.y;
  // 屋外（草原）の写り込み：上は青い空、下は草の地面
  if (uOut > 0.5) return mix(vec3(0.09, 0.12, 0.06), mix(vec3(0.75, 0.82, 0.88), vec3(0.32, 0.5, 0.78), smoothstep(0.05, 0.8, up)), smoothstep(-0.12, 0.06, up));
  // 室内の写り込み：天井の照明列・壁・床
  vec3 c = mix(vec3(0.05, 0.05, 0.055), vec3(0.32, 0.32, 0.3), smoothstep(-0.25, 0.15, up));
  if (up > 0.08) {
    vec2 p = R.xz / up * 3.4;
    float strip = smoothstep(0.82, 0.95, 1.0 - abs(fract(p.x * 0.125) - 0.5) * 2.0) * smoothstep(0.55, 0.8, 1.0 - abs(fract(p.y * 0.0833) - 0.5) * 2.0);
    c += vec3(2.4, 2.35, 2.2) * strip * smoothstep(0.08, 0.3, up);
    c += vec3(0.35) * smoothstep(0.3, 1.0, up);
  }
  return c;
}
void main(){
  if (uFade < 0.995) {
    vec2 fc = gl_FragCoord.xy;
    if (bay2(fc * 0.5) * 0.25 + bay2(fc) + 0.03 > uFade) discard;
  }
  vec3 base = toLin(uColor);
  float ta = 1.0;
  if (uTexMode > 0.5) {
    vec2 uv = vUV;
    if (uTexMode > 1.5 && uTexMode < 2.5) uv = (vW.xz + uTexOff) * uTexScale;
    else if (uTexMode > 3.5) uv = vUV * uTexScale;   // 形のUVをメートルとして使う（曲がった壁・丸い柱）
    else if (uTexMode > 2.5) {
      // 壁：横方向は壁にそった長さ（斜めの壁でものびない）。上下の面は今までどおり
      vec3 nn = normalize(vN);
      float hl = length(nn.xz), h;
      if (hl > 0.5) {
        vec2 tg = vec2(-nn.z, nn.x) / hl;
        if (tg.x + tg.y < 0.0) tg = -tg;
        h = dot(vW.xz, tg);
      } else {
        vec3 an = abs(nn);
        h = an.x > an.z ? vW.z : vW.x;
      }
      uv = vec2(h * uTexScale.x, vW.y * uTexScale.y);
    }
    vec4 t = texture2D(uTex, uv);
    base *= toLin(t.rgb);
    if (uTexA > 0.5) { ta = t.a; if (ta < 0.01) discard; }
  }
  if (uUnlit > 0.5) {
    vec3 cu = base + toLin(uEmis);
    float bu = clamp((dot(cu, vec3(0.3, 0.59, 0.11)) - 0.85) * 2.0, 0.0, 1.0);
    gl_FragColor = vec4(pow(min(cu, vec3(1.0)), vec3(1.0/2.2)), uBW > 0.5 ? bu : uAlpha); return;
  }
  vec3 N = normalize(vN);
  float spec = uSpec, rfl = uRefl, rub = step(0.25, uSuit);   // ゴムの光り方（服・長靴・手袋。0.3＝模様なしでゴムだけ）
  if (uSuit > 0.5) {
    vec3 p = vLP;
    float fine = step(0.9, uSuit);   // 近くの人だけ：ファスナーの歯・ぬい目の点線・番号
    float sx = p.x < 0.0 ? -1.0 : 1.0;
    // 腕：形を作った姿勢では、肩から外へ少し開いて下へ。as_ は肩からの長さ（0.32 でひじ、0.525 あたりで手袋）。骨の場所は skel.js と同じ
    vec3 ad = vec3(0.315 * sx, -0.949, 0.0), ap = p - vec3(0.2 * sx, 1.39, 0.0);
    float as_ = dot(ap, ad), ar = length(ap - ad * as_);
    float arm = step(0.17, abs(p.x)) * step(0.02, as_) * step(ar, 0.14) * step(p.y, 1.43);
    // 脚：ls は腰からの長さ（0.42 でひざ、0.64 あたりで長靴）
    vec3 ld = vec3(0.06 * sx, -0.998, 0.0);
    float ls = dot(p - vec3(0.09 * sx, 0.91, 0.0), ld);
    float leg = step(p.y, 0.95) * step(0.0, ls) * (1.0 - arm);
    vec3 tx = normalize(vTx), tz = normalize(vTz);
    if (uSuit < 1.5) {
      // ゴムの肌：表面の細かいざらつき（光の点がにじむ）と、布のような細かいしわ。光り方はあとの rub で
      if (fine > 0.5) {
        float g1 = sNoise(p.xy * 90.0 + p.z * 60.0), g2 = sNoise(p.zy * 80.0 - p.x * 55.0);
        N = normalize(N + (tx * (g1 - 0.5) + tz * (g2 - 0.5)) * 0.05);
      }
      float onPack = step(p.z, -0.13) * step(0.95, p.y) * step(p.y, 1.57);   // 背中のボンベ入れ
      // テープ（手首・足首。色は人ごとに違う）
      float tape = max(arm * band(as_, 0.468, 0.523, 0.004), leg * band(ls, 0.578, 0.638, 0.004));
      // ぬい目：体の横（胴・腕・脚・フードの横を通る z=0 の線）・ひじ・ひざ・フードのてっぺん
      float seam = lineAt(p.z, 0.0, 0.0022, 0.0015) * (1.0 - onPack);
      seam = max(seam, arm * lineAt(as_, 0.32, 0.0018, 0.0015));
      seam = max(seam, leg * lineAt(ls, 0.42, 0.0018, 0.0015));
      seam = max(seam, step(1.65, p.y) * step(p.z, 0.027) * lineAt(p.x, 0.0, 0.0022, 0.0015));
      float stitch = fine * lineAt(abs(p.z), 0.0078, 0.0011, 0.0009) * step(0.5, fract(p.y * 95.0 + abs(p.x) * 60.0)) * (1.0 - onPack);
      // 前のファスナー（胸の真ん中。首の下からまたの上まで）と、両わきの当て布のぬい目
      float front = step(0.06, p.z) * step(1.04, p.y) * step(p.y, 1.47);
      float zip = front * lineAt(p.x, 0.0, 0.0058, 0.0015);
      float teeth = fine * zip * step(0.45, fract(p.y * 230.0 + step(0.0, p.x) * 0.5));
      seam = max(seam, front * lineAt(abs(p.x), 0.024, 0.0016, 0.0012));
      stitch = max(stitch, fine * front * lineAt(abs(p.x), 0.031, 0.0010, 0.0008) * step(0.5, fract(p.y * 95.0)));
      // ベルト（腰まわり）と前のバックル
      float belt = band(p.y, 0.99, 1.03, 0.003) * (1.0 - arm) * (1.0 - step(p.z, -0.12));   // 腕とボンベ入れにはかからない
      float buckle = belt * step(0.05, p.z) * step(abs(p.x), 0.034);
      // 胸の番号札（左胸。白地に黒の2けた・上に赤い線）
      float patch = 0.0, ink = 0.0, red = 0.0;
      vec2 pp = vec2(p.x - 0.045, p.y - 1.243) / vec2(0.1, 0.072);
      if (uTag >= 0.0 && p.z > 0.06 && pp.x > 0.0 && pp.x < 1.0 && pp.y > 0.0 && pp.y < 1.0) {
        patch = 1.0;
        ink = step(min(min(pp.x, 1.0 - pp.x), min(pp.y, 1.0 - pp.y)), 0.05);
        red = step(0.8, pp.y) * step(pp.y, 0.92) * (1.0 - ink);
        vec2 dp = (pp - vec2(0.16, 0.1)) / vec2(0.3, 0.37);
        if (fine > 0.5) {
          if (dp.x > 0.0 && dp.x < 1.0 && dp.y > 0.0 && dp.y < 1.8) ink = max(ink, digit7(dp, floor(uTag / 10.0)));
          vec2 dq = dp - vec2(1.25, 0.0);
          if (dq.x > 0.0 && dq.x < 1.0 && dq.y > 0.0 && dq.y < 1.8) ink = max(ink, digit7(dq, mod(uTag, 10.0)));
        }
      }
      // 背中のボンベ入れ：黄色い三角の注意シールと、その下の白いラベル（字のかわりに黒い線）
      float warnY = 0.0, warnK = 0.0, label = 0.0, labelK = 0.0;
      if (p.z < -0.3 && abs(p.x) < 0.2) {
        vec2 q = vec2(p.x / 0.085, (p.y - 1.234) / 0.15);
        float inT = step(0.0, q.y) * step(q.y, 1.0) * step(abs(q.x), 1.0 - q.y);
        float edge = step(min(q.y, (1.0 - q.y - abs(q.x)) * 0.7), 0.1);
        float bang = (step(abs(q.x), 0.07) * step(0.36, q.y) * step(q.y, 0.72)) + step(abs(q.x), 0.07) * step(0.17, q.y) * step(q.y, 0.27);
        warnY = inT; warnK = inT * max(edge, bang);
        vec2 lq = vec2(p.x / 0.11, (p.y - 1.121) / 0.07);
        label = step(abs(lq.x), 1.0) * step(0.0, lq.y) * step(lq.y, 1.0);
        labelK = label * fine * step(abs(lq.x), 0.82) * step(0.5, fract(lq.y * 3.5)) * step(0.35, sNoise(vec2(lq.x * 9.0, floor(lq.y * 3.5))));
      }
      // フードの顔の窓のまわりのゴムのふち（頭の中心からの形。bodygen の faceOutline と同じ）
      //  頭の中心 1.62・大きさ HEAD_K＝0.68（skel.js）
      vec2 hq = vec2(p.x, p.y - 1.62);
      float fv = clamp((hq.y + 0.0238) / 0.1394, -1.0, 1.0), frx = 0.1034 * (1.0 + 0.16 * fv);
      float fd = (length(vec2(hq.x / frx, (hq.y + 0.0238) / 0.1394)) - 1.0) * min(frx, 0.1394);
      float seal = step(0.0, p.z) * step(1.4, p.y) * band(fd, -0.003, 0.013, 0.0025);
      // 汚れ：長靴のすぐ上・ひざの前
      float grime = 0.0;
      if (leg > 0.5 && ls > 0.36) {   // 脚の下の方だけ計算する（ほかの所は0）
        grime = smoothstep(0.51, 0.62, ls) * (0.35 + 0.65 * sNoise(p.xz * 45.0 + p.y * 30.0));
        grime = max(grime, step(0.05, p.z) * (1.0 - smoothstep(0.0, 0.05, abs(ls - 0.43))) * 0.6 * sNoise(p.xy * 60.0));
      }
      // 色をぬる（あとから塗ったものが上）
      base = mix(base, base * vec3(0.5, 0.46, 0.42), grime * 0.55);
      base *= 1.0 - 0.45 * seam - 0.3 * stitch;
      if (belt > 0.0) {
        vec3 web = toLin(vec3(0.13, 0.13, 0.14)) * (0.85 + 0.15 * step(0.5, fract(p.y * 420.0)) * fine);
        base = mix(base, web, belt); spec = mix(spec, 0.25, belt); rfl = mix(rfl, 0.1, belt);
        base = mix(base, toLin(vec3(0.55, 0.56, 0.58)), buckle); spec = mix(spec, 1.2, buckle); rfl = mix(rfl, 0.6, buckle);
      }
      if (tape > 0.0) {
        base = mix(base, toLin(uAcc), tape); spec = mix(spec, 0.4, tape); rfl = mix(rfl, 0.18, tape);
        N = normalize(N + tape * 0.14 * (tx * sin(p.y * 520.0 + sin(p.x * 140.0) * 2.0) + tz * sin(p.y * 330.0 - p.z * 200.0)));
      }
      if (zip > 0.0) {
        base = mix(base, mix(toLin(vec3(0.05)), toLin(vec3(0.42, 0.43, 0.45)), teeth), zip);
        spec = mix(spec, 1.3, zip * teeth);
      }
      if (patch > 0.0) {
        base = toLin(vec3(0.9, 0.9, 0.86)); spec = 0.3; rfl = 0.1;
        base = mix(base, toLin(vec3(0.78, 0.12, 0.08)), red);
        base = mix(base, toLin(vec3(0.06)), ink);
      }
      if (seal > 0.0) { base = mix(base, toLin(vec3(0.09, 0.09, 0.1)), seal); spec = mix(spec, 0.5, seal); rfl = mix(rfl, 0.25, seal); }
      if (warnY > 0.0) { base = mix(toLin(vec3(0.95, 0.74, 0.08)), toLin(vec3(0.05)), warnK); spec = 0.35; rfl = 0.12; }
      if (label > 0.0 && warnY < 0.5) { base = mix(toLin(vec3(0.88, 0.88, 0.85)), toLin(vec3(0.08)), labelK); spec = 0.25; rfl = 0.08; }
    } else {
      // ---- 長靴・手袋 ----
      float sole = 1.0 - step(0.032, p.y);
      float tread = fine * sole * (1.0 - step(0.016, p.y)) * step(0.5, fract(p.z * 55.0 + abs(p.x) * 8.0));
      float rim = band(p.y, 0.288, 0.304, 0.002) * step(p.y, 0.4);
      float cuff = arm * band(as_, 0.523, 0.537, 0.002);
      float strap = band(p.y, 0.165, 0.2, 0.002) * step(p.y, 0.4);   // 長靴のベルト（外側に小さなバックル）
      float sbk = strap * step(abs(abs(p.x) - 0.222), 0.016) * step(abs(p.z - 0.02), 0.03);
      base = mix(base, toLin(vec3(0.13, 0.13, 0.14)), sole);
      base *= 1.0 - 0.6 * tread;
      base = mix(base, toLin(vec3(0.075)), max(rim, cuff));
      base = mix(base, toLin(vec3(0.2, 0.2, 0.21)), strap); spec = mix(spec, 0.3, strap); rfl = mix(rfl, 0.12, strap);
      base = mix(base, toLin(vec3(0.5, 0.51, 0.53)), sbk); spec = mix(spec, 1.2, sbk);
      spec = mix(spec, 0.12, sole); rfl = mix(rfl, 0.05, sole);
    }
  }
  if (uBump > 0.0) {
    vec3 p = vLP * 2.0;
    float w1 = sin(p.y * 38.0 + sin(p.x * 9.0 + p.z * 7.0) * 2.5);
    float w2 = sin(p.y * 23.0 - p.x * 15.0 + cos(p.z * 11.0) * 2.0);
    N = normalize(N + uBump * (normalize(vTx) * w1 * 0.6 + normalize(vTz) * w2 * 0.5));
  }
  if (!gl_FrontFacing) N = -N;
  vec3 V = normalize(uCam - vW);
  vec3 L1 = normalize(uL1), L2 = normalize(uL2);
  float nl1 = max(dot(N, L1), 0.0);

  float sh = 1.0;
  if (uShOn > 0.5) {
    vec3 sp = vSh.xyz / vSh.w * 0.5 + 0.5;
    if (sp.x > 0.0 && sp.x < 1.0 && sp.y > 0.0 && sp.y < 1.0) {
      float bias = 0.0012 + 0.0025 * (1.0 - nl1);
      float z = sp.z - bias;
      float o = 1.0 / uShTex;
      if (uShQ > 0.5) {
        sh = (shadowBil(sp.xy + vec2(-o, -o) * 0.9, z) + shadowBil(sp.xy + vec2(o, -o) * 0.9, z)
          + shadowBil(sp.xy + vec2(-o, o) * 0.9, z) + shadowBil(sp.xy + vec2(o, o) * 0.9, z)) * 0.25;
      } else sh = shadowBil(sp.xy, z);
      sh = mix(0.18, 1.0, sh);
    }
  }
  float ao = 1.0;
  if (uAOy > 0.0) ao = mix(0.45, 1.0, smoothstep(0.0, 0.9, vW.y));

  // 場所ごとの明るさ（床に敷いた光の地図）：薄暗い所・明るい所・色のついた光
  vec3 lm = vec3(1.0);
  if (uLMOn > 0.5) lm = texture2D(uLM, (vW.xz - uLMR.xy) * uLMR.zw).rgb * 2.0;
  vec3 amb = mix(vec3(0.11, 0.105, 0.1), vec3(0.34, 0.35, 0.37), N.y * 0.5 + 0.5) * ao;
  vec3 col = base * amb * lm;
  col += base * nl1 * vec3(1.05, 1.02, 0.95) * sh * lm;
  col += base * max(dot(N, L2), 0.0) * vec3(0.16, 0.18, 0.22) * ao * lm;
  float s1 = pow(max(dot(N, normalize(L1 + V)), 0.0), uShin);
  float s2 = pow(max(dot(N, normalize(L2 + V)), 0.0), uShin);
  col += spec * (s1 * 1.6 * sh + s2 * 0.35) * min(lm, vec3(1.4));
  if (rub > 0.0) {
    // ゴム：ぼんやり広いつや（強い光の点ではなく、なでたような明るさ）と、ふちのしっとりした明るさ
    float b1 = pow(max(dot(N, normalize(L1 + V)), 0.0), 6.0), b2 = pow(max(dot(N, normalize(L2 + V)), 0.0), 6.0);
    float nv = 1.0 - max(dot(N, V), 0.0);
    float bk = uSuit > 1.5 ? 0.45 : 1.0;   // 黒い長靴・手袋はつやを弱く（灰色の金属に見えないように）
    col += (vec3(0.13 * bk) * (b1 * sh + b2 * 0.3) + base * 0.3 * nv * nv * nv) * min(lm, vec3(1.4)) * rub;
  }
  if (rfl > 0.0) {
    float fr = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
    col += env(reflect(-V, N)) * rfl * mix(0.25, 1.0, fr) * mix(0.55, 1.0, sh) * ao;
  }
  for (int i = 0; i < 6; i++) {
    vec3 d = uPL[i].xyz - vW;
    float dist = length(d);
    float att = max(0.0, 1.0 - dist / max(uPL[i].w, 0.001));
    att *= att;
    vec3 l = d / max(dist, 0.001);
    col += (base * max(dot(N, l), 0.0) * 2.2 + spec * pow(max(dot(N, normalize(l + V)), 0.0), uShin)) * toLin(uPLC[i]) * att;
  }
  col += toLin(uEmis) * 1.6;
  // 仲間（ほかの保菌者）の白い光の縁どり：輪郭ほど強く光る
  if (uRim > 0.0) {
    float rim = pow(1.0 - max(dot(N, V), 0.0), 2.0);
    col += vec3(1.0, 0.98, 0.95) * (rim * 2.6 + 0.07) * uRim;
  }
  float f = smoothstep(uFogR.x, uFogR.y, length(uCam - vW));
  col = mix(col, toLin(uFog), f);
  col *= uExpo;
  // 明るすぎる所だけ光をにじませる（不透明の時はαに強さを入れる）
  float bw = clamp((dot(col, vec3(0.3, 0.59, 0.11)) - 1.25) * 0.7, 0.0, 1.0);
  col = (col * (2.51 * col + 0.03)) / (col * (2.43 * col + 0.59) + 0.14);
  gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(1.0 / 2.2)), uBW > 0.5 ? bw : uAlpha * ta);
}`;
const SVS = SKIN + `
attribute vec3 aPos;
uniform mat4 uModel; uniform mat4 uLVP;
void main(){ gl_Position = uLVP * skinMat(uModel) * vec4(aPos, 1.0); }`;
const SFS = HEAD + `
void main(){
  vec4 r = fract(gl_FragCoord.z * vec4(16777216.0, 65536.0, 256.0, 1.0));
  r -= r.xxyz * vec4(0.0, 1.0/256.0, 1.0/256.0, 1.0/256.0);
  gl_FragColor = r;
}`;

const QVS = `attribute vec2 aPos; varying vec2 vUV; void main(){ vUV = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }`;
const BRIGHT = HEAD + `varying vec2 vUV; uniform sampler2D uSrc; uniform vec2 uTexel;
void main(){
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) { vec2 o = vec2(i == 1 || i == 3 ? 1.0 : -1.0, i >= 2 ? 1.0 : -1.0) * uTexel; vec4 s = texture2D(uSrc, vUV + o); c += s.rgb * s.a; }
  gl_FragColor = vec4(c * 0.25, 1.0);
}`;
const BLUR = HEAD + `varying vec2 vUV; uniform sampler2D uSrc; uniform vec2 uDir;
void main(){
  vec3 c = texture2D(uSrc, vUV).rgb * 0.227;
  c += (texture2D(uSrc, vUV + uDir * 1.385).rgb + texture2D(uSrc, vUV - uDir * 1.385).rgb) * 0.316;
  c += (texture2D(uSrc, vUV + uDir * 3.231).rgb + texture2D(uSrc, vUV - uDir * 3.231).rgb) * 0.070;
  gl_FragColor = vec4(c, 1.0);
}`;
const COMP = HEAD + `varying vec2 vUV; uniform sampler2D uSrc; uniform sampler2D uBloom; uniform vec2 uTexel; uniform float uBloomK;
float lum(vec3 c){ return dot(c, vec3(0.299, 0.587, 0.114)); }
void main(){
  // 輪郭のギザギザをならす（FXAA）
  vec2 tx = uTexel;
  vec3 rNW = texture2D(uSrc, vUV + vec2(-1.0, -1.0) * tx).rgb, rNE = texture2D(uSrc, vUV + vec2(1.0, -1.0) * tx).rgb;
  vec3 rSW = texture2D(uSrc, vUV + vec2(-1.0, 1.0) * tx).rgb, rSE = texture2D(uSrc, vUV + vec2(1.0, 1.0) * tx).rgb;
  vec3 rM = texture2D(uSrc, vUV).rgb;
  float lNW = lum(rNW), lNE = lum(rNE), lSW = lum(rSW), lSE = lum(rSE), lM = lum(rM);
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), ((lNW + lSW) - (lNE + lSE)));
  float dirReduce = max((lNW + lNE + lSW + lSE) * (0.25 / 8.0), 1.0 / 128.0);
  float rcpDirMin = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcpDirMin, vec2(-8.0), vec2(8.0)) * tx;
  vec3 rA = 0.5 * (texture2D(uSrc, vUV + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(uSrc, vUV + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 rB = rA * 0.5 + 0.25 * (texture2D(uSrc, vUV - dir * 0.5).rgb + texture2D(uSrc, vUV + dir * 0.5).rgb);
  float lB = lum(rB);
  vec3 col = (lB < lMin || lB > lMax) ? rA : rB;
  col += texture2D(uBloom, vUV).rgb * uBloomK;
  // 色調：少しコントラストと深み
  float l = lum(col);
  col = mix(vec3(l), col, 1.08);
  col = (col - 0.5) * 1.05 + 0.5;
  vec2 v = vUV - 0.5;
  col *= 1.0 - dot(v, v) * 0.55;
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export function createRenderer(canvas, opts = {}) {
  const gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' }) ||
    canvas.getContext('experimental-webgl');
  if (!gl) throw new Error('WebGLが使えません');
  const compile = (vs, fs) => {
    const sh = (type, src) => {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      return s;
    };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(prog, 0, 'aPos');
    gl.bindAttribLocation(prog, 1, 'aNor');
    gl.bindAttribLocation(prog, 2, 'aUV');
    gl.bindAttribLocation(prog, 3, 'aSk');
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
    return prog;
  };
  const prog = compile(VS, FS);
  const sprog = compile(SVS, SFS);
  const pBright = compile(QVS, BRIGHT), pBlur = compile(QVS, BLUR), pComp = compile(QVS, COMP);
  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  const mkTarget = (w, h, depth) => {
    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    let rb = null;
    if (depth) {
      rb = gl.createRenderbuffer();
      gl.bindRenderbuffer(gl.RENDERBUFFER, rb);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    }
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { tex, fb, rb, w, h, ok };
  };
  const freeTarget = (t) => { if (!t) return; gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); if (t.rb) gl.deleteRenderbuffer(t.rb); };
  let post = null;   // { scene, b1, b2 }
  let blending = 0;
  let postOn = opts.post !== false;
  const U = {};
  let fadeNow = 1, rimNow = 0, lightMap = null;
  for (const n of ['uModel', 'uNM', 'uVP', 'uLVP', 'uColor', 'uEmis', 'uCam', 'uSpec', 'uShin', 'uAlpha', 'uUnlit', 'uBW', 'uRefl', 'uBump', 'uAOy',
    'uTexMode', 'uTexScale', 'uTexOff', 'uTex', 'uShadow', 'uShOn', 'uShTex', 'uShQ', 'uL1', 'uL2', 'uFog', 'uFogR', 'uExpo',
    'uFade', 'uLM', 'uLMR', 'uLMOn', 'uRim', 'uSuit', 'uAcc', 'uTag', 'uTexA', 'uOut']) U[n] = gl.getUniformLocation(prog, n);
  U.uPL = gl.getUniformLocation(prog, 'uPL[0]');
  U.uPLC = gl.getUniformLocation(prog, 'uPLC[0]');
  const SU = { uModel: gl.getUniformLocation(sprog, 'uModel'), uLVP: gl.getUniformLocation(sprog, 'uLVP'), uBones: gl.getUniformLocation(sprog, 'uBones[0]'), uSkin: gl.getUniformLocation(sprog, 'uSkin') };
  U.uBones = gl.getUniformLocation(prog, 'uBones[0]'); U.uSkin = gl.getUniformLocation(prog, 'uSkin');
  const IDENT = M4.ident(), NM_I = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

  const mk = (g) => {
    const b = (arr) => { const x = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, x); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return x; };
    return { pb: b(g.p), nb: b(g.n), ub: b(g.uv), count: g.p.length / 3 };
  };
  const meshes = { box: mk(boxGeo()), sphere: mk(sphereGeo()), sphereLo: mk(sphereGeo(8, 12)), limb: mk(taperGeo(0.82)), limb2: mk(taperGeo(0.7)), ring: mk(ringGeo()), cyl: mk(cylGeo()), disc: mk(discGeo()), cone: mk(coneGeo()), quad: mk(quadGeo()) };
  gl.enableVertexAttribArray(0);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);

  // シャドウマップ
  const SHS = opts.shadowSize || 2048;
  const shTex = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, shTex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SHS, SHS, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const shFb = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, shFb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shTex, 0);
  const shRb = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, shRb);
  gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, SHS, SHS);
  gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, shRb);
  const shadowOk = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  // 1x1の白テクスチャ
  const white = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, white);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255]));

  let cur = null, curProg = null, curTex = null, viewW = 1, viewH = 1;
  const plBuf = new Float32Array(24), plcBuf = new Float32Array(18);
  let expoMul = 1;   // 明るさの倍率（人間電球の暴発の近くで、画面が白くとぶように）
  const lightDir = [0.32, 1.0, 0.42];
  const LDl = Math.hypot(...lightDir);
  const L1 = lightDir.map((v) => v / LDl);
  const lightVP = M4.mul(M4.ortho(-36, 36, -36, 36, 2, 90), M4.lookAt([L1[0] * 35, L1[1] * 35, L1[2] * 35], [0, 0, 0], [0, 0, -1]));

  const useProg = (p) => { if (curProg !== p) { gl.useProgram(p); curProg = p; cur = null; } };
  const bindMesh = (m, withNorm) => {
    if (cur === m) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, m.pb); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    if (withNorm) {
      gl.bindBuffer(gl.ARRAY_BUFFER, m.nb); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.ub); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
    }
    cur = m;
  };

  const R = {
    gl, meshes, drawCalls: 0, shadowPass: false, shadowOk,
    texture(src, { repeat = false, mip = true } = {}) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      const pot = (v) => (v & (v - 1)) === 0;
      const canMip = mip && pot(src.width) && pot(src.height);
      if (canMip) gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, canMip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      const wrap = repeat && canMip ? gl.REPEAT : gl.CLAMP_TO_EDGE;
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      const ext = gl.getExtension('EXT_texture_filter_anisotropic') || gl.getExtension('WEBKIT_EXT_texture_filter_anisotropic');
      if (ext && canMip) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(8, gl.getParameter(ext.MAX_TEXTURE_MAX_ANISOTROPY_EXT)));
      curTex = null;
      return t;
    },
    updateTexture(t, src) {
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      const pot = (v) => (v & (v - 1)) === 0;
      if (pot(src.width) && pot(src.height)) gl.generateMipmap(gl.TEXTURE_2D);
      curTex = null;
    },
    resize(dprCap = 1.5) {
      const dpr = Math.min(window.devicePixelRatio || 1, dprCap);
      const w = Math.max(2, Math.floor(canvas.clientWidth * dpr)), h = Math.max(2, Math.floor(canvas.clientHeight * dpr));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      viewW = w; viewH = h;
      if (postOn && (!post || post.scene.w !== w || post.scene.h !== h)) {
        if (post) { freeTarget(post.scene); freeTarget(post.b1); freeTarget(post.b2); }
        const bw = Math.max(2, w >> 2), bh = Math.max(2, h >> 2);
        post = { scene: mkTarget(w, h, true), b1: mkTarget(bw, bh, false), b2: mkTarget(bw, bh, false) };
        if (!post.scene.ok || !post.b1.ok || !post.b2.ok) { postOn = false; }
      }
      return [w, h];
    },
    setPost(on) { postOn = on && !!post && post.scene.ok; },
    // 画面効果をかけて画面へ出す
    finish(bloomK = 0.85) {
      if (!postOn || !post) return;
      const drawQuad = (p) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 6);
        cur = null;
      };
      gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
      const { scene, b1, b2 } = post;
      // 明るいところを取り出して縮小
      useProg(pBright);
      gl.bindFramebuffer(gl.FRAMEBUFFER, b1.fb); gl.viewport(0, 0, b1.w, b1.h);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.uniform1i(gl.getUniformLocation(pBright, 'uSrc'), 0);
      gl.uniform2f(gl.getUniformLocation(pBright, 'uTexel'), 1 / scene.w, 1 / scene.h);
      drawQuad();
      // ぼかし（横→縦を2回）
      useProg(pBlur);
      const uDir = gl.getUniformLocation(pBlur, 'uDir');
      gl.uniform1i(gl.getUniformLocation(pBlur, 'uSrc'), 0);
      for (let i = 0; i < 2; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, b2.fb); gl.bindTexture(gl.TEXTURE_2D, b1.tex);
        gl.uniform2f(uDir, (1 + i) / b1.w, 0); drawQuad();
        gl.bindFramebuffer(gl.FRAMEBUFFER, b1.fb); gl.bindTexture(gl.TEXTURE_2D, b2.tex);
        gl.uniform2f(uDir, 0, (1 + i) / b1.h); drawQuad();
      }
      // 合成
      useProg(pComp);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, viewW, viewH);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, b1.tex);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.uniform1i(gl.getUniformLocation(pComp, 'uSrc'), 0);
      gl.uniform1i(gl.getUniformLocation(pComp, 'uBloom'), 1);
      gl.uniform2f(gl.getUniformLocation(pComp, 'uTexel'), 1 / scene.w, 1 / scene.h);
      gl.uniform1f(gl.getUniformLocation(pComp, 'uBloomK'), bloomK);
      drawQuad();
      gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE);
      curTex = null;
    },
    beginShadow() {
      if (!shadowOk) return false;
      useProg(sprog);
      gl.disableVertexAttribArray(1); gl.disableVertexAttribArray(2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, shFb);
      gl.viewport(0, 0, SHS, SHS);
      gl.clearColor(1, 1, 1, 1);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(SU.uLVP, false, lightVP);
      gl.uniform1f(SU.uSkin, 0);
      gl.disable(gl.BLEND); gl.depthMask(true);
      gl.cullFace(gl.FRONT);
      R.shadowPass = true;
      return true;
    },
    endShadow() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.cullFace(gl.BACK);
      R.shadowPass = false;
    },
    setExpo(v) { expoMul = v; },
    begin(vp, cam, lights, fog = [0.36, 0.37, 0.4], fogR = [26, 70], shadowsOn = true) {
      useProg(prog);
      gl.enableVertexAttribArray(1); gl.enableVertexAttribArray(2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, postOn && post ? post.scene.fb : null);
      gl.viewport(0, 0, viewW, viewH);
      gl.clearColor(fog[0], fog[1], fog[2], 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniformMatrix4fv(U.uVP, false, vp);
      gl.uniformMatrix4fv(U.uLVP, false, lightVP);
      gl.uniform3fv(U.uCam, cam);
      gl.uniform3fv(U.uL1, L1);
      gl.uniform3f(U.uL2, -0.6, 0.55, -0.5);
      gl.uniform3fv(U.uFog, fog);
      gl.uniform2fv(U.uFogR, fogR);
      gl.uniform1f(U.uExpo, 1.15 * expoMul);
      gl.uniform1f(U.uShOn, shadowsOn && shadowOk ? 1 : 0);
      gl.uniform1f(U.uShTex, SHS);
      gl.uniform1f(U.uShQ, opts.shadowHQ ? 1 : 0);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, shTex);
      gl.uniform1i(U.uShadow, 1);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, white); curTex = white;
      gl.uniform1i(U.uTex, 0);
      plBuf.fill(0); plcBuf.fill(0);
      lights.slice(0, 6).forEach((l, i) => { plBuf.set([l.x, l.y, l.z, l.r], i * 4); plcBuf.set(l.c, i * 3); });
      gl.uniform4fv(U.uPL, plBuf);
      gl.uniform3fv(U.uPLC, plcBuf);
      // 光の地図（テクスチャ2番）と、すかし（1＝ふつう）
      gl.uniform1f(U.uFade, 1); fadeNow = 1;
      gl.uniform1f(U.uRim, 0); rimNow = 0;
      gl.uniform1f(U.uSkin, 0);
      gl.uniform1f(U.uOut, R.outdoor ? 1 : 0);   // 屋外のマップ：写り込みを空に
      if (lightMap && R.lightMapOn !== false) {
        gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, lightMap.tex); gl.activeTexture(gl.TEXTURE0);
        gl.uniform1i(U.uLM, 2); gl.uniform4fv(U.uLMR, lightMap.rect); gl.uniform1f(U.uLMOn, 1);
      } else gl.uniform1f(U.uLMOn, 0);
      R.drawCalls = 0;
      R.blend(false);
    },
    blend(on, additive = false) {
      // 透明物は画面のα（にじみの強さ）を変えない
      if (on) { gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, additive ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE); gl.depthMask(false); blending = 1; }
      else { gl.disable(gl.BLEND); gl.depthMask(true); blending = 0; }
    },
    cull(on) { if (on) gl.enable(gl.CULL_FACE); else gl.disable(gl.CULL_FACE); },
    // 奥行きだけ消す（一人称の銃を、壁にめりこまずにいつも手前に描くため）
    clearDepth() { if (R.shadowPass) return; gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); },
    // mat: {c, s:spec, h:shininess, e:emissive, a:alpha, u:unlit, r:reflect, b:bump, ao:1, tex, tm:texMode, ts:[sx,sy], ns:1(影を落とさない)}
    // カメラに近い人をすかす（1＝ふつう、0に近いほど透ける）。影には影響しない
    fade(v) {
      if (R.shadowPass || v === fadeNow) return;
      fadeNow = v; gl.uniform1f(U.uFade, v);
    },
    // 白い光の縁どり（0＝なし、1＝ふつう）。影には影響しない
    rim(v) {
      if (R.shadowPass || v === rimNow) return;
      rimNow = v; gl.uniform1f(U.uRim, v);
    },
    // 床の光の地図：canvas、と x0, z0, 幅, 奥行き
    setLightMap(canvasEl, x0, z0, w, d) {
      if (!canvasEl) { lightMap = null; return null; }
      const tex = R.texture(canvasEl, { repeat: false, mip: false });
      lightMap = { tex, rect: new Float32Array([x0, z0, 1 / w, 1 / d]) };
      return lightMap;
    },
    // 作っておいた光の地図に切りかえる（マップごとに1枚）
    useLightMap(lm) { lightMap = lm || null; },
    draw(meshName, model, mat) {
      const m = meshes[meshName];
      if (R.shadowPass) {
        if (mat && (mat.ns || mat.a !== undefined || mat.u)) return;
        bindMesh(m, false);
        gl.uniformMatrix4fv(SU.uModel, false, model);
        gl.drawArrays(gl.TRIANGLES, 0, m.count);
        R.drawCalls++;
        return;
      }
      bindMesh(m, true);
      gl.uniformMatrix4fv(U.uModel, false, model);
      normalMat(model, NM);
      gl.uniformMatrix3fv(U.uNM, false, NM);
      setMat(mat);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
      R.drawCalls++;
    },
    // 自分で作った形（p・n・uv の配列）を名前つきで登録する（曲がった壁など）
    addMesh(name, g) { meshes[name] = mk(g); cur = null; },
    meshCount(name) { return meshes[name] ? meshes[name].count : 0; },   // 確認用：頂点の数
    // 骨で曲げる体（data: {n, t, pos, nrm, sk, idx} を解いたもの）を作る
    makeSkinned(g) {
      const b = (arr, target = gl.ARRAY_BUFFER) => { const x = gl.createBuffer(); gl.bindBuffer(target, x); gl.bufferData(target, arr, gl.STATIC_DRAW); return x; };
      const m = { pb: b(g.pos), nb: b(g.nrm), ub: b(new Float32Array(g.n * 2)), skb: b(g.sk), ib: b(g.idx, gl.ELEMENT_ARRAY_BUFFER), count: g.idx.length, skinned: true };
      cur = null;
      return m;
    },
    // bones：骨11本ぶんの行列（いまの姿勢 × 休みの姿勢の逆）を並べた Float32Array
    drawSkinned(m, bones, mat) {
      cur = null;
      gl.bindBuffer(gl.ARRAY_BUFFER, m.pb); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
      gl.enableVertexAttribArray(3);
      gl.bindBuffer(gl.ARRAY_BUFFER, m.skb); gl.vertexAttribPointer(3, 4, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      if (R.shadowPass) {
        if (mat && (mat.ns || mat.a !== undefined || mat.u)) { gl.disableVertexAttribArray(3); return; }
        gl.uniformMatrix4fv(SU.uBones, false, bones);
        gl.uniform1f(SU.uSkin, 1);
        gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
        gl.uniform1f(SU.uSkin, 0);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, m.nb); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, m.ub); gl.vertexAttribPointer(2, 2, gl.FLOAT, false, 0, 0);
        gl.uniformMatrix4fv(U.uModel, false, IDENT);
        gl.uniformMatrix3fv(U.uNM, false, NM_I);
        gl.uniformMatrix4fv(U.uBones, false, bones);
        gl.uniform1f(U.uSkin, 1);
        setMat(mat);
        gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
        gl.uniform1f(U.uSkin, 0);
      }
      gl.disableVertexAttribArray(3);
      R.drawCalls++;
    },
  };
  function setMat(mat) {
      gl.uniform3fv(U.uColor, mat.c);
      gl.uniform3fv(U.uEmis, mat.e || ZERO3);
      gl.uniform1f(U.uSpec, mat.s || 0);
      gl.uniform1f(U.uShin, mat.h || 16);
      gl.uniform1f(U.uAlpha, mat.a === undefined ? 1 : mat.a);
      gl.uniform1f(U.uUnlit, mat.u ? 1 : 0);
      gl.uniform1f(U.uBW, blending ? 0 : 1);
      gl.uniform1f(U.uRefl, mat.r || 0);
      gl.uniform1f(U.uBump, mat.b || 0);
      gl.uniform1f(U.uAOy, mat.ao ? 1 : 0);
      gl.uniform1f(U.uTexA, mat.ta ? 1 : 0);
      gl.uniform1f(U.uSuit, mat.suit || 0);   // 防護服の細かい作り（ぬい目・テープ・番号札など）
      if (mat.suit) { gl.uniform3fv(U.uAcc, mat.acc || TAPE0); gl.uniform1f(U.uTag, mat.tag === undefined ? -1 : mat.tag); }
      const tex = mat.tex || white;
      if (tex !== curTex) { gl.bindTexture(gl.TEXTURE_2D, tex); curTex = tex; }
      gl.uniform1f(U.uTexMode, mat.tex ? (mat.tm || 1) : 0);
      gl.uniform2fv(U.uTexScale, mat.ts || ONE2);
      gl.uniform2fv(U.uTexOff, mat.to || ZERO2);
  }
  return R;
}
const ZERO3 = new Float32Array(3);
const TAPE0 = new Float32Array([0.62, 0.63, 0.65]);
const ONE2 = new Float32Array([1, 1]);
const ZERO2 = new Float32Array([0, 0]);
const NM = new Float32Array(9);
// モデル行列の3x3部分の余因子行列（=逆転置×行列式）。シェーダ側で正規化する
function normalMat(m, o) {
  const a00 = m[0], a10 = m[1], a20 = m[2], a01 = m[4], a11 = m[5], a21 = m[6], a02 = m[8], a12 = m[9], a22 = m[10];
  const c00 = a11 * a22 - a12 * a21, c01 = -(a10 * a22 - a12 * a20), c02 = a10 * a21 - a11 * a20;
  const c10 = -(a01 * a22 - a02 * a21), c11 = a00 * a22 - a02 * a20, c12 = -(a00 * a21 - a01 * a20);
  const c20 = a01 * a12 - a02 * a11, c21 = -(a00 * a12 - a02 * a10), c22 = a00 * a11 - a01 * a10;
  const det = a00 * c00 + a01 * c01 + a02 * c02;
  const sg = det < 0 ? -1 : 1;
  o[0] = c00 * sg; o[1] = c10 * sg; o[2] = c20 * sg;
  o[3] = c01 * sg; o[4] = c11 * sg; o[5] = c21 * sg;
  o[6] = c02 * sg; o[7] = c12 * sg; o[8] = c22 * sg;
  return o;
}
