// キャンバスで描くテクスチャ（画像ファイルなし）
import { BOXES, BLOCKS, HALF_W, HALF_D, LOBBY, LOBBY_BOXES, LOBBY_PC, WALL_H } from './shared.js';

function cv(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
let seed = 12345;
const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
function noise(ctx, w, h, amt, mono = true) {
  const img = ctx.getImageData(0, 0, w, h), d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (rnd() - 0.5) * amt;
    d[i] += n; d[i + 1] += mono ? n : (rnd() - 0.5) * amt; d[i + 2] += mono ? n : (rnd() - 0.5) * amt;
  }
  ctx.putImageData(img, 0, 0);
}
function hazard(ctx, x, y, w, h, step = 18) {
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = '#e6b31c'; ctx.fillRect(x, y, w, h);
  ctx.fillStyle = '#1c1c1c';
  for (let i = -h * 2; i < w + h * 2; i += step * 2) {
    ctx.beginPath(); ctx.moveTo(x + i, y + h); ctx.lineTo(x + i + step, y + h); ctx.lineTo(x + i + step + h, y); ctx.lineTo(x + i + h, y); ctx.fill();
  }
  ctx.restore();
}
// バイオハザード標識（簡略形）
export function trefoil(ctx, cx, cy, r, color = '#111') {
  const [c2, x2] = cv(Math.ceil(r * 2.6), Math.ceil(r * 2.6));
  const o = r * 1.3;
  x2.fillStyle = color;
  for (let k = 0; k < 3; k++) {
    const a = (k * 2 * Math.PI) / 3 - Math.PI / 2;
    x2.beginPath(); x2.arc(o + Math.cos(a) * r * 0.52, o + Math.sin(a) * r * 0.52, r * 0.56, 0, Math.PI * 2); x2.fill();
  }
  x2.globalCompositeOperation = 'destination-out';
  for (let k = 0; k < 3; k++) {
    const a = (k * 2 * Math.PI) / 3 - Math.PI / 2;
    x2.beginPath(); x2.arc(o + Math.cos(a) * r * 0.68, o + Math.sin(a) * r * 0.68, r * 0.4, 0, Math.PI * 2); x2.fill();
  }
  x2.beginPath(); x2.arc(o, o, r * 0.16, 0, Math.PI * 2); x2.fill();
  x2.lineWidth = r * 0.07;
  x2.beginPath(); x2.arc(o, o, r * 0.36, 0, Math.PI * 2); x2.stroke();
  x2.globalCompositeOperation = 'source-over';
  x2.strokeStyle = color; x2.lineWidth = r * 0.09;
  x2.beginPath(); x2.arc(o, o, r * 0.36, 0, Math.PI * 2); x2.stroke();
  ctx.drawImage(c2, cx - o, cy - o);
}

const FONT = '"Hiragino Sans","Yu Gothic UI","Meiryo",system-ui,sans-serif';

// 床（マップ全体に1枚）
export function floorTex() {
  const W = 2048, H = 1024;
  const [c, x] = cv(W, H);
  // 南から北を見たときに文字が正しく読めるよう、x は左右反転して貼る
  const PX = (wx) => ((HALF_W - wx) / (HALF_W * 2)) * W;
  const PY = (wz) => ((HALF_D - wz) / (HALF_D * 2)) * H;
  const sx = W / (HALF_W * 2), sy = H / (HALF_D * 2);
  x.fillStyle = '#b4b1a9'; x.fillRect(0, 0, W, H);
  // タイル（0.6m角）ごとの色むら
  const T = 0.6;
  for (let tx = -HALF_W; tx < HALF_W; tx += T) for (let tz = -HALF_D; tz < HALF_D; tz += T) {
    const v = 168 + Math.floor(rnd() * 14);
    x.fillStyle = `rgb(${v + 9},${v + 6},${v})`;
    x.fillRect(PX(tx + T), PY(tz + T), T * sx, T * sy);
  }
  noise(x, W, H, 16);
  // 目地
  x.fillStyle = 'rgba(70,66,60,0.55)';
  for (let tx = -HALF_W; tx <= HALF_W; tx += T) x.fillRect(PX(tx) - 0.8, 0, 1.6, H);
  for (let tz = -HALF_D; tz <= HALF_D; tz += T) x.fillRect(0, PY(tz) - 0.8, W, 1.6);
  // 天井照明の下の明るいところ
  for (const lz of [-6, 6]) for (const lx of [-12, -4, 4, 12]) {
    const g = x.createRadialGradient(PX(lx), PY(lz), 0, PX(lx), PY(lz), 5 * sx);
    g.addColorStop(0, 'rgba(255,252,240,0.16)'); g.addColorStop(1, 'rgba(255,252,240,0)');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
  }
  // 区画の文字
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `900 ${Math.round(1.6 * sy)}px ${FONT}`;
  x.fillStyle = 'rgba(255,255,255,0.22)';
  for (const b of BLOCKS) {
    const cxw = (b.x0 + b.x1) / 2 + (b.x0 < -10 ? 2 : b.x1 > 10 ? -2 : 3.2), czw = (b.z0 + b.z1) / 2 + (b.z0 < 0 ? -2.5 : 2.5);
    x.fillText(b.id, PX(cxw), PY(czw));
  }
  // 中央の円
  x.strokeStyle = 'rgba(40,110,170,0.5)'; x.lineWidth = 0.14 * sx;
  x.beginPath(); x.ellipse(PX(0), PY(0), 3.6 * sx, 3.6 * sy, 0, 0, Math.PI * 2); x.stroke();
  // 仕切りと自販機のまわりの警告テープ
  for (const b of BOXES) {
    if (b.kind !== 'wall' && b.kind !== 'vending') continue;
    const pad = 0.28;
    const rx = PX(b.x + b.w / 2 + pad), ry = PY(b.z + b.d / 2 + pad), rw = (b.w + pad * 2) * sx, rh = (b.d + pad * 2) * sy;
    hazard(x, rx, ry, rw, rh, 10);
  }
  // 床の標識
  trefoil(x, PX(-15.5), PY(-9), 1.0 * sy, 'rgba(25,25,25,0.55)');
  trefoil(x, PX(15.5), PY(9), 1.0 * sy, 'rgba(25,25,25,0.55)');
  x.font = `800 ${Math.round(0.55 * sy)}px ${FONT}`;
  x.fillStyle = 'rgba(200,40,30,0.55)';
  x.fillText('RESTRICTED AREA', PX(-15.5), PY(-10.6));
  x.fillText('CONTROLLED AREA', PX(15.5), PY(10.6));
  // 物の足元の影（にじませる）
  const aoRect = (x0, z0, x1, z1, steps, spread, alpha) => {
    for (let i = steps; i >= 1; i--) {
      const p = (spread * i) / steps;
      x.fillStyle = `rgba(20,18,15,${alpha / steps})`;
      x.fillRect(PX(x1 + p), PY(z1 + p), (x1 - x0 + p * 2) * sx, (z1 - z0 + p * 2) * sy);
    }
  };
  for (const b of BOXES) {
    const s = b.kind === 'bench' ? 0.35 : b.kind === 'planter' ? 0.4 : 0.6;
    aoRect(b.x - b.w / 2, b.z - b.d / 2, b.x + b.w / 2, b.z + b.d / 2, 8, s, b.kind === 'bench' ? 0.35 : 0.5);
  }
  for (let i = 10; i >= 1; i--) {
    const p = 0.07 * i;
    x.fillStyle = 'rgba(20,18,15,0.05)';
    x.fillRect(0, 0, W, p * sy); x.fillRect(0, H - p * sy, W, p * sy);
    x.fillRect(0, 0, p * sx, H); x.fillRect(W - p * sx, 0, p * sx, H);
  }
  // こすれ跡
  x.strokeStyle = 'rgba(40,36,30,0.08)'; x.lineCap = 'round';
  for (let i = 0; i < 90; i++) {
    const a = rnd() * Math.PI, l = 10 + rnd() * 50, px = rnd() * W, py = rnd() * H;
    x.lineWidth = 1 + rnd() * 3;
    x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  return c;
}

// 外周の壁（6m×壁の高さで繰り返し）
export function wallTex() {
  const W = 1024, H = 512;
  const [c, x] = cv(W, H);
  const Y = (m) => H - (m / WALL_H) * H;
  x.fillStyle = '#d9d6cf'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 10);
  // 腰壁
  x.fillStyle = '#6d8384'; x.fillRect(0, Y(1.0), W, H - Y(1.0));
  noise(x, W, H, 4);
  x.fillStyle = '#e1ad19'; x.fillRect(0, Y(1.09), W, Y(1.0) - Y(1.09));
  x.fillStyle = '#4c5d5e'; x.fillRect(0, Y(1.0) - 2, W, 4);
  x.fillStyle = '#26292c'; x.fillRect(0, Y(0.1), W, H - Y(0.1));
  // パネルの継ぎ目
  x.fillStyle = 'rgba(60,58,52,0.35)';
  for (let i = 0; i <= 4; i++) x.fillRect((i * W) / 4 - 1, 0, 2, Y(1.09));
  x.fillRect(0, Y(2.6) - 1, W, 2);
  // 下の汚れ
  const g = x.createLinearGradient(0, Y(1.0), 0, Y(0.1));
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
  x.fillStyle = g; x.fillRect(0, Y(1.0), W, Y(0.1) - Y(1.0));
  const g2 = x.createLinearGradient(0, 0, 0, Y(2.6));
  g2.addColorStop(0, 'rgba(0,0,0,0.18)'); g2.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = g2; x.fillRect(0, 0, W, Y(2.6));
  return c;
}

// 柱（コンクリート＋足元の警告帯）
export function pillarTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  const Y = (m) => H - (m / WALL_H) * H;
  x.fillStyle = '#a9a8a3'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 26);
  x.fillStyle = 'rgba(0,0,0,0.08)';
  for (let i = 0; i < 40; i++) x.fillRect(rnd() * W, rnd() * H, 2 + rnd() * 6, 1 + rnd() * 2);
  hazard(x, 0, Y(0.5), W, Y(0.08) - Y(0.5), 22);
  x.fillStyle = '#222'; x.fillRect(0, Y(0.08), W, H - Y(0.08));
  return c;
}

// 仕切り（下はパネル、上はすりガラス）
export function partitionTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  const Y = (m) => H - (m / 2.6) * H;
  const g = x.createLinearGradient(0, 0, 0, Y(0.95));
  g.addColorStop(0, '#dfe8ec'); g.addColorStop(1, '#c4d2d8');
  x.fillStyle = g; x.fillRect(0, 0, W, Y(0.95));
  noise(x, W, H, 6);
  x.fillStyle = '#7b878d'; x.fillRect(0, Y(0.95), W, H - Y(0.95));
  x.fillStyle = '#9aa4a8';
  for (let i = 0; i < 2; i++) x.fillRect(0, Y(0.95) + 8 + i * 60, W, 3);
  x.fillStyle = '#5b6266';
  for (let i = 0; i <= 2; i++) x.fillRect((i * W) / 2 - 5, 0, 10, H);
  x.fillRect(0, Y(0.95) - 5, W, 10);
  x.fillStyle = 'rgba(255,255,255,0.35)';
  x.fillRect(20, 30, 8, Y(1.2));
  x.fillRect(W / 2 + 20, 30, 8, Y(1.2));
  return c;
}

