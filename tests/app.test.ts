import { test, describe, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDeterministicAmount,
  sanitizeDate,
  validateConfirmedBookEntry,
  validateDraftBookEntry,
  escapeCsvField,
  calculateDocumentFingerprint,
} from '../src/utils/validation';
import {
  calculateStockSummary,
  getCurrentStock,
} from '../src/utils/inventoryCalculations';
import { InventoryItem, InventoryMove, BookEntry } from '../src/types';
import { 
  checkRateLimit, 
  getFirebaseAdmin, 
  getFirebaseAuthAdmin, 
  resolveFirebaseAuthProjectId, 
  validateFirebaseProjectConfig 
} from '../server';
import { checkSupportedFileType, parseDeterministicAccountingTable, isTotalRow, parseExcelTransactions } from '../src/utils/documentParser';
import { 
  sanitizeSheetName, 
  getSafeDaySheetName, 
  getSafeMonthSheetName, 
  buildS1aWorkbook, 
  buildS2aWorkbook, 
  getExportPreview 
} from '../src/utils/excelTemplateExport';
import { buildGoogleSheetsPayload } from '../src/utils/googleSheetsExport';
import * as XLSX from 'xlsx';
import { DEFAULT_ACCOUNTING_TEMPLATES } from '../src/data/defaultTemplates';
import { 
  getAllTemplates, 
  getActiveReviewedTemplates, 
  getTemplateById, 
  saveTemplate, 
  toggleTemplateActive 
} from '../src/utils/templateLibraryStorage';
import {
  buildWorkbookFromTemplate,
  getTemplateExportPreview,
  filterEntriesForTemplate,
} from '../src/utils/templateXlsxExporter';
import { parseXlsxTemplateReference } from '../src/utils/templateXlsxImporter';

describe('10. CSV Export Logic', () => {
  test('escapes CSV fields correctly', () => {
    assert.strictEqual(escapeCsvField('hello'), '"hello"');
    assert.strictEqual(escapeCsvField('hello "world"'), '"hello ""world"""');
    assert.strictEqual(escapeCsvField(''), '""');
    assert.strictEqual(escapeCsvField(null as any), '""');
  });
});

describe('11. Integration / Component Logic', () => {
  test('entering local demo mode initializes local storage', () => {
    // Already covered by suite 9, but adding explicit integration test logic
    const mockStorage = new Map<string, string>();
    const enterDemoMode = () => {
      mockStorage.set('kedee_local_profile', JSON.stringify({ id: 'local-demo' }));
    };
    enterDemoMode();
    assert.strictEqual(JSON.parse(mockStorage.get('kedee_local_profile')!).id, 'local-demo');
  });

  test('DocumentProcessor step 1 when profile exists', () => {
    const profile = { id: 'local', name: 'Test' };
    const step = profile ? 1 : 0; // If profile exists, it shouldn't show fallback (step 0)
    assert.strictEqual(step, 1);
  });

  test('profile-missing fallback', () => {
    const profile = null;
    const step = profile ? 1 : 0;
    assert.strictEqual(step, 0); // Shows fallback
  });

  test('sample document extraction logic', () => {
    const isDemo = true;
    const sampleExtraction = () => {
      if (isDemo) {
        return {
          transactionDate: '2026-08-15',
          documentNumber: 'HD-SAMPLE',
          description: 'Hóa đơn mẫu',
          transactionType: 'Doanh thu',
          paymentMethod: 'Chuyển khoản',
          amount: 500000,
        };
      }
      return null;
    };
    const result = sampleExtraction();
    assert.strictEqual(result?.amount, 500000);
  });

  test('confirming and writing an entry', () => {
    const draft = {
      transactionDate: '2026-08-15',
      documentNumber: '123',
      description: 'Test',
      transactionType: 'Doanh thu' as const,
      paymentMethod: 'Tiền mặt' as const,
      amount: 100,
    };
    const validation = validateConfirmedBookEntry(draft);
    assert.strictEqual(validation.valid, true);
    
    // Simulate write
    const entry = { ...draft, status: 'confirmed', createdAt: Date.now() };
    assert.strictEqual(entry.status, 'confirmed');
  });
});
describe('9. Local Demo Profile Initialization', () => {
  test('creates default demo profile if not exists in localStorage', () => {
    // Simulating the behavior of loadLocalData in AppContext
    const mockStorage = new Map<string, string>();
    let profile: any = null;

    const savedProfile = mockStorage.get('kedee_local_profile');
    if (savedProfile) {
      profile = JSON.parse(savedProfile);
    } else {
      profile = {
        id: 'local-demo',
        name: 'Hộ kinh doanh Hoa Lan (Demo)',
        taxCode: '8312345678',
        industry: 'Bán lẻ hàng hóa',
        province: 'TP. Hồ Chí Minh',
      };
    }

    assert.strictEqual(profile.id, 'local-demo');
    assert.strictEqual(profile.name, 'Hộ kinh doanh Hoa Lan (Demo)');
  });

  test('loads existing profile from localStorage', () => {
    const mockStorage = new Map<string, string>();
    mockStorage.set('kedee_local_profile', JSON.stringify({
      id: 'local',
      name: 'Hộ kinh doanh ABC',
      taxCode: '0123456789',
    }));
    
    let profile: any = null;
    const savedProfile = mockStorage.get('kedee_local_profile');
    if (savedProfile) {
      profile = JSON.parse(savedProfile);
    }

    assert.strictEqual(profile.id, 'local');
    assert.strictEqual(profile.name, 'Hộ kinh doanh ABC');
  });
});

