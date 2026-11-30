import type { SavedProjectRecord } from '@/types/survey';

const LOCAL_PROJECTS_KEY = 'cad.ricardosanjur.projects.v1';

export interface CloudflareAccessStatus {
  available: boolean;
  /** True when /api/me returned a 302 Zero Trust login redirect (Access is protecting /api/*) */
  accessGateDetected: boolean;
  authenticated: boolean;
  email: string | null;
  jwtVerified: boolean;
  authReason?: string;
  r2Configured: boolean;
  loginUrl: string;
  logoutUrl: string;
}

export interface CloudProjectSummary {
  id: string;
  name: string;
  updatedAt: string;
  utmZone: 17 | 18;
  pointCount: number;
  sizeBytes?: number;
  storage: 'cloud';
}

export function loadLocalProjects(): SavedProjectRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_PROJECTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveLocalProject(record: SavedProjectRecord): SavedProjectRecord[] {
  const list = loadLocalProjects().filter((p) => p.id !== record.id);
  const next = [{ ...record, storage: 'local' as const }, ...list].slice(0, 40);
  localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(next));
  return next;
}

export function deleteLocalProject(id: string): SavedProjectRecord[] {
  const next = loadLocalProjects().filter((p) => p.id !== id);
  localStorage.setItem(LOCAL_PROJECTS_KEY, JSON.stringify(next));
  return next;
}

/** Checks Cloudflare Zero Trust Access session & R2 bucket binding via Pages Function /api/me */
export async function fetchCloudflareStatus(): Promise<CloudflareAccessStatus> {
  try {
    const res = await fetch('/api/me', {
      credentials: 'same-origin',
      redirect: 'manual'
    });
    // When Zero Trust Access protects only /api/*, unauthenticated requests get a 302 redirect
    if (res.type === 'opaqueredirect' || (res.status >= 300 && res.status < 400)) {
      return {
        available: true,
        accessGateDetected: true,
        authenticated: false,
        email: null,
        jwtVerified: false,
        r2Configured: false,
        loginUrl: '/api/login',
        logoutUrl: '/cdn-cgi/access/logout'
      };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!res.ok || !contentType.includes('application/json')) {
      return {
        available: false,
        accessGateDetected: false,
        authenticated: false,
        email: null,
        jwtVerified: false,
        r2Configured: false,
        loginUrl: '/api/login',
        logoutUrl: '/cdn-cgi/access/logout'
      };
    }
    const data = await res.json();
    return {
      available: true,
      accessGateDetected: false,
      authenticated: Boolean(data.authenticated),
      email: data.email || null,
      jwtVerified: Boolean(data.jwtVerified),
      authReason: data.authReason || undefined,
      r2Configured: Boolean(data.r2Configured),
      loginUrl: '/api/login',
      logoutUrl: data.logoutUrl || '/cdn-cgi/access/logout'
    };
  } catch {
    return {
      available: false,
      accessGateDetected: false,
      authenticated: false,
      email: null,
      jwtVerified: false,
      r2Configured: false,
      loginUrl: '/api/login',
      logoutUrl: '/cdn-cgi/access/logout'
    };
  }
}

export async function listR2Projects(): Promise<
  { ok: true; projects: CloudProjectSummary[] } | { ok: false; error: string }
> {
  try {
    const res = await fetch('/api/projects', { credentials: 'same-origin' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || `Error HTTP ${res.status}` };
    return { ok: true, projects: data.projects || [] };
  } catch {
    return { ok: false, error: 'No se pudo consultar /api/projects.' };
  }
}

export async function loadR2Project(
  id: string
): Promise<{ ok: true; project: SavedProjectRecord } | { ok: false; error: string }> {
  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
      credentials: 'same-origin'
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.project) {
      return { ok: false, error: data.error || `Error HTTP ${res.status}` };
    }
    return { ok: true, project: { ...data.project, storage: 'cloud' } };
  } catch {
    return { ok: false, error: 'No se pudo descargar el proyecto desde Cloudflare R2.' };
  }
}

export async function saveR2Project(
  record: SavedProjectRecord
): Promise<{ ok: true; project: CloudProjectSummary } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/projects', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || `Error HTTP ${res.status}` };
    return { ok: true, project: { ...data.project, storage: 'cloud' } };
  } catch {
    return { ok: false, error: 'No se pudo guardar en Cloudflare R2.' };
  }
}

export async function deleteR2Project(id: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await fetch(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin'
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || `Error HTTP ${res.status}` };
    return { ok: true };
  } catch {
    return { ok: false, error: 'No se pudo eliminar en Cloudflare R2.' };
  }
}
