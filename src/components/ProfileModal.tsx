import React, { useState, useEffect } from 'react';
import { useAppContext } from '../context/AppContext';

export default function ProfileModal() {
  const { profile, saveProfile, storageMode, showProfileModal, setShowProfileModal } = useAppContext();
  
  const [name, setName] = useState('');
  const [taxCode, setTaxCode] = useState('');
  const [industry, setIndustry] = useState('');
  const [province, setProvince] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (profile) {
      setName(profile.name || '');
      setTaxCode(profile.taxCode || '');
      setIndustry(profile.industry || '');
      setProvince(profile.province || '');
    }
  }, [profile]);

  // Only show if explicitly requested or if missing profile and in firestore mode
  const shouldShow = showProfileModal || (!profile && storageMode === 'firestore');

  if (!shouldShow) {
    return null;
  }

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await saveProfile({ name, taxCode, industry, province });
      setShowProfileModal(false);
    } catch (err: any) {
      alert('Không thể lưu hồ sơ: ' + err.message);
    }
    setLoading(false);
  };

  return (
    <div className="fixed inset-0 bg-slate-900/60 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-md w-full p-6 relative">
        {profile && (
           <button onClick={() => setShowProfileModal(false)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-700">
             &times;
           </button>
        )}
        <h2 className="text-xl font-bold text-slate-900 mb-4">Cập nhật hồ sơ kinh doanh</h2>
        <p className="text-sm text-slate-600 mb-6">Vui lòng cung cấp thông tin Hộ kinh doanh để xuất sổ sách chính xác.</p>
        
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Tên Hộ kinh doanh</label>
            <input required type="text" value={name} onChange={e => setName(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Mã số thuế</label>
            <input required type="text" value={taxCode} onChange={e => setTaxCode(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Ngành nghề</label>
            <input required type="text" value={industry} onChange={e => setIndustry(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none" />
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-700 mb-1">Tỉnh/Thành phố</label>
            <input required type="text" value={province} onChange={e => setProvince(e.target.value)} className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none" />
          </div>
          <div className="flex gap-3">
             {profile && (
               <button type="button" onClick={() => setShowProfileModal(false)} className="w-1/3 border border-slate-300 text-slate-700 hover:bg-slate-50 font-bold py-2.5 rounded-lg transition-colors">
                 Hủy
               </button>
             )}
            <button disabled={loading} type="submit" className="flex-1 bg-[#0B5AA7] hover:bg-[#083B66] text-white font-bold py-2.5 rounded-lg transition-colors">
              {loading ? 'Đang lưu...' : 'Lưu hồ sơ'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
