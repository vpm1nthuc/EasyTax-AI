# Danh Mục Kiểm Tra Bàn Giao & Triển Khai (Deployment Checklist)

> **LƯU Ý QUAN TRỌNG VỀ BẢO MẬT VÀ PHẠM VI CHUYỂN GIAO:**
> 
> “GitHub and ZIP transfer source code only. Firebase projects, Secrets, API keys, Cloud Run deployment, OAuth setup, authorized domains, and Firestore data are not transferred through GitHub.”
>
> *(GitHub và tệp ZIP chỉ chuyển giao mã nguồn ứng dụng. Các tài nguyên đám mây như dự án Firebase, AI Studio Secrets, API key, dịch vụ Cloud Run, cấu hình OAuth, tên miền ủy quyền Authorized Domains và dữ liệu cơ sở dữ liệu Firestore hiện có không bị ghi đè hay chuyển giao qua mã nguồn).*

---

## 10 Bước Bàn Giao Cho Tài Khoản Google AI Studio Đích

1. **Import ZIP or pull the GitHub repository into the destination AI Studio project.**  
   Nhập tệp mã nguồn ZIP hoặc kéo (pull/clone) kho mã nguồn GitHub vào dự án AI Studio tại tài khoản nhận.

2. **Preserve the destination project’s existing Firebase integration, Firebase Authentication, Firestore database, Cloud Run service, and AI Studio Secrets.**  
   Giữ nguyên vẹn toàn bộ cấu hình tích hợp Firebase, Firebase Authentication, cơ sở dữ liệu Firestore, dịch vụ Cloud Run và các Secret đã được thiết lập sẵn trên tài khoản đích. Không xóa hoặc tạo mới dự án đám mây.

3. **Set or verify the environment variables listed in `.env.example`.**  
   Kiểm tra và điền đầy đủ các biến môi trường theo mẫu chuẩn tại tệp `.env.example` (bao gồm `GEMINI_API_KEY`, `GEMINI_MODEL`, `FIREBASE_AUTH_PROJECT_ID`, `FIREBASE_PROJECT_ID`, `VITE_FIREBASE_*`).

4. **Confirm `FIREBASE_AUTH_PROJECT_ID`, `FIREBASE_PROJECT_ID`, and `VITE_FIREBASE_PROJECT_ID` refer to the same destination Firebase project.**  
   Xác nhận cả 3 biến môi trường nhận diện dự án Firebase đều trỏ chính xác về cùng một mã dự án Firebase của tài khoản đích để đảm bảo xác thực ID token trên máy chủ khớp với thông tin đăng nhập phía giao diện.

5. **Confirm the destination Cloud Run domain is listed in Firebase Authentication → Authorized domains.**  
   Đảm bảo tên miền Cloud Run của dự án đích (cả môi trường `ais-dev-*`, `ais-pre-*`, và domain sản xuất) đã được thêm vào danh sách **Authorized domains** trong bảng điều khiển **Firebase Console → Authentication → Settings**.

6. **Confirm Google provider is enabled in Firebase Authentication.**  
   Xác nhận phương thức đăng nhập **Google** đã được bật (Enabled) trong **Firebase Console → Authentication → Sign-in method**.

7. **Add `GEMINI_API_KEY` only through destination AI Studio Secrets.**  
   Cung cấp khóa `GEMINI_API_KEY` chỉ thông qua mục Quản lý bí mật (**Settings → Secrets**) của Google AI Studio tại tài khoản đích; tuyệt đối không đưa vào mã nguồn, tệp tin hay repo Git.

8. **Run lint, test, and build.**  
   Kiểm tra chất lượng mã nguồn bằng các lệnh:
   ```bash
   npm ci
   npm run lint
   npm test
   npm run build
   ```

9. **Test Google login, Firestore write, real document extraction, sample-document mode, Excel export, and logout.**  
   Kiểm thử trực tiếp trên ứng dụng các chức năng nghiệp vụ trọng yếu:
   - Đăng nhập tài khoản Google qua Popup.
   - Ghi sổ dữ liệu thực tế vào Firestore.
   - Trích xuất tài liệu thực tế với AI (cần đăng nhập và token xác thực).
   - Trải nghiệm trích xuất hóa đơn, phiếu chi, sao kê ở chế độ mẫu (không cần đăng nhập).
   - Xuất sổ kế toán ra định dạng Excel (.xlsx) theo mẫu số S2a-HKD.
   - Đăng xuất tài khoản an toàn.

10. **Publish only from the destination account.**  
    Chỉ thực hiện thao tác triển khai hoặc xuất bản ứng dụng (Publish / Share) từ tài khoản AI Studio đích.
