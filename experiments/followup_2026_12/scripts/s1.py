import os
import sys,time,pickle,os,warnings; warnings.filterwarnings('ignore')
sys.path.insert(0,os.environ.get('REPO','.')+'/src')
import numpy as np, pandas as pd, evaluate_chained as E
from sklearn.model_selection import GroupKFold
E.seed_everything()
if not os.path.exists('data.pkl'):
    pickle.dump(E.build_dataset(E.load_packets(),'arming'),open('data.pkl','wb'))
ticks,wins=pickle.load(open('data.pkl','rb'))
G=E.S1_GROUPS; t0=time.time()
for tid in sorted(ticks.test_id.unique()):
    p=f'fold{tid}.pkl'
    if os.path.exists(p): continue
    if time.time()-t0>250: break
    tr=ticks[ticks.test_id!=tid].reset_index(drop=True); te=ticks[ticks.test_id==tid].reset_index(drop=True)
    fit=((tr.phase=='clean')&tr.armed&(tr.t_rel>=-E.AN['TRAIN_CLEAN_SECS'])).to_numpy()
    cal=tr[(tr.phase=='clean')&tr.armed].reset_index(drop=True)
    tests=np.array(sorted(tr.test_id.unique()))
    oof={g:np.full(len(cal),np.nan) for g in G}
    for a,b in GroupKFold(E.AN['INNER_FOLDS']).split(tests,groups=tests):
        r=tr.test_id.isin(tests[a]).to_numpy()&fit; v=cal.test_id.isin(tests[b]).to_numpy()
        for g,c in G.items():
            m=E.fit_if(E.s1_matrix(tr[r],c),1); oof[g][v]=-m.score_samples(E.s1_matrix(cal[v],c))
    sc={g:-E.fit_if(E.s1_matrix(tr[fit],c),1).score_samples(E.s1_matrix(te,c)) for g,c in G.items()}
    pickle.dump((oof,sc),open(p,'wb'))
print(len([f for f in os.listdir('.') if f.startswith('fold')]),'folds', round(time.time()-t0),'s')
