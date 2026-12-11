"""Exploratory final experiments: alarm-onset Stage-2 training and temperature RoR.

All outputs go to experimental/; published artifacts are not overwritten.
"""
from __future__ import annotations
import json, os, sys, time
from pathlib import Path
import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.pipeline import make_pipeline
from sklearn.metrics import accuracy_score, f1_score

# Repo root from $REPO (default: three levels above this file); outputs go to ./experimental
ROOT=Path(os.environ['REPO']) if 'REPO' in os.environ else Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/'src'))
import evaluate_chained as E

OUT=Path('experimental'); OUT.mkdir(exist_ok=True)
SEED=E.SEED

# ---------- Stage 2: train on windows whose origin is the detector's alarm

def alarm_time_for_test(s1, ticks):
    armed=ticks['armed'].to_numpy(bool)
    fused=np.full(len(ticks),np.nan)
    if armed.any(): fused[armed]=E.score_stage1(s1,ticks.loc[armed])
    tid=ticks['test_id'].to_numpy(); tt=ticks['Time'].to_numpy(); rel=ticks['t_rel'].to_numpy()
    sus=E.sustained(tid,tt,fused,E.MAIN_N)
    alarm=np.nan_to_num(sus,nan=-np.inf)>s1['thr'][E.MAIN_N]
    ix=np.flatnonzero(alarm & (rel>=0))
    return int(tt[ix[0]]) if len(ix) else None

def stage2_experiment():
    print('Building causal arming features...',flush=True)
    labels, policies, manifest=E.load_labels(); raw=E.load_packets(); ids=sorted(raw.test_id.unique())
    E.CL['RF_PARAMS']['n_estimators']=int(os.environ.get('N_TREES',20))  # 20 = exploratory run; paper uses 500
    ticks,wins=E.build_dataset(raw,'arming')
    # Use each test's committed out-of-fold LOTO alarm time. These are the same
    # held-out Stage-1 event times used by the paper; no in-sample alarm timing.
    alarms=pd.read_csv(ROOT/'results'/'chained_loto_per_test.csv')
    alarms=alarms[(alarms.baseline=='arming')&(alarms.n_persist==E.MAIN_N)].drop_duplicates('test_id')
    alarm_rel=dict(zip(alarms.test_id.astype(int),pd.to_numeric(alarms.alert_s,errors='coerce')))
    if any(not np.isfinite(alarm_rel.get(int(t),np.nan)) for t in ids):
        raise RuntimeError('Missing committed out-of-fold alarm time for one or more tests')
    per=[]; start=time.time()
    for fold,held in enumerate(ids,1):
        print(f'Starting Stage2 fold {fold}/41, held={held}',flush=True)
        train_ids=[x for x in ids if x!=held]
        for pol,allowed in [('psi101', policies['psi101'])]:
            sup=[x for x in train_ids if x in allowed]
            legacy=E.aligned_windows(wins[wins.test_id.isin(sup)])
            new_parts=[]
            for tid in sup:
                w=wins[wins.test_id==tid].copy()
                w['rel_alarm_start']=w['t_rel']-(float(alarm_rel[tid])+E.WIN-1)
                w=w[(w.rel_alarm_start>=0)&(w.rel_alarm_start<E.T_MAX)&
                    (w.rel_alarm_start%E.STRIDE==0)&(w.rows>=E.MIN_ROWS)]
                if len(w): new_parts.append(w)
            if not new_parts: continue
            onset=pd.concat(new_parts,ignore_index=True)
            ylegacy=legacy.test_id.map(labels).to_numpy()
            yonset=onset.test_id.map(labels).to_numpy()
            model_old=E.make_stage2(1).fit(legacy[E.WIN_FEATS].to_numpy(),ylegacy)
            model_new=E.make_stage2(1).fit(onset[E.WIN_FEATS].to_numpy(),yonset)
            tw=wins[wins.test_id==held].copy()
            tw['rel_alarm_start']=tw['t_rel']-(float(alarm_rel[held])+E.WIN-1)
            tw=tw[(tw.rel_alarm_start>=0)&(tw.rel_alarm_start<E.T_MAX)&
                  (tw.rel_alarm_start%E.STRIDE==0)&(tw.rows>=E.MIN_ROWS)]
            if held not in allowed or not len(tw): continue
            truth=labels[held]
            p_old=model_old.predict_proba(tw[E.WIN_FEATS].to_numpy())
            p_new=model_new.predict_proba(tw[E.WIN_FEATS].to_numpy())
            classes=model_new.classes_
            for zone,lo,hi in [('onset_0_120',0,120),('later_120_600',120,600),('all_0_600',0,600)]:
                sel=(tw.rel_alarm_start>=lo)&(tw.rel_alarm_start<hi)
                if not sel.any(): continue
                for name,p in [('heater_aligned_train',p_old),('alarm_onset_train',p_new)]:
                    mean=p[sel.to_numpy()].mean(axis=0)
                    pred=classes[int(np.argmax(mean))]
                    per.append({'held_test':int(held),'policy':pol,'train_mode':name,'zone':zone,
                                'alarm_time_rel_heater_s':float(alarm_rel[held]),
                                'n_eval_windows':int(sel.sum()),'truth':truth,'prediction':str(pred),'correct':bool(pred==truth)})
        if fold%5==0: print(f'Stage2 fold {fold}/{len(ids)} complete ({time.time()-start:.1f}s)',flush=True)
    df=pd.DataFrame(per); df.to_csv(OUT/'stage2_alarm_onset_per_test.csv',index=False)
    summary=[]
    if len(df):
        for keys,g in df.groupby(['policy','train_mode','zone']):
            summary.append({'policy':keys[0],'train_mode':keys[1],'zone':keys[2],
                            'n':len(g),'correct':int(g.correct.sum()),'accuracy':float(g.correct.mean()),
                            'macro_f1':float(f1_score(g.truth,g.prediction,labels=E.CLASSES,average='macro',zero_division=0))})
    (OUT/'stage2_alarm_onset_summary.json').write_text(json.dumps(summary,indent=2))
    print('Stage2 summary:',json.dumps(summary,indent=2),flush=True)

