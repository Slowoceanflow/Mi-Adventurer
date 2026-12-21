import {getStore} from '@netlify/blobs'
export default async () => {
 const d=await getStore({name:'adventurer',consistency:'strong'}).get('latest',{type:'json'})
 if(d)delete d.tag
 return Response.json(d||{}, {headers:{'Cache-Control':'no-store','Netlify-CDN-Cache-Control':'public,s-maxage=15'}})
}
export const config={path:'/data'}
