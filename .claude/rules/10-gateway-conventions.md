---
description: Gateway module ownership and placement. Apply to API Gateway feature or module changes.
paths:
  - "apps/api-gateway/src/modules/**/*.ts"
  - "apps/api-gateway/src/app.module.ts"
---

# Gateway: Domain -> Feature -> Layer

- Use `modules/<domain>/<feature>/{controllers,dto,docs,mappers,...}` only for files actually required. Keep domain-wide `clients/` and `<domain>.module.ts` as composition root; no domain-level dump of unrelated DTOs/controllers.
- Do **not** scaffold future features or split into Nest feature modules without real DI/lifecycle needs. Never duplicate a domain gRPC client/provider.
- HTTP controller: validate DTO, annotate Swagger/authorization, map to RPC, return public response. No Prisma, Redis session implementation, IAM token signing or domain transaction logic.
- `@Public()` must be intentional; absence of RBAC metadata does not make a route public. Preserve guard order `JwtAuthGuard -> RolesGuard -> PermissionsGuard` and public exemptions.
- For sensitive business actions, Gateway RBAC is coarse; the owning service enforces ownership, assignment and state transitions.
- Read `docs/architecture/api-gateway-structure.md`. Existing feature shape takes precedence over examples.

## gRPC clients

- A domain's gRPC client lives in `modules/<domain>/clients/<name>-grpc.client.ts`, never in `modules/<domain>/<feature>/clients/`. Several features of the domain inject the same client.

## Route authorization

- Authorize a route with `@RequirePermissions(PERMISSIONS.X)`. Do not add `@Roles` when the permission already expresses who may call the route: RBAC is managed through role-permission grants in IAM, and a hard-coded role defeats those grants.
- `@Roles` is allowed only when no permission code expresses the rule yet (a pending decision). Then leave a comment with the reason, use only the six system role codes (`CUSTOMER`, `STORE_STAFF`, `MANAGER`, `JEWELER`, `DELIVERY_STAFF`, `ADMIN`; see `apps/iam-service/prisma/system-roles.ts`), and list the route in `docs/architecture/api-gateway-structure.md` "Pending role-based routes".
- When one route serves several scopes (for example manager view vs assigned-jeweler view), pick the scope from permissions, not role names, and call one RPC per scope. Never send roles or permissions to the owning service.
- Removing or replacing a `@Roles` changes who may call the route only if the permission is granted to other roles. Check `docs/architecture/iam-permission-matrix.md` first; a change that widens access is a privilege-policy change and needs approval.

## Feature Transport Organization

Follow Domain → Feature → Layer by default.

- If a feature uses only one transport (HTTP REST,
  SSE, or WebSocket), do not create a transport folder.
- If a feature uses two or more transports, group
  transport-specific files under http/, sse/,
  and/or websocket/.
- Create only transport folders actually required.
- Keep transport-independent logic at feature level.
- Do not duplicate business logic between transports.
- Keep shared domain gRPC clients in domain/clients/.
- Do not refactor existing features solely to enforce
  this convention.
- Preserve existing routes, contracts and DI wiring.