# ---------- Rate-of-rise rule, with fold-only clean-air calibration

def transform_lag(x,tau):
    if tau==0: return x.copy()
    a=1-np.exp(-1.0/tau); y=np.empty_like(x,dtype=float); z=float(np.nanmedian(x[:30]))
    for i,v in enumerate(x):
        if np.isfinite(v): z += a*(v-z)
        y[i]=z
    return y

def rolling_slope(x,w):
    # complete one-second series; slope over trailing w points, requiring w samples
    x=pd.Series(x,dtype=float); t=pd.Series(np.arange(len(x)),dtype=float)
    n=x.rolling(w,min_periods=w).count(); sx=x.rolling(w,min_periods=w).sum()
    st=t.rolling(w,min_periods=w).sum(); sxx=(t*t).rolling(w,min_periods=w).sum()
    sxt=(x*t).rolling(w,min_periods=w).sum()
    den=n*sxx-st*st
    return ((n*sxt-st*sx)/den).to_numpy(copy=True)  # writable under pandas 3 copy-on-write

def rate_of_rise_experiment():
    raw=E.load_packets(); ids=sorted(raw.test_id.unique()); q=0.999; persist=3
    scenarios=[]; prepared={}
    # Precompute each test's complete-grid transformed temperature, baseline and slopes.
    for tid,g in raw.groupby('test_id',sort=True):
        g=g.sort_values('Time'); t=g.Time.to_numpy(int); x=g['plume_t'].to_numpy(float)
        grid=np.arange(t[0],t[-1]+1); xx=pd.Series(x,index=t).reindex(grid).ffill().to_numpy()
        actual=np.isin(grid,t)
        heat=g.loc[g.heat==1,'Time']; on=int(heat.min())
        armed=(grid>=grid[0]+E.ARM_S)&actual
        rel=grid-on
        for tau in (0,15,30,60):
            y=transform_lag(xx,tau); base=float(np.nanmedian(y[:E.ARM_S])); yc=y-base
            for w in (5,10,30):
                sl=rolling_slope(yc,w)
                contiguous=pd.Series(actual.astype(int)).rolling(w,min_periods=w).sum().to_numpy()==w
                sl[~contiguous]=np.nan
                prepared[(int(tid),tau,w)]={'t':grid,'rel':rel,'slope':sl,'armed':armed,'actual':actual,'on':on}
    for tau in (0,15,30,60):
      for w in (5,10,30):
        foldrows=[]
        for held in ids:
            tr=np.concatenate([prepared[(tid,tau,w)]['slope'][prepared[(tid,tau,w)]['armed'] & (prepared[(tid,tau,w)]['rel']<0)] for tid in ids if tid!=held])
            tr=tr[np.isfinite(tr) & (tr>0)]
            if len(tr)<100: continue
            thr=float(np.quantile(tr,q))
            d=prepared[(held,tau,w)]; s=d['slope']; valid=np.isfinite(s)&d['armed']
            above=valid&(s>thr)
            # Require 3 consecutive one-second exceedances; gaps are represented on grid.
            run=pd.Series(above.astype(int)).rolling(persist,min_periods=persist).sum().to_numpy()>=persist
            alarm=run & valid
            pre=alarm&(d['rel']<0); fa=int(np.sum(pre & ~np.r_[False,pre[:-1]]))
            post=np.flatnonzero(alarm&(d['rel']>=0)); alert=float(d['rel'][post[0]]) if len(post) else np.nan
            clean_s=int(np.sum(d['armed']&(d['rel']<0)&d['actual']))
            foldrows.append({'test_id':held,'tau_s':tau,'slope_window_s':w,'threshold':thr,
                             'alert_s':alert,'detected':bool(np.isfinite(alert)),'false_alarm_events':fa,
                             'clean_armed_s':clean_s})
        scenarios.extend(foldrows)
    df=pd.DataFrame(scenarios); df.to_csv(OUT/'rate_of_rise_loto_per_test.csv',index=False)
    summary=[]
    for (tau,w),g in df.groupby(['tau_s','slope_window_s']):
        detected=g[g.detected].alert_s
        hrs=g.clean_armed_s.sum()/3600
        summary.append({'tau_s':int(tau),'slope_window_s':int(w),'quantile':q,'persistence_ticks':persist,
                        'detected':int(g.detected.sum()),'n_tests':len(g),
                        'median_delay_s':float(detected.median()) if len(detected) else None,
                        'p90_delay_s':float(detected.quantile(.9)) if len(detected) else None,
                        'false_alarm_events':int(g.false_alarm_events.sum()),'clean_air_hours':float(hrs),
                        'false_alarms_per_hour':float(g.false_alarm_events.sum()/hrs) if hrs else None})
    (OUT/'rate_of_rise_summary.json').write_text(json.dumps(summary,indent=2))
    print('Rate-of-rise summary:',json.dumps(summary,indent=2),flush=True)

if __name__=='__main__':
    if '--ror-only' in sys.argv: rate_of_rise_experiment()
    else: stage2_experiment()
