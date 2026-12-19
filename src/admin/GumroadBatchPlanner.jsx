import React,{useState,useRef} from 'react';
import {supabase} from '../lib/supabase';
import {batchPinDrafts,pinPlanPayload,validPinImage} from './pinPlanning';

export function PinPreview({draft}){
 const [failed,setFailed]=useState('');
 const image=validPinImage(draft.pin_image_url)?draft.pin_image_url:null;
 return <article style={{border:'1px solid #ded8ce',borderRadius:12,padding:12,overflow:'hidden',maxWidth:320}}>
  {image&&failed!==image?<img src={image} onError={()=>setFailed(image)} referrerPolicy="no-referrer" alt="Product cover preview" style={{width:'100%',maxHeight:380,objectFit:'contain',borderRadius:8}}/>:<p className="gw-assets-note">Image not available. Add a public Gumroad cover link before sending a Pin.</p>}
  <strong style={{display:'block',overflowWrap:'anywhere'}}>{draft.title||'Pin title'}</strong>
  <p style={{overflowWrap:'anywhere'}}>{draft.description}</p>
  {draft.destination_url&&<small style={{overflowWrap:'anywhere'}}>{draft.destination_url}</small>}
 </article>;
}
export default function GumroadBatchPlanner({products,onSaved}){
 const [ids,setIds]=useState([]),[board,setBoard]=useState(''),[start,setStart]=useState(''),[days,setDays]=useState(1),[drafts,setDrafts]=useState([]),[error,setError]=useState(''),[notice,setNotice]=useState(''),[busy,setBusy]=useState(false);
 const lock=useRef(false);
 const reset=()=>{setDrafts([]);setNotice('');setError('');};
 function choose(id){
  reset();setIds(prev=>prev.includes(id)?prev.filter(x=>x!==id):prev.length<10?[...prev,id]:prev);
 }
 function prepare(){
  reset();
  try{setDrafts(batchPinDrafts(ids.map(id=>products.find(p=>p.id===id)).filter(Boolean),board,start,Number(days)));}
  catch(e){setError(e.message);}
 }
 function update(index,key,value){setDrafts(prev=>prev.map((p,i)=>i===index?{...p,[key]:value}:p));}
 async function save(){
  if(lock.current)return;lock.current=true;setBusy(true);setError('');setNotice('');
  try{
   if(!drafts.length)throw new Error('Prepare the batch first.');
   if(drafts.some(d=>!products.some(p=>p.id===d.gumroad_product_id&&p.published===true&&p.url===d.destination_url)))throw new Error('Catalog changed. Prepare the batch again.');
   const rows=drafts.map(d=>pinPlanPayload(d));
   const {error}=await supabase.from('gw_pinterest_plans').insert(rows);
   if(error)throw error;
   setNotice(rows.length+' private plans saved. No Pins sent.');setDrafts([]);setIds([]);onSaved();
  }catch(e){setError(e.message||'Save failed. Check existing plans before retrying.');onSaved();}
  finally{setBusy(false);lock.current=false;}
 }
 return <section style={{marginTop:24,borderTop:'1px solid #ded8ce',paddingTop:16}}>
  <h3>Prepare multiple Gumroad Pins</h3>
  <p>Choose up to 10 published products, pick a start time and spacing, then review each private plan.</p>
  {error&&<p role="alert" className="gw-error">{error}</p>}
  {notice&&<p role="status" className="gw-success">{notice}</p>}
  <fieldset disabled={busy} style={{border:0,padding:0,minWidth:0}}>
   <div style={{maxHeight:220,overflowY:'auto',border:'1px solid #ded8ce',padding:8}}>
    {products.map(p=><label key={p.id} style={{display:'flex',alignItems:'center',gap:8,padding:5}}><input type="checkbox" style={{width:'auto'}} checked={ids.includes(p.id)} disabled={!ids.includes(p.id)&&ids.length>=10} onChange={()=>choose(p.id)}/>{p.name}</label>)}
   </div>
   <p>{ids.length} selected</p>
   <div className="gw-form-grid">
    <label>Board<input maxLength={200} value={board} onChange={e=>{reset();setBoard(e.target.value);}}/></label>
    <label>First date and time<input type="datetime-local" value={start} onChange={e=>{reset();setStart(e.target.value);}}/></label>
    <label>Days between Pins<input type="number" min="1" max="30" value={days} onChange={e=>{reset();setDays(e.target.value);}}/></label>
   </div>
   <button type="button" disabled={!ids.length} onClick={prepare}>Prepare private batch</button>
   {drafts.map((draft,i)=><div key={draft.gumroad_product_id} style={{marginTop:14,borderTop:'1px solid #ded8ce',paddingTop:12}}>
    <div className="gw-form-grid">
     <label>Pin title<input value={draft.title} maxLength={100} onChange={e=>update(i,'title',e.target.value)}/></label>
     <label>Proposed time<input type="datetime-local" value={draft.localTime} onChange={e=>update(i,'localTime',e.target.value)}/></label>
     <label className="gw-field-full">Description<textarea value={draft.description} maxLength={500} onChange={e=>update(i,'description',e.target.value)}/></label>
     <label className="gw-field-full">Public Gumroad image URL<input value={draft.pin_image_url||''} maxLength={1000} onChange={e=>update(i,'pin_image_url',e.target.value)}/></label>
    </div>
    <PinPreview draft={draft}/>
   </div>)}
   {drafts.length>0&&<button type="button" onClick={save} disabled={busy}>{busy?'Saving…':'Save '+drafts.length+' private plans'}</button>}
  </fieldset>
 </section>;
}
