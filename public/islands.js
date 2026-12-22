// Offline approximations. Replace individual outlines with connected OSM coastlines on load.
const islands={
Guernsey:[[-2.674,49.435],[-2.655,49.448],[-2.668,49.452],[-2.65,49.466],[-2.638,49.464],[-2.609,49.473],[-2.586,49.492],[-2.555,49.509],[-2.526,49.51],[-2.5,49.494],[-2.537,49.457],[-2.526,49.424],[-2.57,49.421],[-2.642,49.421]],
Jersey:[[-2.255,49.185],[-2.234,49.209],[-2.247,49.251],[-2.226,49.261],[-2.17,49.253],[-2.14,49.266],[-2.087,49.253],[-2.029,49.238],[-2.015,49.2],[-2.03,49.164],[-2.07,49.165],[-2.116,49.183],[-2.135,49.19],[-2.167,49.184],[-2.17,49.16],[-2.206,49.18],[-2.226,49.178]],
Alderney:[[-2.247,49.71],[-2.221,49.728],[-2.193,49.725],[-2.166,49.736],[-2.155,49.726],[-2.195,49.71],[-2.232,49.704]],
Sark:[[-2.385,49.418],[-2.366,49.43],[-2.376,49.45],[-2.36,49.457],[-2.34,49.436],[-2.353,49.426],[-2.368,49.425],[-2.373,49.415]],
Herm:[[-2.462,49.484],[-2.45,49.487],[-2.442,49.478],[-2.453,49.463],[-2.46,49.466]],
Jethou:[[-2.466,49.459],[-2.459,49.465],[-2.454,49.458]],
Brecqhou:[[-2.397,49.432],[-2.384,49.434],[-2.383,49.43],[-2.395,49.43]],
Lihou:[[-2.672,49.461],[-2.667,49.465],[-2.662,49.462],[-2.669,49.459]],
Burhou:[[-2.264,49.734],[-2.25,49.733],[-2.254,49.73]],
'Les Écréhous':[], 'Les Minquiers':[], 'Les Dirouilles':[], 'Les Pierres de Lecq':[], 'Les Casquets':[], 'Les Hanois':[]}
const reefs={'Les Écréhous':[-2.08,49.29],'Les Minquiers':[-2.15,48.97],'Les Dirouilles':[-2.012,49.3],'Les Pierres de Lecq':[-2.2,49.29],'Les Casquets':[-2.377,49.72],'Les Hanois':[-2.702,49.436]}
let edges=[],quality='Approximate outlines'
const centres=Object.entries(islands).map(([n,p])=>[n,reefs[n]||[0,1].map(i=>p.reduce((a,b)=>a+b[i],0)/p.length)])
function setEdges(extra=[]){
 edges=[]
 for(const [n,p] of Object.entries(islands))if(p.length)for(let i=0;i<p.length;i++)edges.push([p[i],p[(i+1)%p.length],n])
 edges.push(...extra)
}
setEdges()
async function shore(){
 let data
 try{
 const cache=JSON.parse(localStorage.getItem('ci-coast14'))
 if(cache&&Date.now()-cache.time<604800000)data=cache.data
 }catch{}
 if(!data){
 const query='[out:json][timeout:20];way[natural=coastline](48.90,-2.82,49.79,-1.98);out geom;'
 const r=await fetch('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query),{signal:AbortSignal.timeout(27000)})
 if(!r.ok)return
 const obj=await r.json()
 if(obj.remark||!obj.elements?.length)return
 data=obj.elements.map(w=>w.geometry.map(p=>[+p.lon.toFixed(5),+p.lat.toFixed(5)]))
 try{localStorage.setItem('ci-coast14',JSON.stringify({data,time:Date.now()}))}catch{}
 }
 const extra=[],lengths={}
 for(const p of data){
 for(let i=1;i<p.length;i++){
 const a=p[i-1],b=p[i]
 const [n,d]=centres.map(([n,c])=>[n,dist(c,a)]).sort((x,y)=>x[1]-y[1])[0]
 if(d>({Jersey:12,Guernsey:10,Alderney:4,Sark:3,Herm:2}[n]|| (reefs[n]?6:1.1)))continue
 extra.push([a,b,n]);lengths[n]=(lengths[n]||0)+dist(a,b)
 }}
 for(const [n,p] of Object.entries(islands))if(p.length&&lengths[n]>p.reduce((a,b,i)=>a+dist(b,p[(i+1)%p.length]),0)*.85)islands[n]=[]
 setEdges(extra);quality='OSM shoreline + fallback outlines · nearby rocks grouped by island'
 render()
}
