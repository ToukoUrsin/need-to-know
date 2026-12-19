#!/usr/bin/env bash
# The access checks with and without row level security, on the Amplify local stack (a second cloud environment is not
# allowed in this AWS account). Same method as the first run (2026-12-11): the same script against a local copy of the
# schema, once as deployed and once with row level security turned off on the tables it guards (grants, constraints and
# functions unchanged). Since 2026-12-19 that is eight tables: finds, find_secrets, find_viewers, find_invites, inat_checks
# and the three journal tables (journals, journal_members, journal_invites). The stack is destroyed at the end.
# Run in a sandbox (erun), from the repository:  bash ops/rls-off/run.sh
set -euo pipefail
export PATH=/home/ubuntu/.local/aws-cli-latest/bin:$PATH CI=true AWS_AMPLIFY_TELEMETRY=0 AWS_REGION=us-east-1 AWS_DEFAULT_REGION=us-east-1
REPO=$(pwd); OUT=$REPO/ops/rls-off/out; mkdir -p "$OUT"
S=/tmp/ntk-stack; rm -rf "$S"; mkdir -p "$S/public"
cp amplify.jsonc "$S/"; cp -r migrations "$S/"
echo '<!doctype html><title>local stack for the access checks</title>' > "$S/public/index.html"
cd "$S"
aws amplifygen3 local run > "$OUT/local-run.json" 2> "$OUT/local-run.err" || { echo "local run failed"; tail -50 "$OUT/local-run.err"; cat "$OUT/local-run.json"; exit 1; }
EP=$(aws amplifygen3 local status --output text --query data.endpoint)
echo "stack up at $EP; migrations: $(grep -o '"migrations_applied": *[0-9]*' "$OUT/local-run.json" || true)"
cd "$REPO"
npx tsx scripts/live-checks.ts "$EP" hpk_v1.local local-rls-on > "$OUT/rls-on.json"
node -e 'const j=require(process.argv[1]); console.log("RLS on:", j.passed+"/"+j.checks, "leaked", j.leaked, "| journal", j.journal.passed+"/"+j.journal.checks, "leaked", j.journal.leaked)' "$OUT/rls-on.json"
TABLES="finds find_secrets find_viewers find_invites inat_checks journals journal_members journal_invites"
SQL=""; for t in $TABLES; do SQL="$SQL alter table public.$t disable row level security;"; done
(cd "$S" && aws amplifygen3 local db query --all-results "$SQL" > "$OUT/rls-disable.json")
(cd "$S" && aws amplifygen3 local db query "select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname in ('finds','find_secrets','find_viewers','find_invites','inat_checks','journals','journal_members','journal_invites') order by 1" > "$OUT/rls-state.json")
cat "$OUT/rls-state.json"
npx tsx scripts/live-checks.ts "$EP" hpk_v1.local local-rls-off --rls-off > "$OUT/rls-off.json"
node -e 'const j=require(process.argv[1]); console.log("RLS off:", j.passed+"/"+j.checks, "leaked", j.leaked, "of", j.refusals, "| journal", j.journal.passed+"/"+j.journal.checks, "leaked", j.journal.leaked, "of", j.journal.refusals)' "$OUT/rls-off.json"
(cd "$S" && aws amplifygen3 local destroy --yes > "$OUT/local-destroy.json" 2>&1 || true)
echo done
