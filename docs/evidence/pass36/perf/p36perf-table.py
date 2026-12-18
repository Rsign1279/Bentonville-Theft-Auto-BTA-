import json,glob,sys,statistics as S
tag=sys.argv[1]; cap=int(sys.argv[2]) if len(sys.argv)>2 else 99
def idx(f): return int(f.split('/')[-2].split('-')[1])
for o in('mf','cf'):
    fs=sorted(glob.glob(f'artifacts/p36perf/{tag}/{o}-*/results.json'),key=idx)
    rows=[]
    for f in fs:
        r=json.load(open(f))
        if r.get('sidewalkValidation',{}).get('valid') is False: continue
        rows.append(r)
    rows=rows[:cap]; n=len(rows)
    if not n: continue
    print(f'{tag} {o} valid pairs={n}')
    for lab,key in(('stationary','walk'),('keyboard walk','keyboardWalk'),('drive','drive')):
        out=[]
        for m in('averageMs','p95Ms','maxMs'):
            b=S.mean(r['baseline'][key][m] for r in rows);c=S.mean(r['replica'][key][m] for r in rows)
            out.append(f'{m[:-2]} main {b:.1f} cand {c:.1f} ({"<=" if c<=b else ">"})')
        tr=[r['replica'][key]['triangles'] for r in rows]; dr={r['replica'][key]['draws'] for r in rows}
        print(f'  {lab:14s}',' | '.join(out),f'| cand tris {min(tr)}-{max(tr)} draws {sorted(dr)}')
    kt=[r['replica']['keyboardWalk']['triangles'] for r in rows]; print('  kbd walk >73k:',sum(t>73000 for t in kt),'/',n)
