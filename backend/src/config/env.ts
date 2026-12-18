/**
 * Fail-fast environment validation for the backend.
 *
 * `validateEnv` runs at bootstrap (see src/main.ts) BEFORE the HTTP server is
 * created, so a misconfigured deployment refuses to start instead of coming up
 * in an unsafe state.
 *
 * Rules:
 *   - DATABASE_URL is required in every environment (PostgreSQL connection).
 *   - In production CORS_ORIGIN is required: the API must never fall back to
 *     reflecting arbitrary request origins while sending credentials.
 *   - In non-production environments CORS_ORIGIN is optional (the Vite dev
 *     proxy and preview hosts make cross-origin configuration unnecessary).
 *   - PORT, when set, must be a valid TCP port.
 *   - OBSERVE_APP_KEY / OBSERVE_APP_SECRET are optional; telemetry is enabled
 *     only when BOTH are present. Placeholder credentials are never used.
 *
 * Secrecy contract: error messages and the returned summary never contain
 * secret values (DATABASE_URL, OBSERVE_*). Only counts, booleans, ports and
 * CORS origins (public hostnames) are reported.
 */

export interface EnvSummary {
  nodeEnv: string;
  port: number;
  corsOrigins: string[];
  corsConfigured: boolean;
  observeEnabled: boolean;
  /** Express `trust proxy` value: hop count (number) or a named preset. 0 = trust none. */
  trustProxy: number | string;
  /** Global abuse-backstop rate limit: requests per client IP per minute. */
  throttleGlobalPerMin: number;
  /** P2d: true ONLY when onboarding verification is enabled with a valid
   *  delivery-adapter configuration (fail-closed — see below). */
  onboardingVerificationEnabled: boolean;
  /** Praat/Parselmouth sidecar integration (M2): true ONLY when explicitly
   *  enabled AND the sidecar configuration is complete (fail-closed). The
   *  URL/token values are NEVER surfaced here — only the boolean. */
  praatAnalysisEnabled: boolean;
}

const DEFAULT_PORT = 3000;
const DEFAULT_THROTTLE_GLOBAL_PER_MIN = 300;
const MAX_TRUST_PROXY_HOPS = 10;
const TRUST_PROXY_PRESETS = new Set(['loopback', 'linklocal', 'uniquelocal']);
const MIN_BOOTSTRAP_TOKEN_LENGTH = 32;

/**
 * Parses a comma-separated CORS_ORIGIN value into normalized origins.
 * Throws with a descriptive message (the offending entry is quoted — origins
 * are public hostnames, not secrets) when any entry is not an http(s) origin.
 */
export function parseCorsOrigins(raw: string | undefined): string[] {
  const entries = (raw ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);

  const origins = new Set<string>();
  for (const [index, entry] of entries.entries()) {
    let parsed: URL;
    try {
      parsed = new URL(entry);
    } catch {
      throw new Error(
        `CORS_ORIGIN entry #${index + 1} ("${entry}") is not a valid URL origin. Provide full origin(s) such as https://app.example.com, comma-separated.`,
      );
    }
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(
        `CORS_ORIGIN entry #${index + 1} ("${entry}") must use the http or https scheme.`,
      );
    }
    // Normalize to scheme + host + optional port, dropping any path/query.
    origins.add(parsed.origin);
  }

  return [...origins];
}

/**
 * True only when BOTH Observe credentials are configured. The summary/error
 * surface reports this as a boolean — key values are never read outside.
 */
export function hasObserveCredentials(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return Boolean(env.OBSERVE_APP_KEY?.trim() && env.OBSERVE_APP_SECRET?.trim());
}

/**
 * Parses TRUST_PROXY for Express `app.set('trust proxy', ...)`.
 * - "0" (or unset) → 0: forwarded headers are ignored; req.ip is the socket
 *   address. This is the safe default so X-Forwarded-For can never be spoofed.
 * - A hop count 1..10 for deployments behind that many trusted proxies.
 * - One of Express's named presets: loopback | linklocal | uniquelocal.
 * Throws (no value echoed) when the value is not one of these.
 */
