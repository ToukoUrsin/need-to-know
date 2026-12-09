#!/bin/bash
# Runs on a drun machine (never on the box): downloads the English Wikipedia geo_tags and page dumps and writes the articles a
# live geosearch would return for every stored cell (wiki-cells.py) to wiki/cells.tsv.gz, with counts in wiki/stat.json.
set -u
cd "$(dirname "$0")"; mkdir -p wiki tmp-wiki
D=${DUMP:-latest}; U=https://dumps.wikimedia.org/enwiki/$D
for f in geo_tags page; do
  [ -s tmp-wiki/$f.sql.gz ] || for k in 1 2 3; do curl -sfL --retry 3 -o tmp-wiki/$f.sql.gz $U/enwiki-$D-$f.sql.gz && break; sleep 20; done
  ls -la tmp-wiki/$f.sql.gz
done
# the dump's date (YYYY-MM-DD), for wiki-build.py and cell_admin.wiki_date
curl -sfI $U/enwiki-$D-page.sql.gz | grep -i '^last-modified:' | cut -d' ' -f2- | python3 -c 'import sys, email.utils as e; print(e.parsedate_to_datetime(sys.stdin.read().strip()).date())' > wiki/dumpdate.txt
time python3 wiki-cells.py admin.tsv tmp-wiki/geo_tags.sql.gz tmp-wiki/page.sql.gz wiki/cells.tsv.gz > wiki/stat.json 2> wiki/err.txt
cat wiki/stat.json; tail -5 wiki/err.txt
rm -rf tmp-wiki
