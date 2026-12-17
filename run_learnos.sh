#!/bin/bash

# LearnOS — 1-Click Launch Launcher for macOS
echo "====================================================================="
echo "          KHỞI ĐỘNG HỆ ĐIỀU HÀNH HỌC TẬP THÔNG MINH - LEARNOS (macOS)"
echo "====================================================================="
echo ""

PROJECT_DIR="$(cd "$(dirname "$0")" && pwd)"

# 1. Khởi động Backend FastAPI
echo "[1/3] Đang khởi động Backend FastAPI (Port 8000)..."
osascript -e "tell application \"Terminal\" to do script \"cd '$PROJECT_DIR/backend' && ./venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload\""

# 2. Khởi động Frontend React Vite
echo "[2/3] Đang khởi động Frontend React Vite (Port 5173)..."
osascript -e "tell application \"Terminal\" to do script \"cd '$PROJECT_DIR/frontend' && npm run dev -- --host 127.0.0.1 --port 5173\""

echo "[3/3] Đang đợi 3 giây để máy chủ sẵn sàng..."
sleep 3

echo ""
echo "Cả 2 dịch vụ đã được khởi chạy trong 2 cửa sổ Terminal!"
echo "Mở giao diện LearnOS trên trình duyệt: http://127.0.0.1:5173"
echo "Tài liệu Swagger API: http://127.0.0.1:8000/docs"
