import { createClient } from 'npm:@supabase/supabase-js@2';
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...CORS,'Content-Type':'application/json'}});
const ADMIN='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7';
function publicKey(){const raw=Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');if(raw){try{const keys=JSON.parse(raw);if(keys.default)return keys.default;}catch{/* use legacy key */}}return Deno.env.get('SUPABASE_ANON_KEY');}
function cleanLines(value:unknown,limit=16):string[]{if(!Array.isArray(value))return[];return value.map(item=>String(item||'').trim()).filter(Boolean).slice(0,limit);}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:CORS});
 if(req.method!=='POST')return json({error:'Method not allowed.'},405);
 const url=Deno.env.get('SUPABASE_URL'),pk=publicKey(),sk=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!pk||!sk)return json({error:'Server Supabase credentials are not configured.'},500);
 const jwt=(req.headers.get('Authorization')||'').replace(/^Bearer\s+/i,'');
 if(!jwt)return json({error:'Admin sign-in required.'},401);
 const auth=createClient(url,pk,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error:authError}=await auth.auth.getUser(jwt);
 if(authError||!user||user.id!==ADMIN)return json({error:'Not authorised.'},403);
 let body:any;try{body=await req.json();}catch{return json({error:'Invalid request.'},400);}
 const clientId=String(body?.portal_client_id||'').trim(),agreementId=String(body?.agreement_id||'').trim();
 const c=body?.client||{},a=body?.agreement||{},input=a?.plan||{};
 if(!clientId||!agreementId||input.schema!=='rd-monthly-content-plan-v1')return json({error:'Existing client, agreement and content plan are required.'},400);
 const business=String(c.business_name||'').trim(),contact=String(c.contact_name||'').trim(),email=String(c.email||'').trim().toLowerCase(),phone=String(c.phone||'').trim();
 if(!business||!contact||!email||!phone)return json({error:'Business, contact name, email and mobile are required.'},400);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:'Enter a valid email.'},400);
 const reelsCount=Number(input.reelsCount),postsCount=Number(input.postsCount),fee=Number(input.fee);
 if(!Number.isInteger(reelsCount)||reelsCount<0||reelsCount>15||!Number.isInteger(postsCount)||postsCount<0||postsCount>15||reelsCount+postsCount===0)return json({error:'Reel and post counts must be between 0 and 15, with at least one deliverable.'},400);
 if(!Number.isFinite(fee)||fee<0)return json({error:'Plan fee must be a valid non-negative amount.'},400);
 const plan={
  schema:'rd-monthly-content-plan-v1',packageName:String(input.packageName||'Monthly Content Plan').trim().slice(0,100),
  month:String(input.month||'').trim(),year:Number(input.year)||null,monthLabel:String(input.monthLabel||'').trim(),
  billingFrequency:['monthly','one_time','custom'].includes(String(input.billingFrequency))?String(input.billingFrequency):'monthly',
  reelsCount,postsCount,fee,videoConcepts:cleanLines(input.videoConcepts,15),postConcepts:cleanLines(input.postConcepts,15),
  objectives:cleanLines(input.objectives,6),notes:String(input.notes||'').trim().slice(0,2000),
  serviceStartDate:input.serviceStartDate||null,serviceEndDate:input.serviceEndDate||null
 };
 if(plan.videoConcepts.length!==reelsCount)return json({error:'Please add a title for every selected reel.'},400);
 if(plan.postConcepts.length!==postsCount)return json({error:'Please add a title for every selected creative post.'},400);
 if(!plan.objectives.length)return json({error:'Add at least one campaign objective. It will appear on Page 1.'},400);
 if(plan.videoConcepts.some(x=>x.length>370)||plan.postConcepts.some(x=>x.length>370))return json({error:'A reel or post title/description is too long.'},400);
 const admin=createClient(url,sk,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:client,error:clientFetchError}=await admin.from('portal_clients').select('*').eq('id',clientId).maybeSingle();
 if(clientFetchError||!client)return json({error:'The existing client record was not found.'},404);
 if(client.email!==email)return json({error:'The email on an existing client account cannot be changed. Keep the same login email.'},409);
 const {data:agreement,error:agreementFetchError}=await admin.from('client_agreements').select('*').eq('id',agreementId).eq('portal_client_id',clientId).maybeSingle();
 if(agreementFetchError||!agreement)return json({error:'The existing agreement was not found for this client.'},404);
 if(agreement.status!=='invited'||agreement.accepted_at||agreement.pdf_storage_path)return json({error:'This agreement is no longer editable because it has been viewed, accepted or has a saved PDF. Do not overwrite an agreement already under client review.'},409);
 const {data:account,error:accountError}=await admin.from('client_accounts').select('id,verified_email').eq('portal_client_id',clientId).maybeSingle();
 if(accountError)return json({error:'Could not verify the linked client login.'},500);
 if(account&&account.verified_email!==email)return json({error:'The linked Google login email does not match this client record.'},409);
 const {data:activeTerms,error:termsError}=await admin.from('client_agreement_templates').select('id,body_html').eq('is_active',true).order('version',{ascending:false}).limit(1).maybeSingle();
 if(termsError)return json({error:'Could not load the active master agreement terms.'},500);
 let terms=[
  'The project will start only after receiving the agreed advance payment.',
  'The scope is limited to the services mentioned in this agreement. Any additional work will be charged separately.',
  'The client must provide all required content (images, logos, videos, product details, etc.) on time. Delays may extend the timeline.',
  'The client is responsible for necessary copyrights, trademarks and permissions for the provided materials.',
  'The client must review and approve designs, videos and other deliverables within 6 hours. If no response is received, it may be treated as approved.',
  'Minor revisions are included as agreed in the package. Additional revisions or major changes will be charged separately.',
  'Advertising budgets (Meta, Google, YouTube, etc.) are separate from the agency service fee unless mentioned in writing.',
  'Royal Digital does not guarantee specific sales, leads, followers, engagement or rankings, as results depend on multiple external factors.',
  'Monthly service fees must be paid on or before the agreed due date. Delayed payments may result in suspension of services.',
  'Completed creative assets remain the property of Royal Digital until full payment is received.',
  "Either party may terminate this agreement with 30 days' written notice. Outstanding dues must be cleared before handover.",
  'For any outstation shoot, inform Royal Digital at least 1–2 days in advance. All travel, accommodation, food and other applicable expenses shall be borne by the client.'
 ];
 if(activeTerms?.body_html){const rows=String(activeTerms.body_html).split(/\r?\n/).map(x=>x.trim()).filter(Boolean);if(rows.length)terms=rows;}
 const packageData={
  package_name:plan.packageName,package_price:plan.fee,package_frequency:plan.billingFrequency,
  package_details:{deliverables:['Video Content (Reels): '+plan.reelsCount,'Creative Posts: '+plan.postsCount,...plan.videoConcepts,...plan.postConcepts],plan},
  service_start_date:plan.serviceStartDate,service_end_date:plan.serviceEndDate
 };
 const now=new Date().toISOString();
 const snapshot='RD_CONTENT_PLAN_V1\n'+JSON.stringify({
  schema:'rd-monthly-content-plan-v1',agreementNumber:agreement.agreement_number,
  client:{businessName:business,contactName:contact,email,phone,address:String(c.address||''),instagramHandle:String(c.instagram_handle||'')},
  plan,terms,branding:{agencyName:'Royal Digital',location:'Bijapur',phoneNumbers:['7019006750','9900644575'],instagram:'@royal_digital_26',website:'royaldigitalindia.com'}
 });
 const agreementUpdate=await admin.from('client_agreements').update({
  template_id:activeTerms?.id||agreement.template_id,title:String(a.title||'Royal Digital Month Content Plan & Service Agreement'),
  client_name_snapshot:contact,client_email_snapshot:email,client_phone_snapshot:phone,
  package_snapshot:packageData,agreement_html_snapshot:snapshot,updated_at:now
 }).eq('id',agreementId).eq('status','invited').is('accepted_at',null).select('id').maybeSingle();
 if(agreementUpdate.error||!agreementUpdate.data)return json({error:agreementUpdate.error?.message||'Agreement is no longer editable. Refresh the admin panel and retry.'},409);
 const clientUpdate=await admin.from('portal_clients').update({
  business_name:business,contact_name:contact,phone,address:c.address||null,instagram_handle:c.instagram_handle||null,
  package_name:packageData.package_name,package_price:packageData.package_price,
  package_frequency:packageData.package_frequency,package_details:packageData.package_details,
  service_start_date:packageData.service_start_date,service_end_date:packageData.service_end_date,updated_at:now
 }).eq('id',clientId).eq('email',email).select('id').maybeSingle();
 if(clientUpdate.error||!clientUpdate.data){
  await admin.from('client_agreements').update({
   template_id:agreement.template_id,title:agreement.title,client_name_snapshot:agreement.client_name_snapshot,
   client_email_snapshot:agreement.client_email_snapshot,client_phone_snapshot:agreement.client_phone_snapshot,
   package_snapshot:agreement.package_snapshot,agreement_html_snapshot:agreement.agreement_html_snapshot,
   updated_at:new Date().toISOString()
  }).eq('id',agreementId);
  return json({error:'Agreement update was rolled back because the client profile could not be updated.'+(clientUpdate.error?' '+clientUpdate.error.message:'')},400);
 }
 return json({
  success:true,agreement_number:agreement.agreement_number,client_email:email,
  client_account_linked:Boolean(account),
  message:account?'Existing client login retained. Ask the client to sign in and refresh the portal to see the revised agreement.':'Existing client record updated. No new invitation was created.'
 });
});
