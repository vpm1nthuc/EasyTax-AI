import { BookEntry, BusinessProfile, ComboRecipe, InventoryItem, InventoryMove } from '../types';

export interface WorkspaceData {
  profile: BusinessProfile | null;
  bookEntries: BookEntry[];
  inventoryItems: InventoryItem[];
  inventoryMoves: InventoryMove[];
  comboRecipes: ComboRecipe[];
}

const pad = (n: number) => String(n).padStart(2, '0');

/** Dữ liệu mẫu cho phần dùng thử: một tiệm trà không có thật, số liệu từ đầu năm đến hôm nay. */
export function buildSampleWorkspace(today: Date): WorkspaceData {
  const year = today.getFullYear();
  const todayIso = `${year}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const bookEntries: BookEntry[] = [];

  const add = (entry: Omit<BookEntry, 'status' | 'source'> & Partial<BookEntry>) => {
    if (entry.transactionDate <= todayIso) {
      bookEntries.push({ status: 'confirmed', source: 'sample', ...entry });
    }
  };

  for (let month = 1; month <= 12; month++) {
    const m = pad(month);
    const season = 1 + (month % 4) * 0.06;
    add({
      id: `sample_ban_${m}`,
      transactionDate: `${year}-${m}-08`,
      documentNumber: `HD${m}-001`,
      description: `Bán lẻ trà và bánh, tháng ${month}`,
      transactionType: 'Doanh thu',
      paymentMethod: 'Chuyển khoản',
      amount: Math.round(78_000_000 * season),
      partnerName: 'Khách lẻ',
      partnerTaxCode: '',
      taxCategory: 'goods_distribution',
    });
    add({
      id: `sample_dv_${m}`,
      transactionDate: `${year}-${m}-15`,
      documentNumber: `HD${m}-002`,
      description: `Pha chế và phục vụ tiệc trà, tháng ${month}`,
      transactionType: 'Doanh thu',
      paymentMethod: 'Chuyển khoản',
      amount: Math.round(24_000_000 * season),
      partnerName: 'Khách đặt tiệc',
      partnerTaxCode: '',
      taxCategory: 'production_transport_services_with_goods',
    });
    add({
      id: `sample_mua_${m}`,
      transactionDate: `${year}-${m}-04`,
      documentNumber: `PC${m}-001`,
      description: 'Mua trà, sữa và hộp quà',
      transactionType: 'Chi phí',
      paymentMethod: 'Chuyển khoản',
      amount: Math.round(47_000_000 * season),
      partnerName: 'Nhà cung cấp nguyên liệu',
      partnerTaxCode: '',
      expenseCategory: 'materials',
    });
    add({
      id: `sample_thue_${m}`,
      transactionDate: `${year}-${m}-05`,
      documentNumber: `PC${m}-002`,
      description: 'Thuê mặt bằng, điện, nước, internet',
      transactionType: 'Chi phí',
      paymentMethod: 'Chuyển khoản',
      amount: 14_500_000,
      partnerName: 'Chủ nhà',
      partnerTaxCode: '',
      expenseCategory: 'services',
    });
  }

  add({
    id: 'sample_nhap_1',
    transactionDate: todayIso,
    documentNumber: 'FT-CHUA-RO',
    description: 'Chuyển khoản không ghi nội dung',
    transactionType: '',
    paymentMethod: 'Chuyển khoản',
    amount: 1_850_000,
    partnerName: '',
    partnerTaxCode: '',
    status: 'draft',
  });

  const inventoryItems: InventoryItem[] = [
    { id: 'sample_tra', name: 'Trà sen khô', unit: 'Kg', openingQuantity: 12, minimumQuantity: 5 },
    { id: 'sample_hop', name: 'Hộp quà giấy', unit: 'Cái', openingQuantity: 60, minimumQuantity: 30 },
  ];

  return {
    profile: {
      id: 'main',
      businessName: 'Tiệm Trà Mẫu',
      taxCode: '0000000000',
      ownerFullName: 'Người dùng thử',
      businessAddress: 'Địa chỉ mẫu',
      industry: 'Bán lẻ trà và đồ uống',
      businessType: 'Bán hàng hóa',
    },
    bookEntries: bookEntries.sort((a, b) => b.transactionDate.localeCompare(a.transactionDate)),
    inventoryItems,
    inventoryMoves: [
      {
        id: 'sample_move_1',
        date: todayIso,
        type: 'out',
        materialId: 'sample_hop',
        materialName: 'Hộp quà giấy',
        unit: 'Cái',
        quantity: 35,
        note: 'Đóng gói đơn đặt trước',
      },
    ],
    comboRecipes: [
      {
        id: 'sample_combo',
        name: 'Hộp quà trà sen 200g',
        sellingUnit: 'Hộp',
        materials: [
          { materialId: 'sample_tra', name: 'Trà sen khô', unit: 'Kg', quantityPerCombo: 0.2 },
          { materialId: 'sample_hop', name: 'Hộp quà giấy', unit: 'Cái', quantityPerCombo: 1 },
        ],
      },
    ],
  };
}
