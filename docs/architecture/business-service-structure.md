# Business service structure

Target convention for **Commerce** and **Experience**. IAM already has business code and is not retrofitted by this document. The Catalog example below is a **target layout**, not a description of code that exists today.

Current source for those two services started as a foundation: an app module, empty domain modules, health checks, a service-local PostgreSQL pool, and shared infrastructure (gRPC proto registry, internal caller guard, `PrismaService`, Gateway client helpers). There are no feature folders, business gRPC handlers, or domain policies yet. `business-service-api-recipe.md` lists what is wired and how to add the first API.

## 1. Shape

```text
Service → Domain → Feature → Layer
```

```text
apps/commerce-service/src/
  commerce-service.module.ts          # process composition root
  health/                             # process health, not a business feature
  persistence/                        # process-wide pool for this service only; legacy-prisma/ is the old database
  modules/
    catalog/                          # domain module
      catalog.module.ts
      ring-templates/                 # feature
        ring-templates.module.ts
        presentation/
        application/
        domain/
        infrastructure/
```

A **domain** matches one owned PostgreSQL schema boundary inside the service (`catalog`, `pricing`, `personalization`, `memory`, and so on). A **feature** is one use-case group inside that domain, such as ring templates or capture sessions.

Create a layer directory only when that feature has code for it. Do not scaffold empty `presentation/`, `application/`, `domain/`, or `infrastructure/` folders.

## 2. Layer responsibilities

| Layer | Owns | Does not own |
|---|---|---|
| `presentation/` | Inbound adapters: gRPC controllers, event consumers (transport not decided yet), transport DTO mapping, transport errors | Business decisions, Prisma, transactions |
| `application/` | Use cases. Load state, call domain policy, ask infrastructure to persist, define transaction boundaries | gRPC decorators, Prisma models, HTTP |
| `domain/` | Entities, value objects, policies, invariants, domain errors | Nest modules, Prisma, brokers, clocks from the framework |
| `infrastructure/` | Prisma repositories, object storage, outbound HTTP, outbound gRPC clients, event publishers | Use-case branching and invariants |

Inbound gRPC controllers and event consumers live in the feature `presentation/` folder (`*.grpc.controller.ts`; an event consumer gets its own file under `events/` once a transport is chosen). They validate the transport payload, call one application service, and map the result or error.

Application services and use cases live in `application/`. One class per use case is enough when the behavior is separate. A small feature may keep a single application service.

Domain policies and invariants live in `domain/`. Examples: a template code is unique within the catalog, a price snapshot cannot change after a quote is issued. Those rules stay free of persistence so they can be tested without a database.

Prisma repositories and external adapters live in `infrastructure/`. Repositories implement a port declared by `application/` or `domain/`. They are the only place in the feature that imports the generated Prisma client or talks to `pg`.

## 3. Domain module and feature module

The **domain module** (`catalog.module.ts`) is the composition root for that domain. It imports the feature modules that exist and exports only the application ports that another domain **in the same service** is allowed to call.

The **feature module** (`ring-templates.module.ts`) wires one feature: presentation controllers, application services, and infrastructure providers. It does not import another feature's infrastructure.

Split a feature into its own Nest module when it has its own providers or a lifecycle. Keep a single file pair inside the domain module when a feature is one use case and one repository. Do not create a module per class.

## 4. Dependency direction

Allowed imports inside a feature:

```text
presentation → application → domain
infrastructure → application ports and domain types
feature module → all four, for providers only
```

Forbidden:

- `domain` importing Nest, Prisma, gRPC, or another feature.
- `application` importing a Prisma client, a repository class, or a controller.
- `presentation` importing `infrastructure`.
- A feature importing another feature's repository or Prisma model.
- Any business service importing another service's Prisma client, repository, or `apps/<other>/src`.

Cross-feature use inside one service goes through an application port exported by the domain module. Cross-service use goes through gRPC or an event contract in `proto/` and `libs/contracts`. A shared SQL transaction across services is not available.

Circular imports are a design error. If two features need each other, move the shared rule into the owning feature and pass an identifier, or publish a domain event inside the service. Do not import both feature modules from each other.

## 5. Sharing code

| Need | Where |
|---|---|
| Policy used by two features in one domain | That domain's shared folder, for example `modules/catalog/shared/`, with no Prisma |
| Port used by two domains in one service | Application port exported by the owning domain module |
| Port to **another service** used by several domains in one service | `modules/shared/<capability>/`, see section 6.1 |
| PostgreSQL pool for the process | `src/persistence/` of that service. One pool per process, not one global client for the monorepo |
| ENV validation, logging, tracing, gRPC message types | `libs/config`, `libs/logger`, `libs/observability`, `libs/contracts` |
| Business repository or entity | Stays in the owning service. Never `libs/` |

`libs/` is for technical code that has no domain invariant. Do not add a monorepo `PrismaService` or a shared business repository library.

## 6. Ports and dependency injection

The application layer declares the port:

```text
application/ring-template.repository.ts   # interface only
infrastructure/prisma-ring-template.repository.ts
```

The feature module binds the interface token to the Prisma implementation. Tests replace the token. Presentation and application code depend on the token, not on the class that opens the database.

### 6.1 Calling another service (outbound port and adapter)

`commerce-service` hosts nine domains and has two code areas (`check-boundaries.cjs` keeps them apart):

