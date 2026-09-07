import { BusinessProfile } from '../types';
import { auth } from '../lib/firebase';

export interface CertificateExtractionResult {
  businessName: string;
  taxCode: string;
  ownerFullName: string;
  businessAddress: string;
  industry: string;
  registrationNumber?: string;
  businessType?: 'Bán hàng hóa' | 'Dịch vụ' | 'Cả hai';
}

export const certificateExtractionService = {
  extractCertificate: async (payload: {
    base64Data: string;
    mimeType: string;
    fileName: string;
  }): Promise<CertificateExtractionResult> => {
    if (!auth.currentUser) {
      throw new Error('Vui lòng đăng nhập để sử dụng tính năng trích xuất giấy phép.');
    }

    const token = await auth.currentUser.getIdToken(true);
    const res = await fetch('/api/extract-certificate', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Không thể trích xuất giấy phép đăng ký hộ kinh doanh.');
    }

    return data.data;
  },
};