// 自販機の正面
export function vendTex() {
  const W = 256, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#c11d16'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#f4f6f8'; x.fillRect(14, 14, W - 28, 60);
  x.fillStyle = '#c11d16'; x.font = `900 40px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('DRINK', W / 2, 46);
  x.fillStyle = '#20262c'; x.fillRect(14, 86, W - 28, 250);
  const cols = ['#2a6fd6', '#e8e8e8', '#f0a21a', '#2fa34a', '#d12d2d', '#6a3fbf'];
  for (let r = 0; r < 4; r++) for (let k = 0; k < 6; k++) {
    const cx = 32 + k * 38, cy = 112 + r * 60;
    x.fillStyle = cols[(k + r * 2) % cols.length]; x.fillRect(cx - 11, cy - 20, 22, 40);
    x.fillStyle = 'rgba(255,255,255,0.45)'; x.fillRect(cx - 8, cy - 18, 4, 36);
    x.fillStyle = '#111'; x.fillRect(cx - 12, cy + 24, 24, 6);
    x.fillStyle = '#e33'; x.fillRect(cx - 4, cy + 25, 8, 4);
  }
  x.fillStyle = '#9aa3aa'; x.fillRect(W - 70, 350, 46, 70);
  x.fillStyle = '#222'; x.fillRect(W - 54, 362, 14, 30);
  x.fillStyle = '#111'; x.fillRect(24, 430, W - 48, 56);
  x.fillStyle = '#333'; x.fillRect(30, 436, W - 60, 44);
  return c;
}

// ---- 自販機（main.js の vendingFront。前の面の位置と合わせて描く。マップの中の文字は英語だけ） ----
// 上の光る看板（幅0.94m×高さ0.2m）
export function vendHeadTex() {
  const W = 512, H = 112;
  const [c, x] = cv(W, H);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#f2f6fa'); g.addColorStop(0.5, '#ffffff'); g.addColorStop(1, '#dfe6ee');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 赤い帯と、青い「冷たい」波
  x.fillStyle = '#c4141a'; x.fillRect(0, 0, W, 16); x.fillRect(0, H - 14, W, 14);
  x.fillStyle = '#1d5fd1';
  x.beginPath(); x.moveTo(0, H - 14); for (let i = 0; i <= W; i += 8) x.lineTo(i, H - 22 + Math.sin(i / 30) * 5); x.lineTo(W, H - 14); x.fill();
  x.fillStyle = '#c4141a'; x.font = `900 62px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('DRINK', W / 2, H / 2 - 2);
  x.font = `800 15px ${FONT}`; x.fillStyle = '#1d5fd1';
  x.fillText('ICE COLD', 70, H / 2 - 6); x.fillText('ICE COLD', W - 70, H / 2 - 6);
  // 雪の結晶の形（小さな線）
  x.strokeStyle = '#1d5fd1'; x.lineWidth = 3;
  for (const cx0 of [70, W - 70]) for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI) / 3; x.beginPath(); x.moveTo(cx0 - Math.cos(a) * 11, H / 2 + 16 - Math.sin(a) * 11); x.lineTo(cx0 + Math.cos(a) * 11, H / 2 + 16 + Math.sin(a) * 11); x.stroke();
  }
  return c;
}
// 右の操作盤（幅0.27m×高さ0.82m）。3D のお金の口・ボタンの横に文字
export function vendCtrlTex() {
  const W = 128, H = 384;
  const [c, x] = cv(W, H);
  x.fillStyle = '#e9edf0'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 6);
  x.fillStyle = '#c4141a'; x.fillRect(0, 0, 5, H); x.fillRect(W - 5, 0, 5, H);
  const fy = (y) => H - ((y - 0.8) / 0.82) * H;   // 自販機の高さ（m）→ 絵の y
  x.fillStyle = '#20262c'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `800 13px ${FONT}`;
  x.fillText('COIN', W / 2, fy(1.43));
  x.fillText('BILL', W / 2, fy(1.205));
  x.fillText('CARD', W / 2, fy(1.035));
  x.font = `700 10px ${FONT}`;
  x.fillText('RETURN', W / 2 + 26, fy(1.27));
  x.fillText('TOUCH HERE', W / 2, fy(0.87));
  // カードの波のしるし
  x.strokeStyle = '#1d5fd1'; x.lineWidth = 2.5;
  for (let k = 1; k <= 3; k++) { x.beginPath(); x.arc(W / 2 - 22, fy(0.95), k * 6, -0.8, 0.8); x.stroke(); }
  // 使えるお金（丸）
  for (let k = 0; k < 4; k++) { x.fillStyle = ['#c9a33a', '#b9bcc0', '#d0d3d6', '#b07a3c'][k]; x.beginPath(); x.arc(22 + k * 28, fy(1.58), 8, 0, Math.PI * 2); x.fill(); }
  return c;
}
// 下の板（幅0.94m×高さ0.62m）：取り出し口の上の「PUSH」・おつりの口の「CHANGE」・赤と白の模様
export function vendLowTex() {
  const W = 512, H = 336;
  const [c, x] = cv(W, H);
  x.fillStyle = '#c4141a'; x.fillRect(0, 0, W, H);
  // 白い大きな波
  x.fillStyle = '#f4f6f8';
  x.beginPath(); x.moveTo(0, H * 0.05); for (let i = 0; i <= W; i += 8) x.lineTo(i, H * 0.12 + Math.sin(i / 70) * 10); x.lineTo(W, 0); x.lineTo(0, 0); x.fill();
  x.fillStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 6; i++) { x.beginPath(); x.arc(W * 0.85, H * 0.95, 60 + i * 34, Math.PI, Math.PI * 1.5); x.lineWidth = 10; x.strokeStyle = 'rgba(255,255,255,0.10)'; x.stroke(); }
  const fx = (lx) => ((lx + 0.47) / 0.94) * W, fy = (ly) => H - ((ly - 0.14) / 0.62) * H;
  x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `900 22px ${FONT}`; x.fillText('PUSH', fx(-0.14), fy(0.47));
  x.font = `800 13px ${FONT}`; x.fillText('CHANGE', fx(0.33), fy(0.43));
  x.font = `700 12px ${FONT}`; x.fillText('THANK YOU', fx(-0.14), fy(0.66));
  // 取り出し口・おつりの口のまわりの黒いふち（3D の口の後ろ）
  x.fillStyle = '#16191c';
  x.fillRect(fx(-0.4), fy(0.43), fx(0.12) - fx(-0.4), fy(0.19) - fy(0.43));
  x.fillRect(fx(0.25), fy(0.39), fx(0.41) - fx(0.25), fy(0.27) - fy(0.39));
  return c;
}

// ロッカー
export function lockerTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#8c969b'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 8);
  const n = 5;
  for (let i = 0; i < n; i++) {
    const x0 = (i * W) / n;
    x.fillStyle = '#4f585c'; x.fillRect(x0, 0, 3, H);
    x.fillStyle = '#3a4246';
    for (let v = 0; v < 5; v++) x.fillRect(x0 + 22, 40 + v * 12, W / n - 44, 5);
    x.fillStyle = '#2c3134'; x.fillRect(x0 + W / n - 26, H * 0.48, 8, 40);
    x.fillStyle = '#f2f2f2'; x.fillRect(x0 + 24, H * 0.32, 40, 18);
    x.fillStyle = '#333'; x.font = `700 14px ${FONT}`; x.fillText(`${i + 1}`, x0 + 38, H * 0.32 + 14);
  }
  return c;
}

// 看板類
export function signTex(kind) {
  const W = 512, H = 256;
  const [c, x] = cv(W, H);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const border = (bg, fg) => { x.fillStyle = bg; x.fillRect(0, 0, W, H); x.strokeStyle = fg; x.lineWidth = 10; x.strokeRect(10, 10, W - 20, H - 20); };
  if (kind === 'bio') {
    border('#f0c21b', '#111');
    trefoil(x, 120, H / 2, 82);
    x.fillStyle = '#111'; x.font = `900 44px ${FONT}`; x.fillText('BIOHAZARD', 340, 100);
    x.font = `800 28px ${FONT}`; x.fillText('AUTHORIZED ONLY', 340, 165);
  } else if (kind === 'disinfect') {
    border('#1f5fa8', '#fff');
    x.fillStyle = '#fff'; x.font = `900 60px ${FONT}`; x.fillText('DISINFECTION', W / 2, 105);
    x.font = `700 32px ${FONT}`; x.fillText('DECONTAMINATION AREA', W / 2, 180);
  } else if (kind === 'exit') {
    x.fillStyle = '#17924a'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.font = `900 96px ${FONT}`; x.fillText('EXIT', 320, 110);
    x.font = `800 30px ${FONT}`; x.fillText('EMERGENCY', 320, 188);
    x.beginPath(); x.moveTo(60, H / 2); x.lineTo(130, 70); x.lineTo(130, 105); x.lineTo(185, 105); x.lineTo(185, 151); x.lineTo(130, 151); x.lineTo(130, 186); x.closePath(); x.fill();
  } else if (kind === 'staff') {
    border('#f4f4f2', '#c8221a');
    x.fillStyle = '#c8221a'; x.fillRect(10, 10, W - 20, 80);
    x.fillStyle = '#fff'; x.font = `900 52px ${FONT}`; x.fillText('STAFF ONLY', W / 2, 52);
    x.fillStyle = '#c8221a'; x.font = `800 34px ${FONT}`; x.fillText('AUTHORIZED PERSONNEL', W / 2, 150);
    x.font = `700 26px ${FONT}`; x.fillText('NO ENTRY', W / 2, 198);
  } else if (kind === 'wash') {
    border('#ffffff', '#2c8a8f');
    x.fillStyle = '#2c8a8f'; x.font = `900 44px ${FONT}`; x.fillText('WASH YOUR HANDS', W / 2, 90);
    x.font = `700 24px ${FONT}`; x.fillStyle = '#444'; x.fillText('SUIT UP IN DESIGNATED AREAS', W / 2, 165);
  } else if (kind === 'lobby') {
    x.fillStyle = '#1d2329'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#f2bd12'; x.font = `900 92px ${FONT}`; x.fillText('LOBBY', W / 2, 100);
    x.fillStyle = '#fff'; x.font = `800 36px ${FONT}`; x.fillText('WAITING ROOM', W / 2, 190);
  } else if (kind === 'howto') {
    x.fillStyle = '#f2bd12'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#111'; x.font = `900 64px ${FONT}`; x.fillText('HOW TO PLAY', W / 2, 100);
    x.font = `800 30px ${FONT}`; x.fillText('NEW HERE? READ THE BOOK ▼', W / 2, 186);
  } else if (kind === 'setting') {
    x.fillStyle = '#1f5fa8'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.font = `900 56px ${FONT}`; x.fillText('GAME SETTINGS', W / 2, 92);
    x.font = `700 32px ${FONT}`; x.fillText('HOST PC', W / 2, 172);
  } else if (kind === 'tolab') {
    x.fillStyle = '#c8221a'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.font = `900 60px ${FONT}`; x.fillText('TEST ZONE', W / 2 - 40, 100);
    x.font = `700 26px ${FONT}`; x.fillText('LEAVES WHEN ALL READY', W / 2 - 40, 180);
    x.beginPath(); x.moveTo(W - 40, H / 2); x.lineTo(W - 100, 60); x.lineTo(W - 100, H - 60); x.closePath(); x.fill();
  } else if (kind === 'records') {
    x.fillStyle = '#2b3136'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#7fd3ff'; x.font = `900 76px ${FONT}`; x.fillText('RECORDS', W / 2, 100);
    x.fillStyle = '#fff'; x.font = `800 28px ${FONT}`; x.fillText('SYMPTOM FILES ▼', W / 2, 186);
  } else if (kind === 'shop') {
    // ロビーのお店（ポイントで品物を買う）
    x.fillStyle = '#c8221a'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#f2bd12'; x.fillRect(0, H - 56, W, 56);
    x.fillStyle = '#fff'; x.font = `900 108px ${FONT}`; x.fillText('SHOP', W / 2, 92);
    x.fillStyle = '#111'; x.font = `900 30px ${FONT}`; x.fillText('POINTS ▶ ITEMS', W / 2, H - 28);
  } else if (kind === 'shopscr') {
    // お店の画面（並んだ品物の絵）
    x.fillStyle = '#0d1418'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#f2bd12'; x.font = `900 40px ${FONT}`; x.fillText('LIAR STORE', W / 2, 40);
    const cols = ['#d44a3c', '#7fd3ff', '#f2bd12', '#8fe07a', '#e58ad6', '#ffffff'];
    for (let i = 0; i < 6; i++) {
      const cx = 64 + (i % 3) * 192, cy = 120 + Math.floor(i / 3) * 84;
      x.fillStyle = '#1d2a31'; x.fillRect(cx - 58, cy - 32, 116, 66);
      x.fillStyle = cols[i]; x.beginPath(); x.arc(cx - 26, cy, 18, 0, Math.PI * 2); x.fill();
      x.fillStyle = '#fff'; x.font = `800 22px ${FONT}`; x.fillText(String(150 * (i + 1)), cx + 22, cy - 6);
      x.fillStyle = '#9fb3bd'; x.font = `700 15px ${FONT}`; x.fillText('PT', cx + 22, cy + 16);
    }
  } else if (kind.startsWith('lab')) {
    x.fillStyle = '#2b3136'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.font = `900 110px ${FONT}`; x.fillText(kind.toUpperCase().replace('LAB', 'LAB-'), W / 2, H / 2 + 6);
  }
  return c;
}

// 書見台の開いた本（左ページに題名、右ページに防護服の人）
export function bookTex() {
  const W = 512, H = 256;
  const [c, x] = cv(W, H);
  x.fillStyle = '#f3ecd8'; x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(W / 2 - 6, 0, 12, H);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#222'; x.font = `900 44px ${FONT}`; x.fillText('HOW TO', W / 4, 80);
  x.fillText('PLAY', W / 4, 130);
  x.fillStyle = '#c8221a'; x.fillRect(W / 4 - 60, 182, 120, 6);
  // 右ページ：防護服の人
  const cx = (W * 3) / 4;
  x.fillStyle = '#d98a3a';
  x.beginPath(); x.ellipse(cx, 92, 34, 38, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.roundRect ? x.roundRect(cx - 36, 124, 72, 78, 24) : x.rect(cx - 36, 124, 72, 78); x.fill();
  x.fillStyle = '#16191b'; x.beginPath(); x.ellipse(cx, 95, 21, 26, 0, 0, Math.PI * 2); x.fill();
  return c;
}

export function clockTex() {
  const S = 256;
  const [c, x] = cv(S, S);
  x.fillStyle = '#222'; x.beginPath(); x.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#f6f6f2'; x.beginPath(); x.arc(S / 2, S / 2, S / 2 - 14, 0, Math.PI * 2); x.fill();
  x.fillStyle = '#222';
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    x.save(); x.translate(S / 2, S / 2); x.rotate(a); x.fillRect(-3, -S / 2 + 22, 6, i % 3 ? 14 : 26); x.restore();
  }
  return c;
}

