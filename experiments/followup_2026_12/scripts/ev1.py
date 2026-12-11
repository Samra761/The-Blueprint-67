import os
import sys,pickle,warnings; warnings.filterwarnings('ignore')
sys.path.insert(0,os.environ.get('REPO','.')+'/src')
import numpy as np, pandas as pd, evaluate_chained as E
ticks,wins=pickle.load(open('data.pkl','rb')); G=list(E.S1_GROUPS); SM=[g for g in G if g!='plume_t']
rows=[]; alarms={}
for tid in sorted(ticks.test_id.unique()):
    oof,sc=pickle.load(open(f'fold{tid}.pkl','rb'))
    tr=ticks[ticks.test_id!=tid]; cal=tr[(tr.phase=='clean')&tr.armed].reset_index(drop=True)
    te=ticks[ticks.test_id==tid].reset_index(drop=True)
    ct,cc=cal.test_id.to_numpy(),cal.Time.to_numpy(); tt,tc=te.test_id.to_numpy(),te.Time.to_numpy()
    arm=te.armed.to_numpy()
    S=lambda i,t,x:E.sustained(i,t,x,3)
    def alarm(c,s):
        th=np.nanquantile(S(ct,cc,c),1.0)
        s=np.where(arm,s,np.nan)
        return np.nan_to_num(S(tt,tc,s),nan=-np.inf)>th
    def forest(chs):
        ref={g:np.nanquantile(S(ct,cc,oof[g]),E.AN['REF_Q']) for g in chs}
        return alarm(np.max([oof[g]/ref[g] for g in chs],0), np.max([sc[g]/ref[g] for g in chs],0))
    v=lambda d,c:d[c].fillna(0).to_numpy()
    ref={g:np.nanquantile(S(ct,cc,np.abs(v(cal,g))),0.999) or 1.0 for g in SM}
    A={'Fused 8 forests (paper)':forest(G),
       'Forest, plume_t only':forest(['plume_t']),
       'Threshold, plume_t only':alarm(v(cal,'plume_t'),v(te,'plume_t')),
       'Fused 7 smoke forests':forest(SM),
       'Threshold, 7 smoke channels':alarm(np.max([np.abs(v(cal,g))/ref[g] for g in SM],0),np.max([np.abs(v(te,g))/ref[g] for g in SM],0)),
       'ISS scatter alarm':alarm(-v(cal,'iss_sct'),-v(te,'iss_sct'))}
    A['Hybrid: smoke forests OR plume threshold']=A['Fused 7 smoke forests']|A['Threshold, plume_t only']
    for k,a in A.items():
        ev=E.alarm_events(a,te.t_rel.to_numpy(),arm); rows.append(dict(config=k,test=tid,**ev))
    alarms[tid]=A
d=pd.DataFrame(rows); d.to_csv('stage1_per_test.csv',index=False); pickle.dump(alarms,open('alarms.pkl','wb'))
from scipy.stats import chi2
iss=d[d.config=='ISS scatter alarm'].set_index('test').alert_s
for k,g in d.groupby('config',sort=False):
    h=g.clean_armed_s.sum()/3600; n=g.fa_events.sum()
    lo=chi2.ppf(.025,2*n)/2/h if n else 0; hi=chi2.ppf(.975,2*n+2)/2/h
    a=g.set_index('test').alert_s
    print(f'{k:42s} det {a.notna().sum()}/41 med {a.median():.0f} p90 {a.quantile(.9):.0f} FA {n} = {n/h:.2f}/h [{lo:.2f},{hi:.2f}] beatsISS {(a<iss).sum()}')
