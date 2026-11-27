import { describe, expect, it } from 'vitest';
import { canGrantRole, canManageMembership, ROLE_RANK } from './role-rank.js';

describe('ROLE_RANK', () => {
  it('defines the approved explicit ranking (never enum order)', () => {
    expect(ROLE_RANK).toEqual({
      OWNER: 3,
      ADMIN: 2,
      ORTHOPHONIST: 1,
      ASSISTANT: 0,
    });
  });
});

describe('canGrantRole (invitation creation / role assignment)', () => {
  it('OWNER may grant ADMIN, ORTHOPHONIST and ASSISTANT', () => {
    expect(canGrantRole('OWNER', 'ADMIN')).toBe(true);
    expect(canGrantRole('OWNER', 'ORTHOPHONIST')).toBe(true);
    expect(canGrantRole('OWNER', 'ASSISTANT')).toBe(true);
  });

  it('OWNER may NOT grant OWNER (ownership transfer is the only path)', () => {
    expect(canGrantRole('OWNER', 'OWNER')).toBe(false);
  });

  it('ADMIN may grant ORTHOPHONIST and ASSISTANT only', () => {
    expect(canGrantRole('ADMIN', 'ORTHOPHONIST')).toBe(true);
    expect(canGrantRole('ADMIN', 'ASSISTANT')).toBe(true);
    expect(canGrantRole('ADMIN', 'ADMIN')).toBe(false);
    expect(canGrantRole('ADMIN', 'OWNER')).toBe(false);
  });

  it('clinical roles cannot grant anything', () => {
    for (const actor of ['ORTHOPHONIST', 'ASSISTANT']) {
      for (const role of ['OWNER', 'ADMIN', 'ORTHOPHONIST', 'ASSISTANT'] as const) {
        expect(canGrantRole(actor, role)).toBe(false);
      }
    }
  });

  it('rejects unknown roles defensively', () => {
    expect(canGrantRole('SUPERADMIN', 'ASSISTANT')).toBe(false);
    expect(canGrantRole('OWNER', 'MAYOR' as never)).toBe(false);
  });
});

describe('canManageMembership (role/status changes on existing members)', () => {
  it('OWNER may manage ADMIN, ORTHOPHONIST and ASSISTANT', () => {
    expect(canManageMembership('OWNER', 'ADMIN')).toBe(true);
    expect(canManageMembership('OWNER', 'ORTHOPHONIST')).toBe(true);
    expect(canManageMembership('OWNER', 'ASSISTANT')).toBe(true);
  });

  it('OWNER may NOT manage another OWNER (transfer endpoint only)', () => {
    expect(canManageMembership('OWNER', 'OWNER')).toBe(false);
  });

  it('ADMIN may manage ORTHOPHONIST and ASSISTANT only', () => {
    expect(canManageMembership('ADMIN', 'ORTHOPHONIST')).toBe(true);
    expect(canManageMembership('ADMIN', 'ASSISTANT')).toBe(true);
    expect(canManageMembership('ADMIN', 'ADMIN')).toBe(false);
    expect(canManageMembership('ADMIN', 'OWNER')).toBe(false);
  });

  it('self-modification is impossible (equal rank is not strictly below)', () => {
    for (const role of ['OWNER', 'ADMIN', 'ORTHOPHONIST', 'ASSISTANT'] as const) {
      expect(canManageMembership(role, role)).toBe(false);
    }
  });

  it('clinical roles cannot manage any membership', () => {
    for (const actor of ['ORTHOPHONIST', 'ASSISTANT']) {
      for (const role of ['OWNER', 'ADMIN', 'ORTHOPHONIST', 'ASSISTANT'] as const) {
        expect(canManageMembership(actor, role)).toBe(false);
      }
    }
  });

  it('rejects unknown roles defensively', () => {
    expect(canManageMembership('SYSTEM', 'ASSISTANT')).toBe(false);
    expect(canManageMembership('OWNER', 'GHOST' as never)).toBe(false);
  });
});
