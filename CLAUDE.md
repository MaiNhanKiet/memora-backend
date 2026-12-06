# MEMORA Backend

NestJS 11 monorepo: 4 microservices (`iam`, `commerce`, `operations`, `experience`) + 1 API Gateway. Converted from the former `.cursor/` kit.

## Where the guidance lives
- `.claude/rules/00-memora-core.md` — always-on core rules (scope, security, verification, Vietnamese summaries). Other files in `.claude/rules/` load automatically when you touch matching paths (Gateway, business services, proto/gRPC, IAM auth, Prisma/RBAC, ops/deploy, HTTP contracts, TypeScript quality).
- `.claude/skills/` — task workflows: `plan-api`, `implement-api`, `review-api`, `create-grpc-rpc`, `prisma-migration-seed`, `auth-change-review`, `debug-and-fix`, `refactor-structure`, `implement-business-api`, `git-workflow`.
- `.claude/settings.json` — hooks: env files (`.env`, `.env.*`, `*.env`) need the developer's approval on each read/edit, private keys and credential JSON are always blocked; advisory architecture-boundary check after edits.
- Docs: `docs/architecture/` (start with `memora-backend-4-service.md`). To add an API to Commerce, Operations or Experience, follow `docs/architecture/business-service-api-recipe.md` (skill `implement-business-api`).
- Database baseline: `db/` (BM04, 74 tables). No foreign keys across services; verify cross-service ids through contracts.

## Commands
- `npm run verify` — full pre-merge suite (typecheck, lint, jest, proto, boundaries, guardrails), one line per check; add `-- --build` to also build
- `npm run wt:new -- <name> <branch> [-Base origin/dev]` / `npm run wt:remove -- <name> [-Force] [-DeleteBranch]` — agent worktree in `../wt/<name>` sharing `node_modules` and Prisma `generated` through junctions (Windows); remove deletes the junctions first, never the targets
- `node .claude/scripts/check-boundaries.cjs --all` — architecture boundary scan
- `node --test .claude/tests/guardrails.test.cjs` — hook/boundary guardrail tests

## Reminders
- Create new branches from latest `dev`; never git commit/push/merge without explicit user authorization.
- Conventional Commits (`type(scope): summary`), scope = owning domain.

## Commit messages (from `.cursorrules`)
When generating Git commit messages:
- Follow Conventional Commits. Format: `<type>(<scope>): <summary>`.
- Types: feat, fix, refactor, test, docs, ci, infra, chore.
- Use the owning MEMORA domain as scope.
- Write in English, with lowercase imperative summaries.
- Keep the subject within 72 characters.
- Do not generate long paragraphs by default; add a short body only for complex changes.
- Generate messages based on staged changes.
- Never include credentials or secrets.
- Full detail (scopes, breaking changes, body rules): skill `git-workflow`.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
