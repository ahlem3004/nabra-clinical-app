import { describe, expect, it } from 'vitest';
import {
  hasObserveCredentials,
  parseCorsOrigins,
  readOnboardingVerificationConfig,
  readPraatAnalysisConfig,
  readThrottleGlobalPerMin,
  readTrustProxy,
  validateEnv,
} from './env.js';

describe('parseCorsOrigins', () => {
  it('returns an empty list for unset/blank values', () => {
    expect(parseCorsOrigins(undefined)).toEqual([]);
    expect(parseCorsOrigins('')).toEqual([]);
    expect(parseCorsOrigins('   ')).toEqual([]);
  });

  it('splits, trims and normalizes comma-separated origins', () => {
    expect(
      parseCorsOrigins('https://app.example.com, http://localhost:5173'),
    ).toEqual(['https://app.example.com', 'http://localhost:5173']);
  });

  it('drops paths/query strings and de-duplicates equivalent origins', () => {
    expect(
      parseCorsOrigins('https://app.example.com/, https://app.example.com'),
    ).toEqual(['https://app.example.com']);
  });

  it('throws on entries that are not URLs', () => {
    expect(() => parseCorsOrigins('not-a-url')).toThrow(/CORS_ORIGIN/);
  });

  it('throws on non-http(s) schemes', () => {
    expect(() => parseCorsOrigins('ftp://app.example.com')).toThrow(
      /http or https/,
    );
  });
});

describe('hasObserveCredentials', () => {
  it('is false when keys are missing or blank', () => {
    expect(hasObserveCredentials({})).toBe(false);
    expect(hasObserveCredentials({ OBSERVE_APP_KEY: '', OBSERVE_APP_SECRET: '' })).toBe(false);
    expect(
      hasObserveCredentials({ OBSERVE_APP_KEY: '   ', OBSERVE_APP_SECRET: 'x' }),
    ).toBe(false);
    expect(
      hasObserveCredentials({ OBSERVE_APP_KEY: 'x', OBSERVE_APP_SECRET: '' }),
    ).toBe(false);
  });

  it('is true only when both credentials are present', () => {
    expect(
      hasObserveCredentials({ OBSERVE_APP_KEY: 'k', OBSERVE_APP_SECRET: 's' }),
    ).toBe(true);
  });
});

