import os
import sys,pickle,os,warnings; warnings.filterwarnings('ignore')
sys.path.insert(0,os.environ.get('REPO','.')+'/src')
import numpy as np, pandas as pd, evaluate_chained as E
from sklearn.metrics import f1_score
ticks,wins=pickle.load(open('data.pkl','rb')); labels,_,_=E.load_labels(); al=pickle.load(open('alarms.pkl','rb'))
P,S,N='Forest, plume_t only','Fused 8 forests (paper)','Fused 7 smoke forests'
def run(gate,kind,seed=0,latch=False):
    out={}
    for tid,te in ticks.groupby('test_id'):
        pr=pickle.load(open(f'p_{kind}_{seed}_{tid}.pkl','rb'))
        a=al[tid][gate]; a=np.logical_or.accumulate(a) if latch else a; t=te.Time.to_numpy()[a]; on=int((te.Time-te.t_rel).iloc[0])
        t=t[np.isin(t,pr.index)]; ta=te.Time.to_numpy()[a][0]; q=pr.loc[t]
        def dec(mask): return q[mask].mean().idxmax() if mask.any() else 'none'
        r={'heater steady':dec((t-on>=149)&(t-on<=599)),'alarm steady':dec((t-ta>=149)&(t-ta<=599)),'first':dec(t==ta)}
        for D in (60,120,300,600): r[f'to+{D}']=dec(t-ta<=D)
        r['early_clock']=ta<on; out[tid]=r
    return pd.DataFrame(out).T
y=pd.Series({t:labels[t] for t in ticks.test_id.unique()}).sort_index()
def show(name,gate,kind,latch=False):
    d=run(gate,kind,0,latch).sort_index()
    s=' | '.join(f"{c} {int((d[c]==y).sum())}/41 F1 {f1_score(y,d[c],labels=E.CLASSES,average='macro',zero_division=0):.3f}" for c in d.columns if c!='early_clock')
    print(f'{name:34s} {s} | clock started pre-heater: {int(d.early_clock.sum())}')
show('paper: fused gate, RF all',S,'rf-all')
show('fused gate, RF no plume_t',S,'rf-noT')
show('smoke-only system',N,'rf-noT')
show('temp gate, RF all',P,'rf-all')
show('temp gate, RF smoke only',P,'rf-noT')
show('temp gate, RF plume only',P,'rf-onlyT')
show('temp gate, LogReg all',P,'lr-all')
show('temp gate, LogReg smoke only',P,'lr-noT')
print('LATCHED ALARM')
for n,g,k in [('fused gate, RF all',S,'rf-all'),('fused gate, RF no plume_t',S,'rf-noT'),('smoke-only system',N,'rf-noT'),('temp gate, RF all',P,'rf-all'),('temp gate, RF smoke only',P,'rf-noT')]: show(n,g,k,True)
print('SEEDS (latched, fused gate vs smoke-only; fused gate active-only)')
for n,g,k,l in [('fused all active',S,'rf-all',False),('temp gate all latched',P,'rf-all',True),('temp gate smoke latched',P,'rf-noT',True),('smoke-only latched',N,'rf-noT',True)]:
    v=[int((run(g,k,s,l).sort_index()['alarm steady']==y).sum()) for s in range(4)]
    print(n,v,'mean',np.mean(v))
