export function parseBankDate(rawDate: any): { date: string; isAmbiguous: boolean; warning?: string } {
  if (!rawDate) return { date: '', isAmbiguous: false };
  const str = String(rawDate).trim();
  
  // Basic YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return { date: str, isAmbiguous: false };
  }
  
  // Basic DD/MM/YYYY
  const dmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (dmy) {
    const d = dmy[1].padStart(2, '0');
    const m = dmy[2].padStart(2, '0');
    const y = dmy[3];
    return { date: `${y}-${m}-${d}`, isAmbiguous: false };
  }
  
  return { date: str, isAmbiguous: true, warning: 'Ngày giao dịch không đúng chuẩn định dạng (YYYY-MM-DD hoặc DD/MM/YYYY).' };
}
