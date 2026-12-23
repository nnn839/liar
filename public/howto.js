// 遊び方（ロビーの本・メニューから開く）：はじめての人向けに、試合の過ごし方の概要を絵つきで
//  絵は手描き風の SVG（viewBox 0 0 320 200）：紙の上に、揺れる線を二度描きし、色は版画のように少しずらして塗る

// ---- 色（紙・インク・くすんだ色） ----
const PAPER = '#f4ecda', INK = '#2e2622', SUIT = '#ec9a4f', SUIT_S = '#cf7a3c', TEAL = '#5f8fa0', TEAL_S = '#467385';
const CORAL = '#de5a45', GOLD = '#e7b53e', MINT = '#6fae86', GRAY = '#d9cfbb', VISOR = '#2b2a2e';
const FONT = `'Hiragino Maru Gothic ProN','Kosugi Maru','Zen Maru Gothic','BIZ UDPGothic','Hiragino Sans','Noto Sans JP',sans-serif`;

// ---- 手描きの線（決まった乱数で毎回同じ絵に） ----
let seed = 7;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
const J = (a) => (rnd() - 0.5) * 2 * a;
const f = (v) => v.toFixed(1);
// 点を通るなめらかな線（Catmull-Rom）
function smooth(pts, closed) {
  const n = pts.length, get = (i) => (closed ? pts[(i + n) % n] : pts[Math.max(0, Math.min(n - 1, i))]);
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const p0 = get(i - 1), p1 = get(i), p2 = get(i + 1), p3 = get(i + 2);
    d += ` C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + (closed ? 'Z' : '');
}
const jit = (pts, a) => pts.map(([x, y]) => [x + J(a), y + J(a)]);
// 形：塗り（少しずらす）＋ 揺れるインクの輪郭を二度描き（描き始めと終わりが少し重なる）
function shape(pts, o = {}) {
  const w = o.w ?? 1.6, a = o.wob ?? 0.9, out = [];
  if (o.fill) {
    const [dx, dy] = o.off ?? [1.6, 1.3];
    out.push(`<path d="${smooth(jit(pts, a * 0.6).map(([x, y]) => [x + dx, y + dy]), true)}" fill="${o.fill}"${o.op ? ` opacity="${o.op}"` : ''}/>`);
  }
  if (o.ink !== false) {
    const st = Math.floor(rnd() * pts.length), seq = pts.slice(st).concat(pts.slice(0, st));
    const open = seq.concat([seq[0], seq[1]]);
    out.push(`<path d="${smooth(jit(open, a), false)}" fill="none" stroke="${o.stroke || INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`);
    out.push(`<path d="${smooth(jit(seq.concat([seq[0]]), a * 1.3), false)}" fill="none" stroke="${o.stroke || INK}" stroke-width="${(w * 0.55).toFixed(2)}" opacity="0.55" stroke-linecap="round"/>`);
  }
  return out.join('');
}
const ell = (cx, cy, rx, ry, n = 14) => Array.from({ length: n }, (_, i) => { const t = (i / n) * Math.PI * 2; const k = 1 + J(0.035); return [cx + Math.cos(t) * rx * k, cy + Math.sin(t) * ry * k]; });
const rrect = (x, y, w, h, r) => {
  const pts = [], arc = (cx, cy, a0) => { for (let i = 0; i <= 3; i++) { const t = a0 + (i / 3) * (Math.PI / 2); pts.push([cx + Math.cos(t) * r, cy + Math.sin(t) * r]); } };
  arc(x + w - r, y + r, -Math.PI / 2); arc(x + w - r, y + h - r, 0); arc(x + r, y + h - r, Math.PI / 2); arc(x + r, y + r, Math.PI);
  return pts;
};
// 太さのある棒（腕・脚）：両端が丸い
const capsule = (x1, y1, x2, y2, r) => {
  const a = Math.atan2(y2 - y1, x2 - x1), pts = [];
  for (let i = 0; i <= 4; i++) { const t = a - Math.PI / 2 + (i / 4) * Math.PI; pts.push([x2 + Math.cos(t) * r, y2 + Math.sin(t) * r]); }
  for (let i = 0; i <= 4; i++) { const t = a + Math.PI / 2 + (i / 4) * Math.PI; pts.push([x1 + Math.cos(t) * r, y1 + Math.sin(t) * r]); }
  return pts;
};
// 揺れる1本線（矢印・飾り）
function line(pts, o = {}) {
  const w = o.w ?? 1.8, a = o.wob ?? 0.8;
  return `<path d="${smooth(jit(pts, a), false)}" fill="none" stroke="${o.stroke || INK}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${o.op ? ` opacity="${o.op}"` : ''}/>`;
}
// 手書きの文字（少し傾ける）
const T = (x, y, txt, size = 12, fill = INK, w = 700, anchor = 'middle', rot = J(2.5)) =>
  `<text x="${x}" y="${y}" font-size="${size}" font-weight="${w}" fill="${fill}" text-anchor="${anchor}" transform="rotate(${rot.toFixed(1)} ${x} ${y})" font-family="${FONT}">${txt}</text>`;
