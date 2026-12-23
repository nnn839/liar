// 効果音
// sounds/ に音声ファイル（ElevenLabs などで作った mp3）があればそれを使い、
// なければ Web Audio の合成音で鳴らす。ファイルの一覧は sounds/list.json。
import { segmentBlocked } from './shared.js';

let ctx = null, master = null, sfxBus = null, ambBus = null, noiseBuf = null, roomVerb = null;
let listener = { x: 0, z: 0 };
const SAMPLES = {};          // 'fart_small' -> [AudioBuffer, ...]
let samplesLoading = false;

// iPhone：マナーモード（消音スイッチ）でも鳴るように「再生用の音」として扱ってもらう
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let silentEl = null;
function playbackSession() {
  try { if (navigator.audioSession) { navigator.audioSession.type = 'playback'; return; } } catch { /* */ }
  // 古いiOS向け：無音の<audio>を流しておくと、消音スイッチの影響を受けなくなる
  if (!IOS || silentEl) return;
  try {
    const n = 2205, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer);
    const s = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
    s(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, 22050, true); v.setUint32(28, 44100, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, n * 2, true);
    silentEl = document.createElement('audio');
    silentEl.src = URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
    silentEl.loop = true; silentEl.setAttribute('playsinline', ''); silentEl.setAttribute('x-webkit-airplay', 'deny');
    silentEl.disableRemotePlayback = true; silentEl.preload = 'auto';
  } catch { silentEl = null; }
}
function wake() {
  if (silentEl && silentEl.paused) { const p = silentEl.play(); if (p && p.catch) p.catch(() => {}); }
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
}
// スマホでは指を「離した」ときしか音を出す許可が出ないので、
// 画面のどこを触っても（離したときに）音を起こす。電話や裏に回ったあとも戻せるよう、ずっと見張る
let unlockHooked = false;
function hookUnlock() {
  if (unlockHooked) return;
  unlockHooked = true;
  const go = () => { if (ctx) wake(); else initAudio(); };
  for (const ev of ['touchend', 'pointerup', 'click', 'keydown']) window.addEventListener(ev, go, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx) wake(); });
}
if (typeof window !== 'undefined') hookUnlock();

export function initAudio() {
  if (ctx) { wake(); return; }
  try {
    playbackSession();
    const AC = window.AudioContext || window.webkitAudioContext;
    ctx = new AC();
    wake();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85; master.connect(ctx.destination);
    sfxBus = ctx.createGain(); sfxBus.connect(master);
    ambBus = ctx.createGain(); ambBus.gain.value = 0; ambBus.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 屋内の短い残響（声をマスク越しの館内らしくする）
    roomVerb = ctx.createConvolver();
    const len = Math.floor(ctx.sampleRate * 0.45), ir = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const a = ir.getChannelData(ch); for (let i = 0; i < len; i++) a[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * 0.5; }
    roomVerb.buffer = ir;
    const vg = ctx.createGain(); vg.gain.value = 0.35; roomVerb.connect(vg); vg.connect(master);
    loadSamples();
    startAmbience();
  } catch { ctx = null; }
}
export function setListener(x, z) { listener.x = x; listener.z = z; }
// 鳴った音を main.js に知らせる（ミュートモードで、画面のはしに方向を出すため。音はふつうに鳴らす）。setMuted は今は使っていない
let muted = false, soundHook = null;
export function setMuted(on) {
  on = !!on;
  if (on === muted) return;
  muted = on;
  if (ctx && master) master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.03);
}
export function isMuted() { return muted; }
export function getListener() { return [listener.x, listener.z]; }
export function setSoundHook(fn) { soundHook = fn; }
// 位置のある音が「聞こえた」ときに知らせる（音を鳴らせない状態・ミュートでも知らせる）。gain は距離と壁で決まる大きさ（0〜1）
function notify(name, x, z, gain, o) { if (soundHook && x !== undefined) { try { soundHook(name, x, z, gain, o || {}); } catch { /* 表示の失敗で音を止めない */ } } }
export function hearGain(x, z, near, far) { return spatial(x, z, near, far).gain; }

