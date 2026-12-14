import { createClient } from 'npm:@supabase/supabase-js@2';
const CORS = {'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, x-client-info, apikey, content-type','Access-Control-Allow-Methods':'POST, OPTIONS'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...CORS,'Content-Type':'application/json'}});
function publicKey(){const raw=Deno.env.get('SUPABASE_PUBLISHABLE_KEYS');if(raw){try{const keys=JSON.parse(raw);if(keys.default)return keys.default;}catch{/* use legacy key */}}return Deno.env.get('SUPABASE_ANON_KEY');}
async function hash(s:string){const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s));return Array.from(new Uint8Array(d),b=>b.toString(16).padStart(2,'0')).join('');}
function token(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,'0')).join('');}
const ADMIN='5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7';
Deno.serve(async req=>{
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
 const c=body?.client||{},a=body?.agreement||{};
 const business=String(c.business_name||'').trim(),contact=String(c.contact_name||'').trim(),email=String(c.email||'').trim().toLowerCase(),phone=String(c.phone||'').trim();
 let terms=String(a.body||'').trim(),templateId:string|null=null;
 if(a.template_id){
   const {data:template,error:templateError}=await admin.from('client_agreement_templates').select('id,body_html').eq('id',a.template_id).eq('is_active',true).maybeSingle();
   if(templateError||!template)return json({error:'Saved master agreement template was not found or is inactive.'},400);
   terms=String(template.body_html||'').trim();templateId=template.id;
 }
 if(!business||!contact||!email||!phone||!terms)return json({error:'Business, contact, email, mobile and agreement terms are required.'},400);
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return json({error:'Enter a valid email.'},400);
 if(terms.length>60000)return json({error:'Agreement text is too long.'},400);
 const admin=createClient(url,sk,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:existing}=await admin.from('portal_clients').select('id').eq('email',email).maybeSingle();
 if(existing)return json({error:'This email already has a portal client record. Reuse that client or renew its invitation.'},409);
 const packageData={package_name:String(c.package_name||''),package_price:c.package_price??null,package_frequency:String(c.package_frequency||'monthly'),package_details:c.package_details||{},service_start_date:c.service_start_date||null,service_end_date:c.service_end_date||null};
 const {data:client,error:clientError}=await admin.from('portal_clients').insert({business_name:business,contact_name:contact,email,phone,address:c.address||null,instagram_handle:c.instagram_handle||null,package_name:packageData.package_name||null,package_price:packageData.package_price,package_frequency:packageData.package_frequency,package_details:packageData.package_details,service_start_date:packageData.service_start_date,service_end_date:packageData.service_end_date,status:'invited',created_by:user.id}).select('id').single();
 if(clientError||!client)return json({error:clientError?.message||'Could not create client.'},400);
 const number='RD-'+new Date().getFullYear()+'-'+crypto.randomUUID().slice(0,8).toUpperCase();
 const rows:Record<string,string>={client_name:contact,business_name:business,email,phone,address:String(c.address||''),package_name:packageData.package_name,package_price:packageData.package_price==null?'':'₹'+Number(packageData.package_price).toLocaleString('en-IN'),package_frequency:packageData.package_frequency,deliverables:Array.isArray(packageData.package_details.deliverables)?packageData.package_details.deliverables.join('\n• '):'',start_date:String(packageData.service_start_date||''),end_date:String(packageData.service_end_date||'')};
 let filled=terms;
 for(const [k,v] of Object.entries(rows))filled=filled.replaceAll('{{'+k+'}}',v);
 const snapshot='ROYAL DIGITAL SERVICE AGREEMENT\n'+number+'\n\nCLIENT DETAILS\nClient Name: '+contact+'\nBusiness: '+business+'\nEmail: '+email+'\nMobile: '+phone+'\nAddress: '+(c.address||'—')+'\n\nPACKAGE DETAILS\nPackage: '+(packageData.package_name||'As agreed')+'\nPrice: '+(rows.package_price||'As agreed')+'\nBilling: '+packageData.package_frequency+'\nDeliverables: '+(rows.deliverables||'As detailed below')+'\nService Period: '+(rows.start_date||'—')+' to '+(rows.end_date||'—')+'\n\nTERMS & CONDITIONS\n'+filled;
 const {data:agreement,error:agreementError}=await admin.from('client_agreements').insert({portal_client_id:client.id,template_id:templateId,agreement_number:number,title:String(a.title||'Royal Digital Service Agreement'),status:'invited',client_name_snapshot:contact,client_email_snapshot:email,client_phone_snapshot:phone,package_snapshot:packageData,agreement_html_snapshot:snapshot,invited_at:new Date().toISOString(),created_by:user.id}).select('id').single();
 if(agreementError||!agreement){await admin.from('portal_clients').delete().eq('id',client.id);return json({error:agreementError?.message||'Could not create agreement.'},400);}
 const inviteToken=token(),expires=new Date(Date.now()+7*86400000).toISOString();
 const {error:inviteError}=await admin.from('client_invites').insert({portal_client_id:client.id,agreement_id:agreement.id,invite_email:email,token_hash:await hash(inviteToken),expires_at:expires,created_by:user.id});
 if(inviteError){await admin.from('client_agreements').delete().eq('id',agreement.id);await admin.from('portal_clients').delete().eq('id',client.id);return json({error:inviteError.message},400);}
 await admin.from('client_agreement_events').insert([{agreement_id:agreement.id,event_type:'created',actor_user_id:user.id},{agreement_id:agreement.id,event_type:'invited',actor_user_id:user.id,event_details:{expires_at:expires}}]);
 const base=(Deno.env.get('CLIENT_PORTAL_URL')||'https://www.royaldigitalindia.com/client-portal/').replace(/\/+$/,'/');
 return json({success:true,agreement_number:number,invite_url:base+'/?invite='+inviteToken,expires_at:expires});
});