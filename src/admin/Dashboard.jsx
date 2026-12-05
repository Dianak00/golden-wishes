import React, {useEffect,useState} from 'react';
import {supabase} from '../lib/supabase';
import './admin.css';

export default function Dashboard(){
 const [session,setSession]=useState(undefined),[allowed,setAllowed]=useState(false),[checking,setChecking]=useState(true),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[products,setProducts]=useState([]),[loading,setLoading]=useState(false);
 useEffect(()=>{
  let active=true;
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(active)setSession(next)});
  supabase.auth.getSession().then(({data,error})=>{if(active){if(error)setError(error.message);setSession(data.session)}});
  return ()=>{active=false;subscription.unsubscribe()};
 },[]);
 useEffect(()=>{
  let active=true;
  setAllowed(false);setProducts([]);setChecking(true);
  if(!session){setChecking(false);return}
  supabase.rpc('is_admin').then(({data,error})=>{if(active){setAllowed(data===true&&!error);setChecking(false);if(error)setError(error.message)}});
  return ()=>{active=false};
 },[session]);
 useEffect(()=>{
  if(!allowed||!session)return;
  let active=true;setLoading(true);
  supabase.from('products').select('id,title,category,product_type,access_type,price,currency,status,created_at').order('created_at',{ascending:false}).limit(100).then(({data,error})=>{if(active){setProducts(data||[]);setLoading(false);if(error)setError(error.message)}});
  return ()=>{active=false};
 },[allowed,session]);
 async function login(e){e.preventDefault();setBusy(true);setError('');try{const {error}=await supabase.auth.signInWithPassword({email,password});if(error)setError(error.message)}catch{setError('Connection failed. Try again.')}finally{setBusy(false);setPassword('')}}
 async function logout(){setError('');const {error}=await supabase.auth.signOut();if(error)setError(error.message)}
 return <main className="gw-admin"><header><div><small>GOLDEN WISHES</small><h1>Studio</h1></div><a href="#">Public website</a>{session&&<button onClick={logout}>Sign out</button>}</header>
 {error&&<p role="alert" className="gw-error">{error}</p>}
 {session===undefined||checking?<p role="status">Checking access…</p>:!session?<form onSubmit={login}><h2>Administrator sign in</h2><label>Email<input type="email" autoComplete="username" required value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e=>setPassword(e.target.value)}/></label><button disabled={busy}>{busy?'Signing in…':'Sign in'}</button></form>:!allowed?<p role="alert">Access denied. Administrator permission is required.</p>:<><h2>Product overview</h2><p>Private workspace · Publishing is not enabled.</p><div className="gw-stats">{[['Loaded products',products.length],['Drafts',products.filter(p=>p.status==='draft').length],['Awaiting approval',products.filter(p=>p.status==='pending_approval').length],['Published',products.filter(p=>p.status==='published').length]].map(([label,n])=><section key={label}><small>{label}</small><strong>{n}</strong></section>)}</div><p>Showing up to 100 newest products.</p>{loading?<p role="status">Loading products…</p>:!products.length?<p>No products found in Supabase.</p>:<div className="gw-table"><table><thead><tr>{['Title','Category','Format','Access','Price','Status'].map(t=><th key={t}>{t}</th>)}</tr></thead><tbody>{products.map(p=><tr key={p.id}><td>{p.title}</td><td>{p.category}</td><td>{p.product_type}</td><td>{p.access_type}</td><td>{p.price} {p.currency}</td><td>{p.status}</td></tr>)}</tbody></table></div>}</>}
 </main>
}
