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
  だれもいなくなった部屋は `sweepRoom()` で消す：全員が「部屋を出る」（`{t:'leave'}`、core.js で `p.left`）で出たらすぐ、
  接続が切れただけの人がいれば2分（`EMPTY_GRACE`。テストでは env `LIAR_EMPTY_GRACE_MS` で短くできる）。
  なしだと同じ Wi-Fi 用の1部屋モード。`/info` でモードがわかる。1つの部屋でエラーが出ても落ちないよう try/catch 済み。
- `qr.mjs`：QR コード生成。`start.bat`：**Shift-JIS（cp932）・CRLF で保存すること**（UTF-8/LF だと Windows で即閉じる）。
- `public/core.js`：ゲームのルール本体 `createGame()`。サーバーとブラウザ（オフライン）で共用。
  1回呼ぶごとに独立した部屋。サーバーがルールの権限を持ち、移動だけはクライアントが決める。
- `public/shared.js`：定数（`RULES`・`SYMPTOMS`・速度・`WALL_H`）とマップ（箱・回転した壁・円柱・弧の壁・NPC の道）。
  **マップは2つ**：`buildLab()`（施設）と `buildHome()`（LIAR HOME）。`MAPS[id]` にまとめ、`useMap(id)` で
  `BOXES`・`ZONES`・`SEATS`・`VENDING`・`DECOR` などの中身が入れかわる（ほかのファイルは同じ名前で読める）。
  どちらも同じ広さ（x -32〜32, z -22〜22）・同じエリアの分け方（3列×2段）。`MAP_LIST` がマッチ設定の選択肢。
  LIAR HOME の飾り（床の通り道 `DECOR.path`・ラグ・壁の色・売り場の番号の看板・近道・通路の番号）は `DECOR` に入っている。
  `DECOR.busy` は NPC が集まりやすいエリアの重み（マーケットホール）。
- `public/core.js`：試合が始まるとき（`startPrep`）に `G.map = settings.map`。サーバーには部屋がいくつもあるので、
  入口（`step`・メッセージ）で毎回 `enterMap()`（＝`useMap(G.map)`＋その地図の NPC の道）を呼ぶ。道はマップごとに `NAV_CACHE`。
  `phase` のメッセージに `map` が入っていて、ブラウザは `setClientMap()` で見た目・光の地図を切りかえる。
- `public/main.js`：クライアント（入力・カメラ・HUD・部屋の UI・締めのカメラなど）。
  タイトル画面のうしろの3D（駐車場に保菌者が1人）は `TITLE3D`・`drawTitle()`。カメラ位置・動きの順番・奥を歩く人はここで変える。
  タイトルはいつも「施設」の駐車場（`SCENES.lab`・`LIGHTMAPS.lab`）。
  マップの見た目は `buildScene(id)`（共通部分＋施設だけの飾り）と、LIAR HOME の小物 `homeProp()`・飾り `buildHomeExtras()`。
  LIAR HOME の小さな形（箱・球・円柱・円すい・葉）は `makeBatcher()` で素材ごとに1つの形にまとめている
  （低いポリゴンの形は `TMPL`。描く回数：施設 約1090、LIAR HOME 約250。頂点：施設 約20万、LIAR HOME 約29万。`__hl.draws()`・`__hl.verts()`）。
  何枚もの絵をまとめた板は `makeAtlas()`（案内板 `h_boards`・値札 `h_tags`・額の絵 `h_arts`。tex.js の `homeBoardsTex` など）。
  LIAR HOME の飾り：つり下げランプ `homePendants()`（照明の売り場19番にたくさん）、クマ `homeBear()`・ハート `homeHeart()`、
  観葉植物 `homePlant()`（v：0 モンステラ・1 ゴムの木・2 サンスベリア・3 小鉢）、マネキン `homeMannequin()`。
  光の地図は `makeLightMap(id)`（マップごと。`R.useLightMap` で切りかえ）。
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
- 開くとまずタイトル画面（OUTLIER のタイトル風）：左に「LIAR」（I だけ赤）と番号つきメニュー、右に3Dの保菌者。
  タイトルの間だけ曲 `music_title.mp3` をくり返し流す（audio.js の `titleMusic()`。部屋に入るとすっと消える。
  スマホは最初にどこかを押すまで音が出せないので、押したところから始まる。ElevenLabs の Music で作った曲）。
  部屋モードは「コードで参加・ルーム作成・遊び方・オプション」、同じ Wi-Fi は「参加する・遊び方・オプション」。
  言語ボタン・Discord・不具合報告・左上の接続表示は入れない。「ルーム一覧」「公開設定」「パスワード」も作らない（ユーザーの希望）。
  名前はまだなければ「名前を入力」パネルで聞く。タイトル下の「名前を変える」でも変えられる。
  招待リンク（?room=1234）は番号入りの「コードで参加」を開く。同じタブで読み込み直したとき（`liar_room`・`liar_play`）はタイトルを出さずに戻る。
  オフライン版（offline.html）はタイトルなしで始める。「≡」→「部屋を出る」でタイトルへ戻る。
  「ルーム作成」「参加」を押しても、自分の場所（`phase`）が届くまでタイトルを出したまま（`finishEnter()`。下に「部屋に入っています…」）。
  途中のロビーの絵が一瞬見えないようにするため。タイトルのあいだは `body.titleOn` で試合のボタン・HUD を隠す。
