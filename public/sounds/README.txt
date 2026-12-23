ここに ElevenLabs などで作った音声ファイル（mp3）を入れると、ゲームの音が置き換わります。
入れるだけでOK（一覧は自動で作られます）。入っていない音は合成音で鳴ります。
同じ音を何種類か入れるときは、hey_1.mp3、hey_2.mp3 のように _1 _2 と番号を付けると、毎回ランダムに選ばれます。

ファイル名            中身（ElevenLabs のフローでの名前）
--------------------  ----------------------------------------------
hey.mp3               点呼の声「Hey!」
curse_soft.mp3        口悪（片手）「Shut up!」（声を抑えて息まじり）
curse.mp3             口悪（両手）「Fuck you!」
curse_rage.mp3        口悪（両手・暴発）「Fuck you! Fuck YOU! FUCK YOU!」
fart_small.mp3        おなら（短い「プゥ」）
fart_long.mp3         おなら（長押し。離したところで止まる。ちょんと押しただけなら fart_small が鳴る）
fart_big.mp3          おなら（暴発。なければ fart_long が鳴る）
beatbox_short.mp3     ビートボックス「小さく」（短い「ブッチッパ！」。_1 _2 … と何種類か）
beatbox_phrase.mp3    ビートボックス「大きく」（約1.5秒の激しいフレーズ。_1 _2 … と何種類か）
burp.mp3              げっぷ（酔っぱらい）
hiccup.mp3            しゃっくり（酔っぱらい）
sneeze_pre.mp3        くしゃみの前の「はっ…はっ…」
sneeze_small.mp3      小さいくしゃみ
sneeze_big.mp3        大きいくしゃみ（暴発）
butt_wiggle.mp3       デカ尻をふる音
bulb_shake.mp3        人間電球のジーという音
bulb_flash.mp3        人間電球の暴発（パッと光る音）
clap.mp3              拍手（ゴム手袋で手をたたいた「パフッ」1回分。手を合わせるたびに鳴る。暴発の足は同じ音を低く鳴らす）
kick_swing.mp3        キックの空振り
kick_hit.mp3          キックが当たった音（飛び蹴りで床に落ちた音にも、低くして使う）
kick_voice.mp3        飛び蹴りの叫び声「ハイヤーッ！」（ElevenLabs の防護服の声）
gun_shot.mp3          監視員の射撃（ElevenLabs のフロー「Hazmat Liar 効果音」で作った、麻酔銃がエネルギー弾を撃つ音。ドンッ＋シュッ）
shot_hit.mp3          監視員の弾が当たって弾けた音（ElevenLabs のフロー「Hazmat Liar 効果音」で作った。プチャッ＋パチパチ）
reload.mp3            弾が1発もどった音
vend_buy.mp3          自販機で買う音
can_open.mp3          缶を開ける音
drink.mp3             飲む音
caught.mp3            つかまった音
step_carpet.mp3       足音（じゅうたん・バックルーム・パーティールーム）
step_tile.mp3         足音（タイル・病院・プール・ロビー・駐車場）
bump.mp3              人や壁にぶつかった音
amb_hum.mp3           施設の空気の音（ずっと小さく流れる。ループ）
ui_tick.mp3           カウントダウンの「ピッ」
ui_go.mp3             カウントダウンの最後・スタート
ui_select.mp3         メニューやボタンを選んだ音
ui_loading.mp3        ロード画面の短い音楽
music_dance.mp3       ダンスの曲
music_moonwalk.mp3    ムーンウォークの曲
music_breakdance.mp3  ブレイクダンスの曲
music_title.mp3       タイトル画面の曲（ElevenLabs Music。約52秒をくり返す。前後0.2秒はつなぎ用。audio.js の TITLE_LOOP）

入っている音（ElevenLabs で作成）：表の音はすべて入っています（ぶつかった音は鳴らさない設定）。
同じ名前に _1 _2 … が付いているものは、毎回ランダムに鳴ります。
