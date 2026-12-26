-- Products: one workspace per product, switchable by the person who made it.
-- A row is written only by "New product" and is the sole authority for
-- switching: a matching email address never grants access.
CREATE TABLE workspace_links (
  workspace_id TEXT NOT NULL REFERENCES workspaces(id),  -- the product
  user_id TEXT NOT NULL REFERENCES users(id),            -- the account used inside it
  home_user_id TEXT NOT NULL REFERENCES users(id),       -- the account that signs in
  created_at INTEGER NOT NULL,
  PRIMARY KEY (home_user_id, workspace_id)
);

-- The session stays the home account's, so logout, password change and removal
-- end access to every product. This column only says which one is shown.
ALTER TABLE sessions ADD COLUMN acting_workspace_id TEXT;
