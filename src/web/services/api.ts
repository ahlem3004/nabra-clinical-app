/**
 * NABRA backend API client.
 *
 * Uses fetch with `credentials: 'include'` so the HTTP-only `sid` cookie
 * (and the Bearer fallback) is sent on every request. The base URL is read
 * from `import.meta.env.VITE_API_BASE` and defaults to a relative `/api` path
 * so the Vite dev server proxies to the backend (see vite.config.ts) and no
 * cross-origin call to localhost is ever made from the browser.
 */

const API_BASE = (import.meta.env?.VITE_API_BASE ?? '/api').replace(/\/$/, '');

/**
 * P2h: global 401 hook. The auth store registers a handler that transitions
 * the UI to the login screen when ANY authenticated request is rejected with
 * 401 (session expired/revoked or user suspended). Login/bootstrap requests
 * are excluded — their 401 is the expected credential-rejection path, not a
 * session event.
 */
type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null): void {
  unauthorizedHandler = handler;
}

const SESSION_BEARER_KEY = 'nabra.session-bearer.v1';
let memoryBearerToken: string | null = null;

function readSessionBearerToken(): string | null {
  if (memoryBearerToken) return memoryBearerToken;
  try {
    const stored =
      typeof window !== 'undefined' && window.sessionStorage
        ? window.sessionStorage.getItem(SESSION_BEARER_KEY)
        : null;
    if (stored) {
      memoryBearerToken = stored;
      return stored;
    }
  } catch {
    // Ignore storage restriction errors in sandboxed/private browsers
  }
  return null;
}

function storeSessionBearerToken(token: string | null): void {
  memoryBearerToken = token;
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (token) {
        window.sessionStorage.setItem(SESSION_BEARER_KEY, token);
      } else {
        window.sessionStorage.removeItem(SESSION_BEARER_KEY);
      }
    }
  } catch {
    // Memory token still works for the current tab session
  }
}

export function clearSessionBearerToken(): void {
  storeSessionBearerToken(null);
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const bearer = readSessionBearerToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((init.headers as Record<string, string> | undefined) ?? {}),
  };
  if (bearer && !headers.Authorization && !headers.authorization) {
    headers.Authorization = `Bearer ${bearer}`;
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (response.ok && (path.startsWith('/auth/login') || path.startsWith('/auth/register-owner'))) {
    const headerToken = response.headers?.get?.('X-Session-Token')?.trim();
    if (headerToken) {
      storeSessionBearerToken(headerToken);
    }
  }

  if (path.startsWith('/auth/logout') && response.ok) {
    clearSessionBearerToken();
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  const body = text ? safeParse(text) : undefined;

  if (!response.ok) {
    if (response.status === 401 && !path.startsWith('/auth/login')) {
      clearSessionBearerToken();
      unauthorizedHandler?.();
    }
    const message = extractMessage(body) ?? `Request failed with ${response.status}`;
    throw new ApiError(message, response.status, body);
  }
  return body as T;
}

function safeParse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function extractMessage(body: unknown): string | undefined {
  if (body && typeof body === 'object' && 'message' in body) {
    const message = (body as { message: unknown }).message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message)) return message.join('; ');
  }
  if (typeof body === 'string' && body) return body;
  return undefined;
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, data?: unknown, headers?: Record<string, string>) =>
    request<T>(path, {
      method: 'POST',
      body: data ? JSON.stringify(data) : undefined,
      headers,
    }),
  patch: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PATCH', body: data ? JSON.stringify(data) : undefined }),
  put: <T>(path: string, data?: unknown) =>
    request<T>(path, { method: 'PUT', body: data ? JSON.stringify(data) : undefined }),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
  base: API_BASE,
};
