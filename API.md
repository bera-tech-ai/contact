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
| `GET /api/payments/history` | `routes/payments.ts:128` | Payments tab (v1.1.0) |

### Key, write scope

| Endpoint | Source | Used for |
|---|---|---|
| `POST /api/deployments` `{botId, envVars, customName?}` → 201 `Deployment` (starts `stopped`, process starts async) | `routes/deployments.ts:59` | Deploy new → Bot. 402 without an active subscription; `SESSION_ID` prefix validated against the template. |
| `POST /api/deployments/{id}/start` (sets `deploying`) | `routes/deployments.ts:160` | Detail → Start |
| `POST /api/deployments/{id}/stop` | `routes/deployments.ts:218` | Detail → Stop |
| `DELETE /api/deployments/{id}` | `routes/deployments.ts:145` | Detail → Delete (confirm dialog) |
| `PUT /api/deployments/{id}/env` `{envVars}` (`SESSION_ID` locked) | `routes/deployments.ts:235` | Bot detail → Env vars (v1.1.0; server merges, see below) |
| `POST /api/deployments/{id}/clone` | `routes/deployments.ts:333` | Bot detail → Clone (v1.1.0) |
| `POST /api/web-deployments/scan` `{repoUrl}` | `routes/webDeployments.ts:46` | Client method exists; no UI in v1 |
| `POST /api/web-deployments` `{repoUrl, branch?, customName?, buildCommand?, startCommand?, envVars?}` → 201, status `queued` | `routes/webDeployments.ts:52` | Deploy new → Web app |
| `PATCH /api/web-deployments/{id}` `{branch, autoDeploy}` | `routes/webDeployments.ts:98` | Web detail → branch + auto-deploy (v1.1.0) |
| `POST /api/web-deployments/{id}/start` | `routes/webDeployments.ts:116` | Detail → Start |
| `POST /api/web-deployments/{id}/stop` | `routes/webDeployments.ts:127` | Detail → Stop |
| `DELETE /api/web-deployments/{id}` | `routes/webDeployments.ts:136` | Detail → Delete (confirm dialog) |
| `POST /api/notifications/{id}/read` | `routes/notifications.ts:29` | Activity → tap to mark read |

## Wired in v1.1.0

### Bots marketplace
| Endpoint | Source | Used for |
|---|---|---|
| `GET /api/bots/{id}` | `routes/bots.ts:54` | Bots tab → bot detail (description, platform, version, required/optional vars, session guide link). NOTE: both list and detail serializers omit `repoUrl` (`serializeBot(bot, false, …)`), so the detail screen says so instead of inventing a URL. |
| `POST /api/deployments/{id}/clone` → 201 `Deployment` (SESSION_ID stripped, copy starts `stopped`) | `routes/deployments.ts:333` and `:495` (duplicate registration; the first handler answers) | Bot detail → Clone. Needs an active subscription (402) and a free bot slot (403). |

