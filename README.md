# Ezam — Hệ thống tạo đề thi, học liệu bằng AI và tổ chức thi trực tuyến thời gian thực

Ezam là ứng dụng web hỗ trợ giáo viên biên soạn đề thi trắc nghiệm, giáo án và slide bài giảng bằng Google Gemini AI, đồng thời tổ chức kiểm tra trực tuyến thời gian thực (Socket.IO), tự luyện theo hạn nộp, quản lý lớp học và chia sẻ học liệu cộng đồng.

## 1. Kiến trúc công nghệ
- **Frontend:** React 18, Vite 6, Tailwind CSS, React Router v6, Axios, Socket.IO Client, `qrcode.react`.
- **Backend:** FastAPI, Uvicorn, Python-SocketIO (ASGI), SQLAlchemy 2.0, Pydantic v2, PostgreSQL (`psycopg2-binary`), Google GenAI (`google-genai`), `python-docx`, `python-pptx`, `openpyxl`.
- **Chất lượng & CI/CD:** `ruff` (Python), `ESLint` (React/JS), `coverage.py` (92% line coverage), `Playwright` (E2E), `Gitleaks` (secret scan), GitHub Actions + Docker Compose + GHCR + Caddy Auto-HTTPS & DuckDNS trên **AWS EC2**.
- **Bản triển khai thực tế (Live Production):** https://ezam-hcmute.duckdns.org *(Swagger API: https://ezam-hcmute.duckdns.org/docs | Health Check: https://ezam-hcmute.duckdns.org/api/health)*

## 2. Chức năng chính
1. **Tạo học liệu & Đề thi AI:** Nhập text hoặc tải `.pdf`/`.docx`/`.txt` → Gemini AI sinh đề trắc nghiệm 4 phương án, giáo án Markdown (xuất `.docx`), slide bài giảng (xuất `.pptx`) với cơ chế fallback model tự động.
2. **Phòng thi trực tuyến Real-time:** Mã phòng 6 ký tự + mã QR (`/join?code=...`), trộn thứ tự câu hỏi & đảo đáp án cố định theo từng học sinh, cảnh báo chuyển tab / rời cửa sổ / copy-paste real-time, đồng bộ đồng hồ server, khôi phục bài làm khi rớt mạng và bảng xếp hạng trực tiếp.
3. **Thống kê & Xuất báo cáo:** Phổ điểm, phân tích tỉ lệ đúng/sai theo từng câu hỏi (Item Analysis), xuất bảng điểm CSV / Excel (`.xlsx` 2 sheet) và xuất đề thi Word (`.docx` kèm bảng đáp án).
4. **Lớp học, Tài khoản Học sinh, Tự luyện & Kho cộng đồng:** Quản lý lớp học + import danh sách `.xlsx`/`.csv`, tài khoản học sinh + biểu đồ tiến bộ, chế độ Tự luyện theo hạn nộp (`/practice/:code`), chia sẻ công khai & nhân bản (Clone) học liệu.

## 3. Cài đặt và chạy cục bộ (Local)
### Yêu cầu môi trường
- Python `>= 3.12`, Node.js `>= 20`, PostgreSQL `>= 15`.

### Cấu hình biến môi trường (`backend/.env`)
Tạo file `backend/.env` (không commit lên Git) với các biến:
```env
DATABASE_URL=postgresql://postgres:<password>@localhost:5432/WebApp
JWT_SECRET_KEY=<chuoi-bi-mat-toi-thieu-32-bytes>
ACCESS_TOKEN_EXPIRE_MINUTES=60
GEMINI_API_KEY=<google-gemini-api-key>
```

### Khởi tạo Database & Chạy ứng dụng
```powershell
# 1. Cài đặt thư viện Backend & khởi tạo bảng PostgreSQL
cd backend
python -m venv ..\.venv
..\.venv\Scripts\pip install -r requirements.txt
..\.venv\Scripts\python init_db.py

# 2. Chạy Backend (Port 8000)
..\.venv\Scripts\python -m uvicorn main:app --reload --port 8000

# 3. Cài đặt & chạy Frontend (Port 5173)
cd ..\frontend
npm install
npm run dev
```
*(Trên Windows có thể chạy nhanh cả 2 server bằng `start_app.bat`.)*
- Frontend: `http://localhost:5173`
- Backend Swagger Docs: `http://localhost:8000/docs`
- Health Check: `GET http://localhost:8000/api/health`

## 4. Lệnh kiểm thử & phân tích tĩnh
```powershell
# Backend: Lint + Unit Tests + Coverage
cd backend
..\.venv\Scripts\ruff check app main.py init_db.py
..\.venv\Scripts\coverage run -m unittest discover -s tests
..\.venv\Scripts\coverage report -m

# Frontend: Lint + Production Build + Playwright E2E
cd frontend
npm run lint
npm run build
npm test
```

## 5. Tài liệu liên quan
- [CODING_CONVENTION.md](CODING_CONVENTION.md) — Quy ước mã nguồn và quy trình Git/PR.
- [TEST_PLAN.md](TEST_PLAN.md) — Kế hoạch kiểm thử, độ phủ mã, benchmark AI và danh sách defect.
- [DEPLOYMENT.md](DEPLOYMENT.md) — Hướng dẫn triển khai thực tế trên AWS EC2 + Docker Compose + Caddy HTTPS + DuckDNS.
- `docs/reports/` — Báo cáo gốc từ `ruff`, `ESLint`, `coverage`, `secret_scan` và `ai_benchmark`.
