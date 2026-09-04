import React, { useState, useMemo } from 'react';
import {
  Package,
  Download,
  Plus,
  Save,
  X,
  Edit2,
  Trash2,
  Archive,
  RotateCcw,
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  SlidersHorizontal,
  Calendar,
  Layers,
  FileSpreadsheet,
  CheckCircle2,
  Search,
  Filter,
  Info,
} from 'lucide-react';
import { useAppContext } from '../context/AppContext';
import {
  ComboRecipeInput,
  InventoryItemInput,
  NewInventoryMove,
  InventoryMoveType,
} from '../types';
import { calculateStockSummary } from '../utils/inventoryCalculations';

export default function Inventory() {
  const {
    inventoryItems,
    inventoryMoves,
    combos,
    addInventoryItem,
    archiveInventoryItem,
    deleteInventoryItem,
    addInventoryMove,
    deleteInventoryMove,
    addComboRecipe,
    deleteComboRecipe,
  } = useAppContext();

  const [activeTab, setActiveTab] = useState<'summary' | 'ledger' | 'combos' | 'items'>('summary');

  // Filter States
  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'low' | 'archived'>('active');
  const [moveTypeFilter, setMoveTypeFilter] = useState<string>('all');
  const [materialFilter, setMaterialFilter] = useState<string>('all');

  // Modal States
  const [showItemModal, setShowItemModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItemInput | null>(null);

  const [showMoveModal, setShowMoveModal] = useState(false);
  const [manualMove, setManualMove] = useState<{
    materialId: string;
    type: InventoryMoveType;
    date: string;
    quantity: number;
    note: string;
  }>({
    materialId: '',
    type: 'in',
    date: new Date().toISOString().slice(0, 10),
    quantity: 1,
    note: '',
  });

  const [showComboForm, setShowComboForm] = useState(false);
  const [comboFormData, setComboFormData] = useState<ComboRecipeInput>({
    name: '',
    sellingUnit: '',
    materials: [],
  });

  const [deleteConfirmId, setDeleteConfirmId] = useState<{
    type: 'combo' | 'item' | 'move';
    id: string;
    name: string;
  } | null>(null);

  // Deterministic calculation of Stock Summary
  const stockSummary = useMemo(() => {
    return calculateStockSummary(inventoryItems, inventoryMoves, startDate || undefined, endDate || undefined);
  }, [inventoryItems, inventoryMoves, startDate, endDate]);

  // Filtered stock summary
  const filteredSummary = useMemo(() => {
    return stockSummary.filter((s) => {
      if (statusFilter === 'active' && s.isArchived) return false;
      if (statusFilter === 'archived' && !s.isArchived) return false;
      if (statusFilter === 'low' && (!s.isLowStock || s.isArchived)) return false;

      if (searchKeyword.trim()) {
        const kw = searchKeyword.trim().toLowerCase();
        return s.materialName.toLowerCase().includes(kw) || s.unit.toLowerCase().includes(kw);
      }
      return true;
    });
  }, [stockSummary, statusFilter, searchKeyword]);

  // Filtered Ledger Moves
  const filteredMoves = useMemo(() => {
    return inventoryMoves.filter((m) => {
      if (startDate && m.date < startDate) return false;
      if (endDate && m.date > endDate) return false;
      if (moveTypeFilter !== 'all' && m.type !== moveTypeFilter) return false;
      if (materialFilter !== 'all' && m.materialId !== materialFilter && m.materialName !== materialFilter) return false;

      if (searchKeyword.trim()) {
        const kw = searchKeyword.trim().toLowerCase();
        const comboMatch = m.comboName ? m.comboName.toLowerCase().includes(kw) : false;
        const noteMatch = m.note ? m.note.toLowerCase().includes(kw) : false;
        const matMatch = m.materialName.toLowerCase().includes(kw);
        return comboMatch || noteMatch || matMatch;
      }
      return true;
    });
  }, [inventoryMoves, startDate, endDate, moveTypeFilter, materialFilter, searchKeyword]);

  // Metrics for Top Badges
  const activeItemsCount = stockSummary.filter((s) => !s.isArchived).length;
  const lowStockCount = stockSummary.filter((s) => s.isLowStock && !s.isArchived).length;
  const totalInPeriod = filteredMoves.filter((m) => m.type === 'in').reduce((acc, m) => acc + (Number(m.quantity) || 0), 0);
  const totalOutPeriod = filteredMoves.filter((m) => m.type === 'out').reduce((acc, m) => acc + (Number(m.quantity) || 0), 0);

  const escapeCsv = (str: any) => {
    if (str === null || str === undefined) return '""';
    const s = String(str);
    return `"${s.replace(/"/g, '""')}"`;
  };

  // CSV Export 1: Bảng tổng hợp Nhập - Xuất - Tồn
  const handleExportSummaryCsv = () => {
    const headers = [
      'Mã định danh',
      'Tên vật tư / nguyên liệu',
      'Đơn vị tính',
      'Tồn đầu kỳ',
      'Nhập trong kỳ',
      'Xuất trong kỳ',
      'Điều chỉnh',
      'Tồn cuối kỳ',
      'Định mức tối thiểu',
      'Trạng thái cảnh báo',
    ];

    const rows = stockSummary.map((s) => [
      escapeCsv(s.materialId),
      escapeCsv(s.materialName),
      escapeCsv(s.unit),
      s.openingStock,
      s.incomingQty,
      s.outgoingQty,
      s.adjustmentQty,
      s.endingStock,
      s.minimumQuantity,
      escapeCsv(
        s.isArchived
          ? 'Đã lưu trữ'
          : s.isNegative
          ? 'ÂM KHO'
          : s.isLowStock
          ? 'CẢNH BÁO TỒN THẤP'
          : 'Đủ tồn kho'
      ),
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `bang_tong_hop_nhap_xuat_ton_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // CSV Export 2: Sổ chi tiết chuyển động kho
  const handleExportLedgerCsv = () => {
    const headers = [
      'Ngày phát sinh',
      'Loại giao dịch',
      'Tên vật tư / nguyên liệu',
      'Đơn vị tính',
      'Số lượng',
      'Sản phẩm / Combo liên quan',
      'Số chứng từ kế toán',
      'Diễn giải / Ghi chú',
    ];

    const typeNames: Record<string, string> = {
      opening: 'Số dư đầu kỳ',
      in: 'Nhập kho',
      out: 'Xuất kho',
      adjustment: 'Điều chỉnh kho',
    };

    const rows = filteredMoves.map((m) => [
      escapeCsv(new Date(m.date).toLocaleDateString('vi-VN')),
      escapeCsv(typeNames[m.type] || m.type),
      escapeCsv(m.materialName),
      escapeCsv(m.unit),
      m.type === 'out' ? -m.quantity : m.quantity,
      escapeCsv(m.comboName || ''),
      escapeCsv(m.relatedDocumentId ? 'CT-' + m.relatedDocumentId.slice(0, 8) : ''),
      escapeCsv(m.note || ''),
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `so_chi_tiet_chuyen_dong_kho_${new Date().toISOString().slice(0, 10)}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Quick Preset Date Ranges
  const setThisMonth = () => {
    const now = new Date();
    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
    const lastDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
    setStartDate(firstDay);
    setEndDate(lastDay);
  };

  const clearDateRange = () => {
    setStartDate('');
    setEndDate('');
  };

  // Save Material (Create / Edit)
  const handleSaveItem = async () => {
    if (!editingItem || !editingItem.name.trim() || !editingItem.unit.trim()) {
      alert('Vui lòng nhập tên vật tư và đơn vị tính.');
      return;
    }

    try {
      await addInventoryItem(editingItem);
      setShowItemModal(false);
      setEditingItem(null);
    } catch (e: any) {
      alert(e.message || 'Lỗi lưu vật liệu.');
    }
  };

  // Save Manual Movement
  const handleSaveManualMove = async () => {
    const targetItem = inventoryItems.find((it) => it.id === manualMove.materialId);
    if (!targetItem) {
      alert('Vui lòng chọn vật tư / nguyên liệu.');
      return;
    }

    if (manualMove.quantity <= 0) {
      alert('Số lượng phải lớn hơn 0.');
      return;
    }

    const typeLabels: Record<string, string> = {
      opening: 'Đầu kỳ',
      in: 'Nhập kho',
      out: 'Xuất kho',
      adjustment: 'Điều chỉnh',
    };

    const newMoveData: NewInventoryMove = {
      date: manualMove.date,
      type: manualMove.type,
      materialId: targetItem.id,
      materialName: targetItem.name,
      unit: targetItem.unit,
      quantity: Number(manualMove.quantity) || 0,
      note: manualMove.note.trim() || `Phiếu ${typeLabels[manualMove.type]} ghi tay`,
    };

    try {
      await addInventoryMove(newMoveData);
      setShowMoveModal(false);
      setManualMove({
        materialId: '',
        type: 'in',
        date: new Date().toISOString().slice(0, 10),
        quantity: 1,
        note: '',
      });
    } catch (e: any) {
      alert(e.message || 'Lỗi ghi nhận chuyển động kho.');
    }
  };

  // Combo Ingredient Management
  const handleAddMaterialToCombo = () => {
    const firstItem = inventoryItems.find((it) => !it.isArchived) || inventoryItems[0];
    setComboFormData((prev) => ({
      ...prev,
      materials: [
        ...prev.materials,
        {
          materialId: firstItem?.id || '',
          name: firstItem?.name || '',
          unit: firstItem?.unit || 'Cái',
          quantityPerCombo: 1,
        },
      ],
    }));
  };

  const handleComboMaterialChange = (
    index: number,
    field: string,
    value: string | number
  ) => {
    const newMaterials = [...comboFormData.materials];
    if (field === 'materialId') {
      const it = inventoryItems.find((item) => item.id === value);
      newMaterials[index] = {
        ...newMaterials[index],
        materialId: String(value),
        name: it?.name || newMaterials[index].name,
        unit: it?.unit || newMaterials[index].unit,
      };
    } else {
      newMaterials[index] = { ...newMaterials[index], [field]: value };
    }
    setComboFormData({ ...comboFormData, materials: newMaterials });
  };

  const handleRemoveComboMaterial = (index: number) => {
    const newMaterials = [...comboFormData.materials];
    newMaterials.splice(index, 1);
    setComboFormData({ ...comboFormData, materials: newMaterials });
  };

  const handleSaveCombo = async () => {
    if (!comboFormData.name.trim() || !comboFormData.sellingUnit.trim() || comboFormData.materials.length === 0) {
      alert('Vui lòng điền đầy đủ tên sản phẩm, đơn vị bán ra và ít nhất 1 thành phần vật liệu.');
      return;
    }

    const hasInvalid = comboFormData.materials.some(
      (m) => !m.name.trim() || !m.unit.trim() || m.quantityPerCombo <= 0
    );
    if (hasInvalid) {
      alert('Tên thành phần, đơn vị tính không được trống và số lượng định mức phải lớn hơn 0.');
      return;
    }

    try {
      await addComboRecipe(comboFormData);
      setShowComboForm(false);
      setComboFormData({ name: '', sellingUnit: '', materials: [] });
    } catch (e: any) {
      alert(e.message || 'Lỗi lưu định mức Combo.');
    }
  };

  // Perform Deletion / Archive
  const handleExecuteDelete = async () => {
    if (!deleteConfirmId) return;
    try {
      if (deleteConfirmId.type === 'combo') {
        await deleteComboRecipe(deleteConfirmId.id);
      } else if (deleteConfirmId.type === 'item') {
        await archiveInventoryItem(deleteConfirmId.id, true);
      } else if (deleteConfirmId.type === 'move') {
        await deleteInventoryMove(deleteConfirmId.id);
      }
      setDeleteConfirmId(null);
    } catch (e: any) {
      alert(e.message || 'Thao tác không thành công.');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-500 max-w-7xl mx-auto">
      {/* Header & Quick Action Buttons */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl border border-[#D9E2EC] shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900">Sổ vật liệu, dụng cụ</h1>
            <span className="bg-blue-50 text-[#0B5AA7] text-xs font-bold px-2.5 py-1 rounded-full border border-blue-200">
              Thông tư 152/2025/TT-BTC
            </span>
          </div>
          <p className="text-[#64748B] text-sm mt-1">
            Quản lý định mức, theo dõi nhập - xuất - tồn và cảnh báo thiếu hụt vật tư nguyên liệu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
          <button
            onClick={() => {
              setEditingItem({
                name: '',
                unit: 'kg',
                openingQuantity: 0,
                minimumQuantity: 5,
              });
              setShowItemModal(true);
            }}
            className="bg-[#0B5AA7] hover:bg-[#083B66] text-white px-3.5 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm vật liệu mới</span>
          </button>

          <button
            onClick={() => {
              const defaultItem = inventoryItems.find((it) => !it.isArchived) || inventoryItems[0];
              setManualMove({
                materialId: defaultItem?.id || '',
                type: 'in',
                date: new Date().toISOString().slice(0, 10),
                quantity: 1,
                note: '',
              });
              setShowMoveModal(true);
            }}
            className="bg-[#16875B] hover:bg-[#12704B] text-white px-3.5 py-2.5 rounded-xl font-bold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-colors"
          >
            <SlidersHorizontal className="w-4 h-4" />
            <span>Thêm phiếu kho</span>
          </button>

          {activeTab === 'summary' && (
            <button
              onClick={handleExportSummaryCsv}
              className="bg-white border border-[#D9E2EC] hover:bg-[#F4F7FA] text-slate-700 px-3.5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-colors"
              title="Xuất bảng tổng hợp Nhập - Xuất - Tồn"
            >
              <Download className="w-4 h-4 text-[#0B5AA7]" />
              <span>Xuất CSV Tổng hợp</span>
            </button>
          )}

          {activeTab === 'ledger' && (
            <button
              onClick={handleExportLedgerCsv}
              className="bg-white border border-[#D9E2EC] hover:bg-[#F4F7FA] text-slate-700 px-3.5 py-2.5 rounded-xl font-semibold text-xs sm:text-sm flex items-center gap-1.5 shadow-sm transition-colors"
              title="Xuất Sổ chi tiết chuyển động kho"
            >
              <Download className="w-4 h-4 text-[#0B5AA7]" />
              <span>Xuất CSV Sổ chi tiết</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary KPI Badges */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white p-4 rounded-xl border border-[#D9E2EC] shadow-sm">
          <p className="text-[11px] font-bold text-[#64748B] uppercase tracking-wider">Vật liệu đang theo dõi</p>
          <p className="text-2xl font-black text-[#0B5AA7] mt-1">{activeItemsCount}</p>
          <p className="text-xs text-slate-500 mt-1">Danh mục vật tư trong kho</p>
        </div>

        <div className={`p-4 rounded-xl border shadow-sm ${lowStockCount > 0 ? 'bg-amber-50 border-amber-300' : 'bg-white border-[#D9E2EC]'}`}>
          <p className="text-[11px] font-bold text-[#D97706] uppercase tracking-wider flex items-center gap-1">
            <AlertTriangle className="w-3.5 h-3.5" />
            Cảnh báo tồn kho thấp
          </p>
          <p className="text-2xl font-black text-[#D97706] mt-1">{lowStockCount}</p>
          <p className="text-xs text-amber-800 mt-1">{lowStockCount > 0 ? 'Cần nhập bổ sung' : 'Tất cả đạt mức an toàn'}</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#D9E2EC] shadow-sm">
          <p className="text-[11px] font-bold text-[#16875B] uppercase tracking-wider flex items-center gap-1">
            <ArrowDownLeft className="w-3.5 h-3.5" />
            Lượng nhập (theo bộ lọc)
          </p>
          <p className="text-2xl font-black text-[#16875B] mt-1">{totalInPeriod.toLocaleString('vi-VN')}</p>
          <p className="text-xs text-slate-500 mt-1">Từ hóa đơn mua & nhập tay</p>
        </div>

        <div className="bg-white p-4 rounded-xl border border-[#D9E2EC] shadow-sm">
          <p className="text-[11px] font-bold text-[#C0392B] uppercase tracking-wider flex items-center gap-1">
            <ArrowUpRight className="w-3.5 h-3.5" />
            Lượng xuất (theo bộ lọc)
          </p>
          <p className="text-2xl font-black text-[#C0392B] mt-1">{totalOutPeriod.toLocaleString('vi-VN')}</p>
          <p className="text-xs text-slate-500 mt-1">Theo Combo bán ra & xuất tay</p>
        </div>
      </div>

      {/* Main Navigation Tabs */}
      <div className="flex border-b border-[#D9E2EC] overflow-x-auto">
        <button
          onClick={() => setActiveTab('summary')}
          className={`px-5 py-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-2 ${
            activeTab === 'summary'
              ? 'border-[#0B5AA7] text-[#0B5AA7] bg-blue-50/50'
              : 'border-transparent text-[#64748B] hover:text-slate-900'
          }`}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Tổng hợp Nhập - Xuất - Tồn</span>
        </button>

        <button
          onClick={() => setActiveTab('ledger')}
          className={`px-5 py-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-2 ${
            activeTab === 'ledger'
              ? 'border-[#0B5AA7] text-[#0B5AA7] bg-blue-50/50'
              : 'border-transparent text-[#64748B] hover:text-slate-900'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Sổ chi tiết phát sinh ({filteredMoves.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('combos')}
          className={`px-5 py-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-2 ${
            activeTab === 'combos'
              ? 'border-[#0B5AA7] text-[#0B5AA7] bg-blue-50/50'
              : 'border-transparent text-[#64748B] hover:text-slate-900'
          }`}
        >
          <Package className="w-4 h-4" />
          <span>Định mức sản phẩm / Combo ({combos.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('items')}
          className={`px-5 py-3 text-sm font-bold border-b-2 whitespace-nowrap transition-colors flex items-center gap-2 ${
            activeTab === 'items'
              ? 'border-[#0B5AA7] text-[#0B5AA7] bg-blue-50/50'
              : 'border-transparent text-[#64748B] hover:text-slate-900'
          }`}
        >
          <Archive className="w-4 h-4" />
          <span>Danh mục vật tư ({inventoryItems.length})</span>
        </button>
      </div>

      {/* Global Filter Bar for Summary & Ledger */}
      {(activeTab === 'summary' || activeTab === 'ledger') && (
        <div className="bg-[#F4F7FA] p-4 rounded-xl border border-[#D9E2EC] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 bg-white border border-[#D9E2EC] rounded-xl px-3 py-1.5 text-xs">
                <Calendar className="w-3.5 h-3.5 text-[#0B5AA7]" />
                <span className="font-semibold text-slate-600">Từ:</span>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="text-xs font-medium focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1.5 bg-white border border-[#D9E2EC] rounded-xl px-3 py-1.5 text-xs">
                <Calendar className="w-3.5 h-3.5 text-[#0B5AA7]" />
                <span className="font-semibold text-slate-600">Đến:</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="text-xs font-medium focus:outline-none"
                />
              </div>

              <button
                onClick={setThisMonth}
                className="text-xs font-semibold px-2.5 py-1.5 bg-white border border-[#D9E2EC] hover:bg-slate-50 text-[#0B5AA7] rounded-lg transition-colors"
              >
                Tháng này
              </button>

              {(startDate || endDate) && (
                <button
                  onClick={clearDateRange}
                  className="text-xs font-semibold px-2.5 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded-lg transition-colors"
                >
                  Xóa lọc ngày
                </button>
              )}
            </div>

            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Tìm kiếm vật liệu, ghi chú..."
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="w-full bg-white border border-[#D9E2EC] rounded-xl pl-9 pr-3 py-1.5 text-xs focus:outline-none focus:border-[#0B5AA7]"
              />
            </div>
          </div>

          {activeTab === 'summary' && (
            <div className="flex items-center gap-2 pt-1 border-t border-[#D9E2EC]">
              <span className="text-xs font-bold text-[#64748B] uppercase tracking-wider flex items-center gap-1">
                <Filter className="w-3 h-3" /> Lọc trạng thái:
              </span>
              {(['active', 'low', 'all', 'archived'] as const).map((st) => (
                <button
                  key={st}
                  onClick={() => setStatusFilter(st)}
                  className={`text-xs px-2.5 py-1 rounded-lg font-semibold transition-colors ${
                    statusFilter === st
                      ? 'bg-[#0B5AA7] text-white'
                      : 'bg-white text-slate-600 border border-[#D9E2EC] hover:bg-slate-50'
                  }`}
                >
                  {st === 'active' && 'Đang theo dõi'}
                  {st === 'low' && 'Cảnh báo thiếu tồn'}
                  {st === 'all' && 'Tất cả'}
                  {st === 'archived' && 'Đã lưu trữ'}
                </button>
              ))}
            </div>
          )}

          {activeTab === 'ledger' && (
            <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-[#D9E2EC]">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="font-bold text-[#64748B]">Loại phát sinh:</span>
                <select
                  value={moveTypeFilter}
                  onChange={(e) => setMoveTypeFilter(e.target.value)}
                  className="bg-white border border-[#D9E2EC] rounded-lg px-2.5 py-1 text-xs focus:outline-none"
                >
                  <option value="all">Tất cả loại</option>
                  <option value="in">Nhập kho (+)</option>
                  <option value="out">Xuất kho (-)</option>
                  <option value="adjustment">Điều chỉnh kho</option>
                  <option value="opening">Số dư đầu kỳ</option>
                </select>
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="font-bold text-[#64748B]">Vật liệu:</span>
                <select
                  value={materialFilter}
                  onChange={(e) => setMaterialFilter(e.target.value)}
                  className="bg-white border border-[#D9E2EC] rounded-lg px-2.5 py-1 text-xs focus:outline-none max-w-[180px]"
                >
                  <option value="all">Tất cả vật tư</option>
                  {inventoryItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: SUMMARY TABLE (TỔNG HỢP NHẬP - XUẤT - TỒN) */}
      {activeTab === 'summary' && (
        <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#F4F7FA] border-b border-[#D9E2EC] text-[#64748B] text-[11px] uppercase font-bold tracking-wider">
                  <th className="px-4 py-3.5 min-w-[180px]">Vật tư / Nguyên liệu</th>
                  <th className="px-3 py-3.5 whitespace-nowrap">ĐVT</th>
                  <th className="px-3 py-3.5 whitespace-nowrap text-right">Tồn đầu kỳ</th>
                  <th className="px-3 py-3.5 whitespace-nowrap text-right text-[#16875B]">Nhập trong kỳ</th>
                  <th className="px-3 py-3.5 whitespace-nowrap text-right text-[#C0392B]">Xuất trong kỳ</th>
                  <th className="px-3 py-3.5 whitespace-nowrap text-right text-[#D97706]">Điều chỉnh</th>
                  <th className="px-4 py-3.5 whitespace-nowrap text-right font-black text-slate-900 bg-slate-50/70">
                    Tồn cuối kỳ
                  </th>
                  <th className="px-3 py-3.5 whitespace-nowrap text-right">Định mức TT</th>
                  <th className="px-4 py-3.5 min-w-[140px] text-center">Trạng thái</th>
                  <th className="px-4 py-3.5 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9E2EC]">
                {filteredSummary.map((s) => (
                  <tr key={s.materialId} className={`hover:bg-[#F4F7FA]/70 transition-colors ${s.isArchived ? 'opacity-60 bg-slate-50' : ''}`}>
                    <td className="px-4 py-3.5 font-bold text-slate-900">
                      <div>{s.materialName}</div>
                      {s.isArchived && <span className="text-[10px] text-slate-400 font-normal">(Đã lưu trữ)</span>}
                    </td>
                    <td className="px-3 py-3.5 text-slate-600 whitespace-nowrap">{s.unit}</td>
                    <td className="px-3 py-3.5 text-right font-medium text-slate-700 whitespace-nowrap">
                      {s.openingStock.toLocaleString('vi-VN')}
                    </td>
                    <td className="px-3 py-3.5 text-right font-bold text-[#16875B] whitespace-nowrap">
                      {s.incomingQty > 0 ? `+${s.incomingQty.toLocaleString('vi-VN')}` : '0'}
                    </td>
                    <td className="px-3 py-3.5 text-right font-bold text-[#C0392B] whitespace-nowrap">
                      {s.outgoingQty > 0 ? `-${s.outgoingQty.toLocaleString('vi-VN')}` : '0'}
                    </td>
                    <td className="px-3 py-3.5 text-right font-semibold text-[#D97706] whitespace-nowrap">
                      {s.adjustmentQty !== 0 ? (s.adjustmentQty > 0 ? `+${s.adjustmentQty}` : s.adjustmentQty) : '0'}
                    </td>
                    <td className="px-4 py-3.5 text-right font-black text-sm whitespace-nowrap bg-slate-50/70">
                      <span className={s.endingStock < 0 ? 'text-[#C0392B]' : 'text-slate-900'}>
                        {s.endingStock.toLocaleString('vi-VN')}
                      </span>
                    </td>
                    <td className="px-3 py-3.5 text-right text-slate-500 whitespace-nowrap">
                      {s.minimumQuantity}
                    </td>
                    <td className="px-4 py-3.5 text-center whitespace-nowrap">
                      {s.isArchived ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                          Đã lưu trữ
                        </span>
                      ) : s.isNegative ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-red-100 text-[#C0392B] border border-red-200 animate-pulse">
                          Âm kho
                        </span>
                      ) : s.isLowStock ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-[#D97706] border border-amber-200">
                          Cảnh báo thiếu
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-50 text-[#16875B] border border-green-200">
                          Đủ tồn kho
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => {
                            setManualMove({
                              materialId: s.materialId,
                              type: 'in',
                              date: new Date().toISOString().slice(0, 10),
                              quantity: 1,
                              note: '',
                            });
                            setShowMoveModal(true);
                          }}
                          className="p-1 text-[#16875B] hover:bg-green-50 rounded-lg"
                          title="Tạo phiếu kho cho vật liệu này"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                        {s.item && (
                          <button
                            onClick={() => {
                              setEditingItem({
                                id: s.item?.id,
                                name: s.item?.name || '',
                                unit: s.item?.unit || '',
                                openingQuantity: s.item?.openingQuantity || 0,
                                minimumQuantity: s.item?.minimumQuantity || 0,
                                isArchived: s.item?.isArchived,
                              });
                              setShowItemModal(true);
                            }}
                            className="p-1 text-[#0B5AA7] hover:bg-blue-50 rounded-lg"
                            title="Sửa thông tin"
                          >
                            <Edit2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}

                {filteredSummary.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-6 py-12 text-center text-[#64748B]">
                      Chưa có dữ liệu vật tư nào phù hợp với bộ lọc.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: LEDGER TABLE (SỔ CHI TIẾT PHÁT SINH) */}
      {activeTab === 'ledger' && (
        <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#F4F7FA] border-b border-[#D9E2EC] text-[#64748B] text-[11px] uppercase font-bold tracking-wider">
                  <th className="px-4 py-3.5 whitespace-nowrap">Ngày phát sinh</th>
                  <th className="px-4 py-3.5 whitespace-nowrap">Loại biến động</th>
                  <th className="px-4 py-3.5 min-w-[180px]">Vật tư / Nguyên liệu</th>
                  <th className="px-3 py-3.5 whitespace-nowrap">Đơn vị</th>
                  <th className="px-4 py-3.5 whitespace-nowrap text-right">Số lượng</th>
                  <th className="px-4 py-3.5 min-w-[160px]">Combo / SP</th>
                  <th className="px-4 py-3.5 min-w-[200px]">Diễn giải / Ghi chú</th>
                  <th className="px-3 py-3.5 text-right whitespace-nowrap">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9E2EC]">
                {filteredMoves.map((m) => {
                  const isOut = m.type === 'out';
                  const isIn = m.type === 'in' || m.type === 'opening';
                  return (
                    <tr key={m.id} className="hover:bg-[#F4F7FA]/70 transition-colors">
                      <td className="px-4 py-3.5 text-slate-700 whitespace-nowrap font-medium">
                        {new Date(m.date).toLocaleDateString('vi-VN')}
                      </td>
                      <td className="px-4 py-3.5 whitespace-nowrap">
                        {m.type === 'opening' && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-blue-100 text-[#0B5AA7] border border-blue-200">
                            Số dư đầu kỳ
                          </span>
                        )}
                        {m.type === 'in' && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-green-100 text-[#16875B] border border-green-200">
                            Nhập kho
                          </span>
                        )}
                        {m.type === 'out' && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-red-100 text-[#C0392B] border border-red-200">
                            Xuất kho
                          </span>
                        )}
                        {m.type === 'adjustment' && (
                          <span className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-100 text-[#D97706] border border-amber-200">
                            Điều chỉnh
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-bold text-slate-900">{m.materialName}</td>
                      <td className="px-3 py-3.5 text-slate-600 whitespace-nowrap">{m.unit}</td>
                      <td className={`px-4 py-3.5 text-right font-black whitespace-nowrap text-sm ${isOut ? 'text-[#C0392B]' : 'text-[#16875B]'}`}>
                        {isOut ? `-${m.quantity}` : `+${m.quantity}`}
                      </td>
                      <td className="px-4 py-3.5 text-slate-700">
                        {m.comboName || <span className="text-slate-400 italic">-</span>}
                      </td>
                      <td className="px-4 py-3.5 text-slate-600 text-xs">
                        {m.note || <span className="text-slate-400 italic">Không có ghi chú</span>}
                        {m.relatedDocumentId && (
                          <span className="block text-[10px] text-[#0B5AA7] font-mono mt-0.5">
                            Mã chứng từ: {m.relatedDocumentId.slice(0, 12)}...
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3.5 text-right whitespace-nowrap">
                        {!m.relatedDocumentId && (
                          <button
                            onClick={() =>
                              setDeleteConfirmId({
                                type: 'move',
                                id: m.id,
                                name: `Phiếu ${m.type} ${m.quantity} ${m.unit} ${m.materialName}`,
                              })
                            }
                            className="p-1 text-slate-400 hover:text-red-600 rounded"
                            title="Xóa phiếu ghi tay"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {filteredMoves.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-6 py-12 text-center text-[#64748B]">
                      Chưa có biến động kho nào trong khoảng thời gian đã chọn.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: COMBO RECIPES */}
      {activeTab === 'combos' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center bg-[#F4F7FA] p-4 rounded-xl border border-[#D9E2EC]">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Danh mục định mức sản phẩm / Combo</h3>
              <p className="text-xs text-[#64748B]">
                Tự động trừ kho nguyên vật liệu tương ứng khi ghi sổ hóa đơn bán hàng.
              </p>
            </div>
            <button
              onClick={() => {
                setComboFormData({ name: '', sellingUnit: 'Suất', materials: [] });
                setShowComboForm(true);
              }}
              className="bg-[#0B5AA7] hover:bg-[#083B66] text-white px-4 py-2 rounded-xl font-bold text-xs sm:text-sm shadow-sm flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-4 h-4" />
              Tạo định mức mới
            </button>
          </div>

          {/* Create / Edit Combo Form Modal / Inline */}
          {showComboForm && (
            <div className="bg-white p-6 rounded-2xl shadow-sm border-2 border-[#0B5AA7]/30 space-y-4">
              <div className="flex justify-between items-center border-b border-[#D9E2EC] pb-3">
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Package className="w-5 h-5 text-[#0B5AA7]" />
                  {comboFormData.id ? 'Hiệu chỉnh định mức sản phẩm' : 'Thiết lập định mức Combo mới'}
                </h3>
                <button
                  onClick={() => setShowComboForm(false)}
                  className="p-1 hover:bg-slate-100 rounded-lg text-slate-400"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Tên Sản phẩm / Combo
                  </label>
                  <input
                    type="text"
                    value={comboFormData.name}
                    onChange={(e) => setComboFormData({ ...comboFormData, name: e.target.value })}
                    placeholder="VD: Bún chả đặc biệt, Cà phê sữa đá"
                    className="w-full border border-[#D9E2EC] rounded-xl px-3.5 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Đơn vị bán ra
                  </label>
                  <input
                    type="text"
                    value={comboFormData.sellingUnit}
                    onChange={(e) => setComboFormData({ ...comboFormData, sellingUnit: e.target.value })}
                    placeholder="VD: Suất, Ly, Chai, Phần"
                    className="w-full border border-[#D9E2EC] rounded-xl px-3.5 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                    Thành phần vật liệu tiêu hao (Cho 01 đơn vị bán ra)
                  </label>
                </div>

                <div className="space-y-2.5">
                  {comboFormData.materials.map((mat, i) => (
                    <div
                      key={i}
                      className="flex flex-col sm:flex-row gap-2.5 bg-slate-50 p-3 rounded-xl border border-[#D9E2EC] items-start sm:items-center"
                    >
                      <div className="flex-1 w-full">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5 sm:hidden">Vật liệu</label>
                        {inventoryItems.length > 0 ? (
                          <select
                            value={mat.materialId}
                            onChange={(e) => handleComboMaterialChange(i, 'materialId', e.target.value)}
                            className="w-full border border-[#D9E2EC] rounded-lg px-3 py-1.5 text-xs bg-white focus:outline-none focus:border-[#0B5AA7]"
                          >
                            <option value="">-- Chọn vật liệu từ danh mục --</option>
                            {inventoryItems.filter(it => !it.isArchived).map((it) => (
                              <option key={it.id} value={it.id}>
                                {it.name} ({it.unit})
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type="text"
                            placeholder="Tên vật liệu"
                            value={mat.name}
                            onChange={(e) => handleComboMaterialChange(i, 'name', e.target.value)}
                            className="w-full border border-[#D9E2EC] rounded-lg px-3 py-1.5 text-xs"
                          />
                        )}
                      </div>

                      <div className="w-full sm:w-28">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5 sm:hidden">Đơn vị</label>
                        <input
                          type="text"
                          placeholder="ĐVT"
                          value={mat.unit}
                          onChange={(e) => handleComboMaterialChange(i, 'unit', e.target.value)}
                          className="w-full border border-[#D9E2EC] rounded-lg px-3 py-1.5 text-xs bg-white"
                        />
                      </div>

                      <div className="w-full sm:w-32">
                        <label className="text-[10px] font-bold text-slate-500 block mb-0.5 sm:hidden">Định mức</label>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          placeholder="Định mức"
                          value={mat.quantityPerCombo}
                          onChange={(e) =>
                            handleComboMaterialChange(i, 'quantityPerCombo', parseFloat(e.target.value) || 0)
                          }
                          className="w-full border border-[#D9E2EC] rounded-lg px-3 py-1.5 text-xs font-bold text-[#0B5AA7] bg-white"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => handleRemoveComboMaterial(i)}
                        className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg shrink-0"
                        title="Xóa thành phần"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  <button
                    type="button"
                    onClick={handleAddMaterialToCombo}
                    className="text-xs font-bold text-[#0B5AA7] hover:text-[#083B66] flex items-center gap-1 mt-2"
                  >
                    <Plus className="w-3.5 h-3.5" /> Thêm thành phần vật liệu
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#D9E2EC]">
                <button
                  type="button"
                  onClick={() => setShowComboForm(false)}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleSaveCombo}
                  className="bg-[#16875B] text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 hover:bg-[#12704B] transition-colors shadow-sm"
                >
                  <Save className="w-4 h-4" />
                  Lưu định mức
                </button>
              </div>
            </div>
          )}

          {/* Combos Cards Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {combos.map((combo) => (
              <div
                key={combo.id}
                className="bg-white p-5 rounded-2xl shadow-sm border border-[#D9E2EC] flex flex-col justify-between"
              >
                <div>
                  <div className="flex justify-between items-start mb-3">
                    <div>
                      <h4 className="text-base font-black text-slate-900">{combo.name}</h4>
                      <p className="text-xs text-[#64748B]">Đơn vị bán: <strong>{combo.sellingUnit}</strong></p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => {
                          setComboFormData(combo);
                          setShowComboForm(true);
                        }}
                        className="p-1.5 text-slate-500 hover:text-[#0B5AA7] hover:bg-blue-50 rounded-lg"
                        title="Chỉnh sửa định mức"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() =>
                          setDeleteConfirmId({
                            type: 'combo',
                            id: combo.id,
                            name: combo.name,
                          })
                        }
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg"
                        title="Xóa định mức này"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <div className="bg-[#F4F7FA] p-3 rounded-xl border border-slate-100 space-y-1.5">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Thành phần định mức (cho 1 {combo.sellingUnit}):
                    </p>
                    <ul className="divide-y divide-slate-200/60 text-xs">
                      {combo.materials.map((m, idx) => (
                        <li key={idx} className="py-1 flex justify-between items-center text-slate-700">
                          <span>{m.name}</span>
                          <span className="font-bold text-slate-900">
                            {m.quantityPerCombo} {m.unit}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ))}

            {combos.length === 0 && !showComboForm && (
              <div className="col-span-full text-center py-12 text-[#64748B] bg-white rounded-2xl border border-[#D9E2EC]">
                Chưa có Combo hoặc Định mức nào được thiết lập. Hãy bấm nút <strong>Tạo định mức mới</strong> ở trên.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: INVENTORY ITEMS MASTER CATALOG */}
      {activeTab === 'items' && (
        <div className="bg-white rounded-2xl shadow-sm border border-[#D9E2EC] overflow-hidden space-y-4 p-6">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">Danh mục Vật tư, Nguyên vật liệu</h3>
              <p className="text-xs text-[#64748B]">
                Khai báo các mặt hàng nguyên phụ liệu, số dư ban đầu và định mức an toàn tối thiểu.
              </p>
            </div>
            <button
              onClick={() => {
                setEditingItem({
                  name: '',
                  unit: 'kg',
                  openingQuantity: 0,
                  minimumQuantity: 5,
                });
                setShowItemModal(true);
              }}
              className="bg-[#0B5AA7] hover:bg-[#083B66] text-white px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Thêm vật liệu
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-[#F4F7FA] border-b border-[#D9E2EC] text-[#64748B] text-[11px] uppercase font-bold">
                  <th className="px-4 py-3">Tên vật tư</th>
                  <th className="px-3 py-3">ĐVT</th>
                  <th className="px-4 py-3 text-right">Tồn đầu kỳ khởi tạo</th>
                  <th className="px-4 py-3 text-right">Tồn tối thiểu (Cảnh báo)</th>
                  <th className="px-4 py-3 text-center">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#D9E2EC]">
                {inventoryItems.map((item) => (
                  <tr key={item.id} className={`hover:bg-[#F4F7FA]/60 ${item.isArchived ? 'opacity-60 bg-slate-50' : ''}`}>
                    <td className="px-4 py-3 font-bold text-slate-900">{item.name}</td>
                    <td className="px-3 py-3 text-slate-600">{item.unit}</td>
                    <td className="px-4 py-3 text-right font-medium text-slate-700">
                      {item.openingQuantity.toLocaleString('vi-VN')}
                    </td>
                    <td className="px-4 py-3 text-right text-slate-700">
                      {item.minimumQuantity.toLocaleString('vi-VN')}
                    </td>
                    <td className="px-4 py-3 text-center">
                      {item.isArchived ? (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600">
                          Đã lưu trữ
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-green-50 text-[#16875B]">
                          Đang hoạt động
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => {
                            setEditingItem({
                              id: item.id,
                              name: item.name,
                              unit: item.unit,
                              openingQuantity: item.openingQuantity,
                              minimumQuantity: item.minimumQuantity,
                              isArchived: item.isArchived,
                            });
                            setShowItemModal(true);
                          }}
                          className="p-1 text-[#0B5AA7] hover:bg-blue-50 rounded"
                          title="Sửa vật liệu"
                        >
                          <Edit2 className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => archiveInventoryItem(item.id, !item.isArchived)}
                          className="p-1 text-slate-400 hover:text-amber-600 rounded"
                          title={item.isArchived ? 'Bỏ lưu trữ (Kích hoạt lại)' : 'Lưu trữ vật liệu'}
                        >
                          {item.isArchived ? <RotateCcw className="w-4 h-4" /> : <Archive className="w-4 h-4" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}

                {inventoryItems.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-[#64748B]">
                      Chưa có danh mục vật tư nào. Hãy thêm các mặt hàng vật liệu bạn thường xuyên sử dụng.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* MODAL 1: THÊM / SỬA VẬT LIỆU */}
      {showItemModal && editingItem && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-[#D9E2EC] space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-[#D9E2EC] pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <Package className="w-5 h-5 text-[#0B5AA7]" />
                {editingItem.id ? 'Hiệu chỉnh vật liệu' : 'Khai báo vật tư / nguyên liệu mới'}
              </h3>
              <button onClick={() => setShowItemModal(false)} className="p-1 text-slate-400 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Tên vật tư / nguyên liệu
                </label>
                <input
                  type="text"
                  placeholder="VD: Thịt lợn, Gạo tấm, Hạt sen, Cà phê hạt"
                  value={editingItem.name}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  className="w-full border border-[#D9E2EC] rounded-xl px-3.5 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Đơn vị tính (ĐVT)
                  </label>
                  <input
                    type="text"
                    placeholder="VD: kg, lít, gói, quả"
                    value={editingItem.unit}
                    onChange={(e) => setEditingItem({ ...editingItem, unit: e.target.value })}
                    className="w-full border border-[#D9E2EC] rounded-xl px-3.5 py-2 text-sm focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Định mức tối thiểu
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={editingItem.minimumQuantity}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, minimumQuantity: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full border border-[#D9E2EC] rounded-xl px-3.5 py-2 text-sm font-bold text-[#D97706] focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Số lượng tồn đầu kỳ (Khai báo ban đầu)
                </label>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={editingItem.openingQuantity}
                  onChange={(e) =>
                    setEditingItem({ ...editingItem, openingQuantity: parseFloat(e.target.value) || 0 })
                  }
                  className="w-full border border-[#D9E2EC] rounded-xl px-3.5 py-2 text-sm font-bold text-[#0B5AA7] focus:border-[#0B5AA7] focus:outline-none"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Số lượng tồn thực tế có sẵn trong kho trước khi bắt đầu ghi sổ.
                </p>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#D9E2EC]">
              <button
                type="button"
                onClick={() => setShowItemModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveItem}
                className="bg-[#0B5AA7] hover:bg-[#083B66] text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <Save className="w-4 h-4" />
                Lưu vật liệu
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: GHI NHẬN BIẾN ĐỘNG KHO THỦ CÔNG */}
      {showMoveModal && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-[#D9E2EC] space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex justify-between items-center border-b border-[#D9E2EC] pb-3">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <SlidersHorizontal className="w-5 h-5 text-[#16875B]" />
                Thêm phiếu chuyển động kho thủ công
              </h3>
              <button onClick={() => setShowMoveModal(false)} className="p-1 text-slate-400 hover:bg-slate-100 rounded-lg">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Loại phát sinh
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { id: 'in', label: 'Nhập kho (+)', color: 'text-[#16875B]' },
                    { id: 'out', label: 'Xuất kho (-)', color: 'text-[#C0392B]' },
                    { id: 'adjustment', label: 'Điều chỉnh kho', color: 'text-[#D97706]' },
                    { id: 'opening', label: 'Số dư đầu kỳ', color: 'text-[#0B5AA7]' },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setManualMove({ ...manualMove, type: t.id as any })}
                      className={`p-2.5 rounded-xl border text-xs font-bold transition-all text-center ${
                        manualMove.type === t.id
                          ? 'border-[#0B5AA7] bg-blue-50/70 text-[#0B5AA7] shadow-sm'
                          : 'border-[#D9E2EC] bg-white text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      <span className={t.color}>{t.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Vật tư / Nguyên liệu
                </label>
                <select
                  value={manualMove.materialId}
                  onChange={(e) => setManualMove({ ...manualMove, materialId: e.target.value })}
                  className="w-full border border-[#D9E2EC] rounded-xl px-3.5 py-2 text-sm bg-white focus:border-[#0B5AA7] focus:outline-none"
                >
                  <option value="">-- Chọn vật liệu --</option>
                  {inventoryItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name} ({it.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Ngày ghi sổ
                  </label>
                  <input
                    type="date"
                    value={manualMove.date}
                    onChange={(e) => setManualMove({ ...manualMove, date: e.target.value })}
                    className="w-full border border-[#D9E2EC] rounded-xl px-3 py-2 text-xs focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                    Số lượng
                  </label>
                  <input
                    type="number"
                    min="0.001"
                    step="any"
                    value={manualMove.quantity}
                    onChange={(e) =>
                      setManualMove({ ...manualMove, quantity: parseFloat(e.target.value) || 0 })
                    }
                    className="w-full border border-[#D9E2EC] rounded-xl px-3 py-2 text-sm font-bold text-[#0B5AA7] focus:border-[#0B5AA7] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1">
                  Diễn giải / Ghi chú
                </label>
                <input
                  type="text"
                  placeholder="VD: Kiểm kê cuối tháng, Xuất hủy hàng hỏng, Nhập mua thêm..."
                  value={manualMove.note}
                  onChange={(e) => setManualMove({ ...manualMove, note: e.target.value })}
                  className="w-full border border-[#D9E2EC] rounded-xl px-3.5 py-2 text-xs focus:border-[#0B5AA7] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-[#D9E2EC]">
              <button
                type="button"
                onClick={() => setShowMoveModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={handleSaveManualMove}
                className="bg-[#16875B] hover:bg-[#12704B] text-white px-5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                Ghi nhận vào sổ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* DELETE CONFIRMATION MODAL */}
      {deleteConfirmId && (
        <div className="fixed inset-0 bg-black/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-red-200 space-y-4 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 text-red-600">
              <AlertTriangle className="w-6 h-6" />
              <h3 className="text-base font-bold text-slate-900">Xác nhận xóa / lưu trữ</h3>
            </div>
            <p className="text-xs text-slate-600">
              Bạn có chắc chắn muốn xóa/lưu trữ: <strong>{deleteConfirmId.name}</strong>? Lịch sử chứng từ kế toán đã ghi sổ vẫn sẽ được bảo toàn nguyên vẹn.
            </p>
            <div className="flex justify-end gap-2 pt-2 border-t border-[#D9E2EC]">
              <button
                type="button"
                onClick={() => setDeleteConfirmId(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleExecuteDelete}
                className="bg-[#C0392B] hover:bg-red-800 text-white px-4 py-2 rounded-xl text-xs font-bold transition-colors"
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
