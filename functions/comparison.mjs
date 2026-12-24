import {getStore} from '@netlify/blobs'
export const config={path:'/comparison-data'}
export default async req=>{
 const s=getStore({name:'adventurer16',consistency:'strong'}),get=k=>s.get(k,{type:'json'})
 const send=x=>Response.json(x,{headers:{'Cache-Control':'no-store','Netlify-CDN-Cache-Control':'public,s-maxage=30'}})
 const q=new URL(req.url).searchParams,key=q.get('record')
 if(key){
 if(!/^(run|inputs|scores)\/[0-9]{10}$/.test(key))return new Response('Invalid record',{status:400})
 const value=await get(key);return value?send(value):new Response('Missing record',{status:404})
 }
 if(q.has('list'))return send((await s.list()).blobs.map(x=>x.key).filter(k=>/^(run|inputs|scores)\/[0-9]{10}$/.test(k)).sort())
 const m=await get('summary')
 if(!m)return send({status:'Waiting for the first scheduled run'})
 const {recent,...summary}=m
 return send({...summary,issues:recent.map(x=>x.issued),run:m.latest?await get('run/'+m.latest):null})
}
