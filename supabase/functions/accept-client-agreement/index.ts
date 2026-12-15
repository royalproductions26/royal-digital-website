import { createClient } from 'npm:@supabase/supabase-js@2';
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...CORS,'Content-Type':'application/json'}});
function publicKey(){const raw=Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');if(raw){try{const keys=JSON.parse(raw);if(keys.default)return keys.default;}catch{/* legacy key */}}return Deno.env.get('SUPABASE_ANON_KEY');}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:CORS});
 if(req.method!=='POST')return json({error:'Method not allowed.'},405);
 const url=Deno.env.get('SUPABASE_URL'),pk=publicKey(),sk=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!pk||!sk)return json({error:'Server Supabase credentials are not configured.'},500);
 const jwt=(req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'');if(!jwt)return json({error:'Sign in first.'},401);
 const auth=createClient(url,pk,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error}=await auth.auth.getUser(jwt);
 if(error||!user?.email||!user.email_confirmed_at)return json({error:'A verified client login is required.'},401);
 let body:any;try{body=await req.json();}catch{return json({error:'Invalid request.'},400);}
 const admin=createClient(url,sk,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:account}=await admin.from('client_accounts').select('portal_client_id').eq('auth_user_id',user.id).maybeSingle();
 if(!account)return json({error:'Client account not linked.'},403);
 const {data:agreement,error:agreementError}=await admin.from('client_agreements').select('id,portal_client_id,status,client_email_snapshot,agreement_number,pdf_storage_path').eq('id',body?.agreement_id).eq('portal_client_id',account.portal_client_id).maybeSingle();
 if(agreementError||!agreement)return json({error:'Agreement not found for this client.'},404);
 if(agreement.client_email_snapshot!==user.email.toLowerCase())return json({error:'This agreement belongs to another email address.'},403);
 const isPdfRebuild=body?.action==='regenerate_pdf';
 if(isPdfRebuild){
   if(agreement.status!=='accepted'||!agreement.pdf_storage_path)return json({error:'Only an already accepted agreement with a saved PDF can be rebuilt.'},409);
   const name=String(body?.acceptance_name||'').trim(),phone=String(body?.acceptance_phone||'').trim();
   const encoded=String(body?.pdf_base64||'');
   if(!name||!phone)return json({error:'Acceptance details are missing.'},400);
   if(!encoded||encoded.length>34000000||!/^[A-Za-z0-9+/]+=*$/.test(encoded))return json({error:'Valid agreement PDF is required. Maximum file size is 25 MB.'},400);
   const binary=atob(encoded);if(!binary.startsWith('%PDF-')||binary.length<10000)return json({error:'The rebuilt PDF is blank or too small. No changes were saved.'},400);
   const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
   const {error:replaceError}=await admin.storage.from('client-private-documents').upload(agreement.pdf_storage_path,bytes,{contentType:'application/pdf',upsert:true});
   if(replaceError)return json({error:'PDF replacement failed: '+replaceError.message},400);
   await admin.from('client_agreement_events').insert({agreement_id:agreement.id,event_type:'pdf_rebuilt',actor_user_id:user.id,event_details:{file_size:binary.length}});
   return json({success:true,status:'accepted',pdf_storage_path:agreement.pdf_storage_path,rebuilt:true});
 }
 if(!['invited','viewed'].includes(agreement.status))return json({error:'This agreement is no longer awaiting a response.'},409);
 const decision=body?.decision==='declined'?'declined':'accepted',name=String(body?.acceptance_name||'').trim(),phone=String(body?.acceptance_phone||'').trim();
 if(decision==='accepted'&&body?.acceptance_consent!==true)return json({error:'Please confirm that you have read and accepted the agreement.'},400);
 if(!name||!phone)return json({error:'Enter your full name and mobile number.'},400);
 const now=new Date().toISOString();let storagePath:string|null=null;
 if(decision==='accepted'){
   const encoded=String(body?.pdf_base64||'');
   if(!encoded||encoded.length>34000000||!/^[A-Za-z0-9+/]+=*$/.test(encoded))return json({error:'Valid agreement PDF is required. Maximum file size is 25 MB.'},400);
   const binary=atob(encoded);if(!binary.startsWith('%PDF-')||binary.length<10000)return json({error:'The generated PDF is blank or too small. Please retry; no acceptance was saved.'},400);
   const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
   storagePath=account.portal_client_id+'/agreements/'+agreement.id+'.pdf';
   const {error:uploadError}=await admin.storage.from('client-private-documents').upload(storagePath,bytes,{contentType:'application/pdf',upsert:false});
   if(uploadError)return json({error:'PDF save failed: '+uploadError.message},400);
 }
 const changes=decision==='accepted'
  ?{status:'accepted',accepted_at:now,accepted_by_user_id:user.id,acceptance_name:name,acceptance_phone:phone,pdf_storage_path:storagePath,updated_at:now}
  :{status:'declined',declined_at:now,acceptance_name:name,acceptance_phone:phone,updated_at:now};
 const {data:updated,error:updateError}=await admin.from('client_agreements').update(changes).eq('id',agreement.id).in('status',['invited','viewed']).select('id').maybeSingle();
 if(updateError||!updated){if(storagePath)await admin.storage.from('client-private-documents').remove([storagePath]);return json({error:updateError?.message||'This agreement has already received a response.'},409);}
 let publicClientId:number|null=null;
 if(decision==='accepted'){
   const {error:activationError}=await admin.from('portal_clients')
     .update({status:'active',updated_at:now}).eq('id',account.portal_client_id);
   if(activationError){
     await admin.from('client_agreements').update({
       status:'invited',accepted_at:null,accepted_by_user_id:null,
       acceptance_name:null,acceptance_phone:null,pdf_storage_path:null,updated_at:new Date().toISOString()
     }).eq('id',agreement.id).eq('status','accepted');
     if(storagePath)await admin.storage.from('client-private-documents').remove([storagePath]);
     return json({error:'Agreement acceptance could not be completed because the client could not be added to the website Clients section. Please retry.'},500);
   }
   const {data:linkedClient,error:linkError}=await admin.from('portal_clients')
     .select('public_client_id').eq('id',account.portal_client_id).maybeSingle();
   if(linkError||!linkedClient?.public_client_id){
     await admin.from('client_agreements').update({
       status:'invited',accepted_at:null,accepted_by_user_id:null,
       acceptance_name:null,acceptance_phone:null,pdf_storage_path:null,updated_at:new Date().toISOString()
     }).eq('id',agreement.id).eq('status','accepted');
     if(storagePath)await admin.storage.from('client-private-documents').remove([storagePath]);
     return json({error:'Client listing could not be confirmed. The agreement was not finalised; please retry or contact Royal Digital.'},500);
   }
   publicClientId=linkedClient.public_client_id;
 }
 await admin.from('client_agreement_events').insert({
   agreement_id:agreement.id,event_type:decision,actor_user_id:user.id,
   event_details:{acceptance_name:name,acceptance_phone:phone,agreement_number:agreement.agreement_number,
     saved_pdf:Boolean(storagePath),public_client_id:publicClientId}
 });
 return json({success:true,status:decision,pdf_storage_path:storagePath,
   client_added_to_website:decision==='accepted'&&Boolean(publicClientId),
   public_client_id:publicClientId});
});