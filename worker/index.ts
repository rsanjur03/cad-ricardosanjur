import type { CfEnv, CfFunctionContext } from '../functions/api/_types';
import { jsonResponse } from '../functions/api/_auth';
import { onRequestGet as meGet } from '../functions/api/me';
import { onRequestGet as loginGet } from '../functions/api/login';
import {
  onRequestGet as projectsListGet,
  onRequestPost as projectsCreatePost
} from '../functions/api/projects/index';
import {
  onRequestGet as projectByIdGet,
  onRequestDelete as projectByIdDelete
} from '../functions/api/projects/[id]';

interface WorkerEnv extends CfEnv {
  ASSETS: {
    fetch(request: Request): Promise<Response>;
  };
}

/**
 * Cloudflare Worker entry point for cad.ricardosanjur.com (Workers + Static Assets + R2 + Zero Trust).
 * Handles /api/* routes via R2 & Zero Trust Access, and delegates all other requests to static assets.
 */
export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;
    const method = request.method.toUpperCase();

    const makeCtx = (params: Record<string, string> = {}): CfFunctionContext => ({
      request,
      env,
      params
    });

    if (pathname === '/api/me' && method === 'GET') {
      return meGet(makeCtx());
    }

    if (pathname === '/api/login' && method === 'GET') {
      return loginGet(makeCtx());
    }

    if ((pathname === '/api/projects' || pathname === '/api/projects/') && method === 'GET') {
      return projectsListGet(makeCtx());
    }

    if ((pathname === '/api/projects' || pathname === '/api/projects/') && method === 'POST') {
      return projectsCreatePost(makeCtx());
    }

    if (pathname.startsWith('/api/projects/')) {
      const id = decodeURIComponent(pathname.slice('/api/projects/'.length));
      if (method === 'GET') {
        return projectByIdGet(makeCtx({ id }));
      }
      if (method === 'DELETE') {
        return projectByIdDelete(makeCtx({ id }));
      }
    }

    if (pathname.startsWith('/api/')) {
      return jsonResponse({ error: 'Ruta API no encontrada.' }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};
