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
