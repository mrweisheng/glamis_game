@echo off
chcp 65001 >nul
title Glamis 沙丘越野 服务器
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo.
  echo  未检测到 Node.js。请从 https://nodejs.org 下载 LTS 版本并安装，然后再次双击 START-GAME.bat。
  echo.
  start https://nodejs.org/en/download
  pause
  exit /b
)
if not exist "node_modules\ws\" (
  echo 正在安装游戏服务器依赖（只需一次）...
  call npm install --no-audit --no-fund
)
start "" http://localhost:8080
node server.js 8080
pause
