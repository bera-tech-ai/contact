# BeraHost — mobile app (v1)

Expo React Native app for managing BeraHost deployments from your phone:
view bots and web apps, read logs, start / stop / delete, and deploy new
ones. Design follows the approved mockup: near-black `#050505`, dark cards,
red `#FF151B` sparingly, white primary buttons.

**Status: v1 built locally. Not phone-verified yet.** No APK has been built
or tested on a real phone.

## Hosts

- New (default): `https://berahost-fbeiqtj7.manus.space`
- Old: `https://berahost-gbyspbc3.manus.space`

The two hosts run separate databases. Switch host in Profile — the API key
is per-host, so you will be asked to paste the key for the host you pick.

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

- **Home** — deployment overview cards (name, Bot/Web, real status), Deploy new button.
- **Deployments** — full list (bots + web), pull-to-refresh, tap for detail.
- **Deployment detail** — status, repo/URL/slug, storage, uptime (bots only,
  from `/metrics`, shown only while running), logs viewer with refresh (bots
  only), Start / Stop / Delete (confirm dialog). Restart is stop-then-start:
  the platform has no dedicated restart endpoint.
- **Deploy new** — Bot (pick a template from `/bots` + env vars) or Web app
  (public GitHub repo URL + branch + env vars). Shows the new deployment's
  live status after submit. Deploying needs an active subscription (the
  server answers 402 without one).
- **Activity** — notifications from `/api/notifications`. There is no
  deployment event-history endpoint for API keys, so the screen says so.
- **Profile** — host selector, subscription + plans from
  `/api/subscriptions/status` and `/api/subscriptions/plans`, platform
  status from `/api/status`, sign out.

## What the API does NOT provide (v1 is honest about these)

See [API.md](API.md) for the full endpoint inventory with source
file:line references. In short: no restart endpoint, no uptime percentage,
no web-deployment logs, no activity/audit feed for API keys, no in-app
subscribe (the API returns 410 — renew on the website), no push alerts.

## Release (APK)

`.github/workflows/build-apk.yml` (pattern copied from
cinemax-trial) builds an arm64 APK (primary) and a universal APK (fallback)
on `release/**` branches and `v*` tags, and publishes a GitHub release for
tags. To release:

```sh
git push origin main            # after approval
git checkout -b release/v1.0.0  # or: git tag v1.0.0 && git push origin v1.0.0
```

Target repo: `bera-tech-ai/contact` (public). The APK is built by GitHub
Actions — nothing is built or installed from this machine.
