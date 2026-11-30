import type { CfFunctionContext } from '../_types';
import { getAccessUser, jsonResponse, sanitizeProjectId } from '../_auth';

const MAX_PROJECT_BYTES = 15 * 1024 * 1024; // 15 MB per project JSON

/**
 * GET /api/projects
 * Lists all saved CAD Pro projects for the authenticated Zero Trust user from Cloudflare R2.
 */
export async function onRequestGet(context: CfFunctionContext): Promise<Response> {
  const user = await getAccessUser(context.request, context.env);
  if (!user) {
    return jsonResponse({ error: 'No autenticado en Cloudflare Zero Trust Access.' }, 401);
  }
  const bucket = context.env.PROJECTS_BUCKET;
  if (!bucket) {
    return jsonResponse(
      { error: 'Falta vincular el bucket R2 (PROJECTS_BUCKET) en Cloudflare Pages -> Settings -> Functions.' },
      503
    );
  }

  const prefix = `users/${user.userPrefix}/projects/`;
  const listed = await bucket.list({ prefix, limit: 200, include: ['customMetadata'] });

  const projects = listed.objects
    .map((obj) => {
      const m = obj.customMetadata || {};
      const keyName = obj.key.slice(prefix.length).replace(/\.json$/i, '');
      return {
        id: m.id || keyName,
        name: m.name || keyName,
        updatedAt: m.updatedAt || obj.uploaded?.toISOString() || new Date().toISOString(),
        utmZone: Number(m.utmZone) === 18 ? 18 : 17,
        pointCount: Number(m.pointCount) || 0,
        sizeBytes: obj.size,
        storage: 'cloud' as const
      };
    })
    .sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));

  return jsonResponse({ projects, email: user.email });
}

/**
 * POST /api/projects
 * Saves (creates or updates) a CAD Pro project snapshot into Cloudflare R2 under the user's prefix.
 */
export async function onRequestPost(context: CfFunctionContext): Promise<Response> {
  const user = await getAccessUser(context.request, context.env);
  if (!user) {
    return jsonResponse({ error: 'No autenticado en Cloudflare Zero Trust Access.' }, 401);
  }
  const bucket = context.env.PROJECTS_BUCKET;
  if (!bucket) {
    return jsonResponse(
      { error: 'Falta vincular el bucket R2 (PROJECTS_BUCKET) en Cloudflare Pages -> Settings -> Functions.' },
      503
    );
  }

  const rawText = await context.request.text();
  if (rawText.length > MAX_PROJECT_BYTES) {
    return jsonResponse({ error: 'El proyecto excede el límite de 15 MB.' }, 413);
  }

  let body: {
    id?: string;
    name?: string;
    utmZone?: number;
    pointCount?: number;
    snapshot?: unknown;
  };
  try {
    body = JSON.parse(rawText);
  } catch {
    return jsonResponse({ error: 'JSON inválido.' }, 400);
  }

  if (!body?.name || !body?.snapshot) {
    return jsonResponse({ error: 'Se requiere name y snapshot.' }, 400);
  }

  const id = sanitizeProjectId(body.id || `proj-${Date.now().toString(36)}`);
  if (!id) {
    return jsonResponse({ error: 'ID de proyecto inválido.' }, 400);
  }

  const updatedAt = new Date().toISOString();
  const cleanName = String(body.name).trim().slice(0, 120);
  const utmZone = body.utmZone === 18 ? 18 : 17;
  const pointCount = Math.max(0, Number(body.pointCount) || 0);

  const record = {
    id,
    name: cleanName,
    updatedAt,
    utmZone,
    pointCount,
    storage: 'cloud' as const,
    ownerEmail: user.email,
    snapshot: body.snapshot
  };

  const key = `users/${user.userPrefix}/projects/${id}.json`;
  await bucket.put(key, JSON.stringify(record), {
    httpMetadata: { contentType: 'application/json; charset=utf-8' },
    customMetadata: {
      id,
      name: cleanName,
      updatedAt,
      utmZone: String(utmZone),
      pointCount: String(pointCount)
    }
  });

  return jsonResponse({
    project: {
      id,
      name: cleanName,
      updatedAt,
      utmZone,
      pointCount,
      storage: 'cloud'
    }
  });
}
