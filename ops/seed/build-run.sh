#!/bin/bash
# PREVIOUS: the out/ folder of the last load (or the first seed's seed.sql.gz); other.json: rows per cell saved by checks
cd "$(dirname "$0")"
python3 build-seed.py "${1:?PREVIOUS}" ${2:-} > build.json 2> build.err