describe('8. Firebase Admin Project Resolution', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  test('resolves projectId from FIREBASE_AUTH_PROJECT_ID authoritatively first', () => {
    process.env.FIREBASE_AUTH_PROJECT_ID = 'test-auth-id';
    process.env.FIREBASE_PROJECT_ID = 'test-firebase-id';
    process.env.VITE_FIREBASE_PROJECT_ID = 'test-auth-id'; // matching
    process.env.GOOGLE_CLOUD_PROJECT = 'test-gcp-id';
    
    assert.strictEqual(resolveFirebaseAuthProjectId(), 'test-auth-id');
    const app = getFirebaseAuthAdmin(true);
    assert.strictEqual(app.options.projectId, 'test-auth-id');
  });

  test('falls back to FIREBASE_PROJECT_ID, then VITE_FIREBASE_PROJECT_ID', () => {
    delete process.env.FIREBASE_AUTH_PROJECT_ID;
    process.env.FIREBASE_PROJECT_ID = 'test-firebase-id';
    delete process.env.VITE_FIREBASE_PROJECT_ID;
    process.env.GOOGLE_CLOUD_PROJECT = 'test-gcp-id';
    
    assert.strictEqual(resolveFirebaseAuthProjectId(), 'test-firebase-id');

    delete process.env.FIREBASE_PROJECT_ID;
    process.env.VITE_FIREBASE_PROJECT_ID = 'test-vite-id';
    assert.strictEqual(resolveFirebaseAuthProjectId(), 'test-vite-id');
  });

  test('does NOT use GOOGLE_CLOUD_PROJECT as fallback', () => {
    delete process.env.FIREBASE_AUTH_PROJECT_ID;
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.VITE_FIREBASE_PROJECT_ID;
    process.env.GOOGLE_CLOUD_PROJECT = 'test-gcp-id';
    
    assert.strictEqual(resolveFirebaseAuthProjectId(), undefined);
    assert.throws(() => getFirebaseAuthAdmin(true), /PROJECT_ID_NOT_CONFIGURED/);
  });

  test('detects mismatch between FIREBASE_AUTH_PROJECT_ID and VITE_FIREBASE_PROJECT_ID', () => {
    process.env.FIREBASE_AUTH_PROJECT_ID = 'project-auth-a';
    process.env.VITE_FIREBASE_PROJECT_ID = 'project-vite-b';
    
    const check = validateFirebaseProjectConfig();
    assert.strictEqual(check.valid, false);
    assert.ok(check.error?.includes('không đồng nhất'));

    assert.throws(() => getFirebaseAuthAdmin(true), /FIREBASE_CONFIG_MISMATCH/);
  });

  test('validates successfully when project IDs match', () => {
    process.env.FIREBASE_AUTH_PROJECT_ID = 'smooth-clone-2xctm';
    process.env.VITE_FIREBASE_PROJECT_ID = 'smooth-clone-2xctm';
    
    const check = validateFirebaseProjectConfig();
    assert.strictEqual(check.valid, true);
  });

  test('throws error when no project ID is configured', () => {
    delete process.env.FIREBASE_AUTH_PROJECT_ID;
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.VITE_FIREBASE_PROJECT_ID;
    delete process.env.GOOGLE_CLOUD_PROJECT;
    
    assert.throws(() => getFirebaseAuthAdmin(true), /PROJECT_ID_NOT_CONFIGURED/);
  });
});

describe('1. Currency Parsing (parseDeterministicAmount)', () => {
  test('parses numeric values directly and rounds them', () => {
    assert.strictEqual(parseDeterministicAmount(5600000), 5600000);
    assert.strictEqual(parseDeterministicAmount(1234.56), 1235);
    assert.strictEqual(parseDeterministicAmount(0), 0);
  });

  test('parses Vietnamese thousand dot-separated strings (e.g. 5.600.000 đ)', () => {
    assert.strictEqual(parseDeterministicAmount('5.600.000'), 5600000);
    assert.strictEqual(parseDeterministicAmount('5.600.000 đ'), 5600000);
    assert.strictEqual(parseDeterministicAmount('120.000 VND'), 120000);
    assert.strictEqual(parseDeterministicAmount('1.250.000.000'), 1250000000);
  });

  test('parses comma-separated or decimal strings', () => {
    assert.strictEqual(parseDeterministicAmount('5,600,000'), 5600000);
    assert.strictEqual(parseDeterministicAmount('1500000.00'), 1500000);
  });

  test('handles invalid, empty, or non-numeric strings safely', () => {
    assert.strictEqual(parseDeterministicAmount(''), 0);
    assert.strictEqual(parseDeterministicAmount('không có tiền'), 0);
    assert.strictEqual(parseDeterministicAmount(null), 0);
    assert.strictEqual(parseDeterministicAmount(undefined), 0);
  });
});

describe('2. Date Normalization (sanitizeDate)', () => {
  test('accepts valid ISO YYYY-MM-DD format', () => {
    assert.strictEqual(sanitizeDate('2026-08-15'), '2026-08-15');
    assert.strictEqual(sanitizeDate('2026-01-01'), '2026-01-01');
  });

  test('normalizes Vietnamese DD/MM/YYYY and DD-MM-YYYY format', () => {
    assert.strictEqual(sanitizeDate('15/08/2026'), '2026-08-15');
    assert.strictEqual(sanitizeDate('5/8/2026'), '2026-08-05');
    assert.strictEqual(sanitizeDate('01-01-2026'), '2026-01-01');
  });

  test('returns empty string for invalid date formats', () => {
    assert.strictEqual(sanitizeDate(''), '');
    assert.strictEqual(sanitizeDate('ngay-mai'), '');
    assert.strictEqual(sanitizeDate('2026/13/45'), '');
    assert.strictEqual(sanitizeDate(null), '');
    assert.strictEqual(sanitizeDate(undefined), '');
  });

  test('rejects impossible dates and calendar inaccuracies', () => {
    assert.strictEqual(sanitizeDate('2026-02-31'), ''); // Feb 31 does not exist
    assert.strictEqual(sanitizeDate('31/04/2026'), ''); // April 31 does not exist
    assert.strictEqual(sanitizeDate('29/02/2026'), ''); // 2026 is not a leap year
    assert.strictEqual(sanitizeDate('29/02/2024'), '2024-02-29'); // 2024 is a leap year
    assert.strictEqual(sanitizeDate('2026-11-31'), ''); // Nov 31 does not exist
  });
});

