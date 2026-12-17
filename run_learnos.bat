@echo off
chcp 65001 > nul
title LearnOS — 1-Click Launch Launcher
echo =====================================================================
echo           🚀 KHỞI ĐỘNG HỆ ĐIỀU HÀNH HỌC TẬP THÔNG MINH - LEARNOS
echo =====================================================================
echo.
echo [1/3] Đang khởi động Backend FastAPI (Port 8000)...
start "LearnOS - Backend FastAPI (:8000)" cmd /k "cd /d %~dp0backend && .\venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload"

echo [2/3] Đang khởi động Frontend React Vite (Port 5173)...
start "LearnOS - Frontend UI (:5173)" cmd /k "cd /d %~dp0frontend && npm run dev -- --host 127.0.0.1 --port 5173"

echo [3/3] Đang đợi 3 giây để máy chủ sẵn sàng...
timeout /t 3 /nobreak > nul

echo.
echo 🎉 Cả 2 dịch vụ đã được khởi chạy thành công!
echo 🌐 Đang mở giao diện LearnOS trên trình duyệt: http://127.0.0.1:5173 ...
start http://127.0.0.1:5173

echo.
echo =====================================================================
echo  - Giao diện ứng dụng:     http://127.0.0.1:5173
echo  - Tài liệu Swagger API:    http://127.0.0.1:8000/docs
echo.
echo =====================================================================
echo.
pause