// ---- ロビー ----
export function lobbyFloorTex() {
  const W = 1024, H = 1024;
  const [c, x] = cv(W, H);
  const sx = W / (LOBBY.hw * 2), sy = H / (LOBBY.hd * 2);
  const PX = (wx) => (LOBBY.hw - wx) * sx, PY = (wz) => (LOBBY.hd - wz) * sy;
  x.fillStyle = '#c9c4b8'; x.fillRect(0, 0, W, H);
  const T = 0.8;
  for (let tx = -LOBBY.hw; tx < LOBBY.hw; tx += T) for (let tz = -LOBBY.hd; tz < LOBBY.hd; tz += T) {
    const v = 186 + Math.floor(rnd() * 12);
    x.fillStyle = `rgb(${v + 8},${v + 4},${v - 4})`; x.fillRect(PX(tx + T), PY(tz + T), T * sx, T * sy);
  }
  noise(x, W, H, 12);
  x.fillStyle = 'rgba(80,72,60,0.5)';
  for (let tx = -LOBBY.hw; tx <= LOBBY.hw; tx += T) x.fillRect(PX(tx) - 1, 0, 2, H);
  for (let tz = -LOBBY.hd; tz <= LOBBY.hd; tz += T) x.fillRect(0, PY(tz) - 1, W, 2);
  // 中央のロゴ
  x.save(); x.translate(PX(0), PY(-0.6)); x.scale(1, sy / sx);
  x.fillStyle = 'rgba(30,30,30,0.16)'; x.beginPath(); x.arc(0, 0, 2.6 * sx, 0, Math.PI * 2); x.fill();
  trefoil(x, 0, -0.55 * sx, 1.1 * sx, 'rgba(30,30,30,0.55)');
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `900 ${Math.round(0.62 * sx)}px ${FONT}`;
  x.font = `900 ${Math.round(0.86 * sx)}px ${FONT}`;
  x.fillStyle = 'rgba(200,40,30,0.9)'; x.fillText('LIAR', 0, 1.2 * sx);
  x.restore();
  // PCへの案内
  const px = PX(LOBBY_PC.ax), py = PY(LOBBY_PC.az);
  x.strokeStyle = 'rgba(40,120,200,0.8)'; x.lineWidth = 6; x.setLineDash([18, 12]);
  x.beginPath(); x.ellipse(px, py, 0.75 * sx, 0.75 * sy, 0, 0, Math.PI * 2); x.stroke(); x.setLineDash([]);
  // 実験エリアへの矢印
  x.fillStyle = 'rgba(200,40,30,0.55)';
  for (let i = 0; i < 3; i++) {
    // 東（扉）向きの矢印。反転して貼るのでキャンバス上は左向き
    const ax = PX(4.6 + i * 0.9), ay = PY(0);
    x.beginPath(); x.moveTo(ax, ay - 0.4 * sy); x.lineTo(ax - 0.45 * sx, ay); x.lineTo(ax, ay + 0.4 * sy); x.lineTo(ax - 0.15 * sx, ay); x.fill();
  }
  // 足元の影
  for (const b of LOBBY_BOXES) {
    for (let i = 8; i >= 1; i--) {
      const p = 0.05 * i;
      x.fillStyle = 'rgba(20,18,15,0.05)';
      x.fillRect(PX(b.x + b.w / 2 + p), PY(b.z + b.d / 2 + p), (b.w + p * 2) * sx, (b.d + p * 2) * sy);
    }
  }
  for (let i = 10; i >= 1; i--) {
    const p = 0.06 * i;
    x.fillStyle = 'rgba(20,18,15,0.045)';
    x.fillRect(0, 0, W, p * sy); x.fillRect(0, H - p * sy, W, p * sy); x.fillRect(0, 0, p * sx, H); x.fillRect(W - p * sx, 0, p * sx, H);
  }
  return c;
}
export function pcScreenTex() {
  const W = 512, H = 256;
  const [c, x] = cv(W, H);
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#0f3550'); g.addColorStop(1, '#0a1f30');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.fillStyle = '#f2bd12'; x.font = `900 46px ${FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('GAME SETTINGS', W / 2, 62);
  x.fillStyle = '#cfe6f5'; x.font = `700 26px ${FONT}`;
  ['DIFFICULTY / TIME LIMIT', 'NPCs / WATCHERS'].forEach((t, i) => x.fillText(t, W / 2, 126 + i * 40));
  x.fillStyle = 'rgba(255,255,255,0.08)'; for (let y = 0; y < H; y += 4) x.fillRect(0, y, W, 1);
  return c;
}
// 積み上げたテレビの中央の画面（タイトルの絵だけ。ロビーの状況は電光掲示板に出す）
const monCanvas = cv(1024, 512);
export function monitorTex() {
  const [c, x] = monCanvas;
  const W = c.width, H = c.height;
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#14181d'); g.addColorStop(1, '#0a0c0f');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  trefoil(x, W / 2, H / 2 - 60, 110, 'rgba(242,189,18,0.9)');
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = '#e8e2cf'; x.font = `900 120px ${FONT}`; x.fillText('LIAR', W / 2, H - 120);
  x.fillStyle = 'rgba(232,226,207,0.6)'; x.font = `800 30px ${FONT}`; x.fillText('STAND BY', W / 2, H - 46);
  for (let y = 0; y < H; y += 4) { x.fillStyle = 'rgba(255,255,255,0.05)'; x.fillRect(0, y, W, 1); }
  return c;
}
// ロビーの電光掲示板（LEDの点で文字を出す）：各プレイヤーの準備・監視員希望と、やることの案内
const LED_W = 1024, LED_H = 384, LED_P = 3;   // 点の間隔3px → 341×128 の点
const ledCanvas = cv(LED_W, LED_H), ledLow = cv(Math.floor(LED_W / LED_P), Math.floor(LED_H / LED_P));
let ledBack = null;
export function ledBoardTex(info) {
  const [c, x] = ledCanvas;
  const [lc, lx] = ledLow;
  const GW = lc.width, GH = lc.height;
  // 消えている点（毎回同じなので一度だけ作る）
  if (!ledBack) {
    ledBack = cv(LED_W, LED_H);
    const bx = ledBack[1];
    bx.fillStyle = '#070605'; bx.fillRect(0, 0, LED_W, LED_H);
    bx.fillStyle = '#160e07';
    for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) { bx.beginPath(); bx.arc(i * LED_P + 1.5, j * LED_P + 1.5, 1.05, 0, Math.PI * 2); bx.fill(); }
  }
  // 低い解像度で文字を書き、色ごとに点を光らせる
  lx.clearRect(0, 0, GW, GH);
  lx.textBaseline = 'middle'; lx.imageSmoothingEnabled = false;
  const AMBER = '#ffb21e', GREEN = '#46ff6a', RED = '#ff4a3a', CYAN = '#5fd8ff';
  const T = (t, px, py, col, size = 11, align = 'left', w = 800) => { lx.textAlign = align; lx.fillStyle = col; lx.font = `${w} ${size}px ${FONT}`; lx.fillText(t, px, py); };
  const list = info ? info.players.slice(0, 6) : [];
  T(info && info.room ? `ROOM ${info.room}` : 'LOBBY', 4, 8, AMBER, 14, 'left', 900);
  T(info ? `READY ${info.ready}/${info.total}` : '', GW - 4, 8, info && info.total && info.ready === info.total ? GREEN : AMBER, 13, 'right', 900);
  if (info && info.map) T(info.map, GW / 2 + 6, 8, CYAN, 11, 'center', 900);
  lx.fillStyle = AMBER; lx.fillRect(4, 16, GW - 8, 1);
  // 表の見出し
  T('PLAYER', 14, 22, AMBER, 8, 'left', 700);
  T('STATUS', 206, 22, AMBER, 8, 'center', 700);
  T('WATCHER', 294, 22, AMBER, 8, 'center', 700);
  list.forEach((p, i) => {
    const y = 32 + i * 12.6;
    lx.fillStyle = p.ready ? GREEN : RED; lx.beginPath(); lx.arc(7, y, 2.8, 0, Math.PI * 2); lx.fill();
    // 名前は長ければ切る
    let nm = p.name;
    lx.font = `800 12px ${FONT}`;
    while (nm.length > 1 && lx.measureText(nm).width > 150) nm = nm.slice(0, -1);
    T(nm, 14, y, '#ffe2a0', 12);
    T(p.ready ? 'READY' : 'NOT READY', 206, y, p.ready ? GREEN : RED, 11, 'center', 900);
    T(p.ww ? 'YES' : 'NO', 294, y, p.ww ? CYAN : '#b07a30', 11, 'center', 900);
  });
  if (!list.length) T('WAITING FOR PLAYERS...', GW / 2, 55, AMBER, 11, 'center');
  lx.fillStyle = AMBER; lx.fillRect(4, GH - 26, GW - 8, 1);
  T(info && info.solo ? 'ALONE? PRESS "READY" TO PRACTICE.' : 'READY? PRESS "READY".', 4, GH - 18, AMBER, 10, 'left', 900);
  T('WANT TO BE A WATCHER? APPLY FOR "WATCHER".', 4, GH - 7, AMBER, 10, 'left', 900);
  // 点にする
  x.drawImage(ledBack[0], 0, 0);
  const d = lx.getImageData(0, 0, GW, GH).data;
  for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) {
    const k = (j * GW + i) * 4;
    if (d[k + 3] < 110) continue;
    const a = d[k + 3] / 255;
    x.fillStyle = `rgba(${d[k]},${d[k + 1]},${d[k + 2]},0.4)`;
    x.beginPath(); x.arc(i * LED_P + 1.5, j * LED_P + 1.5, 2.3, 0, Math.PI * 2); x.fill();
    x.fillStyle = `rgba(${Math.min(255, d[k] + 60)},${Math.min(255, d[k + 1] + 60)},${Math.min(255, d[k + 2] + 60)},${a})`;
    x.beginPath(); x.arc(i * LED_P + 1.5, j * LED_P + 1.5, 1.45, 0, Math.PI * 2); x.fill();
  }
  return c;
}
// ロビーの記録タブレットの画面
export function tabletTex() {
  const W = 512, H = 384;
  const [c, x] = cv(W, H);
  x.fillStyle = '#101820'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#7fd3ff'; x.fillRect(0, 0, W, 70);
  x.fillStyle = '#0b1218'; x.font = `900 44px ${FONT}`; x.textAlign = 'left'; x.textBaseline = 'middle';
  x.fillText('RECORDS', 28, 37);
  x.font = `800 24px ${FONT}`; x.textAlign = 'right'; x.fillText('SYMPTOM FILES', W - 24, 39);
  for (let i = 0; i < 5; i++) {
    const y = 104 + i * 54;
    x.fillStyle = 'rgba(127,211,255,0.14)'; x.fillRect(22, y - 20, W - 44, 42);
    x.fillStyle = '#7fd3ff'; x.fillRect(34, y - 12, 26, 26);
    x.fillStyle = 'rgba(232,240,246,0.8)'; x.fillRect(76, y - 8, 160 + ((i * 53) % 90), 8);
    x.fillStyle = 'rgba(232,240,246,0.35)'; x.fillRect(76, y + 5, 110 + ((i * 37) % 70), 6);
  }
  return c;
}

