// ボタンの絵（白いシルエット）。どれも 48×48 の枠に、線と塗りで描く
const S = (body) => `<svg viewBox="0 0 48 48" aria-hidden="true">${body}</svg>`;
// 棒人間の部品
const head = (x, y, r = 4.2) => `<circle cx="${x}" cy="${y}" r="${r}" fill="currentColor"/>`;
const ln = (d, w = 3.6) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d) => `<path d="${d}" fill="currentColor"/>`;

export const ICONS = {
  // 段階：右へ高くなる3本の棒と、回る矢印
  lvl: S(`<rect x="8" y="30" width="7" height="10" rx="1.5" fill="currentColor"/><rect x="19" y="22" width="7" height="18" rx="1.5" fill="currentColor"/><rect x="30" y="13" width="7" height="27" rx="1.5" fill="currentColor"/>` + ln('M9 18 C11 10 20 7 26 9', 2.4) + fill('M27 4 L30 11 L22 11 Z')),
  // ジャンプ：両手を上げて跳ぶ人と、上向きの矢印
  jump: S(head(24, 12) + ln('M24 17 L24 29 M24 20 L16 13 M24 20 L32 13 M24 29 L18 36 L20 40 M24 29 L30 36 L28 40') + ln('M10 44 L38 44', 2.4)),
  // ダッシュ：前かがみで走る人と、後ろの風の線
  dash: S(head(30, 10) + ln('M28 15 L23 27 M27 18 L35 22 L38 19 M27 18 L19 21 L16 26 M23 27 L31 32 L29 40 M23 27 L17 34 L10 33') + ln('M4 18 L12 18 M2 25 L10 25 M5 32 L11 32', 2.4)),
  // キック：片足を前へ蹴り出す人
  kick: S(head(16, 10) + ln('M17 15 L19 27 M18 19 L10 24 M18 19 L26 17 M19 27 L16 38 L18 43 M19 27 L31 25 L41 21') + fill('M40 16 L46 20 L40 24 Z')),
  // 行動：指でさわる手
  act: S(fill('M19 8 a3 3 0 0 1 6 0 v13 l1-1 a3 3 0 0 1 5 2 l1-1 a3 3 0 0 1 5 2 l1-.6 a3 3 0 0 1 4.5 2.6 V33 c0 6-4 11-11 11 h-3 c-4 0-7-2-9-5 l-7-10 a3 3 0 0 1 4.6-3.8 L19 29 Z') + ln('M10 9 a10 10 0 0 1 4 -5 M34 9 a10 10 0 0 0 -4 -5', 2.2)),
  // 敬礼：右手を額に当てる上半身
  salute: S(head(24, 15, 6) + fill('M12 44 C12 31 17 26 24 26 C31 26 36 31 36 44 Z') + ln('M33 30 L39 21 L29 10', 3.6)),
  // 我慢：歯を食いしばる顔
  endure: S(`<circle cx="24" cy="24" r="17" fill="none" stroke="currentColor" stroke-width="3.2"/>` + ln('M15 17 L21 20 M33 17 L27 20', 2.8) + `<rect x="14.5" y="27" width="19" height="7" rx="2" fill="currentColor"/>` + ln('M19 27 L19 34 M24 27 L24 34 M29 27 L29 34', 1.6).replace('currentColor', '#000') + ln('M7 10 L11 13 M41 10 L37 13', 2.2)),
  // 射撃：照準
  shoot: S(`<circle cx="24" cy="24" r="14" fill="none" stroke="currentColor" stroke-width="3.2"/>` + ln('M24 4 L24 14 M24 34 L24 44 M4 24 L14 24 M34 24 L44 24', 3.2) + `<circle cx="24" cy="24" r="3" fill="currentColor"/>`),
  // 点呼：メガホン
  roll: S(fill('M8 19 h7 l17 -9 v28 l-17 -9 h-7 a2 2 0 0 1 -2 -2 v-6 a2 2 0 0 1 2 -2 Z') + fill('M13 30 h6 l2 9 a2 2 0 0 1 -2 2 h-2 a2 2 0 0 1 -2 -1.6 Z') + ln('M37 18 a8 8 0 0 1 0 12 M40 13 a14 14 0 0 1 0 22', 2.4)),
  // 長押し発散（症状ごと）
  dance: S(head(22, 9) + ln('M22 14 L24 26 M23 17 L14 10 M23 17 L32 21 M24 26 L18 34 L22 42 M24 26 L32 32 L36 40') + fill('M36 4 v10 a3 3 0 1 1 -2 -2.8 V6 l7 -2 v3 Z')),
  fart: S(fill('M13 33 a7 7 0 0 1 2 -13.6 a9 9 0 0 1 17 -2 a7 7 0 0 1 4.4 13 a6 6 0 0 1 -6.4 5.6 h-13 a6 6 0 0 1 -4 -3 Z') + ln('M8 42 q4 -3 8 0 t8 0 t8 0 t8 0', 2.4)),
  moonwalk: S(head(28, 9) + ln('M27 14 L25 27 M26 17 L33 22 M26 17 L19 20 M25 27 L31 35 L37 37 M25 27 L20 36 L14 39') + ln('M6 30 L14 30 M8 24 L14 24', 2.4) + fill('M3 27 L9 23 L9 31 Z')),
  bigbutt: S(fill('M24 10 c-9 0 -16 7 -16 16 c0 9 6 14 13 14 c1.4 0 2.4 -1 3 -2 c.6 1 1.6 2 3 2 c7 0 13 -5 13 -14 c0 -9 -7 -16 -16 -16 Z') + ln('M24 22 L24 37', 2).replace('currentColor', '#000') + ln('M6 14 L3 11 M42 14 L45 11 M5 22 L1 22 M43 22 L47 22', 2.2)),
  drunk: S(fill('M19 6 h8 v8 l4 5 v22 a3 3 0 0 1 -3 3 h-10 a3 3 0 0 1 -3 -3 v-22 l4 -5 Z') + `<circle cx="36" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2.2"/><circle cx="40" cy="21" r="2" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="34" cy="4" r="1.8" fill="currentColor"/>`),
  beatbox: S(fill('M17 6 h10 a5 5 0 0 1 5 5 v10 a5 5 0 0 1 -5 5 h-10 a5 5 0 0 1 -5 -5 v-10 a5 5 0 0 1 5 -5 Z') + ln('M8 18 a14 14 0 0 0 28 0 M22 32 L22 40 M15 42 L29 42', 3) + ln('M38 9 a8 8 0 0 1 0 12 M42 5 a14 14 0 0 1 0 20', 2.2)),
  breakdance: S(head(24, 38) + ln('M24 33 L24 21 M24 31 L17 39 L14 44 M24 31 L31 39 L34 44 M24 21 L14 9 M24 21 L36 13 L42 6') + ln('M6 44 L42 44', 2.2)),
  curse: S(fill('M7 8 h34 a4 4 0 0 1 4 4 v18 a4 4 0 0 1 -4 4 h-20 l-9 8 v-8 h-5 a4 4 0 0 1 -4 -4 v-18 a4 4 0 0 1 4 -4 Z') + `<text x="24" y="27" font-size="15" font-weight="900" text-anchor="middle" fill="#000" font-family="sans-serif">#$!</text>`),
  sneeze: S(`<circle cx="18" cy="22" r="12" fill="currentColor"/>` + ln('M13 20 L16 21 M21 20 L23 19', 2).replace(/currentColor/g, '#000') + `<circle cx="34" cy="16" r="2.4" fill="currentColor"/><circle cx="40" cy="22" r="2" fill="currentColor"/><circle cx="35" cy="27" r="2.6" fill="currentColor"/><circle cx="43" cy="30" r="1.8" fill="currentColor"/><circle cx="38" cy="34" r="1.6" fill="currentColor"/>`),
  clap: S(`<g transform="rotate(-24 18 40)"><rect x="12" y="14" width="11" height="26" rx="5.5" fill="currentColor"/><rect x="9" y="27" width="6" height="11" rx="3" fill="currentColor" transform="rotate(-25 12 33)"/></g>`
    + `<g transform="rotate(24 30 40)"><rect x="25" y="14" width="11" height="26" rx="5.5" fill="currentColor"/><rect x="33" y="27" width="6" height="11" rx="3" fill="currentColor" transform="rotate(25 36 33)"/></g>`
    + ln('M24 3 L24 9 M14 6 L17 11 M34 6 L31 11', 2.6)),
  bulb: S(fill('M24 5 a12 12 0 0 1 7 21.7 V31 h-14 v-4.3 A12 12 0 0 1 24 5 Z') + fill('M17 33 h14 v3 h-14 Z M18.5 38 h11 a2 2 0 0 1 -2 3 h-7 a2 2 0 0 1 -2 -3 Z') + ln('M3 17 L8 18 M45 17 L40 18 M7 5 L11 9 M41 5 L37 9', 2.2)),

  // ---- 段階ボタン：いま選んでいる緩和行動の絵 ----
  // ビートボックス 小さく：両手を口にあてて、小さな音
  lv_beatbox_0: S(head(20, 11) + ln('M20 16 L20 30 M20 19 L13 24 L17 13 M20 19 L27 24 L23 13 M20 30 L15 42 M20 30 L25 42') + ln('M30 9 a5 5 0 0 1 0 7', 2.2)),
  // ビートボックス 大きく：深くかがんで、片手は口・片手はふり上げ、大きな音
  lv_beatbox_1: S(head(17, 15) + ln('M19 20 L26 30 M21 22 L14 22 L16 16 M22 24 L30 18 L33 9 M26 30 L19 42 M26 30 L33 42') + ln('M8 10 a6 6 0 0 0 0 10 M4 6 a11 11 0 0 0 0 18', 2.2) + fill('M38 18 v9 a2.6 2.6 0 1 1 -1.8 -2.5 V20 l6 -2 v2.4 Z')),
  // ブレイクダンス ステップ：立ったまま足を交差させる
  lv_breakdance_0: S(head(24, 8) + ln('M24 13 L24 27 M24 17 L14 22 M24 17 L34 14 M24 27 L17 34 L23 43 M24 27 L31 34 L27 43') + ln('M8 45 L40 45', 2.2)),
  // ブレイクダンス 床技：片手を床について、足を回す
  lv_breakdance_1: S(head(13, 22) + ln('M16 25 L26 31 M18 27 L11 38 M26 31 L36 27 L43 32 M26 31 L31 39 L39 41') + ln('M5 44 L43 44', 2.2) + ln('M34 18 a10 10 0 0 1 10 6', 2.2)),
  // ブレイクダンス 大技：さかだちで回る
  lv_breakdance_2: S(head(24, 38) + ln('M24 33 L24 21 M24 31 L17 39 L14 44 M24 31 L31 39 L34 44 M24 21 L14 11 M24 21 L34 11') + ln('M6 9 a20 8 0 0 1 36 0', 2.4) + fill('M42 9 L36 5 L37 12 Z')),
  // 口悪 片手：片手を上げてどなる
  lv_curse_0: S(head(20, 13) + ln('M20 18 L20 32 M20 21 L30 14 L32 5 M20 21 L13 28 M20 32 L15 43 M20 32 L25 43') + ln('M8 8 L12 11 M6 15 L11 15', 2.2)),
  // 口悪 両手：両手を上げてどなる
  lv_curse_1: S(head(24, 14) + ln('M24 19 L24 33 M24 22 L14 14 L12 5 M24 22 L34 14 L36 5 M24 33 L19 44 M24 33 L29 44') + ln('M4 12 L8 15 M44 12 L40 15 M3 20 L8 20 M45 20 L40 20', 2.2)),
};
