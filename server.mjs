// LIAR 試作サーバー（Node.js標準機能のみ）
//  ふつう：同じWi-FiのスマホがQRコードから参加（このPCが1部屋だけ持つ）
//  --rooms（または環境変数 LIAR_ROOMS=1）：インターネットのサーバー用。部屋番号（4けた）で部屋を作る・入る
import http from 'node:http';
import zlib from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { qrSVG } from './qr.mjs';
import { TICK_HZ, RULES } from './public/shared.js';
import { createGame } from './public/core.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(__dirname, 'public');
const START_PORT = Number(process.env.PORT) || 3000;
const ROOMS = process.argv.includes('--rooms') || process.env.LIAR_ROOMS === '1';
const NO_OPEN = process.argv.includes('--no-open') || ROOMS;
const MAX_ROOMS = Number(process.env.LIAR_MAX_ROOMS) || 3;   // 同時に作れる部屋の数（無料のサーバーは力が小さいので少なめ）
if (process.env.HL_FAST) RULES.gaugeBase = 30; // テスト用
// ゲームの版（public の js・html の中身から作る）。更新したあと、前の版の画面を開いたままの人に読み込み直してもらう（main.js の onVer）
const APP_VER = (() => {
  const h = crypto.createHash('sha1');
  h.update(process.env.LIAR_VER_SALT || '');   // テスト用（中身を変えずに版だけ変える）
  for (const f of fs.readdirSync(PUBLIC).filter((f) => /\.(js|html)$/.test(f)).sort()) h.update(f).update(fs.readFileSync(path.join(PUBLIC, f)));
  // 音だけを入れかえたときも、新しい版にする
  const SND = path.join(PUBLIC, 'sounds');
  try { for (const f of fs.readdirSync(SND).filter((f) => /\.mp3$/.test(f)).sort()) h.update(f).update(fs.readFileSync(path.join(SND, f))); } catch { /* 音のフォルダがない */ }
  return h.digest('hex').slice(0, 12);
})();

// ------------------------------------------------------------
// ネットワーク情報
// ------------------------------------------------------------
function lanAddresses() {
  const list = [];
  const ifs = os.networkInterfaces();
  for (const [name, addrs] of Object.entries(ifs)) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.')) continue;
      let score = 0;
      if (a.address.startsWith('192.168.')) score += 30;
      else if (a.address.startsWith('10.')) score += 20;
      else if (a.address.startsWith('172.')) score += 10;
      if (/vethernet|virtualbox|vmware|wsl|hyper-v|docker|vbox|loopback|tailscale|zerotier/i.test(name)) score -= 50;
      if (/wi-?fi|wlan|wireless|イーサネット|ethernet|en0|eth0/i.test(name)) score += 5;
      list.push({ name, address: a.address, score });
    }
  }
  list.sort((a, b) => b.score - a.score);
  return list;
}

