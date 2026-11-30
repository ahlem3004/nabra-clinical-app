/**
 * Pure validation for the public owner self-registration form
 * (Create Owner Account). Mirrors the backend RegisterOwnerDto exactly
 * (email format/length, password 12–128, names ≤80, clinic name ≤120) so
 * the client never submits a request the server must reject. Exported for
 * unit tests; no React imports.
 */
export interface OwnerRegistrationValues {
  clinicName: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Returns the FIRST error as an AR-i18n key, or null when the form is valid. */
export function validateOwnerRegistration(values: OwnerRegistrationValues): string | null {
  const clinicName = values.clinicName.trim();
  const firstName = values.firstName.trim();
  const lastName = values.lastName.trim();
  const email = values.email.trim();

  if (!clinicName) return 'أدخل اسم العيادة.';
  if (clinicName.length > 120) return 'اسم العيادة طويل جداً.';
  if (!firstName || !lastName) return 'أدخل الاسم الكامل.';
  if (firstName.length > 80 || lastName.length > 80) return 'الاسم طويل جداً.';
  if (!EMAIL_PATTERN.test(email) || email.length > 254) return 'أدخل بريداً إلكترونياً صالحاً.';
  if (values.password.length < 12 || values.password.length > 128)
    return 'كلمة المرور يجب أن تكون من 12 إلى 128 حرفاً.';
  return null;
}

/** Normalized payload for POST /auth/register-owner (no token, no extras). */
export function toRegistrationPayload(values: OwnerRegistrationValues): OwnerRegistrationValues {
  return {
    clinicName: values.clinicName.trim(),
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    email: values.email.trim().toLowerCase(),
    password: values.password,
  };
}
