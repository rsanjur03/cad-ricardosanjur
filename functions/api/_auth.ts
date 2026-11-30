import type { CfEnv } from './_types';

export interface AccessUser {
  email: string;
  userPrefix: string;
  jwtVerified: boolean;
}

interface JwkKey {
  kid?: string;
  kty: string;
  n?: string;
  e?: string;
  alg?: string;
}

let cachedCerts: { domain: string; fetchedAt: number; keys: JwkKey[] } | null = null;

function base64UrlToUint8Array(b64u: string): Uint8Array<ArrayBuffer> {
  const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
  const bin = atob(b64 + pad);
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

function decodeJwtPart<T>(b64u: string): T | null {
  try {
    const bytes = base64UrlToUint8Array(b64u);
    return JSON.parse(new TextDecoder().decode(bytes)) as T;
  } catch {
    return null;
  }
}

async function fetchAccessJwks(teamDomain: string): Promise<JwkKey[]> {
  const cleanDomain = teamDomain.replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const now = Date.now();
  if (cachedCerts && cachedCerts.domain === cleanDomain && now - cachedCerts.fetchedAt < 30 * 60 * 1000) {
    return cachedCerts.keys;
  }
  const res = await fetch(`https://${cleanDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error(`Failed to fetch Cloudflare Access certs (${res.status})`);
  const data = (await res.json()) as { keys?: JwkKey[] };
  const keys = Array.isArray(data.keys) ? data.keys : [];
  cachedCerts = { domain: cleanDomain, fetchedAt: now, keys };
  return keys;
}

async function verifyCloudflareAccessJwt(
  token: string,
  teamDomain: string,
  expectedAud: string
): Promise<{ email: string } | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;

  const header = decodeJwtPart<{ kid?: string; alg?: string }>(headerB64);
  const payload = decodeJwtPart<{
    email?: string;
    aud?: string | string[];
    exp?: number;
    iss?: string;
  }>(payloadB64);
  if (!header || !payload || !payload.email) return null;

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.exp && payload.exp < nowSec) return null;

  const audList = Array.isArray(payload.aud) ? payload.aud : [payload.aud || ''];
  if (!audList.includes(expectedAud)) return null;

  const keys = await fetchAccessJwks(teamDomain);
  const jwk = keys.find((k) => !header.kid || k.kid === header.kid);
  if (!jwk) return null;

  const cryptoKey = await crypto.subtle.importKey(
    'jwk',
    jwk as JsonWebKey,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  );

  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const signature = base64UrlToUint8Array(sigB64);
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    signature,
    signingInput
  );
  return valid ? { email: payload.email.trim().toLowerCase() } : null;
}

export function sanitizeUserPrefix(email: string): string {
  return email
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '_')
    .slice(0, 120);
}

export function sanitizeProjectId(rawId: string): string | null {
  const clean = String(rawId || '').trim();
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(clean)) return null;
  return clean;
}

/**
 * Resolves the authenticated Cloudflare Zero Trust Access user from the incoming request.
 * - If CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD are set, performs full RS256 JWT verification.
 * - Otherwise reads Cloudflare Access headers injected at the edge (Cf-Access-Jwt-Assertion /
 *   Cf-Access-Authenticated-User-Email) so setup works out of the box immediately.
 */
export async function getAccessUser(request: Request, env: CfEnv): Promise<AccessUser | null> {
  const jwt = request.headers.get('Cf-Access-Jwt-Assertion') || '';
  const headerEmail = (request.headers.get('Cf-Access-Authenticated-User-Email') || '').trim().toLowerCase();

  // Mode 1: Strict cryptographic RS256 verification (when CF_ACCESS_TEAM_DOMAIN & CF_ACCESS_AUD are configured)
  if (env.CF_ACCESS_TEAM_DOMAIN && env.CF_ACCESS_AUD) {
    if (!jwt) return null;
    try {
      const verified = await verifyCloudflareAccessJwt(
        jwt,
        env.CF_ACCESS_TEAM_DOMAIN,
        env.CF_ACCESS_AUD
      );
      if (!verified) return null;
      return {
        email: verified.email,
        userPrefix: sanitizeUserPrefix(verified.email),
        jwtVerified: true
      };
    } catch {
      return null;
    }
  }

  // Mode 2: Zero Trust edge headers (works immediately once Access policy protects the domain)
  let email = headerEmail;
  if (!email && jwt) {
    const parts = jwt.split('.');
    if (parts.length === 3) {
      const payload = decodeJwtPart<{ email?: string }>(parts[1]);
      if (payload?.email) email = payload.email.trim().toLowerCase();
    }
  }

  if (!email || !email.includes('@')) return null;
  return {
    email,
    userPrefix: sanitizeUserPrefix(email),
    jwtVerified: false
  };
}

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store'
    }
  });
}
