exec(open('ev2.py').read().split("show('paper")[0])
for name,gate,fs,latch in [('temp gate latched, all',P,'all',True),('temp gate latched, no T',P,'noT',True),('paper fused gate, all',S,'all',False),('smoke-only latched',N,'noT',True)]:
    for k in ('rf','rfon'):
        d=run(gate,f'{k}-{fs}',0,latch).sort_index()
        print(f"{name:26s} {k:5s}", ' | '.join(f"{c} {int((d[c]==y).sum())}" for c in ['first','to+60','to+120','to+300','to+600','alarm steady']))