// ============================================================
// エリアごとの壁・床（くり返し貼るので 2 のべき乗サイズ）
// ============================================================
const Ym = (H, m) => H - (m / WALL_H) * H;   // 壁の高さ(m) → キャンバスのy
function baseboard(x, W, H, col = '#2b2622', h = 0.12) {
  x.fillStyle = col; x.fillRect(0, Ym(H, h), W, H - Ym(H, h));
  x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(0, Ym(H, h), W, 2);
}
function dirtGrad(x, W, H, top = 0.9, a = 0.22) {
  const g = x.createLinearGradient(0, Ym(H, top), 0, H);
  g.addColorStop(0, 'rgba(40,30,10,0)'); g.addColorStop(1, `rgba(40,30,10,${a})`);
  x.fillStyle = g; x.fillRect(0, Ym(H, top), W, H - Ym(H, top));
}
// バックルーム：くすんだ黄色の壁紙（横2mでくり返し）
export function backWallTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#c4b25c'; x.fillRect(0, 0, W, H);
  // 細い縦じまと小さな模様
  for (let i = 0; i < W; i += 16) { x.fillStyle = i % 32 ? 'rgba(120,100,30,0.10)' : 'rgba(255,240,170,0.10)'; x.fillRect(i, 0, 6, H); }
  x.fillStyle = 'rgba(110,92,28,0.16)';
  for (let i = 8; i < W; i += 32) for (let j = 10; j < H; j += 26) { x.beginPath(); x.ellipse(i + ((j / 26) % 2) * 16, j, 3, 5, 0, 0, Math.PI * 2); x.fill(); }
  noise(x, W, H, 12);
  // しみ
  for (let k = 0; k < 6; k++) {
    const sx = rnd() * W, sy = Ym(H, 0.3 + rnd() * 2.4), r = 20 + rnd() * 50;
    const g = x.createRadialGradient(sx, sy, 2, sx, sy, r); g.addColorStop(0, 'rgba(90,70,20,0.16)'); g.addColorStop(1, 'rgba(90,70,20,0)');
    x.fillStyle = g; x.fillRect(sx - r, sy - r, r * 2, r * 2);
  }
  dirtGrad(x, W, H, 0.8, 0.25);
  baseboard(x, W, H, '#6e5a2c', 0.1);
  return c;
}
// バックルーム：黄土色のじゅうたん（4mでくり返し）
export function backFloorTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#a28d48'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 26);
  for (let k = 0; k < 14; k++) {
    const sx = rnd() * W, sy = rnd() * H, r = 15 + rnd() * 60;
    const g = x.createRadialGradient(sx, sy, 2, sx, sy, r); g.addColorStop(0, `rgba(70,55,15,${0.08 + rnd() * 0.12})`); g.addColorStop(1, 'rgba(70,55,15,0)');
    x.fillStyle = g; x.fillRect(sx - r, sy - r, r * 2, r * 2);
  }
  noise(x, W, H, 10);
  return c;
}
// 天井の吸音ボード（バックルーム）
export function ceilTileTex() {
  const W = 256, H = 256;
  const [c, x] = cv(W, H);
  x.fillStyle = '#d6d0bd'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 18);
  x.fillStyle = 'rgba(80,75,60,0.5)';
  x.fillRect(0, 0, W, 3); x.fillRect(0, 0, 3, H); x.fillRect(0, H / 2, W, 2); x.fillRect(W / 2, 0, 2, H);
  for (let k = 0; k < 120; k++) { x.fillStyle = 'rgba(90,85,70,0.35)'; x.fillRect(rnd() * W, rnd() * H, 1.5, 1.5); }
  return c;
}
// 病院：白い壁に、腰の高さの黒と緑の帯
export function hospWallTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#e6e4dc'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 8);
  x.fillStyle = '#21302a'; x.fillRect(0, Ym(H, 1.02), W, Ym(H, 0.94) - Ym(H, 1.02));
  x.fillStyle = '#2f6b55'; x.fillRect(0, Ym(H, 0.9), W, Ym(H, 0.86) - Ym(H, 0.9));
  x.fillStyle = 'rgba(0,0,0,0.06)'; for (let i = 0; i < W; i += 128) x.fillRect(i, 0, 2, Ym(H, 1.02));
  dirtGrad(x, W, H, 0.5, 0.12);
  baseboard(x, W, H, '#202422', 0.13);
  return c;
}
// 病院：灰色の斑点入りタイル（0.6m角、2.4mでくり返し）
export function hospFloorTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  const n = 4, t = W / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = 150 + Math.floor(rnd() * 14);
    x.fillStyle = `rgb(${v},${v + 1},${v + 3})`; x.fillRect(i * t, j * t, t, t);
  }
  for (let k = 0; k < 2600; k++) { const v = Math.floor(rnd() * 255); x.fillStyle = `rgba(${v},${v},${v},0.35)`; x.fillRect(rnd() * W, rnd() * H, 1.6, 1.6); }
  noise(x, W, H, 10);
  x.fillStyle = 'rgba(70,72,74,0.55)';
  for (let i = 0; i <= n; i++) { x.fillRect(i * t - 1, 0, 2, H); x.fillRect(0, i * t - 1, W, 2); }
  return c;
}
// パーティールーム：下が青緑、上がベージュの壁
export function partyWallTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#e2cfac'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 8);
  x.fillStyle = '#16867b'; x.fillRect(0, Ym(H, 1.5), W, H - Ym(H, 1.5));
  noise(x, W, H, 5);
  x.fillStyle = '#f3e7cf'; x.fillRect(0, Ym(H, 1.56), W, Ym(H, 1.5) - Ym(H, 1.56));
  x.fillStyle = '#0d5b53'; x.fillRect(0, Ym(H, 1.5) - 1, W, 3);
  dirtGrad(x, W, H, 0.6, 0.15);
  baseboard(x, W, H, '#3a2a20', 0.1);
  return c;
}
// パーティールーム：レトロな柄のじゅうたん（3mでくり返し）
export function partyFloorTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  const P = 16, cols = ['#d4705e', '#3f9a8e', '#ead9bd', '#c95c4c', '#e7c9a4'];
  for (let i = 0; i < W / P; i++) for (let j = 0; j < H / P; j++) {
    const z = (i + Math.abs(((j % 8) - 4))) % 6;
    const k = (Math.floor(i / 3) + Math.floor(j / 2) + z) % 5;
    x.fillStyle = cols[k]; x.fillRect(i * P, j * P, P, P);
  }
  // 斜めのジグザグ
  for (let j = 0; j < H / P; j += 4) for (let i = 0; i < W / P; i++) {
    const jj = j + ((i % 4) < 2 ? i % 2 : 1 - (i % 2));
    x.fillStyle = '#2d6f66'; x.fillRect(i * P, jj * P, P, P);
  }
  noise(x, W, H, 22, false);
  return c;
}
// パーティールームの柱：小さなタイルのモザイク
export function mosaicTex() {
  const W = 256, H = 512;
  const [c, x] = cv(W, H);
  const P = 16, cols = ['#d27561', '#e9dcc3', '#3d9488', '#b9584a', '#f0e4cc'];
  for (let i = 0; i < W / P; i++) for (let j = 0; j < H / P; j++) {
    x.fillStyle = cols[(i * 3 + j * 2 + Math.floor(rnd() * 2)) % 5]; x.fillRect(i * P + 1, j * P + 1, P - 2, P - 2);
  }
  x.fillStyle = 'rgba(60,50,40,0.5)';
  for (let i = 0; i <= W; i += P) x.fillRect(i - 1, 0, 2, H);
  for (let j = 0; j <= H; j += P) x.fillRect(0, j - 1, W, 2);
  noise(x, W, H, 10);
  return c;
}
// ロビー：白い壁に黒い線（横2mでくり返し）
export function hallWallTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#e9e5db'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 7);
  x.fillStyle = '#1a1b1d'; x.fillRect(0, Ym(H, 0.98), W, Ym(H, 0.9) - Ym(H, 0.98));
  x.fillStyle = '#1a1b1d'; x.fillRect(0, Ym(H, 0.82), W, Ym(H, 0.8) - Ym(H, 0.82));
  x.fillStyle = 'rgba(0,0,0,0.05)'; x.fillRect(W / 2, 0, 2, Ym(H, 0.98));
  dirtGrad(x, W, H, 0.5, 0.1);
  baseboard(x, W, H, '#18191b', 0.14);
  return c;
}
// ロビー：濃い灰色のじゅうたん
export function hallFloorTex() {
  const W = 256, H = 256;
  const [c, x] = cv(W, H);
  x.fillStyle = '#4a4949'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 24);
  for (let k = 0; k < 900; k++) { x.fillStyle = 'rgba(30,30,32,0.4)'; x.fillRect(rnd() * W, rnd() * H, 1, 1); }
  return c;
}
// 白いしっくいの柱
export function plasterTex() {
  const W = 256, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#e8e5dd'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 9);
  dirtGrad(x, W, H, 0.5, 0.12);
  baseboard(x, W, H, '#1c1d1f', 0.14);
  return c;
}
// 立て看板（お知らせ）
export function noticeTex(kind = 0) {
  const W = 256, H = 448;
  const [c, x] = cv(W, H);
  x.fillStyle = '#121314'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#f2f2f0'; x.font = `800 30px ${FONT}`; x.textAlign = 'center';
  x.fillText('NOTICE', W / 2, 52);
  x.fillStyle = '#b8b8b4'; x.font = `600 15px ${FONT}`;
  x.fillText(kind ? 'NO RUNNING IN THE BUILDING' : 'NO DANCING IN THE BUILDING', W / 2, 82);
  // 禁止マーク：赤い丸と斜線の中に踊る人（走る人）の絵
  const cx = W / 2, cy = 230, r = 82;
  x.fillStyle = '#f2f2f0'; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill();
  x.strokeStyle = '#1b1b1b'; x.lineWidth = 9; x.lineCap = 'round';
  x.beginPath(); x.arc(cx - 2, cy - 48, 12, 0, Math.PI * 2); x.fillStyle = '#1b1b1b'; x.fill();
  if (kind) {
    x.beginPath(); x.moveTo(cx, cy - 32); x.lineTo(cx - 8, cy + 10); x.lineTo(cx + 22, cy + 46); x.moveTo(cx - 8, cy + 10); x.lineTo(cx - 34, cy + 40);
    x.moveTo(cx - 2, cy - 22); x.lineTo(cx + 28, cy - 6); x.moveTo(cx - 2, cy - 22); x.lineTo(cx - 30, cy - 4); x.stroke();
  } else {
    x.beginPath(); x.moveTo(cx, cy - 32); x.lineTo(cx + 4, cy + 12); x.lineTo(cx + 26, cy + 44); x.moveTo(cx + 4, cy + 12); x.lineTo(cx - 24, cy + 42);
    x.moveTo(cx, cy - 22); x.lineTo(cx + 30, cy - 52); x.moveTo(cx, cy - 22); x.lineTo(cx - 30, cy - 10); x.stroke();
  }
  x.strokeStyle = '#d5281e'; x.lineWidth = 16;
  x.beginPath(); x.arc(cx, cy, r - 8, 0, Math.PI * 2); x.stroke();
  x.beginPath(); x.moveTo(cx - (r - 14) * 0.7, cy - (r - 14) * 0.7); x.lineTo(cx + (r - 14) * 0.7, cy + (r - 14) * 0.7); x.stroke();
  x.fillStyle = '#8c8c88'; x.font = `600 13px ${FONT}`;
  x.fillText('STAFF ONLY BEYOND THIS POINT', W / 2, 370);
  x.fillText('FACILITY MANAGEMENT', W / 2, 395);
  return c;
}
// 部屋の名前の看板
export function zoneSignTex(name, en, col = '#1d1f22', sub = null, accent = '#e0a21a', fg = '#f2efe6') {
  const W = 512, H = 128;
  const [c, x] = cv(W, H);
  x.fillStyle = col; x.fillRect(0, 0, W, H);
  // 英語だけ（マップの中の文字は英語にする）
  x.fillStyle = fg; x.font = `800 ${en.length > 12 ? 40 : 50}px ${FONT}`; x.textAlign = 'left';
  x.fillText(en, 28, 70);
  x.fillStyle = fg; x.globalAlpha = 0.6; x.font = `700 20px ${FONT}`;
  const code = { BACKROOMS: 'B-01', HOSPITAL: 'H-02', POOL: 'P-03', PARKING: 'C-04', LOBBY: 'L-05', 'PARTY ROOM': 'R-06' }[en] || '';
  x.fillText(sub || 'SECTOR ' + code, 30, 106);
  x.globalAlpha = 1;
  x.fillStyle = accent; x.fillRect(W - 60, 30, 26, 68);
  return c;
}
// ロビーの「準備できた人数」表示
export function readyTex(n, total) {
  const W = 256, H = 170;
  const [c, x] = cv(W, H);
  x.fillStyle = '#0b0d0c'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#e8e2cf'; x.font = `800 78px ${FONT}`; x.textAlign = 'center';
  x.fillText(`${n} / ${total}`, W / 2, 104);
  x.fillStyle = '#c9a227'; x.font = `700 20px ${FONT}`;
  x.fillText('READY', W / 2, 146);
  for (let y = 0; y < H; y += 3) { x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, y, W, 1); }
  return c;
}

// ---- プール：水色の小さなタイルの床（コースの線入り）と、白いタイルの壁 ----
export function poolFloorTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  const n = 16, t = W / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = Math.floor(rnd() * 16);
    x.fillStyle = `rgb(${92 + v},${178 + v},${196 + v})`; x.fillRect(i * t, j * t, t, t);
  }
  noise(x, W, H, 6);
  x.fillStyle = 'rgba(40,90,105,0.55)';
  for (let i = 0; i <= n; i++) { x.fillRect(i * t - 1, 0, 2, H); x.fillRect(0, i * t - 1, W, 2); }
  return c;
}
export function poolWallTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#e9eeee'; x.fillRect(0, 0, W, H);
  const t = 32;
  for (let i = 0; i < W / t; i++) for (let j = 0; j < H / t; j++) {
    const v = 226 + Math.floor(rnd() * 16);
    x.fillStyle = `rgb(${v},${v + 3},${v + 4})`; x.fillRect(i * t + 1, j * t + 1, t - 2, t - 2);
  }
  x.fillStyle = '#2b8ca3'; x.fillRect(0, Ym(H, 0.95), W, Ym(H, 0.8) - Ym(H, 0.95));
  x.fillStyle = '#1c6475'; x.fillRect(0, Ym(H, 0.12), W, H - Ym(H, 0.12));
  noise(x, W, H, 5);
  dirtGrad(x, W, H, 0.5, 0.08);
  return c;
}
// ---- 駐車場：コンクリートの床（白線とタイヤの跡）と、塗装のはげたコンクリート壁 ----
export function parkFloorTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#6d6a66'; x.fillRect(0, 0, W, H);
  for (let k = 0; k < 9000; k++) { const v = 70 + Math.floor(rnd() * 70); x.fillStyle = `rgba(${v},${v - 2},${v - 5},0.35)`; x.fillRect(rnd() * W, rnd() * H, 2, 2); }
  for (let k = 0; k < 40; k++) { x.fillStyle = `rgba(30,28,26,${0.04 + rnd() * 0.06})`; x.beginPath(); x.ellipse(rnd() * W, rnd() * H, 30 + rnd() * 90, 12 + rnd() * 40, rnd() * 3, 0, 7); x.fill(); }
  noise(x, W, H, 10);
  x.fillStyle = 'rgba(230,226,210,0.8)'; x.fillRect(W / 2 - 5, 0, 10, H);
  return c;
}
export function parkWallTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#8e8a83'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 14);
  for (let i = 0; i < W; i += 128) { x.fillStyle = 'rgba(40,38,35,0.35)'; x.fillRect(i, 0, 2, H); }
  x.fillStyle = '#e3b318'; x.fillRect(0, Ym(H, 1.1), W, Ym(H, 0.7) - Ym(H, 1.1));
  x.fillStyle = '#1b1a18';
  for (let i = -H; i < W; i += 46) { x.beginPath(); x.moveTo(i, Ym(H, 0.7)); x.lineTo(i + 22, Ym(H, 0.7)); x.lineTo(i + 22 + (Ym(H, 0.7) - Ym(H, 1.1)), Ym(H, 1.1)); x.lineTo(i + (Ym(H, 0.7) - Ym(H, 1.1)), Ym(H, 1.1)); x.fill(); }
  x.fillStyle = '#4a4744'; x.fillRect(0, Ym(H, 0.12), W, H - Ym(H, 0.12));
  dirtGrad(x, W, H, 0.7, 0.2);
  return c;
}
// ロビーの床：大判の石（黒っぽく、つやのある）
export function atriumFloorTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  const n = 2, t = W / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = 44 + Math.floor(rnd() * 10);
    x.fillStyle = `rgb(${v},${v - 1},${v - 2})`; x.fillRect(i * t, j * t, t, t);
    for (let k = 0; k < 30; k++) { x.strokeStyle = `rgba(160,155,150,${0.04 + rnd() * 0.06})`; x.lineWidth = 1 + rnd() * 2; x.beginPath(); const sx = i * t + rnd() * t, sy = j * t + rnd() * t; x.moveTo(sx, sy); x.bezierCurveTo(sx + rnd() * 80 - 40, sy + rnd() * 80 - 40, sx + rnd() * 120 - 60, sy + rnd() * 120 - 60, sx + rnd() * 160 - 80, sy + rnd() * 160 - 80); x.stroke(); }
  }
  noise(x, W, H, 6);
  x.fillStyle = 'rgba(15,14,13,0.9)';
  for (let i = 0; i <= n; i++) { x.fillRect(i * t - 2, 0, 4, H); x.fillRect(0, i * t - 2, W, 4); }
  return c;
}


