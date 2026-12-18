@echo off
rem LIAR サーバーを起動する（ダブルクリックで開く）
rem 何かあっても画面が消えないように、閉じない窓の中で動かし直す
if /i not "%~1"=="keep" (
  cmd /k ""%~f0" keep"
  exit /b
)
setlocal
cd /d "%~dp0"
title LIAR サーバー
set "NODE_EXE=node"
where node >nul 2>nul
if not errorlevel 1 goto run
if exist "%ProgramFiles%\nodejs\node.exe" (
  set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
  goto run
)
echo.
echo  Node.js が見つかりません。
echo  https://nodejs.org/ja から「LTS」版をインストールしてから、
echo  もう一度この start.bat を開いてください。
echo  インストールしたばかりなのにこの画面が出るときは、PCを再起動してからもう一度開いてください。
echo.
start "" "https://nodejs.org/ja"
pause
exit /b

:run
echo.
echo  LIAR サーバーを起動しています…（この黒い画面は閉じないでください）
echo.
"%NODE_EXE%" server.mjs
echo.
echo  サーバーが止まりました。
echo  上に赤い文字やエラーが出ていたら、この画面をスマホで撮って送ってください。
echo.
pause
