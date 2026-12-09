set -e
pip install -q pyshp shapely 2>&1 | tail -1
python3 ops/seed/us-areas.py src/core/us-areas.json