// ------------------------------------------------------------
// HTTP
// ------------------------------------------------------------
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4',
};
let PORT = START_PORT;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/info') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(ROOMS ? { rooms: true, maxRooms: MAX_ROOMS, ver: APP_VER } : { port: PORT, ver: APP_VER, addresses: lanAddresses().map((a) => ({ name: a.name, address: a.address })) }));
    return;
  }
  if (url.pathname === '/qr.svg' && url.searchParams.has('room')) {
    // 部屋への招待リンクのQR（https のサーバーでも同じアドレスで）
    const code = url.searchParams.get('room') || '';
    if (!/^\d{4}$/.test(code)) { res.writeHead(400); res.end(); return; }
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    const host = String(req.headers.host || 'localhost').replace(/[^A-Za-z0-9.:\-\[\]]/g, '');
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    res.end(qrSVG(`${proto}://${host}/?room=${code}`));
    return;
  }
  if (url.pathname === '/qr.svg') {
    const ip = url.searchParams.get('ip') || '';
    if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) { res.writeHead(400); res.end(); return; }
    res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
    res.end(qrSVG(`http://${ip}:${PORT}/`));
    return;
  }
  let p = decodeURIComponent(url.pathname);
  if (p === '/') p = '/index.html';
  // sounds フォルダに入れた音声ファイルの一覧（入れるだけで使われる）
  if (p === '/sounds/list.json') {
    fs.readdir(path.join(PUBLIC, 'sounds'), (err, names) => {
      const list = err ? [] : names.filter((n) => /\.(mp3|wav|ogg|m4a)$/i.test(n)).sort();
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' });
      res.end(JSON.stringify(list));
    });
    return;
  }
  const file = path.normalize(path.join(PUBLIC, p));
  if (!file.startsWith(PUBLIC)) { res.writeHead(403); res.end(); return; }
  serveFile(req, res, file);
});
// ファイルを返す：変わっていなければ 304（ブラウザの保存分を使う）、文字のファイルは gzip で小さくして送る
const fileCache = new Map();
function serveFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); res.end('not found'); return; }
    const etag = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const type = MIME[path.extname(file)] || 'application/octet-stream';
    const head = { 'Content-Type': type, 'Cache-Control': 'no-cache', ETag: etag };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, head); res.end(); return; }
    const send = (ent) => {
      const gz = ent.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      if (ent.gz) head.Vary = 'Accept-Encoding';
      if (gz) head['Content-Encoding'] = 'gzip';
      res.writeHead(200, head);
      res.end(gz ? ent.gz : ent.data);
    };
    const ent = fileCache.get(file);
    if (ent && ent.etag === etag) { send(ent); return; }
    fs.readFile(file, (e2, data) => {
      if (e2) { res.writeHead(404); res.end('not found'); return; }
      const text = /^(text\/|application\/json|image\/svg)/.test(type);
      const ne = { etag, data, gz: text && data.length > 1024 ? zlib.gzipSync(data, { level: 6 }) : null };
      fileCache.set(file, ne);
      send(ne);
    });
  });
}

