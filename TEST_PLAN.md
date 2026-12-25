# Kế hoạch Kiểm thử, Báo cáo Độ phủ & Danh sách Defect — Dự án Ezam

## 1. Chiến lược kiểm thử (4 tầng)
Ezam triển khai kiểm thử tự động trên 4 tầng, chạy hoàn toàn độc lập trong CI:
1. **Unit Testing (Backend):** Kiểm tra từng service nghiệp vụ (`gemini_service`, `exam_flow_service`, `grading_service`, `export_docx_service`, `export_pptx_service`, `export_xlsx_service`, `material_service`).
2. **API / Integration Testing (Backend):** Dùng `FastAPI TestClient` + SQLite in-memory kiểm tra xác thực JWT, phân quyền sở hữu, rollback transaction, biên điểm số, số lượng truy vấn SQL (tránh N+1) và xuất file Office thật.
3. **Real-time Socket.IO Testing (Backend):** Dùng `unittest.IsolatedAsyncioTestCase` mô phỏng đồng thời giáo viên và nhiều học sinh (phát đề, trộn câu hỏi/đảo đáp án, rớt mạng/khôi phục, báo vi phạm, nộp bài, đóng phòng).
4. **End-to-End UI Testing (Frontend):** **19 tệp kiểm thử Playwright (201 ca kiểm thử E2E)** kiểm tra giao diện desktop/mobile, luồng xác thực, tạo học liệu/đề thi, phòng chờ QR, làm bài đếm ngược, cảnh báo chuyển tab và thống kê.

## 2. Tổng hợp bộ Test Case tự động
| Nhóm chức năng | Tệp kiểm thử | Ca chính & ca lỗi (Negative/Edge cases) |
|---|---|---|
| Xác thực & Hồ sơ GV | `backend/tests/test_auth.py`, `frontend/tests/auth.spec.js`, `profile.spec.js`, `change-password.spec.js` | Đăng ký trùng email (409), sai mật khẩu (401), đổi mật khẩu không echo password khi 422, token hết hạn |
| Tạo đề & Học liệu AI | `backend/tests/test_gemini_service.py`, `test_exam.py`, `test_lesson_plan.py`, `test_slide_deck.py`, `test_material_upload.py` | Timeout 15s, JSON sai schema, đáp án trùng lặp, file không hợp lệ, lỗi 429/503/504 và fallback model |
| Phòng thi & Socket.IO | `backend/tests/test_room.py`, `test_socket.py`, `test_exam_flow.py`, `test_exam_recovery.py`, `test_phase1_room_features.py`, `frontend/tests/rooms.spec.js`, `exam-flow.spec.js`, `exam-recovery.spec.js`, `phase1-room-features.spec.js` | Phòng không tồn tại (404), phòng đã đóng (409), trộn đề & ánh xạ ngược đáp án, rớt mạng đóng băng thời gian, cảnh báo chuyển tab/copy-paste |
| Chấm điểm, Thống kê & Xuất file | `backend/tests/test_submission.py`, `test_leaderboard_support.py`, `test_room_statistics.py`, `test_export_files.py`, `test_phase2_analytics_exports.py`, `frontend/tests/leaderboard.spec.js`, `room-statistics.spec.js` | Nộp trùng không ghi đè điểm, học sinh chưa nộp không bị tính điểm 0, kiểm tra giới hạn `<= 4` truy vấn SQL, mở kiểm tra thật file `.docx`/`.pptx`/`.xlsx` |
| Lớp học, Tự luyện, Tài khoản HS & Cộng đồng | `backend/tests/test_phase5_ecosystem.py` | Import `.xlsx`/`.csv`, phân tách JWT học sinh/giáo viên (401), quá hạn nộp tự luyện (409), từ chối nhân bản đề riêng tư (404) |

## 3. Kết quả kiểm thử, Độ phủ mã & Metric AI (đo thực tế trên nhánh `Main` / `dev`)
- **Backend Unit/Integration/Socket Tests:** **228 / 228 PASS (100%)** (`docs/reports/coverage_report.txt`).
- **Frontend Playwright E2E Tests:** **201 / 201 PASS (100%)** trên **19 tệp kiểm thử (`frontend/tests/`)** ở cả Desktop (`1440×1000`) và Mobile (`390×844`, `360×844`), chạy ổn định trên GitHub Actions CI (`retries: 2` khi `CI=true`).
- **Backend Code Coverage (`coverage.py`):** **92% tổng độ phủ dòng lệnh** (3.077 statements, 238 missed — vượt ngưỡng Mức 5 ≥ 70%):
  - `export_pptx_service.py`: 100% | `material_service.py`: 100% | `socket_service.py`: 100%
  - `statistics_service.py`: 99% | `export_xlsx_service.py`: 97% | `export_docx_service.py`: 96% | `auth_service.py`: 95%
  - `exam_service.py`: 93% | `gemini_service.py`: 93% | `grading_service.py`: 92% | `room_service.py`: 90%
