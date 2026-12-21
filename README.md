# LearnOS

Ứng dụng web hỗ trợ dạy và học thích ứng cho giảng viên và sinh viên, xây dựng dựa trên khung tác tử giáo dục (*LLM Agents for Education*, Findings of EMNLP 2025).

## Chức năng chính

**Cổng Giảng viên**
- Quản lý khóa học, phân công giảng viên và ghi danh học viên.
- Tải giáo trình PDF (tối đa 20 MB), tự động trích xuất và chuẩn hóa đồ thị khái niệm không chu trình (DAG) bằng NetworkX, cho phép chỉnh sửa trực tiếp.
- Quản lý ngân hàng câu hỏi (thêm thủ công hoặc sinh từ PDF).
- Mô phỏng phản ứng của 3 nhóm nhận thức sinh viên trên bản nháp giáo án trước giờ lên lớp.
- Chấm và phản biện tự luận theo quy trình 2 tác tử (Generator + Critic) bám sát trang PDF gốc.
- Theo dõi tiến độ và vùng kiến thức yếu của cả lớp.

**Cổng Học viên**
- Lộ trình học gợi ý theo quỹ thời gian rảnh, kết hợp đồ thị DAG, BKT mở rộng theo độ khó, mô hình suy giảm trí nhớ và biến thể SM-2.
- Bản đồ tri thức tương tác kèm mô phỏng suy giảm trí nhớ theo thời gian.
- Gia sư hội thoại truyền phát trực tiếp (SSE) gắn trích dẫn số trang PDF gốc, chế độ tự giảng lại (Feynman) và vấn đáp chẩn đoán 3 tác tử.
- Thẻ ghi nhớ lặp lại ngắt quãng, trắc nghiệm thích ứng theo luật và phòng thi thử tổng hợp bấm giờ.

---

## Cài đặt và chạy trên máy cục bộ

### Yêu cầu môi trường
- Python 3.12 (khuyến nghị)
- Node.js 20 trở lên (khuyến nghị Node 22) và `npm`
- (Tùy chọn) `GEMINI_API_KEY` từ Google AI Studio. Nếu chưa có key, hệ thống vẫn chạy được bằng bộ xử lý dự phòng nội bộ bám sát văn bản PDF.

### Bước 1: Clone mã nguồn và cấu hình biến môi trường

```bash
git clone https://github.com/hoang180/LearnOS-EDU.git
cd LearnOS-EDU
cp .env.example .env
```

Mở tệp `.env` và điền `GEMINI_API_KEY` (có thể bỏ trống nếu chỉ chạy thử chế độ nội bộ, hoặc nhập sau trong mục **Cài đặt** của Cổng Giảng viên).

### Bước 2: Cài đặt Backend

**macOS / Linux:**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cd ..
```

**Windows (PowerShell / CMD):**
```cmd
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
cd ..
```

### Bước 3: Cài đặt Frontend

```bash
cd frontend
npm install
cd ..
```

### Bước 4: Khởi chạy ứng dụng

- **macOS:** chạy `./run_learnos.sh`
- **Windows:** nháy đúp hoặc chạy `run_learnos.bat`
- **Chạy thủ công (mọi hệ điều hành — mở 2 terminal):**
  - Terminal 1 (Backend):
    ```bash
    cd backend
    ./venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
    ```
  - Terminal 2 (Frontend):
    ```bash
    cd frontend
    npm run dev -- --host 127.0.0.1 --port 5173
    ```

Sau khi chạy xong:
- Giao diện web: `http://127.0.0.1:5173`
- Tài liệu API (Swagger): `http://127.0.0.1:8000/docs`

### Chạy bằng Docker (không cần cài Python / Node)

```bash
docker build -t learnos .
docker run --rm -p 8000:8000 -e GEMINI_API_KEY="your_key_here" learnos
```

Mở trình duyệt tại `http://127.0.0.1:8000` (FastAPI phục vụ cả giao diện lẫn API trên cùng cổng 8000).

---

## Tài khoản mặc định và quy trình thử nhanh

Mặc định `AUTO_SEED_DEMO=false` nên cơ sở dữ liệu khởi tạo sạch với 1 tài khoản quản trị:
- **Email:** `admin@learnos.edu.vn`
- **Mật khẩu:** `admin123456`

Quy trình thử nhanh từ đầu:
1. Đăng nhập vào **Cổng Giảng viên** bằng tài khoản quản trị ở trên.
2. Tạo một khóa học mới, tải lên một tệp PDF có lớp văn bản (có thể dùng các tệp trong thư mục `eval_corpus/`).
3. Bấm trích xuất đồ thị tri thức, sau đó sinh hoặc thêm câu hỏi.
4. Vào mục **Học viên** để ghi danh email học viên (hoặc bấm **Xem giao diện Học viên** để kiểm tra trực tiếp).

---

## Chạy kiểm thử và đánh giá thực nghiệm

**Kiểm thử tự động Backend (62 ca):**
```bash
cd backend
./venv/bin/pytest -q
```

**Đánh giá thực nghiệm trên 4 giáo trình thật trong `eval_corpus/`:**
```bash
cd backend
# Chế độ dự phòng nội bộ (không cần API key)
./venv/bin/python scripts/evaluate_strict.py --mode offline

# Chế độ kết nối Gemini thực tế (cần GEMINI_API_KEY)
./venv/bin/python scripts/evaluate_strict.py --mode live
```

Kết quả đo kiểm đã lưu sẵn trong thư mục `eval_results/` (`eval_results_real.md` cho offline và `eval_results_real_live.md` cho live).

---

## Cấu trúc thư mục

```text
LearnOS-EDU/
├── backend/
│   ├── app/
│   │   ├── api/v1/          # Các cụm API REST và SSE
│   │   ├── core/            # Cấu hình, CSDL (SQLite/PostgreSQL), bảo mật phiên
│   │   ├── engines/         # BKT, Decay, DAG, Recommendation, Multi-Agent Engines
│   │   ├── models/          # 16 bảng dữ liệu SQLAlchemy
│   │   └── services/        # Tách trang PDF, trích dẫn, gọi Gemini
│   ├── scripts/             # Kịch bản đánh giá thực nghiệm (evaluate_strict.py)
│   └── tests/               # 12 tệp kiểm thử tự động (62 ca pytest)
├── frontend/                # Giao diện React + Vite + React Flow + KaTeX
├── eval_corpus/             # 4 tệp PDF thực tế dùng cho thực nghiệm
├── eval_results/            # Nhật ký kết quả thực nghiệm (offline & live)
├── Dockerfile               # Đóng gói multi-stage chạy 1 máy chủ
├── render.yaml              # Cấu hình triển khai Render + PostgreSQL
├── run_learnos.sh           # Script chạy nhanh cho macOS
└── run_learnos.bat          # Script chạy nhanh cho Windows
```

## Giới hạn hiện tại

- **PDF dạng ảnh quét (scan):** Hệ thống dùng `pypdf` nên chỉ đọc được PDF có lớp văn bản nhúng sẵn; tệp scan ảnh (như `eval_corpus/computer-vision.pdf`) chưa hỗ trợ do chưa tích hợp OCR.
- **Kích thước tải lên:** Giới hạn mỗi tệp PDF tối đa 20 MB.
- **Môi trường đám mây miễn phí:** Trên gói miễn phí Render (`render.yaml`), cơ sở dữ liệu PostgreSQL đi kèm có thời hạn 30 ngày; nếu chạy lâu dài cần trỏ `DATABASE_URL` sang dịch vụ PostgreSQL miễn phí không giới hạn thời gian (như Neon).
