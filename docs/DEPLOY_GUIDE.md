# 🚀 Hướng Dẫn Deploy Mochi Money Cho Mọi Người Dùng Thử

Dự án đã được cấu hình sẵn đầy đủ file production:
- `render.yaml` – Deploy Backend + PostgreSQL 16 trên **Render.com** (miễn phí).
- `frontend/vercel.json` – Deploy Frontend trên **Vercel** (miễn phí, hỗ trợ SPA routing).
- `docker-compose.prod.yml` + `backend/Dockerfile` + `frontend/Dockerfile` – Deploy trọn gói bằng Docker trên VPS.

---

## Cách 1 (Khuyên dùng – Miễn phí 0đ, chạy 24/7): GitHub + Render + Vercel

### Bước 1: Đẩy code lên GitHub
Mở PowerShell tại `d:\AppQuanLyChiTieu`:
```powershell
git init
git add .
git commit -m "feat: Mochi Money full-stack production release"
git branch -M main
# Tạo 1 repo mới trên GitHub (VD: mochi-money) rồi chạy:
git remote add origin https://github.com/<TEN_GITHUB_CUA_BAN>/mochi-money.git
git push -u origin main
```
*(File `backend/.env` đã có trong `.gitignore` nên sẽ KHÔNG bị lộ secret lên GitHub.)*

### Bước 2: Deploy Backend + PostgreSQL 16 lên Render.com (tự động từ `render.yaml`)
1. Đăng nhập https://render.com bằng tài khoản GitHub.
2. Chọn **New +** → **Blueprint** → chọn repo `mochi-money`.
3. Render sẽ tự đọc file `render.yaml` và tạo cùng lúc:
   - Database PostgreSQL 16 (`mochi-money-db`, vùng Singapore gần Việt Nam).
   - Backend API (`mochi-money-api`, tự sinh `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, tự chạy `prisma migrate deploy` khi khởi động).
4. Trong bước cấu hình biến môi trường trên Render:
   - `FRONTEND_URL`: tạm điền `https://mochi-money.vercel.app` (sau khi có link Vercel thật thì quay lại cập nhật đúng domain).
   - `GEMINI_API_KEY`: dán API key từ https://aistudio.google.com/apikey (để bật Mochi AI & OCR hóa đơn).
   - `VIETQR_BANK_ID` / `VIETQR_ACCOUNT_NO` / `VIETQR_ACCOUNT_NAME`: điền số tài khoản ngân hàng nhận tiền gói Mochi Pro của bạn.
5. Chờ ~3 phút deploy xong, kiểm tra thử `https://<ten-service>.onrender.com/api/health` trả về `{"status":"ok"}`.
6. *(Tùy chọn)* Mở tab **Shell** trên Render (hoặc chạy từ máy local với External Database URL) để tạo tài khoản Admin & dữ liệu mẫu:
   ```bash
   npx prisma db seed
   npx tsx prisma/createAdmin.ts
   ```
   - Tài khoản Admin mặc định: `admin@mochimoney.vn` / `Admin@2026` (nhớ đổi mật khẩu ngay sau khi đăng nhập!).

### Bước 3: Deploy Frontend lên Vercel (miễn phí, tốc độ cực nhanh)
1. Đăng nhập https://vercel.com bằng GitHub → **Add New Project** → chọn repo `mochi-money`.
2. Thiết lập:
   - **Root Directory**: chọn `frontend`
   - **Framework Preset**: `Vite`
   - **Environment Variables**: thêm biến:
     - `VITE_API_URL` = `https://<ten-service>.onrender.com/api`
3. Bấm **Deploy** → sau ~1 phút bạn sẽ nhận link công khai `https://mochi-money-xxxx.vercel.app`!
4. Quay lại Render → **Environment** → cập nhật `FRONTEND_URL` thành đúng link Vercel vừa nhận (không có dấu `/` ở cuối) rồi lưu để CORS hoạt động chuẩn.

---

## Cách 2: Deploy trọn gói lên VPS bằng Docker Compose
Trên máy chủ VPS (Ubuntu/Debian đã cài Docker):
```bash
git clone https://github.com/<TEN_GITHUB_CUA_BAN>/mochi-money.git
cd mochi-money
cp .env.example .env
# Sửa .env: đổi POSTGRES_PASSWORD, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, FRONTEND_URL, GEMINI_API_KEY
docker compose -f docker-compose.prod.yml up -d --build
```
Ứng dụng chạy ngay tại `http://<IP_VPS>` (Frontend + Backend + PostgreSQL 16 tự động migrate!).

---

## Cách 3: Gửi link dùng thử nhanh trong 30 giây từ máy Windows (Cloudflare Tunnel)
Nếu bạn muốn bạn bè mở thử ngay bản đang chạy trên máy Windows hiện tại (cổng `5173`) mà chưa cần tạo tài khoản Render/Vercel:
```powershell
winget install Cloudflare.cloudflared
cloudflared tunnel --url http://127.0.0.1:5173
```
Cloudflare sẽ cấp ngay 1 đường link HTTPS dạng `https://xxxx.trycloudflare.com` (vì Vite đã proxy sẵn `/api` và `/uploads` sang Backend `4001`, nên mọi người chỉ cần 1 link duy nhất này là dùng được đầy đủ tất cả tính năng!).
> Lưu ý: thêm link `https://xxxx.trycloudflare.com` vào `FRONTEND_URL` nếu muốn gọi API chéo miền; nếu dùng chung qua Vite proxy thì hoạt động ngay.
