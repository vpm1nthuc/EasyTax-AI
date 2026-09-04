// Comprehensive validation and formatting utilities for Vietnamese accounting

/**
 * Validates a calendar date and returns normalized YYYY-MM-DD
 */
export function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (year < 1900 || year > 2100) return false;
  if (month < 1 || month > 12) return false;
  if (day < 1) return false;

  const daysInMonth = [31, (year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}

/**
 * Parses diverse bank and invoice dates into standard YYYY-MM-DD
 */
export function parseBankDate(rawDate: any): { date: string; isAmbiguous: boolean; warning?: string } {
  if (!rawDate) return { date: '', isAmbiguous: false };
  
  // Excel serial number
  if (typeof rawDate === 'number') {
    // Excel base date Dec 30 1899
    const excelEpoch = new Date(Date.UTC(1899, 11, 30));
    const jsDate = new Date(excelEpoch.getTime() + rawDate * 86400000);
    const y = jsDate.getUTCFullYear();
    const m = String(jsDate.getUTCMonth() + 1).padStart(2, '0');
    const d = String(jsDate.getUTCDate()).padStart(2, '0');
    return { date: `${y}-${m}-${d}`, isAmbiguous: false };
  }

  const str = String(rawDate).trim();

  // YYYY-MM-DD or YYYY/MM/DD
  const ymdMatch = str.match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})$/);
  if (ymdMatch) {
    const y = parseInt(ymdMatch[1], 10);
    const m = parseInt(ymdMatch[2], 10);
    const d = parseInt(ymdMatch[3], 10);
    if (isValidCalendarDate(y, m, d)) {
      return { 
        date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, 
        isAmbiguous: false 
      };
    }
    return { date: '', isAmbiguous: true, warning: `Ngày ${str} không hợp lệ trên lịch.` };
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmyMatch) {
    const d = parseInt(dmyMatch[1], 10);
    const m = parseInt(dmyMatch[2], 10);
    const y = parseInt(dmyMatch[3], 10);

    // If both d <= 12 and m <= 12 and d !== m, in Vietnam DD/MM is the legal standard
    // But flag as ambiguous for user confirmation if needed
    const isAmbiguous = d <= 12 && m <= 12 && d !== m;

    if (isValidCalendarDate(y, m, d)) {
      return { 
        date: `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`, 
        isAmbiguous,
        warning: isAmbiguous ? 'Định dạng ngày có thể gây nhầm lẫn giữa ngày và tháng (đã ưu tiên ngày/tháng/năm theo chuẩn VN).' : undefined
      };
    }
    return { date: '', isAmbiguous: true, warning: `Ngày ${str} không hợp lệ trên lịch.` };
  }

  // Handle datetime strings like 2026-08-15T08:30:00 or 15/08/2026 09:12
  const dtPart = str.split(/[ T]/)[0];
  if (dtPart && dtPart !== str) {
    return parseBankDate(dtPart);
  }

  return { 
    date: str, 
    isAmbiguous: true, 
    warning: 'Không nhận diện được định dạng ngày hợp lệ (cần YYYY-MM-DD hoặc DD/MM/YYYY).' 
  };
}

/**
 * Parses Vietnamese and international currency strings into clean integer VND
 * Handles 5.600.000, 5,600,000, 5.600.000,00, 5,600,000.00, etc.
 */