export function readTrustProxy(env: NodeJS.ProcessEnv = process.env): number | string {
  const raw = env.TRUST_PROXY?.trim();
  if (!raw) return 0;
  if (TRUST_PROXY_PRESETS.has(raw)) return raw;
  if (/^\d{1,2}$/.test(raw)) {
    const hops = Number(raw);
    if (hops >= 0 && hops <= MAX_TRUST_PROXY_HOPS) return hops;
  }
  throw new Error(
    `TRUST_PROXY must be a hop count between 0 and ${MAX_TRUST_PROXY_HOPS}, or one of: loopback, linklocal, uniquelocal.`,
  );
}

/**
 * Parses THROTTLE_GLOBAL_PER_MIN (requests per client IP per minute for the
 * global abuse-backstop throttler). Defaults to 300 — high enough that a
 * clinic sharing one public egress IP is never throttled by normal use.
 */
export function readThrottleGlobalPerMin(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.THROTTLE_GLOBAL_PER_MIN?.trim();
  if (!raw) return DEFAULT_THROTTLE_GLOBAL_PER_MIN;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100_000) {
    throw new Error('THROTTLE_GLOBAL_PER_MIN must be an integer between 1 and 100000.');
  }
  return parsed;
}

const MIN_PRAAT_TOKEN_LENGTH = 32;
const DEFAULT_PRAAT_TIMEOUT_MS = 15000;

export interface PraatAnalysisConfig {
  enabled: boolean;
  /** Sidecar base URL (internal network only, e.g. http://praat-analysis:8000). */
  url: string | null;
  /** Service token shared with the sidecar (never logged, never echoed). */
  token: string | null;
  timeoutMs: number;
}

/**
 * Praat-analysis sidecar configuration (M2, fail closed).
 *
 * DISABLED BY DEFAULT: PRAAT_ANALYSIS_ENABLED must be the exact literal
 * 'true'. Enabling requires the COMPLETE configuration — base URL (http/https)
 * and a ≥32-char service token — otherwise validation reports problems and
 * boot is refused, so a half-configured deployment can never silently
 * half-enable the feature. TOKEN/PRAAT_ANALYSIS_URL values are never echoed;
 * problems describe the rule, not the value. A set-but-short token is a
 * problem even when the feature is disabled (same precedent as BOOTSTRAP_TOKEN).
 */
export function readPraatAnalysisConfig(
  env: NodeJS.ProcessEnv = process.env,
  reportProblem: (message: string) => void = () => undefined,
): PraatAnalysisConfig {
  const flag = env.PRAAT_ANALYSIS_ENABLED?.trim();
  const rawUrl: string | null = env.PRAAT_ANALYSIS_URL?.trim() || null;
  const rawToken: string | null = env.PRAAT_ANALYSIS_TOKEN?.trim() || null;

  let timeoutMs = DEFAULT_PRAAT_TIMEOUT_MS;
  const timeoutRaw = env.PRAAT_ANALYSIS_TIMEOUT_MS?.trim();
  if (timeoutRaw) {
    const parsed = Number(timeoutRaw);
    if (!Number.isInteger(parsed) || parsed < 1000 || parsed > 60_000) {
      reportProblem('PRAAT_ANALYSIS_TIMEOUT_MS must be an integer between 1000 and 60000.');
    } else {
      timeoutMs = parsed;
    }
  }

  if (rawToken && rawToken.length < MIN_PRAAT_TOKEN_LENGTH) {
    reportProblem(
      `PRAAT_ANALYSIS_TOKEN must be at least ${MIN_PRAAT_TOKEN_LENGTH} characters (generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))").`,
    );
  }

  if (flag !== 'true') {
    // Disabled: URL/token are intentionally ignored (never surfaced).
    return { enabled: false, url: null, token: null, timeoutMs };
  }

  let url: string | null = null;
  if (!rawUrl) {
    reportProblem('PRAAT_ANALYSIS_ENABLED=true requires PRAAT_ANALYSIS_URL (internal base URL of the Praat sidecar, e.g. http://praat-analysis:8000).');
  } else {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') throw new Error('bad scheme');
      url = rawUrl.replace(/\/+$/, '');
    } catch {
      reportProblem('PRAAT_ANALYSIS_URL must be a valid http(s) URL (internal base URL of the Praat sidecar).');
    }
  }

  if (!rawToken) {
    reportProblem('PRAAT_ANALYSIS_ENABLED=true requires PRAAT_ANALYSIS_TOKEN (>= 32 characters, shared with the sidecar).');
  }

  const complete = url !== null && rawToken !== null && rawToken.length >= MIN_PRAAT_TOKEN_LENGTH;
  if (!complete) return { enabled: false, url: null, token: null, timeoutMs };
  return { enabled: true, url, token: rawToken, timeoutMs };
}