async function loadSamples() {
  if (samplesLoading) return;
  samplesLoading = true;
  let list = [];
  try { const r = await fetch('sounds/list.json', { cache: 'no-cache' }); if (r.ok) list = await r.json(); } catch { /* なし */ }
  // 画面の音（場面切りかえの短いBGMなど）と大事な声から先に、4つずつ並べて読む
  // タイトル画面の曲は、タイトルで最初に聞こえるように、いちばん先に読む
  const first = ['music_title', 'ui_', 'hey', 'curse', 'fart', 'burp', 'beatbox'];
  list.sort((a, b) => (first.findIndex((k) => a.startsWith(k)) + 1 || 99) - (first.findIndex((k) => b.startsWith(k)) + 1 || 99));
  const loadOne = async (file) => {
    try {
      const r = await fetch('sounds/' + file);
      if (!r.ok) return;
      const data = await r.arrayBuffer();
      const buf = await new Promise((ok, ng) => { const p = ctx.decodeAudioData(data, ok, ng); if (p && p.catch) p.catch(ng); });
      const key = file.replace(/\.(mp3|wav|ogg|m4a)$/i, '').replace(/_\d+$/, '');
      (SAMPLES[key] || (SAMPLES[key] = [])).push(buf);
    } catch { /* 読めないファイルは合成音のまま */ }
  };
  const queue = list.slice();
  await Promise.all([0, 1, 2, 3].map(async () => { while (queue.length) await loadOne(queue.shift()); }));
  if (SAMPLES.amb_hum || SAMPLES.amb_backrooms) startAmbience(true);
}
export function hasSample(key) { return !!(SAMPLES[key] && SAMPLES[key].length); }

// 距離と壁で音量・こもりを決める
function spatial(x, z, near, far) {
  if (x === undefined) return { gain: 1, cut: 20000, pan: 0 };
  const d = Math.hypot(x - listener.x, z - listener.z);
  let g = d <= near ? 1 : d >= far ? 0 : 1 - (d - near) / (far - near);
  g = g * g;
  const wall = d > 0.5 && segmentBlocked(listener.x, listener.z, x, z, 1.7);
  return { gain: wall ? g * 0.45 : g, cut: wall ? 650 : 20000, pan: Math.max(-1, Math.min(1, (x - listener.x) / 8)) };
}
function out(sp, vol = 1, voice = false) {
  const g = ctx.createGain(); g.gain.value = vol * sp.gain;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = sp.cut;
  g.connect(f);
  if (voice) {
    // マスク越しのこもった声：中域を強め、高域を落とす
    const bp = ctx.createBiquadFilter(); bp.type = 'peaking'; bp.frequency.value = 650; bp.gain.value = 6; bp.Q.value = 0.8;
    const hs = ctx.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 2500; hs.gain.value = -12;
    f.connect(bp); bp.connect(hs); hs.connect(sfxBus); if (roomVerb) hs.connect(roomVerb);
  } else f.connect(sfxBus);
  return g;
}
function playBuf(dest, t, buf, rate = 1, offset = 0, dur) {
  const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
  s.connect(dest);
  if (dur) {   // 一部だけ鳴らす（終わりは短くフェードアウト）
    const g = ctx.createGain(); s.disconnect(); s.connect(g); g.connect(dest);
    g.gain.setValueAtTime(1, t + Math.max(0, dur - 0.06)); g.gain.linearRampToValueAtTime(0, t + dur);
    s.start(t, offset, dur);
  } else s.start(t, offset);
  return s;
}
// 自販機（約4秒。chars.js の drinkPose と同じ時刻。ゲームの drinkBuy＋drinkSip）：
//  0〜0.5秒 ボタンを押す（機械の音）→ 0.54秒 ガコン（缶が落ちる。かがみはじめる）→ 1.1秒 缶を拾う →
//  1.77秒 プシュッ（缶を胸の前で開ける）→ 2.1〜3.1秒 缶を口にあてて頭を反らしながら、ごくっ・ごくっ・ごくっ → 3.3秒 缶を下ろして「ぷはー」
//  ファイルの中の場所（秒）：vend_buy はガコンが 2.26、can_open はプシュが 0.35、drink はごくっが 0.42・1.16・1.82、「ぷはー」が 2.8〜3.7
const VEND_SEQ = [
  ['vend_buy', 0, 1.72, 0],     // [ファイル, 鳴らす時刻, ファイルの中の場所, 長さ（0＝最後まで）]
  ['can_open', 1.42, 0, 1.2],   // プシュは 1.77秒（缶が胸の前に来たところ）
  ['drink', 2.08, 0.36, 0.44],  // ごくっ 2.14・2.58・3.02秒（頭を反らしている間）
  ['drink', 2.52, 1.1, 0.44],
  ['drink', 2.96, 1.76, 0.44],
  ['drink', 3.28, 2.76, 1.0],   // ぷはー 3.34秒〜（缶を下ろしながら）
];
const pickBuf = (key) => { const a = SAMPLES[key]; return a && a.length ? a[Math.floor(Math.random() * a.length)] : null; };

