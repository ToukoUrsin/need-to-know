#!/bin/bash
# Loads the batches build-seed.py wrote (load/NNN.sql) into the production database in order, vacuums after each one so the
# space of deleted rows is reused, and stops before the database would pass LIMIT_MB (the free plan holds 1 GB).
# Needs Docker (the seed command runs psql from the local backend image) and an AWS sign-in; run it from anywhere.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd); ROOT=$(git -C "$HERE" rev-parse --show-toplevel)
LOAD=${LOAD:-$HERE/load}; LIMIT=${LIMIT_MB:-830}; AWS=${AWS:-aws}; BYTES_PER_ROW=${BYTES_PER_ROW:-260}
cd "$ROOT"   # amplifygen3 reads the app from amplify.jsonc here
size() { $AWS amplifygen3 db query --env production --output json "select pg_database_size(current_database())/1048576 as mb" | python3 -c 'import json,sys; print(json.load(sys.stdin)[0]["mb"])'; }
for f in $(ls "$LOAD"/*.sql | sort); do
  [ -e "$f.done" ] && continue
  mb=$(size)
  add=$(python3 -c "import json,sys; p={x['file'].split('/')[-1]: x for x in json.load(open('$LOAD/plan.json'))}; print(max(0, p['$(basename "$f")']['netRows']) * $BYTES_PER_ROW // 1048576 + 1)")
  if [ $((mb + add)) -gt "$LIMIT" ]; then echo "stop before $(basename "$f"): $mb MB now, about $add MB more, limit $LIMIT MB"; break; fi
  $AWS amplifygen3 backend seed --env production --file "$f" > "$f.log" 2>&1 || { echo "FAIL $f"; tail -5 "$f.log"; exit 1; }
  $AWS amplifygen3 db query --env production "vacuum (analyze) public.cell_places" > /dev/null
  touch "$f.done"; echo "$(basename "$f") loaded: database $(size) MB"
done
# the count the /evidence page shows (migration 20261213100000)
$AWS amplifygen3 db query --env production "select public.refresh_place_stats()" > /dev/null
