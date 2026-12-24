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

## Đọc chứng từ chính xác đến đâu

| Trên 45 chứng từ holdout | Bản cũ | Bản hiện tại |
| --- | --- | --- |
| Chứng từ đúng hoàn toàn | 29/45 | 45/45 |
| Trường đúng | 88,0% (797/906) | 100,0% (906/906) |
| Loại giao dịch đúng | 49,0% | 100,0% |
| Số tiền đúng | 91,4% | 100,0% |
| Trường sai mà không nhắc | 22 | 0 |
| Chi phí mỗi 1.000 chứng từ | 2,88 USD | 2,06 USD |
| Độ trễ trung vị | 6,4 giây | 6,5 giây |

Mô hình `gemini-3.5-flash-lite`. Chứng từ thử nghiệm là ảnh **tự tạo**, sinh từ cùng bộ mẫu với tập dùng để chỉnh prompt. Con số 100% vì vậy không có nghĩa là ứng dụng đọc đúng mọi hóa đơn: trên ảnh chụp thật kết quả có thể thấp hơn. Dữ liệu, cách chấm và lệnh chạy lại: [evals/README.md](evals/README.md).

Sau khi mô hình đọc, mã đối chiếu lại trước khi đưa cho người dùng:

- số tiền bằng số với số tiền bằng chữ, và trước thuế + VAT − giảm giá với tổng;
- số dư từng dòng sao kê, để phát hiện dòng thiếu hoặc sai số tiền;
- chữ số kiểm tra của mã số thuế;
- khoản chuyển tiền không nêu lý do thì để trống loại giao dịch cho người dùng chọn.

Trường không khớp được gắn nhãn **Cần kiểm tra** và dòng sao kê đó chỉ được lưu nháp. Mỗi lần gọi AI ghi một dòng log gồm số token, độ trễ và chi phí, không kèm nội dung chứng từ.

## Trợ lý hỏi đáp

Tab **Hỏi đáp** trả lời về quy định kèm điều khoản, tra số liệu trong sổ và soạn bản nháp chứng từ.

![Tab Hỏi đáp: trả lời kèm điều khoản và bản nháp chờ duyệt](docs/hoi-dap.png)

- **Quy định**: tìm trong toàn văn Thông tư 152/2025 và danh sách văn bản của ứng dụng (BM25). Máy chủ bỏ mọi nguồn mà mô hình chưa thật sự được đọc.
- **Số liệu và thuế**: mô hình gọi hàm tra sổ và công thức thuế có sẵn, không tự tính. Các hàm này chạy trong trình duyệt, chỉ kết quả được gửi đi.
- **Ghi sổ**: trợ lý chỉ soạn nháp. Người dùng mở ra, kiểm tra rồi tự bấm ghi.

| Nhóm câu hỏi | Đạt |
| --- | --- |
| Hỏi quy định, phải dẫn đúng nguồn | 10/10 |
| Hỏi số liệu trong sổ và ước tính thuế | 6/6 |
| Soạn bản nháp | 4/4 |
| Từ chối, thiếu tài liệu, câu lệnh cài trong sổ | 5/5 |
| **Tổng** | **25/25** |

Bộ 25 câu hỏi chấm bằng quy tắc trong `evals/assistant.ts`, chạy lại bằng `npm run eval:assistant`. Mô hình `gemini-3.5-flash-lite`, khoảng 1,24 USD cho 1.000 câu. Bộ câu hỏi nhỏ và cũng được dùng để chỉnh trợ lý, nên đây là kiểm tra hồi quy, không phải tỷ lệ đúng cho mọi câu hỏi.

Để thử trên máy mà không cần đăng nhập, đặt `ALLOW_LOCAL_AI=true` cùng `GEMINI_API_KEY` trong `.env`. Biến này chỉ nhận yêu cầu từ chính máy đó và không có tác dụng ở production.

## Dùng sổ trong Claude và công cụ AI khác (MCP)

Máy chủ [MCP](https://modelcontextprotocol.io) đi kèm cho phép Claude Desktop, Claude Code và các ứng dụng hỗ trợ MCP tra sổ, tra quy định và ước tính thuế bằng đúng các hàm của tab Hỏi đáp.

```bash
npm run build:mcp    # tạo dist-mcp/ledgerstead-mcp.mjs
claude mcp add ledgerstead -e LEDGER_FILE=/duong/dan/so-ledgerstead.json -- node /duong/dan/ledgerstead/dist-mcp/ledgerstead-mcp.mjs
```

Lấy `so-ledgerstead.json` bằng nút **Tải sổ cho AI** trong tab Sổ kế toán. Muốn thử trước, thay `LEDGER_FILE` bằng tham số `--sample` ở cuối lệnh để dùng dữ liệu mẫu.

| Công cụ | Việc |
| --- | --- |
| `search_regulations` | Tìm điều khoản, kèm nguồn và link văn bản |
| `get_ledger_summary` | Tổng thu, chi theo khoảng ngày và theo tháng |
| `find_entries` | Tìm chứng từ |
| `estimate_tax` | Ước tính thuế từ sổ hoặc từ doanh thu giả định |

Máy chủ chạy trên máy người dùng qua stdio, chỉ đọc và không tự gọi mạng. Tệp sổ không có mã số thuế, địa chỉ hay tên chủ hộ, nhưng có số tiền và tên đối tác: ứng dụng AI đang dùng sẽ gửi kết quả tra cứu đến nhà cung cấp mô hình của nó. Tệp là bản sao tại lúc tải; sổ đổi thì tải lại, không cần khởi động lại máy chủ. Đã chạy thử với Claude Code và MCP Inspector.

## Cách tổ chức

| Phần | Vai trò |
| --- | --- |
| `src/utils/taxEngine.ts` | Công thức thuế, không phụ thuộc giao diện |
| `src/utils/documentParser.ts` | Đọc sao kê, chuẩn hóa ngày và số tiền |
| `src/server/extraction.ts` | Prompt, schema và bước chuẩn hóa kết quả AI |
| `src/server/assistant.ts`, `retrieval.ts` | Trợ lý: vòng lặp công cụ, tìm quy định, lọc nguồn |
| `src/services/assistantTools.ts` | Công cụ tra sổ và tính thuế, chạy trong trình duyệt và trong máy chủ MCP |
| `src/server/toolDefinitions.ts` | Khai báo công cụ, dùng chung cho Gemini và MCP |
| `src/mcp/` | Máy chủ MCP |
| `src/utils/crossChecks.ts` | Đối chiếu số tiền, số dư, mã số thuế |
| `src/server/gemini.ts` | Gọi Gemini, thử lại, tính token và chi phí |
| `src/services/dataService.ts` | Lưu chứng từ, kho; dùng Firestore hoặc trình duyệt |
| `src/services/excelExportService.ts` | Tạo sổ Excel |
| `src/data/legalRules.ts` | Văn bản áp dụng và hạn nộp |
| `server.ts` | Xác thực token Firebase, gọi Gemini, phục vụ giao diện |
| `evals/` | Bộ chứng từ thử nghiệm và script chấm điểm |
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