// ------------------------------------------------------------
// WebSocket（RFC 6455 の最小実装）
// ------------------------------------------------------------
// 大きいメッセージ（毎回の位置の情報）は圧縮して送る。同じ内容をみんなに送るときは1回だけ圧縮する
const DEFLATE_MIN = 200;
// 送った量の記録（環境変数 LIAR_STATS=1 で1分ごとに表示）
const stats = { bytes: 0 };
if (process.env.LIAR_STATS === '1') setInterval(() => { console.log(`送信 ${(stats.bytes / 60 / 1024).toFixed(1)} KB/秒（直近1分）`); stats.bytes = 0; }, 60000);
let zCache = { str: null, buf: null };
function deflateFor(str) {
  if (zCache.str === str) return zCache.buf;
  const out = zlib.deflateRawSync(Buffer.from(str, 'utf8'), { level: 1, finishFlush: zlib.constants.Z_SYNC_FLUSH });
  const buf = out.subarray(0, out.length - 4);   // 最後の 00 00 ff ff を取る（RFC 7692）
  zCache = { str, buf };
  return buf;
}
class Conn {
  constructor(socket, req, deflate) {
    this.socket = socket;
    this.deflate = deflate;
    this.fragZ = false;
    this.buf = Buffer.alloc(0);
    this.frag = [];
    this.closed = false;
    this.lastPong = Date.now();
    const ra = req.socket.remoteAddress || '';
    const q = new URL(req.url, 'http://x').searchParams;
    this.isLocal = (ra === '127.0.0.1' || ra === '::1' || ra === '::ffff:127.0.0.1') && !q.has('guest');
    socket.on('data', (d) => this.onData(d));
    socket.on('close', () => this.handleClose());
    socket.on('end', () => this.handleClose());
    socket.on('error', () => this.handleClose());
  }
  onData(d) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0], b1 = this.buf[1];
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0, rsv1 = (b0 & 0x40) !== 0;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (len > 1 << 20) { this.close(); return; }
      const ml = masked ? 4 : 0;
      if (this.buf.length < off + ml + len) return;
      let payload = Buffer.from(this.buf.subarray(off + ml, off + ml + len));
      if (masked) {
        const m = this.buf.subarray(off, off + 4);
        for (let i = 0; i < payload.length; i++) payload[i] ^= m[i & 3];
      }
      this.buf = this.buf.subarray(off + ml + len);
      if (op === 8) { this.close(); return; }
      if (op === 9) { this.frame(10, payload); continue; }
      if (op === 10) { this.lastPong = Date.now(); continue; }
      if (op === 0 || op === 1 || op === 2) {
        if (op !== 0) this.fragZ = rsv1 && this.deflate;
        this.frag.push(payload);
        if (fin) {
          let data = Buffer.concat(this.frag);
          this.frag = [];
          if (this.fragZ) {
            try { data = zlib.inflateRawSync(Buffer.concat([data, Buffer.from([0, 0, 0xff, 0xff])]), { maxOutputLength: 1 << 20, finishFlush: zlib.constants.Z_SYNC_FLUSH }); } catch { this.close(); return; }
          }
          const msg = data.toString('utf8');
          this.lastPong = Date.now();
          try { this.onMessage && this.onMessage(msg); } catch (e) { console.error('message error', e); }
        }
      }
    }
  }
  frame(op, payload, z = false) {
    if (this.closed || !this.socket.writable) return;
    const len = payload.length, b0 = 0x80 | (z ? 0x40 : 0) | op;
    let h;
    if (len < 126) h = Buffer.from([b0, len]);
    else if (len < 65536) { h = Buffer.alloc(4); h[0] = b0; h[1] = 126; h.writeUInt16BE(len, 2); }
    else { h = Buffer.alloc(10); h[0] = b0; h[1] = 127; h.writeBigUInt64BE(BigInt(len), 2); }
    this.socket.write(Buffer.concat([h, payload]));
    stats.bytes += h.length + payload.length;
  }
  send(obj) {
    const s = typeof obj === 'string' ? obj : JSON.stringify(obj);
    if (this.deflate && s.length >= DEFLATE_MIN) { this.frame(1, deflateFor(s), true); return; }
    this.frame(1, Buffer.from(s, 'utf8'));
  }
  congested() { return this.socket.writableLength > 512 * 1024; }
  close() {
    if (this.closed) return;
    try { this.frame(8, Buffer.alloc(0)); } catch { /* ignore */ }
    try { this.socket.end(); } catch { /* ignore */ }
    this.handleClose();
  }
  handleClose() {
    if (this.closed) return;
    this.closed = true;
    try { this.socket.destroy(); } catch { /* ignore */ }
    this.onClose && this.onClose();
  }
}

server.on('upgrade', (req, socket) => {
  if ((req.headers.upgrade || '').toLowerCase() !== 'websocket' || !req.headers['sec-websocket-key']) {
    socket.destroy(); return;
  }
  const accept = crypto.createHash('sha1')
    .update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  // 圧縮（permessage-deflate）：ブラウザが使えるなら、1通ずつ圧縮する形で受ける
  const deflate = /permessage-deflate/i.test(req.headers['sec-websocket-extensions'] || '');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
    `Sec-WebSocket-Accept: ${accept}\r\n` +
    (deflate ? 'Sec-WebSocket-Extensions: permessage-deflate; server_no_context_takeover; client_no_context_takeover\r\n' : '') + '\r\n');
  socket.setNoDelay(true);
  const conn = new Conn(socket, req, deflate);
  onConnection(conn, new URL(req.url, 'http://x').searchParams);
});