- パネル（コードで参加・名前・マッチ設定）は、黒い板・左上に赤い線・小さな赤い英字の見出し（例「SESSION / DIRECT JOIN」）・大きな日本語の題。
  **ほかの画面もこの見た目にそろえてある**（≡メニュー・オプション・ボタン配置・遊び方・症状記録・結果・接続中・エラー・部屋番号QR・
  準備完了バー・横向きの案内）。ボタンは角ばった形、決定は赤（`--pRed`）、2番目の強調は金色（`--pGold`）。色は index.html の `:root` の `--p*`。
  新しく画面を足すときも `.pnl`（`.pHd`＋`.eyebrow`＋`h2`／`.pBd`／`.pFt`）と `.pBtn` を使う。
  ≡メニューはタイトルと同じ番号つきの行（番号は CSS の counter で、見えているものだけ数える）。≡ の「オプション（感度・ボタン）」。
  試合中のタッチボタン（丸）・下の真ん中のゲージなどの HUD・ロード画面・症状選択の画面は、もとの形のまま。
- ロビーの PC の「マッチ設定」：左「マッチ」（イージー〜カスタムのタブ・マップ・ラウンド時間・NPC数（オフラインはボット数も）を「＜ ＞」）、
  右上「監視員」（監視員数・弾の数 1〜6発・弾の回復＝1発回復するまでの秒数 10〜60秒）、右下「ルーム」（参加中「1 / 6人」・部屋番号とコピー（招待リンク））、
  上に「モード」（スタンダード／ソロ練習）。弾の数と回復は `G.settings.bullets`・`G.settings.regen`（はじめは `RULES.bulletsMax`＝3・`RULES.bulletRegen`＝23）。
  回復の秒数は 10・15・20・23・30・40・50・60 の段階で動く（main.js の `REGEN_STEPS`）。スマホの横画面でスクロールなしに収まるように詰めてある。
  変えた内容は下書きで、「OK」で決定・「閉じる」で取り消し（ホストだけ変えられる）。下に監視員希望と準備完了（1人なら「練習開始」）。
- スマホのボタン配置の初期値・ボタンごとの大きさ・情報の大きさは、オプションの画面で変えられる。
  配置は保菌者と監視員で別々（エディタ上の「保菌者／監視員」タブ。`OPT.layout`／`OPT.layoutW`、初期値 `DEFAULT_LAYOUT`／`DEFAULT_LAYOUT_W`、
  今どちらを使うかは `LAYROLE`）。監視員のボタンは ジャンプ・射撃・点呼（とスティック）だけ。
- スティックは少し倒すだけで最速の歩き（倒し具合で速さを変えない）。
- 監視員は試合中いつもダッシュの速さ（スタミナ無限・ダッシュボタンなし。ボットの監視員も走る）。
  保菌者のダッシュはスタミナを使う：続けて10秒（`RULES.staminaTime`）、止めて1秒後（`staminaDelay`）から12秒で満タン（`staminaRegen`）、
  使い切ったら25%（`staminaResume`）まで走れない。スタミナはクライアントだけで数える（main.js の `L.stam`・`dashNow()`）。