- `src/modules/<domain>`: V3 code on `PrismaService` (`prisma/schema.prisma`, database `memora_v3`). Only these domains are loaded by `CommerceServiceModule`. A domain imports itself and `modules/shared/`, never another domain. What must commit together does so in one transaction, with a direct call.
- `src/legacy/<domain>`: code of the old database `memora` on `LegacyPrismaService` (`prisma/legacy`). It compiles and its tests run, but nothing loads it, and its gRPC methods answer `UNIMPLEMENTED`. The V3 step of a domain replaces it and deletes what no other legacy code imports. Inside it, the former Operations domains and the older Commerce domains still talk over gRPC.

A use case that needs another service depends on a **port**, never on a gRPC client class. The adapter that makes the call lives in `infrastructure/`, next to the port.

Name the port after **what the use case needs**, not after the service it calls. One port per capability, even when several ports call the same service:

```text
Production side → order side: ORDER_PERSONALIZATION_CONTEXT, ENGRAVING_SPEC, RING_ITEM_VERSION,
                              PRODUCTION_MATERIALS, ORDER_MILESTONES
Commerce → IAM:               JEWELER_AUTHORIZATION
```

Place the port by who uses it. The adapter goes in the `infrastructure/` folder beside it.

| Used by | Port | Adapter |
|---|---|---|
| One feature | `<domain>/<feature>/application/<capability>.port.ts` | `<domain>/<feature>/infrastructure/` |
| Several features of one domain | `<domain>/shared/<capability>/<capability>.port.ts` | `<domain>/shared/<capability>/infrastructure/` |
| Several domains of one service | `modules/shared/<capability>/<capability>.port.ts` | `modules/shared/<capability>/infrastructure/` |

Example, used by production, fulfillment and after-sales:

```text
modules/shared/order-milestones/
  order-milestones.port.ts                              # interface OrderMilestones + ORDER_MILESTONES token
  order-milestones.module.ts                            # { provide: ORDER_MILESTONES, useClass: adapter }, exports the token
  infrastructure/commerce-order-milestones.adapter.ts  # gRPC call to the ordering domain
```

Rules:

- **Port file:** an interface plus a `Symbol` token. Request and response types may reuse `@app/contracts`. Document the errors the use case can expect in the port's comment.
- **Adapter file:** name it `<target-service>-<capability>.adapter.ts`, for example `commerce-order-milestones.adapter.ts`. The class `implements` the port. An adapter that calls more than one service drops the service prefix: `memory-activation-eligibility.adapter.ts`.
- **What the adapter does:** sends the shared connection's `metadata()` (which carries the target's internal gRPC secret), sets a timeout, and translates gRPC status codes into Nest exceptions: `NOT_FOUND` → `NotFoundException`, `FAILED_PRECONDITION` / `ALREADY_EXISTS` → `ConflictException`, anything else → `ServiceUnavailableException`. It never logs the secret or a payload.
- **Module:** the module that owns the port binds the token to the adapter and exports **the token only**. Feature modules import that module, and use cases inject `@Inject(TOKEN) private readonly x: Port`.
- **`src/grpc/`:** keep it for the service's own gRPC hosting: the proto registry and the internal auth guard. Do not put business adapters there.
- **The contract** (proto and `libs/contracts`) belongs to the service that is called. See `business-service-api-recipe.md`.

#### One connection per target service

Adapters never open their own gRPC connection. Each service has one connection module per target service, and every adapter to that target injects it:

```text
modules/shared/<target>-grpc/<target>-grpc.module.ts   # provides and exports the <TARGET>_GRPC token
```

| Service | Connection modules |
|---|---|
| Commerce | `commerce-grpc` (ordering, catalog, inventory) and `operations-grpc` (after-sales, production, fulfillment, personalization), both to itself; `experience-grpc` (optional), `iam-grpc` (optional) |
| Experience | `commerce-grpc` (catalog, ordering; optional), `operations-grpc` (fulfillment, personalization; optional), both to Commerce |

- The token's value is an `OutboundGrpcConnection` from `@app/common` (`libs/common/src/grpc/outbound-grpc-connection.ts`): one `ClientGrpcProxy` for all proto files of that target, the same loader options as the gRPC servers (`longs: String`, `keepCase: false`), and `metadata()` with the correlation id and the target's internal secret. Nest closes it on shutdown.
- The module reads the target's URL and secret from config. A required target uses `getOrThrow`. An optional target passes `undefined`; adapters then check `isConfigured` and answer their own 503, or degrade.
- An adapter injects `@Inject(COMMERCE_GRPC) private readonly commerce: OutboundGrpcConnection`, gets typed clients with `this.commerce.service<XServiceClient>('XService')` and sends `this.commerce.metadata()`. It keeps its own timeout and error mapping.
- The two self connections send with `waitForReady`, so a worker that starts before the gRPC server listens waits instead of failing.
- To call a new proto file of an existing target, add it to that target's connection module. Do not create a second connection to the same target.

## 7. Errors, logging, transactions, authorization

Domain code throws domain errors (`TemplateCodeTaken`, `PriceImmutable`). Application code decides whether the use case can continue. Presentation maps those errors to gRPC status codes. Infrastructure translates driver errors into domain or application errors and does not leak SQL text to callers.

Use the shared logger and the existing correlation interceptor. Do not log database URLs, passwords, tokens, or raw biometric payloads.

A transaction spans one use case inside this service. Open it in `infrastructure` behind a unit-of-work port that the application calls. Do not start a transaction in a controller, and do not enlist another service's tables.

The API Gateway may enforce a coarse permission. The owning service authorizes the resource: ownership, state, and assignment. Do not trust a client-supplied actor id. Internal callers still have to be verified.

## 8. What not to add until a feature asks for it

Do not create a gRPC method, proto file, event, migration, or seed just to fill this tree. Health routes and the service database pool already exist at the process root. New business behavior starts in a feature under the owning domain, with only the layers that feature uses.
