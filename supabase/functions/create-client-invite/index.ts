import { createClient } from 'npm:@supabase/supabase-js@2';
const CORS = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...CORS,'Content-Type':'application/json'}});
const ADMIN='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7';
const MANUAL_TERMS: string[] = ["The project will start only after receiving the agreed advance payment.","The scope is limited to the services mentioned in this agreement. Any additional work will be charged separately.","The client must provide all required content (images, logos, videos, product details, etc.) on time. Delays may extend the timeline.","The client is responsible for necessary copyrights, trademarks and permissions for the provided materials.","The client must review and approve designs, videos and other deliverables within 6 hours. If no response is received, it may be treated as approved.","Minor revisions are included as agreed in the package. Additional revisions or major changes will be charged separately.","Advertising budgets (Meta, Google, YouTube, etc.) are separate from the agency service fee unless mentioned in writing.","Royal Digital does not guarantee specific sales, leads, followers, engagement or rankings, as results depend on multiple external factors.","Monthly service fees must be paid on or before the agreed due date. Delayed payments may result in suspension of services.","Completed creative assets remain the property of Royal Digital until full payment is received.","Either party may terminate this agreement with 30 days' written notice. Outstanding dues must be cleared before handover.","For any outstation shoot, inform Royal Digital at least 1–2 days in advance. All travel, accommodation, food and other applicable expenses shall be borne by the client."];
function publicKey(){const raw=Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');if(raw){try{const keys=JSON.parse(raw);if(keys.default)return keys.default;}catch{/* use legacy key */}}return Deno.env.get('SUPABASE_ANON_KEY');}
async function hash(value:string){const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value));return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');}
function token(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('');}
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
 const admin=createClient(url,sk,{auth:{persistSession:false,autoRefreshToken:false}});
 const c=body?.client||{},a=body?.agreement||{};
 const business=String(c.business_name||'').trim(),contact=String(c.contact_name||'').trim(),email=String(c.email||'').trim().toLowerCase(),phone=String(c.phone||'').trim();
 const isStructuredPlan=a?.plan?.schema==='rd-monthly-content-plan-v1';
 let terms=String(a.body||'').trim(),templateId:string|null=null;
 if(a.template_id&&!isStructuredPlan){
   const {data:template,error:templateError}=await admin.from('client_agreement_templates').select('id,body_html').eq('id',a.template_id).eq('is_active',true).maybeSingle();
   if(templateError||!template)return json({error:'Saved master agreement template was not found or is inactive.'},400);
   terms=String(template.body_html||'').trim();templateId=template.id;
 }
 let plan:any=null;
 if(isStructuredPlan){
   const input=a.plan,reelsCount=Number(input.reelsCount),postsCount=Number(input.postsCount),fee=Number(input.fee);
   if(!Number.isInteger(reelsCount)||reelsCount<0||reelsCount>15||!Number.isInteger(postsCount)||postsCount<0||postsCount>15||reelsCount+postsCount===0)return json({error:'Reel and post counts must be whole numbers between 0 and 15, with at least one deliverable.'},400);
   if(!Number.isFinite(fee)||fee<0)return json({error:'Plan fee must be a valid non-negative amount.'},400);
   const billingFrequency=['monthly','one_time','custom'].includes(String(input.billingFrequency))?String(input.billingFrequency):'monthly';
   const clientType=input.clientType==='multiple'?'multiple':'single';
   const childOutlets=cleanLines(input.childOutlets,100);
   if(clientType==='multiple'&&childOutlets.length===0)return json({error:'Add at least one child outlet for a Multiple client.'},400);
   if(new Set(childOutlets.map((item:string)=>item.toLowerCase())).size!==childOutlets.length)return json({error:'Child outlet names must be unique.'},400);
   const videoDetailMode=input.videoDetailMode==='not_required'?'not_required':'required';
   const postDetailMode=input.postDetailMode==='not_required'?'not_required':'required';
   const videoConcepts=videoDetailMode==='not_required'?(reelsCount?['As per mutual requirements']:[]):cleanLines(input.videoConcepts);
   const postConcepts=postDetailMode==='not_required'?(postsCount?['As per mutual requirements']:[]):cleanLines(input.postConcepts);
   plan={schema:'rd-monthly-content-plan-v1',clientType,childOutlets,packageName:String(input.packageName||'Monthly Content Plan').trim().slice(0,100),month:String(input.month||'').trim(),year:Number(input.year)||null,monthLabel:String(input.monthLabel||'').trim(),billingFrequency,reelsCount,postsCount,fee,videoDetailMode,postDetailMode,videoConcepts,postConcepts,objectives:cleanLines(input.objectives,8),notes:String(input.notes||'').trim().slice(0,2000),serviceStartDate:input.serviceStartDate||null,serviceEndDate:input.serviceEndDate||null};
   if(videoDetailMode==='required'&&plan.videoConcepts.length!==reelsCount)return json({error:'Please add a title for every selected reel.'},400);
   if(postDetailMode==='required'&&plan.postConcepts.length!==postsCount)return json({error:'Please add a title for every selected creative post.'},400);
   if(plan.objectives.length===0)return json({error:'Add at least one campaign objective. It will appear on Page 1.'},400);
   if(plan.videoConcepts.some((item:string)=>item.length>370))return json({error:'A reel title or description is too long.'},400);
   if(plan.postConcepts.some((item:string)=>item.length>370))return json({error:'A post title or description is too long.'},400);
 }
 let planTerms=MANUAL_TERMS;
 if(isStructuredPlan){
   const {data:activeTerms,error:activeTermsError}=await admin.from('client_agreement_templates').select('id,body_html').eq('is_active',true).order('version',{ascending:false}).limit(1).maybeSingle();
   if(activeTermsError)return json({error:'Could not load the active master agreement terms.'},500);
   if(activeTerms){
     const activeLines=String(activeTerms.body_html||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
     if(activeLines.length)planTerms=activeLines;
     templateId=activeTerms.id;
   }
 }
 if(!business||!contact||!email||!phone||(!isStructuredPlan&&!terms))return json({error:'Business, contact, email, mobile and agreement terms are required.'},400);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:'Enter a valid email.'},400);
 if(terms.length>60000)return json({error:'Agreement text is too long.'},400);
 const existingClientId=String(body?.existing_portal_client_id||'').trim();
 const publicClientId=Number(body?.public_client_id)||null;
 let existingClient:any=null;
 if(publicClientId){
   const {data:publicClient,error:publicClientError}=await admin.from('clients').select('id,name').eq('id',publicClientId).maybeSingle();
   if(publicClientError||!publicClient)return json({error:'The selected Our Clients entry could not be found.'},404);
 }
 if(existingClientId){
   const {data,error}=await admin.from('portal_clients').select('id,business_name,contact_name,email,phone,address,instagram_handle,public_client_id,status').eq('id',existingClientId).maybeSingle();
   if(error||!data)return json({error:'The selected existing client could not be found.'},404);
   existingClient=data;
   if(publicClientId&&Number(existingClient.public_client_id||0)!==publicClientId)return json({error:'The selected portal profile is not linked to this Our Clients entry.'},400);
   if(String(existingClient.email||'').toLowerCase()!==email)return json({error:'The selected client email does not match the agreement email.'},400);
   if(existingClient.status==='closed')return json({error:'This client is closed. Reopen the client before creating a new agreement.'},400);
 }else{
   const {data:duplicate}=await admin.from('portal_clients').select('id').eq('email',email).maybeSingle();
   if(duplicate)return json({error:'This email already has a portal client record. Choose Existing Client to create another agreement.'},409);
 }
 const packageData=plan?{
   package_name:plan.packageName,package_price:plan.fee,package_frequency:plan.billingFrequency,
   package_details:{deliverables:['Video Content (Reels): '+plan.reelsCount,'Creative Posts: '+plan.postsCount,...plan.videoConcepts,...plan.postConcepts],plan},
   service_start_date:plan.serviceStartDate,service_end_date:plan.serviceEndDate
 }:{
   package_name:String(c.package_name||''),package_price:c.package_price??null,package_frequency:String(c.package_frequency||'monthly'),package_details:c.package_details||{},service_start_date:c.service_start_date||null,service_end_date:c.service_end_date||null
 };
 let client:any=existingClient;
 let createdNewClient=false;
 if(existingClient){
   const {data:updatedClient,error:clientUpdateError}=await admin.from('portal_clients').update({
     business_name:business,contact_name:contact,phone,address:c.address||null,instagram_handle:c.instagram_handle||null,
     package_name:packageData.package_name||null,package_price:packageData.package_price,package_frequency:packageData.package_frequency,
     package_details:packageData.package_details,service_start_date:packageData.service_start_date,service_end_date:packageData.service_end_date,
     status:existingClient.status==='active'?'active':'invited',updated_at:new Date().toISOString()
   }).eq('id',existingClient.id).select('id').single();
   if(clientUpdateError||!updatedClient)return json({error:clientUpdateError?.message||'Could not update the selected client profile.'},400);
   client=updatedClient;
 }else{
   const {data:newClient,error:clientError}=await admin.from('portal_clients').insert({
     business_name:business,contact_name:contact,email,phone,address:c.address||null,instagram_handle:c.instagram_handle||null,
     public_client_id:publicClientId,
     package_name:packageData.package_name||null,package_price:packageData.package_price,package_frequency:packageData.package_frequency,
     package_details:packageData.package_details,service_start_date:packageData.service_start_date,service_end_date:packageData.service_end_date,
     status:'invited',created_by:user.id
   }).select('id').single();
   if(clientError||!newClient)return json({error:clientError?.message||'Could not create client.'},400);
   client=newClient;createdNewClient=true;
 }
 const number='RD-'+new Date().getFullYear()+'-'+crypto.randomUUID().slice(0,8).toUpperCase();
 let snapshot:string;
 if(plan){
   snapshot='RD_CONTENT_PLAN_V1\n'+JSON.stringify({
     schema:'rd-monthly-content-plan-v1',agreementNumber:number,
     client:{businessName:business,contactName:contact,email,phone,address:String(c.address||''),instagramHandle:String(c.instagram_handle||'')},
     plan,terms:planTerms,
     branding:{agencyName:'Royal Digital',location:'Bijapur',phoneNumbers:['7019006750','9900644575'],instagram:'@royal_digital_26',website:'royaldigitalindia.com'}
   });
 }else{
   const rows:Record<string,string>={client_name:contact,business_name:business,email,phone,address:String(c.address||''),package_name:packageData.package_name,package_price:packageData.package_price==null?'':'₹'+Number(packageData.package_price).toLocaleString('en-IN'),package_frequency:packageData.package_frequency,deliverables:Array.isArray(packageData.package_details.deliverables)?packageData.package_details.deliverables.join('\n• '):'',start_date:String(packageData.service_start_date||''),end_date:String(packageData.service_end_date||'')};
   let filled=terms;for(const [key,value] of Object.entries(rows))filled=filled.replaceAll('{{'+key+'}}',value);
   snapshot='ROYAL DIGITAL SERVICE AGREEMENT\n'+number+'\n\nCLIENT DETAILS\nClient Name: '+contact+'\nBusiness: '+business+'\nEmail: '+email+'\nMobile: '+phone+'\nAddress: '+(c.address||'—')+'\n\nPACKAGE DETAILS\nPackage: '+(packageData.package_name||'As agreed')+'\nPrice: '+(rows.package_price||'As agreed')+'\nBilling: '+packageData.package_frequency+'\nDeliverables: '+(rows.deliverables||'As detailed below')+'\nService Period: '+(rows.start_date||'—')+' to '+(rows.end_date||'—')+'\n\nTERMS & CONDITIONS\n'+filled;
 }
 const {data:agreement,error:agreementError}=await admin.from('client_agreements').insert({
   portal_client_id:client.id,template_id:templateId,agreement_number:number,
   title:String(a.title||'Royal Digital Service Agreement'),status:'invited',
   client_name_snapshot:contact,client_email_snapshot:email,client_phone_snapshot:phone,
   package_snapshot:packageData,agreement_html_snapshot:snapshot,invited_at:new Date().toISOString(),created_by:user.id
 }).select('id').single();
 if(agreementError||!agreement){if(createdNewClient)await admin.from('portal_clients').delete().eq('id',client.id);return json({error:agreementError?.message||'Could not create agreement.'},400);}
 const inviteToken=token(),expires=new Date(Date.now()+7*86400000).toISOString();
 const {error:inviteError}=await admin.from('client_invites').insert({portal_client_id:client.id,agreement_id:agreement.id,invite_email:email,token_hash:await hash(inviteToken),expires_at:expires,created_by:user.id});
 if(inviteError){await admin.from('client_agreements').delete().eq('id',agreement.id);if(createdNewClient)await admin.from('portal_clients').delete().eq('id',client.id);return json({error:inviteError.message},400);}
 await admin.from('client_agreement_events').insert([{agreement_id:agreement.id,event_type:'created',actor_user_id:user.id},{agreement_id:agreement.id,event_type:'invited',actor_user_id:user.id,event_details:{expires_at:expires}}]);
 const configuredRoot=new URL(Deno.env.get('CLIENT_PORTAL_URL')||'https://www.royaldigitalindia.com');
 configuredRoot.pathname='/client';configuredRoot.search='';configuredRoot.hash='';
 const configuredBase=configuredRoot.toString().replace(/\/$/,'');
 const previewOrigin=String(body?.portal_origin||'').trim();
 const isRoyalDigitalPreview=/^https:\/\/(?:[a-f0-9]{8}|feature-client-portal-founda)\.royal-digital-website\.pages\.dev$/i.test(previewOrigin);
 const base=isRoyalDigitalPreview?previewOrigin.replace(/\/+$/,'')+'/client':configuredBase;
 return json({success:true,agreement_number:number,invite_url:base+'?invite='+inviteToken,expires_at:expires});
});
