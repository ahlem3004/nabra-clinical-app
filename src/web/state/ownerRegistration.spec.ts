/**
 * Pure validation for the public owner self-registration form
 * ("Create Owner Account"). Client-side mirror of RegisterOwnerDto.
 */
import { describe, expect, it } from 'vitest';
import { toRegistrationPayload, validateOwnerRegistration } from './ownerRegistration';

const VALID = {
  clinicName: 'عيادة النطق والتخاطب',
  firstName: 'نادية',
  lastName: 'بن علي',
  email: 'owner@example.com',
  password: 'correct-horse-battery',
};

describe('validateOwnerRegistration (client mirror of RegisterOwnerDto)', () => {
  it('accepts a complete valid form', () => {
    expect(validateOwnerRegistration(VALID)).toBeNull();
  });

  it('rejects blank/missing clinic name and an overlong one', () => {
    expect(validateOwnerRegistration({ ...VALID, clinicName: '   ' })).toBe('أدخل اسم العيادة.');
    expect(validateOwnerRegistration({ ...VALID, clinicName: 'x'.repeat(121) })).toBe(
      'اسم العيادة طويل جداً.',
    );
  });

  it('rejects missing first or last name (and overlong names)', () => {
    expect(validateOwnerRegistration({ ...VALID, firstName: '' })).toBe('أدخل الاسم الكامل.');
    expect(validateOwnerRegistration({ ...VALID, lastName: '  ' })).toBe('أدخل الاسم الكامل.');
    expect(validateOwnerRegistration({ ...VALID, firstName: 'x'.repeat(81) })).toBe('الاسم طويل جداً.');
  });

  it('rejects malformed or overlong emails', () => {
    expect(validateOwnerRegistration({ ...VALID, email: 'not-an-email' })).toBe(
      'أدخل بريداً إلكترونياً صالحاً.',
    );
    expect(validateOwnerRegistration({ ...VALID, email: 'user@' })).toBe('أدخل بريداً إلكترونياً صالحاً.');
    expect(validateOwnerRegistration({ ...VALID, email: `u@${'x'.repeat(250)}.com` })).toBe(
      'أدخل بريداً إلكترونياً صالحاً.',
    );
  });

  it('rejects passwords shorter than 12 or longer than 128 characters', () => {
    expect(validateOwnerRegistration({ ...VALID, password: 'short-pass' })).toBe(
      'كلمة المرور يجب أن تكون من 12 إلى 128 حرفاً.',
    );
    expect(validateOwnerRegistration({ ...VALID, password: 'x'.repeat(129) })).toBe(
      'كلمة المرور يجب أن تكون من 12 إلى 128 حرفاً.',
    );
    expect(validateOwnerRegistration({ ...VALID, password: 'x'.repeat(128) })).toBeNull();
  });

  it('toRegistrationPayload trims all fields and lowercases the email (no extras sent)', () => {
    const payload = toRegistrationPayload({
      clinicName: '  Clinic Sfax  ',
      firstName: ' Amine ',
      lastName: 'Trabelsi ',
      email: '  Amine.TRABELSI@Example.COM ',
      password: 'correct-horse-battery',
    });
    expect(payload).toEqual({
      clinicName: 'Clinic Sfax',
      firstName: 'Amine',
      lastName: 'Trabelsi',
      email: 'amine.trabelsi@example.com',
      password: 'correct-horse-battery',
    });
    expect(Object.keys(payload).sort()).toEqual(
      ['clinicName', 'email', 'firstName', 'lastName', 'password'].sort(),
    );
  });
});
