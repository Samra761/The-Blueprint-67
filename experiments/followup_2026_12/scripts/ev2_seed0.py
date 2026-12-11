exec(open('ev2.py').read().split("show('paper")[0])
show('paper: fused gate, RF all',S,'rf-all')
show('fused gate, RF no plume_t',S,'rf-noT')
show('smoke-only system',N,'rf-noT')
show('temp gate, RF all',P,'rf-all')
show('temp gate, RF smoke only',P,'rf-noT')
print('LATCHED ALARM')
for n,g,k in [('fused gate, RF all',S,'rf-all'),('fused gate, RF no plume_t',S,'rf-noT'),('smoke-only system',N,'rf-noT'),('temp gate, RF all',P,'rf-all'),('temp gate, RF smoke only',P,'rf-noT')]: show(n,g,k,True)
R='Rate of rise (slope10)'
SS=lambda f,s:E.sustained(f.test_id.to_numpy(),f.Time.to_numpy(),s,3)
for tid in al:
    tr=ticks[ticks.test_id!=tid]; cal=tr[(tr.phase=='clean')&tr.armed]; te=ticks[ticks.test_id==tid]
    th=np.nanquantile(SS(cal,cal.plume_t_slope10.fillna(0).to_numpy()),1.0)
    al[tid][R]=np.nan_to_num(SS(te,np.where(te.armed,te.plume_t_slope10.fillna(0),np.nan)),nan=-np.inf)>th
print('RATE-OF-RISE GATE, LATCHED')
show('RoR gate latched, RF all',R,'rf-all',True)
show('RoR gate latched, RF no plume_t',R,'rf-noT',True)