function noise(dest, t0, dur, type, freq, q = 1) {
  const src = ctx.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  src.connect(f); f.connect(dest);
  src.start(t0, Math.random()); src.stop(t0 + dur);
  return { src, f };
}
function osc(dest, t0, dur, type, f0, f1) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== undefined) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t0 + dur);
  o.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05);
  return o;
}
function env(t0, a, hold, r, peak = 1) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(peak, t0 + a);
  g.gain.setValueAtTime(peak, t0 + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + hold + r);
  return g;
}

// 合成音（ファイルがないとき用）
const SYNTH = {
  fart(dst, t, big) {
    const dur = big ? 1.6 : 0.55;
    const e = env(t, 0.02, dur * 0.6, dur * 0.4, big ? 1 : 0.8); e.connect(dst);
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(big ? 95 : 120, t);
    const lfo = ctx.createOscillator(); lfo.frequency.value = big ? 23 : 31;
    const lg = ctx.createGain(); lg.gain.value = big ? 35 : 25; lfo.connect(lg); lg.connect(o.frequency);
    o.frequency.linearRampToValueAtTime(big ? 55 : 80, t + dur);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    o.connect(lp); lp.connect(e);
    o.start(t); lfo.start(t); o.stop(t + dur + 0.1); lfo.stop(t + dur + 0.1);
    noise(e, t, dur, 'lowpass', 300);
  },
  burp(dst, t) {
    const e = env(t, 0.03, 0.25, 0.25, 0.9); e.connect(dst);
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(110, t); o.frequency.linearRampToValueAtTime(75, t + 0.5);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 40; const lg = ctx.createGain(); lg.gain.value = 18; lfo.connect(lg); lg.connect(o.frequency);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 500; bp.Q.value = 2;
    o.connect(bp); bp.connect(e); o.start(t); lfo.start(t); o.stop(t + 0.6); lfo.stop(t + 0.6);
  },
  hiccup(dst, t) {
    const e = env(t, 0.005, 0.04, 0.08, 0.7); e.connect(dst);
    osc(e, t, 0.12, 'triangle', 420, 760); noise(e, t, 0.06, 'bandpass', 1800, 3);
  },
  sneezeS(dst, t) {
    const e1 = env(t, 0.05, 0.05, 0.1, 0.4); e1.connect(dst); osc(e1, t, 0.2, 'sine', 380, 520);
    const e2 = env(t + 0.22, 0.01, 0.05, 0.15, 0.8); e2.connect(dst); noise(e2, t + 0.22, 0.25, 'bandpass', 3200, 1.2);
  },
  presneeze(dst, t) {
    for (const dt of [0, 0.42]) { const e = env(t + dt, 0.06, 0.1, 0.12, 0.55); e.connect(dst); osc(e, t + dt, 0.3, 'triangle', 300, 470); noise(e, t + dt, 0.3, 'bandpass', 1500, 2); }
  },
  sneezeBig(dst, t) {
    for (const [dt, f] of [[0, 330], [0.75, 360]]) { const e = env(t + dt, 0.08, 0.2, 0.2, 0.7); e.connect(dst); osc(e, t + dt, 0.5, 'triangle', f, f * 1.5); noise(e, t + dt, 0.5, 'bandpass', 1400, 2); }
    const e = env(t + 1.6, 0.005, 0.15, 0.5, 1.2); e.connect(dst); noise(e, t + 1.6, 0.7, 'bandpass', 2600, 0.8); osc(e, t + 1.6, 0.4, 'sawtooth', 300, 120);
  },
  beat(dst, t, n) {
    if (n % 2 === 0) { const e = env(t, 0.005, 0.02, 0.18, 1); e.connect(dst); osc(e, t, 0.2, 'sine', 150, 45); }
    else { const e = env(t, 0.003, 0.02, 0.08, 0.6); e.connect(dst); noise(e, t, 0.12, 'highpass', 5000); osc(e, t, 0.08, 'square', 180, 90); }
  },
  curse(dst, t) {
    // 低い声でぶつぶつ（言葉にはならない）
    for (let i = 0; i < 4; i++) {
      const tt = t + i * 0.13, e = env(tt, 0.02, 0.06, 0.05, 0.45); e.connect(dst);
      const o = osc(e, tt, 0.13, 'sawtooth', 140 + Math.random() * 40, 110);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700 + Math.random() * 500; bp.Q.value = 2;
      o.disconnect(); o.connect(bp); bp.connect(e);
    }
  },
  rage(dst, t) {
    for (let i = 0; i < 5; i++) {
      const tt = t + i * 0.16, e = env(tt, 0.01, 0.09, 0.06, 0.9); e.connect(dst);
      const o = osc(e, tt, 0.16, 'sawtooth', 220 + Math.random() * 80, 170);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900 + Math.random() * 600; bp.Q.value = 1.5;
      o.disconnect(); o.connect(bp); bp.connect(e);
    }
  },
  vend(dst, t) {
    const e = env(t, 0.01, 0.05, 0.1, 0.4); e.connect(dst); osc(e, t, 0.15, 'square', 880, 880);
    const e2 = env(t + 0.4, 0.01, 0.15, 0.2, 0.6); e2.connect(dst); noise(e2, t + 0.4, 0.4, 'lowpass', 400);
  },
  wiggle(dst, t) {
    const e = env(t, 0.02, 0.3, 0.2, 0.25); e.connect(dst);
    const o = osc(e, t, 0.5, 'sine', 500, 500); const lfo = ctx.createOscillator(); lfo.frequency.value = 14;
    const lg = ctx.createGain(); lg.gain.value = 120; lfo.connect(lg); lg.connect(o.frequency); lfo.start(t); lfo.stop(t + 0.55);
  },
  bulbShake(dst, t) { const e = env(t, 0.01, 0.2, 0.15, 0.3); e.connect(dst); noise(e, t, 0.4, 'bandpass', 2400, 4); osc(e, t, 0.35, 'square', 120, 120); },
  bulbFlash(dst, t) { const e = env(t, 0.005, 0.3, 0.9, 0.9); e.connect(dst); noise(e, t, 1.2, 'highpass', 3000); osc(e, t, 0.8, 'sine', 90, 40); },
  kickSwing(dst, t) { const e = env(t, 0.02, 0.05, 0.12, 0.35); e.connect(dst); noise(e, t, 0.2, 'bandpass', 900, 0.8); },
  kickHit(dst, t) { const e = env(t, 0.003, 0.04, 0.2, 1.0); e.connect(dst); osc(e, t, 0.2, 'sine', 140, 50); noise(e, t, 0.1, 'lowpass', 900); },
  gun(dst, t) {
    const e = env(t, 0.002, 0.03, 0.35, 1.3); e.connect(dst);
    noise(e, t, 0.4, 'lowpass', 2500); osc(e, t, 0.25, 'sine', 160, 40);
  },
  reload(dst, t) {
    // カチャッ（弾の補充）
    for (const [dt, f] of [[0, 1800], [0.09, 1200]]) { const e = env(t + dt, 0.001, 0.02, 0.5, 0.05); e.connect(dst); noise(e, t + dt, 0.06, 'bandpass', f, 3); }
  },
  hey(dst, t) {
    const e = env(t, 0.015, 0.16, 0.14, 0.9); e.connect(dst);
    const o = osc(e, t, 0.34, 'sawtooth', 345, 300);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 2.5;
    o.disconnect(); o.connect(bp); bp.connect(e);
    noise(e, t, 0.06, 'bandpass', 2500, 1);
  },
  step(dst, t, n) { const e = env(t, 0.003, 0.02, 0.08, n ? 0.25 : 0.18); e.connect(dst); noise(e, t, 0.1, 'lowpass', n ? 1600 : 500); osc(e, t, 0.06, 'sine', 90, 60); },
  beep(dst, t, n) { const e = env(t, 0.005, 0.12, 0.08, 0.5); e.connect(dst); osc(e, t, 0.2, 'square', n ? 1320 : 660); },
  go(dst, t) { const e = env(t, 0.005, 0.2, 0.8, 1); e.connect(dst); osc(e, t, 0.9, 'sine', 70, 35); noise(e, t, 0.5, 'bandpass', 600, 0.7); },
  whoosh(dst, t) { const e = env(t, 0.5, 0.2, 0.8, 0.6); e.connect(dst); const n = noise(e, t, 1.6, 'bandpass', 300, 1.2); n.f.frequency.exponentialRampToValueAtTime(2400, t + 0.7); osc(e, t + 0.6, 0.8, 'sine', 60, 30); },
  select(dst, t) { const e = env(t, 0.003, 0.03, 0.06, 0.4); e.connect(dst); osc(e, t, 0.08, 'square', 1200, 900); },
  catch(dst, t) { const e = env(t, 0.01, 0.2, 0.3, 0.5); e.connect(dst); osc(e, t, 0.5, 'square', 523, 262); },
  bump(dst, t) { const e = env(t, 0.003, 0.03, 0.18, 0.8); e.connect(dst); osc(e, t, 0.2, 'sine', 110, 45); noise(e, t, 0.12, 'lowpass', 700); },
};

