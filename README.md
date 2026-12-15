# 🍡 Mochi Money – Cute Personal Finance Manager

**Mochi Money** là ứng dụng Web quản lý chi tiêu cá nhân thực tế với phong cách **Cute, Kawaii, Pastel, Minimalist & Cozy**, kết hợp cân bằng giữa trải nghiệm dễ thương và kiến trúc Full-stack chuyên nghiệp (React + Vite + TypeScript + MUI + SCSS Modules + Node.js + Express + Prisma + PostgreSQL + Gemini AI).

---

## ✨ Tính năng nổi bật

- **Module 1 – Dashboard Tổng quan**: Tổng số dư, tổng thu/chi, số tiền còn lại, tỷ lệ chi/thu, biểu đồ thu chi & phân bổ danh mục, giao dịch gần đây, khoản chi lớn nhất, tiến độ ngân sách & mục tiêu tiết kiệm, lọc theo Ngày / Tuần / Tháng / Năm.
- **Module 2 – Quản lý Thu Chi**: CRUD đầy đủ, tìm kiếm, lọc theo loại/danh mục/ví/khoảng thời gian, phân trang, đính kèm hình ảnh hóa đơn, nút thêm nhanh `+` nổi bật.
- **Module 3 – Danh mục Chi tiêu**: Khởi tạo sẵn 12 danh mục Chi tiêu & 6 danh mục Thu nhập chuẩn Việt Nam; hỗ trợ tạo/sửa/xóa kèm chọn icon Lucide & màu pastel riêng.
- **Module 4 – Quản lý Ngân sách**: Ngân sách tổng theo tháng & ngân sách theo từng danh mục, thanh tiến trình Xanh (<80%) / Vàng (80–99%) / Đỏ (≥100%), tự động tạo cảnh báo tại mốc **80%, 90%, 100%**.
- **Module 5 – Mục tiêu Tiết kiệm**: Các mẫu sẵn (Mua điện thoại, Mua laptop, Du lịch, Mua xe, Quỹ dự phòng, Tùy chỉnh), nạp thêm tiền (có thể trừ trực tiếp từ ví), hiệu ứng pháo hoa & Mochi chúc mừng khi đạt 100%.
- **Module 6 – Thống kê & Báo cáo**: Báo cáo theo Ngày / Tuần / Tháng / Quý / Năm, so sánh 6 tháng gần nhất, biến động tỷ lệ tiết kiệm, top danh mục, **xuất báo cáo Excel (`.xlsx`) và PDF (`.pdf`)** hỗ trợ tiếng Việt.
- **Module 7 – Ví & Tài khoản**: Quản lý đa ví (Tiền mặt, Ngân hàng, Ví điện tử, Thẻ tín dụng, Tùy chỉnh), cập nhật số dư nguyên tử, **chuyển tiền giữa các ví** không tính nhầm thành thu nhập hoặc chi tiêu.
- **Module 8 – Giao dịch Định kỳ**: Lặp lại Hằng ngày / Hằng tuần / Hằng tháng / Hằng năm, tạm dừng/tiếp tục, thực thi ngay hoặc tự động đồng bộ khi đến hạn.
- **Module 9 – Nhật ký Tài chính**: Ghi chú mỗi ngày theo giao diện **Timeline** (tiêu vào đâu, khoản chi không cần thiết, tiết kiệm được bao nhiêu, kế hoạch tài chính, tâm trạng).
- **Module 10 – Cài đặt**: Thông tin cá nhân, tải ảnh đại diện, đổi mật khẩu, tiền tệ VND & ngày tháng Việt Nam, chế độ **Sáng / Tối (Cozy Dark Mode)**, cấu hình thông báo, **Sao lưu & Khôi phục dữ liệu JSON**, đăng xuất.
- **Mochi AI Financial Assistant**: Phân tích thói quen chi tiêu, phát hiện danh mục tăng bất thường, gợi ý tiết kiệm, tổng kết cuối tuần/cuối tháng và chat hỏi đáp sử dụng **100% dữ liệu giao dịch thật** trong PostgreSQL kết hợp **Gemini API**.

---

## 🛠 Công nghệ sử dụng

- **Frontend**: React 18, Vite, TypeScript, Material UI (MUI v6), SCSS Modules (không dùng Tailwind CSS), Lucide React, Recharts, Axios, Day.js.
- **Backend**: Node.js, Express, TypeScript, Prisma ORM, PostgreSQL 16 (`DECIMAL(15,2)`), JWT + Refresh Token Rotation, Zod, Multer, Swagger UI (`/api-docs`), ExcelJS, PDFKit, Google Gemini API (`@google/generative-ai`).

