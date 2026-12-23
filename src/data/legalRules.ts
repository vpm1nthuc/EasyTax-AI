import { ComplianceTask, LegalRule } from '../types';

/** Ngày đối chiếu gần nhất. Cập nhật khi kiểm tra lại các văn bản bên dưới. */
export const LEGAL_CHECKED_ON = '23/12/2026';

export const LEGAL_RULES: LegalRule[] = [
  {
    id: 'tt-152-2025',
    title: 'Thông tư 152/2025/TT-BTC',
    summary:
      'Hướng dẫn kế toán cho hộ kinh doanh, cá nhân kinh doanh. Thay thế Thông tư 88/2021/TT-BTC.',
    category: 'Sổ kế toán',
    effectiveDate: '01/01/2026',
    status: 'Đang áp dụng',
    appliesTo: 'Mọi hộ kinh doanh, cá nhân kinh doanh. Mẫu sổ phụ thuộc cách nộp thuế.',
    keyTakeaways: [
      'Không phải nộp thuế GTGT và TNCN: chỉ cần sổ S1a-HKD.',
      'Nộp cả hai loại thuế theo tỷ lệ % trên doanh thu: sổ S2a-HKD, chia theo nhóm ngành nghề.',
      'Nộp thuế TNCN trên thu nhập: các sổ S2b, S2c, S2d và S2e-HKD.',
      'Lưu tài liệu kế toán ít nhất 5 năm, bản giấy hoặc điện tử.',
    ],
    officialSource: 'Công báo số 51, ngày 23/01/2026',
    officialSourceUrl:
      'https://congbaocdn.chinhphu.vn/180507251028987904/2026/1/28/final-152signed-17695739990221209521402.pdf',
  },
  {
    id: 'nd-141-2026',
    title: 'Nghị định 68/2026/NĐ-CP, sửa đổi bởi Nghị định 141/2026/NĐ-CP',
    summary:
      'Chính sách thuế và quản lý thuế với hộ kinh doanh. Nghị định 141 nâng ngưỡng doanh thu không phải nộp thuế từ 500 triệu lên 1 tỷ đồng/năm.',
    category: 'Thuế',
    effectiveDate: '01/01/2026',
    status: 'Đang áp dụng',
    appliesTo: 'Hộ kinh doanh, cá nhân kinh doanh.',
    keyTakeaways: [
      'Doanh thu năm từ 1 tỷ đồng trở xuống: không nộp thuế GTGT và TNCN, chỉ thông báo doanh thu.',
      'Trên 1 tỷ: thuế GTGT tính trên toàn bộ doanh thu, thuế TNCN theo tỷ lệ tính trên phần vượt 1 tỷ.',
      'Trên 3 tỷ: bắt buộc tính thuế TNCN trên thu nhập. Từ 1 đến 3 tỷ được chọn.',
      'Đã chọn cách tính trên thu nhập thì giữ ổn định 2 năm liên tục.',
    ],
    officialSource: 'Tạp chí Công Thương',
    officialSourceUrl:
      'https://tapchicongthuong.vn/chinh-thuc--nang-nguong-chiu-thue-voi-ho-kinh-doanh-len-1-ty-dong-nam--ap-dung-tu-1-1-2026-514336.htm',
  },
  {
    id: 'nd-398-2026',
    title: 'Nghị quyết 43/2026/QH16 và Nghị định 398/2026/NĐ-CP',
    summary: 'Giảm 30% số thuế thu nhập cá nhân phải nộp cho hộ kinh doanh quy mô nhỏ.',
    category: 'Thuế',
    effectiveDate: '29/10/2026',
    status: 'Kỳ thuế 2026 và 2027',
    appliesTo: 'Hộ kinh doanh, cá nhân kinh doanh có doanh thu năm không quá 10 tỷ đồng.',
    keyTakeaways: [
      'Chỉ giảm thuế TNCN, không giảm thuế GTGT.',
      'Tính trên số thuế phải nộp sau khi đã trừ các ưu đãi khác.',
    ],
    officialSource: 'Cổng thông tin tỉnh Hà Tĩnh',
    officialSourceUrl:
      'https://hatinh.gov.vn/vi/bai-viet/chinh-thuc-giam-30-thue-thu-nhap-doanh-nghiep-ho-kinh-doanh',
  },
  {
    id: 'hoa-don-dien-tu',
    title: 'Hóa đơn điện tử cho hộ có doanh thu trên 1 tỷ đồng',
    summary: 'Nghị định 141/2026/NĐ-CP nâng mức doanh thu bắt buộc dùng hóa đơn điện tử lên 1 tỷ đồng/năm.',
    category: 'Hóa đơn',
    effectiveDate: '01/01/2026',
    status: 'Đang áp dụng',
    appliesTo: 'Hộ kinh doanh có doanh thu năm trên 1 tỷ đồng.',
    keyTakeaways: [
      'Đăng ký khi doanh thu lũy kế trong năm vượt 1 tỷ đồng.',
      'Ledgerstead không phát hành hóa đơn, chỉ ghi sổ từ hóa đơn đã có.',
    ],
    officialSource: 'Báo Nhân Dân',
    officialSourceUrl:
      'https://nhandan.vn/ho-kinh-doanh-co-doanh-thu-hon-1-ty-dong-phai-dung-hoa-don-dien-tu-post959209.html',
  },
];