- 暴発ゲージの四角は画面の下の真ん中。高さは前の2/3。その下の端に細いスタミナの線。
- 監視員の画面は OUTLIER の画面に寄せてある（ユーザーの希望）：
  - 弾は「弾薬カウンター」（白い弾に赤い先が並ぶ。下に弾の回復の線）。PCは左下、スマホはスティックにかからない左上の下（index.html の `#hud #status.w`）。
  - 右下に黒い麻酔銃（main.js の `drawViewGun()`。形は `GM`（素材）・置き方は `GUNCFG`、テストでは `__hl.gunCfg`）。
    奥行きを消してから最後に描くので、壁にめりこまない。自分の弾の線と火花は銃口（`L.muzzle`）から出る。
    銃の形は chars.js の `drawTranqGun()`（素材 `GUN_MAT`）。ほかの人から見た監視員の銃も同じ形。
  - 監視員（`type 'r'`）はいつも銃を両手で肩の高さに構え、照準を少しのぞきこむ姿勢で歩く（ユーザーの希望。参考は OUTLIER の監視員）。
    頭はうつむき気味で、首を銃の方へ約30度かしげてスコープをのぞく（`AIM_HEAD`。かしげるのは skel.js の `head[2]`）。
    体は正面を向けず、本物のライフルの構えのように右肩を引いて上半身を右へ約30度ひねる（`AIM_TWIST`。銃は `GUN_YAW` で逆にふって前を向く）。
    立ち止まった時は、前で銃をささえる左手の側の左足を半歩前、右足を少し後ろ（`AIM_LL`・`AIM_RL`）。
    （ユーザーは「銃を持った手の方の足を半歩前」と言った。本物の構えに合わせて左足にしてある。右足にするなら AIM_LL と AIM_RL を入れかえる）銃は胴にくっつけて描く（`GUN_POS`・`GUN_TILT`・`GUN_HOLD`）。右手は銃のにぎり（`GRIP_PT`）、左手は銃身の下（`FORE_PT`）。腕の角度は起動時に
    `solveArm()` で手がそこへ来るように1回だけ計算する（`RIFLE_R`・`RIFLE_L`）。倒れた時・吹っ飛ぶ時は構えない。
  - 視野は横に約90度（`fpFov()`・`FP_HFOV`。縦の視野は画面の形から決める。横長のスマホで広がりすぎないように）。
  - 照準は細い十字（真ん中は少しあける）。時計は「03:56」（分:秒。真ん中の「:」は少し暗い）。
- マップは「施設」と「LIAR HOME」。ロビーの PC のマッチ設定の「マップ ＜ ＞」でホストが選ぶ（はじめは施設）。
  LIAR HOME は**屋内**の北欧風の大きな家具店（IKEA っぽさを強く。ただし本物の名前・ロゴは使わない。看板は自前のデザイン）。
  床の白い矢印と暗めの通り道で一方通行に1周：入口 → リビング（ソファの部屋・キッチン）→ ベッドルーム（ベッド・たんす・机）→
  レストラン → マーケットホール（棚でS字、13〜22番の売り場）→ セルフ倉庫（高い棚・通路番号）→ レジ → 出口。SHORTCUT のすき間あり。
  エリアは リビング・ベッドルーム・レストラン（北）／レジ・セルフ倉庫・マーケットホール（南）。座れるのはソファ・ベッドの足もとのベンチ・
  レストランのベンチ・倉庫とレジのベンチ。自販機は各エリアに1台。
  近道は15か所（リビング→ベッドルーム、ベッドルームの北の通路の西のはし、リビングの2本目→3本目、マーケットホールの入口の棚など）。
  IKEA らしさ：つり下げランプ（照明の売り場に約30個）・青い案内板・黄色い値札・額の絵・観葉植物・白いマネキン4体（`mannequin`、ぶつかる）・
  クマとハートのぬいぐるみの箱（`plushbin`）・大きなクマ（`bigbear`）・升目の棚（`cubeshelf`）・鉛筆の台・カート。
- カウントダウン「3・2・1・スタート」は、スタートの時刻から逆に数えてきっちり1秒ずつ（main.js の `startCountdown()`・`drawCountdown()`）。
  はじめに `RULES.countdownLead`＝1秒の間をおく（カウントダウンの場面は全部で4秒）。試合の絵を初めて描くときにスマホが一瞬止まり、「3」が欠けて見えたため。
  音は音の時計で前もって予約し（`play(..., { delay, keep })`）、数字も同じ時計で毎フレーム出す。中断したら予約した音は止める（`stopCountdown()`）。
