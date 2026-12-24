import {land,reefs} from './coast.js'
const R=Math.PI/180,H=3600,cos=y=>Math.cos(y*R),clamp=(n,a,b)=>Math.max(a,Math.min(n,b))
const add=(a,b)=>[a[0]+b[0],a[1]+b[1]],mul=(a,s)=>[a[0]*s,a[1]*s],sub=(a,b)=>[a[0]-b[0],a[1]-b[1]]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1],cross=(a,b)=>a[0]*b[1]-a[1]*b[0],mix=(a,b,t)=>add(a,mul(sub(b,a),t))
const delta=(a,b)=>[111.2*cos((a[1]+b[1])/2)*(b[0]-a[0]),111.2*(b[1]-a[1])]
export const distance=(a,b)=>Math.hypot(...delta(a,b))
export const step=([x,y],[u,v])=>[x+u/(111.2*cos(y)),y+v/111.2]
const vec=(s,a)=>[s*Math.sin(a*R),s*cos(a)]
export const horizons=[1,3,6,12,24,48,72,120]
const inside=([x,y])=>x>-12.99&&x<9.99&&y>43.01&&y<59.99
const tiles=new Map(),key=(x,y)=>x*1000+y
for(const [name,poly] of land)for(let j=0;j<poly.length;j++){
 const a=poly[j],b=poly[(j+1)%poly.length],e=[a,sub(b,a),name]
 for(let i=Math.floor(Math.min(a[0],b[0]));i<=Math.max(a[0],b[0]);i++)
 for(let k=Math.floor(Math.min(a[1],b[1]));k<=Math.max(a[1],b[1]);k++){
 const id=key(i,k);if(!tiles.has(id))tiles.set(id,[]);tiles.get(id).push(e)
 }
}
export function crossing(a,b){
 if(!inside(a)||!inside(b))return {name:'Outside coverage',point:a,f:0}
 let hit=null
 const v=sub(b,a)
 for(let i=Math.floor(Math.min(a[0],b[0]));i<=Math.max(a[0],b[0]);i++)
 for(let j=Math.floor(Math.min(a[1],b[1]));j<=Math.max(a[1],b[1]);j++)
 for(const [p,w,name] of tiles.get(key(i,j))||[]){
 const den=cross(v,w);if(!den)continue
 const d=sub(p,a),t=cross(d,w)/den,u=cross(d,v)/den
 if(t>=0&&t<=1&&u>=0&&u<=1&&(!hit||t<hit.f))hit={name,point:mix(a,b,t),f:t}
 }
 return hit
}
export function first(line,dt=1){
 for(let i=1;i<line.length;i++){
 const h=crossing(line[i-1],line[i])
 if(h)return {...h,hour:(i-1+h.f)*dt}
 }
 return null
}
export function at(l,h){
 if(h<0||h>l.length-1)return null
 const j=Math.floor(h);return mix(l[j],l[j+1]||l[j],h-j)
}
export function clipped(l,hit,h,dt=1){
 const end=Math.min(h,hit?.hour??Infinity,(l.length-1)*dt)
 const path=l.slice(0,Math.floor(end/dt)+1)
 if(hit&&hit.hour<=h)path.push(hit.point)
 else if(end%dt)path.push(at(l,end/dt))
 return path
}
export function field(samples){
 const sets=[0,1].map(j=>{
 const list=new Map()
 for(const s of samples){
 const a=s[j],h=a?.hourly;if(!h?.time?.length||![a.longitude,a.latitude].every(Number.isFinite))continue
 const p=[a.longitude,a.latitude],speed=h[j?'ocean_current_velocity':'wind_speed_10m'],angle=h[j?'ocean_current_direction':'wind_direction_10m']
 if(!speed||!angle)continue
 list.set(p.join(','),{p,start:h.time[0],v:speed.map((s,i)=>Number.isFinite(s)&&Number.isFinite(angle[i])?vec(j?s:-s,angle[i]):null)})
 }
 return [...list.values()]
 })
 return (p,t)=>{
 const both=sets.map(l=>{
 const nearest=[]
 for(const a of l){
 const h=(t-a.start)/H,i=Math.floor(h),v=a.v[i],u=a.v[i+1]
 if(!v||(!u&&h!==i))continue
 const d=distance(p,a.p)
 if(d>35)continue
 nearest.push([d,mix(v,u||v,h-i)])
 }
 nearest.sort((a,b)=>a[0]-b[0])
 if(!nearest.length)return null
 let sum=0,y=[0,0]
 for(const [d,v] of nearest.slice(0,3)){
 if(d>nearest[0][0]+10)break
 const w=1/(1+d*d);sum+=w;y=add(y,mul(v,w))
 }
 return {v:mul(y,1/sum),d:nearest[0][0]}
 })
 return both.every(Boolean)?{wind:both[0].v,flow:both[1].v,airKm:both[0].d,seaKm:both[1].d}:null
 }
}
// Joint constrained ridge fit. The wind predictor is measured in 1% units.
export function fit(fixes,get,issue){
 const training=[]
 for(let i=1;i<fixes.length;i++){
 const [t,...p]=fixes[i-1],[s,...q]=fixes[i],h=(t-s)/H
 if(h<.4||h>2.25||s<issue-48*H||t>issue)continue
 const m=get(mix(q,p,.5),(s+t)/2),v=mul(delta(q,p),1/h)
 if(!m||Math.max(m.seaKm,m.airKm)>12||Math.hypot(...v)>18)continue
 training.push({s,t,w:mul(m.wind,.01),c:m.flow,v,weight:2**((t-issue)/(24*H))})
 }
 let a=1,b=0,c=14,u=3,v=14
 for(const r of training){
 const k=r.weight
 a+=k*dot(r.w,r.w);b+=k*dot(r.w,r.c);c+=k*dot(r.c,r.c)
 u+=k*dot(r.w,r.v);v+=k*dot(r.c,r.v)
 }
 let wind=3,flow=1
 if(training.length>=6)for(let i=0;i<40;i++){
 wind=clamp((u-b*flow)/a,0,8);flow=clamp((v-b*wind)/c,.3,1.8)
 }
 const err=training.map(r=>Math.hypot(...sub(r.v,add(mul(r.w,wind),mul(r.c,flow)))))
 return {wind:wind/100,flow,n:training.length,training,rms:err.length?Math.sqrt(err.reduce((s,x)=>s+x*x,0)/err.length):null}
}
export function drift(d,get,coeff,max=120){
 const t=d.live.issued,H0=(t-d.t)/H,p=d.p.at(-1)
 const {wind,flow,turn=0}=coeff
 let q=p,trace=[p],offset=-H0,early=null
 const quality=[]
 function move(dt){
 const m=get(q,t+(offset+dt/2)*H)
 if(!m)return false
 const [x,y]=m.wind
 const w=[x*cos(turn)+y*Math.sin(turn*R),y*cos(turn)-x*Math.sin(turn*R)]
 const to=step(q,mul(add(mul(w,wind),mul(m.flow,flow)),dt))
 quality.push([offset,m.airKm,m.seaKm])
 q=to;offset+=dt;return true
 }
 while(offset< -1e-7){
 const dt=Math.min(.25,-offset),before=offset
 if(!move(dt))return null
 const h=crossing(trace.at(-1),q)
 if(h&&!early)early={...h,hour:before+dt*h.f}
 trace.push(q)
 }
 offset=0
 const path=[q]
 for(let i=0;i<max*4;i++){
 if(!move(.25))break
 path.push(q)
 }
 const hit=first(path,.25)
 return {trace,early,path,hit,quality,wind,flow,turn}
}
export function project(d,samples){
 const get=field(samples),coeff=fit(d.fixes,get,d.live.issued),main=drift(d,get,coeff)
 if(!main||main.path.length<5)throw Error('Insufficient hourly coverage near GPS')
 const fan=[]
 for(const wind of [Math.max(0,coeff.wind-.018),coeff.wind,Math.min(.10,coeff.wind+.018)])
 for(const flow of [coeff.flow*.75,coeff.flow,coeff.flow*1.25])
 for(const turn of [-20,0,20]){
 const v=drift(d,get,{wind,flow,turn})
 if(!v){fan.push(null);continue}
 const {quality,...rest}=v;fan.push(rest)
 }
 const base=d.live.paths.Blend
 const uncertainty=[]
 for(let i=0;i<main.path.length;i+=4){
 const ds=fan.filter(x=>x?.path[i]).map(x=>distance(main.path[i],x.path[i])).sort((a,b)=>a-b)
 uncertainty.push(ds.length>=14?ds[Math.floor(.9*(ds.length-1))]:null)
 }
 return {issued:d.live.issued,base:d.t,gps:d.p.at(-1),coeff,main,fan,uncertainty,baseline:{path:base,hit:first(base)},version:'1.6.0'}
}
export function compare(run,fixes){
 const a=run.baseline,b=run.main,rows=[]
 for(const h of horizons){
 const goal=run.issued+h*H
 const f=fixes.filter(([t])=>t>run.ready&&Math.abs(t-goal)<=900).sort((x,y)=>Math.abs(x[0]-goal)-Math.abs(y[0]-goal))[0]
 if(!f)continue
 const [t,...p]=f,u=(t-run.issued)/H
 const measured=(m,k)=>{
 const q=at(m.path,u*k)
 if(!q)return null
 const hit=m.early||m.hit
 return {km:distance(p,q),stop:hit?.hour<=u?distance(p,hit.point):distance(p,q)}
 }
 const old=measured(a,1),fresh=measured(b,4)
 if(!fresh)continue
 rows.push({issued:run.issued,ready:run.ready,h,t,actual:p,v15:old?.km??null,v16:fresh.km,stop15:old?.stop??null,stop16:fresh.stop})
 }
 return rows
}
// Approximate closest shoreline on a visible path, within neighbouring degree tiles.
export function proximity(line){
 let best=Infinity,name=''
 for(const p of line){
 const [x,y]=p.map(Math.floor)
 for(let i=x-1;i<=x+1;i++)for(let j=y-1;j<=y+1;j++)
 for(const [a,w,n] of tiles.get(key(i,j))||[]){
 const u=delta(p,a),v=delta(a,add(a,w)),t=clamp(-dot(u,v)/(dot(v,v)||1),0,1)
 const d=Math.hypot(...add(u,mul(v,t)))
 if(d<best){best=d;name=n}
 }}
 return {name,km:best}
}
