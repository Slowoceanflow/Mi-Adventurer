const el=k=>document.getElementById(k),set=(k,x)=>el(k).textContent=x
const card=(n,s)=>'<div class="metric"><b>'+n+'</b>'+s+'</div>'
let files
async function get(path,json=true){
 const r=await fetch(path,{cache:'no-store',signal:AbortSignal.timeout(25000)})
 if(!r.ok)throw Error('HTTP '+r.status)
 return json?r.json():r.text()
}
async function load(){
 el('reload').disabled=true;el('save').disabled=true
 try{
 const {keys,state}=await get('/research-data')
 if(!state?.last)throw Error('Waiting for the first research cycle. Refresh in five minutes.')
 const raw={state},queue=[...keys]
 let loaded=0
 async function worker(){
 while(queue.length){
 const batch=queue.splice(0,5)
 let data
 try{data=await get('/research-data?keys='+batch.join(','))}catch{data=await Promise.all(batch.map(k=>get('/research-data?keys='+k).then(x=>x[0])))}
 batch.forEach((k,i)=>raw[k]=data[i]);loaded+=batch.length
 set('msg','Reading '+loaded+' of '+keys.length+' records')
 }}
 await Promise.all([worker(),worker(),worker()])
 const data=analyse(raw),{obs,runs,all,validation,logs}=data,valid=validation.filter(v=>v.model==='Blend')
 const coverage=obs.filter(x=>x.core_complete).length,failed=Object.values(state.jobs).filter(j=>!j.ok).length
 const stale=Date.now()/1000-state.last>720||!logs.length||Date.now()/1000-logs.at(-1).checked>720
 const partial=failed||state.failed||coverage<obs.length||!runs.length||logs.at(-1)?.gps!=='GPS checked'
 set('health',stale?'Check collection times':partial?'Partial coverage':'Recording · core fields complete')
 el('health').className=stale||partial?'warn':'ok'
 set('msg','Recorder '+iso(state.last).slice(5,19).replace('T',' ')+' UTC · '+coverage+' of '+obs.length+' fixes have wind, current, wave height and level · '+failed+' unresolved requests'+(failed?' · '+Object.values(state.jobs).filter(j=>!j.ok).at(-1).errors.join(', '):''))
 el('metrics').innerHTML=card(obs.length,'Timed fixes')+card(state.samples,'Sample sets')+card(runs.length,'Forecasts')+card(new Set(valid.map(x=>x.issued)).size,'Scored issues')+card((obs.at(-1)?.total_km||0).toFixed(1),'km between fixes')
 el('matrix').innerHTML=obs.slice(-24).reverse().map(r=>'<tr><td>'+r.gps_utc.slice(5,16).replace('T',' ')+'</td>'+[r.lag_min,r.speed_kn,r.wind_kn,r.current_kn,r.wave_height,r.sea_level_height_msl,r.level_phase,r.depth_m].map(v=>'<td class="'+(v==null?'warn':'ok')+'">'+(num(v)?v.toFixed(2):v||'—')+'</td>').join('')+'</tr>').join('')
 el('scores').innerHTML=leads.map(n=>{const a=valid.filter(x=>x.lead_h===n);return card(a.length?(a.reduce((s,x)=>s+x.miss_km,0)/a.length).toFixed(2)+' km':'—',n+'h mean · '+a.length+' matches')}).join('')
 files=filesFor(raw,data,await get('/dictionary.md',false))
 el('file').length=1
 Object.keys(files).forEach(k=>el('file').add(new Option(k,k)))
 el('save').disabled=false
 }catch(e){set('health','Archive unavailable');set('msg',e.message+' · Downloads disabled to avoid a partial snapshot.')}
 finally{el('reload').disabled=false}
}
el('save').onclick=()=>{
 const k=el('file').value,a=document.createElement('a')
 a.href=URL.createObjectURL(k?new Blob([files[k]],{type:'application/octet-stream'}):zip(files))
 a.download=k||'MI-Adventurer-'+new Date().toISOString().slice(0,10)+'.zip';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
el('reload').onclick=load;load()
