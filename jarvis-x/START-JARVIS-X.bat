@echo off
chcp 65001 >nul
title JARVIS X
cd /d "%~dp0"
if not exist config.json "%LOCALAPPDATA%\Programs\Python\Python312\python.exe" main.py
"%LOCALAPPDATA%\Programs\Python\Python312\python.exe" server.py
pause