export function parseVNDAmount(raw: any): { amount: number; isNegative: boolean; rawText: string } {
  if (raw === null || raw === undefined) return { amount: 0, isNegative: false, rawText: '' };
  
  if (typeof raw === 'number') {
    const isNegative = raw < 0;
    return { amount: Math.abs(Math.round(raw)), isNegative, rawText: String(raw) };
  }

  let text = String(raw).trim();
  const rawText = text;
  
  // Detect negative
  let isNegative = false;
  if (text.startsWith('-') || text.startsWith('(') || text.endsWith('-') || text.endsWith('CR')) {
    isNegative = true;
  }

  // Strip currency symbols and letters
  text = text.replace(/[₫đĐVNDvnd$ ]/g, '').replace(/[\(\)]/g, '').trim();

  // Handle decimal vs thousand separator
  // Case 1: 5.600.000,50 (Vietnamese: dots for thousands, comma for decimals)
  if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(text)) {
    const integerPart = text.split(',')[0].replace(/\./g, '');
    const num = parseInt(integerPart, 10) || 0;
    return { amount: num, isNegative, rawText };
  }

  // Case 2: 5,600,000.50 (US/International: commas for thousands, dot for decimals)
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) {
    const integerPart = text.split('.')[0].replace(/,/g, '');
    const num = parseInt(integerPart, 10) || 0;
    return { amount: num, isNegative, rawText };
  }

  // Case 3: 5.600.000 (standard VN without decimal)
  if (/^\d{1,3}(\.\d{3})+$/.test(text)) {
    const num = parseInt(text.replace(/\./g, ''), 10) || 0;
    return { amount: num, isNegative, rawText };
  }

  // Case 4: 5,600,000 (standard US without decimal)
  if (/^\d{1,3}(,\d{3})+$/.test(text)) {
    const num = parseInt(text.replace(/,/g, ''), 10) || 0;
    return { amount: num, isNegative, rawText };
  }

  // Case 5: Plain number with decimal comma like 500000,00 or dot 500000.00
  if (/^\d+([.,]\d+)?$/.test(text)) {
    const cleanInt = text.split(/[.,]/)[0];
    const num = parseInt(cleanInt, 10) || 0;
    return { amount: num, isNegative, rawText };
  }

  // Fallback: extract digits
  const digitsOnly = text.replace(/[^\d]/g, '');
  const num = digitsOnly ? parseInt(digitsOnly, 10) : 0;
  return { amount: num, isNegative, rawText };
}

/**
 * Deterministic SHA-256 fingerprint for document duplicate prevention
 */
export async function computeDocumentFingerprint(
  userId: string,
  transactionDate: string,
  documentNumber: string,
  amount: number,
  description: string
): Promise<string> {
  const normDate = (transactionDate || '').trim();
  const normDoc = (documentNumber || '').trim().toUpperCase();
  const normAmount = Math.round(amount || 0);
  const normDesc = (description || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const rawInput = `${userId}|${normDate}|${normDoc}|${normAmount}|${normDesc}`;

  // If Web Crypto is available (browser and modern node)
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(rawInput);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
  }

  // Fallback simple deterministic hash
  let hash = 0;
  for (let i = 0; i < rawInput.length; i++) {
    hash = ((hash << 5) - hash) + rawInput.charCodeAt(i);
    hash |= 0;
  }
  return `fp_${Math.abs(hash)}_${normDate}_${normAmount}`;
}

/**
 * Validates whether a book entry meets strict 'confirmed' criteria
 */
export function validateConfirmedEntry(entry: {
  transactionDate: string;
  documentNumber: string;
  description: string;
  transactionType: string;
  paymentMethod: string;
  amount: number;
}): { isValid: boolean; errors: string[] } {
  const errors: string[] = [];

  // Date check
  if (!entry.transactionDate || !/^\d{4}-\d{2}-\d{2}$/.test(entry.transactionDate)) {
    errors.push('Ngày hạch toán phải theo chuẩn YYYY-MM-DD.');
  } else {
    const parts = entry.transactionDate.split('-').map(Number);
    if (!isValidCalendarDate(parts[0], parts[1], parts[2])) {
      errors.push('Ngày hạch toán không hợp lệ trên lịch.');
    }
  }

  // Document number
  if (!entry.documentNumber || !entry.documentNumber.trim()) {
    errors.push('Số chứng từ không được để trống.');
  }

  // Description
  if (!entry.description || !entry.description.trim()) {
    errors.push('Nội dung diễn giải không được để trống.');
  }

  // Transaction type
  if (entry.transactionType !== 'Doanh thu' && entry.transactionType !== 'Chi phí') {
    errors.push('Loại giao dịch phải là "Doanh thu" hoặc "Chi phí".');
  }

  // Payment method
  if (entry.paymentMethod !== 'Chuyển khoản' && entry.paymentMethod !== 'Tiền mặt') {
    errors.push('Hình thức thanh toán phải là "Chuyển khoản" hoặc "Tiền mặt".');
  }

  // Amount
  if (!entry.amount || typeof entry.amount !== 'number' || entry.amount <= 0 || !Number.isInteger(entry.amount)) {
    errors.push('Số tiền phải là số nguyên dương VND lớn hơn 0.');
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

// Backward-compatible validation aliases
export const validateConfirmedBookEntry = validateConfirmedEntry;
export function validateDraftBookEntry(entry: any): { isValid: boolean; errors: string[] } {
  return { isValid: true, errors: [] };
}

