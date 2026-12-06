'use client';
import {useState} from 'react';
import {useSearchParams} from 'next/navigation';
import {Aperture,Mail,LockKeyhole} from 'lucide-react';
type Mode='signin'|'signup'|'forgot'|'reset';
export default function LoginForm(){
 const query=useSearchParams();
 const [mode,setMode]=useState<Mode>(query.get('mode')==='reset'?'reset':'signin');
 const [error,setError]=useState(query.get('error')?'That email link expired or could not be verified. Please request a new one.':'');
 const [message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 function change(next:Mode){setMode(next);setError('');setMessage('')}
 async function submit(e:React.FormEvent<HTMLFormElement>){
  e.preventDefault();setBusy(true);setError('');setMessage('');const form=new FormData(e.currentTarget);
  try{
   const response=await fetch('/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:mode==='forgot'?'reset':mode==='reset'?'updatePassword':mode,email:form.get('email'),password:form.get('password')})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||'Please try again.');
   if(data.ok){window.location.assign('/');return}
   setMessage(data.message||'Check your email for the next step.');
  }catch(e){setError((e as Error).message)}finally{setBusy(false)}
 }
 const titles={signin:'Welcome back.',signup:'Make room for memories.',forgot:'Forgot your password?',reset:'Choose a new password.'};
 return <main className="auth-page"><a className="brand" href="/"><span className="brand-icon"><Aperture size={25}/></span>photogether.</a><section className="auth-card"><span className="modal-symbol">{mode==='forgot'?<Mail size={28}/>:<LockKeyhole size={28}/>}</span><span className="eyebrow">YOUR ORGANIZER ACCOUNT</span><h1>{titles[mode]}</h1><p>{mode==='signin'?'Sign in to create events and manage your shared albums.':mode==='signup'?'Create an account with your email. Guests can still join without one.':mode==='forgot'?'We’ll send a link to help you get back in.':'Use at least 8 characters for your new password.'}</p>
 {error&&<div className="alert" role="alert">{error}</div>}{message&&<p className="auth-message" role="status">{message}</p>}
 <form onSubmit={submit}>{mode!=='reset'&&<label>Email address<input required type="email" name="email" autoComplete="email" maxLength={254} placeholder="you@example.com"/></label>}{mode!=='forgot'&&<label>{mode==='reset'?'New password':'Password'}<input required type="password" name="password" minLength={mode==='signin'?1:8} maxLength={128} autoComplete={mode==='signin'?'current-password':'new-password'}/></label>}<button className="button primary full" disabled={busy}>{busy?'Please wait…':mode==='signin'?'Sign in':mode==='signup'?'Create account':mode==='forgot'?'Send reset link':'Save new password'}</button></form>
 <div className="auth-links">{mode==='signin'?<><button className="text-link" onClick={()=>change('forgot')}>Forgot password?</button><button className="text-link" onClick={()=>change('signup')}>Create an account</button></>:<button className="text-link" onClick={()=>change('signin')}>Back to sign in</button>}</div><a className="text-link" href="/">Back to Photogether</a></section></main>
}