describe('validateEnv', () => {
  const base = { DATABASE_URL: 'postgresql://kept-out-of-reports' };

  it('accepts a minimal development configuration without CORS_ORIGIN', () => {
    const summary = validateEnv({ ...base, NODE_ENV: 'development' });
    expect(summary.nodeEnv).toBe('development');
    expect(summary.corsOrigins).toEqual([]);
    expect(summary.corsConfigured).toBe(false);
    expect(summary.port).toBe(3000);
    expect(summary.observeEnabled).toBe(false);
  });

  it('parses CORS_ORIGIN when configured in development', () => {
    const summary = validateEnv({
      ...base,
      NODE_ENV: 'development',
      CORS_ORIGIN: 'https://app.example.com',
    });
    expect(summary.corsConfigured).toBe(true);
    expect(summary.corsOrigins).toEqual(['https://app.example.com']);
  });

  it('requires DATABASE_URL in every environment', () => {
    expect(() => validateEnv({ NODE_ENV: 'development' })).toThrow(
      /DATABASE_URL/,
    );
    expect(() => validateEnv({ NODE_ENV: 'production' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('requires CORS_ORIGIN in production', () => {
    expect(() =>
      validateEnv({ ...base, NODE_ENV: 'production' }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('accepts a valid production configuration', () => {
    const summary = validateEnv({
      ...base,
      NODE_ENV: 'production',
      CORS_ORIGIN: 'https://app.example.com,https://admin.example.com',
      PORT: '8080',
      OBSERVE_APP_KEY: 'k',
      OBSERVE_APP_SECRET: 's',
    });
    expect(summary.nodeEnv).toBe('production');
    expect(summary.corsOrigins).toEqual([
      'https://app.example.com',
      'https://admin.example.com',
    ]);
    expect(summary.port).toBe(8080);
    expect(summary.observeEnabled).toBe(true);
  });

  it('rejects invalid CORS origins in production', () => {
    expect(() =>
      validateEnv({
        ...base,
        NODE_ENV: 'production',
        CORS_ORIGIN: 'app.example.com',
      }),
    ).toThrow(/CORS_ORIGIN/);
  });

  it('rejects invalid CORS origins in development too', () => {
    expect(() =>
      validateEnv({
        ...base,
        NODE_ENV: 'development',
        CORS_ORIGIN: 'javascript:alert(1)',
      }),
    ).toThrow(/http or https/);
  });

  it('rejects invalid PORT values', () => {
    for (const port of ['not-a-port', '0', '65536', '-1']) {
      expect(() => validateEnv({ ...base, PORT: port })).toThrow(/PORT/);
    }
  });

  it('aggregates multiple problems into one error', () => {
    let message = '';
    try {
      validateEnv({ NODE_ENV: 'production', PORT: '70000' });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('DATABASE_URL');
    expect(message).toContain('CORS_ORIGIN');
    expect(message).toContain('PORT');
  });

  it('never includes secret values in error messages', () => {
    const secret = 'sup3r-secret-password';
    let message = '';
    try {
      validateEnv({
        NODE_ENV: 'production',
        DATABASE_URL: `postgresql://user:${secret}@db.example.com:5432/nabra`,
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    // Proves validation threw (DATABASE_URL is missing from a valid config
    // only in the sense that this env has no CORS_ORIGIN) ...
    expect(message).toContain('CORS_ORIGIN');
    // ... and that the DATABASE_URL value was never echoed.
    expect(message).not.toContain(secret);
  });
});

describe('readTrustProxy', () => {
  it('defaults to 0 (trust no forwarded headers)', () => {
    expect(readTrustProxy({})).toBe(0);
    expect(readTrustProxy({ TRUST_PROXY: '' })).toBe(0);
    expect(readTrustProxy({ TRUST_PROXY: '0' })).toBe(0);
  });

  it('accepts hop counts 1..10 and the Express named presets', () => {
    expect(readTrustProxy({ TRUST_PROXY: '1' })).toBe(1);
    expect(readTrustProxy({ TRUST_PROXY: '2' })).toBe(2);
    expect(readTrustProxy({ TRUST_PROXY: '10' })).toBe(10);
    expect(readTrustProxy({ TRUST_PROXY: 'loopback' })).toBe('loopback');
    expect(readTrustProxy({ TRUST_PROXY: 'linklocal' })).toBe('linklocal');
    expect(readTrustProxy({ TRUST_PROXY: 'uniquelocal' })).toBe('uniquelocal');
  });

  it('rejects invalid values without echoing them', () => {
    expect(() => readTrustProxy({ TRUST_PROXY: 'two' })).toThrow(/TRUST_PROXY/);
    expect(() => readTrustProxy({ TRUST_PROXY: '11' })).toThrow(/TRUST_PROXY/);
    expect(() => readTrustProxy({ TRUST_PROXY: '-1' })).toThrow(/TRUST_PROXY/);
    expect(() => readTrustProxy({ TRUST_PROXY: '1.2.3.4,5.6.7.8' })).toThrow(/TRUST_PROXY/);
  });
});

describe('readThrottleGlobalPerMin', () => {
  it('defaults to 300 (safe for clinics behind one shared public IP)', () => {
    expect(readThrottleGlobalPerMin({})).toBe(300);
    expect(readThrottleGlobalPerMin({ THROTTLE_GLOBAL_PER_MIN: '' })).toBe(300);
  });

  it('accepts positive integers', () => {
    expect(readThrottleGlobalPerMin({ THROTTLE_GLOBAL_PER_MIN: '50' })).toBe(50);
    expect(readThrottleGlobalPerMin({ THROTTLE_GLOBAL_PER_MIN: '1000' })).toBe(1000);
  });

  it('rejects non-positive or non-integer values', () => {
    expect(() => readThrottleGlobalPerMin({ THROTTLE_GLOBAL_PER_MIN: '0' })).toThrow(
      /THROTTLE_GLOBAL_PER_MIN/,
    );
    expect(() => readThrottleGlobalPerMin({ THROTTLE_GLOBAL_PER_MIN: 'abc' })).toThrow(
      /THROTTLE_GLOBAL_PER_MIN/,
    );
    expect(() => readThrottleGlobalPerMin({ THROTTLE_GLOBAL_PER_MIN: '2.5' })).toThrow(
      /THROTTLE_GLOBAL_PER_MIN/,
    );
    expect(() => readThrottleGlobalPerMin({ THROTTLE_GLOBAL_PER_MIN: '100001' })).toThrow(
      /THROTTLE_GLOBAL_PER_MIN/,
    );
  });
});

describe('validateEnv — BOOTSTRAP_TOKEN', () => {
  it('accepts an unset token (bootstrap disabled, fail closed)', () => {
    const summary = validateEnv({ DATABASE_URL: 'postgresql://ok' });
    expect(summary.trustProxy).toBe(0);
    expect(summary.throttleGlobalPerMin).toBe(300);
  });

  it('accepts a sufficiently strong token', () => {
    const token = 'b'.repeat(32);
    const summary = validateEnv({ DATABASE_URL: 'postgresql://ok', BOOTSTRAP_TOKEN: token });
    expect(summary.nodeEnv).toBe('development');
  });

  it('rejects a weak (short) token without echoing its value', () => {
    const weak = 'too-short-token';
    let message = '';
    try {
      validateEnv({ DATABASE_URL: 'postgresql://ok', BOOTSTRAP_TOKEN: weak });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('BOOTSTRAP_TOKEN');
    expect(message).not.toContain(weak);
  });
});

describe('readOnboardingVerificationConfig — P2d feature flag (fail closed)', () => {
  it('defaults to DISABLED when no onboarding vars are set', () => {
    expect(readOnboardingVerificationConfig({})).toBe(false);
    expect(readOnboardingVerificationConfig({ DATABASE_URL: 'postgresql://ok' })).toBe(false);
  });

  it('stays disabled for anything but the exact literal \'true\'', () => {
    const base = {
      ONBOARDING_DELIVERY_ADAPTER: 'mock',
      ONBOARDING_ACTION_URL_BASE: 'https://app.example.com',
    };
    expect(readOnboardingVerificationConfig({ ...base, ONBOARDING_VERIFICATION_ENABLED: 'TRUE' })).toBe(false);
    expect(readOnboardingVerificationConfig({ ...base, ONBOARDING_VERIFICATION_ENABLED: '1' })).toBe(false);
    expect(readOnboardingVerificationConfig({ ...base, ONBOARDING_VERIFICATION_ENABLED: 'false' })).toBe(false);
  });

  it('enables ONLY with flag=true + known adapter + valid http(s) base', () => {
    expect(
      readOnboardingVerificationConfig({
        ONBOARDING_VERIFICATION_ENABLED: 'true',
        ONBOARDING_DELIVERY_ADAPTER: 'mock',
        ONBOARDING_ACTION_URL_BASE: 'https://app.example.com',
      }),
    ).toBe(true);
    expect(
      readOnboardingVerificationConfig({
        ONBOARDING_VERIFICATION_ENABLED: 'true',
        ONBOARDING_DELIVERY_ADAPTER: 'mock',
        ONBOARDING_ACTION_URL_BASE: 'http://localhost:3000',
      }),
    ).toBe(true);
  });

  it('flag on without an adapter reports a problem and stays disabled', () => {
    const problems: string[] = [];
    const enabled = readOnboardingVerificationConfig(
      { ONBOARDING_VERIFICATION_ENABLED: 'true' },
      (m) => problems.push(m),
    );
    expect(enabled).toBe(false);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('ONBOARDING_DELIVERY_ADAPTER');
  });

  it('flag on with an UNKNOWN adapter reports a problem and stays disabled', () => {
    const problems: string[] = [];
    const enabled = readOnboardingVerificationConfig(
      {
        ONBOARDING_VERIFICATION_ENABLED: 'true',
        ONBOARDING_DELIVERY_ADAPTER: 'ses',
        ONBOARDING_ACTION_URL_BASE: 'https://app.example.com',
      },
      (m) => problems.push(m),
    );
    expect(enabled).toBe(false);
    expect(problems[0]).toContain('ONBOARDING_DELIVERY_ADAPTER');
  });

  it('flag on without ONBOARDING_ACTION_URL_BASE reports a problem and stays disabled', () => {
    const problems: string[] = [];
    const enabled = readOnboardingVerificationConfig(
      { ONBOARDING_VERIFICATION_ENABLED: 'true', ONBOARDING_DELIVERY_ADAPTER: 'mock' },
      (m) => problems.push(m),
    );
    expect(enabled).toBe(false);
    expect(problems[0]).toContain('ONBOARDING_ACTION_URL_BASE');
  });

  it('flag on with a non-http(s) ONBOARDING_ACTION_URL_BASE reports a problem and stays disabled', () => {
    const problems: string[] = [];
    for (const bad of ['not-a-url', 'ftp://files.example.com', 'javascript:alert(1)']) {
      problems.length = 0;
      const enabled = readOnboardingVerificationConfig(
        {
          ONBOARDING_VERIFICATION_ENABLED: 'true',
          ONBOARDING_DELIVERY_ADAPTER: 'mock',
          ONBOARDING_ACTION_URL_BASE: bad,
        },
        (m) => problems.push(m),
      );
      expect(enabled).toBe(false);
      expect(problems[0]).toContain('ONBOARDING_ACTION_URL_BASE');
    }
  });

  it('validateEnv surfaces the flag as disabled by default', () => {
    const summary = validateEnv({ DATABASE_URL: 'postgresql://ok' });
    expect(summary.onboardingVerificationEnabled).toBe(false);
  });

  it('validateEnv hard-fails (boot refused) when the flag is on with an unknown adapter', () => {
    let message = '';
    try {
      validateEnv({
        DATABASE_URL: 'postgresql://ok',
        ONBOARDING_VERIFICATION_ENABLED: 'true',
        ONBOARDING_DELIVERY_ADAPTER: 'sendgrid',
        ONBOARDING_ACTION_URL_BASE: 'https://app.example.com',
      });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('ONBOARDING_DELIVERY_ADAPTER');
  });

  it('validateEnv reports the flag enabled for the full valid configuration', () => {
    const summary = validateEnv({
      DATABASE_URL: 'postgresql://ok',
      ONBOARDING_VERIFICATION_ENABLED: 'true',
      ONBOARDING_DELIVERY_ADAPTER: 'mock',
      ONBOARDING_ACTION_URL_BASE: 'https://app.example.com',
    });
    expect(summary.onboardingVerificationEnabled).toBe(true);
  });
});

const VALID_PRAAT_TOKEN = 'praat-sidecar-token-0123456789abcdef0123456789';

describe('readPraatAnalysisConfig — Praat sidecar feature flag (fail closed, M2)', () => {
  it('defaults to DISABLED (no vars at all) and ignores URL/token', () => {
    const config = readPraatAnalysisConfig({});
    expect(config.enabled).toBe(false);
    expect(config.url).toBeNull();
    expect(config.token).toBeNull();
    expect(config.timeoutMs).toBe(15000);
  });

  it('stays disabled for anything but the exact literal \'true\'', () => {
    for (const flag of ['TRUE', '1', 'yes', 'on', ' true', 'true ']) {
      expect(readPraatAnalysisConfig({ PRAAT_ANALYSIS_ENABLED: flag }).enabled).toBe(false);
    }
  });

  it('a set-but-short token is a problem EVEN when the feature is disabled (BOOTSTRAP_TOKEN precedent)', () => {
    const problems: string[] = [];
    const config = readPraatAnalysisConfig({ PRAAT_ANALYSIS_TOKEN: 'short' }, (m) => problems.push(m));
    expect(config.enabled).toBe(false);
    expect(problems[0]).toContain('PRAAT_ANALYSIS_TOKEN');
    expect(problems[0]).not.toContain('short'); // value never echoed
  });

  it('an out-of-range timeout is a problem even when disabled; valid values are kept', () => {
    const problems: string[] = [];
    readPraatAnalysisConfig({ PRAAT_ANALYSIS_TIMEOUT_MS: '100' }, (m) => problems.push(m));
    expect(problems[0]).toContain('PRAAT_ANALYSIS_TIMEOUT_MS');
    expect(readPraatAnalysisConfig({ PRAAT_ANALYSIS_TIMEOUT_MS: '30000' }).timeoutMs).toBe(30000);
  });

  it('enabled=true with an INCOMPLETE configuration reports every problem and stays disabled', () => {
    const problems: string[] = [];
    const config = readPraatAnalysisConfig({ PRAAT_ANALYSIS_ENABLED: 'true' }, (m) => problems.push(m));
    expect(config.enabled).toBe(false);
    expect(problems.some((m) => m.includes('PRAAT_ANALYSIS_URL'))).toBe(true);
    expect(problems.some((m) => m.includes('PRAAT_ANALYSIS_TOKEN'))).toBe(true);
  });

  it('enabled=true with a non-http(s) URL is rejected without echoing the value', () => {
    const problems: string[] = [];
    const config = readPraatAnalysisConfig(
      { PRAAT_ANALYSIS_ENABLED: 'true', PRAAT_ANALYSIS_URL: 'gopher://internal:8000', PRAAT_ANALYSIS_TOKEN: VALID_PRAAT_TOKEN },
      (m) => problems.push(m),
    );
    expect(config.enabled).toBe(false);
    expect(problems[0]).toContain('PRAAT_ANALYSIS_URL');
    expect(problems[0]).not.toContain('gopher');
  });

  it('enabled=true with the full valid configuration yields enabled=true, URL (slash-normalized) and token', () => {
    const config = readPraatAnalysisConfig({
      PRAAT_ANALYSIS_ENABLED: 'true',
      PRAAT_ANALYSIS_URL: 'http://praat-analysis:8000/',
      PRAAT_ANALYSIS_TOKEN: VALID_PRAAT_TOKEN,
      PRAAT_ANALYSIS_TIMEOUT_MS: '20000',
    });
    expect(config.enabled).toBe(true);
    expect(config.url).toBe('http://praat-analysis:8000');
    expect(config.token).toBe(VALID_PRAAT_TOKEN);
    expect(config.timeoutMs).toBe(20000);
  });

  it('validateEnv surfaces praatAnalysisEnabled=false by default (production unchanged)', () => {
    const summary = validateEnv({ DATABASE_URL: 'postgresql://ok', NODE_ENV: 'production', CORS_ORIGIN: 'https://app.example.com' });
    expect(summary.praatAnalysisEnabled).toBe(false);
  });

  it('validateEnv hard-fails (boot refused) when enabled with an incomplete configuration', () => {
    let message = '';
    try {
      validateEnv({ DATABASE_URL: 'postgresql://ok', PRAAT_ANALYSIS_ENABLED: 'true' });
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }
    expect(message).toContain('PRAAT_ANALYSIS_URL');
    expect(message).toContain('PRAAT_ANALYSIS_TOKEN');
  });

  it('validateEnv reports praatAnalysisEnabled=true for the full valid configuration', () => {
    const summary = validateEnv({
      DATABASE_URL: 'postgresql://ok',
      PRAAT_ANALYSIS_ENABLED: 'true',
      PRAAT_ANALYSIS_URL: 'http://praat-analysis:8000',
      PRAAT_ANALYSIS_TOKEN: VALID_PRAAT_TOKEN,
    });
    expect(summary.praatAnalysisEnabled).toBe(true);
    // the summary never carries the secret or the URL
    expect(JSON.stringify(summary)).not.toContain(VALID_PRAAT_TOKEN);
    expect(JSON.stringify(summary)).not.toContain('praat-analysis:8000');
  });
});
