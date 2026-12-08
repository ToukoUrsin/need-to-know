#!/bin/bash
cd "$(dirname "$0")"
python3 alt-gaz.py priv/wild-gazetteer.json.gz priv/alt-gaz.json.gz > priv/alt-stat.json 2> priv/alt.err || exit 1
cd ../..
npx tsx eval/wild/score.ts ops/seed/priv/cases.json ops/seed/priv/labels.json ops/seed/priv/alt-gaz.json.gz ops/seed/priv/meta.json ops/seed/priv/alt-numbers.json > ops/seed/priv/alt-score.txt 2>&1
npx tsx eval/wild/score.ts ops/seed/priv/cases.json ops/seed/priv/labels.json ops/seed/priv/wild-gazetteer.json.gz ops/seed/priv/meta.json ops/seed/priv/live-numbers.json > ops/seed/priv/live-score.txt 2>&1
