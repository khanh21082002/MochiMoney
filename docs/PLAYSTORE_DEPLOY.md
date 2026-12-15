# Hướng dẫn phát hành Mochi Money trên Mobile (PWA & CH Play / Android)

Tài liệu này hướng dẫn chi tiết cách đưa **Mochi Money** từ Web Production lên điện thoại theo 2 giai đoạn thực tế trên máy tính **Windows**.

---

## Giai đoạn 1: Cài trực tiếp như App thật bằng PWA (0đ — dùng được ngay hôm nay)

Mochi Money đã được cấu hình sẵn **PWA (Progressive Web App)** (`manifest.webmanifest`, `sw.js`, Icon Mochi 192/512px, Bottom Tab Bar cho mobile và Safe Area cho tai thỏ).

Sau khi push code lên GitHub, Vercel tự động cập nhật tại `https://mochi-money-alpha.vercel.app/`:

- **Trên iPhone / iPad (Safari):**
  1. Mở `https://mochi-money-alpha.vercel.app/` bằng **Safari**.
  2. Bấm nút **Chia sẻ (Share)** ở thanh dưới cùng.
  3. Chọn **Thêm vào MH chính (Add to Home Screen)** → bấm **Thêm**.
  4. Mở icon Mochi ngoài màn hình chính: ứng dụng chạy toàn màn hình không thanh địa chỉ, có thanh tab dưới chân màn hình như app native.

- **Trên Android (Chrome):**
  1. Mở `https://mochi-money-alpha.vercel.app/` bằng **Chrome**.
  2. Bấm biểu tượng **3 chấm (⋮)** góc phải trên → chọn **Cài đặt ứng dụng (Install app)** hoặc **Thêm vào màn hình chính**.

---

## Giai đoạn 2: Build file `.aab` trên Windows và đẩy lên CH Play (\$25)

Dự án Android native bằng **Capacitor 6** đã được khởi tạo sẵn tại thư mục `frontend/android/` với:
- **Application ID (Package Name):** `vn.mochimoney.app`
- **App Name:** `Mochi Money`
- **Icon Launcher:** Bộ icon Mochi chuẩn mọi mật độ màn hình (`mdpi` → `xxxhdpi`)
- **Hardware Back Button & StatusBar / SplashScreen:** Đã tích hợp sẵn trong `frontend/src/utils/nativeMobile.ts`
- **Store Compliance:**
  - Có nút **Tự xóa tài khoản vĩnh viễn** ngay trong màn hình **Cài đặt** (bắt buộc bởi Google Play & Apple).
  - Có 2 trang công khai `/privacy` và `/terms`.
  - Backend đã tự động mở CORS cho origin Capacitor (`https://localhost`, `capacitor://localhost`).
  - Tự động ẩn nút chuyển khoản VietQR khi chạy trong bản App Store/CH Play để tránh vi phạm chính sách thanh toán nội dung số.

### Bước 1: Cài đặt Android Studio trên Windows
1. Tải **Android Studio** (bản mới nhất) tại: https://developer.android.com/studio
2. Cài đặt theo mặc định (đảm bảo đã tích chọn **Android SDK** và **Android SDK Platform-Tools**).
3. Mở Android Studio lần đầu để hoàn tất tải Android SDK (khuyến nghị cài Android API 34 hoặc API 35 — Google Play yêu cầu `targetSdk >= 34/35`).

### Bước 2: Cấu hình URL Backend Production cho bản Mobile
Vì ứng dụng Android chạy gói giao diện cục bộ (không có proxy `/api` của Vite), bạn **bắt buộc** chỉ định URL Backend Render của bạn trước khi build:

Tạo file `frontend/.env.production` (file này chỉ dùng trên máy bạn hoặc điền URL Render thật):
```env
VITE_API_URL=https://<ten-service-backend-cua-ban>.onrender.com/api
```
*(Thay `<ten-service-backend-cua-ban>.onrender.com` bằng đúng link Backend trên Render của bạn, ví dụ `https://mochi-money-api.onrender.com/api`.)*

### Bước 3: Build Web & đồng bộ sang dự án Android
Mở PowerShell tại `d:\AppQuanLyChiTieu\frontend` và chạy:

```powershell
npm run mobile:sync
```

Lệnh này sẽ tự động:
1. Build bản Production mới nhất của Frontend (`dist/`) trỏ thẳng tới Backend Render.
2. Copy toàn bộ mã nguồn web và đồng bộ các plugin Capacitor vào `frontend/android/`.

### Bước 4: Mở Android Studio & chạy thử trên điện thoại thật / máy ảo
```powershell
npm run mobile:android
```
- Đợi Android Studio chạy **Gradle Sync** (lần đầu mất khoảng 2–5 phút để tải thư viện Android).
- Cắm điện thoại Android (đã bật **USB Debugging**) hoặc tạo máy ảo **AVD (Pixel)** rồi bấm nút **Run (▶)** để kiểm tra mọi tính năng chạy mượt với server Render.