- 弾の当たる範囲は人のまわりの円柱：半径 `RULES.shotRadius`＝0.55m・高さ `RULES.shotHeight`＝2m（前は0.42m・1.9m。ユーザーの希望で少し大きく）。
- 飛び蹴り：ジャンプ中にキック（`doKick()` → `startFlyKick()`、サーバーは `{t:'kick', fly:1, yaw}` → `startFlyKick()`・`stepFlyKick()`）。
  秒数・速さは shared.js の `FLYK`（air 0.5秒で約3m前へ足から飛ぶ → 床に落ちて丸まる → upAt 2.05秒から起き上がる → end 2.6秒）。
  飛んでいる間に `FLYK.reach`＝1m まで近づいた相手（試合中は保菌者だけ・ロビーはだれでも）に当たり、飛んできた向きへ吹っ飛ばす（`knockDown()`）。
  姿は chars.js の `flyKickPose()`（`FK_CHAMBER`・`FK_KICK`・`FK_CATCH`・`FK_BALL`）。参考動画どおり**足から**飛ぶ横向きの飛び蹴り：
  体を横に90度回して（`spin`）水平に倒し（`roll`。頭が後ろ・足が前）、ひざを引きつけてから蹴り足を前へ伸ばす。下になった左手は床へ。
  落ちたら転がるようにひざをついて丸まり、「よいしょ」と立ち上がる（`FK_HANDS` 四つんばい → `FK_HALF` 片ひざ立ちで手を右ひざに → ひと呼吸 →
  `FK_PUSH` ひざを押して前かがみで立つ。各段階の時刻は `FK_UP`）。立ち上がりながら前へ向き直る。全体の 2.6秒は変えない（ユーザーの希望）。
  （はじめ頭から飛ぶ形で作ったら「足で飛び蹴りしている」と直された）
  叫び声 `kick_voice_1/2.mp3`（ElevenLabs の防護服の声「Hyaaah!」。ユーザーが選んだ1本に2回入っていたのを分けた）。床に落ちた音は `kick_hit` を低く（`flyLand`）。
- 頭の上の名前（main.js の `updateNameTags()`・`tagList()`、DOM の `#nameTags`）：ロビーは全員（自分は金色の線）、
  試合中は同じ陣営の仲間だけ（サーバーの phase の `team`。壁の向こう・30mより遠くは出さない）。
  ロビーの一覧（`lobbyInfo()`）のキャラの id `cid` は**ロビーの間だけ**送る（試合中に送ると、だれがどのキャラか分かってしまう）。
- ロビーのチャット：左上の「チャット」ボタン（PCは T）→ 上の真ん中の入力欄（`#chatBar`。スマホのキーボードにかくれないように上）。
  40文字まで（`CHAT_MAX`）、1秒に1回・10秒に5回まで（core.js の `onChat()`）。頭の上の吹き出し5秒（`BUBBLES`）と左上のログ12秒（`CHAT_LOG`）。
  日本語の変換中の Enter では送らない（`isComposing`）。送った Enter が「準備完了」にならないよう `stopPropagation`。名前と文は textContent で入れる。
- キャラの id は 'c1a2b3c4' のような文字。数の計算に使うときは chars.js の `idNum()` を通す（そのまま掛けると NaN になり、
  我慢中の人・酔っぱらいの人が消えていた）。