// ゲームの音の名前 → 音声ファイル名（とファイルがないときの合成音）
const MAP = {
  fart: (o) => (o.big ? (hasSample('fart_big') ? 'fart_big' : 'fart_long') : 'fart_small'),   // 暴発は fart_big（なければ長押しの音）
  burp: () => 'burp', hiccup: () => 'hiccup',
  beat: (o) => (o.small ? 'beatbox_short' : 'beatbox_phrase'),   // ビートボックス：小さく＝「ブッチッパ！」、大きく＝激しいフレーズ
  sneezeS: () => 'sneeze_small', presneeze: () => 'sneeze_pre', sneezeBig: () => 'sneeze_big',
  curse: () => 'curse', curseSoft: () => 'curse_soft', rage: () => 'curse_rage', wiggle: () => 'butt_wiggle', bulbShake: () => 'bulb_shake', bulbFlash: () => 'bulb_flash',
  clap: () => 'clap',   // 拍手の「パチッ」1回分（clap_1, clap_2 …。ElevenLabs で作る）
  kickSwing: () => 'kick_swing', kickHit: () => 'kick_hit', flyKick: () => 'kick_voice', flyLand: () => 'kick_hit', vend: () => 'vend_buy', gun: (o) => (o.g && hasSample('gun_shot_' + o.g) ? 'gun_shot_' + o.g : 'gun_shot'),   // 撃つ音・弾ける音は銃ごと（gun_shot_red など。なければふつうの音）
  shotHit: (o) => (o.g && hasSample('shot_hit_' + o.g) ? 'shot_hit_' + o.g : 'shot_hit'), hey: () => 'hey',
  catch: () => 'caught', beep: (o) => (o.n ? 'ui_go' : 'ui_tick'), go: () => 'ui_go', whoosh: () => 'ui_loading', select: () => 'ui_select',
  stepCarpet: () => 'step_carpet', stepTile: () => 'step_tile', reload: () => 'reload',
};
// くしゃみの暴発で「ハクション！」となる時刻（暴発から何秒か）。chars.js の動き・core.js の吹き飛ばしと同じ
const SNEEZE_AT = 1.6;
const VOICE = { hey: 1, curse: 1, curseSoft: 1, rage: 1, sneezeS: 1, presneeze: 1, sneezeBig: 1, burp: 1, hiccup: 1 };