/**
 * Validates required backend configuration and returns a non-secret summary.
 * Throws a single aggregated Error when validation fails; the message lists
 * every problem so misconfigurations are fixed in one pass.
 */
export function validateEnv(env: NodeJS.ProcessEnv = process.env): EnvSummary {
  const problems: string[] = [];

  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    problems.push('DATABASE_URL is required (PostgreSQL connection string).');
  }

  const nodeEnv = env.NODE_ENV?.trim() || 'development';
  const isProduction = nodeEnv === 'production';

  let corsOrigins: string[] = [];
  const corsRaw = env.CORS_ORIGIN?.trim();
  if (corsRaw) {
    try {
      corsOrigins = parseCorsOrigins(corsRaw);
    } catch (error) {
      problems.push(
        error instanceof Error ? error.message : 'CORS_ORIGIN is invalid.',
      );
    }
  } else if (isProduction) {
    problems.push(
      'CORS_ORIGIN is required in production (comma-separated frontend origin(s)); the permissive development fallback is disabled.',
    );
  }

  let port = DEFAULT_PORT;
  const portRaw = env.PORT?.trim();
  if (portRaw) {
    const parsed = Number(portRaw);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 65535) {
      problems.push('PORT must be an integer between 1 and 65535.');
    } else {
      port = parsed;
    }
  }

  let trustProxy: number | string = 0;
  try {
    trustProxy = readTrustProxy(env);
  } catch (error) {
    problems.push(error instanceof Error ? error.message : 'TRUST_PROXY is invalid.');
  }

  let throttleGlobalPerMin = DEFAULT_THROTTLE_GLOBAL_PER_MIN;
  try {
    throttleGlobalPerMin = readThrottleGlobalPerMin(env);
  } catch (error) {
    problems.push(
      error instanceof Error ? error.message : 'THROTTLE_GLOBAL_PER_MIN is invalid.',
    );
  }

  // Optional deployment-time secret gating POST /api/auth/bootstrap-owner.
  // Unset/empty = bootstrap disabled (fail closed). When set, require real
  // entropy; the value itself is never echoed.
  const bootstrapToken = env.BOOTSTRAP_TOKEN?.trim();
  if (bootstrapToken && bootstrapToken.length < MIN_BOOTSTRAP_TOKEN_LENGTH) {
    problems.push(
      `BOOTSTRAP_TOKEN must be at least ${MIN_BOOTSTRAP_TOKEN_LENGTH} characters (generate one with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))").`,
    );
  }

  // P2d: onboarding verification is DISABLED BY DEFAULT (fail closed). The
  // /api/onboarding/* routes are only REGISTERED when both the feature flag is
  // explicitly 'true' AND a known delivery adapter is configured — an
  // environment without an explicitly configured (approved) delivery
  // implementation can never activate the feature. 'mock' (the P2g in-memory
  // MockMailer, no network, no real email) is the only adapter key known to
  // this build; a real provider key becomes available only together with a
  // real MailerPort implementation. No secret values are echoed.
  const onboardingVerificationEnabled = readOnboardingVerificationConfig(env, (message) =>
    problems.push(message),
  );

  // M2: Praat/Parselmouth sidecar (DISABLED by default; fail closed — see
  // readPraatAnalysisConfig). Incomplete configuration refuses boot.
  const praatConfig = readPraatAnalysisConfig(env, (message) => problems.push(message));

  if (problems.length > 0) {
    throw new Error(
      `Environment validation failed:\n  - ${problems.join('\n  - ')}`,
    );
  }

  return Object.freeze({
    nodeEnv,
    port,
    corsOrigins,
    corsConfigured: corsOrigins.length > 0,
    observeEnabled: hasObserveCredentials(env),
    trustProxy,
    throttleGlobalPerMin,
    onboardingVerificationEnabled,
    praatAnalysisEnabled: praatConfig.enabled,
  });
}

