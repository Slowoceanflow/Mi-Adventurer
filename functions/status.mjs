import {getStore} from '@netlify/blobs'
export const config={path:'/gps-status'}
export default async ()=>{
 const d=await getStore({name:'adventurer',consistency:'strong'}).get('latest',{type:'json'})||{}
 const fmt=t=>t?new Date(t*1000).toISOString().replace('T',' ').slice(0,19):'—'
 return new Response([
 'MI Adventurer   /   GPS diagnostics   /   UTC',
 'Status              '+(d.gps||'Awaiting collector'),
 'Server time         '+fmt(Date.now()/1000),
 'Check started       '+fmt(d.attempt),
 'Last successful     '+fmt(d.checked),
 'Source fix          '+(d.http===304?'Unchanged per server (304)':fmt(d.sourceTime)),
 'Saved fix           '+fmt(d.t),
 'First received      '+fmt(d.received),
 'Request             '+(d.method||'Awaiting V1.3.3'),
 'HTTP                '+(d.http??'—'),
 'Cache age (seconds) '+(d.sourceAge??'Unknown'),
 'Last fresh attempt  '+fmt(d.probe),
 'Next expected check '+fmt(d.next),
 '','Refresh this page for the latest collector result.'
 ].join('\n'),{headers:{'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Netlify-CDN-Cache-Control':'no-store'}})
}
