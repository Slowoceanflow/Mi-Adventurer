import {land,reefs} from './coast.js'
import {distance,clipped,horizons,proximity} from './model.js'
const $=k=>document.getElementById(k),txt=(k,x)=>$(k).textContent=x
const fmt=t=>new Date(t*1000).toISOString().slice(5,16).replace('T',' '),km=x=>Number.isFinite(x)?x.toFixed(2)+' km':'—',mean=x=>x.reduce((a,b)=>a+b,0)/x.length
const csvRow=row=>'<tr>'+row.map(x=>'<td>'+x+'</td>').join('')+'</tr>'
const card=(k,v,n)=>'<div class=card><small>'+k+'</small><b>'+v+'</b><span>'+n+'</span></div>'
let data,run,gps,view,drag,ticket=0
async function api(q=''){
 const r=await fetch(q==='/data'?q:'/comparison-data'+q,{cache:'no-store',signal:AbortSignal.timeout(30000)})
 if(!r.ok)throw Error('HTTP '+r.status)
 return r.json()
}
function score(){
 const stop=$('metric').value==='stop',k=stop?'stop15':'v15',j=stop?'stop16':'v16'
 $('score').innerHTML=horizons.map(h=>{
 const a=data.score.filter(r=>r.h===h&&Number.isFinite(r[k])),b=data.score.filter(r=>r.h===h)
 if(!a.length)return csvRow([h+'h','—','—',b.length?km(mean(b.map(r=>r[j])))+' ('+b.length+')':'—','—','—'])
 const x=mean(a.map(r=>r[k])),y=mean(a.map(r=>r[j]))
 return csvRow([h+'h',a.length,km(x),km(y),'<span class="'+(x>=y?'teal':'amber')+'">'+(x>=y?'+':'−')+km(Math.abs(x-y))+'</span>',a.filter(r=>r[j]<r[k]).length+' / '+a.length])
 }).join('')
 txt('scoreNote',data.score.length?'Latest '+data.score.length+' matched targets · ±15 min · 72h and 120h have no V1.5 counterpart. Small samples and overlapping tracks limit conclusions.':'Scores appear when later GPS fixes arrive within 15 minutes of a forecast target. Allow for publication delay. No historic results are invented.')
 $('csv').disabled=!data.score.length
}
function show(reset=true){
 if(!run)return
 const h=+$('time').value,m=run.main,b=run.baseline,stamp=x=>fmt(run.issued+3600*x)
 const end=(x,dt)=>x.early?[run.gps,...x.trace.slice(1,Math.max(1,Math.ceil((run.issued-run.base)/900+x.early.hour*4))),x.early.point]:clipped(x.path,x.hit,h,dt)
 const event=x=>x.early||(x.hit?.hour<=h?x.hit:null)
 const title=(x,dt)=>{
 const c=event(x)
 if(c)return c.name+' · '+stamp(c.hour)+(x.early?' during delay':'')
 const limit=(x.path.length-1)*dt
 return limit<h?'Ends at +'+limit+'h · limited coverage':'No mapped crossing in '+h+'h'
 }
 txt('contact','V1.6 · '+title(m,.25));txt('old','V1.5 · '+title(b,1))
 const buckets=new Map(),routes=[]
 for(const x of run.fan){
 const c=x&&event(x),name=c?.name||(!x||(x.path.length-1)/4<h?'Insufficient data':'No mapped crossing')
 if(!buckets.has(name))buckets.set(name,[])
 buckets.get(name).push(c?.hour)
 if(x)routes.push(end(x,.25))
 }
 $('dest').innerHTML=[...buckets].sort((a,b)=>b[1].length-a[1].length).map(([name,list])=>csvRow([name,list.length,list[0]==null?'—':stamp(Math.min(...list))+(list.length>1?' – '+stamp(Math.max(...list)):'')])).join('')
 const path=end(m,.25),base=end(b,1),g=path.at(-1),elapsed=Math.min(h,(m.path.length-1)/4,event(m)?.hour??Infinity)
 const q=m.quality.filter(x=>x[0]<=elapsed),max=j=>Math.max(0,...q.map(x=>x[j]))
 const far=Math.max(max(1),max(2))
 $('quality').className=far>12?'amber':''
 txt('quality','Farthest reference cell · air '+km(max(1))+' / water '+km(max(2))+'. '+(far>12?'Sparse local coverage. ':'')+(run.warnings||[]).join(' '))
 const close=proximity(path)
 if(close.km<5||event(m)){$('quality').className='amber';$('quality').textContent+=' Near a generalised coast. Crossing time and location are uncertain.'}
 const [name,d]=Object.entries(reefs).map(([n,p])=>[n,Math.min(...path.map(x=>distance(p,x)))]).sort((a,b)=>a[1]-b[1])[0]
 txt('reefs','Nearest reef group centre · '+name+' at '+km(d)+'. Reef centres are proximity markers only.')
 txt('readout','V1.6 · '+stamp(elapsed)+' UTC · '+g[1].toFixed(4)+'°, '+g[0].toFixed(4)+'° · '+(event(m)?'Stopped at crossing':'Free-drift spread '+km(run.uncertainty[h])))
 const actual=(gps?.fixes||[]).filter(x=>x[0]>=run.base&&x[0]<=run.issued+3600*h).reverse().map(x=>x.slice(1))
 if(reset)view=null
 map(path,base,routes,actual,event(m),event(b))
}
const names=[['Guernsey',-2.59,49.47],['Jersey',-2.13,49.21],['Sark',-2.36,49.43],['Alderney',-2.2,49.72],['Herm',-2.45,49.47],['Carteret',-1.79,49.38],['Cap de la Hague',-1.93,49.72],['Cherbourg',-1.62,49.64],['Granville',-1.59,48.84],['St-Malo',-2.03,48.65],['England',-2.23,50.88],['France',-1.38,49.23],['Portland',-2.44,50.54],['Isle of Wight',-1.3,50.68],['Plymouth',-4.14,50.39],['Alderney Race',-2.06,49.7],['Le Havre',.11,49.49],['Dieppe',1.08,49.93]]
function map(path,base,routes,actual,c,d){
 const w=$('map').clientWidth||500,h=$('map').clientHeight||400,ratio=Math.cos(run.gps[1]*Math.PI/180)
 if(!view){
 const pts=[run.gps,...path,...base,...actual,...($('fan').checked?routes.flat():[])]
 const x=pts.map(p=>p[0]),y=pts.map(p=>p[1])
 view={x:(Math.max(...x)+Math.min(...x))/2,y:(Math.max(...y)+Math.min(...y))/2,z:Math.min((w-75)/Math.max(.08,ratio*(Math.max(...x)-Math.min(...x))),(h-75)/Math.max(.08,Math.max(...y)-Math.min(...y)))}
 }
 const sx=view.z*ratio,sy=view.z,X=x=>w/2+(x-view.x)*sx,Y=y=>h/2-(y-view.y)*sy
 let s=''
 const line=(l,col,width,dash='',fill='none',alpha=1)=>{
 if(l.length>1)s+='<path d="M'+l.map(([x,y])=>X(x).toFixed(1)+' '+Y(y).toFixed(1)).join('L')+'" stroke="'+col+'" stroke-width="'+width+'" stroke-dasharray="'+dash+'" stroke-linejoin="round" fill="'+fill+'" opacity="'+alpha+'"/>'
 }
 const mark=([x,y],color,r)=>{s+='<circle cx="'+X(x)+'" cy="'+Y(y)+'" r="'+r+'" fill="'+color+'" stroke="#071d29" stroke-width="2"/>'}
 const label=(x,y,n,col='#b4cbd5')=>{s+='<text x="'+x+'" y="'+y+'" fill="'+col+'" font-size="12" text-anchor="middle" stroke="#0e2e3b" stroke-width="3" paint-order="stroke">'+n+'</text>'}
 for(let x=0;x<w;x+=65)s+='<path d="M'+x+' 0v'+h+'" stroke="#143444"/>'
 for(let y=0;y<h;y+=65)s+='<path d="M0 '+y+'h'+w+'" stroke="#143444"/>'
 for(const [,poly] of land)line(poly,'#61878a',1,'','#254551')
 for(const [,p] of Object.entries(reefs))mark(p,'#b3c3d7',3)
 if($('fan').checked)for(const l of routes)line(l,'#69d5cc',1.2,'','none',.28)
 const teal='#61f8d4',gold='#ffbf54'
 if(!run.main.early)line(run.main.trace,teal,2,'2 4')
 line([run.gps,base[0]],gold,1.8,'2 4')
 line(actual,'#b8ceff',3.5)
 line(base,gold,3,'7 5');line(path,teal,3.5)
 for(const [l,col,hit] of [[base,gold,d],[path,teal,c]]){
 const p=l.at(-1);if(!hit)mark(p,col,5)
 else s+='<path d="M-6 -6L6 6M6 -6L-6 6" stroke="'+col+'" stroke-width="4" transform="translate('+X(p[0])+' '+Y(p[1])+')"/>'
 }
 mark(run.gps,'#ff697c',6)
 const used=[]
 for(const [n,x,y] of names){
 const a=X(x),b=Y(y)
 if(a<15||b<12||a>w-15||b>h-18||used.some(([u,v])=>Math.abs(u-a)<83&&Math.abs(v-b)<17))continue
 used.push([a,b]);label(a,b,n)
 }
 const scale=[.1,.25,.5,1,2,5,10,20,50,100,200].filter(x=>x*sy/111.2<w*.25).at(-1)||.1
 s+='<path d="M15 '+(h-14)+'h'+scale*sy/111.2+'" stroke="white" stroke-width="2"/>'
 label(40,h-21,scale+' km');label(25,21,'N ↑')
 $('chart').innerHTML=s
}
function select(r){
 run=r
 const {coeff,main}=r
 $('cards').innerHTML=card('GPS at issue',fmt(r.base),Math.round((r.issued-r.base)/60)+' min old')+card('Wind response',(100*coeff.wind).toFixed(2)+'%',coeff.n<6?'Initial value':coeff.n+' fitted intervals')+card('Current multiplier',coeff.flow.toFixed(2)+'×',coeff.n<6?'Initial value':'Joint fit with wind')+card('Delay spread',km(r.uncertainty[0]),'Scenario radius at issue')
 txt('lag','V1.6 saved '+Math.round((r.ready-r.issued)/60)+' min after V1.5 · available drift '+(main.path.length-1)/4+'h')
 $('time').value=$('horizon').value;show()
}
async function load(){
 const seq=++ticket
 $('refresh').disabled=true
 try{
 const [d,g]=await Promise.all([api(),api('/data').catch(()=>null)])
 if(seq!==ticket)return
 data=d;gps=g
 txt('status',d.status+' · '+(d.count||0)+' paired runs · last check '+(d.check?fmt(d.check)+' UTC':'pending'))
 const warnings=[d.error,d.check&&Date.now()/1000-d.check>720?'Parallel job overdue':null,d.run&&Date.now()/1000-d.run.issued>5400?'Last comparison is over 90 minutes old':null,g?.t>d.base?'Newer GPS on tracker · waiting for paired run':null,!g?'Recorded track temporarily unavailable':null]
 txt('alert',warnings.filter(Boolean).join(' · '))
 $('wait').hidden=!!d.run;$('results').hidden=!d.run
 if(!d.run)return
 const prior=$('issue').value
 $('issue').replaceChildren(new Option('Latest · '+fmt(d.latest)+' UTC',''),...d.issues.slice().reverse().map(t=>new Option(fmt(t)+' UTC',t)))
 if(prior&&d.issues.includes(+prior))$('issue').value=prior
 if(!run||(!$('issue').value&&d.run.issued!==run.issued))select(d.run);else show(false)
 score()
 }catch(e){txt('alert','Could not refresh comparison · '+e.message+' · check the Netlify deploy.')}
 finally{$('refresh').disabled=false}
}
$('issue').onchange=async()=>{
 const seq=++ticket
 try{const r=$('issue').value?await api('?record=run/'+$('issue').value):data.run;if(seq===ticket)select(r)}
 catch{txt('alert','Issue unavailable. Showing latest.');$('issue').value='';select(data.run)}
}
for(const h of horizons)$('horizon').add(new Option(h+'h from issue',h))
$('horizon').value=24
$('horizon').onchange=()=>{$('time').max=$('horizon').value;$('time').value=$('horizon').value;show()}
$('time').max=24;$('time').oninput=()=>show(false)
$('metric').onchange=score;$('fan').onchange=()=>show()
$('fit').onclick=()=>show();$('refresh').onclick=load
for(const k of ['plus','minus'])$(k).onclick=()=>{view.z=Math.min(16000,Math.max(50,view.z*(k==='plus'?1.6:.625)));show(false)}
$('chart').onpointerdown=e=>{drag=[e.clientX,e.clientY,view.x,view.y];$('chart').setPointerCapture(e.pointerId)}
$('chart').onpointermove=e=>{if(!drag)return;view.x=drag[2]-(e.clientX-drag[0])/(view.z*Math.cos(run.gps[1]*Math.PI/180));view.y=drag[3]+(e.clientY-drag[1])/view.z;show(false)}
$('chart').onlostpointercapture=()=>drag=null
window.onresize=()=>{if(run)show()}
function download(name,value){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([value],{type:'application/octet-stream'}));a.download='MI16-'+name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
$('json').onclick=()=>download(run.issued+'.json',JSON.stringify(run))
$('csv').onclick=()=>download('comparison.csv',['issue_utc,ready_utc,lead_h,gps_utc,longitude,latitude,v15_km,v16_km,stop15_km,stop16_km',...data.score.map(x=>[x.issued,x.ready,x.h,x.t,...x.actual,x.v15,x.v16,x.stop15,x.stop16].map((y,i)=>[0,1,3].includes(i)?new Date(y*1000).toISOString():y).join(','))].join('\r\n'))
$('inputs').onclick=async()=>{try{const t=run.issued;download('inputs-'+t+'.json',JSON.stringify(await api('?record=inputs/'+t)))}catch(e){txt('progress',e.message)}}
$('all').onclick=async()=>{
 $('all').disabled=true
 try{
 const keys=await api('?list'),parts=['{']
 for(const [i,k] of keys.entries()){
 txt('progress','Reading '+(i+1)+' of '+keys.length)
 parts.push((i?',':'')+JSON.stringify(k)+':'+JSON.stringify(await api('?record='+k)))
 }
 parts.push('}');download('archive.json',new Blob(parts));txt('progress','Prepared '+keys.length+' records.')
 }catch(e){txt('progress','Export interrupted · '+e.message+' · retry to get a complete archive.')}
 finally{$('all').disabled=false}
}
load();setInterval(()=>{if(!document.hidden&&!$('refresh').disabled&&!$('issue').value)load()},300000)
