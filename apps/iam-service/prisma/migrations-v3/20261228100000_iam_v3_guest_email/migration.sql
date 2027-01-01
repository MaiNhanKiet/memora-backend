-- A guest is known by a verified phone (order) or a verified email (after-sales claim made at
-- the store). Same rule as MEMORA_V3_SCHEMA.sql of 28/12/2026; safe to run on a database that
-- already has it. It only widens the old rule, so every existing row still passes.
ALTER TABLE iam.users DROP CONSTRAINT IF EXISTS users_auth_ck;
ALTER TABLE iam.users ADD CONSTRAINT users_auth_ck CHECK (
  CASE account_type
    WHEN 'GUEST' THEN password_hash IS NULL AND google_sub IS NULL
      AND num_nonnulls(phone_verified_at, email_verified_at) >= 1
    ELSE num_nonnulls(password_hash, google_sub) >= 1
  END);
