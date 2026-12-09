@echo off
chcp 65001 >nul
title Jarvis PC-Helfer
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0JarvisHelfer.ps1"
pause