export function play(name, x, z, opts = {}) {
  const near = opts.small ? 1.5 : opts.near || 4;
  const far = opts.small ? 9 : opts.far || 32;
  const sp = spatial(x, z, near, far);
  if (opts.minGain) sp.gain = Math.max(sp.gain, opts.minGain);
  if (sp.gain < 0.01) return;
  notify(name, x, z, sp.gain, { ...opts, near, far, delay: (opts.delay || 0) + (name === 'sneezeBig' ? 0.2 : 0) });
  if (!ctx) return;
  const t = ctx.currentTime + 0.01 + (opts.delay || 0);   // delay：動きに合わせて遅らせる秒数
  // くしゃみの暴発：「はっ…はっ…はぁっ」（前ぶれの声）のあと、SNEEZE_AT 秒ちょうどに「ハクション！」
  //  体が前に折れる動き・しぶき・周りが吹き飛ぶのも同じ時刻
  if (name === 'sneezeBig' && hasSample('sneeze_big')) {
    const dst = out(sp, opts.vol || 1, false);
    const pre = pickBuf('sneeze_pre');
    if (pre) { const st = SNEEZE_AT - pre.duration; playBuf(dst, t + Math.max(0, st), pre, 1, Math.max(0, -st)); }
    playBuf(dst, t + SNEEZE_AT - 0.02, pickBuf('sneeze_big'));   // ファイルは頭から0.02秒で「ハクション」が始まる
    return;
  }
  // 自販機：動きに合わせて、ファイルの一部ずつ鳴らす（VEND_SEQ）
  if (name === 'vend' && hasSample('vend_buy')) {
    const dst = out(sp, opts.vol || 1, false);
    for (const [k, at, off, dur] of VEND_SEQ) { const b = pickBuf(k); if (b) playBuf(dst, t + at, b, 1, off, dur || undefined); }
    return;
  }
  const key = MAP[name] ? MAP[name](opts) : null;
  const buf = key && pickBuf(key);
  // 録った声（ファイル）はそのままの音で鳴らす。マスク越しのこもりは合成音のときだけ
  const dst = out(sp, opts.vol || 1, !!VOICE[name] && !buf);
  if (buf) {
    const src = playBuf(dst, t, buf, opts.rate || (name === 'flyLand' ? 0.74 : name.startsWith('step') ? 0.92 + Math.random() * 0.16 : 1));   // 飛び蹴りで床に落ちた音は、キックの音を低く
    if (opts.keep) opts.keep.push(src);   // あとで止められるように（カウントダウンの予約など）
    return;
  }
  const synth = name === 'curseSoft' ? SYNTH.curse : name === 'stepCarpet' ? (d, tt) => SYNTH.step(d, tt, 0) : name === 'stepTile' ? (d, tt) => SYNTH.step(d, tt, 1) : SYNTH[name];
  if (synth) synth(dst, t, name === 'fart' ? !!opts.big : (opts.n || 0));
}

