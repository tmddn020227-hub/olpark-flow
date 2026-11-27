@echo off
title OlPark Flow 24x7 Local Collector (http://127.0.0.1:4173)
cd /d "%~dp0.."
echo Starting OlPark Flow server and 1-minute live collector...
echo Keep this window open (and Windows Sleep disabled) to keep recording locally.
node scripts\serve.js
pause
