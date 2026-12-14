# Runbook

- **Site down or backend paused.** Run `aws amplifygen3 backend resume --env production`, then `aws amplifygen3 deploy --env production` if the site itself is gone.
- **Heartbeat.** `.github/workflows/heartbeat.yml` calls `rpc/beat` every day. Check the `beats` count with `GET /rest/heartbeat`.
- **Access test.** Run `npx tsx scripts/access-probe.ts <backendUrl> <publishableKey> <label>`. Every "stranger" and "signed out" row must say `leaked: false`.
- **Promote preview to production.** Run `aws amplifygen3 deploy --env production` (applies the migrations), then `AWS_BIN=aws npx tsx scripts/demo-setup.ts production` once: it makes the two shared demo accounts and the sample find `/p/5a3f1d2e-7c4b-4e8a-9f61-2b0c8d4e6a17` that the README and the home page link to. Without it that link shows "not found" on production. Then open https://need-to-know.amplify.app/p/5a3f1d2e-7c4b-4e8a-9f61-2b0c8d4e6a17 and press the three audience buttons (401, 200 no rows, 200 with the point).
- **Schema.** Run `aws amplifygen3 db lint --env production` after every migration.