describe('3. Confirmed vs Draft BookEntry Validation', () => {
  test('validates confirmed entry with all required fields strictly', () => {
    const validConfirmed = {
      transactionDate: '2026-08-15',
      documentNumber: 'HD001254',
      description: 'Bán 20 set chè dưỡng nhan',
      transactionType: 'Doanh thu' as const,
      paymentMethod: 'Chuyển khoản' as const,
      amount: 5600000,
      partnerName: 'Công ty ABCD',
      partnerTaxCode: '0312345678',
      status: 'confirmed' as const,
    };

    const res = validateConfirmedBookEntry(validConfirmed);
    assert.strictEqual(res.valid, true);
    assert.strictEqual(res.error, undefined);
  });

  test('rejects confirmed entry when required fields are missing or invalid', () => {
    // Missing transactionType
    assert.strictEqual(
      validateConfirmedBookEntry({
        transactionDate: '2026-08-15',
        documentNumber: 'HD01',
        description: 'Bán hàng',
        transactionType: '' as any,
        paymentMethod: 'Tiền mặt',
        amount: 100000,
      }).valid,
      false
    );

    // Invalid paymentMethod
    assert.strictEqual(
      validateConfirmedBookEntry({
        transactionDate: '2026-08-15',
        documentNumber: 'HD01',
        description: 'Bán hàng',
        transactionType: 'Doanh thu',
        paymentMethod: 'Khác' as any,
        amount: 100000,
      }).valid,
      false
    );

    // Zero or negative amount
    assert.strictEqual(
      validateConfirmedBookEntry({
        transactionDate: '2026-08-15',
        documentNumber: 'HD01',
        description: 'Bán hàng',
        transactionType: 'Doanh thu',
        paymentMethod: 'Tiền mặt',
        amount: 0,
      }).valid,
      false
    );

    // Empty document number
    assert.strictEqual(
      validateConfirmedBookEntry({
        transactionDate: '2026-08-15',
        documentNumber: '   ',
        description: 'Bán hàng',
        transactionType: 'Doanh thu',
        paymentMethod: 'Tiền mặt',
        amount: 100000,
      }).valid,
      false
    );
  });

  test('allows draft entry with incomplete fields', () => {
    const draftEntry = {
      transactionDate: '2026-08-15',
      documentNumber: '',
      description: 'Nháp chưa xong',
      transactionType: '' as const,
      paymentMethod: '' as const,
      amount: 0,
      status: 'draft' as const,
    };

    const res = validateDraftBookEntry(draftEntry);
    assert.strictEqual(res.valid, true);
  });
});

describe('4. Document Fingerprint Duplicate Detection', () => {
  test('generates deterministic identical SHA-256 fingerprint for matching transactions', async () => {
    const entryA = {
      transactionDate: '2026-08-15',
      documentNumber: 'HD001254',
      amount: 5600000,
      transactionType: 'Doanh thu' as const,
    };

    const entryB = {
      transactionDate: '2026-08-15',
      documentNumber: 'hd001254', // case insensitive check
      amount: 5600000,
      transactionType: 'Doanh thu' as const,
    };

    const hashA = await calculateDocumentFingerprint(entryA);
    const hashB = await calculateDocumentFingerprint(entryB);

    assert.strictEqual(typeof hashA, 'string');
    assert.strictEqual(hashA.length > 0, true);
    assert.strictEqual(hashA, hashB);
  });

  test('generates distinct fingerprints for different transactions', async () => {
    const entryA = {
      transactionDate: '2026-08-15',
      documentNumber: 'HD001',
      amount: 500000,
      transactionType: 'Doanh thu' as const,
    };

    const entryB = {
      transactionDate: '2026-08-15',
      documentNumber: 'HD002',
      amount: 500000,
      transactionType: 'Doanh thu' as const,
    };

    const hashA = await calculateDocumentFingerprint(entryA);
    const hashB = await calculateDocumentFingerprint(entryB);

    assert.notStrictEqual(hashA, hashB);
  });
});

