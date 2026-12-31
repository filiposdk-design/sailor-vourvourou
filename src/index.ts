import { adminRoute } from './admin.ts';
import { authRoute, isAdmin, requireSameOrigin } from './auth.ts';
import { ApiError, json, type AppEnv } from './lib.ts';
import { serveMedia } from './media.ts';
import { publicRoute } from './public.ts';

export default {
  async fetch(req, env, ctx) {
    const path = new URL(req.url).pathname;
    try {
      if (path.startsWith('/media/')) return await serveMedia(req, env, ctx, path);
      if (path.startsWith('/api/public/')) return await publicRoute(req, env, path);
      if (path.startsWith('/api/auth/')) return await authRoute(req, env, path);
      if (path.startsWith('/api/admin/')) {
        if (!(await isAdmin(req, env))) throw new ApiError(401, 'signed_out');
        if (req.method !== 'GET') requireSameOrigin(req);
        return await adminRoute(req, env, path.slice('/api/admin/'.length));
      }
      if (path.startsWith('/api/')) throw new ApiError(404, 'not_found');
      return env.ASSETS.fetch(req);
    } catch (e) {
      if (e instanceof ApiError) return json({ error: e.code, message: e.message, details: e.details }, e.status);
      console.error(e);
      return json({ error: 'server_error' }, 500);
    }
  },
} satisfies ExportedHandler<AppEnv>;
