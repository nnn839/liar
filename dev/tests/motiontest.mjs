// 人の動き（モーションキャプチャ）：全部の動きが読めて、どのポーズも数がこわれていないか、
// 終わりがまっすぐ立った形になるか（キックで吹っ飛ぶ・飛び蹴り・自販機）を確かめる
import { poseFor, motionDur, motionPose, setMotionCubic } from '../../public/chars.js';
import { MOTIONS } from '../../public/motions.js';
import { SYMPTOM_KEYS } from '../../public/shared.js';

let bad = 0;
const fail = (m) => { console.log('NG', m); bad++; };
const NEED = ['walk', 'run', 'idle', 'dance', 'kick', 'fall_back', 'getup_back', 'getup_face', 'jump_st', 'jump_run', 'sit', 'pickup', 'sip',
  'stumble', 'attention', 'moonwalk', 'crawl', 'dance_twist', 'dance_chicken', 'dance_cabbage', 'angry', 'bd_top', 'bd_floor', 'bd_power', 'bd_seq', 'squat', 'stretch'];
for (const n of NEED) if (!MOTIONS[n] || !(motionDur(n) > 0)) fail('動きがない: ' + n);
for (const n of Object.keys(MOTIONS)) if (n.startsWith('_')) fail('試しの動きが残っている: ' + n);

const ok = (P) => ['y', 'lean', 'pitch', 'spin', 'roll', 'twist', 'side'].every((k) => Number.isFinite(P[k] || 0)) &&
  [P.ll, P.rl, P.la, P.ra, P.head].every((a) => a && a.every((v) => Number.isFinite(v)));
const anims = ['idle', 'look', 'walk', 'run', 'jump', 'land', 'sit', 'standup', 'salute', 'drink', 'kick', 'flykick', 'ragdoll', 'down', 'flinch', 'stumble'];
for (const k of ['rel', 'relS', 'relX', 'burst']) for (const s of SYMPTOM_KEYS) anims.push(k + ':' + s);
let n = 0;
for (const a of anims) for (let t = 0; t <= 8; t += 0.13) for (const gs of [0, 1, 2.5, 5]) for (const type of ['y', 'r']) {
  const P = poseFor(a, t, { clock: t, id: 'c1a2', gs, gp: t * gs / 1.6, type });
  n++;
  if (!ok(P)) { fail(`${a} t=${t.toFixed(2)} gs=${gs} ${type}`); break; }
}
// 終わりはまっすぐ立った形（腰の高さ・体の傾きが小さい）
const stand = (a, t) => { const P = poseFor(a, t, { clock: t, id: 'c1' }); return Math.abs(P.y) < 0.06 && Math.abs(P.pitch) < 0.12 && Math.abs(P.lean) < 0.15 && Math.abs(P.spin) < 0.2; };
if (!stand('flykick', 2.6)) fail('飛び蹴りの終わりが立っていない');
if (!stand('ragdoll', 2.6)) fail('吹っ飛んだあとの終わりが立っていない');
// 撃たれた保菌者は、あおむけのまま
{ const P = poseFor('down', 5, { clock: 5, id: 'c1' }); if (!(P.pitch < -1.3 && P.y < -0.4)) fail('撃たれたあと寝ていない'); }
// 自販機：缶はかがんで取ってから持つ
if (poseFor('drink', 0.5, {}).can) fail('ボタンを押している間に缶を持っている');
if (!poseFor('drink', 2.5, {}).can) fail('飲んでいる間に缶を持っていない');
// スローモーションの間の曲線（setMotionCubic）：こまの所は直線と同じ値・こまの間はこわれない・直線より角がない（なめらか）
{
  const flat = (P) => [P.y, P.pitch, P.lean, P.twist, ...(P.ll || []), ...(P.rl || []), ...(P.la || []), ...(P.ra || []), ...(P.head || [])];
  for (const name of ['walk', 'run', 'fall_back', 'idle']) {
    const fps = MOTIONS[name].fps || 30, dur = motionDur(name);
    for (const f of [3, 7, 12]) {
      const t = f / fps;
      if (t >= dur) continue;
      const A = {}, B = {};
      setMotionCubic(false); motionPose(A, name, t);
      setMotionCubic(true); motionPose(B, name, t);
      const a = flat(A), c = flat(B);
      if (a.some((v, i) => Math.abs(v - c[i]) > 1e-6)) { fail(`曲線にすると、こまの所の値が変わる ${name} ${f}`); break; }
    }
    // 角（速さの急な変わり方）：こまをまたぐ所の前後の速さの差
    const kink = (cub) => {
      setMotionCubic(cub);
      let worst = 0;
      for (let f = 2; f < Math.min(40, dur * fps - 2); f++) {
        const at = (t) => { const P = {}; motionPose(P, name, t); return flat(P); };
        const h = 0.002 / fps, t = f / fps, p0 = at(t - h), p1 = at(t), p2 = at(t + h);
        for (let i = 0; i < p1.length; i++) if ([p0[i], p1[i], p2[i]].every(Number.isFinite)) worst = Math.max(worst, Math.abs((p2[i] - p1[i]) - (p1[i] - p0[i])) / h);
      }
      return worst;
    };
    const kl = kink(false), kc = kink(true);
    if (!(kc < kl * 0.2)) fail(`曲線にしても、こまの所の角が減らない ${name} ${kc.toFixed(4)} / ${kl.toFixed(4)}`);
  }
  setMotionCubic(false);
}
console.log('poses', n, bad ? 'NG ' + bad : 'all ok');
process.exit(bad ? 1 : 0);
