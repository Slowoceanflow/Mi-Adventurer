import {getStore} from '@netlify/blobs'
export default async () => {
 const d=await getStore('adventurer').get('latest',{type:'json'})
 return Response.json(d||{}, {headers:{'Cache-Control':'public,max-age=30','Netlify-CDN-Cache-Control':'public,s-maxage=120'}})
}
export const config={path:'/data'}
