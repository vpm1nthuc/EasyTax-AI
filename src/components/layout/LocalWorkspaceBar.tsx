import React from 'react';

interface LocalWorkspaceBarProps {
  isSample: boolean;
  onStartOwn: () => void;
  onExit: () => void;
}

export const LocalWorkspaceBar: React.FC<LocalWorkspaceBarProps> = ({
  isSample,
  onStartOwn,
  onExit,
}) => (
  <div className="bg-amber-50 border-b border-amber-200 text-amber-950">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm">
      <p>
        <strong>{isSample ? 'Đang xem dữ liệu mẫu.' : 'Sổ lưu trên trình duyệt này.'}</strong>{' '}
        {isSample
          ? 'Tiệm trà này không có thật. Bạn có thể sửa và thử mọi thứ.'
          : 'Dữ liệu không gửi lên máy chủ. Xóa dữ liệu trình duyệt là mất sổ, nên hãy xuất Excel định kỳ.'}
      </p>
      <div className="flex gap-4 shrink-0 font-semibold">
        <button type="button" onClick={onStartOwn} className="underline cursor-pointer">
          {isSample ? 'Nhập hộ của tôi' : 'Xóa và làm lại'}
        </button>
        <button type="button" onClick={onExit} className="underline cursor-pointer">
          Về trang chủ
        </button>
      </div>
    </div>
  </div>
);