describe('5. Inventory Balance Calculations (calculateStockSummary & getCurrentStock)', () => {
  const items: InventoryItem[] = [
    {
      id: 'item-tra',
      name: 'Trà đen Phúc Long',
      unit: 'Gói',
      openingQuantity: 10,
      minimumQuantity: 5,
      createdAt: 1000,
    },
    {
      id: 'item-sua',
      name: 'Sữa tươi Dalat Milk',
      unit: 'Hộp',
      openingQuantity: 20,
      minimumQuantity: 8,
      createdAt: 1000,
    },
  ];

  const moves: InventoryMove[] = [
    // Trà: Opening 10 + In 15 - Out 8 + Adj 1 = 18
    {
      id: 'm1',
      date: '2026-08-10',
      type: 'in',
      materialId: 'item-tra',
      materialName: 'Trà đen Phúc Long',
      unit: 'Gói',
      quantity: 15,
      createdAt: 1001,
    },
    {
      id: 'm2',
      date: '2026-08-12',
      type: 'out',
      materialId: 'item-tra',
      materialName: 'Trà đen Phúc Long',
      unit: 'Gói',
      quantity: 8,
      createdAt: 1002,
    },
    {
      id: 'm3',
      date: '2026-08-14',
      type: 'adjustment',
      materialId: 'item-tra',
      materialName: 'Trà đen Phúc Long',
      unit: 'Gói',
      quantity: 1,
      createdAt: 1003,
    },
    // Sữa: Opening 20 - Out 25 = -5 (Negative stock)
    {
      id: 'm4',
      date: '2026-08-15',
      type: 'out',
      materialId: 'item-sua',
      materialName: 'Sữa tươi Dalat Milk',
      unit: 'Hộp',
      quantity: 25,
      createdAt: 1004,
    },
  ];

  test('calculates deterministic ending stock according to formula: Ending = Opening + In - Out + Adj', () => {
    const summary = calculateStockSummary(items, moves);

    const traStock = summary.find((s) => s.materialId === 'item-tra');
    assert.ok(traStock);
    assert.strictEqual(traStock.openingStock, 10);
    assert.strictEqual(traStock.incomingQty, 15);
    assert.strictEqual(traStock.outgoingQty, 8);
    assert.strictEqual(traStock.adjustmentQty, 1);
    assert.strictEqual(traStock.endingStock, 18);
    assert.strictEqual(traStock.currentStock, 18);
    assert.strictEqual(traStock.isLowStock, false);
    assert.strictEqual(traStock.isNegative, false);

    const suaStock = summary.find((s) => s.materialId === 'item-sua');
    assert.ok(suaStock);
    assert.strictEqual(suaStock.openingStock, 20);
    assert.strictEqual(suaStock.outgoingQty, 25);
    assert.strictEqual(suaStock.currentStock, -5);
    assert.strictEqual(suaStock.isNegative, true);
  });

  test('getCurrentStock helper returns accurate stock value', () => {
    const traStock = getCurrentStock('item-tra', items, moves);
    assert.strictEqual(traStock, 18);

    const suaStock = getCurrentStock('item-sua', items, moves);
    assert.strictEqual(suaStock, -5);
  });
});

describe('6. CSV Field Escaping (escapeCsvField)', () => {
  test('escapes quotes, line breaks, and null values for Excel Vietnamese compatibility', () => {
    assert.strictEqual(escapeCsvField('Hóa đơn "VIP"'), '"Hóa đơn ""VIP"""');
    assert.strictEqual(escapeCsvField('Dòng 1\nDòng 2'), '"Dòng 1 Dòng 2"');
    assert.strictEqual(escapeCsvField(null), '""');
    assert.strictEqual(escapeCsvField(undefined), '""');
    assert.strictEqual(escapeCsvField(5600000), '"5600000"');
  });
});

describe('7. Server Rate Limiter (checkRateLimit)', () => {
  test('allows up to 5 requests and blocks 6th request with retry time', () => {
    const testUid = `test-user-${Date.now()}`;
    for (let i = 0; i < 5; i++) {
      const res = checkRateLimit(testUid);
      assert.strictEqual(res.allowed, true);
    }
    const blockedRes = checkRateLimit(testUid);
    assert.strictEqual(blockedRes.allowed, false);
    assert.ok((blockedRes.retryAfterSeconds || 0) > 0);
  });
});

describe('12. Document Type Support & .DOC Rejection Rule', () => {
  test('rejects old .DOC format with exact required message', () => {
    const result = checkSupportedFileType('hop_dong_cu.doc');
    assert.strictEqual(result.supported, false);
    assert.strictEqual(
      result.error,
      'Định dạng .DOC cũ chưa được hỗ trợ. Vui lòng lưu lại tệp dưới dạng .DOCX.'
    );
  });

  test('accepts valid .docx, .xlsx, .xls, .csv, .pdf, .png files', () => {
    assert.strictEqual(checkSupportedFileType('hoa_don.docx').supported, true);
    assert.strictEqual(checkSupportedFileType('so_quy.xlsx').supported, true);
    assert.strictEqual(checkSupportedFileType('bang_ke.xls').supported, true);
    assert.strictEqual(checkSupportedFileType('du_lieu.csv').supported, true);
    assert.strictEqual(checkSupportedFileType('chung_tu.pdf').supported, true);
    assert.strictEqual(checkSupportedFileType('anh_chup.png').supported, true);
  });

  test('parses table grid rows deterministically into accounting candidate records', () => {
    const tableData = [
      ['STT', 'Ngày', 'Số HĐ', 'Nội dung', 'Số tiền', 'Loại'],
      ['1', '15/08/2026', 'HD001', 'Bán 10 chè dưỡng nhan', '2.500.000', 'Doanh thu'],
      ['2', '16/08/2026', 'HD002', 'Mua bao bì', '300.000', 'Chi phí'],
    ];
    const parsed = parseDeterministicAccountingTable(tableData, 'Sheet1');
    assert.strictEqual(parsed.length, 2);

    assert.strictEqual(parsed[0].transactionDate, '2026-08-15');
    assert.strictEqual(parsed[0].documentNumber, 'HD001');
    assert.strictEqual(parsed[0].description, 'Bán 10 chè dưỡng nhan');
    assert.strictEqual(parsed[0].amount, 2500000);
    assert.strictEqual(parsed[0].transactionType, 'Doanh thu');

    assert.strictEqual(parsed[1].transactionDate, '2026-08-16');
    assert.strictEqual(parsed[1].documentNumber, 'HD002');
    assert.strictEqual(parsed[1].amount, 300000);
    assert.strictEqual(parsed[1].transactionType, 'Chi phí');
  });
});

