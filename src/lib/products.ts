// One workspace per product. These are the only queries that cross tenants on
// purpose; each is keyed by the signed-in home account, never by email.

export interface ProductRef {
  id: string;
  name: string;
}

/** The account to act as in `workspaceId`, if this home account may go there. */
export async function linkedUser(db: D1Database, homeUserId: string, workspaceId: string): Promise<string | null> {
  const r = await db
    .prepare(
      `SELECT l.user_id FROM workspace_links l
       JOIN memberships m ON m.workspace_id = l.workspace_id AND m.user_id = l.user_id
       WHERE l.home_user_id = ?1 AND l.workspace_id = ?2`,
    )
    .bind(homeUserId, workspaceId)
    .first<{ user_id: string }>();
  return r?.user_id ?? null;
}

export async function linkedProducts(db: D1Database, homeUserId: string): Promise<ProductRef[]> {
  const r = await db
    .prepare(
      `SELECT w.id, w.name FROM workspace_links l
       JOIN memberships m ON m.workspace_id = l.workspace_id AND m.user_id = l.user_id
       JOIN workspaces w ON w.id = l.workspace_id
       WHERE l.home_user_id = ?1 ORDER BY l.created_at, w.id`,
    )
    .bind(homeUserId)
    .all<ProductRef>();
  return r.results;
}

/** The workspace made at /setup. Only its owners may create products. */
export async function firstWorkspaceId(db: D1Database): Promise<string | null> {
  const r = await db.prepare('SELECT id FROM workspaces ORDER BY created_at, id LIMIT 1').first<{ id: string }>();
  return r?.id ?? null;
}

/**
 * SQL condition: `users u` is not a product account. Those are entered only by
 * switching, so every way of signing in by email or identity must skip them.
 */
export const NOT_PRODUCT_ACCOUNT = 'NOT EXISTS (SELECT 1 FROM workspace_links l WHERE l.user_id = u.id)';

/** Ticket numbers repeat across products, so a link sent out names its workspace. */
export function ticketUrl(origin: string, workspaceId: string, number: number): string {
  return `${origin}/tickets/${number}?ws=${workspaceId}`;
}
