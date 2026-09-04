import React, { useState, useRef, useEffect } from 'react';
import { BusinessProfile, BusinessType } from '../../types';
import { validateBusinessProfile, validateTaxCode } from '../../utils/validation';
import { dataService, getRuntimeEnvironment } from '../../services/dataService';
import { getRefreshedIdToken } from '../../lib/firebase';
import { 
  Building2, 
  Sparkles, 
  ShieldCheck, 
  AlertCircle, 
  CheckCircle2, 
  Loader2, 
  UploadCloud, 
  X,
  FileCheck,
  RotateCcw
} from 'lucide-react';

interface OnboardingWizardProps {
  initialProfile?: BusinessProfile | null;
  isEditMode?: boolean;
  onSaveSuccess: (savedProfile: BusinessProfile) => void;
  onCancel?: () => void;
  onShowToast?: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
}

export const OnboardingWizard: React.FC<OnboardingWizardProps> = ({
  initialProfile,
  isEditMode = false,
  onSaveSuccess,
  onCancel,
  onShowToast,
}) => {
  const [businessName, setBusinessName] = useState(
    initialProfile?.businessName || initialProfile?.name || ''
  );
  const [taxCode, setTaxCode] = useState(initialProfile?.taxCode || '');
  const [ownerFullName, setOwnerFullName] = useState(initialProfile?.ownerFullName || '');
  const [businessAddress, setBusinessAddress] = useState(
    initialProfile?.businessAddress || initialProfile?.province || ''
  );
  const [industry, setIndustry] = useState(initialProfile?.industry || '');
  const [registrationNumber, setRegistrationNumber] = useState(
    initialProfile?.registrationNumber || ''
  );
  const [businessType, setBusinessType] = useState<BusinessType>(
    initialProfile?.businessType || 'Bán hàng hóa'
  );

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionNotice, setExtractionNotice] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Dynamic tax code validation hint
  const taxValidation = validateTaxCode(taxCode);
  const taxHint = (() => {
    const trimmed = taxCode.trim();
    if (!trimmed) return null;
    if (taxValidation.isValid) {
      return (
        <span className="text-xs text-[#16875B] flex items-center gap-1 font-medium">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Mã số thuế hợp lệ ({taxValidation.normalized.length} chữ số)
        </span>
      );
    }
    return (
      <span className="text-xs text-[#C0392B] flex items-center gap-1">
        <AlertCircle className="w-3.5 h-3.5" />
        {taxValidation.error}
      </span>
    );
  })();

  const handleCertificateUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reset input value so user can upload again if needed
    e.target.value = '';

    setIsExtracting(true);
    setExtractionNotice(null);

    const abortController = new AbortController();
    const timeoutId = setTimeout(() => {
      abortController.abort();
    }, 20000); // 20-second timeout

    try {
      const idToken = await getRefreshedIdToken();
      if (!idToken) {
        throw new Error('Vui lòng đăng nhập lại để sử dụng tính năng trích xuất.');
      }

      // Read file as base64
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result as string);
        reader.onerror = (err) => reject(err);
        reader.readAsDataURL(file);
      });

      let res: Response;
      try {
        res = await fetch('/api/extract-certificate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            base64Data,
            mimeType: file.type || 'image/jpeg',
            fileName: file.name,
          }),
          signal: abortController.signal,
        });
      } catch (fetchErr: any) {
        // Network failure, aborted timeout, or connection dropped
        throw new Error('Không thể đọc tự động tài liệu lúc này. Bạn vẫn có thể nhập hồ sơ thủ công.');
      } finally {
        clearTimeout(timeoutId);
      }

      // Explicit handling for non-JSON or server 500/502/503 responses
      let result: any = null;
      try {
        result = await res.json();
      } catch {
        throw new Error('Không thể đọc tự động tài liệu lúc này. Bạn vẫn có thể nhập hồ sơ thủ công.');
      }

      if (!res.ok || !result || !result.success) {
        throw new Error(result?.error || 'Không thể đọc tự động tài liệu lúc này. Bạn vẫn có thể nhập hồ sơ thủ công.');
      }

      const d = result.data;
      if (d.businessName) setBusinessName(d.businessName);
      if (d.taxCode) setTaxCode(d.taxCode);
      if (d.ownerFullName) setOwnerFullName(d.ownerFullName);
      if (d.businessAddress) setBusinessAddress(d.businessAddress);
      if (d.industry) setIndustry(d.industry);
      if (d.registrationNumber) setRegistrationNumber(d.registrationNumber);
      if (d.businessType) setBusinessType(d.businessType);

      if (isMountedRef.current) {
        setExtractionNotice(
          'Đã đọc thông tin từ Giấy chứng nhận. Hãy kiểm tra lại từng trường dữ liệu trước khi lưu.'
        );
      }

      if (onShowToast) {
        onShowToast(
          'success',
          'Đã đọc thông tin',
          'Vui lòng kiểm tra lại từng mục trước khi nhấn Lưu.'
        );
      }
    } catch (err: any) {
      // Diagnostic logging strictly without PII (no document content, token, UID, tax code, or base64)
      console.warn('[Extraction] Certificate extraction did not complete:', err?.name || 'Error');
      const fallbackMsg = 'Không thể đọc tự động tài liệu lúc này. Bạn vẫn có thể nhập hồ sơ thủ công.';
      if (isMountedRef.current) {
        setExtractionNotice(fallbackMsg);
      }
      if (onShowToast) {
        onShowToast('warning', 'Không thể đọc tự động', fallbackMsg);
      }
    } finally {
      clearTimeout(timeoutId);
      if (isMountedRef.current) {
        setIsExtracting(false);
      }
    }
  };

  const handleSubmit = async (e?: React.FormEvent) => {
    if (e) {
      e.preventDefault();
    }
    if (isSaving) return;

    const validation = validateBusinessProfile({
      businessName,
      taxCode,
      ownerFullName,
      businessAddress,
      industry,
      registrationNumber,
      businessType,
    });

    if (!validation.isValid) {
      setErrors(validation.errors);
      const firstKey = Object.keys(validation.errors)[0];
      const element = document.getElementById(firstKey);
      if (element) {
        element.focus();
      }
      if (onShowToast) {
        onShowToast(
          'warning',
          'Thông tin chưa đầy đủ',
          'Vui lòng kiểm tra các trường được đánh dấu màu đỏ.'
        );
      }
      return;
    }

    setErrors({});
    setIsSaving(true);

    try {
      const saved = await dataService.saveProfile({
        businessName,
        taxCode,
        ownerFullName,
        businessAddress,
        industry,
        registrationNumber,
        businessType,
      });

      if (onShowToast) {
        onShowToast(
          'success',
          isEditMode ? 'Cập nhật thành công' : 'Thiết lập thành công',
          `Đã lưu thông tin hộ kinh doanh ${saved.businessName}.`
        );
      }

      onSaveSuccess(saved);
    } catch (err: any) {
      console.error('Save profile error:', err?.code || err?.message || 'Error');
      const isTimeout = err?.code === 'deadline-exceeded' || err?.message?.includes('15 giây') || err?.message?.includes('deadline-exceeded');
      const isPreview = getRuntimeEnvironment() === 'AI Studio Preview';

      let msg = err.message || 'Không thể lưu thông tin. Vui lòng thử lại.';
      if (isTimeout && isPreview) {
        msg = 'Kết nối môi trường xem trước đang không ổn định. Vui lòng mở bản đã triển khai để thử lại.';
      }

      if (isMountedRef.current) {
        setErrors({ form: msg });
      }
      if (onShowToast) {
        onShowToast('warning', 'Lỗi lưu thông tin', msg);
      }
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  };

  const handleRetry = async () => {
    setErrors((prev) => {
      const next = { ...prev };
      delete next.form;
      return next;
    });
    await handleSubmit();
  };

  return (
    <div className="w-full max-w-3xl mx-auto bg-white rounded-2xl border border-[#D9E2EC] shadow-sm overflow-hidden">
      {/* HEADER */}
      <div className="bg-[#083B66] text-white p-6 sm:p-8">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-white/10 flex items-center justify-center text-white shrink-0 border border-white/20">
              <Building2 className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                {isEditMode ? 'Cập nhật Hồ sơ Hộ Kinh Doanh' : 'Thiết lập Hồ sơ Hộ Kinh Doanh'}
              </h2>
              <p className="text-sm text-blue-100/90 mt-1">
                KêDễ AI sử dụng thông tin này để khởi tạo Sổ kế toán Mẫu S2a-HKD và các biểu mẫu thuế chuẩn theo quy định.
              </p>
            </div>
          </div>
          {isEditMode && onCancel && (
            <button
              onClick={onCancel}
              className="p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
              title="Đóng"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* PRIVACY ASSURANCE */}
        <div className="mt-5 p-3.5 bg-white/10 rounded-xl border border-white/15 text-xs text-blue-50 flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-[#0F8B8D] shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            <span className="font-semibold text-white">Bảo mật & Quyền riêng tư:</span> Thông tin chỉ dùng để lập sổ kế toán và xuất báo cáo cho hộ kinh doanh của bạn, được bảo mật trên tài khoản riêng. Hệ thống <span className="underline font-semibold text-white">không</span> thu thập hay lưu trữ CCCD, ngày sinh, hay tài khoản ngân hàng cá nhân.
          </p>
        </div>
      </div>

      <div className="p-6 sm:p-8 space-y-6">
        {/* OPTIONAL CONVENIENCE: EXTRACT FROM REGISTRATION CERTIFICATE */}
        <div className="p-4 sm:p-5 bg-[#F4F7FA] rounded-xl border border-[#D9E2EC] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-[#0B5AA7] bg-blue-100/60 px-2 py-0.5 rounded-md">
                Tiện ích tùy chọn
              </span>
              <h4 className="text-sm font-bold text-[#1F2937]">
                Đọc trước từ Giấy chứng nhận đăng ký HKD
              </h4>
            </div>
            <p className="text-xs text-[#64748B] max-w-lg">
              Tải lên ảnh chụp hoặc tệp PDF giấy chứng nhận để AI tự động điền sẵn các ô bên dưới. Bạn luôn có thể tự nhập tay trực tiếp.
            </p>
          </div>

          <input
            type="file"
            ref={fileInputRef}
            onChange={handleCertificateUpload}
            accept="image/*,.pdf"
            className="hidden"
            id="certificate-upload-input"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isExtracting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-[#0B5AA7] hover:bg-[#083B66] transition-all shrink-0 cursor-pointer disabled:opacity-50 shadow-xs"
          >
            {isExtracting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>Đang đọc tài liệu...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 text-[#0F8B8D]" />
                <span>Tải ảnh Giấy chứng nhận</span>
              </>
            )}
          </button>
        </div>

        {/* EXTRACTION NOTICE / FEEDBACK */}
        {extractionNotice && (
          <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl text-xs text-[#083B66] flex items-center gap-2">
            <FileCheck className="w-4 h-4 text-[#0B5AA7] shrink-0" />
            <span>{extractionNotice}</span>
          </div>
        )}

        {/* GENERAL FORM ERROR WITH RETRY */}
        {errors.form && (
          <div 
            className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-[#C0392B] flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs" 
            role="alert"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#C0392B]" />
              <div className="space-y-0.5">
                <span className="font-bold block text-sm text-[#C0392B]">Lỗi kết nối hoặc lưu dữ liệu</span>
                <p className="leading-relaxed text-[#1F2937]">{errors.form}</p>
              </div>
            </div>
            <button
              type="button"
              id="retry-save-profile-btn"
              onClick={handleRetry}
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-white bg-[#C0392B] hover:bg-[#A93226] transition-all shrink-0 cursor-pointer disabled:opacity-50 shadow-xs"
            >
              <RotateCcw className={`w-3.5 h-3.5 ${isSaving ? 'animate-spin' : ''}`} />
              <span>Thử lại</span>
            </button>
          </div>
        )}

        {/* FORM */}
        <form onSubmit={handleSubmit} className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* TÊN HỘ KINH DOANH */}
            <div className="md:col-span-2 space-y-1.5">
              <label htmlFor="businessName" className="block text-xs font-bold text-[#1F2937] uppercase tracking-wider">
                Tên hộ kinh doanh <span className="text-[#C0392B]">*</span>
              </label>
              <input
                id="businessName"
                type="text"
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                placeholder="Ví dụ: Hộ kinh doanh Trà & Cà phê Sen Vàng"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-[#1F2937] placeholder:text-slate-400 bg-white focus:outline-none focus:ring-2 transition-all ${
                  errors.businessName
                    ? 'border-[#C0392B] focus:ring-[#C0392B]/20'
                    : 'border-[#D9E2EC] focus:border-[#0B5AA7] focus:ring-[#0B5AA7]/20'
                }`}
              />
              {errors.businessName && (
                <p className="text-xs text-[#C0392B]">{errors.businessName}</p>
              )}
            </div>

            {/* MÃ SỐ THUẾ */}
            <div className="space-y-1.5">
              <label htmlFor="taxCode" className="block text-xs font-bold text-[#1F2937] uppercase tracking-wider">
                Mã số thuế / Mã số HKD <span className="text-[#C0392B]">*</span>
              </label>
              <input
                id="taxCode"
                type="text"
                value={taxCode}
                onChange={(e) => setTaxCode(e.target.value)}
                placeholder="10 chữ số (hoặc 13 chữ số)"
                maxLength={14}
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-[#1F2937] font-mono placeholder:text-slate-400 bg-white focus:outline-none focus:ring-2 transition-all ${
                  errors.taxCode
                    ? 'border-[#C0392B] focus:ring-[#C0392B]/20'
                    : 'border-[#D9E2EC] focus:border-[#0B5AA7] focus:ring-[#0B5AA7]/20'
                }`}
              />
              {taxHint}
              {errors.taxCode && (
                <p className="text-xs text-[#C0392B]">{errors.taxCode}</p>
              )}
            </div>

            {/* HỌ VÀ TÊN CHỦ HỘ */}
            <div className="space-y-1.5">
              <label htmlFor="ownerFullName" className="block text-xs font-bold text-[#1F2937] uppercase tracking-wider">
                Họ và tên chủ hộ / người đại diện <span className="text-[#C0392B]">*</span>
              </label>
              <input
                id="ownerFullName"
                type="text"
                value={ownerFullName}
                onChange={(e) => setOwnerFullName(e.target.value)}
                placeholder="Ví dụ: Nguyễn Văn An"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-[#1F2937] placeholder:text-slate-400 bg-white focus:outline-none focus:ring-2 transition-all ${
                  errors.ownerFullName
                    ? 'border-[#C0392B] focus:ring-[#C0392B]/20'
                    : 'border-[#D9E2EC] focus:border-[#0B5AA7] focus:ring-[#0B5AA7]/20'
                }`}
              />
              {errors.ownerFullName && (
                <p className="text-xs text-[#C0392B]">{errors.ownerFullName}</p>
              )}
            </div>

            {/* ĐỊA CHỈ ĐỊA ĐIỂM KINH DOANH */}
            <div className="md:col-span-2 space-y-1.5">
              <label htmlFor="businessAddress" className="block text-xs font-bold text-[#1F2937] uppercase tracking-wider">
                Địa chỉ địa điểm kinh doanh <span className="text-[#C0392B]">*</span>
              </label>
              <input
                id="businessAddress"
                type="text"
                value={businessAddress}
                onChange={(e) => setBusinessAddress(e.target.value)}
                placeholder="Ví dụ: Số 12 phố Tràng Tiền, Quận Hoàn Kiếm, TP. Hà Nội"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-[#1F2937] placeholder:text-slate-400 bg-white focus:outline-none focus:ring-2 transition-all ${
                  errors.businessAddress
                    ? 'border-[#C0392B] focus:ring-[#C0392B]/20'
                    : 'border-[#D9E2EC] focus:border-[#0B5AA7] focus:ring-[#0B5AA7]/20'
                }`}
              />
              {errors.businessAddress && (
                <p className="text-xs text-[#C0392B]">{errors.businessAddress}</p>
              )}
            </div>

            {/* NGÀNH NGHỀ KINH DOANH CHÍNH */}
            <div className="md:col-span-2 space-y-1.5">
              <label htmlFor="industry" className="block text-xs font-bold text-[#1F2937] uppercase tracking-wider">
                Ngành nghề kinh doanh chính <span className="text-[#C0392B]">*</span>
              </label>
              <input
                id="industry"
                type="text"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                placeholder="Ví dụ: Bán lẻ đồ uống chè, trà thảo mộc, nông sản đóng gói"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm text-[#1F2937] placeholder:text-slate-400 bg-white focus:outline-none focus:ring-2 transition-all ${
                  errors.industry
                    ? 'border-[#C0392B] focus:ring-[#C0392B]/20'
                    : 'border-[#D9E2EC] focus:border-[#0B5AA7] focus:ring-[#0B5AA7]/20'
                }`}
              />
              {errors.industry && (
                <p className="text-xs text-[#C0392B]">{errors.industry}</p>
              )}
            </div>

            {/* SỐ GIẤY CHỨNG NHẬN ĐĂNG KÝ HKD (KHÔNG BẮT BUỘC) */}
            <div className="space-y-1.5">
              <label htmlFor="registrationNumber" className="block text-xs font-bold text-[#64748B] uppercase tracking-wider">
                Số Giấy chứng nhận đăng ký HKD <span className="text-xs font-normal text-slate-400">(Tùy chọn)</span>
              </label>
              <input
                id="registrationNumber"
                type="text"
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value)}
                placeholder="Ví dụ: 01A8012345"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9E2EC] text-sm text-[#1F2937] placeholder:text-slate-400 bg-white focus:outline-none focus:border-[#0B5AA7] focus:ring-2 focus:ring-[#0B5AA7]/20 transition-all"
              />
            </div>

            {/* LOẠI HÌNH HOẠT ĐỘNG CHÍNH */}
            <div className="space-y-1.5">
              <label htmlFor="businessType" className="block text-xs font-bold text-[#64748B] uppercase tracking-wider">
                Loại hình hoạt động chính <span className="text-xs font-normal text-slate-400">(Tùy chọn)</span>
              </label>
              <select
                id="businessType"
                value={businessType}
                onChange={(e) => setBusinessType(e.target.value as BusinessType)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#D9E2EC] text-sm text-[#1F2937] bg-white focus:outline-none focus:border-[#0B5AA7] focus:ring-2 focus:ring-[#0B5AA7]/20 transition-all cursor-pointer"
              >
                <option value="Bán hàng hóa">Bán hàng hóa (Thương mại, phân phối, bán lẻ)</option>
                <option value="Dịch vụ">Dịch vụ (Ăn uống, sửa chữa, tư vấn, dịch vụ khác)</option>
                <option value="Sản xuất">Sản xuất (Gia công, chế biến, làm bánh vụn, nông sản)</option>
                <option value="Khác">Khác / Đa ngành</option>
              </select>
            </div>
          </div>

          {/* ACTION BUTTONS */}
          <div className="pt-4 border-t border-[#D9E2EC] flex flex-col sm:flex-row items-center justify-end gap-3">
            {isEditMode && onCancel && (
              <button
                type="button"
                onClick={onCancel}
                disabled={isSaving}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-semibold text-[#64748B] hover:text-[#1F2937] hover:bg-slate-100 transition-colors cursor-pointer"
              >
                Hủy bỏ
              </button>
            )}
            <button
              type="submit"
              id="submit-onboarding-btn"
              disabled={isSaving}
              aria-busy={isSaving}
              className="w-full sm:w-auto px-6 py-2.5 rounded-xl text-sm font-bold text-white bg-[#0B5AA7] hover:bg-[#083B66] transition-all shadow-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSaving ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Đang lưu thông tin...</span>
                  <span className="sr-only">Đang xử lý lưu thông tin</span>
                </>
              ) : errors.form ? (
                <>
                  <RotateCcw className="w-4 h-4" />
                  <span>Thử lại lưu hồ sơ</span>
                </>
              ) : (
                <span>{isEditMode ? 'Lưu thông tin hồ sơ' : 'Lưu và vào Dashboard'}</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
