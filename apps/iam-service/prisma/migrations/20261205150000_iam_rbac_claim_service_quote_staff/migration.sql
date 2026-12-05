-- MF04 backlog 4.7: allow Store Staff to manage service quotes.
INSERT INTO "iam"."role_permissions" ("role_id", "permission_id", "granted_by_user_id")
SELECT r."id", p."id", NULL
FROM "iam"."roles" r
JOIN "iam"."permissions" p ON p."code" = 'CLAIM_SERVICE_QUOTE_MANAGE'
WHERE r."code" = 'STORE_STAFF'
  AND r."is_active"
  AND p."is_active"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
