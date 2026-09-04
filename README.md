# KêDễ AI (EasyTax-AI)

**KêDễ AI** là ứng dụng trợ lý AI hỗ trợ kế toán và kê khai thuế dành riêng cho các hộ kinh doanh cá thể tại Việt Nam (theo chế độ kế toán Thông tư 88/2021/TT-BTC và định hướng Thông tư 152/2025/TT-BTC). Ứng dụng tự động hóa quy trình số hóa chứng từ (hóa đơn, phiếu chi, sao kê ngân hàng), ghi sổ kế toán S2a-HKD, quản lý kho hàng định mức và tra cứu nghĩa vụ thuế.

---

## 1. Kiến Trúc & Nguyên Tắc Tách Bạch (Separation of Concerns)

Mã nguồn được thiết kế hoàn toàn độc lập với môi trường đám mây và cấu hình hạ tầng cụ thể:
* **Tách bạch mã nguồn và cấu hình triển khai**: Toàn bộ mã nguồn trên GitHub / ZIP không chứa bất kỳ khóa bảo mật (API Key), tệp dịch vụ (Service Account JSON), URL Cloud Run, OAuth Client ID hay định danh dự án thực tế nào.
* **Cấu hình thuần biến môi trường**: Mọi kết nối dịch vụ (Firebase client, Firebase Admin SDK, Gemini API) đều lấy cấu hình qua các biến môi trường tại thời điểm chạy (runtime) hoặc đóng gói (build time).
* **Ủy quyền miền OAuth (Authorized Domains)**: Danh sách tên miền được phép đăng nhập Google OAuth được cấu hình trực tiếp trên **Firebase Console (Authentication → Settings → Authorized domains)** của tài khoản sở hữu, **không thiết lập trong mã nguồn**.
* **Độc lập và an toàn**: Tài khoản nhận mã nguồn giữ toàn quyền quản lý dự án Firebase, cơ sở dữ liệu Firestore, Cloud Run, Secrets và kho lưu trữ Git mà không bị ảnh hưởng hay ghi đè bởi tài khoản trước đó.

---

## 2. Danh Sách Biến Môi Trường (Environment Variables)

Sao chép tệp `.env.example` thành `.env` trên môi trường nội bộ hoặc cấu hình trong bảng điều khiển AI Studio / Cloud Run:

```env
# Google Gemini API
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-2.5-flash

# Firebase Admin SDK (Backend token verification)
FIREBASE_AUTH_PROJECT_ID=your_firebase_project_id
FIREBASE_PROJECT_ID=your_firebase_project_id

# Firebase Client SDK (Frontend)
VITE_FIREBASE_API_KEY=your_firebase_web_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_firebase_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project_id.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=your_messaging_sender_id
VITE_FIREBASE_APP_ID=your_web_app_id
VITE_FIREBASE_FIRESTORE_DATABASE_ID=(default)
```

> **Ghi chú**: Tuyệt đối không commit tệp `.env` hoặc bất kỳ tệp chứa khóa bí mật vào kho lưu trữ mã nguồn Git.

---

## 3. Cài Đặt & Chạy Cục Bộ (Local Setup)

1. **Cài đặt các gói phụ thuộc:**
   ```bash
   npm ci
   ```

2. **Thiết lập biến môi trường:**
   Tạo tệp `.env` dựa trên mẫu `.env.example` với các giá trị phù hợp.

3. **Chạy máy chủ phát triển:**
   ```bash
   npm run dev
   ```
   Ứng dụng sẽ hoạt động tại `http://localhost:3000`.

4. **Kiểm tra chất lượng & Đóng gói sản xuất:**
   ```bash
   npm run lint
   npm test
   npm run build
   ```

---

## 4. Hướng Dẫn Chuyển Giao Qua GitHub / ZIP (GitHub Transfer)

Khi chuyển giao mã nguồn sang tài khoản Google AI Studio đích (hoặc tổ chức mới):

1. **Xuất mã nguồn**: Tải tệp mã nguồn định dạng ZIP hoặc đẩy mã nguồn lên kho Git trung gian.
2. **Nhập vào dự án đích**: Sử dụng tính năng Import ZIP hoặc liên kết kho GitHub vào dự án AI Studio của tài khoản đích.
3. **Cung cấp biến môi trường**: Nhập các giá trị môi trường tương ứng với dự án Firebase và Gemini của tài khoản đích vào mục **Settings → Secrets / Environment Variables**.
4. **Tham khảo chi tiết quy trình bàn giao**: Đọc tài liệu **`DEPLOYMENT_CHECKLIST.md`** kèm theo dự án để thực hiện đầy đủ 10 bước kiểm tra trước khi công bố (Publish).

---

## 5. Quy Trình Nghiệp Vụ Chính (Core Workflow)

* **Tải chứng từ**: Hỗ trợ tệp hình ảnh (JPG, PNG), tài liệu PDF, DOCX và bảng tính Excel/CSV.
* **AI & Trích xuất tự động**: Nhận diện ngày hóa đơn, số chứng từ, nội dung, loại giao dịch (Doanh thu / Chi phí), số tiền, thông tin đối tác và độ tin cậy của từng trường dữ liệu.
* **Bảo mật xác thực**: Trích xuất tài liệu thực tế với AI yêu cầu người dùng đăng nhập bằng Google (xác thực Firebase ID Token).
* **Chế độ mẫu (Demo Mode)**: Luôn có sẵn các chứng từ mẫu (hóa đơn bán lẻ, phiếu chi, sao kê ngân hàng) để người dùng có thể thử nghiệm toàn bộ quy trình mà không cần tài khoản hay API Key.
* **Ghi sổ & Kho hàng**: Tự động trừ tồn kho khi bán combo thành phẩm, kiểm tra trùng lặp chứng từ (SHA-256 fingerprint), và xuất sổ mẫu số S2a-HKD ra tệp Excel (.xlsx).