---

## 💻 Hướng dẫn cài đặt và chạy trên Windows

### 1. Yêu cầu hệ thống
- **Node.js** `>= 20.x` (tải tại https://nodejs.org)
- **Docker Desktop** (khuyên dùng để chạy PostgreSQL 16 nhanh chóng) hoặc cài trực tiếp **PostgreSQL 16** trên Windows.

### 2. Khởi động PostgreSQL bằng Docker Compose
Mở **PowerShell** tại thư mục gốc dự án (`d:\AppQuanLyChiTieu`):

```powershell
Copy-Item .env.example .env
docker compose up -d
```

Kiểm tra container PostgreSQL đã khỏe mạnh:
```powershell
docker compose ps
```

### 3. Cấu hình & chạy Backend
```powershell
cd backend
Copy-Item .env.example .env
# (Tùy chọn) Mở file backend\.env để điền GEMINI_API_KEY và đổi JWT secrets

npm install
npx prisma generate
npx prisma migrate deploy
npx prisma db seed
npm run dev
```
- Backend API chạy tại: `http://localhost:4000`
- Tài liệu API Swagger UI: `http://localhost:4000/api-docs`
- Tài khoản mẫu sau khi seed:
  - **Email**: `mochi@mochimoney.vn`
  - **Mật khẩu**: `Mochi@2026`

### 4. Cấu hình & chạy Frontend
Mở một cửa sổ **PowerShell** mới tại thư mục gốc dự án:

```powershell
cd frontend
Copy-Item .env.example .env
npm install
npm run dev
```
- Truy cập ứng dụng tại: `http://localhost:5173`

---

## 🧪 Chạy bộ kiểm thử tích hợp & bảo mật

Đảm bảo PostgreSQL đang chạy và đã migrate, sau đó chạy:
```powershell
cd backend
npm run test:integration
```
Bộ test tự động kiểm tra 11 kịch bản: Auth + Refresh Token Rotation, 18 danh mục mặc định, chuyển tiền giữa ví không lệch thu/chi, cập nhật số dư nguyên tử, cảnh báo ngân sách 90%, bảo mật cô lập dữ liệu giữa 2 tài khoản, hoàn thành mục tiêu tiết kiệm 100%, giao dịch định kỳ, nhật ký, xuất Excel/PDF, Mochi AI dùng dữ liệu thật và sao lưu JSON.

---

## 🚀 Hướng dẫn triển khai Production

### 1. Chuẩn bị biến môi trường Production
- **Tuyệt đối không** dùng secret mặc định trong `.env.example`. Hãy tạo chuỗi ngẫu nhiên 64+ ký tự cho `JWT_ACCESS_SECRET` và `JWT_REFRESH_SECRET`.
- Đặt `NODE_ENV=production`.
- Đặt `FRONTEND_URL` trỏ đúng tên miền frontend (VD: `https://mochimoney.yourdomain.com`).
- Cung cấp `DATABASE_URL` trỏ tới Managed PostgreSQL (Supabase, Neon, Render PostgreSQL, RDS, hoặc PostgreSQL tự vận hành có SSL).
- Cung cấp `GEMINI_API_KEY` nếu muốn kích hoạt Gemini AI thế hệ mới cho Mochi AI.

### 2. Build & Triển khai Backend (Node.js / Render / Railway / VPS)
```bash
cd backend
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
npm start
```
> **Lưu ý lưu trữ file upload**: Thư mục `backend/uploads` lưu ảnh hóa đơn và avatar. Khi deploy production trên nền tảng stateless (Render/Railway), hãy mount Persistent Disk vào `/uploads` hoặc chuyển adapter sang S3/Cloudflare R2.

### 3. Build & Triển khai Frontend (Vercel / Netlify / Nginx)
Thiết lập biến môi trường `VITE_API_URL=https://api.yourdomain.com/api`, sau đó:
```bash
cd frontend
npm ci
npm run build
```
Thư mục đầu ra `frontend/dist` là tệp tĩnh sẵn sàng phục vụ trên Vercel, Netlify hoặc Nginx (nhớ cấu hình SPA fallback `try_files $uri /index.html;`).

---

## 📚 Tài liệu bổ sung
- Kiến trúc hệ thống: `docs/ARCHITECTURE.md`
- Đặc tả REST API: `docs/API_SPEC.md`
