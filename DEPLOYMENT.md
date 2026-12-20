# Deployment Guide: AWS EC2 + Docker Compose + DuckDNS

Kiến trúc triển khai chạy toàn bộ hệ thống Ezam trên **1 máy ảo AWS EC2** với 4 container qua `docker-compose.yml`:
- `db`: PostgreSQL 16 (lưu dữ liệu vào volume `postgres_data`)
- `backend`: FastAPI + Socket.IO (`--workers 1`, tự chạy `init_db.py` khi khởi động)
- `frontend`: React + Vite (`dist/` phục vụ bởi Nginx với SPA fallback)
- `proxy`: Caddy (tự động cấp & gia hạn SSL Let's Encrypt cho tên miền DuckDNS, định tuyến `/api/*` & `/socket.io/*` vào `backend`, còn lại vào `frontend`)

---

## 1. Chuẩn bị AWS EC2 và DuckDNS

1. **Tạo EC2 Ubuntu** (`t2.micro` hoặc `t3.micro`), cấu hình **Security Group** mở các cổng:
   - `22` (TCP): SSH (nên giới hạn về IP máy bạn)
   - `80` (TCP): HTTP (bắt buộc để Caddy/Let's Encrypt xác minh SSL)
   - `443` (TCP): HTTPS
2. **Tạo tên miền DuckDNS** tại `https://www.duckdns.org` (ví dụ: `ezam-hcmute.duckdns.org`) và trỏ về **Public IPv4** của EC2.
3. **Cài Docker trên EC2 Ubuntu:**
   ```bash
   sudo apt-get update
   sudo apt-get install -y ca-certificates curl
   sudo install -m 0755 -d /etc/apt/keyrings
   sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
   sudo chmod a+r /etc/apt/keyrings/docker.asc
   echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $(. /etc/os-release && echo "$VERSION_CODENAME") stable" | sudo tee /etc/apt/sources.list.d/docker.list > /dev/null
   sudo apt-get update
   sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
   sudo usermod -aG docker ubuntu
   ```
   *(Đăng xuất SSH rồi đăng nhập lại để nhóm `docker` có hiệu lực).*
4. **Tạo file `.env` trên EC2:**
   ```bash
   mkdir -p ~/ezam/deploy/caddy
   nano ~/ezam/.env
   ```
   Sao chép mẫu từ `deploy/ec2.env.example` và điền thông tin thật:
   - `SITE_ADDRESS=ezam-hcmute.duckdns.org`
   - `PUBLIC_URL=https://ezam-hcmute.duckdns.org`
   - `CORS_ORIGINS=https://ezam-hcmute.duckdns.org`
   - `POSTGRES_PASSWORD`: chỉ dùng chữ và số (tránh `@`, `#`, `/` để không lỗi `DATABASE_URL`)
   - `JWT_SECRET_KEY`: chuỗi bí mật >= 32 ký tự
   - `GEMINI_API_KEY`: API key Gemini

---

## 2. Cấu hình GitHub Actions CI/CD (`.github/workflows/ci-cd.yml`)

Pipeline tự động chạy `backend-ci` (`ruff`, `unittest`, `coverage`), `frontend-ci` (`ESLint`, `vite build`, Playwright E2E) và `security-scan` (`Gitleaks`) trên nhánh `dev` / `Main`; khi push hoặc merge vào nhánh **`Main`**, workflow tự build Docker image đẩy lên **GitHub Container Registry (`ghcr.io`)** và SSH vào EC2 để cập nhật container.

Thêm các biến sau vào **GitHub Repo → Settings → Secrets and variables → Actions**:

- **Secrets:**
  - `EC2_HOST`: IP Public của EC2 (hoặc tên miền DuckDNS)
  - `EC2_USER`: `ubuntu` (mặc định của Ubuntu AMI)
  - `EC2_SSH_KEY`: toàn bộ nội dung file `.pem` dùng để SSH vào EC2
- **Variables (hoặc Secrets):**
  - `PUBLIC_URL`: URL đầy đủ có HTTPS, ví dụ `https://ezam-hcmute.duckdns.org` (dùng khi build Vite `VITE_API_BASE_URL` & `VITE_SOCKET_URL`)

---

## 3. Chạy thử Docker Compose ở máy local (tùy chọn)

```bash
cp deploy/ec2.env.example .env
# Sửa SITE_ADDRESS=:80, PUBLIC_URL=http://localhost, CORS_ORIGINS=http://localhost trong .env
docker compose up --build
```

Sau khi chạy xong, truy cập `http://localhost` để kiểm tra toàn bộ hệ thống.
