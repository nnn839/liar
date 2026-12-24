// テスト用の保菌者（ネットの試合）：つないで準備完了 → 症状と場所を選ぶ → 動かずに立っている。自分のキャラの場所を JSON で書き出す
//  node dev/tests/hzclient.mjs ws://127.0.0.1:3100/ws?guest=1 出力ファイル 秒
import { writeFileSync } from 'node:fs';
const [url = 'ws://127.0.0.1:3100/ws?guest=1', out = '/tmp/hzclient.json', secs = '60'] = process.argv.slice(2);
const ws = new WebSocket(url);
let phase = null, charId = null;
ws.onopen = () => { ws.send(JSON.stringify({ t: 'hello', token: 'tokenHZCL0001', name: 'ほきん' })); setTimeout(() => ws.send(JSON.stringify({ t: 'ready', v: true })), 400); };
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.t === 'phase') {
    phase = m;
    if (m.charId) charId = m.charId;
    if (m.phase === 'prep' && m.choices) { ws.send(JSON.stringify({ t: 'pickSym', sym: m.choices[0] })); ws.send(JSON.stringify({ t: 'pickBlock', block: 'hall' })); }
  }
  if (m.t === 'snap' && charId) {
    const c = m.c.find((a) => a[0] === charId);
    if (c) writeFileSync(out, JSON.stringify({ phase: phase && phase.phase, role: phase && phase.role, id: charId, x: c[2], z: c[4], anim: c[6] }));
  }
};
setTimeout(() => process.exit(0), Number(secs) * 1000);