### Bước 5: Xuất file `.aab` (Android App Bundle) ký số để nộp lên CH Play
1. Trong Android Studio, vào menu: **Build → Generate Signed App Bundle / APK...**
2. Chọn **Android App Bundle** → bấm **Next**.
3. Ở mục **Key store path**, bấm **Create new...** để tạo khóa ký ứng dụng (chỉ cần tạo 1 lần duy nhất):
   - Lưu file `.jks` ở một thư mục riêng an toàn bên ngoài Git (ví dụ `D:\Keys\mochi-money-upload.jks`, **tuyệt đối không đưa lên GitHub và không làm mất file này!**).
   - Đặt mật khẩu Key store, Alias (`mochi-upload`), mật khẩu Key và thông tin tổ chức/cá nhân của bạn.
4. Chọn Build Variant: **release** → bấm **Create**.
5. File kết quả nằm tại:
   `frontend/android/app/release/app-release.aab`

---

## Bước 6: Đăng ký Google Play Console & Phát hành lên CH Play

1. **Đăng ký tài khoản Google Play Console** tại https://play.google.com/console:
   - Chọn loại tài khoản **Cá nhân (Personal)** — phí **\$25** đóng 1 lần duy nhất (thẻ Visa/Mastercard).
   - Xác minh danh tính bằng CCCD/Hộ chiếu (duyệt trong 1–3 ngày).
2. **Tạo ứng dụng mới (`Create app`):**
   - Tên ứng dụng: `Mochi Money - Quản lý chi tiêu`
   - Ngôn ngữ mặc định: `Tiếng Việt (Vietnamese)`
   - Loại: **App** | **Free**
3. **Hoàn thiện mục App Content (Bắt buộc):**
   - **Privacy Policy URL:** `https://mochi-money-alpha.vercel.app/privacy`
   - **Delete Account URL:** `https://mochi-money-alpha.vercel.app/settings` (nêu rõ người dùng có thể tự xóa tài khoản vĩnh viễn trong *Cài đặt → Vùng nguy hiểm → Xóa vĩnh viễn tài khoản*).
   - **Data Safety (An toàn dữ liệu):** Khai báo có thu thập Email, Tên, Dữ liệu tài chính cá nhân (chỉ dùng cho chức năng ứng dụng, mã hóa khi truyền qua HTTPS, cho phép người dùng tự xóa toàn bộ dữ liệu).
   - **App Access (Tài khoản kiểm duyệt):** Cung cấp 1 tài khoản test (email + mật khẩu) để nhân viên Google đăng nhập kiểm tra các tính năng bên trong.
4. **Hoàn thiện Store Listing:**
   - App icon `512 × 512 px`: dùng ngay file `frontend/public/icons/icon-512.png`.
   - Feature Graphic `1024 × 500 px`: thiết kế 1 banner pastel giới thiệu Mochi Money.
   - Chụp 4–6 ảnh màn hình điện thoại (Dashboard, Nhập nhanh AI, Chia bill nhóm, Mochi Store, Báo cáo).
5. **Thử nghiệm kín 14 ngày (Bắt buộc với tài khoản Cá nhân mới):**
   - Vào **Testing → Closed testing → Create track**.
   - Tải lên file `app-release.aab`.
   - Mời ít nhất **12 người dùng Android** (bạn bè/người thân) dùng Gmail tham gia link opt-in và cài app liên tục trong **14 ngày**.
6. **Phát hành chính thức (Production):**
   - Sau 14 ngày, bấm **Apply for production access** → điền form ngắn mô tả phản hồi tester → Google duyệt (thường 2–5 ngày) là **Mochi Money** chính thức xuất hiện trên CH Play!

---

## Cách cập nhật phiên bản mới sau này

Mỗi lần nâng cấp giao diện/tính năng cho bản Android:
1. Mở `frontend/android/app/build.gradle`, tăng `versionCode` (+1, ví dụ `1` → `2`) và cập nhật `versionName` (ví dụ `"1.0.0"` → `"1.1.0"`).
2. Chạy `npm run mobile:sync`.
3. Mở Android Studio (`npm run mobile:android`) → **Build → Generate Signed App Bundle** bằng đúng file `.jks` cũ → tải file `.aab` mới lên Google Play Console.

---

## Giai đoạn 3 (Tùy chọn sau này): Mở rộng sang App Store (iOS)

Khi đã có người dùng ổn định và muốn lên iOS:
- Cần tài khoản **Apple Developer Program (\$99/năm)** và máy Mac (hoặc dịch vụ CI như Codemagic/GitHub Actions macOS runner).
- Chạy `npm install @capacitor/ios && npx cap add ios && npx cap sync ios`, mở `frontend/ios/App/App.xcworkspace` bằng Xcode để build lên TestFlight & App Store.
- Nếu mở bán gói **Mochi Pro** ngay trong app iOS/Android, tích hợp **RevenueCat** (`@revenuecat/purchases-capacitor`) để kết nối Google Play Billing & Apple In-App Purchase tuân thủ 100% chính sách store.