const ONBOARDING_DELIVERY_ADAPTERS = new Set(['mock']);

/**
 * P2d feature-flag configuration (fail closed).
 *
 * Enabled ONLY when ONBOARDING_VERIFICATION_ENABLED === 'true' AND
 * ONBOARDING_DELIVERY_ADAPTER names a known adapter. Any other combination is
 * disabled; an invalid adapter VALUE with the flag on is a hard validation
 * problem (boot refused), so a typo can never silently activate or deactivate
 * the flow. ONBOARDING_ACTION_URL_BASE is required when enabled and must be a
 * valid http(s) origin (it prefixes the single-use verification links).
 */
export function readOnboardingVerificationConfig(
  env: NodeJS.ProcessEnv = process.env,
  reportProblem: (message: string) => void = () => undefined,
): boolean {
  const flag = env.ONBOARDING_VERIFICATION_ENABLED?.trim();
  if (flag !== 'true') return false;

  const adapter = env.ONBOARDING_DELIVERY_ADAPTER?.trim();
  if (!adapter) {
    reportProblem(
      'ONBOARDING_VERIFICATION_ENABLED=true requires ONBOARDING_DELIVERY_ADAPTER (known adapters: mock).',
    );
    return false;
  }
  if (!ONBOARDING_DELIVERY_ADAPTERS.has(adapter)) {
    reportProblem(
      `ONBOARDING_DELIVERY_ADAPTER "${adapter}" is not a known adapter (known adapters: mock).`,
    );
    return false;
  }

  const base = env.ONBOARDING_ACTION_URL_BASE?.trim();
  if (!base) {
    reportProblem(
      'ONBOARDING_VERIFICATION_ENABLED=true requires ONBOARDING_ACTION_URL_BASE (http(s) origin used to build verification links).',
    );
    return false;
  }
  try {
    const parsed = new URL(base);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error('bad scheme');
    }
  } catch {
    reportProblem(
      'ONBOARDING_ACTION_URL_BASE must be a valid http(s) origin (e.g. https://app.example.com).',
    );
    return false;
  }
  return true;
}

/**
 * Phase 2.2-B feature flag (fail closed): the unified clinical-sign workflow
 * (65-sign registry, 12-stage fiche, D01–D07 profiling) is registered ONLY
 * when UNIFIED_CLINICAL_WORKFLOW_ENABLED === 'true'. In a default deployment
 * the routes do not exist at all. Clinical use additionally requires the
 * activation/validation gates of later phases; enabling the flag alone makes
 * the technical workflow reachable, it never validates any clinical content.
 */
export function readUnifiedClinicalWorkflowConfig(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  return env.UNIFIED_CLINICAL_WORKFLOW_ENABLED?.trim() === 'true';
}