- 点呼（Hey!）から NPC が敬礼するまで 0.5 秒（`RULES.npcSaluteDelay`。前は 0.4 秒で、人が少し遅れると目立ちすぎた）。
- 我慢中の震えは「よく見たらわかる」くらい（chars.js の `flags & 1`。数ミリの細かい揺れ）。
- 症状「拍手」（`clap`）：ゲージは1秒に5%（ほかと同じ）。**連打**（`type:'single'`・`ctrl:'tap'`・`rapid`）：押すたびに1回たたいて5%（`relAmt`）。
  1秒に4回まで（`cd:0.25`。ブラウザの `L.clapNext` で止める。サーバーは通信のゆれを見て0.8倍＝1秒に5回まで）。
  歩きながらたたける。最後に押してから0.45秒（`CLAP_WALK`）は、走っていても歩きになる（`dashNow()`）。ボタンに待ち時間の数字は出さない。
  手を合わせるのは押してから `CLAP.hit`＝0.08秒後（`clapAge`：自分は `L.lastClap`、ほかの人はサーバーの `snd` の `clap` が届いた時刻 `clapAt`）。
  ボットは何回か続けてたたく（`p.clapStreak`。その間は走らない）。
  腕は動画に合わせた形（chars.js の `CLAP_SHUT`＝顔の前で手のひらをそろえる・`CLAP_OPEN`＝ひじを横に張って前腕を立て、手を頭の高さで肩より外へ）。
  体と頭は動かさない。暴発は5.5秒：あおむけに倒れて、手と足（両足を上に伸ばしてくつの裏）の両方で同時に拍手・光がはじける → 起き上がる。
  暴発の拍手は勢いよく（chars.js の `clapSnap()`：くっつけたまま少し → 腕も足も横へ大きく開く → 最後に一気に閉じる。打った瞬間に体と頭が小さくピクッ）。
  なめらかな波＋`blendPose` のなめらかさで動きが小さくなり「震えているだけ」に見えたので、倒れたあとは `blendPose` でなめらかにしない。
  暴発中に左右に揺れない（ユーザーの希望）。
  暴発で手を合わせる時刻は chars.js の `CLAP`・`clapCount()`（0.27秒ごと。本の絵などボタンのないときは 0.26秒ごと）。音はその時刻に main.js が鳴らす
  （`clap_1.mp3`〜。暴発の足は同じ音を低く（rate 0.78）。ユーザーの希望で ElevenLabs のフロー「Hazmat Liar 効果音」で作る。合成した音は使わない。
  拍手の音は「ゴム手袋で手をたたいた感じ」（ユーザーの希望）。prompt_influence 0.75・長さ1秒で作る。0.3・長さ自動だと拍手らしくならなかった）。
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
node dev/tests/mapcheck.mjs    # 席・自販機に行けるか、NPC の道（施設と LIAR HOME の両方）
node dev/tests/flykick.mjs     # 飛び蹴り（飛んでいる途中で当たる・音・待ち時間・試合中の姿）
node dev/tests/chattest.mjs    # ロビーのチャット（長さ・回数・ロビーだけ）と、頭の上の名前の情報（cid・team）
```
サーバーを使うもの：
- `PORT=3100 node server.mjs --no-open`（1部屋モード）→ `srvtest.mjs`・`fulltest.mjs`・`uicheck.py`・`phone2.py`・
  `sndtest_online.py`・`a2hs.py`・`offline.py`／`finale2.py`（`public/offline.html` を使う）
- `PORT=3200 node server.mjs --rooms`（部屋番号モード）→ `roomstest.py`・`practiceui.py`
  （同じサーバーを使い回すと前の部屋が残るので、テストの前に立ち上げ直す）
- `python3 -m http.server 3300`（リポジトリのルートで）→ `pose.py`（キャラの姿勢の絵）・`icon.py`（アプリのアイコン）
- ブラウザのテストは Python の Playwright で、`/usr/bin/google-chrome` に
  `--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader` を付けて動かす。スクショは `/tmp/liar-shots/`。
- テスト用のつまみ：`window.__hl`（`S`・`L`・`game()`（オフラインの部屋）・`kick()`・`cam()`・`finT`（締めのカメラの時刻を止める）・
  `titleCfg`（タイトルの3Dの設定を上書き）・`titleT`（タイトルの動きの時刻を止める））。
- 画面の大きさを引数にとるテスト（`uicheck.py`・`phone2.py`）は、**横向きのサイズ**で動かす（例 `python3 dev/tests/uicheck.py 844 390`）。
  縦向きのサイズだと「スマホを横向きにしてください」の画面がかぶって、ボタンが押せずに止まる。
- `roomstest.py` は部屋の上限が2のとき用（`LIAR_MAX_ROOMS=2 PORT=3200 node server.mjs --rooms`）。上限3のままだと D の「いっぱい」が出ない。

## Render
- サービス `liar-game`、Singapore、Free、Build `npm install`、Start `node server.mjs --rooms`。
- 無料プランは15分使わないと止まり、起きるのに約1分（その間 502 が出ることがある）。通信は月5GBまで。
- 設定にある Deploy Hook のアドレスは秘密。チャットに書かない。