// ============================================================
// LIAR HOME（家具店のマップ）の絵。文字は英語だけ
// ============================================================
const HB = '#0b4ea2', HY = '#ffd21f';   // 店の青と黄色
// 床：明るいグレーの、みがいたコンクリート（4m角で繰り返し）
export function homeFloorTex() {
  const S = 512;
  const [c, x] = cv(S, S);
  x.fillStyle = '#c9c7c1'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    const px = rnd() * S, py = rnd() * S, r = 30 + rnd() * 110, v = rnd() < 0.5 ? 255 : 90;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, `rgba(${v},${v},${v - 6},0.05)`); g.addColorStop(1, `rgba(${v},${v},${v},0)`);
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  noise(x, S, S, 10);
  x.fillStyle = 'rgba(80,78,74,0.25)'; x.fillRect(0, 0, S, 2); x.fillRect(0, 0, 2, S);   // 目地
  return c;
}
// 倉庫の床：少し暗いコンクリートと、こすれ跡
export function wareFloorTex() {
  const S = 512;
  const [c, x] = cv(S, S);
  x.fillStyle = '#a3a19b'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 60; i++) {
    const px = rnd() * S, py = rnd() * S, r = 40 + rnd() * 120;
    const g = x.createRadialGradient(px, py, 0, px, py, r);
    g.addColorStop(0, 'rgba(60,58,52,0.07)'); g.addColorStop(1, 'rgba(60,58,52,0)');
    x.fillStyle = g; x.fillRect(0, 0, S, S);
  }
  noise(x, S, S, 14);
  x.strokeStyle = 'rgba(30,28,24,0.12)'; x.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI, l = 20 + rnd() * 90, px = rnd() * S, py = rnd() * S;
    x.lineWidth = 2 + rnd() * 4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke();
  }
  x.fillStyle = 'rgba(40,38,34,0.35)'; x.fillRect(0, 0, S, 3); x.fillRect(0, 0, 3, S);
  return c;
}
// 店の看板（自前のデザイン：青い帯に黄色い文字と家の形）
export function homeLogoTex() {
  const W = 1024, H = 256;
  const [c, x] = cv(W, H);
  x.fillStyle = HB; x.fillRect(0, 0, W, H);
  // 家の形
  x.fillStyle = HY;
  x.beginPath(); x.moveTo(70, 132); x.lineTo(150, 58); x.lineTo(230, 132); x.lineTo(206, 132); x.lineTo(206, 204); x.lineTo(94, 204); x.lineTo(94, 132); x.closePath(); x.fill();
  x.fillStyle = HB; x.fillRect(132, 150, 36, 54);
  x.fillStyle = HY; x.textBaseline = 'middle'; x.textAlign = 'left';
  x.font = `900 136px "Arial Black","Helvetica Neue",Arial,${FONT}`;
  x.fillText('LIAR', 262, 128);
  x.font = `800 136px "Helvetica Neue",Arial,${FONT}`;
  x.fillStyle = '#ffffff'; x.fillText('HOME', 610, 128);
  return c;
}
// 売り場の番号の看板（黄色い四角に番号、青い帯に名前）
export function sectionSignTex(n, label) {
  const W = 512, H = 256;
  const [c, x] = cv(W, H);
  x.fillStyle = HB; x.fillRect(0, 0, W, H);
  x.fillStyle = HY; x.fillRect(16, 16, 224, 224);
  x.fillStyle = '#111'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `900 150px "Arial Black",Arial,${FONT}`; x.fillText(String(n), 128, 136);
  x.fillStyle = HY; x.textAlign = 'left';
  let fs = 60; x.font = `900 ${fs}px ${FONT}`;
  while (x.measureText(label).width > 250 && fs > 24) { fs -= 4; x.font = `900 ${fs}px ${FONT}`; }
  x.fillText(label, 256, 128);
  return c;
}
// 倉庫の通路の番号（棚のはしの上）
export function aisleSignTex(n) {
  const W = 256, H = 256;
  const [c, x] = cv(W, H);
  x.fillStyle = HY; x.fillRect(0, 0, W, H);
  x.fillStyle = '#111'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `800 34px ${FONT}`; x.fillText('AISLE', W / 2, 46);
  x.font = `900 150px "Arial Black",Arial,${FONT}`; x.fillText(String(n), W / 2, 150);
  x.fillStyle = HB; x.fillRect(0, H - 34, W, 34);
  x.fillStyle = '#fff'; x.font = `800 22px ${FONT}`; x.fillText('BIN 01-24', W / 2, H - 17);
  return c;
}
// レジの番号の灯り
export function laneTex(n) {
  const W = 128, H = 128;
  const [c, x] = cv(W, H);
  x.fillStyle = '#121416'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `900 92px "Arial Black",Arial,${FONT}`; x.fillText(String(n), W / 2, 70);
  return c;
}
// 近道の看板・入口と出口の看板
export function homeSignTex(kind) {
  const W = 512, H = 192;
  const [c, x] = cv(W, H);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const arrow = (cx, cy, s, dir = 1) => {
    x.beginPath(); x.moveTo(cx + dir * s, cy); x.lineTo(cx, cy - s * 0.8); x.lineTo(cx, cy - s * 0.32); x.lineTo(cx - dir * s, cy - s * 0.32);
    x.lineTo(cx - dir * s, cy + s * 0.32); x.lineTo(cx, cy + s * 0.32); x.lineTo(cx, cy + s * 0.8); x.closePath(); x.fill();
  };
  if (kind === 'shortcut') {
    x.fillStyle = HB; x.fillRect(0, 0, W, H);
    x.fillStyle = HY; arrow(80, H / 2, 46);
    x.fillStyle = '#fff'; x.font = `900 64px ${FONT}`; x.fillText('SHORTCUT', 300, H / 2 + 4);
  } else if (kind === 'entrance' || kind === 'exit') {
    x.fillStyle = kind === 'exit' ? '#17924a' : HB; x.fillRect(0, 0, W, H);
    x.fillStyle = kind === 'exit' ? '#fff' : HY; arrow(80, H / 2, 46, kind === 'exit' ? -1 : 1);
    x.fillStyle = '#fff'; x.font = `900 76px ${FONT}`; x.fillText(kind === 'exit' ? 'EXIT' : 'ENTRANCE', 300, H / 2 + 4);
  } else if (kind === 'bistro') {
    x.fillStyle = HY; x.fillRect(0, 0, W, H);
    x.fillStyle = HB; x.font = `900 78px ${FONT}`; x.fillText('BISTRO', W / 2, 74);
    x.font = `800 40px ${FONT}`; x.fillText('HOT DOG  ¥80', W / 2, 146);
  } else if (kind === 'follow') {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
    x.fillStyle = HB; x.font = `900 52px ${FONT}`; x.fillText('FOLLOW THE ARROWS', W / 2, H / 2 + 2);
  } else if (kind === 'trays') {
    x.fillStyle = '#2b2d30'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#fff'; x.font = `900 60px ${FONT}`; x.fillText('TRAY RETURN', W / 2, H / 2 + 2);
  }
  return c;
}
// レストランのメニュー
export function menuBoardTex() {
  const W = 1024, H = 384;
  const [c, x] = cv(W, H);
  x.fillStyle = '#1b1d20'; x.fillRect(0, 0, W, H);
  x.fillStyle = HY; x.fillRect(0, 0, W, 70);
  x.fillStyle = HB; x.font = `900 48px ${FONT}`; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText('RESTAURANT', 34, 37);
  x.textAlign = 'right'; x.font = `800 30px ${FONT}`; x.fillText('OPEN 10:00 - 20:00', W - 34, 37);
  const items = [['MEATBALLS 15 PCS', '¥790'], ['MEATBALLS 8 PCS', '¥490'], ['SALMON PLATE', '¥990'], ['VEGGIE BALLS', '¥590'], ['CINNAMON BUN', '¥150'], ['COFFEE  (REFILL)', '¥100']];
  items.forEach(([n, pr], i) => {
    const col = i % 2, row = Math.floor(i / 2), px = 40 + col * 500, py = 128 + row * 86;
    x.textAlign = 'left'; x.fillStyle = '#f2f0ea'; x.font = `800 36px ${FONT}`; x.fillText(n, px, py);
    x.textAlign = 'right'; x.fillStyle = HY; x.font = `900 40px ${FONT}`; x.fillText(pr, px + 440, py);
  });
  return c;
}
// 額に入った絵（3種類。抽象的な形だけ）
export function artTex(k) {
  const W = 256, H = 320;
  const [c, x] = cv(W, H);
  x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, W, H);
  if (k === 0) {
    for (const [cx, cy, r, col] of [[90, 120, 70, '#e2734a'], [170, 190, 56, '#3d6fb0'], [110, 230, 34, '#e8c24a']]) { x.fillStyle = col; x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.fill(); }
  } else if (k === 1) {
    x.strokeStyle = '#2c4a3a'; x.lineWidth = 7;
    for (let i = 0; i < 9; i++) { x.beginPath(); x.moveTo(40, 50 + i * 26); x.bezierCurveTo(100, 20 + i * 26, 160, 90 + i * 26, 216, 50 + i * 26); x.stroke(); }
  } else {
    x.fillStyle = '#7a9a6a'; x.beginPath(); x.ellipse(128, 170, 40, 120, 0.3, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#5a7a4a'; x.beginPath(); x.ellipse(110, 170, 26, 100, -0.4, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#3a4a30'; x.lineWidth = 4; x.beginPath(); x.moveTo(128, 300); x.lineTo(118, 80); x.stroke();
  }
  return c;
}
// 床の矢印（白）
export function floorArrowTex() {
  const W = 256, H = 256;
  const [c, x] = cv(W, H);
  x.fillStyle = 'rgb(135,135,130)'; x.fillRect(0, 0, W, H);   // 通り道の色（main.js の HM.path と同じ）
  x.fillStyle = '#fbfbf8';
  x.beginPath(); x.moveTo(128, 18); x.lineTo(226, 128); x.lineTo(170, 128); x.lineTo(170, 236); x.lineTo(86, 236); x.lineTo(86, 128); x.lineTo(30, 128); x.closePath(); x.fill();
  return c;
}
// ---- LIAR HOME の飾り（いくつもの絵を1枚にまとめて、描く回数を減らす）----
// 天井からつるす売り場の案内板（上から順に8枚。1枚 512x128）
export const HOME_BOARDS = ['SOFAS & ARMCHAIRS', 'KITCHENS & DINING', 'LIVING ROOM STORAGE', 'BEDS & MATTRESSES',
  'WARDROBES', 'WORKSPACES', 'SELF-SERVE FURNITURE AREA', 'LOW PRICES EVERY DAY'];
export function homeBoardsTex() {
  const W = 512, H = 128;
  const [c, x] = cv(W, H * HOME_BOARDS.length);
  HOME_BOARDS.forEach((t, i) => {
    const y = i * H, last = i === HOME_BOARDS.length - 1;
    x.fillStyle = last ? HY : HB; x.fillRect(0, y, W, H);
    x.fillStyle = last ? HB : HY; x.fillRect(0, y + H - 16, W, 6);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    let fs = 58; x.font = `900 ${fs}px "Arial Black",Arial,${FONT}`;
    while (x.measureText(t).width > W - 56 && fs > 26) { fs -= 2; x.font = `900 ${fs}px "Arial Black",Arial,${FONT}`; }
    x.fillStyle = last ? HB : HY; x.fillText(t, W / 2, y + 52);
    x.fillStyle = last ? '#1b1d20' : '#ffffff'; x.font = `800 20px ${FONT}`;
    x.fillText(last ? 'NEW LOWER PRICES IN EVERY DEPARTMENT' : i === 6 ? 'PICK UP YOUR FLAT PACKS HERE' : 'SHOWROOM  ·  FOLLOW THE ARROWS', W / 2, y + 95);
  });
  return c;
}
// 値札（黄色。4列×2段、1枚 128x160）
export const HOME_TAGS = ['¥29,990', '¥39,990', '¥19,990', '¥7,990', '¥1,290', '¥499', '¥2,490', 'NEW'];
export function priceTagsTex() {
  const W = 128, H = 160;
  const [c, x] = cv(W * 4, H * 2);
  HOME_TAGS.forEach((t, i) => {
    const ox = (i % 4) * W, oy = Math.floor(i / 4) * H, isNew = t === 'NEW';
    x.fillStyle = isNew ? '#d8231f' : HY; x.fillRect(ox + 4, oy + 4, W - 8, H - 8);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    if (isNew) {
      x.fillStyle = '#fff'; x.font = `900 46px "Arial Black",Arial,${FONT}`; x.fillText('NEW', ox + W / 2, oy + 64);
      x.font = `800 17px ${FONT}`; x.fillText('LOWER PRICE', ox + W / 2, oy + 112);
      return;
    }
    x.fillStyle = '#1b1d20'; x.fillRect(ox + 4, oy + 4, W - 8, 30);
    x.fillStyle = HY; x.font = `800 17px ${FONT}`; x.fillText('PRICE', ox + W / 2, oy + 20);
    x.fillStyle = '#111'; let fs = 34; x.font = `900 ${fs}px "Arial Black",Arial,${FONT}`;
    while (x.measureText(t).width > W - 18 && fs > 16) { fs -= 2; x.font = `900 ${fs}px "Arial Black",Arial,${FONT}`; }
    x.fillText(t, ox + W / 2, oy + 74);
    // 品番と、しま模様（バーコードのつもり）
    x.font = `700 12px ${FONT}`; x.fillText('ART. ' + (102 + i * 37) + '.' + (310 + i * 13) + '.' + (17 + i), ox + W / 2, oy + 104);
    for (let k = 0; k < 26; k++) { const w = 1 + ((k * 7 + i) % 3); x.fillRect(ox + 20 + k * 3.4, oy + 118, w, 26); }
  });
  return c;
}
// 額に入った絵（3列×2段、1枚 256x320。0〜2 は artTex と同じ絵）
export function artAtlasTex() {
  const W = 256, H = 320;
  const [c, x] = cv(W * 3, H * 2);
  for (let k = 0; k < 3; k++) x.drawImage(artTex(k), k * W, 0);
  const cell = (k, fn) => { x.save(); x.translate((k % 3) * W, Math.floor(k / 3) * H); x.fillStyle = '#f4f1ea'; x.fillRect(0, 0, W, H); fn(); x.restore(); };
  cell(3, () => {   // 色の帯
    for (const [y, h, col] of [[30, 110, '#c9603d'], [150, 60, '#e9b44c'], [220, 70, '#2f5d7c']]) { x.fillStyle = col; x.fillRect(28, y, W - 56, h); }
  });
  cell(4, () => {   // 山と太陽
    x.fillStyle = '#dfe6e3'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#f1b24a'; x.beginPath(); x.arc(170, 100, 36, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#5f7f76'; x.beginPath(); x.moveTo(0, 250); x.lineTo(90, 130); x.lineTo(170, 230); x.lineTo(256, 150); x.lineTo(256, 320); x.lineTo(0, 320); x.fill();
    x.fillStyle = '#34514c'; x.beginPath(); x.moveTo(0, 300); x.lineTo(70, 220); x.lineTo(150, 290); x.lineTo(220, 240); x.lineTo(256, 270); x.lineTo(256, 320); x.lineTo(0, 320); x.fill();
  });
  cell(5, () => {   // 線でかいた葉っぱ
    x.strokeStyle = '#1f2a24'; x.lineWidth = 4;
    for (let i = 0; i < 3; i++) {
      x.save(); x.translate(128, 300); x.rotate((i - 1) * 0.45);
      x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -230); x.stroke();
      for (let j = 1; j < 9; j++) { x.beginPath(); x.moveTo(0, -j * 24); x.quadraticCurveTo(30, -j * 24 - 10, 46, -j * 24 - 30); x.moveTo(0, -j * 24); x.quadraticCurveTo(-30, -j * 24 - 10, -46, -j * 24 - 30); x.stroke(); }
      x.restore();
    }
  });
  return c;
}

