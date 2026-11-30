import type { SavedProjectRecord } from '@/types/survey';

const LOCAL_PROJECTS_KEY = 'cad.ricardosanjur.projects.v1';
const CLOUD_CONFIG_KEY = 'cad.ricardosanjur.cloud.v1';

export interface CloudSessionConfig {
  apiBaseUrl: string;
  email: string;
  token: string;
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

export function loadCloudConfig(): CloudSessionConfig {
  try {
    const raw = localStorage.getItem(CLOUD_CONFIG_KEY);
    if (!raw) {
      return { apiBaseUrl: 'https://api.ricardosanjur.com', email: '', token: '' };
    }
    const p = JSON.parse(raw);
    return {
      apiBaseUrl: String(p.apiBaseUrl || 'https://api.ricardosanjur.com').replace(/\/+$/, ''),
      email: String(p.email || ''),
      token: String(p.token || '')
    };
  } catch {
    return { apiBaseUrl: 'https://api.ricardosanjur.com', email: '', token: '' };
  }
}

export function saveCloudConfig(cfg: CloudSessionConfig): void {
  localStorage.setItem(
    CLOUD_CONFIG_KEY,
    JSON.stringify({
      apiBaseUrl: cfg.apiBaseUrl.trim().replace(/\/+$/, ''),
      email: cfg.email.trim(),
      token: cfg.token
    })
  );
}

/** Authenticates against the Contabo VPS CAD Pro Cloud API (`vps-api/`) */
export async function cloudAuth(
  apiBaseUrl: string,
  mode: 'login' | 'register',
  email: string,
  password: string
): Promise<{ ok: true; token: string; email: string } | { ok: false; error: string }> {
  try {
    const base = apiBaseUrl.trim().replace(/\/+$/, '');
    const res = await fetch(`${base}/api/auth/${mode}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data.error || `Error HTTP ${res.status}` };
    }
    return { ok: true, token: data.token, email: data.user?.email || email };
  } catch {
    return {
      ok: false,
      error: 'No se pudo conectar al servidor VPS Contabo. Verifica la URL o sigue trabajando en modo local.'
    };
  }
}

export async function listCloudProjects(
  cfg: CloudSessionConfig
): Promise<{ ok: true; projects: SavedProjectRecord[] } | { ok: false; error: string }> {
  if (!cfg.token) return { ok: false, error: 'Inicia sesión primero.' };
  try {
    const res = await fetch(`${cfg.apiBaseUrl}/api/projects`, {
      headers: { Authorization: `Bearer ${cfg.token}` }
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || `Error HTTP ${res.status}` };
    const list: SavedProjectRecord[] = (data.projects || []).map((p: SavedProjectRecord) => ({
      ...p,
      storage: 'cloud'
    }));
    return { ok: true, projects: list };
  } catch {
    return { ok: false, error: 'Servidor VPS no accesible.' };
  }
}

export async function pushCloudProject(
  cfg: CloudSessionConfig,
  record: SavedProjectRecord
): Promise<{ ok: true; project: SavedProjectRecord } | { ok: false; error: string }> {
  if (!cfg.token) return { ok: false, error: 'Inicia sesión primero.' };
  try {
    const res = await fetch(`${cfg.apiBaseUrl}/api/projects`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.token}`
      },
      body: JSON.stringify(record)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || `Error HTTP ${res.status}` };
    return { ok: true, project: { ...data.project, storage: 'cloud' } };
  } catch {
    return { ok: false, error: 'No se pudo subir el proyecto al VPS.' };
  }
}

export async function deleteCloudProject(
  cfg: CloudSessionConfig,
  id: string
): Promise<{ ok: boolean; error?: string }> {
  if (!cfg.token) return { ok: false, error: 'Inicia sesión primero.' };
  try {
    const res = await fetch(`${cfg.apiBaseUrl}/api/projects/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${cfg.token}` }
    });
    if (!res.ok) return { ok: false, error: `Error HTTP ${res.status}` };
    return { ok: true };
  } catch {
    return { ok: false, error: 'No se pudo eliminar en el VPS.' };
  }
}
