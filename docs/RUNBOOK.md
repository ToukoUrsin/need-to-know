# Runbook

- **Site down or backend paused.** Run `aws amplifygen3 backend resume --env production`, then `aws amplifygen3 deploy --env production` if the site itself is gone.
- **Heartbeat.** `.github/workflows/heartbeat.yml` calls `rpc/beat` every day. Check the `beats` count with `GET /rest/heartbeat`.
- **Access test.** Run `npx tsx scripts/access-probe.ts <backendUrl> <publishableKey> <label>`. Every "stranger" and "signed out" row must say `leaked: false`.
- **Schema.** Run `aws amplifygen3 db lint --env production` after every migration.
