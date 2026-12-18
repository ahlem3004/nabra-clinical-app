export const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export interface DateValidationOptions {
  allowFuture?: boolean;
  minYear?: number;
  maxYear?: number;
  today?: Date;
}

const ARABIC_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
};

function toAsciiDigits(raw: string): string {
  return raw.replace(/[٠-٩۰-۹]/g, (ch) => ARABIC_DIGITS[ch] ?? ch);
}

/**
 * Auto-formats date input into `YYYY-MM-DD` as the user types digits (also
 * supporting Arabic/Persian numerals, `/` or `.` separators, and single-digit
 * month/day entries followed by `-`), without trapping Backspace on hyphens.
 */
export function formatDateInput(raw: string, prev = ''): string {
  const normalized = toAsciiDigits(raw)
    .replace(/[/. \t]/g, '-')
    .replace(/[^\d-]/g, '');

  const rawDigits = normalized.replace(/\D/g, '');
  const prevDigits = toAsciiDigits(prev).replace(/\D/g, '');
  const isDeleting =
    rawDigits.length < prevDigits.length ||
    (rawDigits.length === prevDigits.length && normalized.length < prev.length && prev.endsWith('-'));

  // Handle explicit `YYYY-M-` -> `YYYY-0M-` when user types a separator after a 1-digit month.
  const singleMonthMatch = /^(\d{4})-(\d)-$/.exec(normalized);
  if (!isDeleting && singleMonthMatch) {
    return `${singleMonthMatch[1]}-0${singleMonthMatch[2]}-`;
  }

  // Handle pasted/typed segmented dates like `1990-5-4` when hyphens already separate parts.
  const segmented = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(normalized);
  if (segmented) {
    const [, y, m, d] = segmented;
    return `${y}-${m}-${d}`.slice(0, 10);
  }

  if (isDeleting) {
    return normalized.replace(/-{2,}/g, '-').slice(0, 10);
  }

  const digits = normalized.replace(/\D/g, '').slice(0, 8);
  if (digits.length < 4) return digits;
  if (digits.length === 4) return `${digits}-`;
  if (digits.length === 5) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  if (digits.length === 6) return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-`;
  return `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`;
}

/**
 * Normalizes single-digit months/days on blur (`1990-5-4` -> `1990-05-04`)
 * and strips dangling trailing hyphens (`1990-` -> `1990`).
 */
export function finalizeDateInput(raw: string): string {
  const normalized = toAsciiDigits(raw).trim().replace(/[/. \t]/g, '-');
  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(normalized);
  if (match) {
    const [, y, m, d] = match;
    return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
  }
  return normalized.replace(/-+$/, '');
}

/**
 * Checks whether `raw` is a real calendar date in strict `YYYY-MM-DD` format.
 * Rejects partial values, slashes (`DD/MM/YYYY`), month 13, Feb 30, and
 * optionally future dates (e.g. patient date of birth).
 */
export function isValidIsoDate(
  raw: string,
  options: DateValidationOptions = {},
): boolean {
  const trimmed = raw.trim();
  if (!ISO_DATE_PATTERN.test(trimmed)) return false;

  const [yearStr, monthStr, dayStr] = trimmed.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);

  const minYear = options.minYear ?? 1900;
  const maxYear = options.maxYear ?? 2100;
  if (year < minYear || year > maxYear) return false;
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return false;
  }

  if (options.allowFuture === false) {
    const now = options.today ?? new Date();
    const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    if (trimmed > todayIso) return false;
  }

  return true;
}

export function validateDateField(
  raw: string,
  options: DateValidationOptions & { required?: boolean; futureMessage?: string } = {},
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  if (!isValidIsoDate(trimmed, { ...options, allowFuture: true })) {
    return 'يرجى إدخال التاريخ بصيغة صحيحة: YYYY-MM-DD (مثال: 1990-05-14).';
  }
  if (options.allowFuture === false && !isValidIsoDate(trimmed, options)) {
    return options.futureMessage ?? 'تاريخ الميلاد لا يمكن أن يكون في المستقبل.';
  }
  return null;
}

/**
 * Computes a human-readable age label from an ISO `YYYY-MM-DD` birth date,
 * relative to `today`. Pure and deterministic (the date comes from the
 * caller) so it can be safely unit-tested and displayed live in the form.
 *
 * Rules:
 * - Returns '' for empty or not-yet-complete input (never '0');
 * - Full years plus the remaining months ("٤٢ سنة و 5 أشهر" rendered by the
 *   caller via translation keys — this helper returns only the numbers);
 * - Never invents an age: invalid or future dates return '' (the field's
 *   format error already covers them).
 */
export interface AgeParts {
  years: number;
  months: number;
}

export function computeAgeParts(
  birthDate: string,
  today: Date = new Date(),
): AgeParts | null {
  const trimmed = birthDate.trim();
  if (!ISO_DATE_PATTERN.test(trimmed)) return null;
  const [yearStr, monthStr, dayStr] = trimmed.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) {
    return null;
  }
  if (parsed.getTime() > Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) {
    return null; // future birth date — no age shown (validation flags it)
  }

  let years = today.getFullYear() - year;
  let months = today.getMonth() + 1 - month;
  if (today.getDate() < day) months -= 1;
  if (months < 0) {
    years -= 1;
    months += 12;
  }
  if (years < 0) return null;
  return { years, months };
}
