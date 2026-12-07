@echo off
chcp 65001 >nul
title Clack Clack 动图后台
cd /d "%~dp0"
echo ============================================
echo   Clack Clack 动图后台正在启动...
echo   启动后浏览器会自动打开管理页面
echo   关闭本窗口即可停止后台
echo ============================================
echo.
node admin\server.js
echo.
echo 后台已退出。按任意键关闭窗口...
pause >nul
