import sys,os,time,pickle,warnings; warnings.filterwarnings('ignore')
sys.path.insert(0,os.environ.get('REPO','.')+'/src')
import numpy as np, pandas as pd, evaluate_chained as E, thermal_lag as TL
from sklearn.model_selection import GroupKFold
from scipy.stats import chi2
E.seed_everything(); df=E.load_packets()
SC=[('none',0),('shift',15),('shift',30),('shift',60),('slow',15),('slow',30),('slow',60)]
t0=time.time()
for mode,d in SC:
    p=f'ror_{mode}{d}.csv'
    if os.path.exists(p): continue
    if time.time()-t0>180: print('partial'); sys.exit()
    parts=[]
    for tid,raw in df.groupby('test_id'):
        raw=raw.reset_index(drop=True).copy()
        raw['plume_t']=TL.delay_signal(raw.Time.to_numpy(),raw.plume_t.to_numpy(),mode,d)
        tk,_=E.causal_features(raw[['Time']+E.CHANNELS],'arming')
        on=int(raw.loc[raw.heat==1,'Time'].min()); tk['test_id']=tid; tk['t_rel']=tk.Time-on
        parts.append(tk[['test_id','Time','t_rel','armed']+E.S1_GROUPS['plume_t']+['plume_t_slope30']])
    A=pd.concat(parts,ignore_index=True); rows=[]
    S=lambda f,s:E.sustained(f.test_id.to_numpy(),f.Time.to_numpy(),s,3)
    for tid in sorted(A.test_id.unique()):
        tr=A[A.test_id!=tid]; cal=tr[(tr.t_rel<0)&tr.armed].reset_index(drop=True); te=A[A.test_id==tid].reset_index(drop=True)
        arm=te.armed.to_numpy(); sc={}
        for name,col in [('value threshold','plume_t'),('slope10 threshold','plume_t_slope10'),('slope30 threshold','plume_t_slope30')]:
            sc[name]=(np.nanquantile(S(cal,cal[col].fillna(0).to_numpy()),1.0), te[col].fillna(0).to_numpy())
        cols=E.S1_GROUPS['plume_t']; fit=(tr.t_rel<0)&tr.armed&(tr.t_rel>=-120); tests=np.array(sorted(tr.test_id.unique())); oof=np.full(len(cal),np.nan)
        for a,b in GroupKFold(4).split(tests,groups=tests):
            m=E.fit_if(E.s1_matrix(tr[tr.test_id.isin(tests[a])&fit],cols),1); v=cal.test_id.isin(tests[b]).to_numpy()
            oof[v]=-m.score_samples(E.s1_matrix(cal[v],cols))
        m=E.fit_if(E.s1_matrix(tr[fit],cols),1)
        sc['single forest']=(np.nanquantile(S(cal,oof),1.0), -m.score_samples(E.s1_matrix(te,cols)))
        for name,(th,x) in sc.items():
            al=np.nan_to_num(S(te,np.where(arm,x,np.nan)),nan=-np.inf)>th
            rows.append(dict(scenario=f'{mode}{d}',detector=name,test=tid,**E.alarm_events(al,te.t_rel.to_numpy(),arm)))
    pd.DataFrame(rows).to_csv(p,index=False); print(mode,d,'ok',round(time.time()-t0),flush=True)
R=pd.concat([pd.read_csv(f'ror_{m}{d}.csv') for m,d in SC])
for (s,k),g in R.groupby(['scenario','detector'],sort=False):
    n=g.fa_events.sum(); h=g.clean_armed_s.sum()/3600; a=g.alert_s
    # alerts within first 120 s of heating
    print(f'{s:8s} {k:18s} det {a.notna().sum()}/41 within120s {(a<=120).sum()}/41 med {a.median():.0f} p90 {a.quantile(.9):.0f} FA {n} = {n/h:.2f}/h')
