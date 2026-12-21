// 体の向き：キャラの向き（yaw）・大きさ・姿勢のずれが、描く体に入っているか（WebGL なしで、描く命令を横取りして調べる）
// （草原の地面の高さを足したときに、うっかり向きの部分を消してしまい、みんな同じ向きのまま動いていた）
const { drawChar } = await import('../../public/chars.js');
const bones = [];
const R = {
  shadowPass: false,
  makeSkinned: () => ({}), meshCount: () => 0,
  drawSkinned: (mesh, buf) => { bones.push(Float32Array.from(buf.slice(0, 16))); },
  draw() {}, blend() {}, setRim() {}, setFade() {},
};
const ch = (yaw, x = 0) => ({ id: 'c1a2b3c4', type: 'y', x, y: 0, z: 0, yaw, anim: 'idle', animT: 0, clock: 0 });
const first = (c) => { bones.length = 0; try { drawChar(R, c, 1, 1); } catch (e) { console.log('draw error', e.message); } return bones[0]; };
const a = first(ch(0)), b = first(ch(Math.PI / 2)), c = first(ch(0, 3));
let ok = !!(a && b && c);
// 向きが変われば体の行列も変わる（回転の部分）
const rotDiff = a && b ? Math.hypot(a[0] - b[0], a[2] - b[2], a[8] - b[8], a[10] - b[10]) : 0;
console.log(rotDiff > 0.5 ? 'OK ' : 'NG ', '向きを変えると体が回る', rotDiff.toFixed(2)); ok &&= rotDiff > 0.5;
// 場所が変われば平行移動だけ変わる
const mv = a && c ? c[12] - a[12] : 0;
console.log(Math.abs(mv - 3) < 0.01 ? 'OK ' : 'NG ', '場所を変えると体が動く', mv.toFixed(2)); ok &&= Math.abs(mv - 3) < 0.01;
console.log(ok ? 'all ok' : 'FAILED');
