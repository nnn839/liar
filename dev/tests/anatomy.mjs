// 人の体のつくりで、関節がありえない向き・角度になっていないかを調べる
//  ひじ・ひざの逆まがり、股関節・肩・手首・足首・首・背骨の曲がりすぎ、左右の腕・脚のちがいすぎ（立つ・歩く・走る）
import { poseFor, GAIT_CYC } from '../../public/chars.js';
import { WALK_SPEED, DASH_SPEED } from '../../public/shared.js';
import { SYMPTOM_KEYS } from '../../public/shared.js';

// [下限, 上限]（ラジアン。chars.js の P の値）
const LIM = {
  'll0': [-0.6, 2.5], 'll1': [-0.35, 1.3], 'll2': [0, 2.65], 'll3': [-0.6, 0.6],
  'la0': [-1.3, 3.2], 'la1': [-0.7, 3.1], 'la2': [0, 2.7], 'la3': [-1.6, 1.6],
  'lh0': [-1.2, 1.2], 'lh1': [-0.6, 0.5], 'lh2': [-0.4, 3.0],
  'lf0': [-0.7, 1.0], 'lf1': [-0.4, 0.4],
  'head0': [-1.4, 1.4], 'head1': [-0.9, 0.9], 'head2': [-0.6, 0.6],
  'lean': [-0.7, 1.9], 'side': [-0.6, 0.6], 'twist': [-0.8, 0.8],
  'chest0': [-0.6, 0.6], 'chest1': [-0.5, 0.5], 'chest2': [-0.5, 0.7],
};
const get = (P, k) => {
  const m = k.match(/^([a-z]+)(\d)$/);
  if (!m) return P[k];
  const a = P[m[1]]; return a ? a[+m[2]] : undefined;
};
const anims = ['idle', 'look', 'walk', 'run', 'jump', 'land', 'sit', 'standup', 'salute', 'drink', 'kick', 'flykick', 'ragdoll', 'down', 'flinch', 'stumble'];
for (const k of ['rel', 'relS', 'relX', 'burst']) for (const s of SYMPTOM_KEYS) anims.push(k + ':' + s);
// ふつうの動き（立つ・歩く・走る・座る・見回す）は全部の範囲を調べる。症状や倒れる動きなどは、ひじ・ひざの逆まがりと
//  足首・首の曲がりすぎだけ（ブレイクダンス・深くしゃがむ・敬礼の腕のように、わざと大きく動かす所があるため）
const STRICT = ['idle', 'look', 'walk', 'run', 'sit'];
const LOOSE = { 'll2': [0, 2.72], 'la2': [0, 2.72], 'lf0': [-0.86, 1.0], 'head1': [-1.0, 1.0] };
const report = {};
for (const a of anims) for (let t = 0; t <= 8; t += 0.05) for (const type of ['y', 'r']) {
  const lim = STRICT.includes(a) ? LIM : a.endsWith('breakdance') ? { 'll2': [0, 2.72], 'la2': [0, 2.72] } : LOOSE;
  if (type === 'r' && !['idle', 'walk', 'run', 'jump', 'look'].includes(a)) continue;
  const gs = a === 'run' ? DASH_SPEED : a === 'walk' ? WALK_SPEED : 0;
  const P = poseFor(a, t, { clock: t, id: 'c1a2', gs, gp: t * gs / (a === 'run' ? GAIT_CYC.run : GAIT_CYC.walk), type });
  for (const [k, [lo, hi]] of Object.entries(lim)) {
    for (const side of k.startsWith('l') && /^l[ahlf]\d$/.test(k) ? ['l', 'r'] : ['']) {
      const kk = side ? side + k.slice(1) : k;
      const v = get(P, kk);
      if (v === undefined || v === null || Number.isNaN(v)) continue;
      if (v < lo - 0.02 || v > hi + 0.02) {
        const key = `${a}${type === 'r' ? '(監視員)' : ''} ${kk}`;
        const r = report[key] || (report[key] = { n: 0, min: Infinity, max: -Infinity, t: t });
        r.n++; r.min = Math.min(r.min, v); r.max = Math.max(r.max, v);
      }
    }
  }
}
// 左右のちがい（立つ・歩く・走るの平均で、腕の開き・ひじ・手のひらの向きが左右でちがいすぎないか）
const asym = [];
for (const a of ['idle', 'walk', 'run']) {
  const sum = { la1: 0, ra1: 0, la2: 0, ra2: 0, lh2: 0, rh2: 0, la0: 0, ra0: 0, ll1: 0, rl1: 0 }; let n = 0;
  for (let t = 0; t < 4; t += 0.02) {
    const gs = a === 'run' ? DASH_SPEED : a === 'walk' ? WALK_SPEED : 0;
    const P = poseFor(a, t, { clock: t, id: 'c1a2', gs, gp: t * gs / (a === 'run' ? GAIT_CYC.run : GAIT_CYC.walk) });
    for (const k of Object.keys(sum)) sum[k] += get(P, k) || 0; n++;
  }
  for (const [l, r] of [['la1', 'ra1'], ['la2', 'ra2'], ['lh2', 'rh2'], ['la0', 'ra0'], ['ll1', 'rl1']]) {
    const d = (sum[l] - sum[r]) / n;
    if (Math.abs(d) > 0.12) asym.push(`${a} ${l}/${r} 平均の差 ${d.toFixed(2)}（左 ${(sum[l] / n).toFixed(2)}・右 ${(sum[r] / n).toFixed(2)}）`);
  }
}
const keys = Object.keys(report).sort();
for (const k of keys) { const r = report[k]; console.log('範囲外', k, `${r.n}回 最小 ${r.min.toFixed(2)} 最大 ${r.max.toFixed(2)}`); }
for (const s of asym) console.log('左右差', s);
console.log(keys.length || asym.length ? `NG 範囲外 ${keys.length}・左右差 ${asym.length}` : 'all ok');
process.exit(keys.length || asym.length ? 1 : 0);
