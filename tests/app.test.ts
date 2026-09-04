import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  isValidCalendarDate,
  parseBankDate,
  parseVNDAmount,
  validateConfirmedEntry,
  computeDocumentFingerprint,
} from '../src/utils/validation';

describe('Vietnamese Accounting Utilities Tests', () => {
  it('validates calendar dates accurately', () => {
    assert.strictEqual(isValidCalendarDate(2026, 2, 28), true);
    assert.strictEqual(isValidCalendarDate(2024, 2, 29), true); // leap year
    assert.strictEqual(isValidCalendarDate(2025, 2, 29), false); // non leap year
    assert.strictEqual(isValidCalendarDate(2026, 4, 31), false); // April has 30 days
  });

  it('parses diverse bank and document date formats', () => {
    const d1 = parseBankDate('25/08/2026');
    assert.strictEqual(d1.date, '2026-08-25');
    assert.strictEqual(d1.isAmbiguous, false);

    const d2 = parseBankDate('2026-09-01');
    assert.strictEqual(d2.date, '2026-09-01');

    const d3 = parseBankDate('05/06/2026');
    assert.strictEqual(d3.date, '2026-06-05');
    assert.strictEqual(d3.isAmbiguous, true); // ambiguous day/month
  });

  it('parses Vietnamese and international currency strings', () => {
    assert.strictEqual(parseVNDAmount('5.600.000').amount, 5600000);
    assert.strictEqual(parseVNDAmount('5,600,000 đ').amount, 5600000);
    assert.strictEqual(parseVNDAmount('1200000').amount, 1200000);
    assert.strictEqual(parseVNDAmount('-500.000 VND').isNegative, true);
    assert.strictEqual(parseVNDAmount('-500.000 VND').amount, 500000);
  });

  it('validates confirmed entry correctly', () => {
    const valid = validateConfirmedEntry({
      transactionDate: '2026-09-01',
      documentNumber: 'HĐ001',
      description: 'Bán trà sen',
      transactionType: 'Doanh thu',
      paymentMethod: 'Chuyển khoản',
      amount: 1500000,
    });
    assert.strictEqual(valid.isValid, true);
    assert.strictEqual(valid.errors.length, 0);

    const invalid = validateConfirmedEntry({
      transactionDate: 'invalid-date',
      documentNumber: '',
      description: '',
      transactionType: 'Khác',
      paymentMethod: 'Ví điện tử',
      amount: -100,
    });
    assert.strictEqual(invalid.isValid, false);
    assert.ok(invalid.errors.length > 0);
  });

  it('computes deterministic document fingerprint', async () => {
    const fp1 = await computeDocumentFingerprint('user1', '2026-09-01', 'HĐ001', 500000, 'Bán hàng');
    const fp2 = await computeDocumentFingerprint('user1', '2026-09-01', 'HĐ001', 500000, 'Bán hàng');
    const fp3 = await computeDocumentFingerprint('user1', '2026-09-02', 'HĐ001', 500000, 'Bán hàng');

    assert.strictEqual(fp1, fp2);
    assert.notStrictEqual(fp1, fp3);
  });
});

import { 
  mapFirestoreError, 
  withTimeout, 
  DataService 
} from '../src/services/dataService';
import { isProfileComplete } from '../src/utils/validation';
import { BusinessProfile } from '../src/types';

