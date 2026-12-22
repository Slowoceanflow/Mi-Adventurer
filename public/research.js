const H=3600,rad=Math.PI/180,iso=t=>t?new Date(1000*t).toISOString():'',num=Number.isFinite
const vec=([x,y],[a,b])=>[(a-x)*111.2*Math.cos(y*rad),(b-y)*111.2],mag=v=>Math.hypot(...v),bearing=([x,y])=>(360+Math.atan2(x,y)/rad)%360,delta=(a,b)=>(a-b+540)%360-180
const id='262460481',leads=[1,3,6,12,24,48]
function coast(p){
 let best=Infinity,res={}
 for(const [a,b,n] of edges){
 const [x,y]=vec(p,a),[u,v]=vec(a,b),k=Math.min(1,Math.max(0,-(x*u+y*v)/(u*u+v*v||1))),q=[x+k*u,y+k*v],d=mag(q)
 if(d<best){best=d;res={nearest_outline:n,outline_km:d,outline_bearing_deg:bearing(q),coast_axis_deg:bearing([u,v])%180}}
 }
 return res
}
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1]],mix=(a,b,t)=>a.map((x,i)=>x+(b[i]-x)*t),cross=(a,b)=>a[0]*b[1]-a[1]*b[0]
function hit(l){
 for(let i=1;i<l.length;i++){
 const a=l[i-1],b=l[i],v=sub(b,a),x=Math.min(a[0],b[0]),y=Math.min(a[1],b[1]),u=Math.max(a[0],b[0]),z=Math.max(a[1],b[1])
 let best=2,name
 for(const [c,d,n] of edges){
 if((c[0]<x&&d[0]<x)||(c[0]>u&&d[0]>u)||(c[1]<y&&d[1]<y)||(c[1]>z&&d[1]>z))continue
 const w=sub(d,c),den=cross(v,w)
 if(!den)continue
 const r=sub(c,a),q=cross(r,v)/den,t=cross(r,w)/den
 if(q>=0&&q<=1&&t>=0&&t<=1&&t<best){best=t;name=n}
 }
 if(name)return {name,h:i-1+best,line:[...l.slice(0,i),mix(a,b,best)]}
 }return {line:l}
}
function conditions(e,j=0){
 if(!e)return {}
 const t=e.at+(e.kind==='route'?[0,1,3,6,12,24,48][j]*H:0)
 const row={kind:e.kind,link:e.id,valid_utc:iso(t),requested_lon:e.points[j][0],requested_lat:e.points[j][1],retrieved_utc:iso(e.completed)}
 for(const [i,r] of e.results.entries()){
 const a=Array.isArray(r.data)?r.data[j]:r.data
 if(i===2){const z=a?.results?.[0]?.elevation;if(num(z)&&z<0)row.depth_m=-z;continue}
 const h=a?.hourly,k=h?.time?.indexOf(Math.floor(t/H)*H)
 if(!(k>=0))continue
 const s=i?'marine':'air'
 row[s+'_cell_lon']=a.longitude;row[s+'_cell_lat']=a.latitude;row.hour_utc=iso(h.time[k])
 for(const [key,l] of Object.entries(h))if(key!=='time')row[key]=l[k]
 const change=(key,n)=>num(h[key]?.[k])&&num(h[key][k-n])?h[key][k]-h[key][k-n]:null
 if(!i){
 row.pressure_change_3h_hpa=change('pressure_msl',3)
 for(const n of [1,3])row['wind_change_'+n+'h_kmh']=change('wind_speed_10m',n)
 }else{
 const z=h.sea_level_height_msl||[],v=change('sea_level_height_msl',1)
 row.level_change_m=v;row.level_phase=v==null?'':v>0?'rising':v<0?'falling':'steady'
 const events=[]
 for(let m=1;m<z.length-1;m++)if([z[m-1],z[m],z[m+1]].every(num)){
 const high=z[m]>z[m-1]&&z[m]>=z[m+1],low=z[m]<z[m-1]&&z[m]<=z[m+1]
 if(high||low)events.push({t:h.time[m],z:z[m],type:high?'high':'low'})
 }
 for(const type of ['high','low']){
 const l=events.filter(x=>x.type===type),prev=l.findLast(x=>x.t<=t)
 row['prev_'+type+'_utc']=iso(prev?.t);row['next_'+type+'_utc']=iso(l.find(x=>x.t>t)?.t)
 if(prev)row['hours_since_'+type]=(t-prev.t)/H
 }
 const before=events.findLast(x=>x.t<=t),after=events.find(x=>x.t>t)
 if(before&&after)row.level_range_m=Math.abs(after.z-before.z)
 }
 }
 for(const [prefix,v,a,sign] of [['wind',row.wind_speed_10m,row.wind_direction_10m,-1],['current',row.ocean_current_velocity,row.ocean_current_direction,1]]){
 if(num(v))row[prefix+'_kn']=v/1.852
 if(num(v)&&num(a)){row[prefix+'_east_kmh']=sign*v*Math.sin(rad*a);row[prefix+'_north_kmh']=sign*v*Math.cos(rad*a)}
 }
 return row
}
function analyse(raw){
 const group=p=>Object.keys(raw).sort().filter(k=>k.startsWith(p+'/')).map(k=>raw[k])
 const start=raw.start15||{},fix={},env={},obs=[],validation=[],landing=[],tracks=[],samples=group('env15').sort((a,b)=>a.completed-b.completed)
 for(const [a,x,y] of start.fixes||[])fix[a]={a,x,y}
 for(const {fix:[a,x,y],received} of group('fixes'))fix[a]={a,x,y,received}
 for(const f of group('obs15'))fix[f.a]={...f,received:f.received??fix[f.a]?.received}
 const all=[]
 for(const e of samples)for(let i=0;i<e.points.length;i++){
 const r=conditions(e,i);all.push(r)
 if(e.kind==='fix'){
 const v=env[e.at]??={}
 for(const [k,x] of Object.entries(r))if(x!=null)v[k]=x
 }}
 const list=Object.values(fix).sort((a,b)=>a.a-b.a)
 let total=0
 for(const {a,x,y,received} of list){
 const p=[x,y],prev=obs.at(-1),geo=coast(p),r={object_id:id,gps_utc:iso(a),received_utc:iso(received),lag_min:received?(received-a)/60:null,longitude:x,latitude:y,...geo,...env[a]}
 if(prev){
 const h=(a-list[obs.length-1].a)/H,w=vec([prev.longitude,prev.latitude],p),d=mag(w)
 total+=d;r.interval_h=h;r.step_km=d;r.speed_kn=d/h/1.852;r.bearing_deg=d>.01?bearing(w):null
 r.motion_flag=h>1.5?'gap':d<.01?'stationary':r.speed_kn>12?'check speed':'ok'
 if(num(prev.speed_kn))r.speed_change_kn_per_h=(r.speed_kn-prev.speed_kn)/((h+prev.interval_h)/2)
 if(num(prev.bearing_deg)&&num(r.bearing_deg))r.turn_deg=delta(r.bearing_deg,prev.bearing_deg)
 if(prev.nearest_outline===r.nearest_outline)r.approach_kmh=(prev.outline_km-r.outline_km)/h
 }
 r.total_km=total;r.net_km=mag(vec([list[0].x,list[0].y],p))
 r.core_complete=[r.wind_kn,r.current_kn,r.wave_height,r.sea_level_height_msl].every(num)
 obs.push(r)
 }
 const runs=group('runs14')
 for(const f of runs){
 const issued=iso(f.issued)
 for(const [model,l] of [...Object.entries(f.paths),...f.fan.map((l,i)=>['scenario_'+i,l])]){
 const contact=hit(l)
 landing.push({issued,model,island:contact.name,hours:contact.h,contact_utc:iso(f.issued+contact.h*H),lon:contact.name?contact.line.at(-1)[0]:null,lat:contact.name?contact.line.at(-1)[1]:null})
 tracks.push({type:'Feature',properties:{issued,model},geometry:{type:'LineString',coordinates:l}})
 }
 for(const n of leads){
 const target=f.issued+n*H
 const actual=list.filter(o=>o.a>f.issued&&Math.abs(o.a-target)<=900&&o.a<=f.issued+48*H).sort((a,b)=>Math.abs(a.a-target)-Math.abs(b.a-target))[0]
 if(!actual)continue
 const h=(actual.a-f.issued)/H,j=Math.floor(h),p=[actual.x,actual.y]
 for(const [model,l] of Object.entries(f.paths)){
 const q=mix(l[j],l[j+1]||l[j],h-j),v=vec(l[0],q),w=vec(l[0],p),err=vec(p,q),d=mag(v)
 const miss=mag(err)
 validation.push({issued,base:iso(f.base),lead_h:n,actual_h:h,model,gps_utc:iso(actual.a),forecast_lon:q[0],forecast_lat:q[1],actual_lon:p[0],actual_lat:p[1],miss_km:miss,along_km:d?(err[0]*v[0]+err[1]*v[1])/d:null,right_km:d?cross(err,v)/d:null,bearing_error_deg:Math.min(d,mag(w))>.01?delta(bearing(v),bearing(w)):null,speed_error_kn:(d-mag(w))/h/1.852})
 if(model==='Blend'){const r=obs[list.indexOf(actual)],key='error_'+n+'h_km',offset=Math.abs(h-n)
 if(r[key]==null||offset<r[key+'_offset_h']){r[key]=miss;r[key+'_offset_h']=offset;r[key+'_issued']=issued}}
 }
 }}
 const learning=runs.flatMap(f=>Object.entries(f.wt||{}).map(([lead,weights])=>({issued:iso(f.issued),lead_h:lead,wind_factor:f.factor,intervals:f.samples,...weights})))
 const events=obs.filter(r=>Math.abs(r.turn_deg)>=75||r.motion_flag&&r.motion_flag!=='ok'||r.outline_km<2).map(r=>({gps_utc:r.gps_utc,turn_deg:r.turn_deg,near_coast:r.outline_km<2,flag:r.motion_flag}))
 const logs=group('log15').flatMap(x=>Object.values(x)),track=group('track15').at(-1)?.p||start.p
 if(track?.length>1)tracks.unshift({type:'Feature',properties:{model:'GPS voyage'},geometry:{type:'LineString',coordinates:track}})
 return {obs,validation,landing,logs,all,runs,tracks,learning,events}
}
function csv(rows){
 const keys=[...new Set(rows.flatMap(Object.keys))]
 const cell=x=>'"'+String(x??'').replaceAll('"','""')+'"'
 return [keys,...rows.map(r=>keys.map(k=>r[k]))].map(l=>l.map(cell).join(',')).join('\r\n')
}
function zip(files){
 const encoder=new TextEncoder(),u16=x=>[x&255,x>>8&255],u32=x=>[...u16(x),...u16(x>>>16)]
 const bytes=a=>Uint8Array.from(a),parts=[],index=[]
 let pos=0
 for(const [name,value] of Object.entries(files)){
 const n=encoder.encode(name),v=encoder.encode(value)
 let crc=-1
 for(const b of v){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 const common=[20,0,0,0,0,0,0,0,33,0,...u32(~crc),...u32(v.length),...u32(v.length),...u16(n.length),0,0]
 const head=bytes([80,75,3,4,...common,...n])
 index.push(bytes([80,75,1,2,20,0,...common,...Array(10).fill(0),...u32(pos),...n]))
 parts.push(head,v);pos+=head.length+v.length
 }
 const count=u16(index.length)
 return new Blob([...parts,...index,bytes([80,75,5,6,0,0,0,0,...count,...count,...u32(index.reduce((s,x)=>s+x.length,0)),...u32(pos),0,0])],{type:'application/zip'})
}
function filesFor(raw,data,guide){
 const {obs,validation,landing,logs,all,runs,tracks,learning,events}=data
 return {'learning.csv':csv(learning),'events.csv':csv(events),'observations.csv':csv(obs),'environment.csv':csv(all),'validation.csv':csv(validation),'first-contact.csv':csv(landing),'collection.csv':csv(logs),'forecasts.json':JSON.stringify(runs),'archive.json':JSON.stringify(raw),'tracks.geojson':JSON.stringify({type:'FeatureCollection',features:tracks}),'dictionary.md':guide,'object.json':JSON.stringify({id,name:'MI Adventurer',category:'educational miniboat',length_m:null,width_m:null,mass_kg:null,draught_m:null,freeboard_m:null,sail:null,keel:null,damage:null,confidence:'unknown physical configuration',source:'https://educationalpassages.org/boats/miadventurer/'})}
}