// 波線のアンダーライン
const squiggle = (x1, x2, y, col = CORAL) => { const pts = []; for (let x = x1; x <= x2; x += 6) pts.push([x, y + ((x - x1) / 6) % 2 * 2.4 - 1.2]); return line(pts, { stroke: col, w: 1.6, wob: 0.4 }); };
// キラキラ（✦）
const sparkle = (x, y, r = 5, col = GOLD) => line([[x, y - r], [x, y + r]], { stroke: col, w: 1.6, wob: 0.3 }) + line([[x - r, y], [x + r, y]], { stroke: col, w: 1.6, wob: 0.3 });
// 影（地面の楕円をうすく）
const shadow = (x, y, rx) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${(rx * 0.22).toFixed(1)}" fill="${INK}" opacity="0.12"/>`;

// ---- 防護服の人（x, y＝足もと。s＝大きさ。pose：stand / salute / up / walk / sit / gun） ----
function suit(x, y, s = 1, o = {}) {
  const C = o.color || SUIT, P = (px, py) => [x + px * s, y + py * s];
  const g = [shadow(x, y + 1, 15 * s)];
  const limb = (a, b, r = 3.6) => shape(capsule(...P(...a), ...P(...b), r * s), { fill: C, w: 1.3 * Math.max(0.8, s) });
  const glove = (p) => shape(ell(...P(...p), 3.6 * s, 3.4 * s, 9), { fill: VISOR, w: 1.1 });
  const pose = o.pose || 'stand', by = pose === 'sit' ? -14 : 0;
  // 脚とブーツ
  if (pose === 'sit') {
    g.push(limb([-5, -18], [8, -18], 4.2), limb([8, -18], [9, -4], 4.2), limb([5, -18], [14, -17], 4.2));
    g.push(shape(ell(...P(11, -2), 6 * s, 2.8 * s, 9), { fill: VISOR, w: 1.1 }));
  } else {
    const sp = pose === 'walk' ? [[-4, -20, -9, -3], [4, -20, 7, -3]] : [[-4, -20, -5, -3], [4, -20, 5, -3]];
    for (const [a, b, c, d] of sp) { g.push(limb([a, b], [c, d], 4.2)); g.push(shape(ell(...P(c + (c > 0 ? 1 : -1), -1.5), 5.6 * s, 2.6 * s, 9), { fill: VISOR, w: 1.1 })); }
  }
  // 腕（体の後ろ）
  const arms = {
    stand: [[[-11, -38], [-14, -27], [-14, -17]], [[11, -38], [14, -27], [14, -17]]],
    salute: [[[-11, -38], [-14, -27], [-14, -17]], [[11, -38], [21, -47], [9, -58]]],
    up: [[[-11, -40], [-18, -52], [-17, -64]], [[11, -40], [18, -52], [17, -64]]],
    walk: [[[-11, -38], [-17, -29], [-19, -20]], [[11, -38], [8, -27], [12, -18]]],
    gun: [[[-11, -38], [-1, -32], [10, -34]], [[11, -38], [18, -33], [26, -34]]],
    sit: [[[-11, -52], [-14, -42], [-6, -36]], [[11, -52], [14, -42], [6, -36]]],
  }[pose];
  // 体
  g.push(shape(rrect(...P(-12, -44 + by), 24 * s, 28 * s, 9 * s), { fill: C, w: 1.5 }));
  g.push(line([P(-7, -36 + by), P(7, -36.5 + by)], { stroke: o.shade || SUIT_S, w: 2.2 * s, wob: 0.3 }));   // 胸のベルト
  for (const [a, b, c] of arms) g.push(limb(a, b, 3.4), limb(b, c, 3.4));
  if (pose === 'gun') g.push(shape(rrect(...P(8, -38), 24 * s, 5 * s, 1.5 * s), { fill: VISOR, w: 1.1 }));
  for (const [, , c] of arms) g.push(glove(c));
  // フードとバイザー
  g.push(shape(ell(...P(0, -54 + by), 12.5 * s, 13.5 * s, 16), { fill: C, w: 1.6 }));
  g.push(shape(ell(...P(0, -53 + by), 7.6 * s, 9 * s, 12), { fill: VISOR, w: 1.2, off: [0.8, 0.8] }));
  g.push(line([P(-4, -58 + by), P(-2.5, -60.5 + by)], { stroke: '#fff', w: 1.8 * s, wob: 0.2, op: 0.85 }));
  if (pose === 'salute') g.push(glove(arms[1][2]));   // 敬礼の手はフードの上に
  let out = g.join('');
  if (o.glow) out = `<g filter="url(#hwGlow)">${out}</g>`;
  return out;
}

