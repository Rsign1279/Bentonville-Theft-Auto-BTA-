# Deploying online protocol v4 (Cloudflare Worker)

Commit `02b1051` raised the online wire protocol from **v3 to v4** (replica maps negotiate **v5**).
A Worker still running v3 rejects v4 clients with a `version` error, and a v4 Worker rejects v3
clients the same way. Online play therefore breaks for everyone the moment the new client and the
old Worker meet. Single player is unaffected. This repository has **no workflow that deploys the
Worker in `server/`**; a person with the Cloudflare account runs the steps below.

> Do these steps from a terminal on the account owner's machine. A parent or guardian owns the
> Cloudflare account (see [HOSTING.md](HOSTING.md)). Never paste a secret value into a file,
> a chat or a commit.

## Order at a glance

1. Deploy the **Worker** (v4) first.
2. Verify `/health` reports `"protocol":4`.
3. Merge and deploy the **client** (Vercel) afterwards.

Why this order: the Worker stays reachable for old clients only until step 1 finishes; deploying
the client first would leave every player on a v4 client talking to a v3 Worker. Deploying the
Worker first limits the mismatch to players who still have an old tab open, and a reload fixes
them. Optional: set `ONLINE_ENABLED = "false"` (below) for the few minutes between steps 1 and 3
so players see a friendly "turned off" message instead of a version error.

## Prerequisites

- Node.js 22.12+ and npm (wrangler 4.171.0 requires it); the repository checked out on the commit being released.
- A Cloudflare account that already hosts this Worker (name `bta-6ix-online`). First-time setup is
  in [HOSTING.md section 7](HOSTING.md) (going-live steps 1 to 9): create the D1 database, paste its
  `database_id` into `server/wrangler.toml`, set `PROFILE_SECRET`, set `ALLOWED_ORIGINS`.
- `server/wrangler.toml` is checked in with `database_id = "00000000-0000-0000-0000-000000000000"`
  and `ALLOWED_ORIGINS = ""` as placeholders. **For the deploy, edit your local copy** to the real
  D1 id and your game's origin (for example `https://bentonville-theft-auto-bta.vercel.app`);
  do not commit those local edits unless the owner wants them tracked. An empty
  `ALLOWED_ORIGINS` allows any origin, which is only for local development.

## Steps

```bash
# 1. Install the pinned toolchain (wrangler 4.171.0, TypeScript 5.9.3)
cd server
npm ci

# 2. Confirm the Worker type-checks before shipping it
npm run typecheck

# 3. Log in (opens a browser; approve with the account that owns the Worker)
npx wrangler login
npx wrangler whoami            # confirm the right account

# 4. Apply D1 migrations to the LIVE database (idempotent; 0001_profiles, 0002_wallet)
npx wrangler d1 migrations apply DB --remote

# 5. Make sure the signing secret exists (only if it was never set; this prompts for the value)
npx wrangler secret list       # PROFILE_SECRET should be listed
npx wrangler secret put PROFILE_SECRET   # only if missing: 32+ random characters, typed at the prompt

# 6. Deploy
npx wrangler deploy
```

What `wrangler deploy` applies, from `server/wrangler.toml`:

| Item | Value |
| --- | --- |
| Worker name / entry | `bta-6ix-online` / `src/index.ts` (compatibility date `2026-11-01`) |
| Durable Objects | `LOBBY` (class `Lobby`) and `STATS` (class `Stats`) |
| DO migrations | `v1` creates `Lobby`, `v2` creates `Stats` (both SQLite classes). **Protocol v4 adds no new migration**; an already-deployed account has both tags applied and nothing new runs. A brand-new account applies both in order. |
| D1 | binding `DB`, database `bta-6ix-profiles`, `migrations_dir = "migrations"` |
| Cron | `17 9 * * *` (profile clean-up) |
| Vars | `MAX_PLAYERS=16`, `ALLOWED_ORIGINS`, `CREATE_LIMIT=20`, `JOIN_LIMIT=30`, `PROFILE_LIMIT=5`, `ONLINE_ENABLED=true`, `MAX_LOBBIES=200`, `MAX_ONLINE_PLAYERS=1600`, `COUNTS_CACHE_SECONDS=15` |
| Secrets (not in the file) | `PROFILE_SECRET` only |

`wrangler deploy` overwrites dashboard-edited variables with the values in `wrangler.toml`, so edit
the file, not the dashboard.

Lobbies that are open during the deploy live in Durable Objects; connections drop when the new
version takes over and players reconnect or rejoin. Lobbies created by v3 clients will reject v4
clients (`version`), so ask players to refresh.

## Verify the deployed Worker reports protocol v4

```bash
curl -s https://bta-6ix-online.<subdomain>.workers.dev/health
# expected: {"ok":true,"online":"on","protocol":4,"replicaProtocol":5,"lobbies":0,"players":0}
```

`/health` returns counts and the two protocol numbers only. `"protocol":4` and
`"replicaProtocol":5` mean the new code is live. A Worker missing those keys is still the old one:
re-run `npx wrangler deploy` and check `npx wrangler deployments list`.

End-to-end check once the client is also live: host a lobby on one device and join by code on a
second; both must reach "connected" (a `version` error means one side is stale: hard-refresh).
Locally the same flow is `npm run verify:online` and `npm run verify:online-server`, which use a
local `wrangler dev` and no real secrets.

## Deploy the client second

1. Merge the PR (a human decision; not part of these steps).
2. Vercel redeploys from `main`. `VITE_ONLINE_URL` must already point at the Worker URL (no trailing
   slash); changing it needs a redeploy because Vite bakes it into the build.
3. If you used the temporary kill switch, set `ONLINE_ENABLED = "true"` and run `npx wrangler deploy`
   again.

## Roll back

- **Worker:** `npx wrangler deployments list` then `npx wrangler rollback <version-id>` (run in
  `server/`). This restores the previous v3 Worker. D1 data is untouched, and no D1 or Durable
  Object migration was added by v4, so nothing needs to be undone in storage.
- **Client:** if only the client must go back, use Vercel's "Promote to Production" on the previous
  deployment. Roll back the client **and** the Worker together; a v3 client needs a v3 Worker and a
  v4 client needs a v4 Worker.
- **Emergency off switch:** set `ONLINE_ENABLED = "false"` in `server/wrangler.toml` and run
  `npx wrangler deploy`; lobbies and joins get a "turned off" message, single player is unaffected.
