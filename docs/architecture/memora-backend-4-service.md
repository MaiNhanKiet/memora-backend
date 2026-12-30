# MEMORA — Backend Architecture & Domain Ownership

> **ADR-001 · Status: ACCEPTED (service topology)**  
> **Decision date:** 2026-10-17  
> **Scope:** NestJS backend monorepo, API Gateway, PostgreSQL domain schemas, microservice boundaries, integration and deployment  
> **Target:** **3 business microservices + 1 API Gateway** (4 until 2026-12-28)  
> **Amendment 2026-12-28 (V3):** `operations-service` was merged into `commerce-service`, so orders, production and delivery can commit in one database transaction on `memora_v3`. `commerce-service` keeps its name, port and image and owns nine domains. The four former Operations domains keep their RPC names, proto packages and `OPERATIONS_*` settings. Until each domain is rewritten for V3, calls between the two former halves still go over gRPC, from the service to itself.  
> **Implementation status:** ADR-001 is accepted. Source now contains all three business services plus the Gateway. Business behavior, database roles, and production rollout are not at the same stage. See [Current source and rollout](#11-current-source-and-rollout) and [business-service-structure.md](business-service-structure.md).

## 1. Architectural decision

MEMORA adopts **three independently deployable business microservices**:

1. **IAM Service** (`iam-service`): identity, authentication, authorization and verified customer/guest identity.
2. **Commerce Service** (`commerce-service`): product catalog, pricing, inventory, pre-order design, orders, payments, personalization, production, fulfillment and after-sales.
3. **Experience Service** (`experience-service`): digital memory, AI consultation and shared platform capabilities.

A separate **API Gateway** (`api-gateway`) exposes public HTTP endpoints, applies request-level security and forwards commands/queries to their owning service. **The Gateway is not counted as a business microservice** and does not own business tables.

> **Architectural principle:** 12 database domains **do not** mean 12 microservices. A service may own several domains. Domain → Feature defines code organization; service ownership defines the deployment and data boundary.

### 1.1 Logical topology

```mermaid
flowchart TB
    Client[Web / Mobile / Staff / IoT clients] --> CF[Cloudflare Tunnel]
    CF --> GW[API Gateway - REST / Swagger]
    GW --> IAM[IAM Service]
    GW --> COM[Commerce Service]
    GW --> EXP[Experience Service]
    COM <-->|Events / queries| EXP
    IAM <-->|Identity contracts| COM
    IAM <-->|Identity contracts| EXP
    IAM --> PG[(PostgreSQL 17 - iam)]
    COM --> PG2[(PostgreSQL 17 - commerce schemas)]
    EXP --> PG4[(PostgreSQL 17 - experience schemas)]
```

The three PostgreSQL nodes in the diagram represent **logical schema ownership, not four running PostgreSQL servers**. Initially they may reside in **one PostgreSQL instance/database** with separate credentials and schema privileges. Redis, object storage and approved AI/search infrastructure are shared *infrastructure*, not additional business microservices.

## 2. Canonical mapping: 12 domains → 3 services

The domain names and proposed table counts follow **MEMORA Database Master Tracker — Guest v1.0**. The service mapping is the architectural decision accepted on 2026-10-17 and amended on 2026-12-28.

| Microservice | Owned database domain | Proposed tables | Primary responsibility |
|---|---|---:|---|
| IAM | `iam` | 6 | Accounts, identities, RBAC |
| Commerce | `catalog` | 8 | Ring templates, variants, materials and gemstone compatibility |
| Commerce | `pricing` | 3 | Price items, price history, pricing rules |
| Commerce | `inventory` | 5 | Ring blanks, gemstones, reservations and inventory ledger |
| Commerce | `design` | 2 | Carts and pre-order ring design drafts |
| Commerce | `ordering` | 9 | Orders, ring item versions, quotes, payments and final confirmation |
| Commerce | `personalization` | 9 | Consents, sources, capture, design review and change requests |
| Commerce | `production` | 14 | Production lock, work orders, laser, remake and QC |
| Commerce | `fulfillment` | 3 | Delivery/pickup, recipient verification, handover proof |
| Commerce | `after_sales` | 4 | Claims, custody, maintenance plans and claim history |
| Experience | `memory` | 3 | Memory cards, content and access grants |
| Experience | `platform` | 8 (V3: 6) | LightRAG, AI consultation, audit, notifications, files, settings |
| **TOTAL** | **12 domains** | **74** | **73 core + 1 optional table** |

**By deployable service:** IAM **6**, Commerce **57**, Experience **11** proposed tables. The source tracker reports **956 proposed fields**. The tracker explicitly says the schema is a **proposed logical baseline, not deployed DDL**. ERD/physical schema and pending schema changes require separate sign-off.

### 2.1 API Gateway — not a data owner

- Provides public REST/HTTP contracts, input validation, authentication/authorization guards, documentation, rate limiting as appropriate and error mapping.
- Delegates business commands/queries to the domain-owning service through versioned internal contracts.
- May perform lightweight presentation-level aggregation; must **not** own domain transactions or bypass business services.
- Must **not** directly update orders, payment state, production locks, consent, biometric source or inventory.

## 3. Service responsibilities and authoritative data

### 3.1 `iam-service`

**Domain:** `iam` (5 tables on V3).  
**Source of truth:** accounts, role assignments, permissions, verified guest/customer ownership identity.

Key tables: `users` (accounts and guests, `account_type` REGISTERED or GUEST), `roles`, `permissions`, `user_roles`, `role_permissions`.

- Owns account lifecycle, authentication, token/session policy, RBAC and identity verification.
- Guest Orders may be owned by **verified Customer Identity without requiring an account** (DB Decisions D01–D03).
- On V3 the owner key in business data is `users.id`. Until a service moves to V3 it still reads `customerIdentityId`, which IAM fills with `users.id`.
- Other services verify protected actions through IAM contracts.
- One approved exception to data ownership: when an account takes over a guest profile, IAM moves that guest's rows in the other schemas inside one transaction (`docs/plans/active/iam-v3-auth.md` section 3.4).
- No other service may write IAM tables directly.

### 3.2 `commerce-service`

**Domains:** `catalog` (8), `pricing` (3), `inventory` (5), `design` (2), `ordering` (9), `personalization` (9), `production` (14), `fulfillment` (3), `after_sales` (4) — **57 tables**.

- **Catalog:** Ring Templates, GLB/engraving constraints, materials, template variants, gemstones and compatibility.
- **Pricing:** price items, approved price versions, pricing rules and price snapshots used in commercial quotes.
- **Inventory:** stocks, allocations, reservation/consumption and immutable movements ledger.
- **Design:** Cart and Ring Design Draft **before** order creation.
- **Ordering:** Orders, Ring Items/Versions, Quotes, Final Confirmation, payment/refund ledger and P1/P2/P3 financial gates.
- `ordering` owns payments and financial idempotency. Payment callback/webhook processing must not be duplicated in another domain.
- **Only `inventory` writes stock**: reserve/allocate/consume/release go through its contract(s).
- **Personalization:** consents, source bindings, fingerprint/soundwave capture sessions and attempts, protected source metadata, placements, design reviews and change requests.
- **Production:** Production Lock, packages, laser process profiles, work orders/steps, jeweler assignments, laser executions, remake lineage and final QC.
- **Fulfillment:** handover session and immutable proof, delivery/redelivery attempts, recipient verification.
- **After-sales:** claims, claim events, maintenance policy and chain of custody.
- Production, fulfillment and after-sales must verify the upstream order and IAM conditions; they may not accept a frontend assertion that P2 was paid or consent approved.

**Production Lock preconditions:** Manager Approval **and** verified Customer Final Confirmation for the exact Ring Item Versions **and** valid Final Quote **and** P2 satisfied. The resulting lock is immutable.

### 3.3 `experience-service`

**Domains:** `memory` (3), `platform` (8) — **11 tables**.

- **Memory:** Memory Card, Memory Content and Access Grants; enforce activation, PIN and verified-owner policy.
- **AI / LightRAG:** knowledge documents and the messages of the advice chat. The index itself is in `memora-lightrag`; suggested rings come from `CatalogAdviceService` of Commerce ([plan](../plans/active/consultation-v3.md)).
- **Platform:** files (`assets`), notifications, audit events and settings. The table below uses the V3 names (`memora_v3`, 2026-12-27).

Platform table ownership is **explicit**, not an invitation for all services to write shared tables:

| Table(s) | Owner / access rule |
|---|---|
| `knowledge_documents` | Experience: the documents the advice chat answers from. The file is an asset; `lightrag_doc_id` is set as long as the index has the document |
| `chat_messages` | Experience: the advice chat. A conversation is its messages with one `conversation_id`; the owner of one from an anonymous guest is in Redis |
| `assets` | Experience: one row per file; the file itself goes straight to object storage. Every domain points to it by id |
| `notifications` | Experience: one row per person and event, in-app and email; other services send events |
| `audit_events` | Experience: append-only store of important actions; other services send them through the `platform-audit` queue |
| `settings` | Experience: 15 business settings with defaults in code, **never secrets** |

**Important:** An Experience outage must not allow an unsafe financial, consent or production transition, nor silently lose a business-critical audit event. Use locally persisted outbox/audit evidence, retry and reconciliation.

## 4. Main Flow ownership (MF01–MF04)

In this table "Operations" means the personalization, production, fulfillment and after-sales domains, which are part of `commerce-service` since 2026-12-28.

The business flows follow the **post-Review 2 baseline** in [`docs/requirements/`](../requirements/) (`MF01.md`–`MF04.md`, BM04 Review 2 Commitment). Those files are snapshots; the Drive file linked in each header wins if they differ. Step IDs use the form `MF0x-Snn`.

| Main Flow | Steps | Lead owner | Integration boundary |
|---|---|---|---|
| **MF01 — Configure & Place Ring Order** | S01 Explore & advice · S02 Configure (package NONE/FP/SW) · S03 Preview, estimate & Cart · S04 Checkout & identity (FP/SW privacy notice before P1) · S05 Create Order & Provisional Quote · S06 P1 gate (30%, FP/SW only) · S07 Personalization by package (Consent after P1 → FP in-store capture / SW audio → processing → placement or segment) · S08 Customer Approval & Submit | Commerce + Operations | Commerce for catalog, pricing, Cart/Draft, Order, Provisional Quote, P1 and inventory HOLD; Operations for Consent, Source, Capture, processing, placement, Customer Approval and Submit; Experience for LightRAG / share links; IAM for account and guest identity |
| **MF02 — Produce & Quality Check Ring Order** | S01 Manager Design Review · S02 Order design readiness · S03 Final Quote · S04 Customer Final Confirmation · S05 P2 / Certified reservation gate · S06 Production Lock · S07 Planning & allocation · S08 Production execution · S09 Manager Final QC · S10 `READY_FOR_HANDOVER` | Operations + Commerce | Operations for design review, Production Lock, work orders, laser, remake and QC; Commerce for Final Quote, Final Confirmation, P2 and inventory reservation/consumption |
| **MF03 — Complete Payment & Handover Order** | S01 Verify readiness · S02 Final balance · S03 Final payment (P3) · S04 Final Invoice & receipts · S05 Prepare fulfillment · S06 Verify recipient (QR) · S07 Full-Order handover · S08 `COMPLETED` · S09 Post-handover benefits (warranty, Maintenance Plan, Digital Memory) | Operations + Commerce + Experience | Commerce for P3, payment ledger, invoice and receipts; Operations for pickup/delivery, recipient verification, handover proof and plan activation; Experience for memory card activation and grants |
| **MF04 — Manage After-sales Services** | S01 Submit issue · S02 Identity & triage · S03 Inspect & Manager decision · S04 Authorize resolution · S05 Intake & custody · S06 Execute · S07 QC / refund settlement · S08 Handback · S09 Close claim | Operations | Commerce for SERVICE quotes, payments and refunds; IAM for identity; Experience for Memory entitlement changes |

**DATA_RIGHTS** is not an MF04 claim type (MF04-BR34). V3 has no request form for it (decided 2026-12-27): the customer contacts the store and an Administrator sets the account to `INACTIVE`. An app in the App Store or Google Play would need account deletion inside the app.

### 4.0 Legacy six-flow numbering

Older sources use the pre-Review 2 numbering: the Business Flow Decision Tracker, the 2026-10 API Master, and the `businessSource` of RBAC permissions (for example `MF05-15`, `MF06-02` in [iam-permission-matrix.md](iam-permission-matrix.md) and `libs/contracts/src/iam/permissions.ts`). Read them with this map. Do not renumber those historical citations.

| Legacy (six flows) | Current (four flows) |
|---|---|
| MF01 Discovery, Configuration & Design Draft + MF02 Order, Deposit & Personalization | **MF01** Configure & Place Ring Order |
| MF03 Review, Final Quote, Design Lock & Authorization + MF04 Production, Remake & Final QC | **MF02** Produce & Quality Check Ring Order |
| MF05 Final Payment, Handover & Digital Memory | **MF03** Complete Payment & Handover Order |
| MF06 After-sales Claim Handling (incl. data rights) | **MF04** Manage After-sales Services; data rights moved to the DATA_RIGHTS supporting use case |

### 4.1 Business invariants

- Guest/Customer Identity must be verified for actions requiring ownership. A login account is optional for a Guest Order.
- Before Checkout/P1 (MF01-S04), an FP/SW order shows the privacy/Consent notice and records the acknowledgement. That acknowledgement is **not** the formal Consent.
- Formal Consent is collected **after P1 SUCCEEDED and before** any source capture, upload or processing (MF01-S06/S07). A customer who refuses Consent after P1 gets no source collection or Submit; P1 is not refunded by default (MF01 AF14).
- Fingerprint capture happens in store on AS608 + ESP32 with Store Staff, at most 3 attempts per Capture Session; only an accepted sample is processed, and a failed session is replaced by a new one (MF01-BR14, AF06). Session and attempt history remain auditable.
- Ring Item Versions, quotes, payments and final confirmations follow the documented immutable/versioned gates.
- **Never** Production Lock until the full approval/confirmation/quote/P2 boundary is satisfied.
- A remake creates a new production attempt with lineage. It does not overwrite QC or automatically create another sale.
- Memory access and post-handover changes require verified owner and corresponding grant/PIN rules.

## 5. Data ownership, PostgreSQL and migrations

### 5.1 Initial physical database decision

Use **one PostgreSQL 17 instance** for MEMORA initially, organizing logical ownership by its 12 existing/proposed schemas. This is an implementation direction, **not a claim that every schema/table already exists**.

| Service DB role | Schemas permitted for writes |
|---|---|
| IAM DB role | `iam` |
| Commerce DB role | `catalog`, `pricing`, `inventory`, `design`, `ordering`, `personalization`, `production`, `fulfillment`, `after_sales` |
| Experience DB role | `memory`, `platform` |

Mandatory guardrails:

1. Give each service its **own DB credentials** and minimum schema privileges; do not reuse PostgreSQL superuser credentials in services.
2. **One schema has one write owner.** The service owning a domain also owns its Prisma models, migration files and schema rollout.
3. Transactions/FKs **within the same service's schemas** may be used where appropriate.
4. Review all proposed **cross-service foreign keys** in the logical ERD. Do not treat the tracker as authorization for cross-service runtime SQL/repository access. Prefer stable UUID references plus contract checks where service boundaries require independence.
5. No distributed ACID transaction across Commerce/Experience. Use persisted state transitions, idempotent commands, outbox/events, retries and compensating workflows.
6. Preserve migration backward compatibility during rolling releases; schema changes need a migration checklist, preflight and rollback/recovery plan.
7. Redis is for ephemeral sessions/locks/cache/queues, not the authoritative ledger. Protected Fingerprint/Soundwave files belong in access-controlled object storage; PostgreSQL stores metadata. Qdrant contains approved LightRAG knowledge only (DB Decision D16).

> **Approval note:** The tracker records **D15 (“one PostgreSQL with domain schemas”) as PROPOSED**. This document accepts that pattern as MEMORA's **initial deployment direction**; physical DDL, permission design and cross-service FK exceptions remain subject to technical approval.

### 5.2 Inter-service communication

| Link | Preferred mechanism | Example purpose | Status |
|---|---|---|---|
| Gateway → IAM/Commerce/Experience | gRPC request/response | Public API queries and commands | Architectural guideline; contracts per feature |
| Commerce → itself (former Operations → Commerce and back) | gRPC command/query through `COMMERCE_GRPC_URL` | Check financial gate, inventory reservation, reconcile, claim and production checks | Temporary; removed domain by domain in the V3 rewrite |
| Commerce → Experience | Transactional outbox + asynchronous event | Handover completed, evidence/notification, memory activation | Event transport TBD |
| Domain services → IAM | gRPC + selected events | Ownership / permissions verification | IAM contract evolution TBD |

Rules: document **timeout, retries, idempotency key, error semantics, correlation ID and contract version** for every integration. A message broker is not chosen solely by this ADR; evaluate BullMQ/Redis or a dedicated broker against ordering, delivery and recovery requirements.

## 6. NestJS monorepo layout

```text
apps/
├── api-gateway/
├── iam-service/
├── commerce-service/
│   └── src/modules/
│       ├── catalog/
│       ├── pricing/
│       ├── inventory/
│       ├── design/
│       ├── ordering/
│       ├── personalization/
│       ├── production/
│       ├── fulfillment/
│       └── after-sales/
└── experience-service/
    └── src/modules/
        ├── memory/
        └── platform/

libs/
├── contracts/        # Shared versioned gRPC/protobuf + transport contracts ONLY
├── common/           # Framework-agnostic utilities, logging, error standards, etc.
└── ...               # Shared technical libraries; not cross-owner domain repositories

deploy/
├── infra/            # PostgreSQL, Redis and tunnel / platform infrastructure
└── backend/          # Gateway and independently built service images
```

The domain folders above exist. Feature folders and the four layers follow [business-service-structure.md](business-service-structure.md). IAM is organized as `application/`, `presentation/`, and `repositories/`; do not copy that tree into the other two services.

### 6.1 Gateway modules are domain/feature based

```text
apps/api-gateway/src/modules/
├── iam/auth/
├── catalog/ring-templates/
├── design/carts/
├── ordering/orders/
├── personalization/capture/
├── production/work-orders/
└── memory/cards/
```

- Organize as **Domain → Feature → internal layers**. Do not organize all Gateway APIs under a `commerce-service/` folder merely because they share a backend process.
- For HTTP-only features, use `controllers/`, `dto/`, `docs/` directly.
- Introduce `http/`, `sse/` or `websocket/` subfolders **only when the feature needs more than one transport**.
- Public routes follow business resources, e.g. `/api/v1/catalog/templates`, `/api/v1/cart/items`, `/api/v1/orders` — not microservice process names.
- Shared contracts may be referenced by multiple apps, but **business repositories/models must not be imported across service ownership boundaries**.

## 7. Deployment, CI/CD and Git workflow

### 7.1 Deployment target

- **Four application runtimes at full rollout:** `api-gateway`, `iam-service`, `commerce-service`, `experience-service`.
- One-shot Prisma migration containers/jobs are **not** additional microservices.
- Each runtime has its own Docker image, health/readiness probes, logs, environment configuration and migration version.
- Run on the existing MEMORA Mini PC using Docker Compose and Cloudflare Tunnel until operational needs justify changing orchestration.
- Do not publish PostgreSQL/Redis to the public internet. Cloudflared inside Docker must reach Gateway on a **shared Docker network** (not the tunnel container's `127.0.0.1` unless it uses an appropriate host-network configuration).
- Do not overwrite or restart unrelated Docker Compose projects on the host.
- Deploy release images by immutable digest/commit SHA after CI gates; bootstrap/rollback/backup procedures remain explicit.

### 7.2 GitHub branches

Adopt **GitHub Flow** with stable `main` and short-lived branches:

```text
<type>/<domain>-<feature>

feat/catalog-ring-templates
feat/design-guest-cart
feat/ordering-create-order
feat/personalization-fingerprint-capture
fix/iam-refresh-rotation
infra/mini-pc-bootstrap
ci/ghcr-publish
```

A feature branch may change Gateway, owning microservice, contracts, tests and migrations together. **Do not** create long-lived branches named only `iam-service`, `commerce-service`, etc. PRs should identify associated MF01–MF04 (step `MF0x-Snn` when useful), impacted domains, schema/proto changes and automated test evidence.

## 8. Implementation stages

| Stage | Scope | Exit criteria (summary) |
|---|---|---|
| **G0 — Current foundation** | API Gateway, IAM, Mini PC infrastructure, CI/CD | Identity/RBAC verified; runner, secrets, image publish and health validated |
| **G1 — Commerce** | Catalog → Pricing → Design/Cart → Ordering/Payment → Inventory | MF01-S01..S06 and the MF02/MF03 financial gates (Final Quote, P2, P3, invoice) tested, migrations/contracts reviewed |
| **G2 — Operations** | Consent/Capture → Review/Lock → Production/QC → Handover/After-sales | MF01-S07/S08, MF02, MF03 handover and MF04 flows: audit, idempotency and failure recovery verified |
| **G3 — Experience** | LightRAG/share support for MF01; Digital Memory and platform capabilities for MF03-S09 | Governed AI content, secure memory activation, notifications/audit pipelines |
| **G4 — Hardening** | Security, performance, backup/restore, release procedures | E2E/regression, restore rehearsal, access review and controlled release |

The stage order describes **ownership and priorities**, not a strict requirement to finish one entire service before starting another dependent feature. Experience capabilities needed for MF01 may be implemented early.

## 9. Decision register

### Accepted in this ADR

- **3 microservices + 1 API Gateway** (amended 2026-12-28; the 2026-10-17 decision had 4).
- Domain allocation: IAM `iam`; Commerce `catalog`, `pricing`, `inventory`, `design`, `ordering`, `personalization`, `production`, `fulfillment`, `after_sales`; Experience `memory`, `platform`.
- **Only the `inventory` domain modifies stock**; production uses its contracts.
- **Digital Memory and platform tables stay in Experience**, with explicitly controlled cross-service events and access.
- Gateway organized by **Domain → Feature**, not backend service names.

### Not yet finalized by this ADR

- Physical ERD/schema changes and cross-service FK exceptions (tracker D15 is `PROPOSED`).
- Exact gRPC proto definitions, event names/payloads, outbox transport, timeout/retry/SLO policy.
- Security DB grants and migration orchestration for every new service.
- `maintenance_plans` optional policy: tracker D14 is **DECISION REQUIRED**.
- Detailed data rights, evidence, notifications and audit failure recovery contracts.

## 10. References

- [MEMORA Database Master Tracker — Guest v1.0](https://docs.google.com/spreadsheets/d/1TAcBkuald9TVt4B-GN46UD0j8ddT7IH8mwgVD3ALiak/edit): `OVERVIEW`, `DOMAINS`, `TABLES`, `DECISIONS`.
- [`docs/requirements/`](../requirements/): post-Review 2 Main Flows `MF01.md`–`MF04.md` and `MEMORA_BM04_Review2_Commitment.md` (WF-xx, F-xx). Current business baseline.
- [MEMORA Business Flow Decision Tracker](https://docs.google.com/spreadsheets/d/1czN5EyjeTFN3wAwguPuk-Boh4YBlKmjdeOCUVx_C_cE/edit): decision summary in the legacy six-flow numbering (see section 4.0).
- MEMORA `REPORT 3.docx` and `REPORT 7.docx`: business behavior, requirements and architecture context.
- MEMORA architecture decision made 2026-10-17: service topology and domain ownership (amended 2026-12-28).
- [Business service structure](business-service-structure.md): target Domain → Feature → Layer convention for Commerce and Experience.

## 11. Current source and rollout

Labels mean different things. **Accepted** is still section 9. **Implemented** means the repository contains the code. **Configured** means CI or Compose declares it. **Proposed** means a review artifact that has not been executed. **Deployed** means the default Mini PC release starts it. This document does not claim a live GitHub Actions run or a live database check.

| Area | State |
|---|---|
| IAM business behavior | **Implemented.** Auth, guest identity, RBAC, and admin gRPC/HTTP exist. Prisma migrations exist. The V3 schema has 5 models (`prisma/migrations-v3`); `prisma/migrations` is the history of the old `memora` database. |
| Commerce | **Implemented** on the V3 tables (`memora_v3`, `prisma/schema.prisma`). Nine domain modules. The code of the old `memora` tables was deleted on 2026-12-30. `prisma/legacy/schema.prisma` (71 models) and the two old migration histories next to it are never migrated again. |
| Experience | **Implemented.** Two domain modules (`memory`, `platform`) and **11** Prisma models. Platform is this domain, not a separate service. Both domains have business RPCs. |
| Health | **Implemented** on Gateway and all three business services. |
| Business gRPC for Commerce and Experience | **Implemented.** One proto per domain under `proto/`. |
| GHCR | **Configured.** Push to `main` is set up to publish five images: Gateway, IAM, IAM migrate, Commerce and Experience. Push to `dev` runs Quality and Security only. This ADR does not claim those packages exist in the registry. |
| Compose | **Configured.** Default backend project starts Gateway and IAM. Commerce and Experience are in profile `domain-services` and are not started by a normal deploy. |
| PostgreSQL roles | **Proposed.** `deploy/postgres/proposals/` is review SQL. It has not been applied. The deploy helper still refuses `--enable-domain-services` until grants are verified, and that refusal stays in place. |
| Production domain services | **Not deployed.** A default release does not start them and must not be described as a four-application production rollout. |

---

**Usage in Cursor:** This file is `docs/architecture/memora-backend-4-service.md`. Treat the **Accepted** decisions as the architecture baseline. Section 11 separates implemented source from configured CI, proposed SQL, and the default Mini PC deploy.
