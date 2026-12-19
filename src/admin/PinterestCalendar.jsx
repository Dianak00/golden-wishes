import React, {useEffect, useRef, useState} from 'react';
import {supabase} from '../lib/supabase';
import {newPinDraft,pinPlanPayload,newGumroadPinDraft,validGumroadUrl} from './pinPlanning';
import GumroadBatchPlanner,{PinPreview} from './GumroadBatchPlanner';

const FIELDS = 'id,product_id,title,description,board_name,destination,scheduled_at,status,gumroad_product_id,gumroad_product_name,destination_url,pin_image_url';
export default function PinterestCalendar({products}) {
 const [form,setForm]=useState(()=>newPinDraft());
 const [source,setSource]=useState('website');
 const [gumroad,setGumroad]=useState([]);
 const [gumBusy,setGumBusy]=useState(false);
 async function loadGumroad(){
  setGumBusy(true);setError('');setGumroad([]);
  setForm(prev=>prev.gumroad_product_id?{...newPinDraft(),destination:'gumroad',board_name:prev.board_name,localTime:prev.localTime}:prev);
  try{
   const {data,error}=await supabase.functions.invoke('gw-gumroad-products',{method:'POST',body:{}});
   if(error||!data?.configured||!Array.isArray(data.products))throw new Error('Gumroad catalog unavailable.');
   setGumroad(data.products.filter(p=>p.published===true&&validGumroadUrl(p.url)));
   if(data.truncated)setNotice('Catalog limited to the first available listings.');
  }catch{setError('Unable to load Gumroad listings.');}
  finally{setGumBusy(false);}
 }
 function chooseSource(value){
  setSource(value);setForm(prev=>({...newPinDraft(),board_name:prev.board_name,localTime:prev.localTime,destination:value}));
  if(value==='gumroad'&&!gumroad.length&&!gumBusy)loadGumroad();
 }
 function chooseGumroad(id){
  const item=gumroad.find(p=>p.id===id);
  setForm(prev=>({...newGumroadPinDraft(item),board_name:prev.board_name,localTime:prev.localTime}));
 }
 const [plans,setPlans]=useState([]);
 const [refresh,setRefresh]=useState(0);
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const lock=useRef(false);
 const zone=Intl.DateTimeFormat().resolvedOptions().timeZone || 'local time';
 const candidates=products.filter(p=>['draft','published'].includes(p.status));
 useEffect(()=>{
  let alive=true;
  setLoading(true);
  supabase.from('gw_pinterest_plans').select(FIELDS).eq('status','planned').order('scheduled_at',{ascending:true}).limit(100)
   .then(({data,error})=>{
    if(!alive)return;
    if(error){setError(error.message);setPlans([]);}
    else setPlans(data || []);
    setLoading(false);
   }).catch(err=>{if(alive){setError(err?.message || 'Unable to load plans.');setLoading(false);}});
  return ()=>{alive=false;};
 },[refresh]);
 const change=(name,value)=>setForm(p=>({...p,[name]:value}));
 const choose=id=>{
  const product=candidates.find(p=>p.id===id);
  setForm(prev=>({...newPinDraft(product),board_name:prev.board_name,localTime:prev.localTime,destination:prev.destination}));
 };
 function begin(){
  if(lock.current)return false;
  lock.current=true;setBusy(true);setError('');setNotice('');return true;
 }
 function finish(){lock.current=false;setBusy(false);setRefresh(n=>n+1);}
 async function save(event){
  event.preventDefault();
  if(!begin())return;
  try{
   const payload=pinPlanPayload(form);
   const {error}=await supabase.from('gw_pinterest_plans').insert(payload).select('id').single();
   if(error)throw error;
   setNotice('Private plan saved. Nothing has been sent to Pinterest.');
   setForm(prev=>({...prev,localTime:''}));
  }catch(err){setError(err?.message || 'Save result is uncertain; check the refreshed plans before retrying.');}
  finally{finish();}
 }
 async function cancel(id){
  if(!begin())return;
  try{
   const {data,error}=await supabase.from('gw_pinterest_plans').update({status:'cancelled'}).eq('id',id).eq('status','planned').select('id').maybeSingle();
   if(error)throw error;
   if(!data)throw new Error('Plan already changed; check the refreshed list.');
   setNotice('Plan cancelled.');
  }catch(err){setError(err?.message || 'Cancellation uncertain; check the refreshed plans.');}
  finally{finish();}
 }
 return <section className="gw-product-form" aria-labelledby="gw-pin-calendar">
  <h3 id="gw-pin-calendar">Pinterest calendar</h3>
  <p>Private plans only. The requested date is not an active publishing schedule. A future Pinterest connection and separate approval are required before any Pin is sent.</p>
  {error&&<p role="alert" className="gw-error">{error}</p>}
  {notice&&<p role="status" className="gw-success">{notice}</p>}
  <form onSubmit={save}>
   <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>
    <div className="gw-form-grid">
     <label className="gw-field-full">Product source<select value={source} onChange={e=>chooseSource(e.target.value)}><option value="website">Golden Wishes</option><option value="gumroad">Gumroad listings</option></select></label>
     {source==='gumroad'?<>
      <button type="button" disabled={gumBusy} onClick={loadGumroad}>{gumBusy?'Loading…':'Refresh Gumroad listings'}</button>
      <label className="gw-field-full">Gumroad product<select required value={form.gumroad_product_id||''} onChange={e=>chooseGumroad(e.target.value)}><option value="">Choose a published listing</option>{gumroad.map(p=><option key={p.id} value={p.id}>{p.name} {p.price}</option>)}</select></label>
      {form.destination_url&&<><label className="gw-field-full">Purchase link<input readOnly value={form.destination_url}/></label><label className="gw-field-full">Public Gumroad image URL<input maxLength={1000} value={form.pin_image_url||''} onChange={e=>change('pin_image_url',e.target.value)} placeholder="https://public-files.gumroad.com/…"/></label></>}
     </>:<label className="gw-field-full">Product<select required value={form.product_id} onChange={e=>choose(e.target.value)}>
      <option value="">Choose a product</option>
      {candidates.map(p=><option key={p.id} value={p.id}>{p.title} ({p.status})</option>)}
     </select></label>}
     <label className="gw-field-full">Pin title<input required maxLength={100} value={form.title} onChange={e=>change('title',e.target.value)}/></label>
     <label className="gw-field-full">Pin description<textarea maxLength={500} value={form.description} onChange={e=>change('description',e.target.value)}/></label>
     <label>Desired Pinterest board<input required maxLength={200} value={form.board_name} onChange={e=>change('board_name',e.target.value)} placeholder="e.g. Birthday wishes"/></label>
     <label>Destination<select disabled={source==='gumroad'} value={form.destination} onChange={e=>change('destination',e.target.value)}>
      <option value="website">Golden Wishes website</option><option value="gumroad">Gumroad</option>
     </select></label>
     <label>Proposed date and time<input type="datetime-local" required value={form.localTime} onChange={e=>change('localTime',e.target.value)}/><small>Timezone: {zone}</small></label>
    </div>
    {source==='gumroad'&&form.gumroad_product_id&&<PinPreview draft={form}/>}
    <button type="submit" disabled={busy || (!form.product_id && !form.gumroad_product_id)}>{busy?'Saving…':'Save private plan'}</button>
   </fieldset>
  </form>
  {source==='gumroad'&&gumroad.length>0&&<GumroadBatchPlanner products={gumroad} onSaved={()=>setRefresh(n=>n+1)}/>}
  <h3 style={{marginTop:24}}>Planned Pins</h3>
  <p className="gw-assets-note">Earliest 100 active plans. Overdue plans remain private; nothing is posted automatically.</p>
  {loading?<p role="status">Loading plans…</p>:!plans.length?<p>No active plans yet.</p>:<div className="gw-table"><table>
   <thead><tr><th>Proposed time</th><th>Pin</th><th>Board</th><th>Destination</th><th>Action</th></tr></thead>
   <tbody>{plans.map(p=><tr key={p.id}>
    <td>{new Date(p.scheduled_at).toLocaleString()} {new Date(p.scheduled_at)<=new Date()?' (past due)':''}</td>
    <td>{p.title}<small style={{display:'block'}}>{p.gumroad_product_name || products.find(x=>x.id===p.product_id)?.title || 'Linked product'}</small>{p.gumroad_product_id&&<small style={{display:'block'}}>{p.pin_image_url?'Cover saved':'Cover not selected'}</small>}</td>
    <td>{p.board_name}</td><td>{p.destination==='website'?'Website':validGumroadUrl(p.destination_url)?<a href={p.destination_url} target="_blank" rel="noopener noreferrer">Gumroad</a>:'Gumroad'}</td>
    <td><button type="button" className="gw-secondary gw-compact-button" disabled={busy} onClick={()=>cancel(p.id)}>Cancel plan</button></td>
   </tr>)}</tbody>
  </table></div>}
 </section>;
}
