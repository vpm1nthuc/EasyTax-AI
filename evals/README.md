# Đo độ chính xác khi đọc chứng từ

```bash
npm run eval -- --variant v2 --split holdout --errors
```

Cần `GEMINI_API_KEY` trong `.env`. Phản hồi thô nằm ở `evals/.cache` (không đưa lên Git), nên sửa phần chuẩn hóa rồi chấm lại không tốn thêm lượt gọi. `--rpm` giữ tốc độ dưới giới hạn của khóa miễn phí.

## Dữ liệu

`dataset/` có 117 ảnh do `generate.mjs` tạo, tổng cộng 363 giao dịch: chín loại, mỗi loại 13 ảnh: hóa đơn mua, hóa đơn bán, phiếu thu, phiếu chi, bill in nhiệt, biên lai chuyển khoản, ủy nhiệm chi, sao kê và bảng kê. Tên người, tên công ty và mã số thuế đều là hư cấu. Đáp án nằm trong `labels.json`, được ghi ra cùng lúc với ảnh.

| Tập | Số chứng từ | Dùng để |
| --- | --- | --- |
| dev | 27 | Chỉnh prompt và quy tắc |
| test | 45 | Tìm lỗi; đã xem và đã sửa theo |
| holdout | 45 | Tạo sau khi chốt logic; chỉ để báo cáo |

## Cách chấm

- **Trường**: ngày, số chứng từ, số tiền, loại giao dịch, hình thức thanh toán, đối tác, mã số thuế, chiều tiền. Tên đối tác, số chứng từ và mã số thuế được bỏ qua khác biệt hoa thường, dấu tiếng Việt và ký tự ngăn cách; các trường khác phải khớp hẳn.
- **Chứng từ đúng hoàn toàn**: đúng loại tài liệu, đủ dòng, mọi trường đều đúng.
- **Sai mà không nhắc**: trường sai nhưng ứng dụng vẫn coi là đáng tin. Đây là lỗi nguy hiểm nhất, vì người dùng không có lý do để xem lại.

`v1` là logic cũ, giữ nguyên trong `baseline/v1.ts` để so sánh. `v2` là mã đang chạy trong ứng dụng.

## Giới hạn

Holdout có nội dung mới nhưng dùng cùng bộ mẫu trình bày với dev và test. Nó cho thấy logic không chỉ khớp với những chứng từ đã xem, chứ chưa chứng minh được với mẫu hóa đơn lạ.

Khi chạy holdout, một sao kê bị quá 45 giây ở cả hai lần thử nên được chạy bù. Trong ứng dụng, trường hợp này người dùng sẽ thấy báo lỗi và phải tải lại.

Ảnh được tạo bằng máy và do cùng người viết prompt soạn ra, nên dễ hơn ảnh chụp thật. Một phần ảnh được làm nghiêng, mờ và giảm tương phản, nhưng không có chữ viết tay, giấy nhàu hay con dấu đè lên số. Kết quả cho biết bản mới tốt hơn bản cũ bao nhiêu trên cùng dữ liệu, không phải tỷ lệ đúng trên hóa đơn ngoài đời.
