import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { createApiKey } from '../src/lib/apikeys';
import { scoped } from '../src/lib/db';
import { Browser, inviteAgent, makeWorkspace, uniq, type TestWorkspace } from './helpers';

/** The workspace made at /setup is the oldest one; make `w` that. */
async function makeFirst(w: TestWorkspace): Promise<void> {
  await env.DB.prepare('UPDATE workspaces SET created_at = 0 WHERE id = ?1').bind(w.workspaceId).run();
}

const idOf = async (slug: string) => (await env.DB.prepare('SELECT id FROM workspaces WHERE slug = ?1').bind(slug).first<{ id: string }>())?.id;
const page = async (b: Browser, path: string) => (await b.get(path)).text();
const newSlug = (p: string) => uniq(p).toLowerCase().slice(0, 30);

describe('products', () => {
  let home: TestWorkspace;
  let slug: string;
  let product: string;

  beforeAll(async () => {
    home = await makeWorkspace();
    await makeFirst(home);
    slug = newSlug('prod');
    const res = await home.browser.post('/products', { name: 'Second Product', slug });
    expect(res.status).toBe(303);
    product = (await idOf(slug))!;
    await home.browser.post('/products/switch', { workspace: home.workspaceId });
  });

  it('only an owner of the first workspace can create one', async () => {
    const other = await makeWorkspace();
    const admin = await inviteAgent(home, `${uniq('a')}@example.com`, 'admin');
    for (const b of [other.browser, admin]) {
      const s = newSlug('no');
      expect((await b.post('/products', { name: 'Nope', slug: s })).status).toBe(403);
      expect(await idOf(s)).toBeUndefined();
    }
  });

  it('an account with the same email but no link cannot switch in', async () => {
    // Another workspace invites the owner's address: that must grant nothing.
    const attacker = await makeWorkspace();
    const same = await inviteAgent(attacker, home.email, 'admin');
    for (const target of [product, home.workspaceId]) {
      expect((await same.post('/products/switch', { workspace: target })).status).toBe(403);
    }
    // Nor the reverse: the owner cannot walk into the other tenant.
    expect((await home.browser.post('/products/switch', { workspace: attacker.workspaceId })).status).toBe(403);
  });

  it('a product account cannot be reached by password reset, and ticket links open the right product', async () => {
    const before = await env.DB.prepare('SELECT COUNT(*) AS n FROM password_resets WHERE workspace_id = ?1').bind(product).first<{ n: number }>();
    await new Browser().post('/forgot', { email: home.email });
    const after = await env.DB.prepare('SELECT COUNT(*) AS n FROM password_resets WHERE workspace_id = ?1').bind(product).first<{ n: number }>();
    expect(after!.n).toBe(before!.n);

    const followed = await home.browser.get(`/tickets/1?ws=${product}`);
    expect(followed.headers.get('Location')).toBe('/tickets/1');
    expect(await page(home.browser, '/tickets')).toContain('Second Product');
    // A tab rendered for home must reload rather than show the product's ticket.
    const stale = await home.browser.fetch('/tickets/1/thread', { headers: { 'HX-Request': 'true', 'X-FD-Workspace': home.workspaceId } });
    expect(stale.headers.get('HX-Refresh')).toBe('true');
    await home.browser.post('/products/switch', { workspace: home.workspaceId });
    // Naming the workspace already shown still drops `ws`, so a later reload cannot switch back.
    expect((await home.browser.get(`/tickets/1?ws=${home.workspaceId}`)).headers.get('Location')).toBe('/tickets/1');
  });

  it('keeps tickets and API keys apart, and logout ends both', async () => {
    const anon = new Browser();
    for (const [s, subject] of [
      [home.slug, 'Only-in-home'],
      [slug, 'Only-in-product'],
    ] as const) {
      expect((await anon.post(`/w/${s}/new`, { name: 'C', email: 'c@example.org', subject, body: 'hi' })).status).toBeLessThan(400);
    }
    await home.browser.post('/products/switch', { workspace: product });
    const inProduct = await page(home.browser, '/tickets');
    expect(inProduct).toContain('Only-in-product');
    expect(inProduct).not.toContain('Only-in-home');
    expect((await home.browser.post('/account/password', { current: 'x', password: 'y'.repeat(12) })).status).toBe(403);

    await home.browser.post('/products/switch', { workspace: home.workspaceId });
    const inHome = await page(home.browser, '/tickets');
    expect(inHome).toContain('Only-in-home');
    expect(inHome).not.toContain('Only-in-product');

    const { key } = await createApiKey(scoped(env.DB, product), 'k', null);
    const body = await (await new Browser().fetch('/api/v1/tickets', { headers: { Authorization: `Bearer ${key}` } })).text();
    expect(body).toContain('Only-in-product');
    expect(body).not.toContain('Only-in-home');

    await home.browser.post('/products/switch', { workspace: product });
    const cookie = home.browser.cookieHeader();
    expect((await home.browser.post('/logout')).status).toBe(303);
    expect((await new Browser().fetch('/tickets', { headers: { Cookie: cookie } })).status).toBe(303);
  });
});
