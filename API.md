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
| `GET /api/bots/{id}` | `routes/bots.ts:54` | Bots tab → bot detail (description, platform, version, required/optional vars, session guide link). Serializers omit `repoUrl`, so the screen says so instead of inventing a URL. |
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
| `POST /api/deployments/{id}/phone` `{phone}` (digits with country code) → `{ok, phone, restarted}` | `routes/deployments.ts:634` | Bot detail → Phone number. Saved as `PHONE_NUMBER`; restarts a running bot to pick it up. Pairing code itself is wired since v1.1.1 (see below). |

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
| `POST /api/agent-bera/builds` `{prompt, envVars?, useBuiltinDb?, apiUrl?}` → 202, status `awaiting_confirm` (or `planning` with `confirm: true`) | `routes/agentBera.ts:93` | Agent Bera → create. Note the field is `useBuiltinDb`, not `builtinDb`. 402 without an active subscription, 409 `GITHUB_NOT_CONNECTED` without GitHub. |
| `POST /api/agent-bera/builds/:id/confirm` → 202, status `planning` | `routes/agentBera.ts` | Agent Bera chat → "I confirm" (button or typed) on an `awaiting_confirm` build. 400 in any other status, 404 when the host predates the confirm-first platform. |
| `POST /api/agent-bera/builds/:id/cancel` → 202, status `cancelled`/`cancelling` | `routes/agentBera.ts` | Agent Bera chat → "Cancel" on an `awaiting_confirm` (or running) build. 400 for live/finished builds, 404 when the host predates the route. |
| `GET /api/agent-bera/builds/:id/preview[/...]` → the app, proxied | `routes/agentBera.ts` | Agent Bera build card → "Open preview" on an `awaiting_preview` build. The sandbox server behind it runs the tested code with a scrubbed env; the port is never exposed. 404 when no preview is running (published / cancelled / expired after 30 min). The app appends `?apiKey=` because a plain browser link cannot send the `x-api-key` header (same pattern as the SSE stream). |
| `POST /api/agent-bera/builds/:id/publish` → 202, status `publishing` | `routes/agentBera.ts` | Agent Bera chat → "Publish & deploy" (button or typed "publish it" / "go live") on an `awaiting_preview` build. Resumes the paused pipeline at GitHub publish. 400 in any other status, 409 when the preview expired, 404 when the host predates the preview platform. |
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
| `GET /api/referrals/my` → `{referralCode, totalReferrals, qualifiedReferrals, referrals[], program, progressTowardReward, rewards[]}` | `routes/referrals.ts:9` | More → Referrals. API-key accessible since platform 0e4fa80. |
| `POST /api/referrals/apply` `{referralCode}` | `routes/referrals.ts:11` | Referrals → Apply code (API-key accessible since platform 0e4fa80). |
| `GET /api/payments/history` → `{id, payheroTxnId, phone, amountKes, package, status, createdAt}[]` (limit 50) | `routes/payments.ts:128` | More → Payments list. |
| `POST /api/payments/subscribe` `{plan, phone}` → `{message, transactionId, plan, amountKes}` — payments scope, PayHero M-Pesa prompt | `routes/payments.ts:63` | Payments → Subscribe. Initiated ≠ completed: the screen offers `GET /payments/status/{id}` to check. |
| `GET /api/payments/status/{id}` → `{id, status, package, amountKes}` | `routes/payments.ts:122` | Payments → Check payment status. |
| `GET /api/github/status` → `{connected, method, login, avatarUrl, userId}` | `routes/github.ts:13` | More → GitHub status. Also inline on the Agent Bera tab (GitHub card under the header; connect/disconnect there, same endpoints; a second copy appears inside the pending-build card when not connected). |
| `GET /api/github/repos` → `GithubRepository[]` (409 if not connected) | `routes/github.ts:61` | GitHub → Repositories. |
| `GET /api/github/repos/branches?fullName=owner/repo` → `{branches: string[]}` | `routes/github.ts:69` | GitHub → Show branches per repo. |
| `GET /api/leaderboard` → `{userId, displayName, totalBots, restartCount, healthScore}[]` (public, top 50) | `routes/leaderboard.ts:7` | More → Leaderboard. |
| `GET /api/marketplace/submissions` | `routes/marketplace.ts:8` | Submit a bot → Your submissions. |
| `POST /api/marketplace/submit` `{name, description, repoUrl, platform whatsapp\|telegram\|discord, sessionGuideUrl?, sessionPrefix?, requiredVars?, optionalVars?, startCommand?}` → 201 | `routes/marketplace.ts:30` | Submit a bot → Submit. |

