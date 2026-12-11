# BeraHost — mobile app (v1.1.2)

Expo React Native app for managing BeraHost deployments from your phone:
view bots and web apps, read logs, start / stop / delete, and deploy new
ones. Design follows the approved mockup: near-black `#050505`, dark cards,
red `#FF151B` sparingly, white primary buttons.

**Status: v1.1.2. Not phone-verified yet.** APKs are built by GitHub Actions on every `v*` tag.

## Hosts

- New (default): `https://berahost-fbeiqtj7.manus.space`
- Old: `https://berahost-gbyspbc3.manus.space`

The two hosts run separate databases. Switch host in Profile — the login and
API key are per-host, so you will be asked to log in again for the host you pick.

## Setup

```sh
npm install
npm run check   # TypeScript
npm test        # unit tests (API client + status parsing)
npm start       # Expo dev server
```

### Enter your API key

1. On the BeraHost dashboard, go to **Settings / API keys** and create a key
   with at least the **read** scope (write scope is needed to deploy,
   start, stop, or delete).
2. Open the app → pick the host → paste the key into the secure field →
   **Connect**. The app validates the key with a read call before storing it.
3. The key is stored only on the phone in `expo-secure-store`. It is never
   logged, printed, or shown again. **Sign out** in Profile clears it.

Without a valid key the app shows the setup screen only — no demo data.

## Screens

- **Home** — time-of-day greeting, plan usage card (bots/web used vs plan max),
  quick actions (New bot, New website, Agent Bera, API Keys), attention section
  for failed/crashed deployments, recent deployments with relative times.
- **Deployments** — full list (bots + web) with All/Bots/Web filter chips and
  search by name/repo, pull-to-refresh, tap for detail.
- **Bots** — public marketplace from `/bots` (featured first, search), bot detail
  (`GET /bots/{id}`) with required/optional vars and session guide link, and
  "Deploy this bot" → prefilled Deploy new.
- **Agent Bera** — a chat, like Bera AI on WhatsApp: describe a website in plain
  language (English, Kiswahili or Sheng), confirm the plan in chat, then it
  builds, tests and deploys while narrating each step honestly. Follow-ups on a
  live app are sent as edits. Quick prompts, build cards with live URL,
  Redeploy / Retry, and the build log + endpoint test results on the detail
  screen. Chat history stays on the phone (newest 60 messages).
- **Deployment detail** — status, repo/URL/slug, storage, uptime (bots only,
  from `/metrics`, shown only while running), logs viewer with refresh, search
  and export (bots only), Start / Stop / Delete (confirm dialog). Restart is
  stop-then-start: the platform has no dedicated restart endpoint. Bot console:
  env vars (keys only — values are never returned for API keys; SESSION_ID
  locked), Clone, Webhook + test, Restart schedule, Phone number. Web console:
  branch + auto-deploy toggle, scanned vars, custom domain request (token shown
  once) + KES 134 PayHero payment + verify, Open live URL.
- **Deploy new** — Bot (pick a template from `/bots` + env vars) or Web app
  (public GitHub repo URL + branch + env vars). Shows the new deployment's
  live status after submit. Deploying needs an active subscription (the server
  answers 402 without one). Accepts `?kind=bot|web&botId=N` deep links.
- **Activity** — notifications from `/api/notifications`. There is no
  deployment event-history endpoint for API keys, so the screen says so.
- **Profile** — signed-in account (from `/auth/me`), host selector,
  subscription + plans from `/api/subscriptions/status` and
  `/api/subscriptions/plans`, plan usage bars, platform status from `/api/status`,
  link to Payments, sign out.
- **More** — API Keys (list/create/revoke; the secret is shown once with copy),
  Support (tickets + replies), Teams (create/join/remove/regenerate invite),
  Referrals (code, progress, rewards + claim in the app), Payments (history +
  PayHero subscribe with status check), GitHub (status + repos + branches;
  connect with a personal access token), Leaderboard (public + your score),
  Submit a bot, Settings (profile name/phone and password change in the app;
  photo changes still need the website).

## What the API does NOT provide (v1.1.0 is honest about these)

See [API.md](API.md) for the full endpoint inventory with source
file:line references. In short: no restart endpoint, no uptime percentage,
no web-deployment logs, no activity/audit feed for API keys, profile photo
changes and GitHub OAuth/webhooks need the website, no push alerts.

## Release (APK)

`.github/workflows/build-apk.yml` (pattern copied from
cinemax-trial) builds an arm64 APK (primary) and a universal APK (fallback)
on `release/**` branches and `v*` tags, and publishes a GitHub release for
tags. To release:

```sh
git push origin main            # after approval
git checkout -b release/v1.1.2  # or: git tag v1.1.2 && git push origin v1.1.2
```

Target repo: `bera-tech-ai/contact` (public). The APK is built by GitHub
Actions — nothing is built or installed from this machine.

<!-- v1.1.2 build retry: re-trigger Actions after npm ci failures -->