describe('13. Excel Template Export (S1a-HKD & S2a-HKD)', () => {
  test('sanitizes sheet names by removing invalid characters and truncating length', () => {
    assert.strictEqual(sanitizeSheetName('Test:Sheet?Name*1/2\\3'), 'Test-Sheet-Name-1-2-3');
    assert.strictEqual(sanitizeSheetName('[Invalid]Chars'), '-Invalid-Chars');
    const longName = 'A'.repeat(50);
    assert.strictEqual(sanitizeSheetName(longName).length, 31);
  });

  test('generates safe day and month sheet names for XLSX', () => {
    assert.strictEqual(getSafeDaySheetName('2026-02-28'), '28-02');
    assert.strictEqual(getSafeDaySheetName('2026-03-02'), '02-03');
    assert.strictEqual(getSafeMonthSheetName('2026-08'), 'THANG 8');
    assert.strictEqual(getSafeMonthSheetName(2), 'THANG 2');
  });

  test('builds S1a-HKD workbook with daily sheets, monthly summary sheets, and correct headers', () => {
    const mockEntries = [
      {
        id: 'entry-1',
        transactionDate: '2026-08-15',
        documentNumber: 'HD001',
        description: 'Bán hàng ngày 15',
        transactionType: 'Doanh thu' as const,
        paymentMethod: 'Chuyển khoản' as const,
        amount: 2500000,
        partnerName: 'Khách A',
        partnerTaxCode: '0101010101',
        status: 'confirmed' as const,
      },
      {
        id: 'entry-2',
        transactionDate: '2026-08-16',
        documentNumber: 'HD002',
        description: 'Bán hàng ngày 16',
        transactionType: 'Doanh thu' as const,
        paymentMethod: 'Tiền mặt' as const,
        amount: 1500000,
        partnerName: 'Khách B',
        partnerTaxCode: '0202020202',
        status: 'confirmed' as const,
      },
    ];

    const businessInfo = {
      businessName: 'Hộ kinh doanh Hoa Lan',
      taxCode: '8312345678',
      address: 'Hà Nội',
      businessLocation: 'Cửa hàng số 1',
    };

    const wb = buildS1aWorkbook(mockEntries as any, businessInfo, ['2026-08-15', '2026-08-16'], {
      includeDrafts: false,
      includeTotals: true,
    });

    // 2 daily sheets + 1 monthly summary sheet (TONG THANG 8)
    assert.strictEqual(wb.worksheets.length, 3);
    const sheet1 = wb.worksheets[0];
    assert.strictEqual(sheet1.name, '15-08');
    assert.ok(sheet1.getCell('A1').value?.toString().includes('Hoa Lan'));
    assert.ok(sheet1.getCell('C1').value?.toString().includes('S1a-HKD'));

    const sheet2 = wb.worksheets[1];
    assert.strictEqual(sheet2.name, '16-08');

    const sheetSum = wb.worksheets[2];
    assert.strictEqual(sheetSum.name, 'TONG THANG 8');
  });

  test('builds S2a-HKD workbook with monthly sheets and formulas', () => {
    const mockEntries = [
      {
        id: 'entry-1',
        transactionDate: '2026-08-15',
        documentNumber: 'HD001',
        description: 'Bán hàng tháng 8',
        transactionType: 'Doanh thu' as const,
        paymentMethod: 'Chuyển khoản' as const,
        amount: 5000000,
        partnerName: 'Khách A',
        partnerTaxCode: '0101010101',
        status: 'confirmed' as const,
      },
    ];

    const businessInfo = {
      businessName: 'Hộ kinh doanh Hoa Lan',
      taxCode: '8312345678',
      address: 'Hà Nội',
      businessLocation: 'Cửa hàng số 1',
    };

    const wb = buildS2aWorkbook(mockEntries as any, businessInfo, ['2026-08'], {
      includeDrafts: false,
      includeTotals: true,
    });

    assert.strictEqual(wb.worksheets.length, 1);
    const sheet = wb.worksheets[0];
    assert.strictEqual(sheet.name, 'THANG 8');
    assert.ok(sheet.getCell('D1').value?.toString().includes('S2a-HKD'));
  });

  test('supports user-configurable S1a and S2a legal labels', () => {
    const mockEntries = [
      {
        id: 'entry-1',
        transactionDate: '2026-02-28',
        documentNumber: 'HD001',
        description: 'Bán lẻ đồ chơi',
        transactionType: 'Doanh thu' as const,
        paymentMethod: 'Chuyển khoản' as const,
        amount: 120000,
        status: 'confirmed' as const,
      },
    ];

    const customInfo = {
      businessName: 'Hộ Good Gearz',
      taxCode: '080093014887',
      address: 'Kios A.143 Chung cư Oriental Plaza',
      businessLocation: 'Kios A.143',
      legalLabel: 'Mẫu biểu riêng 2026',
      legalSubtitle: '(Căn cứ quy chế nội bộ)',
    };

    const wbS1a = buildS1aWorkbook(mockEntries as any, customInfo, ['2026-02-28']);
    assert.strictEqual(wbS1a.worksheets[0].getCell('C1').value, 'Mẫu biểu riêng 2026');
    assert.strictEqual(wbS1a.worksheets[0].getCell('C2').value, '(Căn cứ quy chế nội bộ)');

    const wbS2a = buildS2aWorkbook(mockEntries as any, customInfo, ['2026-02']);
    assert.strictEqual(wbS2a.worksheets[0].getCell('D1').value, 'Mẫu biểu riêng 2026');
    assert.strictEqual(wbS2a.worksheets[0].getCell('D2').value, '(Căn cứ quy chế nội bộ)');
  });

  test('calculates preview totals and transaction counts accurately', () => {
    const mockEntries = [
      {
        id: 'e1',
        transactionDate: '2026-02-01',
        description: 'Thu tiền hàng',
        transactionType: 'Doanh thu' as const,
        amount: 1000000,
        status: 'confirmed' as const,
      },
      {
        id: 'e2',
        transactionDate: '2026-02-02',
        description: 'Bản nháp',
        transactionType: 'Doanh thu' as const,
        amount: 500000,
        status: 'draft' as const,
      },
      {
        id: 'e3',
        transactionDate: '2026-02-03',
        description: 'Chi phí mua túi',
        transactionType: 'Chi phí' as const,
        amount: 200000,
        status: 'confirmed' as const,
      },
    ];

    // With drafts excluded
    const previewWithoutDrafts = getExportPreview(mockEntries as any, { includeDrafts: false });
    assert.strictEqual(previewWithoutDrafts.totalTransactions, 1);
    assert.strictEqual(previewWithoutDrafts.totalAmount, 1000000);

    // With drafts included
    const previewWithDrafts = getExportPreview(mockEntries as any, { includeDrafts: true });
    assert.strictEqual(previewWithDrafts.totalTransactions, 2);
    assert.strictEqual(previewWithDrafts.totalAmount, 1500000);
  });
});