// ============================================================
// 施設マップの細かい作り
// ============================================================
// しみ・よごれ（すきとおった絵。4列×4段、1枚 256x256）。番号は main.js の DEC と同じ
//  0 しみ 1 天井の水じみ 2 油 3 タイヤのあと 4 ひび 5 こすれ 6 落ち葉 7 砂・ほこり
//  8 水たまり 9 紙吹雪 10 こぼれた飲み物 11 足あと 12 壁の下のよごれ 13 さびのたれ 14 白い矢印 15 床のテープ
export function labDecalTex() {
  const S = 256;
  const [c, x] = cv(S * 4, S * 4);
  let sd = 991;
  const r = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  const cell = (k, fn) => { x.save(); x.translate((k % 4) * S, Math.floor(k / 4) * S); x.beginPath(); x.rect(0, 0, S, S); x.clip(); fn(); x.restore(); };
  const blob = (cx, cy, rad, col, n = 14, soft = 0.55) => {
    for (let i = 0; i < n; i++) {
      const a = r() * Math.PI * 2, d = r() * rad * 0.5, rr = rad * (0.35 + r() * 0.45);
      const gx = cx + Math.cos(a) * d, gy = cy + Math.sin(a) * d;
      const g = x.createRadialGradient(gx, gy, 0, gx, gy, rr);
      g.addColorStop(0, col); g.addColorStop(soft, col.replace(/[\d.]+\)$/, (m) => (parseFloat(m) * 0.6) + ')')); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
      x.fillStyle = g; x.beginPath(); x.arc(gx, gy, rr, 0, Math.PI * 2); x.fill();
    }
  };
  cell(0, () => blob(128, 128, 110, 'rgba(70,52,24,0.42)', 18));
  cell(1, () => {
    blob(128, 128, 90, 'rgba(120,92,40,0.22)', 10);
    for (const [rad, a] of [[96, 0.5], [70, 0.35], [44, 0.25]]) { x.strokeStyle = `rgba(110,80,30,${a})`; x.lineWidth = 5; x.beginPath(); x.ellipse(128, 128, rad, rad * 0.85, r(), 0, Math.PI * 2); x.stroke(); }
  });
  cell(2, () => { blob(128, 128, 105, 'rgba(8,8,10,0.6)', 16, 0.7); blob(110, 140, 40, 'rgba(30,26,40,0.5)', 5); });
  cell(3, () => {
    for (const o of [-38, 38]) {
      x.strokeStyle = 'rgba(15,15,15,0.5)'; x.lineWidth = 22;
      x.beginPath(); x.moveTo(128 + o - 60, 256); x.bezierCurveTo(128 + o - 30, 160, 128 + o + 40, 90, 128 + o + 20, 0); x.stroke();
    }
  });
  cell(4, () => {
    x.strokeStyle = 'rgba(20,20,20,0.6)'; x.lineCap = 'round';
    const crack = (px, py, a, len, w) => {
      if (len < 10 || w < 0.6) return;
      const nx = px + Math.cos(a) * len, ny = py + Math.sin(a) * len;
      x.lineWidth = w; x.beginPath(); x.moveTo(px, py); x.lineTo(nx, ny); x.stroke();
      crack(nx, ny, a + (r() - 0.5) * 0.9, len * 0.8, w * 0.85);
      if (r() < 0.45) crack(nx, ny, a + (r() < 0.5 ? 0.9 : -0.9), len * 0.55, w * 0.6);
    };
    crack(20, 140, -0.2, 40, 4); crack(128, 128, 2.2, 30, 3);
  });
  cell(5, () => { for (let i = 0; i < 14; i++) { x.strokeStyle = `rgba(30,30,30,${0.05 + r() * 0.1})`; x.lineWidth = 2 + r() * 5; const y = 40 + r() * 176, x0 = 20 + r() * 80; x.beginPath(); x.moveTo(x0, y); x.quadraticCurveTo(x0 + 60, y - 10 + r() * 20, x0 + 80 + r() * 90, y + (r() - 0.5) * 30); x.stroke(); } });
  cell(6, () => {
    for (let i = 0; i < 26; i++) {
      const px = 20 + r() * 216, py = 20 + r() * 216, a = r() * Math.PI * 2, L = 14 + r() * 16;
      x.save(); x.translate(px, py); x.rotate(a);
      x.fillStyle = ['rgba(120,80,30,0.95)', 'rgba(150,110,40,0.95)', 'rgba(90,70,30,0.95)', 'rgba(110,120,50,0.9)'][i % 4];
      x.beginPath(); x.ellipse(0, 0, L, L * 0.45, 0, 0, Math.PI * 2); x.fill();
      x.strokeStyle = 'rgba(60,40,15,0.8)'; x.lineWidth = 1.5; x.beginPath(); x.moveTo(-L, 0); x.lineTo(L, 0); x.stroke();
      x.restore();
    }
  });
  cell(7, () => { blob(128, 128, 100, 'rgba(120,100,70,0.3)', 12); for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(${90 + r() * 60},${70 + r() * 50},${40 + r() * 30},${0.4 + r() * 0.5})`; const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 100; x.fillRect(128 + Math.cos(a) * d, 128 + Math.sin(a) * d, 2 + r() * 2, 2 + r() * 2); } });
  cell(8, () => blob(128, 128, 112, 'rgba(40,50,60,0.55)', 20, 0.85));
  cell(9, () => { for (let i = 0; i < 160; i++) { x.fillStyle = ['#ff3d8b', '#33d6ff', '#ffe23a', '#9b5cff', '#ffffff', '#4dff88'][i % 6]; x.save(); const a = r() * Math.PI * 2, d = Math.sqrt(r()) * 116; x.translate(128 + Math.cos(a) * d, 128 + Math.sin(a) * d); x.rotate(r() * 3); x.fillRect(-4, -2.5, 8, 5); x.restore(); } });
  cell(10, () => { blob(128, 128, 100, 'rgba(150,40,90,0.45)', 14, 0.8); blob(80, 90, 30, 'rgba(150,40,90,0.4)', 4); });
  cell(11, () => {
    for (let i = 0; i < 6; i++) {
      const y = 230 - i * 40, xx = 128 + (i % 2 ? 22 : -22);
      x.fillStyle = 'rgba(25,22,18,0.4)';
      x.beginPath(); x.ellipse(xx, y, 11, 17, 0, 0, Math.PI * 2); x.fill();
      x.beginPath(); x.ellipse(xx, y + 22, 8, 8, 0, 0, Math.PI * 2); x.fill();
    }
  });
  cell(12, () => { const g = x.createLinearGradient(0, 256, 0, 0); g.addColorStop(0, 'rgba(40,32,20,0.55)'); g.addColorStop(0.35, 'rgba(40,32,20,0.25)'); g.addColorStop(1, 'rgba(40,32,20,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 256); for (let i = 0; i < 8; i++) { x.fillStyle = 'rgba(40,32,20,0.18)'; x.fillRect(r() * 240, 120 + r() * 60, 6 + r() * 10, 136); } });
  cell(13, () => { for (let i = 0; i < 6; i++) { const px = 40 + r() * 170, w = 6 + r() * 14, len = 90 + r() * 160; const g = x.createLinearGradient(0, 0, 0, len); g.addColorStop(0, 'rgba(120,60,20,0.65)'); g.addColorStop(1, 'rgba(120,60,20,0)'); x.fillStyle = g; x.fillRect(px, 0, w, len); } });
  cell(14, () => {
    x.fillStyle = 'rgba(245,245,240,0.92)';
    x.beginPath(); x.moveTo(128, 10); x.lineTo(220, 110); x.lineTo(160, 110); x.lineTo(160, 246); x.lineTo(96, 246); x.lineTo(96, 110); x.lineTo(36, 110); x.closePath(); x.fill();
    x.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.6})`; x.fillRect(r() * 256, r() * 256, 2 + r() * 6, 2 + r() * 4); }
    x.globalCompositeOperation = 'source-over';
  });
  cell(15, () => { x.fillStyle = 'rgba(25,25,28,0.95)'; x.fillRect(0, 104, 256, 48); x.fillStyle = 'rgba(70,70,75,0.9)'; x.fillRect(0, 124, 256, 6); x.fillStyle = 'rgba(230,180,30,0.9)'; x.fillRect(0, 100, 256, 5); x.fillRect(0, 151, 256, 5); });
  return c;
}
// 施設の小さな看板・ポスター・番号（文字は英語だけ。4列×8段、1枚 256x128）。番号は main.js の SG と同じ
export const LAB_SIGNS = ['WARD A', 'WARD B', 'WARD C', 'WAITING AREA', 'NO DIVING', 'DEPTH 1.2 M', 'DEPTH 2.0 M', 'LIFEGUARD',
  'P-01', 'P-02', 'P-03', 'P-04', 'P-05', 'P-06', 'LEVEL B2', 'EXIT',
  'SPEED 10', 'FIRE HOSE', 'DJ NIGHT', 'DANCE', 'PARTY', 'NO SMOKING', 'LEVEL 0', 'MAINTENANCE',
  'HAND HYGIENE', 'UNTITLED', 'HAZARD HEAD', 'STACK', 'CCTV', 'PHARMACY', 'RADIOLOGY', 'PILLAR'];
export function labSignsTex() {
  const W = 256, H = 128;
  const [c, x] = cv(W * 4, H * 8);
  const fit = (t, max, fs, wt = 900) => { x.font = `${wt} ${fs}px "Arial Black",Arial,${FONT}`; while (x.measureText(t).width > max && fs > 12) { fs -= 2; x.font = `${wt} ${fs}px "Arial Black",Arial,${FONT}`; } };
  LAB_SIGNS.forEach((t, i) => {
    x.save(); x.translate((i % 4) * W, Math.floor(i / 4) * H);
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const plate = (bg, fg, bd) => { x.fillStyle = bg; x.fillRect(0, 0, W, H); if (bd) { x.strokeStyle = bd; x.lineWidth = 8; x.strokeRect(6, 6, W - 12, H - 12); } x.fillStyle = fg; };
    if (i <= 3 || i === 29 || i === 30) {   // 病院の案内（青）
      plate('#1f5fa8', '#fff'); fit(t, W - 40, 50); x.fillText(t, W / 2, 56);
      x.fillStyle = '#9fc4ef'; x.fillRect(20, 96, W - 40, 6);
    } else if (i === 4) { plate('#f4f4f2', '#c8221a', '#c8221a'); fit(t, W - 40, 50); x.fillText(t, W / 2, 50); x.font = `800 18px ${FONT}`; x.fillStyle = '#333'; x.fillText('SHALLOW WATER', W / 2, 96); }
    else if (i === 5 || i === 6) { plate('#2a6fb0', '#fff'); fit(t, W - 30, 54); x.fillText(t, W / 2, H / 2 + 4); }
    else if (i === 7) { plate('#d8231f', '#fff'); fit(t, W - 30, 50); x.fillText(t, W / 2, H / 2 + 4); }
    else if (i >= 8 && i <= 13) { plate('#232528', '#f2bd12'); x.fillRect(0, 0, W, 14); x.fillStyle = '#f2bd12'; fit(t, W - 30, 78); x.fillText(t, W / 2, H / 2 + 10); }
    else if (i === 14 || i === 31) { plate('#f2bd12', '#111'); fit(i === 14 ? t : 'B2', W - 30, 70); x.fillText(i === 14 ? t : 'B2', W / 2, H / 2 + 4); }
    else if (i === 15) { plate('#17924a', '#fff'); fit('EXIT', 150, 70); x.fillText('EXIT', 150, H / 2 + 4); x.beginPath(); x.moveTo(30, 64); x.lineTo(70, 30); x.lineTo(70, 98); x.closePath(); x.fill(); }
    else if (i === 16) { plate('#f4f4f2', '#111'); x.strokeStyle = '#c8221a'; x.lineWidth = 12; x.beginPath(); x.arc(64, 64, 48, 0, Math.PI * 2); x.stroke(); fit('10', 60, 52); x.fillText('10', 64, 68); x.font = `800 28px ${FONT}`; x.fillText('KM/H', 180, 66); }
    else if (i === 17) { plate('#c8221a', '#fff', '#fff'); fit(t, W - 40, 50); x.fillText(t, W / 2, H / 2 + 4); }
    else if (i >= 18 && i <= 20) {   // パーティーのポスター
      const g = x.createLinearGradient(0, 0, W, H); g.addColorStop(0, ['#3a0d5e', '#0d2a5e', '#5e0d3a'][i - 18]); g.addColorStop(1, '#09090c'); x.fillStyle = g; x.fillRect(0, 0, W, H);
      x.shadowColor = ['#ff3d8b', '#33d6ff', '#ffe23a'][i - 18]; x.shadowBlur = 16; x.fillStyle = '#fff'; fit(t, W - 30, 60); x.fillText(t, W / 2, 54);
      x.shadowBlur = 0; x.font = `800 16px ${FONT}`; x.fillStyle = x.shadowColor; x.fillText('FRI · SAT  22:00 — LATE', W / 2, 104);
    } else if (i === 21) { plate('#f4f4f2', '#c8221a', '#c8221a'); x.lineWidth = 9; x.strokeStyle = '#c8221a'; x.beginPath(); x.arc(56, 64, 38, 0, Math.PI * 2); x.moveTo(29, 37); x.lineTo(83, 91); x.stroke(); fit(t, 150, 32); x.fillText(t, 168, 66); }
    else if (i === 22) { plate('#c9b55a', '#5a4a1a'); fit(t, W - 40, 56); x.fillText(t, W / 2, H / 2 + 4); }
    else if (i === 23) { plate('#e9e7df', '#333', '#333'); fit(t, W - 40, 40); x.fillText(t, W / 2, 50); x.font = `700 18px ${FONT}`; x.fillText('AUTHORIZED PERSONNEL', W / 2, 92); }
    else if (i === 24) { plate('#ffffff', '#2c8a8f', '#2c8a8f'); fit(t, W - 40, 40); x.fillText(t, W / 2, 50); x.font = `700 17px ${FONT}`; x.fillStyle = '#444'; x.fillText('CLEAN HANDS SAVE LIVES', W / 2, 92); }
    else if (i >= 25 && i <= 27) {   // 美術品の説明プレート
      plate('#f1efe9', '#1b1b1b'); x.textAlign = 'left'; x.font = `900 28px ${FONT}`; x.fillText(t, 22, 40);
      x.font = `600 16px ${FONT}`; x.fillStyle = '#555'; x.fillText(['MIXED MEDIA, 2019', 'FIBERGLASS, 2021', 'PAINTED STEEL, 2018'][i - 25], 22, 76);
      x.fillRect(22, 98, 120, 3);
    } else if (i === 28) { plate('#f2bd12', '#111'); x.fillRect(20, 40, 56, 40); x.beginPath(); x.moveTo(76, 52); x.lineTo(96, 42); x.lineTo(96, 78); x.lineTo(76, 68); x.fill(); fit('CCTV', 130, 40); x.fillText('CCTV', 172, 48); x.font = `800 14px ${FONT}`; x.fillText('IN OPERATION', 172, 90); }
    x.restore();
  });
  return c;
}

