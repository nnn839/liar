let T = 1_000_000;
Date.now = () => T;
const { createGame } = await import('../../public/core.js');
function run(wantWatcher, label) {
  const g = createGame({ offline: true });
  const inbox = [];
  const conn = { isLocal: true, send: (m) => inbox.push(typeof m === 'string' ? JSON.parse(m) : m), close() {}, congested: () => false };
  const h = g.connect(conn);
  const send = (o) => h.onMessage(JSON.stringify(o));
  send({ t: 'hello', token: 'humanTOKEN1234', name: 'ひと' });
  send({ t: 'settings', bots: 3, preset: 'custom', time: 180 });
  if (wantWatcher) send({ t: 'wantWatcher', v: true });
  send({ t: 'ready', v: true });
  const me = [...g.players.values()].find((p) => !p.bot);
  if (me.role === 'hazmat') send({ t: 'pickSym', sym: me.choices[0] });
  send({ t: 'pickBlock', block: 'B1' });
  const stats = { shots: 0, caught: [], hey: 0, burst: 0, snd: {}, rel: 0 };
  let lastPhase = '';
  for (let i = 0; i < 20 * 200; i++) {
    T += 50; g.step();
    // 人間：保菌者なら立っているだけ（点呼に反応しない）
    for (const m of inbox.splice(0)) {
      if (m.t === 'ev') {
        if (m.k === 'shot') stats.shots++;
        if (m.k === 'caught') stats.caught.push(m.name + '@' + Math.round((T - 1_000_000) / 1000) + 's');
        if (m.k === 'hey') stats.hey++;
        if (m.k === 'burst') stats.burst++;
        if (m.k === 'snd') stats.snd[m.s] = (stats.snd[m.s] || 0) + 1;
      }
      if (m.t === 'phase' && m.phase !== lastPhase) { lastPhase = m.phase; console.log('   ', label, m.phase, Math.round((T - 1_000_000) / 1000)); }
    }
    if (wantWatcher && i % 600 === 300) send({ t: 'rollcall' });
    for (const p of g.players.values()) if (p.bot && p.releasing) stats.rel++;
    if (g.G.phase === 'result') break;
  }
  console.log(label, 'phase', g.G.phase, 'time', Math.round((T - 1_000_000) / 1000), 's', JSON.stringify(stats));
  console.log('  roles', [...g.players.values()].map((p) => `${p.name}:${p.role}:${p.sym || ''}:${p.alive ? '生' : '確保'}`).join(' '));
  if (g.G.result) console.log('  winner', g.G.result.winner);
}
run(false, '[人間=保菌者 vs 監視員ボット]');
run(true, '[人間=監視員 vs 保菌者ボット3]');
