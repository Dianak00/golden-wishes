import React,{useState} from 'react';
import {supabase} from '../lib/supabase';

export default function GumroadCatalog(){
 const [data,setData]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
 async function load(){
  setBusy(true);setError('');setNotice('');setData(null);
  try{
   const {data:result,error:failure}=await supabase.functions.invoke('gw-gumroad-products',{method:'POST',body:{}});
   if(failure||!result||!Array.isArray(result.products))throw new Error('Unavailable');
   setData(result);
  }catch{setError('Unable to load Gumroad catalog. Check the server connection and API access.');}
  finally{setBusy(false);}
 }
 async function copy(url){
  try{await navigator.clipboard.writeText(url);setNotice('Product link copied.');}
  catch{setNotice('Unable to copy. Open the product link instead.');}
 }
 return <section className="gw-product-form" aria-labelledby="gw-gumroad-catalog">
  <h3 id="gw-gumroad-catalog">Gumroad catalog</h3>
  <p>Read-only access to your existing Gumroad listings. No products are created, updated or published.</p>
  <button type="button" disabled={busy} onClick={load}>{busy?'Loading…':'Load Gumroad products'}</button>
  {error&&<p className="gw-error" role="alert">{error}</p>}
  {notice&&<p className="gw-success" role="status">{notice}</p>}
  {data&&!data.configured&&<p role="status">Gumroad is not connected. Configure the server-side access token first.</p>}
  {data?.configured&&<><p role="status">{data.products.length} listings loaded.{data.truncated?' More listings may exist.':''}</p>
   {data.products.length>0&&<div className="gw-table"><table><thead><tr><th>Product</th><th>Price</th><th>Status</th><th>Link</th></tr></thead>
    <tbody>{data.products.map(p=><tr key={p.id}><td>{p.name}</td><td>{p.price||'—'}</td><td>{p.published===true?'Published':p.published===false?'Not published':'Unknown'}</td>
     <td>{p.url&&<><a href={p.url} target="_blank" rel="noopener noreferrer">Open</a>{' '}<button type="button" className="gw-secondary gw-compact-button" onClick={()=>copy(p.url)}>Copy link</button></>}</td></tr>)}</tbody>
   </table></div>}
  </>}
 </section>;
}