// ---- 紙のページ ----
let uid = 0;
const page = (inner) => {
  const id = 'hw' + (uid++);
  seed = 11 + uid * 97;
  return `<svg viewBox="0 0 320 200" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <filter id="${id}p" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="${uid}" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0.35  0 0 0 0 0.28  0 0 0 0 0.2  0 0 0 0.09 0"/><feComposite in2="SourceGraphic" operator="in"/><feBlend in="SourceGraphic" mode="multiply"/></filter>
    <filter id="hwGlow" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur in="SourceAlpha" stdDeviation="3.2" result="b"/><feFlood flood-color="#ffd23f" flood-opacity="0.9"/><feComposite in2="b" operator="in" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="320" height="200" rx="6" fill="${PAPER}" filter="url(#${id}p)"/>
  <path d="M0 168 Q80 164 160 167 T320 166" stroke="${GRAY}" stroke-width="1.4" fill="none"/>
  <rect x="-8" y="6" width="54" height="15" fill="#e6b4a2" opacity="0.75" transform="rotate(-24 20 14)"/>
  <rect x="276" y="4" width="54" height="15" fill="#a8cbc4" opacity="0.75" transform="rotate(21 302 12)"/>
  ${inner}</svg>`;
};

// 1. どんなゲーム？
const P1 = page(`
  ${suit(42, 162, 1.0)}${suit(88, 158, 0.92)}${suit(136, 163, 1.02)}${suit(182, 158, 0.92)}
  ${shape(ell(136, 84, 10, 10, 12), { fill: CORAL, w: 1.4 })}${T(136, 89, '!', 14, '#fff', 900, 'middle', 0)}
  ${line([[128, 96], [133, 100]], { w: 1.3 })}
  ${T(112, 188, 'この中に保菌者が…', 12, INK, 800)}${squiggle(62, 162, 193)}
  ${suit(270, 165, 1.08, { color: TEAL, shade: TEAL_S, pose: 'gun' })}
  ${shape(ell(258, 70, 15, 7.5, 12), { fill: '#fff', w: 1.4 })}${shape(ell(258, 70, 4.5, 4.5, 8), { fill: INK, w: 1 })}
  ${line([[243, 60], [247, 64]], { w: 1.2 })}${line([[258, 56], [258, 61]], { w: 1.2 })}${line([[273, 60], [269, 64]], { w: 1.2 })}
  ${T(272, 188, '監視員', 12, TEAL_S, 900)}
`);
// 2. 試合の流れ
const card = (x, n, label, icon, rot) => `<g transform="rotate(${rot} ${x + 31} 92)">
  ${shape(rrect(x, 52, 62, 82, 8), { fill: '#fffaf0', w: 1.6, off: [2.2, 2.2] })}
  ${shape(ell(x + 12, 63, 9, 9, 10), { fill: GOLD, w: 1.2 })}${T(x + 12, 67.5, n, 11, INK, 900, 'middle', 0)}
  ${icon}${T(x + 31, 124, label, 11, INK, 800, 'middle', 0)}</g>`;
