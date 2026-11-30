/**
 * RegisterOwnerDto — HTTP validation-pipe parity tests.
 *
 * The supertest e2e harness does not run main.ts, so the GLOBAL pipe
 * (whitelist + forbidNonWhitelisted) is not exercised over HTTP there. These
 * tests run plainToInstance + validate with the SAME options main.ts configures,
 * proving:
 *  - valid registrations validate;
 *  - every invalid input (bad email, short/long password, missing/blank names,
 *    overlong clinic name) is rejected with the right message list;
 *  - forbidden fields (role, clinicId, membershipId, ownerUserId) REJECT the
 *    whole request (forbidNonWhitelisted) — the public endpoint can never be
 *    talked into another role or into joining an existing clinic;
 *  - email normalization (trim + lowercase) happens at transform time, so
 *    'USER@Example.COM ' and 'user@example.com' are the same account.
 */
import 'reflect-metadata';
import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { RegisterOwnerDto } from './dto/register-owner.dto.js';

async function validateBody(body: Record<string, unknown>) {
  const dto = plainToInstance(RegisterOwnerDto, body, {
    exposeDefaultValues: true,
    enableImplicitConversion: false,
  });
  return { dto, errors: await validate(dto, { whitelist: true, forbidNonWhitelisted: true }) };
}

const VALID = {
  email: 'New.Owner@Example.COM ',
  password: 'correct-horse-battery-staple',
  firstName: '  Nadia  ',
  lastName: 'Benali',
  clinicName: 'Cabinet Ortho Speech',
};

describe('RegisterOwnerDto (HTTP validation pipe parity)', () => {
  it('a valid registration validates, normalized (email lowercased/trimmed, names trimmed)', async () => {
    const { dto, errors } = await validateBody(VALID);
    expect(errors).toHaveLength(0);
    expect(dto.email).toBe('new.owner@example.com');
    expect(dto.firstName).toBe('Nadia');
    expect(dto.lastName).toBe('Benali');
    expect(dto.clinicName).toBe('Cabinet Ortho Speech');
  });

  it('rejects an invalid email', async () => {
    const { errors } = await validateBody({ ...VALID, email: 'not-an-email' });
    expect(errors.map((e) => e.property)).toContain('email');
  });

  it('rejects a password shorter than 12 or longer than 128 characters', async () => {
    const short = await validateBody({ ...VALID, password: 'short-pass' });
    expect(short.errors.map((e) => e.property)).toContain('password');
    const long = await validateBody({ ...VALID, password: 'x'.repeat(129) });
    expect(long.errors.map((e) => e.property)).toContain('password');
  });

  it('rejects blank/missing first or last name and an overlong clinic name', async () => {
    const blankFirst = await validateBody({ ...VALID, firstName: '   ' });
    expect(blankFirst.errors.map((e) => e.property)).toContain('firstName');
    const missingLast = await validateBody({ ...VALID, lastName: undefined });
    expect(missingLast.errors.map((e) => e.property)).toContain('lastName');
    const longClinic = await validateBody({ ...VALID, clinicName: 'x'.repeat(121) });
    expect(longClinic.errors.map((e) => e.property)).toContain('clinicName');
  });

  it('FORBIDDEN fields (role / clinicId / membershipId / ownerUserId) reject the request entirely', async () => {
    for (const smuggled of [
      { role: 'ADMIN' },
      { role: 'OWNER', clinicId: '3f2504e0-4f89-11d3-9a0c-0305e82c3301' },
      { membershipId: '3f2504e0-4f89-11d3-9a0c-0305e82c3302' },
      { ownerUserId: '3f2504e0-4f89-11d3-9a0c-0305e82c3303' },
    ]) {
      const { errors } = await validateBody({ ...VALID, ...smuggled });
      const properties = errors.map((e) => e.property);
      // forbidNonWhitelisted surfaces the unknown property itself as an error.
      expect(
        properties.some((p) => Object.keys(smuggled).includes(p)),
        `smuggled ${JSON.stringify(Object.keys(smuggled))} must be reported`,
      ).toBe(true);
    }
  });

  it('the DTO declares ONLY the five allowed properties (structural guarantee)', () => {
    const instance = plainToInstance(RegisterOwnerDto, {});
    expect(Object.keys(instance).sort()).toEqual(
      ['clinicName', 'email', 'firstName', 'lastName', 'password'].sort(),
    );
  });
});
