-- REVIEW ONLY. CI/CD step 4 does not execute this file.
-- For the V3 database: run it after the migrations of IAM, Experience and Commerce, and again after a
-- migration that adds a schema. Roles belong to the whole server, their rights to one database, so the
-- rights in the old database memora do not count here.
-- Connect to database memora_v3 as the bootstrap superuser that owns the service schemas.
-- deploy/infra/compose.yaml defaults that user to memora. This script stops if the
-- live owner is different. It does not remove existing grants and does not change owners.
-- Set passwords from the secret store after review. Do not put passwords in this file.
--
-- Runtime roles: commerce_app, experience_app. IAM keeps the owner memora: it merges the accounts of guests
-- in the tables of every service.
-- V3 has foreign keys between the services. Checking them needs no right of the runtime roles.
-- Migration roles: commerce_migrate, experience_migrate.
-- Migration roles can create new objects in their schemas. They cannot ALTER or DROP
-- existing objects until ownership is reviewed in service-roles-ownership.sql.

BEGIN;

DO $$
DECLARE
  commerce_schemas text[] := ARRAY[
    'catalog', 'pricing', 'inventory', 'design', 'ordering',
    'personalization', 'production', 'fulfillment', 'after_sales'
  ];
  experience_schemas text[] := ARRAY['memory', 'platform'];
  service_schemas text[];
  wrong_owners integer;
BEGIN
  IF current_database() <> 'memora_v3' THEN
    RAISE EXCEPTION 'connect to database memora_v3 before applying service roles';
  END IF;

  IF NOT (SELECT rolsuper FROM pg_roles WHERE rolname = current_user) THEN
    RAISE EXCEPTION 'apply as the bootstrap superuser';
  END IF;

  service_schemas := commerce_schemas || experience_schemas;

  IF (
    SELECT count(*)
    FROM pg_namespace
    WHERE nspname = ANY (service_schemas)
  ) <> cardinality(service_schemas) THEN
    RAISE EXCEPTION 'one or more service schemas are missing; review service-roles-review.sql';
  END IF;

  SELECT count(*)
  INTO wrong_owners
  FROM pg_namespace n
  JOIN pg_roles r ON r.oid = n.nspowner
  WHERE n.nspname = ANY (service_schemas)
    AND r.rolname <> 'memora';

  IF wrong_owners > 0 THEN
    RAISE EXCEPTION 'schema owner is not memora; do not apply until ownership is reviewed';
  END IF;

  SELECT count(*)
  INTO wrong_owners
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  JOIN pg_roles r ON r.oid = c.relowner
  WHERE n.nspname = ANY (service_schemas)
    AND c.relkind IN ('r', 'p', 'S', 'v', 'm')
    AND r.rolname <> 'memora';

  IF wrong_owners > 0 THEN
    RAISE EXCEPTION 'table or sequence owner is not memora; do not apply until ownership is reviewed';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM pg_roles
    WHERE rolname IN (
      'commerce_app',
      'experience_app',
      'commerce_migrate',
      'experience_migrate'
    )
      AND rolsuper
  ) THEN
    RAISE EXCEPTION 'a proposed service role already exists as SUPERUSER';
  END IF;
END
$$;

DO $$
DECLARE
  role_name text;
BEGIN
  FOREACH role_name IN ARRAY ARRAY[
    'commerce_app',
    'experience_app',
    'commerce_migrate',
    'experience_migrate'
  ]
  LOOP
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = role_name) THEN
      EXECUTE format(
        'CREATE ROLE %I LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS NOINHERIT',
        role_name
      );
    END IF;
  END LOOP;
END
$$;

GRANT CONNECT ON DATABASE memora_v3 TO commerce_app, experience_app;
GRANT CONNECT ON DATABASE memora_v3 TO commerce_migrate, experience_migrate;

DO $$
DECLARE
  schema_name text;
BEGIN
  FOREACH schema_name IN ARRAY ARRAY[
    'catalog', 'pricing', 'inventory', 'design', 'ordering',
    'personalization', 'production', 'fulfillment', 'after_sales'
  ]
  LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO commerce_app', schema_name);
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO commerce_app',
      schema_name
    );
    EXECUTE format(
      'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO commerce_app',
      schema_name
    );
    EXECUTE format('GRANT USAGE, CREATE ON SCHEMA %I TO commerce_migrate', schema_name);
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO commerce_migrate',
      schema_name
    );
    EXECUTE format(
      'GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA %I TO commerce_migrate',
      schema_name
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE memora IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO commerce_app',
      schema_name
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE memora IN SCHEMA %I GRANT USAGE, SELECT ON SEQUENCES TO commerce_app',
      schema_name
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE commerce_migrate IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO commerce_app',
      schema_name
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE commerce_migrate IN SCHEMA %I GRANT USAGE, SELECT ON SEQUENCES TO commerce_app',
      schema_name
    );
  END LOOP;

  FOREACH schema_name IN ARRAY ARRAY['memory', 'platform']
  LOOP
    EXECUTE format('GRANT USAGE ON SCHEMA %I TO experience_app', schema_name);
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO experience_app',
      schema_name
    );
    EXECUTE format(
      'GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA %I TO experience_app',
      schema_name
    );
    EXECUTE format('GRANT USAGE, CREATE ON SCHEMA %I TO experience_migrate', schema_name);
    EXECUTE format(
      'GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA %I TO experience_migrate',
      schema_name
    );
    EXECUTE format(
      'GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA %I TO experience_migrate',
      schema_name
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE memora IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO experience_app',
      schema_name
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE memora IN SCHEMA %I GRANT USAGE, SELECT ON SEQUENCES TO experience_app',
      schema_name
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE experience_migrate IN SCHEMA %I GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO experience_app',
      schema_name
    );
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE experience_migrate IN SCHEMA %I GRANT USAGE, SELECT ON SEQUENCES TO experience_app',
      schema_name
    );
  END LOOP;
END
$$;

-- What Commerce needs outside its own schemas. New columns of iam.users are not included by themselves.
GRANT USAGE ON SCHEMA iam, platform TO commerce_app;
GRANT SELECT (
  id, full_name, account_type, email, phone, email_verified_at, phone_verified_at, status,
  terms_version, terms_accepted_at, last_login_at, created_at, updated_at
) ON iam.users TO commerce_app;
GRANT SELECT ON platform.assets TO commerce_app;
GRANT SELECT, INSERT ON platform.audit_events TO commerce_app;

-- A migration that adds a foreign key needs REFERENCES on the table it points to.
GRANT USAGE ON SCHEMA iam, platform TO commerce_migrate;
GRANT USAGE ON SCHEMA iam, ordering TO experience_migrate;
GRANT REFERENCES ON iam.users TO commerce_migrate, experience_migrate;
GRANT REFERENCES ON platform.assets TO commerce_migrate;
GRANT REFERENCES ON ordering.ring_items TO experience_migrate;

COMMIT;