- **Phân tích tĩnh & Bảo mật:**
  - `ruff` (Backend): **0 errors** (`docs/reports/ruff_report.txt`).
  - `ESLint` (Frontend): **0 errors**, 7 warnings `react-hooks/exhaustive-deps` (`docs/reports/eslint_report.txt`) — đã được nhóm rà soát và giữ có chủ đích nhằm tránh vòng lặp re-render hoặc khởi tạo lại kết nối Socket.IO ngoài ý muốn.
  - Quét Secret: **0 secrets leaked** trên 208 tệp theo dõi và toàn bộ lịch sử Git (`docs/reports/secret_scan_report.txt`).
- **Benchmark Gemini AI (trên 3 bộ văn bản mẫu, mỗi bộ 3 câu):** **3/3 PASS (100% chuẩn JSON schema)**, thời gian phản hồi trung bình **2.65 giây** (`docs/reports/ai_benchmark_report.txt`).

## 4. Danh sách Defect đã phát hiện và xử lý (kèm minh chứng commit)
| Mã lỗi | Mô tả lỗi | Mức độ | Nguyên nhân gốc | Trạng thái | Minh chứng |
|---|---|---|---|---|---|
| DEF-01 | Sinh slide bằng Gemini bị lỗi schema `maxItems` và lỗi khi model quá tải | High | Schema JSON gửi Gemini vượt ràng buộc; chưa có model fallback | **Đã sửa** | Commit `81616b2` |
| DEF-02 | `PUT /api/rooms/{id}/settings` trả `422 Unprocessable Entity` | High | Dùng nhầm dependency `get_room_teacher` (đọc body `RoomCreateSchema`) thay vì `get_current_teacher` | **Đã sửa** | Commit `d8539c4` / `a00ed2b` |
| DEF-03 | `GET /api/rooms/{id}/statistics` tăng số truy vấn SQL lên 5 (vượt ngưỡng test `<= 4`) | Medium | Luôn query bảng `cau_hoi` ngay cả khi phòng chưa có dữ liệu `run` trong runtime | **Đã sửa** | Commit `a00ed2b` |
| DEF-04 | Thêm cột trực tiếp vào `de_thi`, `giao_an`, `hoc_sinh`, `phong_thi` làm lệch contract schema cũ và migration cũ | High | Thay đổi bảng hiện có phá vỡ tương thích ngược | **Đã sửa** | Tách sang 6 bảng mở rộng độc lập (`cau_hinh_phong_thi`, `hoc_lieu_cong_khai`, `lien_ket_hoc_sinh`…) tại commit `a00ed2b` |
| DEF-05 | Tạo đề thi bằng AI báo *"AI chưa sẵn sàng"* khi `gemini-3.5-flash-lite` gặp `503 UNAVAILABLE` | Critical | Luồng quiz chưa có model fallback; model fallback cũ `gemini-2.5-flash` trả `404` | **Đã sửa** | Bổ sung fallback sang `gemini-flash-latest` / `gemini-flash-lite-latest` / `gemini-3.1-flash-lite` (đã xác minh 3/3 PASS) |
| DEF-06 | `ruff` & `ESLint` phát hiện import/biến thừa và dấu ngoặc kép chưa escape trong JSX | Low | Chưa tích hợp linter vào CI từ đầu | **Đã sửa** | Đạt 0 errors trên cả `ruff` và `ESLint` (commit `da8b665`) |
| DEF-07 | Biểu đồ cột tiến bộ điểm số của học sinh (`StudentDashboardPage.jsx`) hiển thị sai chiều cao cột | Medium | Chiều cao phần trăm phụ thuộc container cha chưa có chiều cao tường minh | **Đã sửa** | Render chiều cao cột theo pixel tường minh tại commit `219c8cd` |
| DEF-08 | Một số ca kiểm thử Playwright E2E bị flake ngẫu nhiên khi chạy trên GitHub Actions runner | Medium | Độ trễ nhất thời của runner CI chưa có cơ chế retry tự động | **Đã sửa** | Bật `retries: process.env.CI ? 2 : 0` trong `frontend/playwright.config.js` tại commit `6219d3f` (201/201 PASS) |
