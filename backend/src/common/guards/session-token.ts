import type { Request } from 'express';

/**
 * Extracts the raw session token from the `sid` cookie, falling back to an
 * `Authorization: Bearer` header. Cookie takes precedence (same precedence
 * the guards have always used). Shared by SessionGuard and
 * AuthenticatedUserGuard so token extraction can never diverge.
 */
export function extractSessionToken(req: Request): string | undefined {
  const header = req.headers.cookie ?? '';
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key?.trim() === 'sid') return rest.join('=');
  }
  const auth = req.headers.authorization ?? '';
  if (auth.startsWith('Bearer ')) return auth.slice(7);
  return undefined;
}
