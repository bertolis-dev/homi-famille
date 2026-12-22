@echo off
title HOMI Relais
cd /d "%~dp0.."
where node >nul 2>nul || (echo Il manque Node.js : installez-le depuis nodejs.org puis recommencez. & pause & exit /b 1)
node relais\index.js
pause
