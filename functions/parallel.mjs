import {getStore} from '@netlify/blobs'
import {project,compare,distance,step} from '../public/v16/model.js'
export const config={schedule:'4,9,14,19,24,29,34,39,44,49,54,59 * * * *'}
const clock=()=>Math.floor(Date.now()/1000)
const endpoints=['https://api.open-meteo.com/v1/forecast','https://marine-api.open-meteo.com/v1/marine']
const vars=['wind_speed_10m,wind_direction_10m','ocean_current_velocity,ocean_current_direction']
async function sample(points,hours){
 const q='?latitude='+points.map(p=>p[1].toFixed(5)).join(',')+'&longitude='+points.map(p=>p[0].toFixed(5)).join(',')+'&cell_selection=sea&timeformat=unixtime&past_hours=50&forecast_hours='+hours+'&hourly='
 const responses=await Promise.all(endpoints.map(async (base,i)=>{
 const r=await fetch(base+q+vars[i],{signal:AbortSignal.timeout(6200)})
 if(!r.ok)throw Error('Provider '+(i+1)+' HTTP '+r.status)
 const json=await r.json(),rows=[json].flat()
 if(rows.length!==points.length)throw Error('Incomplete provider batch')
 return rows
 }))
 return {points,hours,received:clock(),pairs:points.map((p,i)=>responses.map(r=>r[i]))}
}
function plan(d){
 const q=[],p=d.p.at(-1)
 const add=(x,r=5)=>{if(!q.some(y=>distance(x,y)<r))q.push(x)}
 add(p)
 for(const offset of [[0,10],[0,-10],[10,0],[-10,0],[10,10],[-10,10],[10,-10],[-10,-10]])add(step(p,offset))
 for(const [t,...pos] of d.fixes){if(q.length>=17||d.live.issued-t>172800)break;add(pos,7)}
 for(const i of [3,6,12,18,24,36,48])add(d.live.paths.Blend[i],7)
 return q
}
function expand(run,prior){
 const q=[]
 for(const i of [0,4,8,16,24,36,48,72,96,120,144,168,192,216,240,264,288,320,352,384,416,448,480]){
 const l=run.main.path,p=l[Math.min(i,l.length-1)]
 if([...prior,...q].every(x=>distance(x,p)>4))q.push(p)
 }
 const path=run.main.path,last=path.at(-1)
 if(path.length<481){
 const a=path[Math.max(0,path.length-25)],dx=(last[0]-a[0])*72,dy=(last[1]-a[1])*111
 const scale=1/Math.max(1,Math.hypot(dx,dy))
 for(const km of [12,26,42,60,80])q.unshift(step(last,[km*dx*scale,km*dy*scale]))
 }
 for(const i of [12,24,48,72,96,120])for(const j of [0,8,18,26]){
 const p=run.fan[j]?.path[i*4]
 if(p&&[...prior,...q].every(x=>distance(x,p)>10))q.push(p)
 }
 return q.slice(0,24)
}
export default async function(){
 const v15=getStore({name:'adventurer',consistency:'strong'})
 const store=getStore({name:'adventurer16',consistency:'strong'})
 const get=k=>store.get(k,{type:'json'}),save=(k,v)=>store.setJSON(k,v)
 const [d,state]=await Promise.all([v15.get('latest',{type:'json'}),get('summary')])
 const m=state||{recent:[],count:0,score:[],first:clock()}
 const now=clock(),issued=d?.live?.issued
 m.check=now
 if(!issued||!d.active||issued<d.t||d.live.base!==d.t||now-d.t>86400||now-issued>1200){
 m.status='Waiting for a fresh V1.5 issue';if(m.latest===issued&&d?.t===m.base)m.status='Saved'
 await save('summary',m);return
 }
 if(m.latest===issued){m.status='Saved';await save('summary',m);return}
 const warnings=[]
 try{
 let run=await get('run/'+issued)
 if(!run){
 const points=plan(d),batches=[]
 try{batches.push(await sample(points,122))}
 catch(e){warnings.push(e.message+' · shorter request');batches.push(await sample(points,50))}
 run=project(d,batches[0].pairs)
 const more=expand(run,points)
 if(more.length){
 try{
 const extra=await sample(more,batches[0].hours)
 const refined=project(d,[...batches[0].pairs,...extra.pairs])
 batches.push(extra);run=refined
 }catch(e){warnings.push('Route refinement unavailable · '+e.message)}
 }
 const check=await v15.get('latest',{type:'json'})
 if(check.t!==d.t||check.live?.issued!==issued)throw Error('GPS or baseline changed during run')
 await save('inputs/'+issued,{issued,gps:d.fixes,providers:endpoints,vars,batches})
 run.ready=clock();run.warnings=warnings
 await save('run/'+issued,run)
 }
 const {issued:id,ready,baseline,main}=run
 m.recent=m.recent.filter(x=>id-x.issued<126*3600&&x.issued!==id)
 m.recent.push({issued:id,ready,baseline,main:{path:main.path,hit:main.hit,early:main.early}})
 const known=new Set(m.score.map(x=>x.issued+'-'+x.h)),added=[]
 for(const old of m.recent)for(const row of compare(old,d.fixes)){
 if(!known.has(row.issued+'-'+row.h))added.push(row)
 }
 if(added.length)await save('scores/'+id,added)
 m.score=[...m.score,...added].slice(-1500)
 m.latest=id;m.base=d.t;m.count++;m.status='Saved';m.error=null;m.tries=0
 await save('summary',m)
 }catch(e){
 m.status='Forecast paused';m.error=String(e.message).slice(0,160)
 await save('summary',m);console.error(e)
 }
}