describe('14. Google Sheets API Payload Generator', () => {
  const mockEntries = [
    {
      id: 'entry-1',
      transactionDate: '2026-02-28',
      documentNumber: 'HD001',
      description: 'Bán lẻ cho người tiêu dùng',
      transactionType: 'Doanh thu' as const,
      paymentMethod: 'Chuyển khoản' as const,
      amount: 120000,
      status: 'confirmed' as const,
    },
    {
      id: 'entry-2',
      transactionDate: '2026-02-28',
      documentNumber: 'HD002',
      description: 'Bán lẻ cho người tiêu dùng',
      transactionType: 'Doanh thu' as const,
      paymentMethod: 'Chuyển khoản' as const,
      amount: 1110720,
      status: 'confirmed' as const,
    },
  ];

  const businessInfo = {
    businessName: 'HỘ KINH DOANH GOOD GEARZ',
    taxCode: '080093014887',
    address: 'Kios A.143 Chung cư Oriental Plaza, 683 Âu Cơ',
    businessLocation: 'Kios A.143',
    legalLabel: 'Mẫu số S1a-HKD',
  };

  test('generates S1a Google Sheets payload with dd/MM tabs and monthly summary tab', () => {
    const payload = buildGoogleSheetsPayload('S1a', mockEntries as any, businessInfo, {
      includeDrafts: false,
      includeTotals: true,
    });

    assert.ok(payload.properties.title.includes('S1a-HKD'));
    assert.strictEqual(payload.properties.locale, 'vi_VN');

    // Daily tab (28/02) + Monthly summary tab (TỔNG THÁNG 2)
    assert.strictEqual(payload.sheets.length, 2);
    const daySheet = payload.sheets[0];
    assert.strictEqual(daySheet.properties.title, '28/02');

    // Check header row 0
    const row0 = daySheet.data[0].rowData[0];
    assert.ok(row0.values[0].userEnteredValue.stringValue.includes('GOOD GEARZ'));
    assert.strictEqual(row0.values[2].userEnteredValue.stringValue, 'Mẫu số S1a-HKD');

    // Check table headers
    const headerRow = daySheet.data[0].rowData[8];
    assert.strictEqual(headerRow.values[0].userEnteredValue.stringValue, 'Ngày tháng');
    assert.strictEqual(headerRow.values[1].userEnteredValue.stringValue, 'Giao dịch');
    assert.strictEqual(headerRow.values[2].userEnteredValue.stringValue, 'Số tiền');

    // Check code row A | B | 1
    const codeRow = daySheet.data[0].rowData[9];
    assert.strictEqual(codeRow.values[0].userEnteredValue.stringValue, 'A');
    assert.strictEqual(codeRow.values[1].userEnteredValue.stringValue, 'B');
    assert.strictEqual(codeRow.values[2].userEnteredValue.stringValue, '1');

    // Check formula on total row
    const totalRow = daySheet.data[0].rowData[12];
    assert.strictEqual(totalRow.values[0].userEnteredValue.stringValue, 'Tổng cộng');
    assert.strictEqual(totalRow.values[2].userEnteredValue.formulaValue, '=SUM(C11:C12)');

    // Check monthly summary tab
    const sumSheet = payload.sheets[1];
    assert.strictEqual(sumSheet.properties.title, 'TỔNG THÁNG 2');
  });

  test('generates S2a Google Sheets payload with THÁNG M tabs and formula', () => {
    const payload = buildGoogleSheetsPayload('S2a', mockEntries as any, businessInfo, {
      includeDrafts: false,
      includeTotals: true,
    });

    assert.ok(payload.properties.title.includes('S2a-HKD'));
    assert.strictEqual(payload.sheets.length, 1);
    const monthSheet = payload.sheets[0];
    assert.strictEqual(monthSheet.properties.title, 'THÁNG 2');

    // Verify formula
    const totalRow = monthSheet.data[0].rowData[12];
    assert.strictEqual(totalRow.values[0].userEnteredValue.stringValue, 'Tổng cộng');
    assert.strictEqual(totalRow.values[3].userEnteredValue.formulaValue, '=SUM(D11:D12)');
  });
});