// おなら（押している間ずっと鳴る）
//  はじめは「ぷぅぅぅ」と続き、0.55秒を過ぎると「ぶりぶりぶり」と途切れ途切れになる。離すと止まる
//  fart_long というファイルがあれば、それを流して離したところで止める
const farts = new Map();
export function fartStart(id, getPos) {
  { const p = getPos(); notify('fartOn', p.x, p.z, spatial(p.x, p.z, 3, 26).gain, { id, getPos, near: 3, far: 26 }); }
  if (!ctx) return;
  fartStop(id, true);
  const t = ctx.currentTime + 0.01;
  const p0 = getPos(), sp = spatial(p0.x, p0.z, 3, 26);
  const outG = ctx.createGain(); outG.gain.value = sp.gain;
  const lpO = ctx.createBiquadFilter(); lpO.type = 'lowpass'; lpO.frequency.value = sp.cut;
  outG.connect(lpO); lpO.connect(sfxBus);
  const envG = ctx.createGain();
  envG.gain.setValueAtTime(0.0001, t); envG.gain.exponentialRampToValueAtTime(0.9, t + 0.03);
  envG.connect(outG);
  const nodes = [];
  const buf = pickBuf('fart_long');
  if (buf) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.connect(envG); s.start(t); nodes.push(s);
  } else {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(135, t); o.frequency.linearRampToValueAtTime(108, t + 0.5); o.frequency.linearRampToValueAtTime(78, t + 3);
    const vib = ctx.createOscillator(); vib.frequency.value = 27;
    const vg = ctx.createGain(); vg.gain.value = 20; vib.connect(vg); vg.connect(o.frequency);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 480; lp.Q.value = 3;
    const gate = ctx.createGain();
    gate.gain.setValueAtTime(1, t); gate.gain.setValueAtTime(1, t + 0.55); gate.gain.linearRampToValueAtTime(0.5, t + 0.7);
    // ぶりぶり：音量を1秒に7回ほど揺らす
    const am = ctx.createOscillator(); am.type = 'square'; am.frequency.value = 7.5;
    const amg = ctx.createGain(); amg.gain.setValueAtTime(0, t); amg.gain.setValueAtTime(0, t + 0.55); amg.gain.linearRampToValueAtTime(0.5, t + 0.7);
    am.connect(amg); amg.connect(gate.gain);
    o.connect(lp); lp.connect(gate); gate.connect(envG);
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const nl = ctx.createBiquadFilter(); nl.type = 'lowpass'; nl.frequency.value = 260;
    const ng = ctx.createGain(); ng.gain.setValueAtTime(0.2, t); ng.gain.linearRampToValueAtTime(0.65, t + 0.7);
    n.connect(nl); nl.connect(ng); ng.connect(gate);
    [o, vib, am, n].forEach((x) => x.start(t));
    nodes.push(o, vib, am, n);
  }
  const iv = setInterval(() => {
    if (!ctx) return;
    const q = getPos(), s2 = spatial(q.x, q.z, 3, 26);
    outG.gain.setTargetAtTime(s2.gain, ctx.currentTime, 0.05); lpO.frequency.setTargetAtTime(s2.cut, ctx.currentTime, 0.05);
  }, 120);
  const safety = setTimeout(() => fartStop(id), 4000);
  farts.set(id, { envG, nodes, iv, safety, t0: t, outG });
}
export function fartStop(id, quick = false) {
  if (!quick && soundHook) { try { soundHook('fartOff', undefined, undefined, 0, { id }); } catch { /* */ } }
  const f = farts.get(id);
  if (!f || !ctx) return;
  farts.delete(id); clearInterval(f.iv); clearTimeout(f.safety);
  const t = ctx.currentTime, g = f.envG.gain;
  // ちょんと押しただけなら、長い音を止めて短い「プゥ」に差し替える
  const tap = !quick && t - f.t0 < 0.3 && hasSample('fart_small');
  if (tap) { quick = true; playBuf(f.outG, t, pickBuf('fart_small')); }
  // 最後は「っ」と急に止める
  if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(t); else g.cancelScheduledValues(t);
  g.setTargetAtTime(0.0001, t, quick ? 0.01 : 0.03);
  for (const n of f.nodes) { try { n.stop(t + 0.25); } catch { /* */ } }
}