const arrow = (x) => line([[x, 96], [x + 10, 92], [x + 16, 94]], { w: 1.8 }) + line([[x + 11, 88], [x + 16, 94], [x + 10, 99]], { w: 1.8 });
const P2 = page(`
  ${card(8, 1, '症状を選ぶ', `${shape(rrect(24, 74, 20, 28, 3), { fill: SUIT, w: 1.2 })}${shape(rrect(35, 71, 20, 28, 3), { fill: '#fff', w: 1.3 })}${T(45, 90, '?', 13, CORAL, 900, 'middle', 0)}`, -3)}
  ${arrow(71)}
  ${card(88, 2, 'カウント', `${T(119, 100, '3･2･1', 15, INK, 900, 'middle', 0)}`, 2)}
  ${arrow(151)}
  ${card(168, 3, '試合', `${shape(ell(199, 89, 15, 15, 14), { fill: '#fff', w: 1.5 })}${line([[199, 80], [199, 89], [206, 93]], { w: 2 })}`, -2)}
  ${arrow(231)}
  ${card(248, 4, '結果', `${shape([[267, 74], [291, 74], [289, 86], [279, 92], [269, 86]], { fill: GOLD, w: 1.4 })}${line([[279, 92], [279, 99]], { w: 2.4 })}${line([[271, 101], [287, 101]], { w: 2.4 })}`, 3)}
  ${T(160, 156, 'カウントダウン中は、まだ動けない', 12, INK, 800)}${squiggle(70, 250, 162, GOLD)}
  ${sparkle(26, 28)}${sparkle(300, 36, 4, CORAL)}
`);
// 3. ゲージが満タンで暴発
const gauge = (y, pct, col, label, lcol) => `${shape(rrect(20, y, 124, 15, 4), { fill: '#fffaf0', w: 1.5 })}
  ${shape(rrect(23, y + 3, Math.max(8, 118 * pct), 9, 3), { fill: col, w: 0.9, ink: false, off: [0.6, 0.4] })}
  ${Array.from({ length: Math.floor(118 * pct / 7) }, (_, i) => line([[27 + i * 7, y + 11], [31 + i * 7, y + 4]], { stroke: '#fff', w: 1, wob: 0.2, op: 0.5 })).join('')}
  ${T(154, y + 12, label, 12, lcol, 900, 'start')}`;
const star = (cx, cy, R, r, n = 10) => Array.from({ length: n * 2 }, (_, i) => { const t = (i / (n * 2)) * Math.PI * 2 - Math.PI / 2, rr = i % 2 ? r : R; return [cx + Math.cos(t) * rr * (1 + J(0.08)), cy + Math.sin(t) * rr * (1 + J(0.08))]; });
const P3 = page(`
  ${T(82, 32, 'だんだん溜まる…', 12, INK, 800)}
  ${gauge(42, 0.35, SUIT, '35%', INK)}
  ${gauge(68, 1, CORAL, '100%!', CORAL)}
  ${suit(238, 162, 1.12, { pose: 'up' })}
  ${shape(star(238, 40, 27, 15, 9), { fill: CORAL, w: 1.6 })}${T(238, 45, '暴発', 13, '#fff', 900, 'middle', -4)}
  ${sparkle(198, 70, 5)}${sparkle(280, 76, 5, CORAL)}
  ${line([[34, 102], [33, 140]], { stroke: MINT, w: 3 })}${line([[24, 130], [33, 142], [43, 129]], { stroke: MINT, w: 3 })}
  ${T(52, 124, '発散で減らす', 13, '#3f8a5c', 900, 'start')}
  ${T(52, 146, '走る・見られると2倍', 11, CORAL, 800, 'start')}${squiggle(52, 150, 151)}
`);
// 4. Hey! が聞こえたら敬礼
const P4 = page(`
  ${suit(48, 165, 1.08, { color: TEAL, shade: TEAL_S, pose: 'gun' })}
  ${shape([[72, 38], [150, 34], [158, 44], [156, 74], [148, 80], [100, 82], [86, 96], [88, 82], [76, 80], [68, 70], [68, 46]], { fill: '#fff', w: 1.8, off: [2.4, 2.4] })}
  ${T(113, 68, 'Hey!', 25, INK, 900, 'middle', -4)}
  ${suit(180, 165, 1.0, { pose: 'salute' })}${suit(228, 161, 0.94, { pose: 'salute' })}${suit(276, 165, 1.0, { pose: 'salute' })}
  ${shape(ell(291, 36, 19, 19, 14), { fill: '#fff8e4', w: 2, stroke: '#b88a1e' })}${T(291, 41, '敬礼', 12, '#9c7414', 900, 'middle', 0)}
  ${line([[268, 50], [258, 60]], { w: 1.4 })}
  ${T(228, 190, 'NPCは0.5秒で敬礼！', 12, INK, 800)}${squiggle(172, 286, 195, GOLD)}
`);
// 5. まぎれるコツ／監視員のとき
const P5 = page(`
  ${shape(rrect(10, 14, 146, 172, 8), { fill: '#fffaf0', w: 1.4, off: [2.4, 2.4] })}
  ${T(83, 33, 'NPCのまねをする', 12, INK, 900)}${squiggle(36, 130, 38)}
  ${suit(36, 136, 0.82, { pose: 'walk' })}
  ${shape(rrect(62, 112, 34, 6, 2), { fill: '#b98a5e', w: 1.2 })}${line([[66, 118], [66, 136]], { w: 2 })}${line([[92, 118], [92, 136]], { w: 2 })}
  ${suit(76, 138, 0.82, { pose: 'sit' })}
  ${shape(rrect(110, 72, 34, 66, 4), { fill: CORAL, w: 1.5 })}${shape(rrect(115, 78, 24, 28, 2), { fill: '#fff', w: 1.1 })}
  ${line([[118, 116], [136, 116]], { w: 1.4 })}${line([[118, 124], [136, 124]], { w: 1.4 })}
  ${suit(126, 180, 0.6, { glow: true })}${sparkle(108, 152, 4)}${sparkle(144, 150, 4)}
  ${T(108, 176, '仲間は光って見える', 10, INK, 800, 'end')}
  ${shape(rrect(166, 14, 146, 172, 8), { fill: '#e8f1ef', w: 1.4, off: [2.4, 2.4] })}
  ${T(239, 33, '監視員のとき', 12, TEAL_S, 900)}${squiggle(196, 282, 38, TEAL)}
  ${shape(ell(239, 94, 32, 32, 18), { w: 2 })}
  ${line([[239, 52], [239, 76]], { w: 2 })}${line([[239, 112], [239, 136]], { w: 2 })}${line([[197, 94], [221, 94]], { w: 2 })}${line([[257, 94], [281, 94]], { w: 2 })}
  ${shape(ell(239, 94, 4, 4, 8), { fill: CORAL, w: 1 })}
  ${[0, 1, 2].map((i) => shape(rrect(213 + i * 18, 146, 10, 22, 4), { fill: GOLD, w: 1.2 })).join('')}
  ${T(239, 182, '弾は3発（回復する）', 10, INK, 800)}
`);

