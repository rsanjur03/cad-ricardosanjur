import type { CfFunctionContext } from '../_types';
import { getAccessUser, jsonResponse, sanitizeProjectId } from '../_auth';

/**
 * GET /api/projects/:id
 * Downloads the full SavedProjectRecord (including snapshot) from Cloudflare R2.
 */
export async function onRequestGet(context: CfFunctionContext): Promise<Response> {
  const user = await getAccessUser(context.request, context.env);
  if (!user) {
    return jsonResponse({ error: 'No autenticado en Cloudflare Zero Trust Access.' }, 401);
  }
  const bucket = context.env.PROJECTS_BUCKET;
  if (!bucket) {
    return jsonResponse({ error: 'Bucket R2 PROJECTS_BUCKET no configurado.' }, 503);
  }

  const id = sanitizeProjectId(context.params.id || '');
  if (!id) return jsonResponse({ error: 'ID inválido.' }, 400);

  const key = `users/${user.userPrefix}/projects/${id}.json`;
  const obj = await bucket.get(key);
  if (!obj) return jsonResponse({ error: 'Proyecto no encontrado en R2.' }, 404);

  const record = await obj.json();
  return jsonResponse({ project: record });
}

/**
 * DELETE /api/projects/:id
 * Deletes a saved project from Cloudflare R2 for the authenticated Zero Trust user.
 */
export async function onRequestDelete(context: CfFunctionContext): Promise<Response> {
  const user = await getAccessUser(context.request, context.env);
  if (!user) {
    return jsonResponse({ error: 'No autenticado en Cloudflare Zero Trust Access.' }, 401);
  }
  const bucket = context.env.PROJECTS_BUCKET;
  if (!bucket) {
    return jsonResponse({ error: 'Bucket R2 PROJECTS_BUCKET no configurado.' }, 503);
  }

  const id = sanitizeProjectId(context.params.id || '');
  if (!id) return jsonResponse({ error: 'ID inválido.' }, 400);

  const key = `users/${user.userPrefix}/projects/${id}.json`;
  await bucket.delete(key);
  return jsonResponse({ ok: true, id });
}