// ============================================================
// 草原（屋外）の絵
// ============================================================
// くり返して貼るので、はしで切れないように、はみ出した分は反対側にも描く
function wrapDraw(S, px, py, rad, fn) {
  for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
    if (px + ox + rad < 0 || px + ox - rad > S || py + oy + rad < 0 || py + oy - rad > S) continue;
    fn(px + ox, py + oy);
  }
}
function mrnd(sd) { let s = sd; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; }
// 草：上から見た短い草（6m でくり返す）。濃い所・明るい所・クローバー・小さな花
export function grassTex() {
  const S = 512, r = mrnd(4711);
  const [c, x] = cv(S, S);
  x.fillStyle = '#6c8f3e'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 46; i++) {
    const px = r() * S, py = r() * S, rad = 40 + r() * 120, k = r();
    const col = k < 0.45 ? 'rgba(48,82,30,0.28)' : k < 0.8 ? 'rgba(150,170,70,0.22)' : 'rgba(120,120,60,0.2)';
    wrapDraw(S, px, py, rad, (qx, qy) => { const g = x.createRadialGradient(qx, qy, 0, qx, qy, rad); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); x.fillStyle = g; x.fillRect(qx - rad, qy - rad, rad * 2, rad * 2); });
  }
  // 草の葉（短い線）
  x.lineCap = 'round';
  for (let i = 0; i < 9000; i++) {
    const px = r() * S, py = r() * S, a = r() * Math.PI * 2, l = 3 + r() * 7, k = r();
    const g = Math.round(95 + r() * 70), rr = Math.round(g * (0.45 + 0.3 * r())), b = Math.round(g * (0.25 + 0.15 * r()));
    x.strokeStyle = k < 0.12 ? `rgba(${rr + 60},${g + 40},${b + 20},0.55)` : `rgba(${rr},${g},${b},0.5)`;
    x.lineWidth = 1 + r() * 1.4;
    wrapDraw(S, px, py, l, (qx, qy) => { x.beginPath(); x.moveTo(qx, qy); x.lineTo(qx + Math.cos(a) * l, qy + Math.sin(a) * l); x.stroke(); });
  }
  // クローバーの小さなかたまり
  for (let i = 0; i < 40; i++) {
    const px = r() * S, py = r() * S;
    for (let j = 0; j < 9; j++) {
      const qx0 = px + (r() - 0.5) * 22, qy0 = py + (r() - 0.5) * 22;
      wrapDraw(S, qx0, qy0, 4, (qx, qy) => { x.fillStyle = 'rgba(70,110,45,0.7)'; for (let k = 0; k < 3; k++) { const a = k * 2.1 + j; x.beginPath(); x.arc(qx + Math.cos(a) * 2.2, qy + Math.sin(a) * 2.2, 2.2, 0, 7); x.fill(); } });
    }
  }
  // 小さな花（白・黄・うす紫）
  for (let i = 0; i < 70; i++) {
    const px = r() * S, py = r() * S, k = r();
    x.fillStyle = k < 0.5 ? 'rgba(245,245,235,0.9)' : k < 0.8 ? 'rgba(240,210,70,0.9)' : 'rgba(190,170,230,0.9)';
    wrapDraw(S, px, py, 3, (qx, qy) => { x.beginPath(); x.arc(qx, qy, 1.6 + r() * 1.2, 0, 7); x.fill(); });
  }
  noise(x, S, S, 16, false);
  return c;
}
// アスファルト：細かい粒・つぎはぎ・ひび（4m でくり返す）
export function asphaltTex() {
  const S = 256, r = mrnd(733);
  const [c, x] = cv(S, S);
  x.fillStyle = '#4b4c4e'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 10; i++) {
    const px = r() * S, py = r() * S, w = 30 + r() * 70, h = 20 + r() * 50, v = r() < 0.5 ? 'rgba(30,30,32,0.35)' : 'rgba(110,110,108,0.18)';
    wrapDraw(S, px, py, Math.max(w, h), (qx, qy) => { x.fillStyle = v; x.fillRect(qx, qy, w, h); });
  }
  for (let i = 0; i < 2600; i++) { const v = Math.round(40 + r() * 110); x.fillStyle = `rgba(${v},${v},${v - 4},0.55)`; x.fillRect(r() * S, r() * S, 1 + r() * 1.5, 1 + r() * 1.5); }
  x.strokeStyle = 'rgba(15,15,16,0.55)'; x.lineWidth = 1;
  for (let i = 0; i < 6; i++) {
    let px = r() * S, py = r() * S;
    x.beginPath(); x.moveTo(px, py);
    for (let j = 0; j < 8; j++) { px += (r() - 0.5) * 30; py += (r() - 0.3) * 22; x.lineTo(px, py); }
    x.stroke();
  }
  noise(x, S, S, 18);
  return c;
}
// 砂利の小道（2.5m でくり返す）
export function gravelTex() {
  const S = 256, r = mrnd(919);
  const [c, x] = cv(S, S);
  x.fillStyle = '#9a8f7c'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 2400; i++) {
    const px = r() * S, py = r() * S, rad = 1 + r() * 3.2, v = Math.round(100 + r() * 110);
    wrapDraw(S, px, py, rad, (qx, qy) => {
      x.fillStyle = `rgba(${v + 8},${v},${v - 14},0.9)`; x.beginPath(); x.ellipse(qx, qy, rad, rad * (0.6 + r() * 0.4), r() * 3, 0, 7); x.fill();
      x.fillStyle = 'rgba(40,34,26,0.25)'; x.beginPath(); x.ellipse(qx + 0.6, qy + 0.8, rad, rad * 0.5, 0, 0, Math.PI); x.fill();
    });
  }
  noise(x, S, S, 14);
  return c;
}
// 石の敷石（鐘楼の広場。4m でくり返す）
export function paverTex() {
  const S = 512, r = mrnd(2027);
  const [c, x] = cv(S, S);
  x.fillStyle = '#6e6a63'; x.fillRect(0, 0, S, S);
  const rows = 16, rh = S / rows;
  for (let j = 0; j < rows; j++) {
    const off = (j % 2) * (rh * 0.9);
    for (let i = -1; i < 10; i++) {
      const w = rh * 1.8, px = off + i * w, v = Math.round(150 + r() * 45), t = r() * 14 - 7;
      x.fillStyle = `rgb(${v + t},${v - 4},${v - 12 - t})`;
      x.fillRect(px + 2, j * rh + 2, w - 4, rh - 4);
      x.fillStyle = 'rgba(255,255,255,0.08)'; x.fillRect(px + 2, j * rh + 2, w - 4, 3);
      x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(px + 2, j * rh + rh - 5, w - 4, 3);
    }
  }
  for (let i = 0; i < 30; i++) {
    const px = r() * S, py = r() * S, rad = 20 + r() * 50;
    wrapDraw(S, px, py, rad, (qx, qy) => { const g = x.createRadialGradient(qx, qy, 0, qx, qy, rad); g.addColorStop(0, 'rgba(60,70,40,0.16)'); g.addColorStop(1, 'rgba(60,70,40,0)'); x.fillStyle = g; x.fillRect(qx - rad, qy - rad, rad * 2, rad * 2); });
  }
  noise(x, S, S, 16);
  return c;
}
// 家の下見板（横に重ねた板。色は素材の色で付ける。横2m・縦1.6m でくり返す）
export function sidingTex() {
  const S = 256, r = mrnd(55);
  const [c, x] = cv(S, S);
  x.fillStyle = '#efefec'; x.fillRect(0, 0, S, S);
  const n = 8, bh = S / n;
  for (let j = 0; j < n; j++) {
    const y0 = j * bh;
    const g = x.createLinearGradient(0, y0, 0, y0 + bh);
    g.addColorStop(0, 'rgba(255,255,255,0.0)'); g.addColorStop(0.75, 'rgba(0,0,0,0.04)'); g.addColorStop(0.92, 'rgba(0,0,0,0.16)'); g.addColorStop(1, 'rgba(0,0,0,0.5)');
    x.fillStyle = g; x.fillRect(0, y0, S, bh);
    x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(0, y0, S, 1.5);
    // 板のつなぎ目
    const jx = r() * S;
    x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(jx, y0, 1.5, bh);
    // 木目とペンキのはがれ
    for (let k = 0; k < 14; k++) { x.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.03})`; x.fillRect(r() * S, y0 + r() * bh, 10 + r() * 40, 1); }
    if (r() < 0.4) { x.fillStyle = 'rgba(120,110,95,0.25)'; x.fillRect(r() * S, y0 + bh * 0.3, 4 + r() * 10, 2 + r() * 3); }
  }
  // 下の方は雨のはね返りで少しよごれる（縦方向のくり返しは1.6m なので弱く）
  noise(x, S, S, 8);
  return c;
}
// 屋根のこけら板（アスファルトシングル。1.5m でくり返す。色は素材の色で）
export function shingleTex() {
  const S = 256, r = mrnd(808);
  const [c, x] = cv(S, S);
  x.fillStyle = '#8a8a8a'; x.fillRect(0, 0, S, S);
  const rows = 8, rh = S / rows;
  for (let j = 0; j < rows; j++) {
    const off = (j % 2) * 16;
    for (let i = -1; i < 9; i++) {
      const v = Math.round(120 + r() * 70), px = off + i * 32;
      x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(px + 1, j * rh, 30, rh - 1);
      x.fillStyle = 'rgba(0,0,0,0.45)'; x.fillRect(px + 1, j * rh + rh - 4, 30, 3);
    }
  }
  for (let i = 0; i < 1500; i++) { x.fillStyle = `rgba(0,0,0,${r() * 0.25})`; x.fillRect(r() * S, r() * S, 1.5, 1.5); }
  // こけ・よごれ
  for (let i = 0; i < 8; i++) {
    const px = r() * S, py = r() * S, rad = 14 + r() * 30;
    wrapDraw(S, px, py, rad, (qx, qy) => { const g = x.createRadialGradient(qx, qy, 0, qx, qy, rad); g.addColorStop(0, 'rgba(70,80,40,0.25)'); g.addColorStop(1, 'rgba(70,80,40,0)'); x.fillStyle = g; x.fillRect(qx - rad, qy - rad, rad * 2, rad * 2); });
  }
  noise(x, S, S, 12);
  return c;
}
// 家の中の壁紙（小さな模様。横1m・縦2.9m）
export function wallpaperTex() {
  const W = 256, H = 512, r = mrnd(31);
  const [c, x] = cv(W, H);
  x.fillStyle = '#e7dfcc'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? 'rgba(160,130,90,0.08)' : 'rgba(255,255,255,0.12)'; x.fillRect(i * 32, 0, 16, H); }
  for (let j = 0; j < 16; j++) for (let i = 0; i < 4; i++) {
    const px = i * 64 + (j % 2) * 32 + 16, py = j * 32 + 16;
    x.fillStyle = 'rgba(150,110,80,0.22)';
    for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2; x.beginPath(); x.ellipse(px + Math.cos(a) * 4, py + Math.sin(a) * 4, 3.5, 2, a, 0, 7); x.fill(); }
  }
  noise(x, W, H, 7);
  return c;
}
// 木の床（板の幅15cm。2m でくり返す）
export function plankTex() {
  const S = 256, r = mrnd(642);
  const [c, x] = cv(S, S);
  const n = 13, pw = S / n;
  for (let i = 0; i < n; i++) {
    let y = -r() * S;
    while (y < S) {
      const len = 70 + r() * 120, v = r();
      x.fillStyle = `rgb(${Math.round(150 + v * 40)},${Math.round(104 + v * 30)},${Math.round(64 + v * 22)})`;
      x.fillRect(i * pw, y, pw, len);
      for (let k = 0; k < 6; k++) { x.fillStyle = `rgba(80,50,25,${0.08 + r() * 0.1})`; x.fillRect(i * pw + r() * pw, y, 1, len); }
      x.fillStyle = 'rgba(40,25,12,0.6)'; x.fillRect(i * pw, y, pw, 1.5);
      y += len;
    }
    x.fillStyle = 'rgba(40,25,12,0.55)'; x.fillRect(i * pw, 0, 1.2, S);
  }
  noise(x, S, S, 10);
  return c;
}
// 外周のコンクリートの壁（横6m・縦8m）：型わくの線・セパ穴・雨のすじ・下のこけ
export function concreteWallTex() {
  const W = 512, H = 512, r = mrnd(4242);
  const [c, x] = cv(W, H);
  x.fillStyle = '#b9b09d'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 40; i++) {
    const px = r() * W, py = r() * H, rad = 30 + r() * 90, k = r();
    const col = k < 0.5 ? 'rgba(90,84,70,0.12)' : 'rgba(230,225,210,0.14)';
    wrapDraw(W, px, py, rad, (qx, qy) => { const g = x.createRadialGradient(qx, qy, 0, qx, qy, rad); g.addColorStop(0, col); g.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); x.fillStyle = g; x.fillRect(qx - rad, qy - rad, rad * 2, rad * 2); });
  }
  noise(x, W, H, 20);
  // 型わくの継ぎ目（横の線）と、パネルの縦の線
  for (let j = 1; j < 4; j++) { x.fillStyle = 'rgba(70,64,52,0.35)'; x.fillRect(0, j * H / 4, W, 2); x.fillStyle = 'rgba(255,255,255,0.15)'; x.fillRect(0, j * H / 4 + 2, W, 1); }
  x.fillStyle = 'rgba(70,64,52,0.4)'; x.fillRect(0, 0, 2, H);
  // セパ穴
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const px = (i + 0.5) * W / 4, py = (j + 0.5) * H / 4;
    x.fillStyle = 'rgba(60,55,45,0.55)'; x.beginPath(); x.arc(px, py, 4, 0, 7); x.fill();
    x.fillStyle = 'rgba(255,255,255,0.2)'; x.beginPath(); x.arc(px + 1, py + 1, 4, 0, Math.PI); x.fill();
  }
  // 雨のすじ（上から）
  for (let i = 0; i < 26; i++) {
    const px = r() * W, l = 60 + r() * 260, w = 2 + r() * 10;
    const g = x.createLinearGradient(0, 0, 0, l); g.addColorStop(0, 'rgba(70,62,48,0.3)'); g.addColorStop(1, 'rgba(70,62,48,0)');
    x.fillStyle = g; x.fillRect(px, 0, w, l);
  }
  // 地面に近い所のよごれとこけ（テクスチャの下）
  const g = x.createLinearGradient(0, H * 0.82, 0, H); g.addColorStop(0, 'rgba(80,90,50,0)'); g.addColorStop(1, 'rgba(70,82,40,0.45)');
  x.fillStyle = g; x.fillRect(0, H * 0.82, W, H * 0.18);
  return c;
}
// 鐘楼のレンガ（2m 四方でくり返す）
export function brickTex() {
  const S = 256, r = mrnd(1777);
  const [c, x] = cv(S, S);
  x.fillStyle = '#b4ab9b'; x.fillRect(0, 0, S, S);
  const rows = 26, rh = S / rows, bw = rh * 3;
  for (let j = 0; j < rows; j++) {
    const off = (j % 2) * bw / 2;
    for (let i = -1; i < S / bw + 1; i++) {
      const v = r(), px = off + i * bw;
      x.fillStyle = `rgb(${Math.round(128 + v * 50)},${Math.round(58 + v * 26)},${Math.round(42 + v * 18)})`;
      x.fillRect(px + 1, j * rh + 1, bw - 2, rh - 2);
      if (r() < 0.15) { x.fillStyle = 'rgba(30,20,15,0.25)'; x.fillRect(px + 1, j * rh + 1, bw - 2, rh - 2); }
    }
  }
  noise(x, S, S, 18);
  return c;
}
// 空（ドームの内側に貼る）：下が地平線、上が天頂。遠くの青い丘・雲
export function skyTex() {
  const W = 1024, H = 512, r = mrnd(6060);
  const [c, x] = cv(W, H);
  let g = x.createLinearGradient(0, H, 0, 0);
  g.addColorStop(0, '#c9d6df'); g.addColorStop(0.08, '#b9cddd'); g.addColorStop(0.3, '#8fb2d3'); g.addColorStop(0.7, '#5f8fc4'); g.addColorStop(1, '#4b7fbb');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // 雲（横に流れる白いかたまり）
  for (let i = 0; i < 46; i++) {
    const px = r() * W, py = H * (0.18 + r() * 0.55), sz = 20 + r() * 60, n = 6 + Math.floor(r() * 8);
    for (let k = 0; k < n; k++) {
      const qx0 = px + (r() - 0.5) * sz * 3, qy0 = py + (r() - 0.5) * sz * 0.5, rad = sz * (0.4 + r() * 0.6);
      for (const ox of [-W, 0, W]) {
        const qx = qx0 + ox; if (qx + rad < 0 || qx - rad > W) continue;
        const cg = x.createRadialGradient(qx, qy0, 0, qx, qy0, rad);
        cg.addColorStop(0, 'rgba(255,255,255,0.42)'); cg.addColorStop(0.6, 'rgba(248,250,252,0.2)'); cg.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = cg; x.beginPath(); x.ellipse(qx, qy0, rad, rad * 0.55, 0, 0, 7); x.fill();
      }
    }
  }
  // 遠くの丘（2段。かすんだ青緑）と、地平線のもや
  const hills = (base, amp, col, seed) => {
    const rr = mrnd(seed);
    const ph = [rr() * 6, rr() * 6, rr() * 6];
    x.fillStyle = col; x.beginPath(); x.moveTo(0, H);
    for (let i = 0; i <= W; i += 4) {
      const t = (i / W) * Math.PI * 2;
      const y = base + amp * (0.55 * Math.sin(t * 2 + ph[0]) + 0.3 * Math.sin(t * 5 + ph[1]) + 0.15 * Math.sin(t * 11 + ph[2]));
      x.lineTo(i, H - y);
    }
    x.lineTo(W, H); x.fill();
  };
  hills(H * 0.07, H * 0.035, '#93a9a3', 3);
  hills(H * 0.045, H * 0.03, '#7d9787', 8);
  g = x.createLinearGradient(0, H, 0, H * 0.8);
  g.addColorStop(0, 'rgba(205,218,226,0.85)'); g.addColorStop(1, 'rgba(205,218,226,0)');
  x.fillStyle = g; x.fillRect(0, H * 0.8, W, H * 0.2);
  return c;
}
// 草原の看板をまとめた絵（4列×4段、1こま 256×128）
//  0 LEMONADE・1 HOT DOGS・2 TACOS・3 BELL TOWER の銘板・4 急カーブ（黄色いひし形）・5 速度 25・6 PICNIC AREA・7 KEEP OUT
//  8〜12 家の番号（12・28・34・41・57）・13 NO PARKING・14 BUS STOP・15 地図の看板
export const MEADOW_SIGNS = ['lemonade', 'hotdog', 'tacos', 'plaque', 'curve', 'speed', 'picnic', 'keepout', 'n12', 'n28', 'n34', 'n41', 'n57', 'nopark', 'bus', 'map'];
export function meadowSignsTex() {
  const CW = 256, CH = 128;
  const [c, x] = cv(CW * 4, CH * 4);
  const cell = (k, fn) => { x.save(); x.translate((k % 4) * CW, Math.floor(k / 4) * CH); x.beginPath(); x.rect(0, 0, CW, CH); x.clip(); fn(); x.restore(); };
  const banner = (k, bg, fg, txt, deco) => cell(k, () => {
    x.fillStyle = bg; x.fillRect(0, 0, CW, CH);
    x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(0, 8, CW, 6); x.fillRect(0, CH - 14, CW, 6);
    x.fillStyle = fg; x.font = `900 52px ${FONT}`; x.textAlign = 'center'; x.fillText(txt, CW / 2, 84);
    if (deco) deco();
  });
  banner(0, '#f3d34a', '#3a6b2a', 'LEMONADE', () => { x.fillStyle = '#3a6b2a'; x.font = `700 18px ${FONT}`; x.fillText('FRESH  •  COLD', CW / 2, 112); });
  banner(1, '#c8342b', '#fff3d6', 'HOT DOGS', () => { x.fillStyle = '#fff3d6'; x.font = `700 18px ${FONT}`; x.fillText('SINCE 1987', CW / 2, 112); });
  banner(2, '#1d8a7a', '#ffe08a', 'TACOS', () => { x.fillStyle = '#ffe08a'; x.font = `700 18px ${FONT}`; x.fillText('FOOD TRUCK', CW / 2, 112); });
  cell(3, () => {
    x.fillStyle = '#6b4a26'; x.fillRect(0, 0, CW, CH); x.fillStyle = '#c9a25a'; x.fillRect(6, 6, CW - 12, CH - 12); x.fillStyle = '#7a5a2e'; x.fillRect(12, 12, CW - 24, CH - 24);
    x.fillStyle = '#f1d9a0'; x.textAlign = 'center'; x.font = `900 40px ${FONT}`; x.fillText('BELL TOWER', CW / 2, 66); x.font = `700 22px ${FONT}`; x.fillText('EST. 1911', CW / 2, 98);
  });
  cell(4, () => {
    x.fillStyle = '#596067'; x.fillRect(0, 0, CW, CH);
    x.save(); x.translate(CW / 2, CH / 2); x.rotate(Math.PI / 4);
    x.fillStyle = '#111'; x.fillRect(-44, -44, 88, 88); x.fillStyle = '#f2c51b'; x.fillRect(-40, -40, 80, 80); x.restore();
    x.strokeStyle = '#111'; x.lineWidth = 9; x.lineCap = 'round'; x.beginPath(); x.moveTo(118, 96); x.quadraticCurveTo(118, 54, 146, 48); x.stroke();
    x.fillStyle = '#111'; x.beginPath(); x.moveTo(160, 44); x.lineTo(138, 34); x.lineTo(140, 60); x.fill();
  });
  cell(5, () => {
    x.fillStyle = '#596067'; x.fillRect(0, 0, CW, CH);
    x.fillStyle = '#fafafa'; x.fillRect(84, 6, 88, 116); x.strokeStyle = '#111'; x.lineWidth = 4; x.strokeRect(88, 10, 80, 108);
    x.fillStyle = '#111'; x.textAlign = 'center'; x.font = `900 15px ${FONT}`; x.fillText('SPEED', CW / 2, 32); x.fillText('LIMIT', CW / 2, 50); x.font = `900 52px ${FONT}`; x.fillText('25', CW / 2, 104);
  });
  cell(6, () => {
    x.fillStyle = '#5b3a1e'; x.fillRect(0, 0, CW, CH); x.strokeStyle = '#e9d8b0'; x.lineWidth = 4; x.strokeRect(8, 8, CW - 16, CH - 16);
    x.fillStyle = '#e9d8b0'; x.textAlign = 'center'; x.font = `900 36px ${FONT}`; x.fillText('PICNIC AREA', CW / 2, 62); x.font = `700 18px ${FONT}`; x.fillText('PLEASE CLEAN UP', CW / 2, 96);
  });
  cell(7, () => { x.fillStyle = '#fafafa'; x.fillRect(0, 0, CW, CH); x.fillStyle = '#c8202a'; x.fillRect(0, 0, CW, 44); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `900 30px ${FONT}`; x.fillText('DANGER', CW / 2, 33); x.fillStyle = '#111'; x.font = `900 34px ${FONT}`; x.fillText('KEEP OUT', CW / 2, 96); });
  ['12', '28', '34', '41', '57'].forEach((n, i) => cell(8 + i, () => {
    x.fillStyle = '#2b2b2b'; x.fillRect(0, 0, CW, CH); x.fillStyle = '#f4efe2'; x.fillRect(6, 6, CW - 12, CH - 12);
    x.fillStyle = '#2b2b2b'; x.textAlign = 'center'; x.font = `900 64px ${FONT}`; x.fillText(n, CW / 2, 88);
  }));
  cell(13, () => { x.fillStyle = '#fafafa'; x.fillRect(0, 0, CW, CH); x.strokeStyle = '#c8202a'; x.lineWidth = 6; x.strokeRect(6, 6, CW - 12, CH - 12); x.fillStyle = '#c8202a'; x.textAlign = 'center'; x.font = `900 34px ${FONT}`; x.fillText('NO PARKING', CW / 2, 62); x.fillStyle = '#111'; x.font = `700 18px ${FONT}`; x.fillText('ANY TIME', CW / 2, 96); });
  cell(14, () => { x.fillStyle = '#1f5fa8'; x.fillRect(0, 0, CW, CH); x.fillStyle = '#fff'; x.textAlign = 'center'; x.font = `900 44px ${FONT}`; x.fillText('BUS STOP', CW / 2, 78); });
  cell(15, () => {
    x.fillStyle = '#2f5a3a'; x.fillRect(0, 0, CW, CH); x.fillStyle = '#e8e2c8'; x.fillRect(10, 10, CW - 20, CH - 20);
    x.strokeStyle = '#5c7a4a'; x.lineWidth = 8; x.beginPath(); x.ellipse(CW / 2, CH / 2, 70, 34, 0, 0, 7); x.stroke();
    x.fillStyle = '#8a5a3a'; x.fillRect(CW / 2 - 6, CH / 2 - 6, 12, 12);
    x.fillStyle = '#c8202a'; x.beginPath(); x.arc(CW / 2 + 52, CH / 2 + 18, 6, 0, 7); x.fill();
    x.fillStyle = '#2f5a3a'; x.font = `900 14px ${FONT}`; x.textAlign = 'left'; x.fillText('YOU ARE HERE', CW / 2 + 62, CH / 2 + 24);
  });
  return c;
}

// ---- ロビーのショップ（西の壁に埋めこんだ売り場）の絵 ----
// 上の光る看板（1024×256）：黒い板に黄色の「SHOP」、両はしに黄色と黒のしま
export function shopSignTex() {
  const W = 1024, H = 256;
  const [c, x] = cv(W, H);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#22272c'); g.addColorStop(1, '#14171a');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  hazard(x, 0, 0, 70, H, 22); hazard(x, W - 70, 0, 70, H, 22);
  x.fillStyle = '#0c0e10'; x.fillRect(70, 0, 8, H); x.fillRect(W - 78, 0, 8, H);
  x.strokeStyle = 'rgba(242,189,18,0.55)'; x.lineWidth = 4; x.strokeRect(100, 22, W - 200, H - 44);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.shadowColor = 'rgba(242,189,18,0.6)'; x.shadowBlur = 18;
  x.fillStyle = '#f2bd12'; x.font = `900 132px ${FONT}`; x.fillText('SHOP', W / 2, 108);
  x.shadowBlur = 0;
  x.fillStyle = '#ffffff'; x.font = `800 34px ${FONT}`; x.fillText('SUPPLY  &  GEAR', W / 2, 196);
  x.fillStyle = '#d8382a'; x.beginPath(); x.arc(W / 2 - 190, 196, 8, 0, Math.PI * 2); x.arc(W / 2 + 190, 196, 8, 0, Math.PI * 2); x.fill();
  noise(x, W, H, 8);
  return c;
}
// 奥の壁の穴あきボード（512×512）
export function pegboardTex() {
  const W = 512, H = 512;
  const [c, x] = cv(W, H);
  x.fillStyle = '#cdb48b'; x.fillRect(0, 0, W, H);
  noise(x, W, H, 14);
  for (let gy = 16; gy < H; gy += 32) for (let gx = 16; gx < W; gx += 32) {
    x.fillStyle = 'rgba(255,255,255,0.35)'; x.beginPath(); x.arc(gx + 1, gy + 1.5, 5.5, 0, Math.PI * 2); x.fill();
    x.fillStyle = '#2a2116'; x.beginPath(); x.arc(gx, gy, 4.8, 0, Math.PI * 2); x.fill();
  }
  x.strokeStyle = 'rgba(60,45,25,0.5)'; x.lineWidth = 6; x.strokeRect(0, 0, W, H);
  return c;
}
// 中につるした「OPEN」のネオン（256×112）：黒い板に赤いネオンの字
export function shopOpenTex() {
  const W = 256, H = 112;
  const [c, x] = cv(W, H);
  x.fillStyle = '#08090a'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#2a2d30'; x.lineWidth = 4; x.strokeRect(2, 2, W - 4, H - 4);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `900 70px ${FONT}`;
  x.shadowColor = '#ff2a55'; x.shadowBlur = 22;
  x.strokeStyle = '#ff4a6e'; x.lineWidth = 7; x.strokeText('OPEN', W / 2, H / 2 + 3);
  x.shadowBlur = 6; x.strokeStyle = '#ffd0da'; x.lineWidth = 2.5; x.strokeText('OPEN', W / 2, H / 2 + 3);
  return c;
}
// 値札（512×256、4×4 マス）：黄色い札に黒い字の値段。prices：['300', …]
export function shopTagsTex(prices) {
  const W = 512, H = 512, cw = W / 4, ch = H / 8;   // 4×8＝32枚（main.js の makeAtlas(SM.tags, 4, 8)）
  const [c, x] = cv(W, H);
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  prices.slice(0, 32).forEach((p, i) => {
    const ox = (i % 4) * cw, oy = Math.floor(i / 4) * ch;
    x.fillStyle = '#f5c518'; x.fillRect(ox + 4, oy + 4, cw - 8, ch - 8);
    x.fillStyle = '#111'; x.fillRect(ox + 4, oy + 4, cw - 8, 10);
    x.font = `900 30px ${FONT}`; x.fillText(String(p), ox + cw / 2 - 12, oy + ch / 2 + 6);
    x.font = `800 15px ${FONT}`; x.fillText('PT', ox + cw / 2 + 38, oy + ch / 2 + 10);
  });
  return c;
}
// 黄色と黒のしま（1024×44。カウンターの下・入口の上の枠）
export function shopHazardTex() {
  const [c, x] = cv(1024, 44);
  hazard(x, 0, 0, 1024, 44, 16);
  noise(x, 1024, 44, 10);
  return c;
}
