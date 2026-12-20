# LIAR — このリポジトリで作業する Claude へのメモ

防護服を着た「保菌者」が、ダンスやおならなどの「衝動（症状）」を隠しながら NPC にまぎれて逃げ切り、
「監視員」が見破って銃で撃つ、かくれんぼゲーム（参考：OUTLIER）。最大6人。

- 本番：https://liar-game-kbpt.onrender.com （Render 無料プラン・部屋番号モード）
- 同じ Wi-Fi で遊ぶとき：Windows の `start.bat`（Node のサーバーが QR を出す）
- 持ち主：GitHub `nnn839`。プログラマーではないので、説明は日本語の、やさしい言葉で。
  多くはスマホから頼まれる。手順は「画面のどのボタンを押すか」で書く。

## 更新のしかた（大事）
- **`main` に push すると、Render が自動でデプロイする**（Auto-Deploy：On Commit）。数分で本番に出る。
  デプロイ中は遊んでいる部屋が消えることがあるので、push する前にユーザーに一言伝える。
- push の前に、下の「テスト」を必ず回す。壊れたまま push すると、そのまま本番が壊れる。
- コミットは `git -c user.name=Claude -c user.email=noreply@anthropic.com commit ...`。
  コミットメッセージは日本語でよい。
- 「オフライン確認版」（ボットだけで遊べる artifact）は、もう作らない・送らない（ユーザーの希望）。
  ただし `public/offline.html` はテストで使うので残す。`index.html` を変えたら
  `python3 dev/tools/make_offline.py` で作り直す。
- ユーザーがファイル一式を欲しがったときは、Python の zipfile で `LIAR/` フォルダごと zip にする
  （日本語のファイル名が壊れないように）。`.git` と `dev/` は入れなくてよい。

## ファイル
- `server.mjs`：依存ゼロの Node サーバー（自前の WebSocket・permessage-deflate・gzip/ETag）。
  `--rooms`（または env `LIAR_ROOMS=1`）で部屋番号モード（4けた、最大 `LIAR_MAX_ROOMS`＝既定3部屋）。
  なしだと同じ Wi-Fi 用の1部屋モード。`/info` でモードがわかる。1つの部屋でエラーが出ても落ちないよう try/catch 済み。
- `qr.mjs`：QR コード生成。`start.bat`：**Shift-JIS（cp932）・CRLF で保存すること**（UTF-8/LF だと Windows で即閉じる）。
- `public/core.js`：ゲームのルール本体 `createGame()`。サーバーとブラウザ（オフライン）で共用。
  1回呼ぶごとに独立した部屋。サーバーがルールの権限を持ち、移動だけはクライアントが決める。
- `public/shared.js`：定数（`RULES`・`SYMPTOMS`・速度・`WALL_H`）とマップ（箱・回転した壁・円柱・弧の壁・NPC の道）。
- `public/main.js`：クライアント（入力・カメラ・HUD・部屋の UI・締めのカメラなど）。
- `public/gl.js`（WebGL1 の自前レンダラー）、`chars.js`（キャラの姿勢・アニメ）、`skel.js`、
  `bodymesh.js`（`dev/tools/bodygen.mjs` が作る。手で編集しない）、`tex.js`（看板・電光掲示板などの絵）、
  `icons.js`、`howto.js`＋`symdata.js`（遊び方の本）、`audio.js`（効果音）、`portrait.js`。
- `public/sounds/`：mp3。一覧はサーバーがフォルダから自動で作るが、`sounds/list.json` と `sounds/README.txt` も更新する。
  `audio.js` の `MAP` が「鳴らす名前 → ファイル名」。
- `public/manifest.webmanifest`・`public/icons/`：ホーム画面に追加するアプリ用。
- `README.txt`（同じ Wi-Fi で遊ぶ説明・操作・ルール）、`ネットで遊ぶ方法.txt`（Render の説明）。
  仕様を変えたら、この2つと遊び方の本（`symdata.js`）の文も直す。