## Wired in v1.1.1 (needs platform 0e4fa80 redeployed on the host — older servers answer 401/404)

| Endpoint | Source | Used for |
|---|---|---|
| `GET /api/deployments/{id}/paircode` → `{code, phone, detectedAt}` (`{code: null}` when none detected) | `routes/deployments.ts:692` | Bot detail → Pairing code (fetch/refresh + copy). The code is NOT generated by BeraHost: the bot logs it when running without a session (detected in `lib/botProcess.ts`); it is cleared when the bot connects. No server-side expiry is reported — the screen shows `detectedAt` and says to enter it promptly in WhatsApp. Rate-limited 30/min per user. |
| `POST /api/github/token` `{token}` → `GithubStatus` | `routes/github.ts:32` | GitHub → Connect with a personal access token. Server verifies it against GitHub and stores it encrypted; the token is never returned or stored in the app (field cleared on success). Rate-limited 10/hour per user. |
| `POST /api/github/disconnect` → `{message}` | `routes/github.ts:79` | GitHub → Disconnect (confirm dialog). Detaches webhooks, revokes the stored token where possible. |
| `POST /api/redeem-codes/redeem` `{code}` → `{message, plan, expiresAt}` | `routes/referrals.ts:19` | More → Redeem a code. Validates AND applies in one transactional, per-user-idempotent call: 409 `Code invalid or expired` / `Redemption limit reached` / `Already redeemed` / `Would downgrade active plan`. Rate-limited 10 attempts/10 min per user. |
| `GET /api/referrals/my` + `POST /api/referrals/apply` | `routes/referrals.ts:11,13` | Referrals screen — now genuinely API-key accessible (the routes previously used session-only `requireAuth` despite the spec claiming key access; the 401-honest copy is removed). Reward claiming is wired since v1.1.2 (see below). |

## Wired in v1.1.2 (needs the platform redeploy that carries these — older servers answer 401/404)

