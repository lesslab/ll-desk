-- Language the customer wrote in; NULL falls back to the workspace language.
ALTER TABLE tickets ADD COLUMN locale TEXT;
