import { describe, expect, it } from 'vitest';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateInvitationDto, UpdateMembershipDto } from './clinic.dto.js';

// These checks mirror exactly what the global ValidationPipe does:
// plainToInstance + validate (with whitelist/forbidNonWhitelisted handled by
// the pipe itself).
async function errorsOf(dtoClass: new () => unknown, payload: object) {
  return validate(plainToInstance(dtoClass, payload) as object);
}

describe('UpdateMembershipDto — field validation', () => {
  // NOTE: the empty-body ("at least one of role/status") rejection is enforced
  // by ClinicsService.updateMembership (400) — class-validator's stacked
  // @ValidateIf conditions do not compose per-decorator, so the cross-field
  // rule lives in the service where it is reliable (see clinics.service.spec).
  it('accepts a role-only body', async () => {
    const errors = await errorsOf(UpdateMembershipDto, { role: 'ASSISTANT' });
    expect(errors).toHaveLength(0);
  });

  it('accepts a status-only body', async () => {
    const errors = await errorsOf(UpdateMembershipDto, { status: 'SUSPENDED' });
    expect(errors).toHaveLength(0);
  });

  it('accepts a role+status body', async () => {
    const errors = await errorsOf(UpdateMembershipDto, {
      role: 'ORTHOPHONIST',
      status: 'ACTIVE',
    });
    expect(errors).toHaveLength(0);
  });

  it('still rejects invalid enum values', async () => {
    const errors = await errorsOf(UpdateMembershipDto, { role: 'SUPERUSER' });
    expect(errors.some((e) => e.property === 'role')).toBe(true);
  });

  it('still rejects non-enum status values', async () => {
    const errors = await errorsOf(UpdateMembershipDto, { status: 'DELETED' });
    expect(errors.some((e) => e.property === 'status')).toBe(true);
  });
});

describe('CreateInvitationDto — email validation', () => {
  it('rejects non-email strings', async () => {
    const errors = await errorsOf(CreateInvitationDto, {
      email: 'not-an-email',
      role: 'ASSISTANT',
    });
    expect(errors.some((e) => e.property === 'email')).toBe(true);
  });

  it('rejects an empty email', async () => {
    const errors = await errorsOf(CreateInvitationDto, {
      email: '',
      role: 'ASSISTANT',
    });
    expect(errors.some((e) => e.property === 'email')).toBe(true);
  });

  it('accepts a valid email (normalization stays a service concern)', async () => {
    const errors = await errorsOf(CreateInvitationDto, {
      email: 'New.Member@Example.com',
      role: 'ORTHOPHONIST',
    });
    expect(errors).toHaveLength(0);
  });
});
