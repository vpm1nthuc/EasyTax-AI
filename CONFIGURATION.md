# Hướng dẫn cấu hình hệ thống KêDễ AI (EasyTax-AI)

Tài liệu này cung cấp toàn bộ quy trình thiết lập và triển khai KêDễ AI khi di chuyển mã nguồn từ môi trường phát triển sang tài khoản chính kết nối với GitHub, Firebase và Google Cloud Run.

---

## 1. Phân loại biến môi trường

### A. Biến môi trường lúc Vite Build (Frontend Client)
Các biến này được Vite nhúng trực tiếp vào bundle phía người dùng tại thời điểm biên dịch (`npm run build`). **Bắt buộc phải có tiền tố `VITE_`**:

| Tên biến | Bắt buộc | Mô tả |
| :--- | :---: | :--- |
| `VITE_FIREBASE_API_KEY` | Có | Web API Key của dự án Firebase (lấy từ Firebase Console > Project Settings > General) |
| `VITE_FIREBASE_AUTH_DOMAIN` | Có | Domain xác thực Firebase Auth, định dạng `<project-id>.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Có | Mã định danh dự án Firebase (Project ID) |
| `VITE_FIREBASE_STORAGE_BUCKET` | Tùy chọn | Bucket Firebase Cloud Storage (nếu dùng) |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Tùy chọn | Sender ID cho thông báo |
| `VITE_FIREBASE_APP_ID` | Có | Web App ID trong Firebase Console |
| `VITE_FIREBASE_FIRESTORE_DATABASE_ID`| Tùy chọn | `(default)` hoặc mã database Firestore Enterprise tùy biến |

> **Lưu ý quan trọng**: Trong quy trình CI/CD (GitHub Actions) hoặc Cloud Build, các biến `VITE_*` phải được cung cấp dưới dạng Repository Secrets/Variables hoặc Build Arguments để Vite nhúng vào thư mục `dist/`.

---

### B. Biến môi trường lúc Cloud Run Runtime (Backend Server)
Các biến này được Node.js/Express đọc từ `process.env` khi máy chủ vận hành, **tuyệt đối không được phơi bày ra trình duyệt**:

| Tên biến | Bắt buộc | Mô tả |
| :--- | :---: | :--- |
| `GEMINI_API_KEY` | Có | Google Gemini AI API Key dùng để trích xuất hóa đơn và chứng từ qua Gemini model |
| `GEMINI_MODEL` | Tùy chọn | Model AI sử dụng (mặc định: `gemini-3.5-flash-lite`) |
| `GOOGLE_CLOUD_PROJECT` | Tự động | Tự động gán bởi hạ tầng Google Cloud Run khi dịch vụ chạy |
| `FIREBASE_PROJECT_ID` | Tùy chọn | Dự phòng cho Firebase Admin nếu không dùng `GOOGLE_CLOUD_PROJECT` |
| `FIREBASE_AUTH_PROJECT_ID`| Tùy chọn | Dự phòng xác thực ID Token người dùng cho Firebase Admin |
| `PORT` | Tự động | Cổng lắng nghe máy chủ (Cloud Run mặc định 8080/3000) |
| `NODE_ENV` | Có | Thiết lập `production` khi triển khai |
| `COMMIT_SHA` / `GIT_COMMIT_SHA` | Tùy chọn | SHA commit Git dùng cho endpoint `/api/health` giám sát |

---

## 2. Vị trí nhập biến trong tài khoản đích

### 2.1. Thiết lập trên GitHub (cho GitHub Actions CI/CD)
1. Truy cập Repository GitHub của bạn: **Settings** > **Secrets and variables** > **Actions**.
2. Thêm các **Repository Secrets** hoặc **Variables**:
   * `VITE_FIREBASE_API_KEY`
   * `VITE_FIREBASE_AUTH_DOMAIN`
   * `VITE_FIREBASE_PROJECT_ID`
   * `VITE_FIREBASE_APP_ID`
   * `VITE_FIREBASE_STORAGE_BUCKET`
   * `GEMINI_API_KEY` (dành cho integration tests nếu có)

### 2.2. Thiết lập trên Google Cloud Run
1. Vào **Google Cloud Console** > **Cloud Run** > Chọn service `kede-ai`.
2. Bấm **Edit & Deploy New Revision** > Thẻ **Variables & Secrets**:
   * **Variables**:
     * `GEMINI_MODEL`: `gemini-3.5-flash-lite`
     * `NODE_ENV`: `production`
   * **Secrets** (khuyến nghị dùng Secret Manager):
     * `GEMINI_API_KEY`: Tham chiếu secret đã lưu trong Secret Manager.
3. Thẻ **Security** > Chọn **Service account**: Sử dụng Service Account mặc định của Cloud Run hoặc Service Account chuyên dụng có quyền Firestore (`Cloud Datastore User`).

---

## 3. Các cấu hình ngoài source code trên Firebase Console

### 3.1. Bật xác thực Google Sign-in (Firebase Authentication)
1. Vào **Firebase Console** > Chọn dự án > **Build** > **Authentication** > Thẻ **Sign-in method**.
2. Chọn nhà cung cấp **Google** > Bật **Enable**.
3. Điền **Project support email** và lưu lại.

### 3.2. Cấu hình Authorized Domains (Bắt buộc)
1. Tại **Authentication** > **Settings** > **Authorized domains**.
2. Thêm các domain sau vào danh sách cho phép:
   * `localhost` (kiểm thử cục bộ)
   * Domain Cloud Run (ví dụ: `kede-ai-xxxxx-xx.a.run.app`)
   * Custom domain của hộ kinh doanh (nếu có)
   * Domain Firebase Hosting: `<project-id>.firebaseapp.com` và `<project-id>.web.app`

### 3.3. Kích hoạt Cloud Firestore
1. Vào **Build** > **Firestore Database** > Bấm **Create database**.
2. Chọn chế độ **Production mode**.
3. Chọn vị trí lưu trữ (Location): ví dụ `asia-southeast1` (Singapore) hoặc vùng gần người dùng Việt Nam.
4. Triển khai bộ quy tắc an toàn bảo vệ dữ liệu (`firestore.rules`) bằng Firebase CLI:
   ```bash
   firebase deploy --only firestore:rules
   ```

### 3.4. Quyền Application Default Credentials (ADC)
Trên Cloud Run, Firebase Admin SDK tự động sử dụng **Application Default Credentials** thông qua danh tính của Service Account chạy container.
* Đảm bảo Service Account gắn với Cloud Run có quyền:
  * `roles/datastore.user` (Cloud Datastore User - để đọc/ghi Firestore)
  * `roles/firebaseauth.admin` (để xác thực Firebase ID Token)

---

## 4. Kiểm tra sức khỏe dịch vụ (Health Check)
Sau khi triển khai lên Cloud Run, kiểm tra endpoint giám sát không yêu cầu đăng nhập:
```http
GET /api/health
```
Phản hồi JSON chuẩn:
```json
{
  "status": "ok",
  "appVersion": "1.0.0",
  "commitSha": "abc1234",
  "buildTime": "2026-09-07T07:30:00.000Z"
}
```
Tuyệt đối không để lộ bất kỳ API Key hay thông tin bí mật nào qua endpoint này.
