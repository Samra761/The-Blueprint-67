import os
import sys,time,pickle,os,warnings; warnings.filterwarnings('ignore')
sys.path.insert(0,os.environ.get('REPO','.')+'/src')
import numpy as np, pandas as pd, evaluate_chained as E
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.impute import SimpleImputer
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
seed=int(sys.argv[1]); kinds=sys.argv[2].split(',')
ticks,wins=pickle.load(open('data.pkl','rb')); labels,pol,_=E.load_labels()
F={'all':E.WIN_FEATS,'noT':[f for f in E.WIN_FEATS if not f.startswith('plume_t')],'onlyT':[f for f in E.WIN_FEATS if f.startswith('plume_t')]}
byt={t:w.set_index('Time') for t,w in wins.groupby('test_id')}
t0=time.time()
for kind in kinds:
  for tid in sorted(byt):
    p=f'p_{kind}_{seed}_{tid}.pkl'
    if os.path.exists(p): continue
    if time.time()-t0>240: print('partial'); sys.exit()
    model,fs=kind.split('-')
    tr=wins[wins.test_id!=tid]; tw=E.aligned_windows(tr)
    if model=='rfon': tw=pd.concat([tw,tr[tr.t_rel.isin([2,5,10,15,20,25])&(tr['rows']>=E.MIN_ROWS)]])
    y=tw.test_id.map(labels)
    if model in ('rf','rfon'):
        m=make_pipeline(SimpleImputer(strategy='median',keep_empty_features=True),RandomForestClassifier(**{**E.CL['RF_PARAMS'],'n_jobs':1,'random_state':seed}))
    else:
        m=make_pipeline(SimpleImputer(strategy='median',keep_empty_features=True),StandardScaler(),LogisticRegression(max_iter=3000,class_weight='balanced'))
    m.fit(tw[F[fs]].to_numpy(),y)
    w=byt[tid]; w=w[w.is_tick&(w['rows']>=E.MIN_ROWS)]
    pickle.dump(pd.DataFrame(m.predict_proba(w[F[fs]].to_numpy()),index=w.index,columns=m.classes_),open(p,'wb'))
print('done',round(time.time()-t0),'s')
