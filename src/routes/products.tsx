import { Hono, type MiddlewareHandler } from 'hono';
import { setCookie } from 'hono/cookie';
import type { AppContext, HonoEnv } from '../lib/context';
import { randomToken } from '../lib/crypto';
import { str } from '../lib/http';
import { linkedUser } from '../lib/products';
import { CSRF_COOKIE, cookieOpts, requireAgent } from '../lib/session';
import { createWorkspace, slugify, validSlug, workspaceBySlug } from '../lib/workspace';
import { NewProductPage } from '../views/products';

export const products = new Hono<HonoEnv>();
products.use('/products', requireAgent);
products.use('/products/*', requireAgent);

/** Points this session at a product (null: home) and retires forms open on the previous one. */
async function show(c: AppContext, workspaceId: string | null): Promise<void> {
  await c.env.DB.prepare('UPDATE sessions SET acting_workspace_id = ?2 WHERE id = ?1').bind(c.get('auth').sessionId, workspaceId).run();
  // Ticket numbers repeat across products, so a stale tab must not post into this one.
  setCookie(c, CSRF_COOKIE, randomToken(), cookieOpts());
}

/** Shows `target` if it is the session's home workspace or one of its products. */
async function switchTo(c: AppContext, target: string): Promise<boolean> {
  // The session row still names the home account, whichever product is shown.
  const home = await c.env.DB.prepare('SELECT workspace_id, user_id FROM sessions WHERE id = ?1')
    .bind(c.get('auth').sessionId)
    .first<{ workspace_id: string; user_id: string }>();
  if (!home) return false;
  if (target !== home.workspace_id && !(await linkedUser(c.env.DB, home.user_id, target))) return false;
  await show(c, target === home.workspace_id ? null : target);
  return true;
}

/**
 * A page belongs to the product it was rendered for. An emailed link switches to
 * its product first; a background request from a stale tab reloads instead of
 * showing another product's data under the same ticket number.
 */
export const followProduct: MiddlewareHandler<HonoEnv> = async (c, next) => {
  const auth = c.get('auth');
  if (!auth || c.req.method !== 'GET') return next();
  if (c.req.header('HX-Request')) {
    const shown = c.req.header('X-FD-Workspace');
    if (shown && shown !== auth.workspace.id) {
      c.header('HX-Refresh', 'true');
      return c.body(null, 200);
    }
    return next();
  }
  const wanted = c.req.query('ws');
  if (!wanted || !/^\/(?:tickets\/|overview$|account$)/.test(c.req.path)) return next();
  if (wanted !== auth.workspace.id && !(await switchTo(c, wanted))) return c.text('That link belongs to a workspace you are not signed in to.', 404);
  // Always drop `ws`: a reload of this address must never switch back later.
  const url = new URL(c.req.url);
  url.searchParams.delete('ws');
  return c.redirect(url.pathname + url.search, 303);
};

products.get('/products/new', (c) => {
  const auth = c.get('auth');
  if (!auth.canCreateProduct) return c.text('Forbidden', 403);
  return c.html(<NewProductPage auth={auth} csrf={c.get('csrf')} />);
});

products.post('/products', async (c) => {
  const auth = c.get('auth');
  if (!auth.canCreateProduct) return c.text('Forbidden', 403);
  const b = await c.req.parseBody();
  const name = str(b['name']);
  const slug = str(b['slug']) || slugify(name);
  const fail = (error: string) => c.html(<NewProductPage auth={auth} csrf={c.get('csrf')} error={error} values={{ name, slug }} />, 400);
  if (!name || name.length > 100) return fail('Name is required (up to 100 characters).');
  if (!validSlug(slug)) return fail('Slug may only contain lowercase letters, digits and dashes.');
  if (await workspaceBySlug(c.env.DB, slug)) return fail('That slug is already taken.');
  const { workspaceId } = await createWorkspace(c.env.DB, {
    name,
    slug,
    ownerName: auth.user.name,
    ownerEmail: auth.user.email,
    // No password at all: the way in is switching from the home account.
    ownerPassword: null,
    homeUserId: auth.user.id,
  });
  await show(c, workspaceId);
  return c.redirect('/settings', 303);
});

products.post('/products/switch', async (c) => {
  const target = str((await c.req.parseBody())['workspace']);
  if (!(await switchTo(c, target))) return c.text('Forbidden', 403);
  return c.redirect('/tickets', 303);
});
