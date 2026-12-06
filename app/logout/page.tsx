'use client';
import {useState} from 'react';
export default function Logout(){
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);
 async function logout(){setBusy(true);try{const response=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'signout'})});if(!response.ok)throw new Error('Could not sign out. Please try again.');window.location.assign('/')}catch(e){setError((e as Error).message);setBusy(false)}}
 return <main className="auth-page"><section className="auth-card"><h1>Sign out?</h1><p>Your shared albums will still be here when you return.</p>{error&&<p role="alert">{error}</p>}<button className="button primary full" disabled={busy} onClick={logout}>{busy?'Signing out…':'Sign out'}</button><a className="text-link" href="/">Stay signed in</a></section></main>
}
