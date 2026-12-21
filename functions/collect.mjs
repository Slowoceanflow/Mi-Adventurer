import {getStore} from '@netlify/blobs'
import {readFile} from 'node:fs/promises'
export const config={schedule:'*/5 * * * *'}
const now=()=>Math.floor(Date.now()/1000)
async function get(url,timeout=8500){
 const r=await fetch(url,{signal:AbortSignal.timeout(timeout)})
 if(!r.ok)throw Error('HTTP '+r.status)
 return r.json()
}
async function gps(state){
 const headers={'Cache-Control':'no-cache'}
 if(state.tag&&now()-state.fullRead<3600)headers['If-None-Match']=state.tag
 const response=await fetch('https://educationalpassages.org/wp-content/themes/bc_starter/json/combined-json.php',{headers,signal:AbortSignal.timeout(12500)})
 state.sourceAge=response.headers.get('age')
 state.http=response.status
 if(response.status===304&&headers['If-None-Match'])return {t:state.t}
 if(!response.ok)throw Error('HTTP '+response.status)
 const d=await response.json()
 const i=d.marker.findIndex(m=>String(m['@attributes'].label)==='262460481'),m=d.marker[i]['@attributes']
 const p=d.line[i].point.map(e=>[+e['@attributes'].lng,+e['@attributes'].lat])
 const [,mo,day,yr,hms]=m.html.match(/EndTime=(\d+)\/(\d+)\/(\d{4}) (\d\d:\d\d:\d\d)/)
 const t=Date.parse(yr+'-'+mo.padStart(2,'0')+'-'+day.padStart(2,'0')+'T'+hms+'Z')/1000
 if(!t||t>now()+300||p.length<2||p.at(-1)[0]!==+m.lng||p.at(-1)[1]!==+m.lat||p.some(([x,y])=>!(Math.abs(x)<=180&&Math.abs(y)<=90)))throw Error('Unexpected track')
 return {p,t,tag:response.headers.get('etag'),fullRead:now(),active:String(m.active)==='1'}
}
function score(d,g){
 const f=d.runs.find(r=>r.issued<g.t)
 if(!f)return
 const h=(g.t-f.t)/3600,i=Math.min(47,Math.floor(h)),[x,y]=g.p.at(-1)
 if(h<=0||h>48)return
 for(const [k,l] of Object.entries(f.paths)){
 const [u,v]=l[i].map((a,j)=>a+(l[i+1][j]-a)*(h-i))
 const e=111.2*Math.hypot((x-u)*Math.cos(y*Math.PI/180),y-v)
 const [n,m]=d.stats[k]||[0,0]
 d.stats[k]=[n+1,(n*m+e)/(n+1)]
 }
}
async function forecast(d){
 const [x,y]=d.p.at(-1),q='?latitude='+y+'&longitude='+x+'&cell_selection=sea&timeformat=unixtime&past_days=1&forecast_days=5&hourly='
 const A=['wind_speed_10m','wind_direction_10m','wind_gusts_10m'],B=['ocean_current_velocity','ocean_current_direction','wave_height','wave_direction','sea_level_height_msl']
 const [{hourly:a},{hourly:b}]=await Promise.all([get('https://api.open-meteo.com/v1/forecast'+q+A.join(',')),get('https://marine-api.open-meteo.com/v1/marine'+q+B.join(','))])
 const rows=Array.from({length:49},(_,h)=>{
 const t=Math.floor(d.t/3600+h)*3600,i=a.time.indexOf(t),j=b.time.indexOf(t)
 const r=[...A.map(k=>a[k][i]),...B.map(k=>b[k][j])]
 if(!r.slice(0,5).every(Number.isFinite))throw Error('Missing hourly values')
 return r
 })
 const paths={},R=Math.PI/180
 let best='4/1/0',error=Infinity
 for(const k of [2,4,6])for(const c of [0,.5,1])for(const angle of [-20,0,20]){
 const key=[k,c,angle].join('/'),l=paths[key]=[[x,y]]
 for(const [w,r,g,v,f] of rows.slice(0,48)){
 const [u,z]=l.at(-1),step=fn=>((v*c*fn(f*R)-w*k/100*fn((r+angle)*R))/111.2)
 l.push([u+step(Math.sin)/Math.cos(y*R),z+step(Math.cos)])
 }
 const [n,e]=d.stats[key]||[0,0]
 if(n>=5&&e<error){best=key;error=e}
 }
 if(d.fixes[1]){
 const [t,u,v]=d.fixes[1],dt=(d.t-t)/3600
 if(dt>0&&dt<=12)paths.Course=rows.map((_,h)=>[x+(x-u)*h/dt,y+(y-v)*h/dt])
 }
 return {...predict(d,rows),issued:now(),t:d.t,paths,rows,best,stats:d.stats}
}
export default async ()=>{
 const store=getStore({name:'adventurer',consistency:'strong'})
 let d=await store.get('latest',{type:'json'})
 if(!d){
 const seed=JSON.parse(await readFile('public/seed.json','utf8'))
 d={...seed,next:0,wx:0,stats:{},fixes:[[seed.t,...seed.p.at(-1)]],runs:[]}
 }
 const start=now();d.sourceAge=null;d.http=null
 {
 try{
 const g=await gps(d);d.sourceTime=g.t
 if(g.t<d.t)throw Error('Older feed')
 if(g.t>d.t){
 d.pending=await store.get('history13',{type:'json'})||[]
 evaluate(d,g);delete d.pending;score(d,g);d.received=now();d.weather='Refreshing weather';d.fixes.unshift([g.t,...g.p.at(-1)]);d.fixes.length=Math.min(100,d.fixes.length);d.wx=0
 await store.setJSON('fixes/'+g.t,{fix:d.fixes[0],stats:d.stats})
 }
 Object.assign(d,g)
 d.checked=now();d.gps='GPS checked'
 }catch(e){console.error(e);delete d.pending;d.gps='Saved track • '+(e.message==='Older feed'?'older source fix':e.name==='TimeoutError'?'timeout':d.http>=400?'HTTP '+d.http:'check failed')}
 d.next=(Math.floor(start/300)+1)*300
 await store.setJSON('latest',d)
 console.log(JSON.stringify({start,status:d.gps,http:d.http,age:d.sourceAge,source:d.sourceTime,saved:d.t}))
 }
 if(!d.runs[0]?.models&&!d.v13){d.wx=0;d.v13=true}
 if(now()>=d.wx){
 try{
 if(!d.active||now()-d.t>=86400||now()<d.t)throw Error('Stale or inactive GPS')
 d.pending=await store.get('history13',{type:'json'})||[]
 const f=await forecast(d)
 await store.setJSON('runs/'+f.issued,f)
 d.pending=[{issued:f.issued,t:f.t,models:f.models},...(d.pending||[]).filter(r=>f.issued-r.issued<90000)]
 d.runs=[f,...d.runs].slice(0,2);d.weather='Forecast saved';d.wx=(Math.floor(now()/300)+12)*300
 }catch(e){console.error(e);d.weather='Forecast paused • check GPS age or weather availability';d.wx=now()+590}
 }else return
 if(d.pending)await store.setJSON('history13',d.pending)
 delete d.pending
 await store.setJSON('latest',d)
 console.log(d.gps,d.weather,d.t)
}
const rad=Math.PI/180,leads=[1,3,6,12,24]
const delta=(p,q)=>[(q[0]-p[0])*111.2*Math.cos(rad*p[1]),(q[1]-p[1])*111.2]
const mag=v=>Math.hypot(...v)
const scale=(v,n)=>v.map(x=>x*n)
const add=(a,b)=>a.map((x,i)=>x+b[i])
const vec=(s,a)=>[s*Math.sin(a*rad),s*Math.cos(a*rad)]
const gap=(a,b)=>Math.acos(Math.min(1,Math.max(-1,(a[0]*b[0]+a[1]*b[1])/(mag(a)*mag(b)))))/rad
function evaluate(d,g){
 d.scores??={}
 const target=g.p.at(-1)
 for(const r of d.pending||[]){
 const lead=(g.t-r.issued)/3600,h=(g.t-r.t)/3600
 if(lead<=0||h>48)continue
 const bucket=leads.find(n=>Math.abs(lead-n)<=Math.min(.75,n*.5))
 if(!bucket)continue
 const group=d.scores[bucket]??={}
 for(const [name,path] of Object.entries(r.models)){
 const at=u=>{const i=Math.min(47,Math.floor(u));return add(scale(path[i],1-u+i),scale(path[i+1],u-i))}
 const origin=at((r.issued-r.t)/3600),pred=at(h),v=delta(origin,pred),w=delta(origin,target)
 const a=group[name]??=[]
 if(a.some(x=>x[0]===r.issued))continue
 a.unshift([r.issued,mag(delta(pred,target)),Math.min(mag(v),mag(w))>.1?gap(v,w):null,Math.abs(mag(v)-mag(w))/lead/1.852])
 a.splice(40)
 }
 }
}
function predict(d,rows){
 const p=d.p.at(-1),prev=d.fixes[1],dt=prev?(d.t-prev[0])/3600:Infinity
 const obs=dt>0&&dt<=6?scale(delta(prev.slice(1),p),1/dt):null
 const wind=r=>vec(-.04*r[0],r[1]),flow=r=>vec(r[3],r[4]),env=r=>add(wind(r),flow(r))
 const old=d.runs.find(r=>r.models&&r.t===prev?.[0]&&r.issued<d.t)
 let correction=[0,0]
 if(obs){
 const mean=old?old.rows.slice(0,Math.ceil(dt)).reduce((a,r,i)=>add(a,scale(env(r),Math.min(1,dt-i)/dt)),[0,0]):env(rows[0])
 correction=add(obs,scale(mean,-1))
 correction=scale(correction,Math.min(1,5/Math.max(.001,mag(correction))))
 }
 const keys=obs?['Observed','Wind','Current','Combined','Adaptive']:['Wind','Current','Combined']
 const models=Object.fromEntries([...keys,'Blend'].map(k=>[k,[p]])),weights={}
 for(const n of leads){
 const errors=d.scores?.[n]||{},raw={}
 for(const k of keys){
 const a=errors[k]||[],avg=a.reduce((s,x,i)=>s+x[1]*.9**i,0)/Math.max(.001,a.reduce((s,x,i)=>s+.9**i,0))
 const prior=({Observed:1/(1+n/3),Wind:.6,Current:.6,Combined:1,Adaptive:1.4})[k]
 const trust=Math.min(1,a.length/10)
 raw[k]=prior*(1-trust)+trust/(.3+avg/n)
 }
 const sum=Object.values(raw).reduce((x,y)=>x+y)
 weights[n]=Object.fromEntries(keys.map(k=>[k,raw[k]/sum]))
 }
 let decay=1
 for(let i=0;i<48;i++){
 const r=rows[i],w=wind(r),c=flow(r),e=env(r)
 if(i&&gap(c,flow(rows[i-1]))>75)decay*=.35
 const vs={Wind:w,Current:c,Combined:e,Observed:obs,Adaptive:add(e,scale(correction,decay*.85))}
 decay*=Math.exp(-1/3)
 const wt=weights[leads.find(n=>n>=i+1)||24]
 vs.Blend=keys.reduce((v,k)=>add(v,scale(vs[k],wt[k])),[0,0])
 for(const [k,l] of Object.entries(models)){
 const [x,y]=l.at(-1),[u,v]=vs[k]
 l.push([x+u/(111.2*Math.cos(y*rad)),y+v/111.2])
 }
 }
 return {models,weights,angle:obs&&mag(obs)>.1&&mag(env(rows[0]))>.1?gap(obs,env(rows[0])):null}
}