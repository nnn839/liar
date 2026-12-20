// 練習モードと「試合から抜ける」を確かめる
import { createGame } from '../../public/core.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function client(g, name, tok) {
  const c = { phase: null, msgs: [] };
  const conn = { isLocal: false, close() {}, congested: () => false, send: (m) => { const o = typeof m === 'string' ? JSON.parse(m) : m; if (o.t === 'phase') c.phase = o; } };
  const h = g.connect(conn); c.h = h; c.conn = conn;
  c.send = (o) => h.onMessage(JSON.stringify(o));
  c.send({ t: 'hello', token: tok, name });
  return c;
}
const skip = async (g, ph) => { for (let i = 0; i < 80 && g.G.phase !== ph; i++) { g.G.phaseEnd = 0; await sleep(100); } return g.G.phase; };
let ok = true; const check = (label, v) => { console.log((v ? 'OK  ' : 'NG  ') + label); if (!v) ok = false; };

// 1) 1人で準備完了 → 練習モード
{
  const g = createGame({}); const iv = setInterval(g.step, 50);
  const a = client(g, 'ひとり', 'tokSOLO00001');
  await sleep(100);
  a.send({ t: 'ready', v: true }); await sleep(200);
  const bots = [...g.players.values()].filter((p) => p.bot);
  check(`練習が始まる（phase=${g.G.phase}, practice=${a.phase.practice}, ボット${bots.length}人・${bots.map((b) => b.role)}）`, g.G.phase === 'prep' && a.phase.practice && bots.length === 1 && bots[0].role === 'watcher' && a.phase.role === 'hazmat');
  await skip(g, 'game');
  check('練習の試合が始まる', g.G.phase === 'game');
  a.send({ t: 'quit' }); await sleep(150);
  check(`練習をやめると中断（${g.G.phase}, winner=${g.G.result && g.G.result.winner}）`, g.G.phase === 'result' && g.G.result.winner === 'none' && g.G.result.practice);
  await skip(g, 'lobby');
  check(`ロビーに戻るとボットは帰る（players=${g.players.size}）`, g.G.phase === 'lobby' && g.players.size === 1 && !g.G.practice);
  // 監視員希望で練習 → 保菌者のボット2人
  a.send({ t: 'wantWatcher', v: true }); a.send({ t: 'ready', v: true }); await sleep(200);
  const b2 = [...g.players.values()].filter((p) => p.bot);
  check(`監視員で練習（自分=${a.phase.role}, ボット=${b2.map((b) => b.role)}）`, a.phase.role === 'watcher' && b2.length === 2 && b2.every((b) => b.role === 'hazmat'));
  clearInterval(iv);
}
// 2) 2人：1人抜けると（半数）中断
{
  const g = createGame({}); const iv = setInterval(g.step, 50);
  const a = client(g, 'A', 'tokAAAA00001'), b = client(g, 'B', 'tokBBBB00001');
  await sleep(100);
  a.send({ t: 'ready', v: true }); b.send({ t: 'ready', v: true }); await sleep(150);
  check(`2人なら普通の試合（practice=${a.phase.practice}）`, g.G.phase === 'prep' && !a.phase.practice && [...g.players.values()].every((p) => !p.bot));
  await skip(g, 'game');
  a.send({ t: 'quit' }); await sleep(150);
  check(`2人中1人が抜けると中断（${g.G.phase}, ${g.G.result && g.G.result.winner}, quit=${JSON.stringify(g.G.result && g.G.result.list.map((p) => p.quit))}）`, g.G.phase === 'result' && g.G.result.winner === 'none');
  clearInterval(iv);
}
// 3) 4人：1人抜けても続く／2人目で中断
{
  const g = createGame({}); const iv = setInterval(g.step, 50);
  g.G.settings.watchers = 1;
  const cs = ['P1', 'P2', 'P3', 'P4'].map((n, i) => client(g, n, 'tokPPPP0000' + i));
  await sleep(100);
  for (const c of cs) c.send({ t: 'ready', v: true });
  await sleep(150); await skip(g, 'game');
  const hzC = cs.filter((c) => c.phase.role === 'hazmat');
  hzC[0].send({ t: 'quit' }); await sleep(150);
  check(`4人中1人（保菌者）が抜けても続く（${g.G.phase}）、抜けた人は観戦（inGame=${hzC[0].phase.inGame}, quit=${hzC[0].phase.quit}）`, g.G.phase === 'game' && !hzC[0].phase.inGame && hzC[0].phase.quit);
  hzC[1].send({ t: 'quit' }); await sleep(150);
  check(`4人中2人が抜けると中断（${g.G.phase}, ${g.G.result && g.G.result.winner}）`, g.G.phase === 'result' && g.G.result.winner === 'none');
  clearInterval(iv);
}
// 4) 6人：監視員1人が抜けると保菌者の勝ち
{
  const g = createGame({}); const iv = setInterval(g.step, 50);
  g.G.settings.watchers = 1;
  const cs = ['Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'].map((n, i) => client(g, n, 'tokQQQQ0000' + i));
  await sleep(100);
  for (const c of cs) c.send({ t: 'ready', v: true });
  await sleep(150); await skip(g, 'game');
  cs.find((c) => c.phase.role === 'watcher').send({ t: 'quit' }); await sleep(150);
  check(`監視員がいなくなると保菌者の勝ち（${g.G.phase}, ${g.G.result && g.G.result.winner}）`, g.G.phase === 'result' && g.G.result.winner === 'hazmat');
  clearInterval(iv);
}
// 5) 3人：1人が切れたまま30秒 → 抜けた扱い
{
  const g = createGame({}); const iv = setInterval(g.step, 50);
  const cs = ['R1', 'R2', 'R3'].map((n, i) => client(g, n, 'tokRRRR0000' + i));
  await sleep(100);
  for (const c of cs) c.send({ t: 'ready', v: true });
  await sleep(150); await skip(g, 'game');
  cs[0].h.onClose();
  const p0 = [...g.players.values()].find((p) => p.name === 'R1'); p0.lastSeen -= 31000;
  await sleep(200);
  check(`切れたまま30秒で抜けた扱い（quit=${p0.quit}, phase=${g.G.phase}）`, p0.quit && (g.G.phase === 'game' || g.G.phase === 'result'));
  clearInterval(iv);
}
console.log(ok ? 'ALL OK' : 'SOME NG');
process.exit(0);
