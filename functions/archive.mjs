import {getStore} from '@netlify/blobs'
export const config={path:'/research-data'}
const valid=k=>/^(?:(?:runs14|fixes|track15|log15)\/\d+|obs15\/\d+-\d+|env15\/(?:fix|review|route|grid)-\d+-\d+|start15)$/.test(k)
export default async req=>{
 const s=getStore({name:'adventurer',consistency:'strong'}),get=k=>s.get(k,{type:'json'})
 const q=new URL(req.url).searchParams.get('keys')
 const out=data=>Response.json(data,{headers:{'Cache-Control':'no-store'}})
 if(!q){
 const [list,state]=await Promise.all([s.list(),get('state15')])
 return out({keys:list.blobs.map(b=>b.key).filter(valid).sort(),state})
 }
 const keys=q.split(',')
 if(keys.length>6||!keys.every(valid))return new Response('Invalid selection',{status:400})
 const rows=await Promise.all(keys.map(get))
 if(rows.some(x=>!x))return new Response('Missing record',{status:409})
 return out(rows)
}
