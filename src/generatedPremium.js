// Only public preview media and verified external purchase links.
export async function fetchGeneratedPremium() {
  const base=import.meta.env.BASE_URL+'generated-premium/';
  const response=await fetch(base+'catalog.json',{cache:'no-cache'});
  if(!response.ok)return [];
  const data=await response.json();
  if(!Array.isArray(data))return [];
  return data.filter(p=>{
    if(!/^gw-generated-cloud-\d{4}-\d{2}-\d{2}-[12]-[a-z0-9-]+-motion-v2$/.test(p?.id)||!((p.currency==='EUR'&&p.price===1.5)||(p.currency==='USD'&&p.price===1.49))||typeof p.title!=='string'||typeof p.description!=='string'||typeof p.category!=='string')return false;
    try{const u=new URL(p.purchaseUrl);return u.protocol==='https:'&&u.host==='dseller.gumroad.com'&&!u.username&&!u.password&&!u.search&&!u.hash&&/^\/l\/[a-zA-Z0-9_-]+\/?$/.test(u.pathname);}catch{return false;}
  }).map(p=>({
    id:p.id,title:p.title,description:p.description,category:p.category,audience:'Everyone',
    type:'premium',format:'Bundle',currency:p.currency,price:p.price,purchaseUrl:p.purchaseUrl,
    img:base+p.id+'/cover.png',preview:base+p.id+'/preview.mp4',previewMime:'video/mp4',dynamic:true,ready:true
  }));
}
