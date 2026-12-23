import React, { useState } from 'react';
import { InventoryItem, InventoryMove, ComboRecipe } from '../../types';
import { 
  Package, 
  Layers, 
  History, 
  Plus, 
  Trash2, 
  AlertTriangle, 
  CheckCircle2, 
  ArrowDownRight, 
  ArrowUpRight, 
  SlidersHorizontal,
  Box,
  Calculator,
  Save,
  RotateCcw
} from 'lucide-react';
import { dataService } from '../../services/dataService';

interface InventoryTabProps {
  inventoryItems: InventoryItem[];
  moves: InventoryMove[];
  combos: ComboRecipe[];
  onItemsChange: (items: InventoryItem[]) => void;
  onMovesChange: (moves: InventoryMove[]) => void;
  onCombosChange: (combos: ComboRecipe[]) => void;
  onShowToast: (type: 'success' | 'warning' | 'info', title: string, message: string) => void;
}

export const InventoryTab: React.FC<InventoryTabProps> = ({
  inventoryItems,
  moves,
  combos,
  onItemsChange,
  onMovesChange,
  onCombosChange,
  onShowToast,
}) => {
  const [activeSubTab, setActiveSubTab] = useState<'items' | 'combos' | 'history'>('items');

  // Item Form Modal
  const [showItemModal, setShowItemModal] = useState(false);
  const [itemForm, setItemForm] = useState<Partial<InventoryItem>>({
    name: '',
    unit: 'Cái',
    openingQuantity: 0,
    minimumQuantity: 10,
  });

  // Combo Form Modal
  const [showComboModal, setShowComboModal] = useState(false);
  const [comboForm, setComboForm] = useState<Partial<ComboRecipe>>({
    name: '',
    sellingUnit: 'Hộp',
    materials: [],
  });
  const [newMatId, setNewMatId] = useState('');
  const [newMatQty, setNewMatQty] = useState(1);

  // Manual Stock Move Modal
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [moveForm, setMoveForm] = useState<{
    materialId: string;
    type: 'in' | 'out' | 'adjustment';
    quantity: number;
    note: string;
  }>({
    materialId: '',
    type: 'in',
    quantity: 1,
    note: '',
  });

  // Combo Simulator
  const [simComboId, setSimComboId] = useState('');
  const [simQuantity, setSimQuantity] = useState(10);

  // Handle Save Item
  const handleSaveItem = async () => {
    if (!itemForm.name?.trim()) {
      onShowToast('warning', 'Thiếu thông tin', 'Vui lòng nhập tên vật tư / hàng hóa.');
      return;
    }
    const item: InventoryItem = {
      id: itemForm.id || `inv_${Date.now()}`,
      name: itemForm.name.trim(),
      unit: itemForm.unit || 'Cái',
      openingQuantity: Number(itemForm.openingQuantity) || 0,
      minimumQuantity: Number(itemForm.minimumQuantity) || 0,
    };
    try {
      const saved = await dataService.saveInventoryItem(item);
      const updated = inventoryItems.some((i) => i.id === saved.id)
        ? inventoryItems.map((i) => (i.id === saved.id ? saved : i))
        : [...inventoryItems, saved];
      onItemsChange(updated);
      setShowItemModal(false);
      onShowToast('success', 'Thành công', `Đã lưu vật tư: ${saved.name}`);
    } catch (e: any) {
      onShowToast('warning', 'Lỗi', e.message);
    }
  };

  // Handle Delete Item
  const handleDeleteItem = async (id: string, name: string) => {
    if (window.confirm(`Bạn có chắc muốn xóa vật tư "${name}"?`)) {
      await dataService.deleteInventoryItem(id);
      onItemsChange(inventoryItems.filter((i) => i.id !== id));
      onShowToast('info', 'Đã xóa', `Đã xóa vật tư "${name}".`);
    }
  };

  // Handle Save Combo
  const handleSaveCombo = async () => {
    if (!comboForm.name?.trim()) {
      onShowToast('warning', 'Thiếu thông tin', 'Vui lòng nhập tên gói combo / sản phẩm đóng gói.');
      return;
    }
    if (!comboForm.materials || comboForm.materials.length === 0) {
      onShowToast('warning', 'Thiếu định mức', 'Vui lòng thêm ít nhất một nguyên vật liệu vào định mức.');
      return;
    }
    const combo: ComboRecipe = {
      id: comboForm.id || `combo_${Date.now()}`,
      name: comboForm.name.trim(),
      sellingUnit: comboForm.sellingUnit || 'Hộp',
      materials: comboForm.materials,
    };
    try {
      const saved = await dataService.saveCombo(combo);
      const updated = combos.some((c) => c.id === saved.id)
        ? combos.map((c) => (c.id === saved.id ? saved : c))
        : [...combos, saved];
      onCombosChange(updated);
      setShowComboModal(false);
      onShowToast('success', 'Thành công', `Đã lưu định mức: ${saved.name}`);
    } catch (e: any) {
      onShowToast('warning', 'Lỗi', e.message);
    }
  };

  // Handle Delete Combo
  const handleDeleteCombo = async (id: string, name: string) => {
    if (window.confirm(`Bạn có chắc muốn xóa công thức combo "${name}"?`)) {
      await dataService.deleteCombo(id);
      onCombosChange(combos.filter((c) => c.id !== id));
      onShowToast('info', 'Đã xóa', `Đã xóa công thức combo "${name}".`);
    }
  };

  // Handle Manual Stock Move
  const handleSaveMove = async () => {
    if (!moveForm.materialId) {
      onShowToast('warning', 'Chưa chọn vật tư', 'Vui lòng chọn vật tư cần ghi nhận biến động kho.');
      return;
    }
    const targetItem = inventoryItems.find((i) => i.id === moveForm.materialId);
    if (!targetItem) return;

    const move: InventoryMove = {
      id: `move_${Date.now()}`,
      date: new Date().toISOString().split('T')[0],
      type: moveForm.type,
      materialId: targetItem.id,
      materialName: targetItem.name,
      unit: targetItem.unit,
      quantity: Number(moveForm.quantity) || 1,
      note: moveForm.note.trim() || 'Điều chỉnh thủ công',
    };

    try {
      const saved = await dataService.addInventoryMove(move);
      onMovesChange([saved, ...moves]);
      setShowMoveModal(false);
      onShowToast('success', 'Đã ghi nhận kho', `Đã cập nhật kho cho vật tư ${targetItem.name}.`);
    } catch (e: any) {
      onShowToast('warning', 'Lỗi', e.message);
    }
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header & Sub-Tabs */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Package className="w-5 h-5 text-[#0B5AA7]" />
            <h2 className="text-xl font-bold text-slate-900">Quản Lý Kho & Định Mức Combo</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Theo dõi nhập, xuất, tồn. Bán combo thì nguyên liệu tự trừ theo định mức.
          </p>
        </div>

        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
          <button
            onClick={() => setActiveSubTab('items')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'items'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Vật tư & Hàng hóa ({inventoryItems.length})
          </button>
          <button
            onClick={() => setActiveSubTab('combos')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'combos'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Định mức Combo ({combos.length})
          </button>
          <button
            onClick={() => setActiveSubTab('history')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
              activeSubTab === 'history'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Lịch sử Nhập/Xuất ({moves.length})
          </button>
        </div>
      </div>

      {/* SUB-TAB 1: INVENTORY ITEMS */}
      {activeSubTab === 'items' && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <span className="text-xs text-slate-500">
              Công thức tính tồn kho: Tồn hiện tại = Tồn đầu kỳ + Tổng Nhập - Tổng Xuất + Điều chỉnh
            </span>
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setMoveForm({
                    materialId: inventoryItems[0]?.id || '',
                    type: 'in',
                    quantity: 1,
                    note: '',
                  });
                  setShowMoveModal(true);
                }}
                className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                Ghi biến động kho
              </button>
              <button
                onClick={() => {
                  setItemForm({ name: '', unit: 'Kg', openingQuantity: 0, minimumQuantity: 10 });
                  setShowItemModal(true);
                }}
                className="px-4 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" />
                Thêm vật tư mới
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {inventoryItems.map((item) => {
              const stock = dataService.calculateCurrentStock(item, moves);
              const isLow = stock.currentStock <= item.minimumQuantity;

              return (
                <div
                  key={item.id}
                  className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3 relative hover:shadow-sm transition-all"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm leading-snug">{item.name}</h4>
                      <p className="text-xs text-slate-500 mt-0.5">Đơn vị: {item.unit}</p>
                    </div>
                    <button
                      onClick={() => handleDeleteItem(item.id, item.name)}
                      className="text-slate-300 hover:text-red-600 transition-colors p-1 cursor-pointer"
                      title="Xóa vật tư"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-xl space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tồn đầu kỳ:</span>
                      <span className="font-semibold text-slate-700">{item.openingQuantity} {item.unit}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tổng nhập:</span>
                      <span className="font-semibold text-teal-700">+{stock.inTotal} {item.unit}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tổng xuất:</span>
                      <span className="font-semibold text-amber-700">-{stock.outTotal} {item.unit}</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-1 border-t border-slate-100">
                    <div>
                      <span className="text-[11px] text-slate-400 block">Tồn kho hiện tại</span>
                      <span className={`text-lg font-bold ${isLow ? 'text-red-600' : 'text-slate-900'}`}>
                        {stock.currentStock} {item.unit}
                      </span>
                    </div>
                    {isLow ? (
                      <span className="px-2 py-0.5 bg-red-100 text-red-700 rounded-md text-[10px] font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" /> Cảnh báo sắp hết
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded-md text-[10px] font-bold">
                        Đủ định mức
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SUB-TAB 2: COMBOS */}
      {activeSubTab === 'combos' && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <span className="text-xs text-slate-500">
              Định mức tiêu hao nguyên vật liệu cho từng sản phẩm bán ra hoặc gói quà tặng
            </span>
            <button
              onClick={() => {
                setComboForm({ name: '', sellingUnit: 'Hộp', materials: [] });
                setNewMatId(inventoryItems[0]?.id || '');
                setNewMatQty(1);
                setShowComboModal(true);
              }}
              className="px-4 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-sm transition-all cursor-pointer flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Thêm công thức Combo mới
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {combos.map((combo) => (
              <div
                key={combo.id}
                className="bg-white rounded-2xl p-5 border border-slate-200 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <Box className="w-4 h-4 text-[#0F8B8D]" />
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm">{combo.name}</h4>
                      <p className="text-[11px] text-slate-500">Đơn vị bán: {combo.sellingUnit}</p>
                    </div>
                  </div>
                  <button
                    onClick={() => handleDeleteCombo(combo.id, combo.name)}
                    className="text-slate-300 hover:text-red-600 transition-colors p-1 cursor-pointer"
                    title="Xóa công thức"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="space-y-1.5">
                  <span className="text-xs font-semibold text-slate-700 block">Định mức tiêu hao 1 {combo.sellingUnit}:</span>
                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl overflow-hidden bg-slate-50/50 text-xs">
                    {combo.materials.map((m, idx) => (
                      <div key={idx} className="p-2.5 flex justify-between items-center">
                        <span className="text-slate-700 font-medium">{m.name}</span>
                        <span className="font-bold text-slate-900 bg-white px-2 py-0.5 rounded border border-slate-200 text-[11px]">
                          {m.quantityPerCombo} {m.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Combo Production Calculator */}
          {combos.length > 0 && (
            <div className="bg-blue-50/50 border border-blue-200 rounded-2xl p-5 space-y-4">
              <div className="flex items-center gap-2">
                <Calculator className="w-4 h-4 text-[#0B5AA7]" />
                <h4 className="text-sm font-bold text-slate-900">Mô phỏng tiêu hao vật liệu khi xuất bán Combo</h4>
              </div>
              <div className="flex flex-col sm:flex-row gap-3">
                <select
                  value={simComboId || combos[0]?.id}
                  onChange={(e) => setSimComboId(e.target.value)}
                  className="flex-1 p-2.5 rounded-xl border border-slate-300 text-xs bg-white focus:outline-none"
                >
                  {combos.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-600 whitespace-nowrap">Số lượng bán:</span>
                  <input
                    type="number"
                    min="1"
                    value={simQuantity}
                    onChange={(e) => setSimQuantity(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-24 p-2 rounded-xl border border-slate-300 text-xs font-bold text-center bg-white"
                  />
                </div>
              </div>

              {/* Simulation Result */}
              {(() => {
                const target = combos.find((c) => c.id === (simComboId || combos[0]?.id));
                if (!target) return null;
                return (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
                    {target.materials.map((m, idx) => {
                      const totalNeeded = m.quantityPerCombo * simQuantity;
                      return (
                        <div key={idx} className="p-2.5 bg-white rounded-xl border border-blue-100 shadow-xs text-xs">
                          <p className="text-slate-500 text-[11px] truncate">{m.name}</p>
                          <p className="font-bold text-[#0B5AA7] text-sm mt-0.5">
                            {totalNeeded} {m.unit}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {/* SUB-TAB 3: MOVES HISTORY */}
      {activeSubTab === 'history' && (
        <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <History className="w-4 h-4 text-[#0B5AA7]" />
            Nhật ký biến động kho
          </h3>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs whitespace-nowrap">
              <thead className="bg-slate-50 text-slate-700 font-bold border-b border-slate-200 uppercase">
                <tr>
                  <th className="p-3">Ngày</th>
                  <th className="p-3 text-center">Loại biến động</th>
                  <th className="p-3">Tên vật liệu</th>
                  <th className="p-3 text-right">Số lượng</th>
                  <th className="p-3">Chứng từ liên quan</th>
                  <th className="p-3">Ghi chú</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {moves.length > 0 ? (
                  moves.map((move) => {
                    const isIn = move.type === 'in';
                    const isOut = move.type === 'out';
                    return (
                      <tr key={move.id} className="hover:bg-slate-50">
                        <td className="p-3 font-medium text-slate-900">{move.date}</td>
                        <td className="p-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              isIn
                                ? 'bg-teal-100 text-teal-800'
                                : isOut
                                ? 'bg-amber-100 text-amber-800'
                                : 'bg-slate-100 text-slate-800'
                            }`}
                          >
                            {isIn ? 'Nhập kho' : isOut ? 'Xuất kho' : 'Điều chỉnh'}
                          </span>
                        </td>
                        <td className="p-3 font-semibold text-slate-800">{move.materialName}</td>
                        <td
                          className={`p-3 text-right font-bold ${
                            isIn ? 'text-teal-700' : isOut ? 'text-amber-700' : 'text-slate-800'
                          }`}
                        >
                          {isIn ? '+' : isOut ? '-' : ''}
                          {move.quantity} {move.unit}
                        </td>
                        <td className="p-3 text-slate-600 font-mono text-[11px]">
                          {move.relatedDocumentId || '-'}
                        </td>
                        <td className="p-3 text-slate-500 max-w-[200px] truncate">{move.note || '-'}</td>
                      </tr>
                    );
                  })
                ) : (
                  <tr>
                    <td colSpan={6} className="p-8 text-center text-slate-400">
                      Chưa có biến động kho nào được ghi nhận.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ITEM MODAL */}
      {showItemModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <h3 className="font-bold text-slate-900 text-base">Thêm vật tư / hàng hóa mới</h3>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label htmlFor="stock-field-1" className="font-bold text-slate-700">Tên vật tư <span className="text-red-500">*</span></label>
                <input id="stock-field-1"
                  type="text"
                  placeholder="Ví dụ: Chè búp Tân Cương, Hộp thiếc..."
                  value={itemForm.name || ''}
                  onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="stock-field-2" className="font-bold text-slate-700">Đơn vị tính</label>
                  <input id="stock-field-2"
                    type="text"
                    placeholder="Kg, Hộp, Túi..."
                    value={itemForm.unit || ''}
                    onChange={(e) => setItemForm({ ...itemForm, unit: e.target.value })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="stock-field-3" className="font-bold text-slate-700">Tồn kho đầu kỳ</label>
                  <input id="stock-field-3"
                    type="number"
                    min="0"
                    value={itemForm.openingQuantity || ''}
                    onChange={(e) => setItemForm({ ...itemForm, openingQuantity: Number(e.target.value) })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none font-bold"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor="stock-field-4" className="font-bold text-slate-700">Mức tồn tối thiểu (Cảnh báo)</label>
                <input id="stock-field-4"
                  type="number"
                  min="0"
                  value={itemForm.minimumQuantity || ''}
                  onChange={(e) => setItemForm({ ...itemForm, minimumQuantity: Number(e.target.value) })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowItemModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Hủy
              </button>
              <button
                onClick={handleSaveItem}
                className="px-5 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-sm"
              >
                Lưu vật tư
              </button>
            </div>
          </div>
        </div>
      )}

      {/* COMBO MODAL */}
      {showComboModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl p-6 max-w-lg w-full shadow-2xl border border-slate-200 space-y-4">
            <h3 className="font-bold text-slate-900 text-base">Thêm công thức định mức Combo</h3>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label htmlFor="stock-field-5" className="font-bold text-slate-700">Tên Combo sản phẩm <span className="text-red-500">*</span></label>
                <input id="stock-field-5"
                  type="text"
                  placeholder="Ví dụ: Set Quà Trà Sen Thượng Hạng"
                  value={comboForm.name || ''}
                  onChange={(e) => setComboForm({ ...comboForm, name: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="stock-field-6" className="font-bold text-slate-700">Đơn vị bán</label>
                <input id="stock-field-6"
                  type="text"
                  placeholder="Hộp, Set, Bộ..."
                  value={comboForm.sellingUnit || ''}
                  onChange={(e) => setComboForm({ ...comboForm, sellingUnit: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none"
                />
              </div>

              {/* Add Ingredient to Combo */}
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                <label htmlFor="stock-field-7" className="font-bold text-slate-700">Thêm vật tư thành phần:</label>
                <div className="flex gap-2">
                  <select id="stock-field-7"
                    value={newMatId}
                    onChange={(e) => setNewMatId(e.target.value)}
                    className="flex-1 p-2 rounded-lg border border-slate-300 bg-white"
                  >
                    {inventoryItems.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name} ({i.unit})
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.1"
                    min="0.01"
                    value={newMatQty}
                    onChange={(e) => setNewMatQty(parseFloat(e.target.value) || 1)}
                    className="w-20 p-2 rounded-lg border border-slate-300 bg-white text-center font-bold"
                  />
                  <button
                    onClick={() => {
                      const item = inventoryItems.find((i) => i.id === newMatId);
                      if (!item) return;
                      const existing = comboForm.materials || [];
                      setComboForm({
                        ...comboForm,
                        materials: [
                          ...existing.filter((m) => m.materialId !== item.id),
                          {
                            materialId: item.id,
                            name: item.name,
                            unit: item.unit,
                            quantityPerCombo: newMatQty,
                          },
                        ],
                      });
                    }}
                    className="px-3 py-2 bg-[#0B5AA7] text-white font-bold rounded-lg cursor-pointer"
                  >
                    Thêm
                  </button>
                </div>
              </div>

              {/* Current Materials in Combo */}
              <div className="space-y-1">
                <label className="font-bold text-slate-700">Danh sách thành phần đã thêm:</label>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl max-h-36 overflow-y-auto">
                  {comboForm.materials && comboForm.materials.length > 0 ? (
                    comboForm.materials.map((m, idx) => (
                      <div key={idx} className="p-2 flex items-center justify-between">
                        <span>{m.name} ({m.quantityPerCombo} {m.unit})</span>
                        <button
                          onClick={() => {
                            setComboForm({
                              ...comboForm,
                              materials: comboForm.materials?.filter((_, i) => i !== idx),
                            });
                          }}
                          className="text-red-500 hover:text-red-700 cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    ))
                  ) : (
                    <div className="p-4 text-center text-slate-400">Chưa có thành phần nào</div>
                  )}
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowComboModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Hủy
              </button>
              <button
                onClick={handleSaveCombo}
                className="px-5 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-sm"
              >
                Lưu công thức Combo
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MOVE MODAL */}
      {showMoveModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-fadeIn">
          <div className="bg-white rounded-2xl p-6 max-w-md w-full shadow-2xl border border-slate-200 space-y-4">
            <h3 className="font-bold text-slate-900 text-base">Ghi nhận biến động kho thủ công</h3>
            <div className="space-y-3 text-xs">
              <div className="space-y-1">
                <label htmlFor="stock-field-8" className="font-bold text-slate-700">Chọn vật tư</label>
                <select id="stock-field-8"
                  value={moveForm.materialId}
                  onChange={(e) => setMoveForm({ ...moveForm, materialId: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none"
                >
                  {inventoryItems.map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} ({i.unit})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor="stock-field-9" className="font-bold text-slate-700">Loại biến động</label>
                  <select id="stock-field-9"
                    value={moveForm.type}
                    onChange={(e) => setMoveForm({ ...moveForm, type: e.target.value as any })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none"
                  >
                    <option value="in">Nhập kho (+)</option>
                    <option value="out">Xuất kho (-)</option>
                    <option value="adjustment">Điều chỉnh kiểm kê (+/-)</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label htmlFor="stock-field-10" className="font-bold text-slate-700">Số lượng</label>
                  <input id="stock-field-10"
                    type="number"
                    step="0.1"
                    min="0.01"
                    value={moveForm.quantity}
                    onChange={(e) => setMoveForm({ ...moveForm, quantity: parseFloat(e.target.value) || 1 })}
                    className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none font-bold"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="stock-field-11" className="font-bold text-slate-700">Lý do / Ghi chú</label>
                <input id="stock-field-11"
                  type="text"
                  placeholder="Ví dụ: Kiểm kê cuối tháng, hao hụt tự nhiên..."
                  value={moveForm.note}
                  onChange={(e) => setMoveForm({ ...moveForm, note: e.target.value })}
                  className="w-full p-2.5 rounded-xl border border-slate-300 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setShowMoveModal(false)}
                className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Hủy
              </button>
              <button
                onClick={handleSaveMove}
                className="px-5 py-2 bg-[#0B5AA7] hover:bg-[#083B66] text-white rounded-xl text-xs font-bold shadow-sm"
              >
                Cập nhật kho
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
