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
 const fresh=now()-state.t>4500&&now()-(state.probe||0)>=870
 state.method=fresh?'Fresh URL':'Standard URL'
 state.sourceTime=null
 if(fresh)state.probe=now()
 if(!fresh&&state.tag&&now()-state.fullRead<3600)headers['If-None-Match']=state.tag
 const response=await fetch('https://educationalpassages.org/wp-content/themes/bc_starter/json/combined-json.php'+(fresh?'?check='+Math.floor(now()/900):''),{headers,cache:'no-store',signal:AbortSignal.timeout(12500)})
 state.sourceAge=response.headers.get('age')
 state.http=response.status
 if(response.status===304&&headers['If-None-Match'])return {t:state.t}
 if(!response.ok)throw Error('HTTP '+response.status)
 const d=await response.json()
 const i=d.marker.findIndex(m=>String(m['@attributes'].label)==='262460481'),m=d.marker[i]['@attributes']
 const p=d.line[i].point.map(e=>[+e['@attributes'].lng,+e['@attributes'].lat])
 const [,mo,day,yr,hms]=m.html.match(/EndTime=(\d+)\/(\d+)\/(\d{4}) (\d\d:\d\d:\d\d)/)
 const t=Date.parse(yr+'-'+mo.padStart(2,'0')+'-'+day.padStart(2,'0')+'T'+hms+'Z')/1000
 state.sourceTime=t
 if(!t||t>now()+300||p.length<2||p.at(-1)[0]!==+m.lng||p.at(-1)[1]!==+m.lat||p.some(([x,y])=>!(Math.abs(x)<=180&&Math.abs(y)<=90)))throw Error('Unexpected track')
 return {p,t,tag:fresh?null:response.headers.get('etag'),fullRead:now(),active:String(m.active)==='1'}
}
const H=3600,R=Math.PI/180,bins=[1,3,6,12,24],mean=a=>a.reduce((s,n)=>s+n,0)/a.length
const len=a=>Math.hypot(...a),mul=(a,k)=>a.map(x=>x*k),add=(a,b)=>a.map((x,i)=>x+b[i]),sub=(a,b)=>add(a,mul(b,-1))
const diff=([x,y],[u,v])=>[(u-x)*111.2*Math.cos(y*R),(v-y)*111.2]
const step=([x,y],[u,v])=>[x+u/(111.2*Math.cos(y*R)),y+v/111.2]
const vec=(s,a)=>[s*Math.sin(a*R),s*Math.cos(a*R)]
const angle=(a,b)=>Math.abs(Math.atan2(a[0]*b[1]-a[1]*b[0],a[0]*b[0]+a[1]*b[1])/R)
function at(l,h){
 const i=Math.min(l.length-2,Math.max(0,Math.floor(h))),f=Math.max(0,Math.min(1,h-i))
 return add(mul(l[i],1-f),mul(l[i+1],f))
}
function recover(d){
 const found=[]
 let i=d.p.length-1
 for(let j=1;j<d.fixes.length;j++){
 const [end,x,y]=d.fixes[j-1],[start,u,v]=d.fixes[j]
 if(i<0||len(diff([x,y],d.p[i]))>.01)break
 let k=i-1
 while(k>=0&&len(diff([u,v],d.p[k]))>.01)k--
 if(k<0)break
 for(let a=k+1;a<i;a++)found.push([Math.round(start+(end-start)*(a-k)/(i-k)),...d.p[a]])
 i=k
 }
 d.inferred=found
}
function measure(d,archive){
 d.skill??={};d.replay??=[]
 for(const r of archive){
 const j=d.fixes.findIndex(f=>f[0]<=r.base)
 if(j<1)continue
 const outcomes=d.fixes.slice(0,j).reverse()
 function record(key,origin,models,target,lead){
 const [t,...p]=target,h=(t-origin)/H
 const group=d.skill[key]??={}
 for(const [name,line] of Object.entries(models)){
 const a=group[name]??=[]
 if(a.some(x=>x[0]===r.issued)||h>line.length-1)continue
 const q=at(line,h),u=diff(line[0],p),v=diff(line[0],q)
 a.unshift([r.issued,len(diff(q,p)),Math.min(len(u),len(v))>.15?angle(u,v):null,Math.abs(len(u)-len(v))/h/1.852,t,(r.issued-r.base)/60])
 a.sort((a,b)=>b[0]-a[0]);a.splice(50)
 if(name==='Blend'&&key.startsWith('live')){
 d.replay.unshift({issued:r.issued,base:r.base,t,lead,path:[...line.slice(0,Math.ceil(h)),q],miss:a.find(x=>x[0]===r.issued)?.[1]})
 d.replay.splice(24)
 }
 }
 }
 for(const n of bins){
 const match=o=>outcomes.find(f=>f[0]>r.issued&&Math.abs((f[0]-o)/H-n)<=Math.min(.5*n,.75))
 const a=match(r.issued),b=match(r.base)
 if(a)record('live'+n,r.issued,r.paths,a,n)
 if(b)record('fix'+n,r.base,r.direct,b,n)
 }
 const closest=outcomes.find(f=>Math.abs(f[0]-r.issued)<=900&&f[0]>r.base)
 if(closest)record('estimate',r.base,{Reconstruction:r.direct.Blend},closest,0)
 }
}
function weights(d,n,keys){
 const raw=keys.map(k=>{
 const a=d.skill?.['live'+n]?.[k]||[],trust=Math.min(1,a.length/10)
 const err=a.reduce((s,x,i)=>s+x[1]*.9**i,0)/Math.max(.001,a.reduce((s,x,i)=>s+.9**i,0))
 const prior={Course:1/(1+n/3),Wind:.6,Flow:.6,Combined:1,Half:1,Adaptive:1.4,Learned:.8}[k]
 return prior*(1-trust)+trust/(.3+err/n)
 })
 return Object.fromEntries(keys.map((k,i)=>[k,raw[i]/(mean(raw)*raw.length)]))
}
async function forecast(d){
 const p=d.p.at(-1),[x,y]=p,q='?latitude='+y+'&longitude='+x+'&cell_selection=sea&timeformat=unixtime&past_days=1&forecast_days=5&hourly='
 const A=['wind_speed_10m','wind_direction_10m','wind_gusts_10m'],B=['ocean_current_velocity','ocean_current_direction','wave_height','wave_direction','sea_level_height_msl']
 const [{hourly:a},{hourly:b}]=await Promise.all([get('https://api.open-meteo.com/v1/forecast'+q+A.join(',')),get('https://marine-api.open-meteo.com/v1/marine'+q+B.join(','))])
 const issued=now(),age=(issued-d.t)/H,base=d.t
 function weather(t){
 const h=Math.floor(t/H)*H,i=a.time.indexOf(h),j=b.time.indexOf(h)
 const row=[...A.map(k=>a[k][i]),...B.map(k=>b[k][j])]
 if(!row.slice(0,5).every(Number.isFinite))throw Error('Weather data incomplete')
 return row
 }
 const prior=d.fixes[1],dt=prior?(base-prior[0])/H:Infinity
 const obs=dt>=.15&&dt<=6?mul(diff(prior.slice(1),p),1/dt):null
 const wind=r=>vec(-r[0],r[1]),flow=r=>vec(r[3],r[4])
 const samples=[]
 for(let i=1;i<d.fixes.length;i++){
 const [t,...to]=d.fixes[i-1],[s,...from]=d.fixes[i],hours=(t-s)/H
 if(hours<.25||hours>3||issued-s>23*H)continue
 const r=weather((s+t)/2),w=wind(r),v=sub(mul(diff(from,to),1/hours),mul(flow(r),.5))
 if(len(w)>10)samples.push((w[0]*v[0]+w[1]*v[1])/len(w)**2)
 }
 const factor=samples.length<4?.04:Math.min(.08,Math.max(.005,mean(samples.sort((a,b)=>a-b).slice(1,-1))))
 const first=weather(base),env=r=>add(mul(wind(r),.04),flow(r))
 let correction=obs?sub(obs,env(first)):[0,0]
 correction=mul(correction,Math.min(1,5/Math.max(.01,len(correction))))
 const keys=['Wind','Flow','Combined','Half','Learned',...(obs?['Adaptive','Course']:[])]
 const wt=Object.fromEntries(bins.map(n=>[n,weights(d,n,keys)]))
 function run(start,t,N,scenario=false){
 const variants=[]
 if(scenario)for(const w of [.02,.04,.06])for(const f of [0,.5,1])for(const r of [-20,0,20])variants.push([w,f,r])
 const paths=Object.fromEntries([...keys,'Blend'].map(k=>[k,[start]])),fan=variants.map(()=>[start])
 let decay=Math.exp(-(t-base)/H/3),last=flow(first)
 for(let i=0;i<N;i++){
 const r=weather(t+i*H),w=wind(r),c=flow(r)
 if(angle(last,c)>75)decay*=.35
 last=c
 const v={Wind:mul(w,.04),Flow:c,Combined:env(r),Half:add(mul(w,.04),mul(c,.5)),Learned:add(mul(w,factor),mul(c,.5)),Adaptive:add(env(r),mul(correction,.85*decay)),Course:obs}
 decay*=Math.exp(-1/3)
 const weightsNow=wt[bins.find(n=>n>i)||24]
 v.Blend=keys.reduce((s,k)=>add(s,mul(v[k],weightsNow[k])),[0,0])
 for(const [k,l] of Object.entries(paths))l.push(step(l.at(-1),v[k]))
 variants.forEach(([a,b,o],j)=>fan[j].push(step(fan[j].at(-1),add(vec(-r[0]*a,r[1]+o),mul(c,b)))))
 }
 return {paths,fan}
 }
 const direct=run(p,base,Math.max(25,Math.ceil(age))).paths
 const start=at(direct.Blend,age),{paths,fan}=run(start,issued,48,true)
 return {schema:15,engine:"1.4",gps:p,inputs:{weather:a,marine:b},base,issued,direct,paths,fan,wt,factor,samples:samples.length,rows:Array.from({length:49},(_,i)=>weather(issued+i*H)),angle:obs?angle(obs,env(first)):null}
}
export default async ()=>{
 const store=getStore({name:'adventurer',consistency:'strong'})
 let d=await store.get('latest',{type:'json'})
 if(!d)d={...JSON.parse(await readFile('public/seed.json','utf8')),runs:[],wx:0}
 const start=now()
 d.attempt=start;d.next=(Math.floor(start/300)+1)*300;d.http=null;d.sourceTime=null;d.sourceAge=null
 if(!d.version14){
 await store.setJSON('before14',d)
 d.version14=true;d.wx=0;d.lags=d.received?[[d.t,d.received]]:[]
 }
 try{
 const g=await gps(d);d.sourceTime=g.t
 if(g.t<d.t)throw Error('Older source')
 if(g.t>d.t){
 d.received=now();d.lags.unshift([g.t,d.received]);d.lags.splice(100)
 d.fixes.unshift([g.t,...g.p.at(-1)]);d.fixes.splice(100);d.wx=0
 d.weather='Recalculating'
 await store.setJSON('fixes/'+g.t,{fix:d.fixes[0],received:d.received}).catch(console.error)
 }
 Object.assign(d,g);d.checked=now();d.gps='GPS checked'
 }catch(e){console.error(e);d.gps='Feed unavailable · saved fix'}
 recover(d)
 const log={attempt:start,checked:d.checked,gps:d.gps,http:d.http,method:d.method,source:d.sourceTime,saved:d.t,received:d.received,age:d.sourceAge,weather:d.weather}
 const day='log15/'+Math.floor(start/86400)
 const record=async()=>{const list=await store.get(day,{type:'json'})||{}
 list[start]={...log,weather:d.weather,issued:d.live?.issued}
 await store.setJSON(day,list)}
 await record().catch(console.error)
 await store.setJSON('latest',d)
 if(now()<d.wx)return
 try{
 const archive=await store.get('pending14',{type:'json'})||[]
 measure(d,archive)
 if(!d.active||now()-d.t>=86400||now()<d.t)throw Error('GPS stale')
 const f=await forecast(d)
 const {base,issued,direct,paths}=f
 await store.setJSON('runs14/'+issued,f)
 await store.setJSON('pending14',[{base,issued,direct,paths},...archive.filter(r=>issued-r.issued<27*H)])
 d.previous=d.live?.paths.Blend||null;d.live=f;d.weather='Forecast saved';d.wx=(Math.floor(now()/300)+12)*300
 }catch(e){console.error(e);d.weather='Forecast paused';d.wx=now()+590}
 await store.setJSON('latest',d)
 await record().catch(console.error)
}