const pad = (n: number) => String(n).padStart(2, '0');
const formatVN = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;

/** Các hạn nộp sắp tới, tính từ ngày hiện tại. Còn dưới 15 ngày thì đánh dấu gấp. */
export function getUpcomingDeadlines(today: Date): ComplianceTask[] {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const nextOccurrence = (month: number, day: number) => {
    const d = new Date(start.getFullYear(), month, day);
    return d < start ? new Date(start.getFullYear() + 1, month, day) : d;
  };

  // Tờ khai quý: ngày cuối của tháng đầu quý sau (30/4, 31/7, 31/10, 31/1).
  const quarterly = [
    { quarter: 4, date: nextOccurrence(0, 31), yearOffset: -1 },
    { quarter: 1, date: nextOccurrence(3, 30), yearOffset: 0 },
    { quarter: 2, date: nextOccurrence(6, 31), yearOffset: 0 },
    { quarter: 3, date: nextOccurrence(9, 31), yearOffset: 0 },
  ].sort((a, b) => a.date.getTime() - b.date.getTime())[0];
  const quarterYear = quarterly.date.getFullYear() + quarterly.yearOffset;
  const notice = nextOccurrence(0, 31);
  const finalisation = nextOccurrence(2, 31);

  const items = [
    {
      id: 'quarterly',
      title: `Tờ khai và nộp thuế quý ${quarterly.quarter}/${quarterYear}`,
      description: 'Hộ có doanh thu năm trên 1 tỷ đến 50 tỷ đồng, khai thuế theo quý.',
      period: `Quý ${quarterly.quarter}/${quarterYear}`,
      date: quarterly.date,
    },
    {
      id: 'annual-notice',
      title: `Thông báo doanh thu năm ${notice.getFullYear() - 1}`,
      description: 'Hộ có doanh thu năm từ 1 tỷ đồng trở xuống, không phải nộp thuế.',
      period: `Năm ${notice.getFullYear() - 1}`,
      date: notice,
    },
    {
      id: 'pit-finalisation',
      title: `Quyết toán thuế TNCN năm ${finalisation.getFullYear() - 1}`,
      description: 'Hộ tính thuế TNCN trên thu nhập (doanh thu trừ chi phí).',
      period: `Năm ${finalisation.getFullYear() - 1}`,
      date: finalisation,
    },
  ];

  return items
    .sort((a, b) => a.date.getTime() - b.date.getTime())
    .map(({ date, ...item }) => ({
      ...item,
      dueDate: formatVN(date),
      status: (date.getTime() - start.getTime()) / 86_400_000 <= 15 ? 'urgent' : 'pending',
    }));
}
