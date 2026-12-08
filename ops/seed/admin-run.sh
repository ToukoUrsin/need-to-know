#!/bin/bash
cd "$(dirname "$0")"
pip install -q pyshp shapely >/dev/null 2>&1
python3 admin-cells.py bins.json > admin.tsv 2> admin.err
