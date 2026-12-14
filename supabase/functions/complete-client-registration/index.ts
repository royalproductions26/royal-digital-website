import { createClient } from 'npm:@supabase/supabase-js@2';
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...CORS,'Content-Type':'application/json'}});
function publicKey(){const raw=Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');if(raw){try{const keys=JSON.parse(raw);if(keys.default)return keys.default;}catch{/* legacy key */}}return Deno.env.get('SUPABASE_ANON_KEY');}
async function hash(s:string){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,'0')).join('');}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:CORS});
 if(req.method!=='POST')return json({error:'Method not allowed.'},405);
 const url=Deno.env.get('SUPABASE_URL'),pk=publicKey(),sk=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!pk||!sk)return json({error:'Server Supabase credentials are not configured.'},500);
 const jwt=(req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'');if(!jwt)return json({error:'Sign in first.'},401);
 const auth=createClient(url,pk,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error}=await auth.auth.getUser(jwt);
 if(error||!user?.email||!user.email_confirmed_at)return json({error:'Verify the email address used for this invitation.'},401);
 let body:any;try{body=await req.json();}catch{return json({error:'Invalid request.'},400);}
 const raw=String(body?.invite_token||'');if(!/^[a-f0-9]{64}$/i.test(raw))return json({error:'Invalid invitation link.'},400);
 const admin=createClient(url,sk,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:invite,error:inviteError}=await admin.from('client_invites').select('id,portal_client_id,agreement_id,invite_email,expires_at,used_at,revoked_at').eq('token_hash',await hash(raw)).maybeSingle();
 if(inviteError||!invite)return json({error:'Invitation not found or invalid.'},404);
 if(invite.invite_email!==user.email.toLowerCase())return json({error:'Use the exact email address that received this invitation.'},403);
 if(invite.used_at||invite.revoked_at||new Date(invite.expires_at).getTime()<Date.now())return json({error:'This invitation has expired or was already used. Ask Royal Digital for a new link.'},410);
 const {error:linkError}=await admin.from('client_accounts').insert({portal_client_id:invite.portal_client_id,auth_user_id:user.id,verified_email:user.email.toLowerCase()});
 if(linkError){
   const {data:existing}=await admin.from('client_accounts').select('portal_client_id').eq('auth_user_id',user.id).maybeSingle();
   if(!existing||existing.portal_client_id!==invite.portal_client_id)return json({error:'This login is already linked to a different client.'},409);
 }
 const now=new Date().toISOString();
 await admin.from('client_invites').update({used_at:now}).eq('id',invite.id).is('used_at',null);
 if(invite.agreement_id)await admin.from('client_agreement_events').insert({agreement_id:invite.agreement_id,event_type:'registered',actor_user_id:user.id});
 return json({success:true,message:'Your client login is linked. Review the agreement in your portal.'});
});