export const HOWTO = [
  {
    title: 'どんなゲーム？',
    lines: [
      '<b>保菌者</b>は防護服を着て、同じ服のNPCにまぎれます。',
      '症状をかくして、<b>時間切れまで捕まらなければ勝ち</b>。',
      '<b>監視員</b>は怪しい人を見つけて撃ちます。',
    ],
    svg: P1,
  },
  {
    title: '試合の流れ',
    lines: [
      '① 症状を1つ選ぶ',
      '② カウントダウン（まだ動けない）',
      '③ 試合（3〜5分）　④ 結果（<b>ポイント</b>がもらえる）',
      '<b>マップ</b>は3つ（施設・LIAR HOME・草原）。ロビーのPCで選べます。',
      'ポイントはロビーの<b>SHOP</b>で、称号や帽子・監視員の装備に使えます。',
    ],
    svg: P2,
  },
  {
    title: 'ゲージが満タンで「暴発」',
    lines: [
      '症状ゲージは時間とともに溜まり、<b>100%で暴発</b>（とても目立つ）。',
      '見られていないすきに<b>「発散」</b>で減らそう。やり方は症状ごとに違います。',
      '走る・監視員の近くだと2倍で溜まる。ピンチは<b>「我慢」</b>。',
      'ダッシュは<b>10秒まで</b>（ゲージの下の細い線がスタミナ）。',
    ],
    svg: P3,
  },
  {
    title: '「Hey!」が聞こえたら敬礼',
    lines: [
      '監視員の点呼<b>「Hey!」</b>に、NPCはすぐ敬礼します。',
      '<b>金色の敬礼ボタン</b>（PCは F）ですぐ敬礼。遅れたり、しなかったりすると怪しまれます。',
    ],
    svg: P4,
  },
  {
    title: 'まぎれるコツ',
    lines: [
      'NPCは歩く・立ち止まる・座る・自販機で飲む。<b>同じようにふるまおう</b>。',
      '仲間の保菌者は白く光って見え、頭の上に名前も出ます。キックは保菌者と NPC に当たる（監視員には当たらない。NPC を蹴ると目立つ）。<b>ジャンプ中にキックで飛び蹴り</b>（そのあと丸まって目立つ）。',
      '監視員はいつも走る速さ。弾は3発・約23秒で1発回復（ロビーのPCで変えられる）。NPCを撃つとむだ撃ちに。',
    ],
    svg: P5,
  },
];