| Endpoint | Source | Used for |
|---|---|---|
| `POST /api/auth/login-key` `{email, password}` → 200 `{user, apiKey: {id, key, name, scopes, createdAt}, message}` — raw key returned ONCE | `routes/auth.ts` (new) | Login screen. Same credential check as web `/auth/login` (same 400/401 messages, same banned check), but mints a customer API key ("BeraHost app", read + write) instead of a session cookie, which a native app cannot rely on. Each login mints a fresh key; older ones stay valid until revoked on the dashboard. |
| `POST /api/auth/register` `{email, password, displayName?}` → 201 `{user, message}` | `routes/auth.ts` | Create-account screen (displayName is new; the web form does not send it). Then straight into `/auth/login-key` so the new account is signed in. Password ≥ 6, server errors verbatim ("Email already registered"). |
| `POST /api/auth/otp/forgot-password` `{email}` → `{message}` | `routes/auth.ts` | Forgot-password screen, step 1. Sends the reset OTP to the WhatsApp number saved on the account; deliberately vague when no account/phone exists. 503 when the platform WhatsApp sender is not connected. |
| `POST /api/auth/otp/reset-password` `{email, otp, newPassword}` → `{message}` | `routes/auth.ts` | Forgot-password screen, step 2. New password ≥ 6. There is NO email-based reset on BeraHost. |
| `GET /api/auth/me` → `User` | `routes/auth.ts` | Profile → who is signed in (stored at login; also used best-effort after a manual API-key sign-in). Now session OR API key with read scope (was session-only). |
| `PUT /api/auth/profile` `{displayName?, avatarUrl?, phone?}` → `{user, message}` | `routes/auth.ts` | Settings → display name + phone. Now session OR API key with write scope (was session-only). Avatar upload stays website-only (no image picker in the app). |
| `POST /api/auth/change-password` `{currentPassword, newPassword}` → `{message}` | `routes/auth.ts` | Settings → change password. Now session OR API key with write scope (was session-only). |
| `POST /api/referrals/rewards/:id/claim` → `{plan, expiresAt}` | `routes/referrals.ts` | Referrals → Claim reward. Now session OR API key with write scope (was session-only). Claims only the caller's own rewards; 409 "Reward unavailable" / "Would downgrade active plan" verbatim. |
| `GET /api/leaderboard/my-score` → `{totalDeployments, runningBots, totalRestarts, healthScore}` | `routes/leaderboard.ts` | Leaderboard → Your score. The route previously had NO auth middleware, so it always answered 401; it now accepts a session or an API key with read scope. |
| `GET /api/agent-bera/builds` (poll every 5s while in flight) + `POST /agent-bera/builds` / `/edit` / `/env` / `/redeploy` / `/retry` | `routes/agentBera.ts` | Agent Bera tab is now a CHAT, like Bera AI: plain-language prompt → confirmation card in chat (the server has no plan-approval step, so confirmation happens before the call) → status narration per poll → live URL / error verbatim with fix path. Follow-ups on a live app are sent as edits. No log-streaming endpoint exists — polling is the mechanism. Build detail now also shows endpoint test results (`testResults.results`, passed/total + failing checks) and the live-check result (`liveCheck.ok/status/checks`). |
| `GET /api/agent-bera/builds` activity evidence (v1.1.3–v1.1.4) | `routes/agentBera.ts` serialize() | The timeline shows ONLY real evidence. `buildLog` is timestamped prose, one line per real step (`Plan: …`, `Generated N files: a, b, c`, `Endpoint tests: X/Y checks passed`, `Published to github.com/…`, `Live check passed at …`); the app parses it into classified activity rows with timestamps and derives counts (files generated, endpoints tested, URLs explored) only from what the log/API actually say. `createdAt`/`updatedAt` give the real "Worked for" time. The executor records NO shell commands, so `commands`/`filesTouched`/`activity` fields do not exist yet — the app parses them tolerantly when the platform starts returning them (commands with exit codes, files touched) and renders "not recorded by server" until then. Never a staged count. |
| `GET /api/agent-bera/builds/:id/stream` SSE (v1.1.4, PLATFORM PENDING) | `routes/agentBera.ts` (not implemented yet) | Real-time Agent Bera: one stream per in-flight build. The app connects with `Accept: text/event-stream` + `x-api-key` over XHR (native EventSource cannot send the header; RN fetch has no streaming body — `src/lib/agentStream.ts`). Events: `plan`, `command` started/finished with exit code, `file` read/written, `test`/`build` results, `error`, `publish`, `live` URL, `heartbeat` (event names normalised: `command-finished`/`file-written`/`live-url` all accepted; `data.type` used when no `event:` name is sent). Resume: last event id is sent back as a `Last-Event-ID` header AND `?lastEventId=` on reconnect. Heartbeat: any bytes (including `: comment` pings) reset the stale timer (default 45s of silence = dropped → reconnect with exponential backoff, max 5 attempts, honouring server `retry:`). Fallback: 404/405/501 (endpoint not on this host yet) or 401 or exhausted reconnects → the screens fall back to `GET /agent-bera/builds` every 5s and say so ("Live stream unavailable — refreshing every 5s"). Stream events merge into the build via `applyStreamEvent` (only fields the event carries; status only moves forward; `logLine` appends to the local log copy) and the next REST refresh re-syncs from the server. **Status 2026-12-11: the platform has no stream route yet (latest platform commit 53ba427) — every connect answers 404 and the app stays on REST polling by design.** |

Session handling: the app stores the minted API key in SecureStore (never the password). Any 401 from an authenticated call fires the client's `onUnauthorized` hook → sign out → gate returns to the login screen. Auth screens use a transient client with no handler, so a wrong password never signs anyone out. Chat history is stored only on the phone, per host, newest 60 messages.

## NOT available in v1.1.2 (honest gaps — never faked)

- **GitHub OAuth web flow / webhooks**: OAuth sign-in (`/github` on the website) and `GET/POST/DELETE /github/webhooks` are session-only (`routes/github.ts:104,124,163`). The app connects with a personal access token instead (see above) and does not manage webhooks.
- **Profile photo changes**: `POST /auth/upload-avatar` is session-only and the app has no image picker. More → Settings says so and links to the website. (Name/phone and password changes work in the app since v1.1.2 — see above.)
- **Admin pages**: all `/admin/*` routes are admin + session-only.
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
- **Auth (web session login)**: the website login sets a session cookie, which
  the app cannot use — the app logs in through `POST /auth/login-key`
  instead (see v1.1.2 above). GitHub/Google OAuth sign-in is web-only.
- **Coins**: BeraHost is subscription hosting, not coin-based; coin
  endpoints are session-only and are not wired.

## Status values (shown verbatim, upper-cased in badges)

- Bots: `running`, `deploying`, `stopped`
  (`isActiveDeploymentStatus` = running/deploying, `lib/deploymentStatus.ts:18`).
- Web: `queued`, `building`, `running`, `stopped`, `crashed`, `failed`
  (`lib/webProcess.ts`).
- Unknown future statuses render with a neutral grey badge, never crash.
