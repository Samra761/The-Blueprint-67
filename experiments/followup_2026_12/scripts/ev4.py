exec(open('ev2.py').read().split("show('paper")[0])
R='Rate of rise (slope10)'
S=lambda f,s:E.sustained(f.test_id.to_numpy(),f.Time.to_numpy(),s,3)
for tid in al:
    tr=ticks[ticks.test_id!=tid]; cal=tr[(tr.phase=='clean')&tr.armed]; te=ticks[ticks.test_id==tid]
    th=np.nanquantile(S(cal,cal.plume_t_slope10.fillna(0).to_numpy()),1.0)
    al[tid][R]=np.nan_to_num(S(te,np.where(te.armed,te.plume_t_slope10.fillna(0),np.nan)),nan=-np.inf)>th
for k in ('all','noT'):
    v=[run(R,f'rf-{k}',s,True).sort_index() for s in range(4)]
    print(k,'steady by seed',[int((d['alarm steady']==y).sum()) for d in v],'first',int((v[0]['first']==y).sum()),'to+300',int((v[0]['to+300']==y).sum()),'F1',round(f1_score(y,v[0]['alarm steady'],labels=E.CLASSES,average='macro'),3),'preheat',int(v[0].early_clock.sum()))
