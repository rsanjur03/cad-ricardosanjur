import type { CfFunctionContext } from './_types';

/**
 * GET /api/login
 * Entry point protected by Cloudflare Zero Trust Access (when protecting only /api/*).
 * Navigating the browser here triggers the Zero Trust login screen (Google / Email OTP),
 * and once authenticated redirects cleanly back to CAD Pro with ?cloud=1.
 */
export async function onRequestGet(context: CfFunctionContext): Promise<Response> {
  const url = new URL(context.request.url);
  const redirectUrl = new URL('/?cloud=1', url.origin);
  return Response.redirect(redirectUrl.toString(), 302);
}