// 暴発の音楽（音楽系の4つだけ。位置つき・指定秒数）
const MUSIC_SYMS = { dance: 1, moonwalk: 1, breakdance: 1, beatbox: 1 };
const MELODIES = {
  dance: [0, 4, 7, 12, 7, 4, 0, 4], moonwalk: [0, 3, 5, 7, 10, 7, 5, 3], breakdance: [0, 0, 7, 5, 0, 0, 10, 12],
  beatbox: [0, 12, 0, 10, 0, 7, 5, 3],
};
export function burstMusic(sym, durMs, getPos) {
  if (!MUSIC_SYMS[sym]) return;
  { const p = getPos(); notify('music', p.x, p.z, spatial(p.x, p.z, 5, 34).gain, { getPos, dur: durMs / 1000, near: 5, far: 34 }); }
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02, dur = durMs / 1000;
  const g = ctx.createGain(); g.gain.value = 0;
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 20000;
  g.connect(f); f.connect(sfxBus);
  const file = pickBuf('music_' + sym);
  if (file) {
    const s = ctx.createBufferSource(); s.buffer = file; s.loop = file.duration < dur;
    const e = ctx.createGain(); e.gain.setValueAtTime(1, t0); e.gain.setValueAtTime(1, t0 + dur - 0.5); e.gain.linearRampToValueAtTime(0.0001, t0 + dur);
    s.connect(e); e.connect(g); s.start(t0); s.stop(t0 + dur + 0.05);
  } else {
    const mel = MELODIES[sym];
    const step = 60 / 150 / 2;
    const base = 330;
    for (let i = 0; t0 + i * step < t0 + dur; i++) {
      const t = t0 + i * step;
      const e = env(t, 0.005, step * 0.5, step * 0.4, 0.22); e.connect(g);
      osc(e, t, step, 'square', base * Math.pow(2, mel[i % mel.length] / 12));
      if (i % 2 === 0) { const b = env(t, 0.005, step * 0.8, step * 0.6, 0.3); b.connect(g); osc(b, t, step * 1.5, 'triangle', base / 4 * Math.pow(2, mel[(i >> 1) % mel.length] / 12)); }
      if (i % 4 === 0) { const k = env(t, 0.003, 0.02, 0.15, 0.5); k.connect(g); osc(k, t, 0.18, 'sine', 140, 45); }
    }
  }
  const upd = () => {
    if (!ctx || ctx.currentTime > t0 + dur + 0.2) { try { g.disconnect(); } catch { /* */ } return; }
    const p = getPos();
    const sp = spatial(p.x, p.z, 5, 34);
    g.gain.setTargetAtTime(sp.gain, ctx.currentTime, 0.05);
    f.frequency.setTargetAtTime(sp.cut, ctx.currentTime, 0.05);
    setTimeout(upd, 100);
  };
  upd();
}
// 口悪の暴発：しばらく怒鳴り続ける
export function rageLoop(durMs, getPos) {
  const end = performance.now() + durMs;
  const next = () => {
    if (performance.now() > end - 600) return;
    const p = getPos();
    play('rage', p.x, p.z, { near: 4, far: 30 });
    setTimeout(next, 1300 + Math.random() * 700);
  };
  next();
}

