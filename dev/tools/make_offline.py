# index.html からオフライン版 offline.html を作る
s = open('public/index.html').read()
s = s.replace('<title>LIAR 試作版</title>', '<title>LIAR オフライン確認版</title>\n<meta name="claude:search" content="防護服を着てNPCにまぎれ、ダンスやおならなどの衝動を隠しながら監視員から逃げ切る3Dかくれんぼゲームのオフライン確認版。スマホやPCのブラウザだけで、ボット相手に保菌者か監視員として遊べる。暴発モーションを試せるテスト用ボタン付き。">')
s = s.replace('<script type="module" src="main.js"></script>', '<script>window.HL_OFFLINE = true;</script>\n<script type="module" src="main.js"></script>')
# 確認版はホーム画面アプリにしないので、その設定を外す
for line in ['<link rel="manifest" href="manifest.webmanifest">\n', '<link rel="apple-touch-icon" href="icons/icon-180.png">\n', '<link rel="icon" type="image/png" href="icons/icon-192.png">\n']:
    s = s.replace(line, '<link rel="icon" href="data:,">\n' if 'rel="icon"' in line else '')
s = s.replace('<img src="icons/icon-192.png" alt="">', '')
open('public/offline.html', 'w').write(s)
