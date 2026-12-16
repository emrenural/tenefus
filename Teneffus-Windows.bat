@echo off
rem Teneffusu acar. Cift tiklayin.
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurup bu dosyayi yeniden acin.
  start "" https://nodejs.org
  pause
  exit /b 1
)
node scripts\baslat.mjs
if errorlevel 1 pause