// ------------------------------------------------------------
// ゲーム本体（public/core.js をサーバーとオフライン版で共用）。部屋ごとに1つずつ動かす
// ------------------------------------------------------------
// ポイントと買った物（財布）の署名。秘密の鍵は環境変数 LIAR_SECRET（なければ Render のサービスの id から作る）。
//  GitHub は公開なので、鍵をコードに書かない。鍵を変えても前の鍵の署名は読める（WALLET_KEYS の2つ目以降）
//  同じ Wi-Fi で遊ぶとき（start.bat）は、そのPCの中だけなので決まった鍵（その鍵は Render では使わない）
const WALLET_KEYS = [process.env.LIAR_SECRET, process.env.RENDER_SERVICE_ID && 'liar-wallet:' + process.env.RENDER_SERVICE_ID].filter(Boolean);
if (!WALLET_KEYS.length) WALLET_KEYS.push('liar-wallet:local:' + os.hostname());
const hmac = (key, s) => crypto.createHmac('sha256', key).update(s).digest('base64url').slice(0, 24);
const walletSign = (s) => hmac(WALLET_KEYS[0], s);
const walletVerify = (s, sig) => WALLET_KEYS.some((k) => {
  const a = Buffer.from(hmac(k, s)), b = Buffer.from(String(sig));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
});
const rooms = new Map();   // 部屋番号 → { code, game, hostToken, emptySince, hostGoneSince }
function makeRoom(code) {
  const room = { code, game: null, hostToken: null, emptySince: Date.now(), hostGoneSince: 0 };
  room.game = createGame({ log: (m) => console.log(code ? `[部屋 ${code}] ${m}` : m), sign: walletSign, verify: walletVerify });
  rooms.set(code, room);
  return room;
}
function newCode() {
  for (let i = 0; i < 200; i++) {
    const c = String(1000 + Math.floor(Math.random() * 9000));
    if (!rooms.has(c)) return c;
  }
  return null;
}
if (!ROOMS) makeRoom('');   // 同じWi-Fiで遊ぶとき：部屋は1つだけ（番号なし）
function attach(room, conn) {
  const h = room.game.connect(conn);
  conn.onMessage = h.onMessage;
  conn.onClose = () => { h.onClose(); sweepRoom(room); };
}
// 部屋の人数：つながっている人（on）と、接続が切れて戻ってくるかもしれない人（away）。ボットと「部屋を出る」で出た人は数えない
function roomPeople(r) {
  let on = 0, away = 0;
  for (const p of r.game.players.values()) { if (p.bot || p.left) continue; if (p.conn) on++; else away++; }
  return { on, away };
}
// だれもいなくなった部屋を消す。みんな「部屋を出る」で出たらすぐ。
// 接続が切れただけの人がいるときは少し待つ（アプリを切りかえただけ・読み込み直しかもしれない）
const EMPTY_GRACE = Number(process.env.LIAR_EMPTY_GRACE_MS) || 2 * 60 * 1000;   // テストでは短くできる
function sweepRoom(r, now = Date.now()) {
  if (!ROOMS || rooms.get(r.code) !== r) return false;
  const { on, away } = roomPeople(r);
  if (on > 0) { r.emptySince = now; return false; }
  if (away > 0 && now - r.emptySince < EMPTY_GRACE) return false;
  rooms.delete(r.code);
  console.log(`部屋 ${r.code} を片づけました（${rooms.size}部屋）`);
  return true;
}
function onConnection(conn, q) {
  conn.send({ t: 'ver', v: APP_VER });   // ゲームの版（ブラウザが前の版なら、読み込み直す）
  if (!ROOMS) { attach(rooms.get(''), conn); return; }
  const tk = String(q.get('tk') || '').slice(0, 64);
  if (q.has('create')) {
    if (rooms.size >= MAX_ROOMS) { conn.send({ t: 'busy', max: MAX_ROOMS }); setTimeout(() => conn.close(), 200); return; }
    const code = newCode();
    if (!code) { conn.send({ t: 'busy', max: MAX_ROOMS }); setTimeout(() => conn.close(), 200); return; }
    const room = makeRoom(code);
    room.hostToken = tk;   // 部屋を作った人がホスト（ゲーム設定を変えられる）
    conn.isLocal = true;
    console.log(`部屋 ${code} を作りました（${rooms.size}部屋）`);
    conn.send({ t: 'room', code });
    attach(room, conn);
    return;
  }
  const code = String(q.get('room') || '');
  const room = rooms.get(code);
  if (!room) { conn.send({ t: 'noRoom', code }); setTimeout(() => conn.close(), 200); return; }
  conn.isLocal = !!tk && tk === room.hostToken;
  conn.send({ t: 'room', code });
  attach(room, conn);
}
// 1秒に20回、全部の部屋を進める。1つの部屋でエラーが出ても、サーバーごと落ちないようにする
let stepErrs = 0;
setInterval(() => {
  for (const r of rooms.values()) {
    try { r.game.step(); } catch (e) { if (stepErrs++ < 30) console.error(`部屋 ${r.code || '-'} でエラー`, e); }
  }
}, 1000 / TICK_HZ);
// 思わぬエラーでもサーバーを止めない（記録だけ残す）
process.on('uncaughtException', (e) => console.error('予期しないエラー', e));
process.on('unhandledRejection', (e) => console.error('予期しないエラー（Promise）', e));
// 5秒ごと：つながっているか確かめる・ホストがいなくなった部屋はほかの人をホストに・だれもいない部屋は片づける
setInterval(() => {
  const now = Date.now();
  for (const r of rooms.values()) {
    let humans = 0, hostHere = false, first = null;
    for (const p of r.game.players.values()) {
      const c = p.conn;
      if (!c) continue;
      if (now - c.lastPong > 15000) { c.close(); continue; }
      c.frame(9, Buffer.alloc(0));
      if (!p.bot) { humans++; if (p.host) hostHere = true; if (!first) first = p; }
    }
    if (!ROOMS) continue;
    if (humans === 0) { sweepRoom(r, now); continue; }
    r.emptySince = now;
    if (hostHere) { r.hostGoneSince = 0; continue; }
    if (!r.hostGoneSince) r.hostGoneSince = now;
    if (now - r.hostGoneSince > 20000 && first) {
      // ホストが20秒もどってこない：いまいる人をホストにする
      r.hostToken = first.token; first.host = true; r.hostGoneSince = 0;
      first.conn.send({ t: 'host', v: true });
      for (const p of r.game.players.values()) if (p !== first && p.host) p.host = false;
      console.log(`部屋 ${r.code}：${first.name} が新しいホストになりました`);
    }
  }
}, 5000);

