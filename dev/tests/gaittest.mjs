// 歩き・走りの足の運び：ゲームの速さ（WALK_SPEED・DASH_SPEED）で進めたとき、床についた足がすべらないか・1秒に何歩か・歩幅・腕の振り
//  node dev/tests/gaittest.mjs [walk|run] [速さ m/秒]
import { poseFor, GAIT_CYC, BODY_K } from '../../public/chars.js';
import { boneXfs, ANKLE } from '../../public/skel.js';
import { Xf } from '../../public/gl.js';
import { WALK_SPEED, DASH_SPEED } from '../../public/shared.js';
const SOLE_Y = -0.405 + (ANKLE + 0.33);   // bodygen.mjs の DS = -(ANKLE + 0.33)

const which = process.argv[2] || 'all';
let bad = 0;
const ok = (c, m) => { console.log((c ? 'OK  ' : 'NG  ') + m); if (!c) bad++; };
function measure(a, v) {
  const C = GAIT_CYC[a], dt = 1 / 240, T = (C / v) * 2;   // 2周期ぶん
  const rows = [];
  for (let t = 0; t <= T; t += dt) {
    const gp = (t * v) / C, z = v * t;
    const P = poseFor(a, t, { clock: t, id: 'c1a2', gs: v, gp });
    const root = new Xf().t(0, 0, z).s(BODY_K).t(P.x || 0, P.y || 0, P.z || 0).t(0, P.pivot, 0).ry(P.spin || 0).rz(P.roll || 0).rx(P.pitch || 0).t(0, -P.pivot, 0);
    const xs = boneXfs(root, P);
    const ank = (i) => { const m = xs[i].m; return [m[12] + m[4] * ANKLE, m[13] + m[5] * ANKLE, m[14] + m[6] * ANKLE]; };   // 足首（すねの骨の座標の ANKLE）
    const hand = (i) => { const m = xs[i].m; return [m[12], m[13], m[14]]; };
    // 靴底のかかととつま先（足の骨の座標。bodygen.mjs の長靴の形）
    const sole = (i, zz) => { const m = xs[i].m, y = SOLE_Y; return [m[12] + m[4] * y + m[8] * zz, m[13] + m[5] * y + m[9] * zz, m[14] + m[6] * y + m[10] * zz]; };
    const pts = (i) => ({ heel: sole(i, -0.09), toe: sole(i, 0.2) });
    const pl = pts(11), pr = pts(12);
    rows.push({ t, z, L: ank(4), R: ank(6), hl: hand(16), hr: hand(17), hip: [xs[0].m[12], xs[0].m[13], xs[0].m[14]],
      fL: Math.min(pl.heel[1], pl.toe[1]), fR: Math.min(pr.heel[1], pr.toe[1]), sL: pl, sR: pr });
  }
  // 床についている靴底（かかと・つま先。床から1cm以内）が、ついている間に前後・左右へどれだけすべるか
  const floor = Math.min(...rows.map((r) => Math.min(r.fL, r.fR)));
  const slide = (k) => {
    let worst = 0;
    for (const part of ['heel', 'toe']) {
      let run = null;
      for (const r of rows) {
        const p = r[k][part];
        if (p[1] < floor + 0.01) { if (!run) run = { x0: p[0], z0: p[2], n: 0, max: 0 }; run.max = Math.max(run.max, Math.hypot(p[0] - run.x0, p[2] - run.z0)); run.n++; }
        else if (run) { if (run.n > 4) worst = Math.max(worst, run.max); run = null; }
      }
    }
    return worst;
  };
  // 腕の振り：手首の前後の幅（体に対して）
  const swing = Math.max(...rows.map((r) => r.hl[2] - r.hip[2])) - Math.min(...rows.map((r) => r.hl[2] - r.hip[2]));
  const bob = Math.max(...rows.map((r) => r.hip[1])) - Math.min(...rows.map((r) => r.hip[1]));
  // 両足とも床から浮いている高さ（歩きは、いつもどちらかの足が床についている）
  const lo = Math.min(...rows.map((r) => Math.min(r.fL, r.fR)));
  const float = Math.max(...rows.map((r) => Math.min(r.fL, r.fR) - lo));
  return { cad: (2 * v) / C * 60, step: C / 2, slide: Math.max(slide('sL'), slide('sR')), swing, bob, float };
}
for (const [a, v0] of [['walk', WALK_SPEED], ['run', DASH_SPEED]]) {
  if (which !== 'all' && which !== a) continue;
  const v = Number(process.argv[3]) || v0;
  const r = measure(a, v);
  console.log(`${a}: 速さ ${v}m/秒・1分に ${r.cad.toFixed(0)} 歩・歩幅 ${r.step.toFixed(2)}m・ついた足のすべり ${(r.slide * 100).toFixed(1)}cm・手の前後の振り ${(r.swing * 100).toFixed(0)}cm・腰の上下 ${(r.bob * 100).toFixed(1)}cm・両足が浮く高さ ${(r.float * 100).toFixed(1)}cm`);
  if (a === 'walk') {
    ok(r.cad >= 120 && r.cad <= 140, `歩き：早歩きの歩数（1分に120〜140歩） ${r.cad.toFixed(0)}`);
    ok(r.slide < 0.04, `歩き：ついた足がすべらない（4cm まで） ${(r.slide * 100).toFixed(1)}cm`);
    ok(r.float < 0.025, `歩き：いつもどちらかの足が床についている（両足が浮くのは2.5cm まで） ${(r.float * 100).toFixed(1)}cm`);
  } else ok(r.slide < 0.06, `走り：ついた足がすべらない（6cm まで） ${(r.slide * 100).toFixed(1)}cm`);
}
console.log(bad ? 'NG ' + bad : 'all ok');
process.exit(bad ? 1 : 0);
