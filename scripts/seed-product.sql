-- One-off: creates the product "Clearly" (slug `clearly`) under the account made at /setup,
-- with the default SLA targets and a rule that assigns new tickets to that owner.
-- Same rows as New product in the app (src/lib/workspace.ts). Does nothing if the slug exists.
-- npx wrangler d1 execute DB --remote --file scripts/seed-product.sql
INSERT INTO workspaces (workspace_id, id, name, slug, created_at)
  SELECT 'ws_clearly', 'ws_clearly', 'Clearly', 'clearly', unixepoch() * 1000
  WHERE EXISTS (SELECT 1 FROM workspaces) AND NOT EXISTS (SELECT 1 FROM workspaces WHERE slug = 'clearly');
INSERT INTO users (workspace_id, id, email, name, password_hash, created_at)
  SELECT 'ws_clearly', 'u_clearly_owner', u.email, u.name, 'sso-only$' || lower(hex(randomblob(32))), unixepoch() * 1000
  FROM users u JOIN memberships m ON m.workspace_id = u.workspace_id AND m.user_id = u.id
  WHERE m.role = 'owner' AND u.workspace_id = (SELECT id FROM workspaces WHERE id != 'ws_clearly' ORDER BY created_at, id LIMIT 1)
    AND EXISTS (SELECT 1 FROM workspaces WHERE id = 'ws_clearly') AND NOT EXISTS (SELECT 1 FROM users WHERE id = 'u_clearly_owner')
  ORDER BY m.created_at LIMIT 1;
INSERT INTO memberships (workspace_id, user_id, role, created_at)
  SELECT 'ws_clearly', 'u_clearly_owner', 'owner', unixepoch() * 1000
  WHERE EXISTS (SELECT 1 FROM users WHERE id = 'u_clearly_owner') AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id = 'u_clearly_owner');
INSERT INTO workspace_links (workspace_id, user_id, home_user_id, created_at)
  SELECT 'ws_clearly', 'u_clearly_owner', u.id, unixepoch() * 1000
  FROM users u JOIN memberships m ON m.workspace_id = u.workspace_id AND m.user_id = u.id
  WHERE m.role = 'owner' AND u.workspace_id = (SELECT id FROM workspaces WHERE id != 'ws_clearly' ORDER BY created_at, id LIMIT 1)
    AND EXISTS (SELECT 1 FROM users WHERE id = 'u_clearly_owner') AND NOT EXISTS (SELECT 1 FROM workspace_links WHERE user_id = 'u_clearly_owner')
  ORDER BY m.created_at LIMIT 1;
INSERT OR IGNORE INTO sla_policies (workspace_id, priority, first_response_minutes, resolution_minutes)
  SELECT 'ws_clearly', column1, column2, column3 FROM (VALUES ('urgent', 60, 240), ('high', 240, 1440), ('normal', 480, 4320), ('low', 1440, 10080))
  WHERE EXISTS (SELECT 1 FROM workspaces WHERE id = 'ws_clearly');
INSERT INTO rules (workspace_id, id, name, event, conditions, actions, position, created_at)
  SELECT 'ws_clearly', 'rule_clearly_assign', '新工单分派给负责人', 'created', '[]', '[{"type":"assign","value":"u_clearly_owner"}]', 0, unixepoch() * 1000
  WHERE EXISTS (SELECT 1 FROM users WHERE id = 'u_clearly_owner') AND NOT EXISTS (SELECT 1 FROM rules WHERE id = 'rule_clearly_assign');