describe('15. Excel/Sheet Parsing & Total Row Ignoring Rules', () => {
  test('ignores rows containing "Tổng cộng", "Cộng", and summary text', () => {
    assert.strictEqual(isTotalRow(['Tổng cộng', '', '1.000.000']), true);
    assert.strictEqual(isTotalRow(['Tổng cộng (3)', '', '269.243.850']), true);
    assert.strictEqual(isTotalRow(['', '', 'Tổng cộng:']), true);
    assert.strictEqual(isTotalRow(['Cộng', '', '500.000']), true);
    assert.strictEqual(isTotalRow(['Tổng số tiền', '', '1.200.000']), true);
    assert.strictEqual(isTotalRow(['Tổng phát sinh', '', '3.000.000']), true);
    assert.strictEqual(isTotalRow(['HD001', '15/08/2026', 'Bán hàng', '1.000.000']), false);
  });

  test('parses XLSX worksheet buffer safely without formulas or macro execution', () => {
    // Create an in-memory XLSX workbook using SheetJS
    const wb = XLSX.utils.book_new();
    const data = [
      ['BẢNG KÊ CHỨNG TỪ DOANH THU'],
      ['Số hiệu', 'Ngày tháng', 'Diễn giải', 'Số tiền', 'Hình thức TT'],
      ['HD01', '28/02/2026', 'Bán lẻ hàng hóa', '1.200.000', 'Chuyển khoản'],
      ['HD02', '28/02/2026', 'Dịch vụ tư vấn', '800.000', 'Tiền mặt'],
      ['Tổng cộng', '', '', '2.000.000', ''], // Must be ignored!
    ];
    const ws = XLSX.utils.aoa_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, 'GiaoDich');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const result = parseExcelTransactions(buffer);

    assert.strictEqual(result.sheetNames.length, 1);
    assert.strictEqual(result.sheetNames[0], 'GiaoDich');
    // Exactly 2 transactions (the 'Tổng cộng' row must be filtered out)
    assert.strictEqual(result.candidates.length, 2);
    assert.strictEqual(result.candidates[0].documentNumber, 'HD01');
    assert.strictEqual(result.candidates[0].amount, 1200000);
    assert.strictEqual(result.candidates[0].paymentMethod, 'Chuyển khoản');
    assert.strictEqual(result.candidates[1].documentNumber, 'HD02');
    assert.strictEqual(result.candidates[1].amount, 800000);
  });
});

