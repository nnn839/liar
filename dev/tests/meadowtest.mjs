// 草原マップ：丘の高さ・丘と屋根で弾が止まる・エリアの形（多角形）から出発の場所を選ぶ・丘の向こうは見えない
const S = await import('../../public/shared.js');
let ok = true;
const check = (name, v) => { console.log(v ? 'OK ' : 'NG ', name); ok &&= !!v; };
S.useMap('meadow');
check('平らな所は高さ0（鐘楼の広場）', S.groundY(0, 6) === 0);
check('空の家の丘は2m以上', S.groundY(19, -14) > 2);
check('家の床の高さ＝丘の上', Math.abs(S.DECOR.houses[0].y - S.groundY(S.DECOR.houses[0].x, S.DECOR.houses[0].z)) < 1e-6);
check('エリアは6つ（鐘楼・空の家・ピクニック広場・屋台・東屋・銅像）', ['tower', 'sky', 'picnic', 'stall', 'gazebo', 'statue'].every((k) => S.ZONES[k]));
check('エリア名の位置は自分のエリアの中', Object.entries(S.ZONES).every(([k, z]) => S.zoneOf(z.lx, z.lz) === k));
// 丘の下から丘の向こうへ水平に撃つと、丘に当たって止まる
{
  const d = S.rayWallDist(10, 1.0, -14, 1, 0, 0, 30);
  check('丘に当たって弾が止まる（' + d.toFixed(1) + 'm）', d < 8);
}
// 家の屋根の上から真下に撃つと、天井で止まる
{
  const h = S.DECOR.houses[1], d = S.rayWallDist(h.x, h.y + 6, h.z, 0, -1, 0, 10);
  check('屋根で弾が止まる（' + d.toFixed(2) + 'm）', d < 6 - 2.75 + 0.01);
}
// 丘の向こうの人は見えない（名前・ボット）
check('丘の向こうは見えない', S.segmentBlocked(9.6, -14, 19, -6.5) && !S.BOXES.some((b) => b.h >= 1.7 && S.segBox(9.6, -14, 19, -6.5, b)));
check('平らな所は見える', !S.segmentBlocked(-4, 3, 4, 3));
// 出発の場所：エリアを選ぶと、その形の中から
{
  let T = 1_000_000; Date.now = () => T;
  const { createGame } = await import('../../public/core.js');
  for (const blk of ['sky', 'gazebo', 'tower']) {
    const g = createGame({ offline: true });
    const inbox = [];
    const h = g.connect({ isLocal: true, send: (m) => inbox.push(m), close() {}, congested: () => false });
    const send = (o) => h.onMessage(JSON.stringify(o));
    send({ t: 'hello', token: 'tok' + blk + '12345', name: 'ひと' });
    send({ t: 'settings', bots: 2, preset: 'custom', time: 120, map: 'meadow' });
    send({ t: 'ready', v: true });
    const me = [...g.players.values()].find((p) => !p.bot);
    if (me.role === 'hazmat') send({ t: 'pickSym', sym: me.choices[0] });
    send({ t: 'pickBlock', block: blk });
    for (let i = 0; i < 20 * 40 && g.G.phase !== 'game'; i++) { T += 50; g.step(); }
    S.useMap('meadow');
    check(`「${blk}」を選ぶとそのエリアから（${S.zoneOf(me.char.x, me.char.z)}）`, me.role === 'watcher' || S.zoneOf(me.char.x, me.char.z) === blk);
  }
}
console.log(ok ? 'all ok' : 'FAILED');
