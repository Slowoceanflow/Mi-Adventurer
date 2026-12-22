import {getStore} from '@netlify/blobs'
export const config={schedule:'2,7,12,17,22,27,32,37,42,47,52,57 * * * *'}
const H=3600,now=()=>Math.floor(Date.now()/1000)
const fields=[
'wind_speed_10m,wind_direction_10m,wind_gusts_10m,pressure_msl,temperature_2m,precipitation,wind_speed_80m,wind_direction_80m',
'ocean_current_velocity,ocean_current_direction,sea_level_height_msl,wave_height,wave_direction,wave_period,wave_peak_period,swell_wave_height,swell_wave_direction,swell_wave_period,wind_wave_height,wind_wave_direction,wind_wave_period,sea_surface_temperature']
async function read(url){
 const r=await fetch(url,{signal:AbortSignal.timeout(6500)})
 if(!r.ok)throw Error('HTTP '+r.status)
 const v=await r.json()
 if(v.error)throw Error(v.reason)
 return v
}
export async function sample(points,at,kind,id){
 const lon=points.map(p=>p[0]).join(','),lat=points.map(p=>p[1]).join(',')
 const query='?latitude='+lat+'&longitude='+lon+'&cell_selection=sea&timeformat=unixtime&past_hours='+Math.max(15,Math.ceil((now()-at)/H)+15)+'&forecast_hours='+(kind==='route'?51:16)+'&hourly='
 const urls=['https://api.open-meteo.com/v1/forecast','https://marine-api.open-meteo.com/v1/marine'].map((u,i)=>u+query+fields[i])
 if(kind==='fix')urls.push('https://api.opentopodata.org/v1/etopo1?locations='+lat+','+lon)
 const results=await Promise.all(urls.map(async url=>{
 try{
 const data=await read(url)
 if(url.includes('opentopodata')?!Number.isFinite(data.results?.[0]?.elevation):![data].flat().every(v=>v.hourly?.time?.length))return {url,data,error:'Missing values',retrieved:now()}
 return {url,data,retrieved:now()}
 }catch(e){return {url,error:e.message,retrieved:now()}}
 }))
 return {kind,id,at,points,results,completed:now()}
}
export default async function(){
 const s=getStore({name:'adventurer',consistency:'strong'}),get=k=>s.get(k,{type:'json'}),put=(k,v)=>s.setJSON(k,v)
 const t=now(),[d,state]=await Promise.all([get('latest'),get('state15')])
 if(!d?.fixes?.length)return
 const m=state||{since:t,fix:{},jobs:{},samples:0}
 if(!state){delete d.tag;await put('start15',d)}
 for(const [a,x,y] of d.fixes){
 const received=d.lags?.find(l=>l[0]===a)?.[1]??(a===d.t?d.received:null)
 if(!m.fix[a]||m.fix[a].x!==x||m.fix[a].y!==y){
 await put('obs15/'+a+'-'+t,{a,x,y,received,archived:t})
 m.fix[a]={x,y,received}
 }}
 if(m.track!==d.t||m.size!==d.p.length){
 await put('track15/'+t,{t:d.t,p:d.p,inferred:d.inferred,skill:d.skill,replay:d.replay})
 m.track=d.t;m.size=d.p.length
 }
 await put('state15',m)
 const f=d.live,tasks=[]
 const due=k=>!m.jobs[k]||(!m.jobs[k].ok&&t-m.jobs[k].time>850&&m.jobs[k].tries<4)
 function queue(kind,id,points,at){
 const key=kind+'-'+id
 if(!due(key))return
 tasks.push(async()=>{
 const v=await sample(points,at,kind,id)
 await put('env15/'+key+'-'+t,v)
 const errors=v.results.filter(r=>r.error).map(r=>r.error)
 const ok=!errors.length
 m.jobs[key]={time:t,ok,tries:(m.jobs[key]?.tries||0)+1,errors}
 m.samples++
 })
 }
 const fixes=Object.keys(m.fix).map(Number).sort((a,b)=>b-a).filter(a=>t-a<6*86400)
 const a=fixes.find(a=>due('fix-'+a))
 if(a)queue('fix',a,[[m.fix[a].x,m.fix[a].y]],a)
 if(f&&t-f.issued<3*H){
 const l=f.paths.Blend
 queue('route',f.issued,[0,1,3,6,12,24,48].map(i=>l[i]),f.issued)
 const [x,y]=l[0],dx=.09/Math.max(.1,Math.cos(y*Math.PI/180))
 queue('grid',Math.floor(t/10800),[-1,0,1].flatMap(i=>[-1,0,1].map(j=>[x+dx*i,y+.09*j])),t)
 }
 const b=fixes.find(b=>t-b>=86400&&due('review-'+b))
 if(b)queue('review',b,[[m.fix[b].x,m.fix[b].y]],b)
 const results=await Promise.allSettled(tasks.map(fn=>fn()))
 m.failed=results.filter(r=>r.status==='rejected').length
 m.last=now()
 await put('state15',m)
}