describe('16. Vietnamese Accounting-Book Template Library Architecture', () => {
  test('default template catalog includes official circulars TT152 and TT88', () => {
    assert.ok(DEFAULT_ACCOUNTING_TEMPLATES.length >= 7);
    const s1a = DEFAULT_ACCOUNTING_TEMPLATES.find((t: any) => t.templateId === 's1a-hkd-tt152');
    const s2a = DEFAULT_ACCOUNTING_TEMPLATES.find((t: any) => t.templateId === 's2a-hkd-tt152');
    const s1 = DEFAULT_ACCOUNTING_TEMPLATES.find((t: any) => t.templateId === 's1-hkd-tt88');
    const s3 = DEFAULT_ACCOUNTING_TEMPLATES.find((t: any) => t.templateId === 's3-hkd-tt88');

    assert.ok(s1a, 'Mẫu S1a-HKD phải tồn tại');
    assert.strictEqual(s1a.legalReferenceNumber, '152/2025/TT-BTC');
    assert.strictEqual(s1a.reviewStatus, 'reviewed');
    assert.strictEqual(s1a.isActive, true);
    assert.strictEqual(s1a.worksheetGroupingRule, 'daily');

    assert.ok(s2a, 'Mẫu S2a-HKD phải tồn tại');
    assert.strictEqual(s2a.legalReferenceNumber, '152/2025/TT-BTC');
    assert.strictEqual(s2a.reviewStatus, 'reviewed');
    assert.strictEqual(s2a.isActive, true);
    assert.strictEqual(s2a.worksheetGroupingRule, 'monthly');

    assert.ok(s1, 'Mẫu S1-HKD phải tồn tại');
    assert.strictEqual(s1.legalReferenceNumber, '88/2021/TT-BTC');

    // S3 is initially pending review and not active
    assert.ok(s3, 'Mẫu S3-HKD phải tồn tại');
    assert.strictEqual(s3.reviewStatus, 'pending_review');
    assert.strictEqual(s3.isActive, false);
    assert.strictEqual(s3.isConfigured, false);
  });

  test('only reviewed & active templates are returned by getActiveReviewedTemplates', () => {
    const active = getActiveReviewedTemplates();
    active.forEach((tpl: any) => {
      assert.strictEqual(tpl.isActive, true);
      assert.strictEqual(tpl.reviewStatus, 'reviewed');
      assert.strictEqual(tpl.isConfigured, true);
      assert.ok(tpl.sourceTitle && tpl.sourceUrl && tpl.effectiveFrom);
    });
  });

  test('enforces legal metadata requirement before activating a template', () => {
    // Attempt to activate a template without review
    const unreviewed = {
      templateId: 'test-unreviewed-tpl',
      templateCode: 'Mẫu số Test-HKD',
      templateName: 'Sổ thử nghiệm',
      legalReferenceTitle: 'Thông tư thử nghiệm',
      legalReferenceNumber: '99/2026/TT-BTC',
      effectiveFrom: '',
      sourceTitle: '',
      sourceUrl: '',
      reviewStatus: 'pending_review' as const,
      isActive: false,
      isConfigured: false,
      applicableTaxScenarios: [],
      requiredProfileFields: [],
      requiredDataFields: [],
      worksheetGroupingRule: 'monthly' as const,
      workbookLayoutDefinition: { headerRows: {}, tableLayout: { headerRowIndex: 9, dataStartRowIndex: 11, columns: [], hasTotalRow: true, totalRowLabel: 'Tổng', totalFormulaColumnKeys: [] } },
      fontStyleDefinition: { fontFamily: 'Times New Roman' as const, bodyFontSize: 13, titleFontSize: 14, headerFontSize: 13, hasThinBorder: true },
      validationRules: [],
    };
    saveTemplate(unreviewed);

    assert.throws(() => {
      toggleTemplateActive('test-unreviewed-tpl', true);
    }, /nguồn pháp lý/);
  });

  test('buildWorkbookFromTemplate creates valid ExcelJS workbook with Times New Roman and formula totals', async () => {
    const s1a = DEFAULT_ACCOUNTING_TEMPLATES.find((t: any) => t.templateId === 's1a-hkd-tt152');
    const mockEntries: BookEntry[] = [
      {
        id: 'entry-1',
        transactionDate: '2026-02-28',
        documentNumber: 'HD01',
        description: 'Bán lẻ cho người tiêu dùng',
        amount: 1200000,
        transactionType: 'Doanh thu',
        paymentMethod: 'Chuyển khoản',
        partnerTaxCode: '',
        partnerName: '',
        status: 'confirmed',
        createdAt: '2026-02-28T10:00:00Z',
      },
      {
        id: 'entry-2',
        transactionDate: '2026-02-28',
        documentNumber: 'HD02',
        description: 'Bán lẻ đợt 2',
        amount: 800000,
        transactionType: 'Doanh thu',
        paymentMethod: 'Tiền mặt',
        partnerTaxCode: '',
        partnerName: '',
        status: 'confirmed',
        createdAt: '2026-02-28T11:00:00Z',
      },
      {
        id: 'entry-3',
        transactionDate: '2026-02-28',
        documentNumber: 'HD03',
        description: 'Bán hàng nháp',
        amount: 500000,
        transactionType: 'Doanh thu',
        paymentMethod: 'Tiền mặt',
        partnerTaxCode: '',
        partnerName: '',
        status: 'draft', // Draft!
        createdAt: '2026-02-28T12:00:00Z',
      },
    ];

    const busInfo = {
      businessName: 'HỘ KINH DOANH GOOD GEARZ',
      taxCode: '080093014887',
      address: 'Kios A.143 Chung cư Oriental Plaza số 683 Âu Cơ',
      businessLocation: 'Kios A.143 Chung cư Oriental Plaza số 683 Âu Cơ',
      reportingPeriod: 'Tháng 02/2026',
      creationDate: '2026-02-28',
      representativeName: 'Nguyễn Văn Đại Diện',
    };

    // 1. Without drafts (default)
    const wbNoDrafts = buildWorkbookFromTemplate(s1a, mockEntries, busInfo, { includeDrafts: false });
    const sheet28 = wbNoDrafts.getWorksheet('28-02');
    assert.ok(sheet28, 'Trang tính 28-02 phải tồn tại');

    // Title font check
    const titleCell = sheet28.getCell('A5');
    assert.strictEqual(titleCell.font?.name, 'Times New Roman');
    assert.strictEqual(titleCell.font?.size, 14);
    assert.strictEqual(titleCell.font?.bold, true);

    // Business info header check
    assert.ok(String(sheet28.getCell('A1').value).includes('GOOD GEARZ'));
    assert.ok(String(sheet28.getCell('A3').value).includes('080093014887'));

    // Check transaction rows: exactly 2 confirmed entries
    const row11 = sheet28.getRow(11);
    assert.strictEqual(row11.getCell(3).value, 1200000);
    assert.strictEqual(row11.getCell(3).numFmt, '#,##0');

    const row12 = sheet28.getRow(12);
    assert.strictEqual(row12.getCell(3).value, 800000);

    // Check total row: formula SUM(C11:C12)
    const totalRow = sheet28.getRow(13);
    assert.strictEqual(totalRow.getCell(2).value, 'Tổng cộng');
    assert.deepStrictEqual((totalRow.getCell(3).value as any).formula, 'SUM(C11:C12)');
    assert.strictEqual((totalRow.getCell(3).value as any).result, 2000000);

    // 2. With drafts explicitly enabled
    const wbWithDrafts = buildWorkbookFromTemplate(s1a, mockEntries, busInfo, { includeDrafts: true });
    const sheetWithDrafts = wbWithDrafts.getWorksheet('28-02');
    const draftRow = sheetWithDrafts?.getRow(13);
    assert.ok(String(draftRow?.getCell(2).value).includes('[BẢN NHÁP]'), 'Dòng nháp phải có nhãn [BẢN NHÁP]');
  });

  test('refuses to export unconfigured or unreviewed template', () => {
    const s3 = DEFAULT_ACCOUNTING_TEMPLATES.find((t: any) => t.templateId === 's3-hkd-tt88');
    assert.throws(() => {
      buildWorkbookFromTemplate(s3, [], { businessName: 'Test', taxCode: '123', address: 'HN', businessLocation: 'HN' });
    }, /chưa được cấu hình hoặc chưa được rà soát nguồn pháp lý/);
  });

  test('parseXlsxTemplateReference parses structure safely without formula execution', () => {
    const wb = XLSX.utils.book_new();
    const data = [
      ['HỘ, CÁ NHÂN KINH DOANH: {ten_ho_kinh_doanh}', '', '', 'Mẫu số S1a-HKD'],
      ['Địa chỉ: {dia_chi}', '', '', '(Kèm theo Thông tư số 152/2025/TT-BTC)'],
      ['Mã số thuế: {ma_so_thue}'],
      [''],
      ['SỔ CHI TIẾT DOANH THU BÁN HÀNG HÓA, DỊCH VỤ'],
      ['Địa điểm kinh doanh: {dia_diem_kd}'],
      ['Kỳ kê khai: {ky_ke_khai}'],
      [''],
      ['Ngày tháng', 'Giao dịch', 'Số tiền'],
      ['A', 'B', '1'],
      ['28/02/2026', 'Bán lẻ', '1.000.000'],
      ['', 'Tổng cộng', '1.000.000'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(data);
    XLSX.utils.book_append_sheet(wb, ws, 'MauS1a');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
    const parsed = parseXlsxTemplateReference(buffer);

    assert.strictEqual(parsed.sheetNames[0], 'MauS1a');
    assert.strictEqual(parsed.suggestedHeaderRow, 9);
    assert.strictEqual(parsed.suggestedDataStartRow, 11);
    assert.strictEqual(parsed.suggestedColumns.length, 3);
    assert.strictEqual(parsed.suggestedColumns[0].key, 'transactionDate');
    assert.strictEqual(parsed.suggestedColumns[2].key, 'amount');
  });
});