// ------------------------------------------------------------
// 起動
// ------------------------------------------------------------
function listen(port) {
  server.once('error', (e) => {
    if (e.code === 'EADDRINUSE' && port < START_PORT + 20) { listen(port + 1); }
    else { console.error('サーバーを起動できませんでした:', e.message); process.exit(1); }
  });
  server.listen(port, '0.0.0.0', () => {
    PORT = port;
    const addrs = ROOMS ? [] : lanAddresses();
    if (ROOMS) {
      console.log(`LIAR 部屋モードで起動しました（ポート ${port}・同時に ${MAX_ROOMS} 部屋まで）`);
      return;
    }
    console.log('');
    console.log('  ================================================');
    console.log('   LIAR 試作版 サーバー起動');
    console.log('  ================================================');
    console.log(`   このPCで開く: http://localhost:${port}/`);
    if (addrs.length) {
      console.log(`   スマホなどから: http://${addrs[0].address}:${port}/`);
      for (const a of addrs.slice(1)) console.log(`     （別候補: http://${a.address}:${port}/  ${a.name}）`);
    } else {
      console.log('   ※ネットワークが見つかりません。Wi-Fiにつながっているか確認してください');
    }
    console.log('   参加はブラウザに表示されるQRコードから。');
    console.log('   終了するには、この画面を閉じるか Ctrl + C');
    console.log('');
    if (!NO_OPEN) {
      const url = `http://localhost:${port}/`;
      const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
      exec(cmd, () => {});
    }
  });
}
listen(START_PORT);
