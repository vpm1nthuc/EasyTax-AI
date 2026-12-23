# Ledgerstead

Tên cũ: KêDễ AI (EasyTax-AI).

Ứng dụng web giúp hộ kinh doanh ghi sổ doanh thu, chi phí, theo dõi kho và ước tính thuế theo quy định áp dụng từ 01/01/2026.

![Trang tổng quan ở chế độ dùng thử](docs/tong-quan.png)

## Làm được gì

- **Ghi sổ từ chứng từ.** Nhập tay, đọc sao kê ngân hàng Excel/CSV ngay trên trình duyệt, hoặc để Gemini đọc ảnh, PDF, DOCX. Mọi dòng đều phải qua người dùng kiểm tra trước khi ghi sổ.
- **Xuất Excel theo Thông tư 152/2025/TT-BTC**: mẫu S1a-HKD, S2a-HKD và S2c-HKD, theo năm hoặc theo quý.
- **Ước tính thuế**: ngưỡng 1 tỷ đồng/năm, thuế GTGT và TNCN theo từng nhóm ngành, cách tính trên thu nhập, mức giảm 30% TNCN cho kỳ 2026–2027.
- **Kho và combo**: bán combo thì trừ nguyên liệu theo định mức; sửa hoặc xóa chứng từ thì tồn kho được tính lại.
- **Chống ghi trùng** theo ngày, số tiền, số chứng từ và đối tác.
- **Hạn nộp và văn bản** liên quan, kèm ngày kiểm tra gần nhất.

## Chạy thử

Cần Node.js 22 trở lên.

```bash
npm ci
npm run dev
```

Mở `http://localhost:3000`, bấm **Dùng thử, không cần đăng nhập**. Chế độ này không cần Firebase hay Gemini: dữ liệu nằm trong trình duyệt và không gửi đi đâu.

Để đăng nhập Google, đồng bộ qua Firestore và đọc chứng từ bằng AI, chép `.env.example` thành `.env` rồi điền theo [CONFIGURATION.md](CONFIGURATION.md).

## Triển khai

**Bản dùng thử tĩnh**, không cần máy chủ hay khóa API:

```bash
npm run build:demo   # tạo dist-demo/, đặt được ở bất kỳ đường dẫn nào
```

Workflow `Publish trial demo to GitHub Pages` đăng bản này khi được chạy tay trong tab Actions. Khi không có cấu hình Firebase, nút đăng nhập tự ẩn.

**Bản đầy đủ bằng Docker:**

```bash
docker build -f docker/Dockerfile -t ledgerstead .
docker run --rm -p 8080:8080 --env-file .env -e PORT=8080 ledgerstead
```

Muốn có đăng nhập Google thì truyền thêm các `--build-arg VITE_FIREBASE_*`. CI build image và gọi thử `/api/health` ở mỗi pull request. Cloud Run: xem [CONFIGURATION.md](CONFIGURATION.md).

## Cách tổ chức

| Phần | Vai trò |
| --- | --- |
| `src/utils/taxEngine.ts` | Công thức thuế, không phụ thuộc giao diện |
| `src/utils/documentParser.ts` | Đọc sao kê, chuẩn hóa ngày và số tiền |
| `src/services/dataService.ts` | Lưu chứng từ, kho; dùng Firestore hoặc trình duyệt |
| `src/services/excelExportService.ts` | Tạo sổ Excel |
| `src/data/legalRules.ts` | Văn bản áp dụng và hạn nộp |
| `server.ts` | Xác thực token Firebase, gọi Gemini, phục vụ giao diện |
| `firestore.rules` | Mỗi tài khoản chỉ đọc và ghi được dữ liệu của mình |

React 19, TypeScript, Vite, Tailwind CSS, Express, Firebase, ExcelJS.

## Kiểm tra

```bash
npm run lint
npm test
npm run build
```

Test chạy không cần khóa API. Phần gọi Gemini và Firestore thật phải thử thủ công sau khi cấu hình.

## Giới hạn

- Số thuế là **ước tính**, không thay cho tờ khai. Ứng dụng không nộp tờ khai và không phát hành hóa đơn điện tử.
- Chưa xuất các mẫu S2b, S2d, S2e và sổ thuế khác trong Thông tư 152.
- Dữ liệu dùng thử mất khi xóa dữ liệu trình duyệt. Hãy xuất Excel nếu cần giữ.
- Khi đọc chứng từ bằng AI, nội dung tệp được gửi đến Google Gemini.
- Thư viện `xlsx` 0.18.5 trên npm có lỗ hổng đã công bố và chưa có bản vá trên npm. Chỉ nên mở tệp sao kê lấy từ ngân hàng của bạn.
