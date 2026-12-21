import {getStore} from '@netlify/blobs'
import {readFile} from 'node:fs/promises'
export const config={schedule:'*/5 * * * *'}
const now=()=>Math.floor(Date.now()/1000)
async function get(url,timeout=8500){
 const r=await fetch(url,{signal:AbortSignal.timeout(timeout)})
 if(!r.ok)throw Error('HTTP '+r.status)
 return r.json()
}
async function gps(){
 const d=await get('https://educationalpassages.org/wp-content/themes/bc_starter/json/combined-json.php',12500)
 const i=d.marker.findIndex(m=>String(m['@attributes'].label)==='262460481'),m=d.marker[i]['@attributes']
 const p=d.line[i].point.map(e=>[+e['@attributes'].lng,+e['@attributes'].lat])
 const [,mo,day,yr,hms]=m.html.match(/EndTime=(\d+)\/(\d+)\/(\d{4}) (\d\d:\d\d:\d\d)/)
 const t=Date.parse(yr+'-'+mo.padStart(2,'0')+'-'+day.padStart(2,'0')+'T'+hms+'Z')/1000
 if(!t||t>now()+300||p.length<2||p.at(-1)[0]!==+m.lng||p.at(-1)[1]!==+m.lat||p.some(([x,y])=>!(Math.abs(x)<=180&&Math.abs(y)<=90)))throw Error('Unexpected track')
 return {p,t,active:String(m.active)==='1'}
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
 return {issued:now(),t:d.t,paths,rows,best,stats:d.stats}
}
export default async ()=>{
 const store=getStore({name:'adventurer',consistency:'strong'})
 const due=await store.get('due',{type:'json'})
 if(due>now())return
 let d=await store.get('latest',{type:'json'})
 if(!d){
 const seed=JSON.parse(await readFile('public/seed.json','utf8'))
 d={...seed,next:0,wx:0,stats:{},fixes:[[seed.t,...seed.p.at(-1)]],runs:[]}
 }
 if(now()>=d.next){
 try{
 const g=await gps()
 if(g.t<d.t)throw Error('Older feed')
 if(g.t>d.t){
 score(d,g);d.fixes.unshift([g.t,...g.p.at(-1)]);d.fixes.length=Math.min(100,d.fixes.length);d.wx=0
 await store.setJSON('fixes/'+g.t,{fix:d.fixes[0],stats:d.stats})
 }
 Object.assign(d,g)
 d.gps='GPS checked '+new Date().toISOString().slice(11,16)+' UTC'
 }catch(e){console.error(e);d.gps='GPS unavailable • saved track'}
 d.next=(Math.floor(now()/300)+7)*300
 }
 if(now()>=d.wx){
 try{
 if(!d.active||now()-d.t>=86400||now()<d.t)throw Error('Stale or inactive GPS')
 const f=await forecast(d)
 await store.setJSON('runs/'+f.issued,f)
 d.runs=[f,...d.runs].slice(0,2);d.weather='Forecast saved';d.wx=(Math.floor(now()/300)+12)*300
 }catch(e){console.error(e);d.weather='Forecast paused • check GPS age or weather availability';d.wx=now()+590}
 }
 await store.setJSON('latest',d)
 await store.setJSON('due',Math.min(d.next,d.wx))
 console.log(d.gps,d.weather,d.t)
}
