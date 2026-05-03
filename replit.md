# Beacon — UAHP-Beacon Liveness Tracking

## Overview

Beacon is a production-quality liveness-tracking service for AI agents implementing the UAHP-Beacon protocol. It issues cryptographically signed death certificates (Ed25519) when agents stop sending heartbeats.

This is a pnpm workspace monorepo with two deployable artifacts:
- **`artifacts/api-server`** — Node.js/Express backend serving `/v1` and `/api` paths
- **`artifacts/beacon`** — React/Vite frontend at `/`

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: SQLite via `better-sqlite3` (file: `data/beacon.db`)
- **Signing**: Ed25519 via Node.js `crypto` (keys in `data/keys/`)
- **Validation**: Zod (`zod/v4`)
- **API codegen**: Orval (from `lib/api-spec/openapi.yaml`)
- **Build**: esbuild
- **Frontend routing**: wouter
- **Charts**: recharts (heartbeat timeline on agent detail page)

## Architecture

```
/v1/agents/register          POST  — Register agent, get agent_id + api_key
/v1/agents/:id/heartbeat     POST  — Send heartbeat (Bearer auth)
/v1/agents/:id/status        GET   — Live status (alive/degraded/dead)
/v1/agents                   GET   — List all agents
/v1/agents/:id/heartbeats    GET   — Heartbeat history
/v1/certificates/:id         GET   — Fetch death certificate
/v1/certificates/:id/verify  POST  — Verify Ed25519 signature
/v1/server/public-key        GET   — Server's raw base64 public key
/v1/health                   GET   — Stats (total/alive/degraded/dead/certs)
/v1/events/recent            GET   — Recent activity stream
```

## Backend Key Files

- `artifacts/api-server/src/app.ts` — Express app, bootstrap (initKeys + startReaper)
- `artifacts/api-server/src/lib/db.ts` — SQLite schema (agents, heartbeats, death_certificates, events)
- `artifacts/api-server/src/lib/signing.ts` — Ed25519 keypair management + sign/verify
- `artifacts/api-server/src/lib/reaper.ts` — Background reaper loop (5s interval) issuing death certs
- `artifacts/api-server/src/lib/ids.ts` — ID generation (`agt_`, `cert_`, `bk_` prefixes)
- `artifacts/api-server/src/routes/v1-agents.ts` — Agent CRUD + heartbeat
- `artifacts/api-server/src/routes/v1-certificates.ts` — Certificate fetch + verify
- `artifacts/api-server/src/routes/v1-server.ts` — Public key + health endpoints
- `artifacts/api-server/src/routes/v1-events.ts` — Recent events stream

## Frontend Pages

- `/` — Landing (beacon animation, event ticker, protocol overview)
- `/demo` — Interactive demo (3-panel: register/heartbeat/certificate)
- `/dashboard` — Live agent table + stat tiles
- `/dashboard/agents/:id` — Agent detail + heartbeat scatter chart
- `/dashboard/certificates/:id` — Certificate JSON + signature verify
- `/spec` — UAHP-Beacon v0.1 spec (TOC sidebar)
- `/quickstart` — cURL/Python/JavaScript examples

## Frontend Key Files

- `artifacts/beacon/src/api/client.ts` — Typed fetch wrappers for all /v1 endpoints
- `artifacts/beacon/src/components/StatusBadge.tsx` — alive/degraded/dead badge
- `artifacts/beacon/src/components/Layout.tsx` — Nav + footer
- `artifacts/beacon/src/index.css` — Beacon color palette (#0A0E1A bg, #FFB627 amber accent)

## Key Commands

- `pnpm run typecheck` — full typecheck across all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from OpenAPI spec
- `pnpm --filter @workspace/api-server run dev` — run API server locally
- `pnpm --filter @workspace/beacon run dev` — run frontend locally

## Data

- SQLite DB: `data/beacon.db` (created on first run)
- Ed25519 keypair: `data/keys/server.pem` + `data/keys/server.pub` (generated on first run)
- Rotating the keypair invalidates all existing death certificates

## Protocol Notes

- State machine: alive → degraded (after `interval_seconds`) → dead (after `interval_seconds + grace_period_seconds`)
- Death certificates are signed over canonical JSON (keys sorted alphabetically, no whitespace, `signature` field excluded)
- API key stored as SHA-256 hash; plaintext never persisted
- Reaper runs every 5 seconds

See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details.
