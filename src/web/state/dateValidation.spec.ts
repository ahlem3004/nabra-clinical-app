import { describe, expect, it } from 'vitest';
import {
  finalizeDateInput,
  formatDateInput,
  isValidIsoDate,
  validateDateField,
} from './dateValidation';

describe('dateValidation — strict YYYY-MM-DD calendar format', () => {
  it('accepts valid YYYY-MM-DD calendar dates', () => {
    expect(isValidIsoDate('1990-05-14')).toBe(true);
    expect(isValidIsoDate('2024-02-29')).toBe(true); // leap year
    expect(isValidIsoDate('2026-12-03')).toBe(true);
  });

  it('rejects non-YYYY-MM-DD formats and non-calendar dates', () => {
    expect(isValidIsoDate('14/05/1990')).toBe(false);
    expect(isValidIsoDate('1990-5-14')).toBe(false);
    expect(isValidIsoDate('2025-02-29')).toBe(false); // non-leap year
    expect(isValidIsoDate('2025-04-31')).toBe(false); // April has 30 days
    expect(isValidIsoDate('2025-13-01')).toBe(false);
    expect(isValidIsoDate('1850-01-01')).toBe(false); // out of bounds
    expect(isValidIsoDate('abc')).toBe(false);
  });

  it('rejects future dates when allowFuture is false', () => {
    const fixedToday = new Date(2026, 11, 3); // 2026-12-03
    expect(isValidIsoDate('2026-12-03', { allowFuture: false, today: fixedToday })).toBe(true);
    expect(isValidIsoDate('2026-12-04', { allowFuture: false, today: fixedToday })).toBe(false);
    expect(
      validateDateField('2026-12-04', { allowFuture: false, today: fixedToday }),
    ).toBe('تاريخ الميلاد لا يمكن أن يكون في المستقبل.');
  });

  it('returns null for empty optional dates and format error for invalid non-empty values', () => {
    expect(validateDateField('')).toBeNull();
    expect(validateDateField('2026-99-99')).toContain('YYYY-MM-DD');
  });

  it('auto-formats typed digits, Arabic digits, and slash separators into YYYY-MM-DD', () => {
    expect(formatDateInput('1990', '199')).toBe('1990-');
    expect(formatDateInput('199005', '1990-0')).toBe('1990-05-');
    expect(formatDateInput('19900514', '1990-05-1')).toBe('1990-05-14');
    expect(formatDateInput('١٩٩٠٠٥١٤', '')).toBe('1990-05-14');
    expect(formatDateInput('1990/05/14', '')).toBe('1990-05-14');
    expect(formatDateInput('1990-5-', '1990-5')).toBe('1990-05-');
    // Backspace removes hyphen instead of getting stuck:
    expect(formatDateInput('1990', '1990-')).toBe('1990');
    expect(finalizeDateInput('1990-5-4')).toBe('1990-05-04');
    expect(finalizeDateInput('1990-')).toBe('1990');
  });
});
