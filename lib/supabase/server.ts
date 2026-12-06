import 'server-only';
import {createServerClient} from '@supabase/ssr';
import {createClient} from '@supabase/supabase-js';
import {cookies} from 'next/headers';

export const PHOTO_BUCKET='event-photos';
export function publicConfig(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
 const key=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
 if(!url||!key)throw new Error('Configure the Supabase environment variables first. See README.md.');
 return {url,key};
}
export function isConfigured(){return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL&&process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY&&process.env.SUPABASE_SECRET_KEY)}
export async function authClient(){
 const {url,key}=publicConfig();const store=await cookies();
 return createServerClient(url,key,{cookies:{getAll:()=>store.getAll(),setAll(values){for(const {name,value,options} of values)store.set(name,value,options)}}});
}
export async function currentUser(){
 if(!isConfigured())return null;
 const client=await authClient();const {data,error}=await client.auth.getUser();
 if(error)return null;
 return data.user;
}
export function adminClient(){
 const {url}=publicConfig();const key=process.env.SUPABASE_SECRET_KEY;
 if(!key)throw new Error('Configure SUPABASE_SECRET_KEY on the server.');
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
}
