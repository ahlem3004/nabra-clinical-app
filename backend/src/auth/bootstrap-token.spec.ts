import { describe, expect, it } from 'vitest';
import {
  BOOTSTRAP_TOKEN_HEADER,
  bootstrapRejectedReason,
  isBootstrapGated,
  verifyBootstrapToken,
} from './bootstrap-token.js';

describe('isBootstrapGated', () => {
  it('is true when BOOTSTRAP_TOKEN is unset or blank (fail closed)', () => {
    expect(isBootstrapGated({})).toBe(true);
    expect(isBootstrapGated({ BOOTSTRAP_TOKEN: '' })).toBe(true);
    expect(isBootstrapGated({ BOOTSTRAP_TOKEN: '   ' })).toBe(true);
  });

  it('is false when a token is configured', () => {
    const token = 'a'.repeat(32);
    expect(isBootstrapGated({ BOOTSTRAP_TOKEN: token })).toBe(false);
  });
});

describe('verifyBootstrapToken', () => {
  const expected = 'x'.repeat(48);

  it('accepts the exact configured token', () => {
    expect(verifyBootstrapToken(expected, expected)).toBe(true);
  });

  it('rejects a wrong token of the same length', () => {
    expect(verifyBootstrapToken('y'.repeat(48), expected)).toBe(false);
  });

  it('rejects candidates of different length without throwing', () => {
    expect(verifyBootstrapToken('short', expected)).toBe(false);
    expect(verifyBootstrapToken(expected + 'extra', expected)).toBe(false);
    expect(verifyBootstrapToken('', expected)).toBe(false);
    expect(verifyBootstrapToken(expected, '')).toBe(false);
  });

  it('ignores surrounding whitespace on both sides', () => {
    expect(verifyBootstrapToken(`  ${expected}  `, ` ${expected} `)).toBe(true);
  });

  it('exports the lower-case header name used by the controller', () => {
    expect(BOOTSTRAP_TOKEN_HEADER).toBe('x-bootstrap-token');
  });

  it('uses one generic rejection reason for every failure mode', () => {
    expect(bootstrapRejectedReason()).toBe('Bootstrap is not available');
  });
});
