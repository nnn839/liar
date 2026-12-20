import { createGame } from '../../public/core.js';
const g = createGame({ offline: false });
const got = [];
for (let i = 0; i < 7; i++) {
  const msgs = [];
  const conn = { send: (m) => msgs.push(m.t), close() {}, isLocal: i === 0 };
  const h = g.connect(conn);
  h.onMessage({ t: 'hello', token: 'tokentest' + i + 'abcdef', name: 'P' + i });
  got.push(msgs.includes('full') ? 'full' : msgs.includes('welcome') ? 'in' : msgs.join(','));
}
console.log(got.join(' '), 'players', g.players.size);
// 再接続（同じトークン）は満員でも入れる
const msgs = []; const h = g.connect({ send: (m) => msgs.push(m.t), close() {}, isLocal: false });
h.onMessage({ t: 'hello', token: 'tokentest3abcdef', name: 'P3' });
console.log('rejoin same token', msgs.includes('welcome'));
const og = createGame({ offline: true });
const mm = []; og.connect({ send: (m) => mm.push(m), close() {}, isLocal: true }).onMessage({ t: 'hello', token: 'offlinehumanxx', name: 'me' });
og.connect({ send() {}, close() {}, isLocal: true });
console.log('offline ok', og.players.size);
process.exit(0);