### Bot console
| Endpoint | Source | Used for |
|---|---|---|
| `PUT /api/deployments/{id}/env` `{envVars}` — server MERGES sent keys into existing env; `SESSION_ID` locked (403 if sent while locked); empty optional values are stripped | `routes/deployments.ts:235` | Bot detail → Env vars. The API never returns env values for API keys (`serializeDeployment` omits `envVars` when `apiKeySafe`), so only KEYS (from the template's required/optional vars) are shown and only new values typed are sent. |
| `PUT /api/deployments/{id}/webhook` `{webhookUrl?, events?}` (stored as `WEBHOOK_URL` / `WEBHOOK_EVENTS` env vars) | `routes/deployments.ts:461` | Bot detail → Webhook. |
| `POST /api/deployments/{id}/webhook/test` → `{success, statusCode}` (400 without a webhook URL) | `routes/deployments.ts:547` | Bot detail → Test webhook. |
| `GET /api/deployments/{id}/schedule` → schedule or `null` | `routes/scheduled.ts:21` | Bot detail → Restart schedule. |
| `PUT /api/deployments/{id}/schedule` `{restartTime HH:MM, timezone?, isEnabled?, note?}` | `routes/scheduled.ts:49` | Bot detail → Save schedule (default timezone `Africa/Nairobi`). |
| `DELETE /api/deployments/{id}/schedule` | `routes/scheduled.ts:93` | Bot detail → Remove schedule. |
| `GET /api/deployments/{id}/logs/search?q&type&since&limit` → `{query, total, logs[]}` | `routes/logsearch.ts:9` | Bot detail → Logs search (type filter stdout/stderr/info/warn/error). |
| `GET /api/deployments/{id}/logs/export?format=txt\|json` → plain text / JSON, up to 10,000 lines | `routes/deployments.ts:423` | Bot detail → Export logs. Fetched as text and shown in a viewer with copy; never faked. |
| `POST /api/deployments/{id}/phone` `{phone}` (digits with country code) → `{ok, phone, restarted}` | `routes/deployments.ts:634` | Bot detail → Phone number. Saved as `PHONE_NUMBER`; restarts a running bot to pick it up. Pairing code itself (`GET /deployments/{id}/paircode`) is session-only and is NOT wired. |

### Web console
| Endpoint | Source | Used for |
|---|---|---|
| `PATCH /api/web-deployments/{id}` `{branch?, autoDeploy?}` → deployment + `automationWarning?` | `routes/webDeployments.ts:98` | Web detail → branch edit + auto-deploy toggle. |
| `POST /api/web-deployments/{id}/domains` `{hostname}` → `{id, hostname, amountKes: 134, adminFree, verificationToken, message}` — payments scope, Gold only | `routes/webDeployments.ts:149` | Web detail → Custom domain. The verification token is returned at creation only and shown once. |
| `POST /api/payments/domain` `{orderId, phone}` → PayHero payment for the domain order | `routes/payments.ts:74` | Web detail → Pay KES 134 for the domain order. |
| `POST /api/web-deployments/domains/{id}/verify` → `{verified, message}` (400 until the order is paid; checks TXT at `_berahost.{hostname}`) | `routes/webDeployments.ts:164` | Web detail → Verify domain. |

### Agent Bera
| Endpoint | Source | Used for |
|---|---|---|
| `GET /api/agent-bera/builds` | `routes/agentBera.ts:71` | Agent Bera tab → list (status, live URL, env var KEYS only). There is NO `GET /agent-bera/builds/:id` — detail reads the list and finds the build. |
| `POST /api/agent-bera/builds` `{prompt, envVars?, useBuiltinDb?, apiUrl?}` → 202, status `planning` | `routes/agentBera.ts:93` | Agent Bera → create. Note the field is `useBuiltinDb`, not `builtinDb`. 402 without an active subscription, 409 `GITHUB_NOT_CONNECTED` without GitHub. |
| `POST /api/agent-bera/builds/:id/redeploy` | `routes/agentBera.ts:206` | Build detail → Redeploy (re-clones the existing deployment; no new repo/deployment). |
| `POST /api/agent-bera/builds/:id/retry` (failed + unpublished builds only) | `routes/agentBera.ts:230` | Build detail → Retry. |
| `POST /api/agent-bera/builds/:id/edit` `{instruction}` → 202, new build row with `parentId` | `routes/agentBera.ts:141` | Build detail → Edit (live apps only). |
| `PATCH /api/agent-bera/builds/:id/env` `{envVars}` (full replacement; restarts the deployment) | `routes/agentBera.ts:177` | Build detail → Env vars. Values write-only, never returned. |

### API keys / Support / Teams / Referrals / Payments / GitHub / Leaderboard / Marketplace
| Endpoint | Source | Used for |
|---|---|---|
| `GET /api/api-keys` → `{id, userId, name, scopes, lastUsed, expiresAt, createdAt}[]` | `routes/apikeys.ts:25` | More → API Keys list. |
| `POST /api/api-keys` `{name, scopes, expiresAt?}` → 201 `{id, key, name, scopes, …}` — raw key returned ONCE | `routes/apikeys.ts:44` | More → API Keys → Create. A key cannot exceed the calling key's scopes (403). |
| `DELETE /api/api-keys/{id}` | `routes/apikeys.ts:97` | More → API Keys → Revoke (confirm dialog). |
| `GET /api/support/tickets` / `POST /api/support/tickets` `{subject, message, priority?}` | `routes/support.ts:21,32` | More → Support list + create. |
| `GET /api/support/tickets/{id}/messages` / `POST …/messages` `{message}` | `routes/support.ts:60,94` | Support → ticket detail + replies. |
| `GET /api/teams` | `routes/teams.ts:13` | More → Teams. NOTE: for API-key requests the list omits `inviteCode` and member emails (`apiKeyRequest` branch). |
| `POST /api/teams` `{name}` → `{id, name, inviteCode, message}` (code at creation only) | `routes/teams.ts:65` | Teams → Create. |
| `POST /api/teams/join` `{inviteCode}` | `routes/teams.ts:97` | Teams → Join. |
| `DELETE /api/teams/{id}/members/{memberId}` (owner only) | `routes/teams.ts:134` | Teams → Remove member. |
| `POST /api/teams/{id}/regenerate-invite` → `{inviteCode, message}` (owner only) | `routes/teams.ts:149` | Teams → Regenerate invite. |
| `GET /api/referrals/my` → `{referralCode, totalReferrals, qualifiedReferrals, referrals[], program, progressTowardReward, rewards[]}` | `routes/referrals.ts:9` | More → Referrals. CAVEAT: the route uses session-only `requireAuth` while openapi.yaml claims API-key access — in practice an API key gets 401 and the screen says so honestly. |
| `POST /api/referrals/apply` `{referralCode}` | `routes/referrals.ts:11` | Referrals → Apply code (same session-only caveat). |
| `GET /api/payments/history` → `{id, payheroTxnId, phone, amountKes, package, status, createdAt}[]` (limit 50) | `routes/payments.ts:128` | More → Payments list. |
| `POST /api/payments/subscribe` `{plan, phone}` → `{message, transactionId, plan, amountKes}` — payments scope, PayHero M-Pesa prompt | `routes/payments.ts:63` | Payments → Subscribe. Initiated ≠ completed: the screen offers `GET /payments/status/{id}` to check. |
| `GET /api/payments/status/{id}` → `{id, status, package, amountKes}` | `routes/payments.ts:122` | Payments → Check payment status. |
| `GET /api/github/status` → `{connected, method, login, avatarUrl, userId}` | `routes/github.ts:13` | More → GitHub status. |
| `GET /api/github/repos` → `GithubRepository[]` (409 if not connected) | `routes/github.ts:61` | GitHub → Repositories. |
| `GET /api/github/repos/branches?fullName=owner/repo` → `{branches: string[]}` | `routes/github.ts:69` | GitHub → Show branches per repo. |
| `GET /api/leaderboard` → `{userId, displayName, totalBots, restartCount, healthScore}[]` (public, top 50) | `routes/leaderboard.ts:7` | More → Leaderboard. |
| `GET /api/marketplace/submissions` | `routes/marketplace.ts:8` | Submit a bot → Your submissions. |
| `POST /api/marketplace/submit` `{name, description, repoUrl, platform whatsapp\|telegram\|discord, sessionGuideUrl?, sessionPrefix?, requiredVars?, optionalVars?, startCommand?}` → 201 | `routes/marketplace.ts:30` | Submit a bot → Submit. |

## NOT available in v1.1.0 (honest gaps — never faked)

- **Referrals via API key**: `GET /referrals/my`, `POST /referrals/apply`, and `POST /referrals/rewards/:id/claim` all use session-only `requireAuth` (`routes/referrals.ts:9-11`), despite openapi.yaml marking the first two API-key-accessible. The app wires the first two and shows the server's 401 honestly; reward claiming is not wired at all — the screen says to use the website.
- **GitHub connect / disconnect**: OAuth web flow (`/github` on the website) and `POST /github/token`, `POST /github/disconnect`, `GET/POST/DELETE /github/webhooks` are session-only (`routes/github.ts:32,79,93,113,152`). The app shows status + repos and links to the website. No token is ever handled in the app.
- **Profile / password / photo changes**: session-only auth/settings endpoints; no API-key equivalent. More → Settings states this and links to the website.
- **Admin pages**: all `/admin/*` routes are admin + session-only.
- **Redeem codes**: `POST /redeem-codes/redeem` is session-only (`routes/referrals.ts:17`); not wired.
- **Pairing code**: `GET /deployments/{id}/paircode` is session-only (`routes/deployments.ts:680`); the app wires phone-number saving but not the code itself.
- **Leaderboard my-score**: `GET /leaderboard/my-score` has no auth middleware and returns 401 without a session user (`routes/leaderboard.ts:46`); not wired.
- **Push alerts**: no push provider is wired in v1.1.0.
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
  `routes/subscriptions.ts:17`). Renewal via that route happens on the website;
  the app's subscribe uses the real `POST /payments/subscribe` PayHero flow
  instead and never claims completion before a status check.
- **Auth (register/login/me)**: session-only, not available to API keys
  (`openapi.yaml` marks them `x-api-key-accessible: false`). The app uses
  an API key only.
- **Coins**: BeraHost is subscription hosting, not coin-based; coin
  endpoints are session-only and are not wired.

## Status values (shown verbatim, upper-cased in badges)

- Bots: `running`, `deploying`, `stopped`
  (`isActiveDeploymentStatus` = running/deploying, `lib/deploymentStatus.ts:18`).
- Web: `queued`, `building`, `running`, `stopped`, `crashed`, `failed`
  (`lib/webProcess.ts`).
- Unknown future statuses render with a neutral grey badge, never crash.
