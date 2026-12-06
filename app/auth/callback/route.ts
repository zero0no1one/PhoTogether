import {authClient} from '@/lib/supabase/server';
export async function GET(request:Request){
 const url=new URL(request.url),code=url.searchParams.get('code');
 if(code){try{const client=await authClient();const {error}=await client.auth.exchangeCodeForSession(code);if(!error){const destination=url.searchParams.get('next')==='/login?mode=reset'?'/login?mode=reset':'/';return Response.redirect(new URL(destination,url.origin),303)}}catch{}}
 return Response.redirect(new URL('/login?error=expired-link',url.origin),303);
}