// 環境音：蛍光灯のブーンという音（ファイルがあればそれをループ）
let ambNodes = null;
function startAmbience(reload = false) {
  if (!ctx) return;
  if (ambNodes && !reload) return;
  if (ambNodes) { try { ambNodes.forEach((n) => n.stop && n.stop()); } catch { /* */ } }
  ambNodes = [];
  const buf = pickBuf('amb_hum') || pickBuf('amb_backrooms');
  if (buf) {
    const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true;
    const g = ctx.createGain(); g.gain.value = 0.5; s.connect(g); g.connect(ambBus); s.start();
    ambNodes.push(s);
  } else {
    const g = ctx.createGain(); g.gain.value = 0.05; g.connect(ambBus);
    for (const [f, a] of [[100, 1], [200, 0.45], [300, 0.2], [120, 0.25]]) {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = f;
      const og = ctx.createGain(); og.gain.value = a; o.connect(og); og.connect(g); o.start(); ambNodes.push(o);
    }
    const n = ctx.createBufferSource(); n.buffer = noiseBuf; n.loop = true;
    const lp = ctx.createBiquadFilter(); lp.type = 'bandpass'; lp.frequency.value = 3000; lp.Q.value = 0.6;
    const ng = ctx.createGain(); ng.gain.value = 0.08; n.connect(lp); lp.connect(ng); ng.connect(g); n.start(); ambNodes.push(n);
  }
}
// 施設の空気の音の大きさ（施設の中にいるときだけ 1、ロード中・ロビー・結果では 0）。音が鳴らせる状態になっていれば true
export function setAmbience(level) {
  if (!ctx || !ambBus) return false;
  ambBus.gain.setTargetAtTime(level, ctx.currentTime, level > 0 ? 1.2 : 0.4);
  return true;
}

export function speakHey(x, z) {
  play('hey', x, z, { near: 6, far: 60, minGain: 0.35, vol: 1.3 });
  if (hasSample('hey') || muted) return;
  try {
    if (!window.speechSynthesis) return;
    const sp = spatial(x, z, 6, 60);
    const u = new SpeechSynthesisUtterance('Hey!');
    u.lang = 'en-US'; u.rate = 1.25; u.pitch = 1.3; u.volume = Math.max(0.35, sp.gain);
    window.speechSynthesis.speak(u);
  } catch { /* ignore */ }
}
export function audioState() { return ctx ? ctx.state : 'none'; }

// タイトル画面の曲（music_title.mp3 をくり返し流す）。on=true の間だけ鳴らし、off でゆっくり消す
//  毎フレーム呼んでよい。音が鳴らせる状態になり、曲の読みこみが終わったところで始まる
let titleSrc = null, titleGain = null;
// くり返す場所（秒）：ファイルの前後0.2秒はつなぎ用（mp3 のはじめ・おわりのすき間でプツッとならないように、そこは飛ばしてくり返す）
//  len は小節（1拍0.59秒×4×22小節）にそろえてある。曲を入れかえたら直す
const TITLE_LOOP = { start: 0.2, len: 51.92 };
export function titleMusic(on) {
  if (!ctx) return;
  if (on) {
    if (titleSrc || !hasSample('music_title') || ctx.state !== 'running') return;
    const buf = SAMPLES.music_title[0];
    titleGain = ctx.createGain(); titleGain.gain.value = 0; titleGain.connect(master);
    titleGain.gain.setTargetAtTime(0.5, ctx.currentTime, 0.8);   // 1〜2秒かけて大きく
    titleSrc = ctx.createBufferSource(); titleSrc.buffer = buf; titleSrc.loop = true;
    if (buf.duration > TITLE_LOOP.start + TITLE_LOOP.len) { titleSrc.loopStart = TITLE_LOOP.start; titleSrc.loopEnd = TITLE_LOOP.start + TITLE_LOOP.len; }
    titleSrc.connect(titleGain); titleSrc.start();
  } else if (titleSrc) {
    const s = titleSrc, g = titleGain;
    titleSrc = null; titleGain = null;
    g.gain.cancelScheduledValues(ctx.currentTime);
    g.gain.setTargetAtTime(0, ctx.currentTime, 0.25);   // 部屋に入ったら、すっと消す
    try { s.stop(ctx.currentTime + 1.5); } catch { /* */ }
  }
}
