import type { CfFunctionContext } from './_types';
import { getAccessUser, jsonResponse } from './_auth';

/**
 * GET /api/me
 * Reports Cloudflare Zero Trust Access authentication status & R2 bucket binding readiness.
 */
export async function onRequestGet(context: CfFunctionContext): Promise<Response> {
  const user = await getAccessUser(context.request, context.env);
  return jsonResponse({
    authenticated: Boolean(user),
    email: user?.email || null,
    jwtVerified: Boolean(user?.jwtVerified),
    r2Configured: Boolean(context.env.PROJECTS_BUCKET),
    logoutUrl: '/cdn-cgi/access/logout'
  });
}
