# Quy ước Mã nguồn (Coding Convention) — Dự án Ezam

Tài liệu này mô tả các quy tắc lập trình được thống nhất và kiểm tra tự động trong pipeline CI/CD của Ezam.

## 1. Backend (Python / FastAPI)
- **Phân lớp rõ ràng:**
  - `app/api/`: Chỉ định nghĩa route, kiểm tra quyền qua `Depends(...)` và gọi `app/services/`. Không viết logic nghiệp vụ hay SQL phức tạp trực tiếp trong route.
  - `app/services/`: Xử lý nghiệp vụ, transaction SQLAlchemy (luôn `rollback()` khi lỗi, không để lộ thông tin lỗi nội bộ ra HTTP response).
  - `app/schemas/`: Pydantic v2 với `alias_generator=to_camel`, `populate_by_name=True`, `strict=True`, `extra="forbid"` cho các DTO phòng thi/nộp bài.
  - `app/core/`: Hạ tầng lõi (DB, JWT/bcrypt, CORS, Socket.IO). **Cấm chạy SQL đồng bộ trực tiếp trên asyncio event loop** — mọi truy vấn DB từ Socket.IO handler phải chạy qua `asyncio.to_thread(...)`.
- **Đặt tên:**
  - Biến, hàm, module, thuộc tính ORM: `snake_case` (VD: `id_phong_thi`, `get_room_statistics`).
  - Lớp ORM / Pydantic Schema: `PascalCase` (VD: `PhongThi`, `RoomCreateSchema`).
  - Hằng số: `UPPER_SNAKE_CASE` (VD: `TIMEOUT_SECONDS`, `DEFAULT_MODEL`).
- **Phân tích tĩnh:** Kiểm tra bằng `ruff` (`backend/pyproject.toml`), yêu cầu **0 lỗi** (`E`, `F`, `W`, `B`) trước khi merge.

## 2. Frontend (React / Vite / Tailwind CSS)
- **Tổ chức thư mục:**
  - `src/pages/`: Thành phần mức trang theo route.
  - `src/components/`: Thành phần tái sử dụng (nhóm theo domain `exams/`, `materials/`, `rooms/`).
  - `src/services/`: Mọi lời gọi HTTP đi qua `apiClient.js` (Axios); mọi sự kiện WebSocket đi qua `socket.js`.
  - `src/hooks/`: Tách logic state phức tạp (`useExamSocket`, `useExamCountdown`, `useStudentExamAnswers`, `useRoomPolling`).
  - `src/utils/`: Hàm thuần xử lý validate, format, xuất CSV, lưu trữ `localStorage`/`sessionStorage`.
- **Đặt tên:**
  - Component React: `PascalCase` (`.jsx`, VD: `RoomCodePanel.jsx`).
  - Hook: bắt đầu bằng `use` (`useExamSocket.js`).
  - Hàm, biến, key JSON: `camelCase` khớp với Pydantic `to_camel`.
- **Phân tích tĩnh:** Kiểm tra bằng `ESLint 9` (`frontend/eslint.config.js`, `npm run lint`), yêu cầu **0 lỗi** trước khi merge.

## 3. Bảo mật & Quản lý cấu hình
- **Không hardcode secret:** Toàn bộ `DATABASE_URL`, `JWT_SECRET_KEY`, `GEMINI_API_KEY`, `CORS_ORIGINS` phải đọc từ biến môi trường hoặc `backend/.env` (được liệt kê trong `.gitignore`).
- **Quét secret tự động:** Chạy `Gitleaks` trong GitHub Actions (`security-scan` job) trên toàn bộ lịch sử commit.
- **Bảo mật đáp án thi:** Khi gửi đề thi cho học sinh, truy vấn SQL phải dùng whitelist cột và tuyệt đối không chọn hoặc truyền `dap_an_dung`.

## 4. Quy ước Git & Pull Request
- **Nhánh:** `Main` là nhánh ổn định sẵn sàng triển khai; `dev` là nhánh tích hợp phát triển; tính năng lớn tách nhánh `feature/<ten-tinh-nang>`.
- **Commit message:** Sử dụng tiền tố rõ nghĩa theo Conventional Commits: `feat:`, `fix:`, `test:`, `docs:`, `chore:`.
- **Merge:** Mọi thay đổi vào `Main` đi qua Pull Request và chỉ merge khi tất cả job CI (`backend-ci`, `frontend-ci`, `security-scan`, `docker-verify`) đạt trạng thái xanh.
