// キャラクターの絵を作る（症状記録・症状カード・ロード画面用）
// 小さな別のキャンバスに描いて画像にし、描き終わったら片付ける
import { createRenderer, M4, Xf } from './gl.js';
import { drawChar, poseFor, drawTranqGun } from './chars.js';

let R = null, cvs = null;
function ensure() {
  if (R) return true;
  try {
    cvs = document.createElement('canvas');
    cvs.style.cssText = 'position:fixed;left:-10000px;top:0;width:300px;height:400px;pointer-events:none';
    document.body.appendChild(cvs);
    R = createRenderer(cvs, { shadowSize: 512, post: false });
    return true;
  } catch { R = null; return false; }
}
export function disposePortraits() {
  if (!R) return;
  try { const ext = R.gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); } catch { /* */ }
  cvs.remove(); R = null; cvs = null;
}

// chars：[{x,z,yaw,anim,t,type,butt,glow}]、eye/look：カメラ
function renderScene(w, h, chars, eye, look, bg, fov = 0.62, extra = null) {
  cvs.style.width = w + 'px'; cvs.style.height = h + 'px';
  const [W, H] = R.resize(1);
  const proj = M4.persp(fov, W / H, 0.1, 60);
  const vp = M4.mul(proj, M4.lookAt(eye, look, [0, 1, 0]));
  const gl = R.gl;
  R.begin(vp, eye, [], bg, [40, 60], false);
  gl.clearColor(bg[0], bg[1], bg[2], 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  R.draw('cyl', new Xf().t(0, -0.02, 0).s(14, 0.02, 14).m, { c: bg.map((v) => v * 1.6), s: 0.1, h: 10 });
  for (const c of chars) {
    const ch = { x: c.x || 0, y: 0, z: c.z || 0, yaw: c.yaw || 0, type: c.type || 'y', anim: c.anim, animT: c.t || 0, glow: c.glow || 0, butt: c.butt || 1, sway: 0, flags: 0, lk: c.lk || '' };
    ch.pose = poseFor(ch.anim, ch.animT, ch);
    drawChar(R, ch, ch.animT, 0);
  }
  if (extra) extra(R);
  return cvs.toDataURL('image/png');
}

// 画像を緑のモニター風にする
function greenify(url, w, h) {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas'); c.width = w; c.height = h;
      const x = c.getContext('2d');
      x.drawImage(img, 0, 0, w, h);
      const d = x.getImageData(0, 0, w, h), p = d.data;
      for (let i = 0; i < p.length; i += 4) {
        const l = (p[i] * 0.3 + p[i + 1] * 0.59 + p[i + 2] * 0.11) / 255;
        const k = Math.pow(Math.min(1, l * 1.25), 0.9);
        p[i] = 10 + 110 * k; p[i + 1] = 32 + 223 * k; p[i + 2] = 22 + 150 * k;
      }
      x.putImageData(d, 0, 0);
      x.fillStyle = 'rgba(0,0,0,0.16)';
      for (let y = 0; y < h; y += 3) x.fillRect(0, y, w, 1);
      ok(c.toDataURL('image/png'));
    };
    img.src = url;
  });
}

const cache = new Map();
// 症状ごとの絵：style は 'green'（症状記録）か 'color'（カード）
export async function symptomPortrait(sym, info, style) {
  const key = sym + ':' + style;
  if (cache.has(key)) return cache.get(key);
  if (!ensure()) return '';
  const [anim, t] = info.pose;
  const crouch = /burst:(drunk|fart|breakdance)|rel:bigbutt/.test(anim);
  const eye = [1.6, crouch ? 1.4 : 1.75, 3.4], look = [0, crouch ? 0.55 : 0.95, 0];
  const bg = style === 'green' ? [0.02, 0.03, 0.025] : [0.08, 0.085, 0.09];
  let url = renderScene(240, 320, [{ anim, t, yaw: 0.35, butt: info.butt, glow: info.glow }], eye, look, bg);
  if (style === 'green') url = await greenify(url, 240, 320);
  cache.set(key, url);
  return url;
}
// ロード画面の群衆の絵
export function crowdPortrait() {
  if (cache.has('crowd')) return cache.get('crowd');
  if (!ensure()) return '';
  const chars = [];
  const anims = ['walk', 'idle', 'look', 'walk', 'salute', 'idle', 'walk', 'look', 'idle', 'walk', 'walk', 'idle'];
  for (let i = 0; i < 12; i++) {
    chars.push({ x: (i % 4) * 1.4 - 2.2 + (i > 3 ? 0.6 : 0), z: -Math.floor(i / 4) * 1.6 + (i % 2) * 0.3, yaw: 0.3 + (i % 3) * 0.4 - 0.4, anim: anims[i], t: i * 0.37 });
  }
  const url = renderScene(640, 360, chars, [3.4, 1.9, 4.8], [-0.4, 1.0, -1.2], [0.05, 0.03, 0.03], 0.75);
  cache.set('crowd', url);
  return url;
}

// ショップの品物の絵：帽子（ロビーの保菌者の頭）・装備（監視員。ボンベは背中、回転灯は右肩）・銃の色（銃を構えた監視員）
export function shopPortrait(cat, id) {
  if (!ensure()) return null;
  const lk = cat === 'la' ? id : cat === 'wa' ? id + '.' : '.' + id;
  const yaw = id === 'wa4' || id === 'wa10' ? Math.PI * 0.85 : id === 'wa5' ? -0.9 : id === 'wa6' ? 0.3 : 0.5;
  const chars = [{ type: cat === 'la' ? 'y' : 'r', anim: 'idle', t: 0.4, yaw, lk }];
  const bg = [0.07, 0.09, 0.1];
  // 銃の色：銃だけを、ななめ横から大きく
  // 銃：銃だけを、ななめ横から（銃ごとに形がちがうので、台じりから銃口まで入るように）
  if (cat === 'ws') return renderScene(160, 160, [], [2.0, 1.48, 0.2], [0, 1.1, 0.28], bg, 0.6, (R2) => drawTranqGun(R2, new Xf().t(0, 1.0, 0).ry(0.1).rx(-0.42).s(1.2), true, id));
  if (id === 'wa4' || id === 'wa10') return renderScene(160, 160, chars, [0.75, 1.75, 1.45], [0, 1.4, 0], bg, 0.75);
  if (id === 'wa6') return renderScene(160, 160, chars, [0.6, 1.85, 0.95], [0.04, 1.52, 0.05], bg, 0.62);
  if (id === 'wa7') return renderScene(160, 160, chars, [0.6, 1.95, 1.25], [0, 1.62, 0], bg, 0.7);
  if (id === 'la10' || id === 'la11' || id === 'la7') return renderScene(160, 160, chars, [0.5, 2.05, 1.3], [0, 1.92, 0], bg, 0.6);
  if (id === 'la12') return renderScene(160, 160, chars, [0.5, 2.0, 1.3], [0, 1.85, 0], bg, 0.6);
  if (id === 'wa3') return renderScene(160, 160, chars, [0.5, 2.05, 1.35], [0, 1.95, 0], bg, 0.62);
  if (id === 'wa5') return renderScene(160, 160, chars, [0.55, 1.95, 1.2], [0, 1.6, 0], bg, 0.66);
  return renderScene(160, 160, chars, [0.42, 2.0, 1.15], [0, 1.83, 0], bg, 0.5);
}
