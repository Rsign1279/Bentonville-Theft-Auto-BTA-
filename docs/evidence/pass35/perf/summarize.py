import json,glob,sys,statistics as S
tag=sys.argv[1]
for o in('mf','cf'):
    rows=[]
    for f in sorted(glob.glob(f'artifacts/p35perf/{tag}/{o}-*/results.json')):
        r=json.load(open(f))
        if r.get('sidewalkValidation',{}).get('valid') is False: continue
        b,c=r['baseline'],r['replica']
        rows.append((b['walk']['averageMs'],c['walk']['averageMs'],b['walk']['p95Ms'],c['walk']['p95Ms'],b['walk']['maxMs'],c['walk']['maxMs'],b['drive']['averageMs'],c['drive']['averageMs'],c['walk']['triangles'],c['walk']['draws'],c['drive']['triangles'],c['drive']['draws'],c.get('keyboardWalk',{}).get('triangles')))
    n=len(rows)
    if not n: continue
    m=lambda i:S.mean(x[i] for x in rows)
    print(f'{tag} {o} n={n} walk mean main {m(0):.1f} cand {m(1):.1f} | p95 {m(2):.1f}/{m(3):.1f} | max {m(4):.1f}/{m(5):.1f} | drive mean {m(6):.1f}/{m(7):.1f} | cand walk tris {min(x[8] for x in rows)}-{max(x[8] for x in rows)} draws {set(x[9] for x in rows)} drive tris {min(x[10] for x in rows)}-{max(x[10] for x in rows)} draws {set(x[11] for x in rows)}')
