import {prepareMarketing} from './marketingPreparation.js';
export function validGumroadUrl(raw) {
 try {
  const u=new URL(raw);
  return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.search&&!u.hash&&
   (u.hostname==='gumroad.com'||u.hostname.endsWith('.gumroad.com'))&&
   /^\/l\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)&&raw.length<=1000;
 } catch {return false;}
}
export function newGumroadPinDraft(product) {
 const name=typeof product?.name==='string'?product.name.trim():'';
 return {...newPinDraft(),product_id:'',gumroad_product_id:product?.id||'',gumroad_product_name:name.slice(0,300),
  destination:'gumroad',destination_url:product?.url||'',
  title:Array.from(name).slice(0,100).join(''),description:Array.from(name+' — Discover this digital product on Gumroad.').slice(0,500).join('')};
}
const n = value => typeof value === 'string' ? value.trim() : '';
export function newPinDraft(product) {
 const {pinterest} = prepareMarketing(product);
 return {product_id:product?.id || '',title:pinterest.title,description:pinterest.description,board_name:'',destination:'website',localTime:''};
}
export function pinPlanPayload(form, now = new Date()) {
 const title=n(form.title), description=n(form.description), board=n(form.board_name);
 const external=Boolean(form.gumroad_product_id);
 if(!form.product_id&&!external)throw new Error('Choose a product.');
 if(external&&(form.product_id||form.destination!=='gumroad'||!validGumroadUrl(form.destination_url)||
  !n(form.gumroad_product_id)||n(form.gumroad_product_id).length>200||!n(form.gumroad_product_name)||Array.from(n(form.gumroad_product_name)).length>300))
  throw new Error('Choose a published Gumroad listing with a valid link.');
 if (!title || Array.from(title).length>100) throw new Error('Pin title must have 1–100 characters.');
 if (Array.from(description).length>500) throw new Error('Pin description can have at most 500 characters.');
 if (!board || Array.from(board).length>200) throw new Error('Enter a board name (1–200 characters).');
 if (!['website','gumroad'].includes(form.destination)) throw new Error('Choose a destination.');
 const local = n(form.localTime);
 const d = new Date(local);
 if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(local) || !Number.isFinite(d.getTime()) || d<=now) throw new Error('Choose a future date and time.');
 const roundTrip = new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
 if (roundTrip!==local) throw new Error('That local time is not available. Choose another.');
 return {product_id:external?null:form.product_id,title,description,board_name:board,destination:form.destination,scheduled_at:d.toISOString(),
  ...(external?{gumroad_product_id:n(form.gumroad_product_id),gumroad_product_name:n(form.gumroad_product_name),destination_url:form.destination_url}:{})};
}
