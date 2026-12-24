import { BookEntry, BusinessProfile } from '../types';
import { isValidCalendarDate } from '../utils/validation';

/** Bản sao sổ để công cụ AI trên máy người dùng đọc qua MCP. Không kèm mã số thuế, địa chỉ hay tên chủ hộ. */
const FORMAT = 'ledgerstead-ledger';
const VERSION = 1;
const ENTRY_FIELDS = [
  'id', 'transactionDate', 'documentNumber', 'description', 'transactionType', 'paymentMethod', 'amount', 'partnerName', 'status', 'taxCategory', 'expenseCategory',
] as const satisfies ReadonlyArray<keyof BookEntry>;

export interface LedgerFile {
  exportedAt: string;
  profile: BusinessProfile;
  entries: BookEntry[];
}

export function serializeLedger(profile: BusinessProfile, entries: BookEntry[], now = new Date()): string {
  return JSON.stringify(
    {
      format: FORMAT,
      version: VERSION,
      exportedAt: now.toISOString(),
      profile: { businessName: profile.businessName, industry: profile.industry, businessType: profile.businessType },
      entries: entries.map((e) => Object.fromEntries(ENTRY_FIELDS.map((k) => [k, e[k]]))),
    },
    null,
    1
  );
}

/** Báo lỗi thay vì bỏ qua dòng hỏng: thiếu một dòng thì mọi con số tổng đều sai mà không ai biết. */
export function parseLedger(json: string): LedgerFile {
  let data: any;
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error('Tệp sổ không phải JSON hợp lệ.');
  }
  if (data?.format !== FORMAT || !Array.isArray(data.entries)) throw new Error('Đây không phải tệp sổ tải từ Ledgerstead.');
  if (data.version !== VERSION) throw new Error(`Chưa đọc được tệp sổ phiên bản ${data.version}.`);
  data.entries.forEach((e: any, i: number) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(e?.transactionDate ?? ''));
    const valid =
      m && isValidCalendarDate(Number(m[1]), Number(m[2]), Number(m[3])) &&
      Number.isFinite(e.amount) &&
      ['Doanh thu', 'Chi phí', ''].includes(e.transactionType) &&
      ['confirmed', 'draft'].includes(e.status);
    if (!valid) throw new Error(`Dòng ${i + 1} trong tệp sổ bị hỏng. Hãy tải lại tệp từ Ledgerstead.`);
  });
  return {
    exportedAt: String(data.exportedAt || ''),
    profile: { businessName: '', taxCode: '', ownerFullName: '', businessAddress: '', industry: '', ...data.profile },
    entries: data.entries.map((e: any) => ({ documentNumber: '', description: '', paymentMethod: '', partnerName: '', partnerTaxCode: '', ...e })),
  };
}

export function downloadLedger(profile: BusinessProfile, entries: BookEntry[]): string {
  const url = URL.createObjectURL(new Blob([serializeLedger(profile, entries)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'so-ledgerstead.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return link.download;
}
