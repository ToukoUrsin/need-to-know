# Turns the COPY blocks of seed.sql into INSERT batches (the seed command runs the file without COPY data support).
import gzip, sys
src = gzip.open(sys.argv[1], 'rt', encoding='utf-8', newline='\n') if sys.argv[1].endswith('.gz') else open(sys.argv[1], encoding='utf-8', newline='\n')
out = open(sys.argv[2], 'w', encoding='utf-8')
def lit(v, kind):
    if v == '\\N': return 'null'
    v = v.replace('\\\\', '\\')
    if kind == 'n': return v
    return "'" + v.replace("'", "''") + "'"
KINDS = {'seed_admin': 'ttnt', 'seed_places': 'ttttnnt'}
table = None; batch = []
def flush():
    global batch
    if batch: out.write('insert into %s values\n%s;\n' % (table, ',\n'.join(batch))); batch = []
for l in src:
    if l.startswith('copy '):
        table = l.split()[1]; continue
    if table and l.startswith('\\.'):
        flush(); table = None; continue
    if table:
        f = l.rstrip('\n').split('\t'); k = KINDS[table]
        batch.append('(' + ','.join(lit(v, k[i]) for i, v in enumerate(f)) + ')')
        if len(batch) >= 2000: flush()
        continue
    out.write(l)
