# BeraHost API — endpoint inventory for the mobile app

Source of truth: `~/workspace/berahost-agentbera-export`
(OpenAPI spec `lib/api-spec/openapi.yaml`, server `artifacts/api-server/src`).
Base URL is `{host}/api` — `artifacts/api-server/src/app.ts:57`
(`app.use("/api", router)`). Auth is the `x-api-key` header
(`lib/api-spec/openapi.yaml:2615-2619`) or `Authorization: Bearer <key>`.
API-key scopes are `read` / `write` / `payments`
(`artifacts/api-server/src/middlewares/requireAuth.ts:41-73`); a `write`
key also satisfies `read`.

Hosts: new (default) `https://berahost-fbeiqtj7.manus.space`,
old `https://berahost-gbyspbc3.manus.space` — separate databases.

## Wired in v1

### Public (no key)

| Endpoint | Source | Used for |
|---|---|---|
| `GET /api/healthz` → `{status:"ok"}` | `routes/health.ts:9` | Connectivity check |
| `GET /api/status` → `{checkedAt, services[]}` | `routes/health.ts:13` | Profile → Platform status (service name + status + detail) |
| `GET /api/bots` → `Bot[]` | `routes/bots.ts:42` | Deploy new → bot template picker |
| `GET /api/bots/{id}` | `routes/bots.ts:54` | (available, not wired — list is enough in v1) |
| `GET /api/subscriptions/plans` | `routes/subscriptions.ts:8` | Profile → Plans list |

### Key, read scope

| Endpoint | Source | Used for |
|---|---|---|
| `GET /api/deployments` → `Deployment[]` | `routes/deployments.ts:41` | Home + Deployments list (bots) |
| `GET /api/deployments/{id}` | `routes/deployments.ts:131` | Bot detail |
| `GET /api/deployments/{id}/logs?limit=100` → `BotLog[]` | `routes/deployments.ts:299` | Bot detail → Logs viewer |
| `GET /api/deployments/{id}/metrics` → `{deploymentId, pid, status, cpu, memMb, threads, logsLastHour, uptime}` | `routes/deployments.ts:382` | Bot detail → uptime (seconds, 0 unless running), CPU, memory |
| `GET /api/web-deployments` → `WebDeployment[]` | `routes/webDeployments.ts:32` | Home + Deployments list (web) |
| `GET /api/web-deployments/{id}` | `routes/webDeployments.ts:38` | Web detail (`publicUrl`, slug, branch) |
| `GET /api/subscriptions/status` → `{plan, planDetails, expiresAt, isActive, billing}` | `routes/subscriptions.ts:11` | Profile → Subscription |
| `GET /api/notifications` (limit 50) → `Notification[]` | `routes/notifications.ts:8` | Activity tab |
| `GET /api/payments/history` | `openapi.yaml` (`listPayments`, read) | Client method exists; no UI in v1 |

### Key, write scope

| Endpoint | Source | Used for |
|---|---|---|
| `POST /api/deployments` `{botId, envVars, customName?}` → 201 `Deployment` (starts `stopped`, process starts async) | `routes/deployments.ts:59` | Deploy new → Bot. 402 without an active subscription; `SESSION_ID` prefix validated against the template. |
| `POST /api/deployments/{id}/start` (sets `deploying`) | `routes/deployments.ts:160` | Detail → Start |
| `POST /api/deployments/{id}/stop` | `routes/deployments.ts:218` | Detail → Stop |
| `DELETE /api/deployments/{id}` | `routes/deployments.ts:145` | Detail → Delete (confirm dialog) |
| `PUT /api/deployments/{id}/env` `{envVars}` (`SESSION_ID` locked) | `routes/deployments.ts:235` | Client method exists; no UI in v1 |
| `POST /api/deployments/{id}/clone` | `routes/deployments.ts:333` | Client method exists; no UI in v1 |
| `POST /api/web-deployments/scan` `{repoUrl}` | `routes/webDeployments.ts:46` | Client method exists; no UI in v1 |
| `POST /api/web-deployments` `{repoUrl, branch?, customName?, buildCommand?, startCommand?, envVars?}` → 201, status `queued` | `routes/webDeployments.ts:52` | Deploy new → Web app |
| `PATCH /api/web-deployments/{id}` `{branch, autoDeploy}` | `routes/webDeployments.ts:98` | Client method exists; no UI in v1 |
| `POST /api/web-deployments/{id}/start` | `routes/webDeployments.ts:116` | Detail → Start |
| `POST /api/web-deployments/{id}/stop` | `routes/webDeployments.ts:127` | Detail → Stop |
| `DELETE /api/web-deployments/{id}` | `routes/webDeployments.ts:136` | Detail → Delete (confirm dialog) |
| `POST /api/notifications/{id}/read` | `routes/notifications.ts:29` | Activity → tap to mark read |

## NOT available in v1 (honest gaps — never faked)

- **Restart endpoint**: none exists for bots or web. Restart in the app is
  stop-then-start via the two real endpoints, and the UI says so
  (`routes/deployments.ts` and `routes/webDeployments.ts` have start/stop
  only; the only restart routes are admin-only `/admin/fleet/restart-all`
  and `/admin/platform-wa/restart`).
- **Uptime percentage**: does not exist anywhere in the API. `metrics.uptime`
  is seconds since `updatedAt` while running, else 0. The app shows that
  duration only, never a %.
- **Web deployment logs**: no logs endpoint exists for web deployments
  (only `GET /deployments/{id}/logs` for bots). The detail screen says so.
- **Deployment activity / event history**: no audit/activity endpoint is
  available to API keys (`/admin/audit-logs` is session-only). The Activity
  tab shows `/api/notifications` and says this plainly.
- **In-app subscribe / payments**: `POST /subscriptions/subscribe` returns
  410 ("Use the PayHero subscription checkout from the subscription page",
  `routes/subscriptions.ts:17`). Renewal happens on the website.
- **Redeploy / rebuild a bot**: only Agent Bera builds have a redeploy
  endpoint (`routes/agentBera.ts:206`, session-auth, not API-key). Not wired.
- **Auth (register/login/me)**: session-only, not available to API keys
  (`openapi.yaml` marks them `x-api-key-accessible: false`). The app uses
  an API key only.
- **Push alerts**: no push provider is wired in v1.
- **Coins**: BeraHost is subscription hosting, not coin-based; coin
  endpoints are session-only and are not wired.

## Status values (shown verbatim, upper-cased in badges)

- Bots: `running`, `deploying`, `stopped`
  (`isActiveDeploymentStatus` = running/deploying, `lib/deploymentStatus.ts:18`).
- Web: `queued`, `building`, `running`, `stopped`, `crashed`, `failed`
  (`lib/webProcess.ts`).
- Unknown future statuses render with a neutral grey badge, never crash.