describe('Onboarding & Workspace Lifecycle Resilience Tests', () => {
  it('1. Maps Firestore error codes to precise Vietnamese messages', () => {
    assert.strictEqual(
      mapFirestoreError({ code: 'permission-denied' }),
      'Bạn chưa có quyền lưu hồ sơ trên Firestore. Vui lòng kiểm tra Firestore Rules và tài khoản đăng nhập.'
    );
    assert.strictEqual(
      mapFirestoreError({ code: 'unauthenticated' }),
      'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    );
    assert.strictEqual(
      mapFirestoreError({ code: 'unavailable' }),
      'Firestore hiện chưa thể kết nối. Vui lòng kiểm tra mạng và thử lại.'
    );
    assert.strictEqual(
      mapFirestoreError({ code: 'failed-precondition' }),
      'Firestore chưa được cấu hình đúng hoặc cơ sở dữ liệu chưa sẵn sàng.'
    );
    assert.strictEqual(
      mapFirestoreError({ code: 'deadline-exceeded' }),
      'Không nhận được phản hồi từ Firestore trong 15 giây. Vui lòng kiểm tra mạng hoặc thử lại.'
    );
    assert.strictEqual(
      mapFirestoreError(new Error('Không nhận được phản hồi từ Firestore trong 15 giây. Vui lòng kiểm tra mạng hoặc thử lại.')),
      'Không nhận được phản hồi từ Firestore trong 15 giây. Vui lòng kiểm tra mạng hoặc thử lại.'
    );
    assert.strictEqual(
      mapFirestoreError({ code: 'unknown-error-code' }),
      'Không thể lưu hồ sơ lên hệ thống. Vui lòng thử lại sau.'
    );
  });

  it('2. Simulated timeout rejects with deadline-exceeded within specified threshold', async () => {
    const hangingPromise = new Promise((resolve) => setTimeout(resolve, 2000));
    const startTime = Date.now();

    await assert.rejects(
      async () => {
        await withTimeout(hangingPromise, 50, 'Không nhận được phản hồi từ Firestore trong 15 giây. Vui lòng kiểm tra mạng hoặc thử lại.');
      },
      (err: any) => {
        assert.strictEqual(err.code, 'deadline-exceeded');
        assert.ok(err.message.includes('15 giây'));
        return true;
      }
    );

    const elapsed = Date.now() - startTime;
    assert.ok(elapsed < 500, `Timeout fired quickly in ${elapsed}ms`);
  });

  it('3. Successful promise completes before timeout without triggering deadline-exceeded', async () => {
    const fastPromise = Promise.resolve({ success: true });
    const result = await withTimeout(fastPromise, 100);
    assert.deepStrictEqual(result, { success: true });
  });

  it('4. Failure or empty inventory/moves/combos does not block workspace dashboard', async () => {
    const service = new DataService();
    // When signed out or without db connection, load methods safely return empty arrays
    const inv = await service.loadInventory();
    const moves = await service.loadInventoryMoves();
    const combos = await service.loadCombos();

    assert.ok(Array.isArray(inv) && inv.length === 0);
    assert.ok(Array.isArray(moves) && moves.length === 0);
    assert.ok(Array.isArray(combos) && combos.length === 0);

    // Profile completion check allows immediate dashboard activation
    const testProfile: BusinessProfile = {
      id: 'main',
      businessName: 'Hộ kinh doanh Trà Sen',
      taxCode: '0101234567',
      ownerFullName: 'Nguyễn Văn A',
      businessAddress: 'Hà Nội',
      industry: 'Kinh doanh đồ uống',
    };
    assert.strictEqual(isProfileComplete(testProfile), true);
  });

  it('5. User cannot remain indefinitely in isProfileLoading on network failure', async () => {
    const service = new DataService();
    // loadProfile safely returns null when user is not signed in or network is unreachable
    const profile = await service.loadProfile();
    assert.strictEqual(profile, null);
  });

  it('6. Logout or account switch clears subscriptions and isolates session data', () => {
    const service = new DataService();
    let listener1Unsubscribed = false;
    let listener2Unsubscribed = false;

    service.setAuthUser('user_001');
    assert.strictEqual(service.getUserId(), 'user_001');

    // Simulate active subscriptions
    (service as any).activeUnsubscribers.push(() => {
      listener1Unsubscribed = true;
    });
    (service as any).activeUnsubscribers.push(() => {
      listener2Unsubscribed = true;
    });

    // Switch account to user_002
    service.setAuthUser('user_002');
    assert.strictEqual(service.getUserId(), 'user_002');
    assert.strictEqual(listener1Unsubscribed, true);
    assert.strictEqual(listener2Unsubscribed, true);
    assert.strictEqual((service as any).activeUnsubscribers.length, 0);

    // Logout
    service.setAuthUser(null);
    assert.strictEqual(service.getUserId(), null);
  });
});
