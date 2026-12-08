#!/bin/bash
cd "$(dirname "$0")"
python3 build-seed.py "${1:-1500000}" > build.json 2> build.err
gzip -f -6 seed.sql
