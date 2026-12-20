// 1部屋（6人・NPC35体）の1ステップの時間と、1人あたりの送信量を測る
import { createGame } from '../../public/core.js';
import { TICK_HZ } from '../../public/shared.js';
import zlib from 'node:zlib';
let zb = 0, zcount = 0, rawb = 0, zt = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const g = createGame({});
const bytes = [0, 0, 0, 0, 0, 0];
const hs = [];
for (let i = 0; i < 6; i++) {
  const conn = { isLocal: i === 0, close() {}, congested: () => false, send: (m) => { const str = typeof m === 'string' ? m : JSON.stringify(m); bytes[i] += str.length; if (i === 1) { const t = performance.now(); zb += zlib.deflateRawSync(Buffer.from(str), { level: 1 }).length; zt += performance.now() - t; rawb += str.length; } } };
  const h = g.connect(conn); hs.push(h);
  h.onMessage(JSON.stringify({ t: 'hello', token: 'benchtoken000' + i, name: 'P' + i }));
}
let stepMs = 0, steps = 0;
const iv = setInterval(() => { const t = performance.now(); g.step(); stepMs += performance.now() - t; steps++; }, 1000 / TICK_HZ);
for (const h of hs) h.onMessage(JSON.stringify({ t: 'ready', v: true }));
for (let i = 0; i < 80 && g.G.phase !== 'prep'; i++) await sleep(100);
await sleep(300);
for (const p of g.players.values()) {}
for (const h of hs) { h.onMessage(JSON.stringify({ t: 'pickSym', sym: 'dance' })); h.onMessage(JSON.stringify({ t: 'pickBlock', block: 'hall' })); }
for (let i = 0; i < 400 && g.G.phase !== 'game'; i++) await sleep(100);
console.log('phase', g.G.phase, 'npcs', g.G.npcs ? g.G.npcs.length : '?');
// 試合中：みんな少しずつ動く
stepMs = 0; steps = 0; bytes.fill(0); zb = 0; rawb = 0; zt = 0;
const t0 = Date.now();
let k = 0;
const mv = setInterval(() => { k++; hs.forEach((h, i) => h.onMessage(JSON.stringify({ t: 'pos', x: -3 + i + Math.sin(k / 10), z: 5 + Math.cos(k / 10), yaw: 0, anim: 'walk', moving: true }))); }, 100);
await sleep(10000);
const sec = (Date.now() - t0) / 1000;
console.log('avg step ms', (stepMs / steps).toFixed(2), 'steps/s', (steps / sec).toFixed(1), 'cpu % of one core', ((stepMs / 1000) / sec * 100).toFixed(1));
console.log('bytes/s per player', bytes.map((b) => Math.round(b / sec)));
console.log('MB per 5-min round per player', (bytes[1] / sec * 300 / 1e6).toFixed(1));
console.log('deflate ratio', (rawb / zb).toFixed(2), 'compressed KB/s', (zb / sec / 1000).toFixed(1), 'deflate ms/s per player', (zt / sec).toFixed(2));
clearInterval(iv); clearInterval(mv);
process.exit(0);
