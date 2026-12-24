import { BusinessTaxCategory, HOUSEHOLD_TAX_RATES } from '../utils/taxEngine';

/** Cùng giá trị với Type của @google/genai, viết lại để máy chủ MCP không phải kéo theo SDK Gemini. */
const Type = { OBJECT: 'OBJECT', STRING: 'STRING', NUMBER: 'NUMBER', INTEGER: 'INTEGER' } as const;

const text = (description: string) => ({ type: Type.STRING, description });
const number = (description: string) => ({ type: Type.NUMBER, description });
const TRANSACTION_TYPE = { type: Type.STRING, enum: ['Doanh thu', 'Chi phí'] };

/** search_regulations chạy trên máy chủ; các công cụ còn lại chạy trong trình duyệt, nơi có sổ của người dùng. */
export const SERVER_TOOL = 'search_regulations';
export const TOOLS = [
  {
    name: SERVER_TOOL,
    description: 'Tìm quy định về kế toán và thuế hộ kinh doanh: mẫu sổ, chứng từ, lưu trữ, ngưỡng doanh thu, cách tính thuế, hóa đơn điện tử.',
    parameters: { type: Type.OBJECT, properties: { query: text('Từ khóa tiếng Việt, đủ ý') }, required: ['query'] },
  },
  {
    name: 'get_ledger_summary',
    description: 'Tổng doanh thu, chi phí và theo tháng của các chứng từ đã ghi sổ trong một khoảng ngày.',
    parameters: { type: Type.OBJECT, properties: { from: text('YYYY-MM-DD'), to: text('YYYY-MM-DD') }, required: ['from', 'to'] },
  },
  {
    name: 'find_entries',
    description: 'Tìm chứng từ trong sổ theo từ khóa, ngày, loại, số tiền tối thiểu. Trả về số lượng, tổng tiền và tối đa 20 dòng mới nhất.',
    parameters: {
      type: Type.OBJECT,
      properties: { text: text('Từ khóa trong số chứng từ, nội dung hoặc đối tác'), from: text('YYYY-MM-DD'), to: text('YYYY-MM-DD'), type: TRANSACTION_TYPE, minAmount: number('VND') },
    },
  },
  {
    name: 'estimate_tax',
    description: 'Ước tính thuế GTGT và TNCN của một năm. Bỏ trống revenue để tính từ sổ; điền revenue khi người dùng hỏi một mức doanh thu giả định.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        year: { type: Type.INTEGER },
        revenue: number('Doanh thu năm giả định, VND'),
        expense: number('Chi phí hợp lý giả định, VND'),
        category: {
          type: Type.STRING,
          enum: Object.keys(HOUSEHOLD_TAX_RATES),
          description: (Object.keys(HOUSEHOLD_TAX_RATES) as BusinessTaxCategory[]).map((id) => `${id}: ${HOUSEHOLD_TAX_RATES[id].name}`).join('; '),
        },
      },
      required: ['year'],
    },
  },
  {
    name: 'draft_entry',
    description: 'Soạn nháp một chứng từ để người dùng mở ra kiểm tra. Không ghi sổ.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        transactionDate: text('YYYY-MM-DD'), description: text('Nội dung'), transactionType: TRANSACTION_TYPE, amount: number('VND'),
        paymentMethod: { type: Type.STRING, enum: ['Chuyển khoản', 'Tiền mặt'] }, partnerName: text('Đối tác nếu có'), documentNumber: text('Số chứng từ nếu có'),
      },
      required: ['transactionDate', 'description', 'transactionType', 'amount'],
    },
  },
];