## ユーザーが決めた仕様（変えるときは確認する）
- 画面の真ん中に文を出さない（「暴発！」「〜が確保された！」など）。試合中のトーストも出さない。
- マップの中の文字は英語だけ（日本語を書かない）。UI は日本語。
- 1人で「準備完了」→ ボット相手の練習モード。試合中は ≡ メニューの「試合から抜ける」。
  抜けた人が半数以上で中断。接続が30秒切れたままの人も抜けた扱い。
- 撃たれた保菌者はキックされたときのように吹っ飛んで、あおむけに倒れたまま。
  最後の保菌者が撃たれたら、締めのカメラ（ズーム → 3回画角が切り替わる、約4秒）のあとに結果画面。
- 口悪：押すたびに1回。片手＝小さめの「Shut up!」（`curse_soft.mp3`）、両手＝「Fuck you!」（`curse.mp3`）。
- 記録はロビーのタブレットからだけ見られる。ロビーの電光掲示板に準備・監視員希望を出す。
- スマホのボタン配置の初期値・ボタンごとの大きさ・情報の大きさは、オプションの画面で変えられる。
- 細かいルール（速度・ゲージの量など）は `README.txt` と `shared.js` の `RULES`・`SYMPTOMS` を見る。

## 効果音・声（ElevenLabs）
- 作るとユーザーのクレジットを使う。生成を「やり直し」で何度も呼ばない。
- フロー：`S6QB6NFTcnHuuE95ouVn`（「Hazmat Liar 効果音」）。人の声（Fuck you / Shut up）は
  voice_id `SOYHLrjzK2X1ezoPC6cr`、model `eleven_v4`。
- この作業環境からは ElevenLabs のファイルをダウンロードできない。ユーザーに選んでもらい、チャットに添付してもらう。
  届いたら ffmpeg で頭とおしりの無音を切り、音量をほかの音とそろえて（mono・44.1kHz・128k の mp3）`public/sounds/` に置く。

## テスト
サーバーなしで回せるもの（リポジトリのルートから）：
```
node dev/tests/rulestest.mjs   # ゲージ・発散・我慢など
node dev/tests/quittest.mjs    # 練習モード・試合から抜ける・中断
node dev/tests/cursetest.mjs   # 口悪
node dev/tests/kick2.mjs       # キック・撃たれたとき
node dev/tests/bottest.mjs     # ボット
node dev/tests/mapcheck.mjs    # 席・自販機に行けるか、NPC の道
```
サーバーを使うもの：
- `PORT=3100 node server.mjs --no-open`（1部屋モード）→ `srvtest.mjs`・`fulltest.mjs`・`uicheck.py`・`phone2.py`・
  `sndtest_online.py`・`a2hs.py`・`offline.py`／`finale2.py`（`public/offline.html` を使う）
- `PORT=3200 node server.mjs --rooms`（部屋番号モード）→ `roomstest.py`・`practiceui.py`
  （同じサーバーを使い回すと前の部屋が残るので、テストの前に立ち上げ直す）
- `python3 -m http.server 3300`（リポジトリのルートで）→ `pose.py`（キャラの姿勢の絵）・`icon.py`（アプリのアイコン）
- ブラウザのテストは Python の Playwright で、`/usr/bin/google-chrome` に
  `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` を付けて動かす。スクショは `/tmp/liar-shots/`。
- テスト用のつまみ：`window.__hl`（`S`・`L`・`game()`（オフラインの部屋）・`kick()`・`cam()`・`finT`（締めのカメラの時刻を止める））。

## Render
- サービス `liar-game`、Singapore、Free、Build `npm install`、Start `node server.mjs --rooms`。
- 無料プランは15分使わないと止まり、起きるのに約1分（その間 502 が出ることがある）。通信は月5GBまで。
- 設定にある Deploy Hook のアドレスは秘密。チャットに書かない。
