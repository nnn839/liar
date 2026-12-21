import * as S from '../../public/shared.js';
// マップごとに調べる（施設・LIAR HOME）
for (const { id, name } of S.MAP_LIST) {
console.log(`==== ${name} (${id})`);
S.useMap(id);
const { BOXES, collide, HALF_W, HALF_D, SEATS, VENDING } = S;
const step = 0.5;
const nx = Math.floor((2 * HALF_W) / step), nz = Math.floor((2 * HALF_D) / step);
const free = new Uint8Array(nx * nz);
const idx = (i, j) => j * nx + i;
for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
  const x = -HALF_W + (i + 0.5) * step, z = -HALF_D + (j + 0.5) * step;
  const [cx, cz] = collide(x, z, 0.36);
  free[idx(i, j)] = Math.hypot(cx - x, cz - z) < 1e-3 ? 1 : 0;
}
const seen = new Uint8Array(nx * nz);
const start = idx(Math.floor((0 + HALF_W) / step), Math.floor((10 + HALF_D) / step));
const q = [start]; seen[start] = 1;
while (q.length) { const k = q.pop(); const i = k % nx, j = (k / nx) | 0;
  for (const [di, dj] of [[1,0],[-1,0],[0,1],[0,-1]]) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= nz) continue; const kk = idx(a, b); if (!seen[kk] && free[kk]) { seen[kk] = 1; q.push(kk); } } }
let freeN = 0, reach = 0; const islands = [];
for (let k = 0; k < nx * nz; k++) if (free[k]) { freeN++; if (seen[k]) reach++; else islands.push([-HALF_W + (k % nx + 0.5) * step, -HALF_D + (((k / nx) | 0) + 0.5) * step]); }
console.log('free cells', freeN, 'reachable', reach, 'unreachable', islands.length, islands.slice(0, 12).map(p => p.map(v => v.toFixed(1)).join(',')).join(' | '));
const reachAt = (x, z) => { const i = Math.floor((x + HALF_W) / step), j = Math.floor((z + HALF_D) / step); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) if (seen[idx(i + a, j + b)] === 1) return true; return false; };
const badSeat = SEATS.filter(s => !reachAt(s.ax, s.az)).map(s => `${s.ax.toFixed(1)},${s.az.toFixed(1)}`);
const badV = VENDING.filter(v => !reachAt(v.ax, v.az)).map(v => `${v.ax.toFixed(1)},${v.az.toFixed(1)}`);
console.log('seat approach unreachable', badSeat.join(' '), '| vending unreachable', badV.join(' '));
// overlaps among non-wall props
const ov = [];
for (let a = 0; a < BOXES.length; a++) for (let b = a + 1; b < BOXES.length; b++) {
  const A = BOXES[a], B = BOXES[b];
  if (['zwall', 'iwall', 'ledge', 'pwall', 'mshelf'].includes(A.kind) && ['zwall', 'iwall', 'ledge', 'pwall', 'mshelf'].includes(B.kind)) continue;
  if (Math.abs(A.x - B.x) < (A.w + B.w) / 2 - 0.02 && Math.abs(A.z - B.z) < (A.d + B.d) / 2 - 0.02) ov.push(`${A.kind}@${A.x},${A.z} x ${B.kind}@${B.x},${B.z}`);
}
console.log('overlaps', ov.length, ov.slice(0, 12).join(' ; '));
// NPCの道（core.js と同じ作り方）
{
  const { inBox, segBox, DOORS, SEATS, VENDING } = S;
  const NODES = [];
  for (let x = -HALF_W + 1; x < HALF_W; x += 2) for (let z = -HALF_D + 1; z < HALF_D; z += 2) { if (BOXES.some((b) => inBox(x, z, b, 0.55))) continue; NODES.push({ x, z, kind: 'grid', adj: [] }); }
  for (const d of [...DOORS, ...((S.DECOR && S.DECOR.navPts) || [])]) { if (BOXES.some((b) => inBox(d.x, d.z, b, 0.4))) continue; NODES.push({ x: d.x, z: d.z, kind: 'grid', adj: [] }); }   // core.js と同じ（草原の家の扉の内と外も）
  for (const s of SEATS) NODES.push({ x: s.ax, z: s.az, kind: 'seat', adj: [] });
  for (const v of VENDING) NODES.push({ x: v.ax, z: v.az, kind: 'vend', adj: [] });
  const clear = (a, b) => !BOXES.some((bx) => segBox(a.x, a.z, b.x, b.z, bx, 0.42));
  for (let i = 0; i < NODES.length; i++) for (let j = i + 1; j < NODES.length; j++) { const a = NODES[i], b = NODES[j]; const d = Math.hypot(a.x - b.x, a.z - b.z); const lim = (a.kind === 'grid' && b.kind === 'grid') ? 2.9 : 3.2; if (d <= lim && clear(a, b)) { a.adj.push(j); b.adj.push(i); } }
  const seen = new Set([0]); const q = [0];
  while (q.length) { const n = q.pop(); for (const m of NODES[n].adj) if (!seen.has(m)) { seen.add(m); q.push(m); } }
  const lost = NODES.map((n, i) => [n, i]).filter(([n, i]) => !seen.has(i)).map(([n]) => `${n.kind}@${n.x.toFixed(1)},${n.z.toFixed(1)}`);
  console.log('nav nodes', NODES.length, 'unreachable', lost.length, lost.slice(0, 15).join(' '));
}
}
