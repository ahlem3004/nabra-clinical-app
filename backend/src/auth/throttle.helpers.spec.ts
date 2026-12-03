import { describe, expect, it } from 'vitest';
import type { ExecutionContext } from '@nestjs/common';
import {
  authAccountTracker,
  authIpSkipIf,
  authAccountSkipIf,
  isAuthIpPath,
  isLoginPath,
  normalizePathForMatching,
} from './throttle.helpers.js';

function ctxWith(path: string, req: Record<string, unknown> = {}): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ path, ...req }) }),
  } as unknown as ExecutionContext;
}

describe('auth endpoint scoping (skipIf)', () => {
  it('login, bootstrap-owner and register-owner allow unlimited attempts (not rate-limited)', () => {
    expect(isAuthIpPath('/api/auth/login')).toBe(false);
    expect(isAuthIpPath('/api/auth/bootstrap-owner')).toBe(false);
    expect(isAuthIpPath('/api/auth/register-owner')).toBe(false);
    expect(isAuthIpPath('/api/onboarding/start')).toBe(true);
    expect(isAuthIpPath('/api/onboarding/complete')).toBe(true);
    expect(isAuthIpPath('/api/patients')).toBe(false);
    expect(isAuthIpPath('/api/health')).toBe(false);
    expect(isAuthIpPath('/api/auth/status')).toBe(false);
    expect(isAuthIpPath('/api/auth/me')).toBe(false);
    expect(authIpSkipIf(ctxWith('/api/patients'))).toBe(true);
    expect(authIpSkipIf(ctxWith('/api/auth/login'))).toBe(true);
    expect(authIpSkipIf(ctxWith('/api/auth/register-owner'))).toBe(true);
    expect(authIpSkipIf(ctxWith('/api/auth/bootstrap-owner'))).toBe(true);
    expect(authIpSkipIf(ctxWith('/api/onboarding/start'))).toBe(false);
  });

  it('auth-account tier skips login so repeated attempts are allowed', () => {
    expect(isLoginPath('/api/auth/login')).toBe(false);
    expect(isLoginPath('/api/auth/bootstrap-owner')).toBe(false);
    expect(authAccountSkipIf(ctxWith('/api/auth/bootstrap-owner'))).toBe(true);
    expect(authAccountSkipIf(ctxWith('/api/auth/login'))).toBe(true);
  });
});

describe('trailing-slash regression (Express 5 matches both URL forms)', () => {
  it('normalizes trailing slashes for matching without touching the URL shape', () => {
    expect(normalizePathForMatching('/api/auth/login/')).toBe('/api/auth/login');
    expect(normalizePathForMatching('/api/auth/login///')).toBe('/api/auth/login');
    expect(normalizePathForMatching('/api/auth/login')).toBe('/api/auth/login');
    expect(normalizePathForMatching('/')).toBe('/');
    expect(normalizePathForMatching('/api/auth//login')).toBe('/api/auth//login');
  });

  it('does NOT match near-miss paths (exact endpoint matching preserved)', () => {
    expect(isAuthIpPath('/api/onboarding/start-extra')).toBe(false);
    expect(isAuthIpPath('/api/onboarding/start/')).toBe(true);
    expect(isAuthIpPath('/api/auth/login-extra')).toBe(false);
    expect(isLoginPath('/api/auth/login-extra')).toBe(false);
    expect(isAuthIpPath('/api/auth/login-extra/')).toBe(false);
    expect(isAuthIpPath('/api/auth//login')).toBe(false);
  });

  it('login and registration allow unlimited attempts in all trailing-slash forms', () => {
    for (const path of [
      '/api/auth/login',
      '/api/auth/login/',
      '/api/auth/register-owner',
      '/api/auth/register-owner/',
      '/api/auth/bootstrap-owner',
      '/api/auth/bootstrap-owner/',
    ]) {
      expect(isAuthIpPath(path)).toBe(false);
      expect(isLoginPath(path)).toBe(false);
    }
  });

  it('excluded routes stay excluded in every form', () => {
    for (const path of ['/api/auth/status', '/api/health', '/api/patients']) {
      expect(isAuthIpPath(path)).toBe(false);
      expect(isLoginPath(path)).toBe(false);
    }
  });

  it('skipIf wrappers skip auth routes (skip=true) while throttling onboarding routes', () => {
    expect(authIpSkipIf(ctxWith('/api/auth/login/'))).toBe(true);
    expect(authAccountSkipIf(ctxWith('/api/auth/login/'))).toBe(true);
    expect(authIpSkipIf(ctxWith('/api/auth/register-owner/'))).toBe(true);
    expect(authIpSkipIf(ctxWith('/api/auth/bootstrap-owner/'))).toBe(true);
    expect(authIpSkipIf(ctxWith('/api/onboarding/start/'))).toBe(false);
    expect(authIpSkipIf(ctxWith('/api/onboarding/complete/'))).toBe(false);
    expect(authIpSkipIf(ctxWith('/api/auth/status'))).toBe(true);
    expect(authIpSkipIf(ctxWith('/api/health'))).toBe(true);
    expect(authAccountSkipIf(ctxWith('/api/health'))).toBe(true);
    expect(authIpSkipIf(ctxWith('/api/patients'))).toBe(true);
  });
});

describe('authAccountTracker', () => {
  const req = (ip: string, email: unknown): Record<string, unknown> => ({
    ip,
    body: { email },
  });

  it('normalizes the email exactly like the LoginDto transform (trim + lowercase)', () => {
    expect(authAccountTracker(req('1.2.3.4', '  A@Example.COM '))).toBe('1.2.3.4|a@example.com');
  });

  it('uses a stable key for missing or non-string emails', () => {
    expect(authAccountTracker(req('1.2.3.4', undefined))).toBe('1.2.3.4|');
    expect(authAccountTracker(req('1.2.3.4', 42))).toBe('1.2.3.4|');
  });

  it('produces different trackers for different emails from the same IP', () => {
    // One client cannot consume another account's budget by rotating emails.
    const a = authAccountTracker(req('1.2.3.4', 'a@example.com'));
    const b = authAccountTracker(req('1.2.3.4', 'b@example.com'));
    expect(a).not.toBe(b);
  });

  it('produces different trackers for the same email from different IPs', () => {
    // One (IP, email) pair cannot consume another location's budget.
    const office = authAccountTracker(req('1.2.3.4', 'dr@example.com'));
    const home = authAccountTracker(req('5.6.7.8', 'dr@example.com'));
    expect(office).not.toBe(home);
  });

  it('cannot collide with the IP-only tracker for the same request', () => {
    // The account tracker appends the email to the IP; the IP-only tier uses
    // the bare normalized IP. (Storage keys are additionally prefixed with
    // the throttler name by the guard's generateKey, so records are disjoint.)
    const account = authAccountTracker(req('1.2.3.4', 'a@example.com'));
    expect(account).toBe('1.2.3.4|a@example.com');
    expect(account.startsWith('1.2.3.4|')).toBe(true);
  });

  it('normalizes IPv6 loopback consistently', () => {
    expect(authAccountTracker(req('::1', 'a@example.com'))).toBe('::1|a@example.com');
  });
});
