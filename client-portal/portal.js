/* Royal Digital Client Portal */
(() => {
  'use strict';
  const SUPABASE_URL = 'https://kwczmrtgzuijunwkvkej.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_-O2kws00bL8L1nXiCVOlag_zhVa9mac';
  const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const $ = id => document.getElementById(id);
  let busy = false;
  const state = { mode:'signin', inviteToken:new URLSearchParams(location.search).get('invite'), clientId:null, agreements:[], activeAgreement:null, branches:[], reports:[], selectedBranch:'all' };
  $('year').textContent = new Date().getFullYear();
  // Original working invitation flow: keep the invite only in this tab's session.
  const originalInvite = state.inviteToken || sessionStorage.getItem('rd_client_invite');
  state.inviteToken = originalInvite;
  if (originalInvite) {
    sessionStorage.setItem('rd_client_invite', originalInvite);
    $('inviteNotice').classList.remove('hidden');
    $('inviteNotice').textContent = 'Use the exact email address that received your Royal Digital agreement invitation.';
    $('modeToggle').classList.remove('hidden');
  } else {
    $('modeToggle').classList.add('hidden');
    $('authModeText').textContent = 'Client accounts are created through a Royal Digital invitation link.';
  }
  function msg(id, text, error) { $(id).textContent=text||''; $(id).style.color=error?'var(--red)':'var(--gold)'; }
  function redirectUrl() {
    const u = new URL('/client', location.origin);
    if (state.inviteToken) u.searchParams.set('invite', state.inviteToken);
    return u.toString();
  }
  function setMode(mode) {
    state.mode=mode;
    const signup=mode==='signup';
    $('confirmWrap').classList.toggle('hidden',!signup);
    $('emailSubmit').textContent=signup?'Create account':'Sign in';
    $('authModeText').textContent=signup?'Already registered?':'New to the portal?';
    $('modeToggle').textContent=signup?'Sign in':'Create account';
    $('password').autocomplete=signup?'new-password':'current-password';
    msg('authMessage','',false);
  }
  $('modeToggle').addEventListener('click',()=>setMode(state.mode==='signin'?'signup':'signin'));
  $('googleBtn').addEventListener('click',async()=>{
    msg('authMessage','Opening Google sign-in…',false);
    const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:redirectUrl(),queryParams:{prompt:'select_account'}}});
    if(error) msg('authMessage',error.message,true);
  });
  $('authForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const email=$('email').value.trim().toLowerCase(), password=$('password').value;
    msg('authMessage',state.mode==='signup'?'Creating account…':'Signing in…',false);
    if(state.mode==='signup') {
      if(password!==$('confirmPassword').value) return msg('authMessage','Passwords do not match.',true);
      const {data,error}=await supabase.auth.signUp({email,password,options:{emailRedirectTo:redirectUrl()}});
      if(error) return msg('authMessage',error.message,true);
      if(!data.session) return msg('authMessage','Account created. Verify your email, then return to this invitation link and sign in.',false);
    } else {
      const {error}=await supabase.auth.signInWithPassword({email,password});
      if(error) return msg('authMessage',error.message,true);
    }
    await afterAuth();
  });
  async function callFunction(name,body) {
    const {data,error}=await supabase.functions.invoke(name,{body});
    if(error) throw new Error(error.message||('Could not call '+name));
    if(data&&data.error) throw new Error(data.error);
    return data;
  }
  async function afterAuth() {
    if(busy) return;
    busy=true;
    try {
      const {data:{user},error}=await supabase.auth.getUser();
      if(error||!user) return msg('authMessage','Please sign in again.',true);
      const token=state.inviteToken||new URLSearchParams(location.search).get('invite')||sessionStorage.getItem('rd_client_invite');
      if(token) {
        try {
          await callFunction('complete-client-registration',{invite_token:token});
          sessionStorage.removeItem('rd_client_invite'); state.inviteToken=null;
          history.replaceState({},'',location.pathname);
        } catch(e) { return msg('authMessage','Invitation registration: '+e.message,true); }
      }
      await loadDashboard(user);
    } finally { busy=false; }
  }
  async function loadDashboard(user) {
    $('authView').classList.add('hidden'); $('dashboardView').classList.remove('hidden');
    $('welcomeTitle').textContent='Welcome, '+(user.user_metadata?.full_name||user.email?.split('@')[0]||'Client');
    $('welcomeSub').textContent=user.email||'';
    const {data:account,error:accountError}=await supabase.from('client_accounts').select('portal_client_id').eq('auth_user_id',user.id).maybeSingle();
    if(accountError||!account) {
      $('accountStatus').textContent='Pending';
      $('agreementsList').innerHTML='<div class="empty-state">Your client account is not linked yet. Open your invitation using the invited email address.</div>';
      $('reportsList').innerHTML='<div class="empty-state">Reports will appear here after your account is activated.</div>';
      return;
    }
    state.clientId=account.portal_client_id;
    const [p,a,r,b]=await Promise.all([
      supabase.from('portal_clients').select('business_name,contact_name,status').eq('id',state.clientId).single(),
      supabase.from('client_agreements').select('id,title,agreement_number,status,created_at,accepted_at,pdf_storage_path,agreement_html_snapshot,client_name_snapshot,client_phone_snapshot').eq('portal_client_id',state.clientId).order('created_at',{ascending:false}),
      supabase.from('client_reports').select('id,title,period_start,period_end,storage_path,file_name,branch_id').eq('portal_client_id',state.clientId).eq('status','published').order('period_start',{ascending:false}),
      supabase.from('client_branches').select('id,branch_name,address,phone,instagram_handle,status,display_order').eq('portal_client_id',state.clientId).order('display_order').order('branch_name')
    ]);
    if(p.error) return msg('dashboardMessage',p.error.message,true);
    if(a.error) return msg('dashboardMessage',a.error.message,true);
    if(r.error) return msg('dashboardMessage',r.error.message,true);
    if(b.error) return msg('dashboardMessage',b.error.message,true);
    $('welcomeTitle').textContent=p.data.business_name||p.data.contact_name||'Your dashboard';
    $('welcomeSub').textContent=(p.data.contact_name||'')+' · '+user.email;
    $('accountStatus').textContent=p.data.status||'Active';
    state.agreements=a.data||[];
    state.branches=b.data||[];
    state.reports=r.data||[];
    state.selectedBranch='all';
    $('agreementCount').textContent=state.agreements.length;
    $('reportCount').textContent=state.reports.length;
    renderBranches();
    renderAgreements(); renderReports(filteredReports());
  }
  function esc(s) { return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function filteredReports(){
    if(state.selectedBranch==='all')return state.reports;
    return state.reports.filter(r=>!r.branch_id||r.branch_id===state.selectedBranch);
  }
  function renderBranches(){
    const select=$('branchFilter'),host=$('branchesList');
    if(!select||!host)return;
    const active=state.branches.filter(x=>x.status==='active');
    select.innerHTML='<option value="all">All Branches</option>'+active.map(x=>'<option value="'+esc(x.id)+'">'+esc(x.branch_name)+'</option>').join('');
    select.value=state.selectedBranch;
    host.innerHTML='<article class="branch-card main-business-card"><span class="branch-card-kicker">MAIN CLIENT PANEL · COMBINED OVERVIEW</span><strong>'+esc($('welcomeTitle').textContent||'Main Business')+'</strong><span>All child business panels and combined reports</span></article>' + (active.length?active.map(x=>'<article class="branch-card"><span class="branch-card-kicker">CHILD BUSINESS / LOCATION</span><strong>'+esc(x.branch_name)+'</strong>'+(x.address?'<span>'+esc(x.address)+'</span>':'')+(x.phone?'<span>'+esc(x.phone)+'</span>':'')+(x.instagram_handle?'<span>'+esc(x.instagram_handle)+'</span>':'')+'</article>').join(''):'<div class="empty-state">Your child business panels will appear here once Royal Digital maps them.</div>');
    $('branchesPanel').classList.remove('hidden');
  }
  $('branchFilter')?.addEventListener('change',()=>{
    state.selectedBranch=$('branchFilter').value;
    renderReports(filteredReports());
    $('reportCount').textContent=filteredReports().length;
  });

  const PLAN_SNAPSHOT_PREFIX='RD_CONTENT_PLAN_V1\n';
  function parsePlanSnapshot(value){
    const raw=String(value||'');
    if(!raw.startsWith(PLAN_SNAPSHOT_PREFIX))return null;
    try{return JSON.parse(raw.slice(PLAN_SNAPSHOT_PREFIX.length));}catch(_){return null;}
  }
  function htmlEscape(value){return esc(value==null?'':value);}
  function moneyINR(value){
    const amount=Number(value||0);
    return '₹'+amount.toLocaleString('en-IN',{maximumFractionDigits:0});
  }
  function conceptRows(items,count){
    const total=Math.max(0,Math.min(15,Number(count)||0));
    if(!total)return '<tr><td class="rd-no">—</td><td><strong>Not included in this plan</strong></td></tr>';
    let html='';
    for(let i=0;i<total;i++){
      const value=String((items||[])[i]||'To be finalised with the Client');
      const parts=value.split('|');
      const heading=parts.shift().trim()||'Content Concept';
      const detail=parts.join('|').trim();
      html+='<tr><td class="rd-no">'+String(i+1).padStart(2,'0')+'</td><td><strong>'+htmlEscape(heading)+'</strong>'+(detail?'<span>'+htmlEscape(detail)+'</span>':'')+'</td></tr>';
    }
    return html;
  }
  function rdIcon(kind){
    const paths={
      pin:'<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
      instagram:'<rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="18" cy="6" r=".8" fill="currentColor" stroke="none"/>',
      calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18"/>',
      video:'<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3"/>',
      image:'<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m21 15-5-5L5 20"/>',
      target:'<circle cx="11" cy="13" r="8"/><circle cx="11" cy="13" r="4"/><path d="m21 3-9 9m4-9h5v5"/>',
      layers:'<path d="m12 3 9 5-9 5-9-5 9-5Z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
      phone:'<path d="M7 3h10a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z"/><path d="M10 18h4"/>',
      globe:'<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a15 15 0 0 1 0 18M12 3a15 15 0 0 0 0 18"/>',
      rupee:'<path d="M5 4h14M5 9h14M7 4c7 0 7 9 0 9h-2l9 7"/>'
    };
    return '<svg class="rd-icon" viewBox="0 0 24 24" aria-hidden="true">'+(paths[kind]||paths.target)+'</svg>';
  }
  function renderPlanPages(model,acceptance,wrapperClass,agreementIssuedAt){
    const client=model.client||{},plan=model.plan||{},terms=Array.isArray(model.terms)?model.terms:[];
    const branding=model.branding||{};
    const logo=htmlEscape(location.origin+'/royal-full-logo.png');
    const footerLogo=htmlEscape(location.origin+'/royal-horizontal.png');
    const monthLabel=plan.monthLabel||plan.packageName||'Content Plan';
    const objectives=(plan.objectives||[]).length?(plan.objectives||[]).slice(0,6):['Content will be planned in consultation with the Client.'];
    const objectiveHtml=objectives.map(x=>'<li>'+htmlEscape(x)+'</li>').join('');
    const accepted=Boolean(acceptance&&acceptance.name);
    const acceptedDate=accepted?new Date(acceptance.date||Date.now()).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'To be completed on portal acceptance';
    const acceptedName=accepted?acceptance.name:(client.contactName||'');
    const acceptedPhone=accepted?acceptance.phone:(client.phone||'');
    const agencyApprovedDate=agreementIssuedAt?new Date(agreementIssuedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}):'Pre-approved';
    const termHtml=terms.map((term,index)=>'<div class="rd-term"><span class="rd-term-no">'+String(index+1).padStart(2,'0')+'</span><p>'+htmlEscape(term)+'</p></div>').join('');
    const brandPhones=(branding.phoneNumbers||['7019006750','9900644575']).join(', ');
    const footer='<div class="rd-footer"><img class="rd-footer-logo" src="'+footerLogo+'" alt="Royal Digital"><div class="rd-footer-details"><span>'+rdIcon('pin')+htmlEscape(branding.agencyName||'Royal Digital')+', '+htmlEscape(branding.location||'Bijapur')+'</span><span>'+rdIcon('phone')+htmlEscape(brandPhones)+'</span><span>'+rdIcon('instagram')+htmlEscape(branding.instagram||'@royal_digital_26')+'</span><span>'+rdIcon('globe')+htmlEscape(branding.website||'royaldigitalindia.com')+'</span></div></div>';
    const pageOne=
      '<section class="rd-doc-page rd-doc-page-one">'+
        '<div class="rd-page-one-header">'+
          '<div class="rd-logo-wrap"><img src="'+logo+'" alt="Royal Digital"><small>Creative Studio · Vijayapura</small></div>'+
          '<div class="rd-client-box"><small>CLIENT</small><h2>'+htmlEscape(client.businessName||'Client Name')+'</h2>'+
          '<p>'+rdIcon('pin')+htmlEscape(client.address||'Business Address')+'</p><p>'+rdIcon('instagram')+htmlEscape(client.instagramHandle||'')+'</p></div>'+
        '</div>'+
        '<div class="rd-doc-title"><h1>Month Content Plan</h1><p>Monthly Content &amp; Creative Strategy</p></div>'+
        ((plan.clientType==='multiple'&&(plan.childOutlets||[]).length)?'<div class="rd-child-outlets"><strong>CHILD OUTLETS COVERED UNDER THIS AGREEMENT</strong><ul>'+(plan.childOutlets||[]).map(name=>'<li>'+htmlEscape(name)+'</li>').join('')+'</ul></div>':'')+
        '<div class="rd-month-chip">'+rdIcon('calendar')+htmlEscape(monthLabel)+'</div>'+
        '<div class="rd-plan-tables">'+
          '<section class="rd-plan-table"><h2>'+rdIcon('video')+'Video Content (Reels) — '+Number(plan.reelsCount||0)+'</h2><table><thead><tr><th>No.</th><th>Reel Concept</th></tr></thead><tbody>'+conceptRows(plan.videoConcepts,plan.reelsCount)+'</tbody></table></section>'+
          '<section class="rd-plan-table"><h2>'+rdIcon('image')+'Creative Posts — '+Number(plan.postsCount||0)+'</h2><table><thead><tr><th>No.</th><th>Post Concept</th></tr></thead><tbody>'+conceptRows(plan.postConcepts,plan.postsCount)+'</tbody></table></section>'+
        '</div>'+
        '<div class="rd-objective"><div class="rd-objective-title">'+rdIcon('target')+'Objective</div><ul>'+objectiveHtml+'</ul></div>'+
        (plan.notes?'<div class="rd-extra-notes"><strong>Additional Notes:</strong> '+htmlEscape(plan.notes)+'</div>':'')+
        '<div class="rd-total-bar"><span>'+rdIcon('layers')+'Total Deliverables</span><strong>'+Number(plan.reelsCount||0)+'</strong><span>Reels</span><i></i><strong>'+Number(plan.postsCount||0)+'</strong><span>Creative Posts</span></div>'+
        '<div class="rd-fee-band"><div><small>'+rdIcon('rupee')+(plan.billingFrequency==='monthly'?'Month Fee':'Plan Fee')+'</small><strong>'+moneyINR(plan.fee)+'</strong></div><div class="rd-period"><span>'+rdIcon('calendar')+'</span><div><small>Applicable for</small><strong>'+htmlEscape(monthLabel)+(plan.billingFrequency==='monthly'?' Only':'')+'</strong></div></div></div>'+
        '<div class="rd-production-credit"><span>Content Planning &amp; Production by</span><img src="'+logo+'" alt="Royal Digital"><small>Creative Studio · Vijayapura</small></div>'+
      '</section>';
    const pageTwo=
      '<section class="rd-doc-page rd-doc-page-two">'+
        '<div class="rd-page-two-brand"><div class="rd-gold-rule"></div><div><img src="'+logo+'" alt="Royal Digital"><small>Creative Studio · Vijayapura</small></div><div class="rd-gold-rule"></div></div>'+
        '<div class="rd-terms-title"><h1>TERMS &amp; CONDITIONS</h1><span></span></div>'+
        '<div class="rd-terms-list">'+termHtml+'</div>'+
        '<div class="rd-acknowledgement"><h2>CLIENT ACKNOWLEDGEMENT &amp; SIGNATURES</h2><p>By accepting this agreement through the Royal Digital Client Portal, the Client confirms acceptance of the services, plan fee and Terms &amp; Conditions set out in this agreement.</p></div>'+
        '<div class="rd-signature-grid">'+
          '<div class="rd-signature-card"><h3>FOR THE CLIENT</h3><p><b>Name:</b> '+htmlEscape(acceptedName||client.contactName||'')+'</p><p><b>Mobile:</b> '+htmlEscape(acceptedPhone||client.phone||'')+'</p><p><b>Digital Acceptance:</b> '+(accepted?'Accepted via Client Portal':'Pending')+'</p><p><b>Date:</b> '+htmlEscape(acceptedDate)+'</p></div>'+
          '<div class="rd-signature-card"><h3>FOR ROYAL DIGITAL</h3><p><b>Name:</b> Royal Digital, Bijapur</p><p><b>Approval:</b> Pre-approved by Royal Digital</p><p><b>Date:</b> '+htmlEscape(agencyApprovedDate)+'</p><p><b>Status:</b> Agency approved</p></div>'+
        '</div>'+
        '<div class="rd-esign-note">This document records the Client’s portal-based electronic acceptance. It is not Aadhaar eSign or a third-party provider-verified digital signature.</div>'+
        footer+
      '</section>';
    return '<div class="'+htmlEscape(wrapperClass||'rd-doc-preview-root')+'">'+pageOne+pageTwo+'</div>';
  }
  async function imageAsJpeg(path){
    try{
      const img=new Image();img.src=location.origin+'/'+path;
      await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=reject;});
      const canvas=document.createElement('canvas');canvas.width=img.naturalWidth||1200;canvas.height=img.naturalHeight||400;
      const ctx=canvas.getContext('2d');ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height);
      return canvas.toDataURL('image/jpeg',.86);
    }catch(_){return null;}
  }
  async function ensureJsPdfLoaded(){
    if(window.jspdf?.jsPDF)return window.jspdf.jsPDF;
    await new Promise((resolve,reject)=>{
      const script=document.createElement('script');
      script.src='/client-portal/vendor/jspdf.umd.min.js?v=20261217';
      script.async=true;
      script.onload=resolve;
      script.onerror=()=>reject(new Error('Local PDF engine could not load. Please refresh once.'));
      document.head.appendChild(script);
    });
    if(!window.jspdf?.jsPDF)throw new Error('PDF engine loaded but jsPDF is unavailable. Please contact Royal Digital.');
    return window.jspdf.jsPDF;
  }
  async function createVectorAgreementPdf(model,agreement,name,phone){
    const clientAcceptedAt=agreement.accepted_at||new Date().toISOString();
    const agencyApprovedAt=agreement.created_at||new Date().toISOString();
    const JsPdf=await ensureJsPdfLoaded();
    const pdf=new JsPdf({unit:'mm',format:'a4',orientation:'portrait',compress:true});
    const W=210,H=297,L=12,R=198,CW=186,gold=[220,174,54],dark=[19,19,19],muted=[95,95,95];
    const client=model.client||{},plan=model.plan||{},branding=model.branding||{},terms=Array.isArray(model.terms)?model.terms:[];
    const headerLogo=await imageAsJpeg('royal-full-logo.png');
    const footerLogo=await imageAsJpeg('royal-horizontal.png');
    const line=(x1,y1,x2,y2,color=[215,215,215],width=.25)=>{pdf.setDrawColor(...color);pdf.setLineWidth(width);pdf.line(x1,y1,x2,y2);};
    const txt=(s,x,y,size=8,bold=false,color=dark,align)=>{pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(...color);pdf.text(String(s??''),x,y,align?{align}:undefined);};
    const wrap=(s,x,y,max,size=8,bold=false,color=dark,leading=1.18)=>{
      pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(...color);
      const lines=pdf.splitTextToSize(String(s??''),max);lines.forEach((v,i)=>txt(v,x,y+i*size*.3528*leading,size,bold,color));return y+lines.length*size*.3528*leading;
    };
    const rounded=(x,y,w,h,fill,rad=2)=>{pdf.setFillColor(...fill);pdf.roundedRect(x,y,w,h,rad,rad,'F');};
    const icon=(kind,x,y)=>{
      pdf.setDrawColor(...gold);pdf.setLineWidth(.8);
      if(kind==='video'){pdf.roundedRect(x,y-3.1,5.7,4.4,.7,.7,'S');pdf.line(x+5.8,y-2.1,x+8.2,y-3.4);pdf.line(x+5.8,y-.2,x+8.2,y+1.2);pdf.line(x+8.2,y-3.4,x+8.2,y+1.2);}
      else if(kind==='photo'){pdf.rect(x,y-3.1,7.8,5.3,'S');pdf.circle(x+3.9,y-.5,1.5,'S');pdf.circle(x+6.2,y-2.1,.45,'S');}
      else if(kind==='calendar'){pdf.roundedRect(x,y-3.5,7.2,6,.7,.7,'S');pdf.line(x,y-1.7,x+7.2,y-1.7);pdf.line(x+1.8,y-4.2,x+1.8,y-2.8);pdf.line(x+5.4,y-4.2,x+5.4,y-2.8);}
      else if(kind==='target'){pdf.circle(x+3.5,y-.3,3.1,'S');pdf.circle(x+3.5,y-.3,1.6,'S');pdf.line(x+3.5,y-.3,x+7.3,y-4.1);}
      else if(kind==='layers'){
        // jsPDF line() accepts exactly four coordinate arguments.
        // Draw each side of the stacked-layers icon as a separate segment.
        pdf.line(x,y-1.5,x+4,y+1);pdf.line(x+4,y+1,x+8,y-1.5);
        pdf.line(x+8,y-1.5,x+4,y-4);pdf.line(x+4,y-4,x,y-1.5);
        pdf.line(x,y-3.7,x+4,y-6.2);pdf.line(x+4,y-6.2,x+8,y-3.7);
      }
      else if(kind==='pin'){pdf.circle(x+2.1,y-2.0,1.35,'S');pdf.line(x+1.15,y-.9,x+2.1,y+1.1);pdf.line(x+3.05,y-.9,x+2.1,y+1.1);}
      else if(kind==='phone'){pdf.roundedRect(x,y-4,4.5,7,.8,.8,'S');pdf.line(x+1.4,y+2,x+3.1,y+2);}
      else if(kind==='globe'){pdf.circle(x+3.5,y-.5,3.1,'S');pdf.line(x+.4,y-.5,x+6.6,y-.5);pdf.ellipse(x+3.5,y-.5,1.4,3.1,'S');}
      else if(kind==='instagram'){pdf.roundedRect(x,y-2.8,4.2,4.2,.85,.85,'S');pdf.circle(x+2.1,y-.7,1.05,'S');pdf.circle(x+3.35,y-1.95,.28,'S');}
      else if(kind==='rupee'){pdf.line(x,y-3.5,x+5,y-3.5);pdf.line(x,y-1.2,x+5,y-1.2);pdf.line(x+1,y-3.5,x+5,y+2.5);}
    };
    const sectionTitle=(label,kind,x,y,w)=>{
      rounded(x,y-5,w,10,dark,2);icon(kind,x+4,y);txt(label,x+15,y+1.1,10,true,[255,255,255]);
    };
    const addHeader=(pageTitle)=>{
      pdf.setFillColor(...dark);pdf.rect(0,0,W,2.5,'F');
      if(pageTitle==='MONTHLY CONTENT & CREATIVE STRATEGY'){
        if(headerLogo)pdf.addImage(headerLogo,'JPEG',L,7,82,18);
        else if(footerLogo)pdf.addImage(footerLogo,'JPEG',L,7,82,18);
        txt('Creative Studio · Vijayapura',L+41,29,6.2,false,muted,'center');
        line(99,7,99,28,gold,.55);
        txt('CLIENT',106,10,7,true,muted);
        txt(client.businessName||'Client Name',106,18,14,true,[45,27,17]);
        icon('pin',106,23);txt(client.address||'Business Address',110,23,6.7,true);
        icon('instagram',106,31);txt(client.instagramHandle||'',112,31,6.7,false,muted);
        txt(pageTitle,W-L,34,8,true,gold,'right');
        line(L,37,R,37,gold,.45);
      } else {
        if(headerLogo)pdf.addImage(headerLogo,'JPEG',W/2-38,5,76,16);
        else if(footerLogo)pdf.addImage(footerLogo,'JPEG',W/2-38,5,76,16);
        line(34,24,86,24,gold,.5);line(124,24,176,24,gold,.5);
        line(L,37,R,37,gold,.45);
      }
    };
    const addFooter=(pageNo)=>{
      line(L,282,R,282,[205,205,205],.3);
      if(pageNo>1){
        const y=291;
        const items=[
          {x:13,kind:'pin',text:(branding.agencyName||'Royal Digital')+', '+(branding.location||'Vijayapura'),w:44},
          {x:61,kind:'phone',text:(branding.phoneNumbers||[]).join(', '),w:45},
          {x:111,kind:'instagram',text:branding.instagram||'@royal_digital_26',w:42},
          {x:158,kind:'globe',text:branding.website||'royaldigitalindia.com',w:40}
        ];
        items.forEach(item=>{icon(item.kind,item.x,y);pdf.setFont('helvetica','normal');pdf.setFontSize(4.1);pdf.setTextColor(...muted);const lines=pdf.splitTextToSize(item.text,item.w-7);pdf.text(lines.slice(0,2),item.x+6,y-1);});
      }
      txt(String(pageNo),W-L,278,6,false,muted,'right');
    };
    // PAGE 1 — visual monthly content plan
    addHeader('MONTHLY CONTENT & CREATIVE STRATEGY');
    txt('Month Content Plan',W/2,49,22,true,dark,'center');
    txt('Monthly Content & Creative Strategy',W/2,56,9,false,muted,'center');
    rounded(73,61,64,10,[255,238,184],4);
    icon('calendar',79,66);
    txt(plan.monthLabel||plan.packageName||'Monthly Plan',108,67.2,9,true,dark,'center');
    const gap=4,col=(CW-gap)/2,x1=L,x2=L+col+gap,top=81;
    sectionTitle('Video Content (Reels) — '+Number(plan.reelsCount||0),'video',x1,top,col);
    sectionTitle('Creative Posts — '+Number(plan.postsCount||0),'photo',x2,top,col);
    const drawRows=(items,count,x,y,w)=>{
      const n=Math.max(0,Math.min(15,Number(count)||0));let cy=y;
      pdf.setFillColor(250,242,218);pdf.rect(x,cy,w,7,'F');
      txt('NO.',x+5,cy+4.8,7,true,dark);txt('CONTENT CONCEPT',x+17,cy+4.8,7,true,dark);cy+=7;
      for(let i=0;i<n;i++){
        const raw=String((items||[])[i]||'To be finalised with the Client'),parts=raw.split('|'),title=(parts.shift()||'Content Concept').trim(),detail=parts.join('|').trim();
        const titleLines=pdf.splitTextToSize(title,w-22),detailLines=detail?pdf.splitTextToSize(detail,w-22):[];
        const h=Math.max(13,4+titleLines.length*3.5+detailLines.length*3.1);
        if(i%2===1){pdf.setFillColor(247,247,247);pdf.rect(x,cy,w,h,'F');}
        line(x,cy+h,x+w,cy+h,[225,225,225],.22);
        txt(String(i+1).padStart(2,'0'),x+5,cy+6,8,true,dark);
        titleLines.forEach((v,j)=>txt(v,x+17,cy+5+j*3.5,7.7,true,dark));
        detailLines.forEach((v,j)=>txt(v,x+17,cy+8+titleLines.length*3.5+j*3.1,6.6,false,muted));
        cy+=h;
      }
      if(!n){txt('Not included in this plan',x+17,cy+6,7,false,muted);cy+=13;}
      pdf.setDrawColor(215,215,215);pdf.roundedRect(x, y, w, cy-y, 1.5,1.5,'S');
      return cy;
    };
    const y1=drawRows(plan.videoConcepts,plan.reelsCount,x1,top+5,col);
    const y2=drawRows(plan.postConcepts,plan.postsCount,x2,top+5,col);
    let y=Math.max(y1,y2)+8;
    sectionTitle('Objectives','target',L,y,CW);y+=8;
    const objectives=(plan.objectives||[]).slice(0,6);
    for(let i=0;i<objectives.length;i++){
      pdf.setFillColor(...gold);pdf.circle(L+3,y-1.1,1.25,'F');
      y=wrap(objectives[i],L+8,y, CW-12,7.2,false,dark,1.15)+1.4;
    }
    if(plan.notes){y+=1;txt('Additional Notes:',L,y,7.5,true);y=wrap(plan.notes,L+27,y,CW-27,7,false,dark)+2;}
    y+=2;
    rounded(L,y,CW,13,dark,2);
    icon('layers',L+4,y+6.4);txt('TOTAL DELIVERABLES',L+17,y+7.4,9,true,[255,255,255]);
    txt(String(Number(plan.reelsCount||0)),L+112,y+8.4,17,true,gold,'center');txt('REELS',L+121,y+7.4,7.5,false,[255,255,255]);
    txt(String(Number(plan.postsCount||0)),L+151,y+8.4,17,true,gold,'center');txt('POSTS',L+160,y+7.4,7.5,false,[255,255,255]);
    y+=18;rounded(L,y,CW,19,[255,246,220],2);
    txt(plan.billingFrequency==='monthly'?'MONTH FEE':'PLAN FEE',L+6,y+7,8,true,[74,47,22]);
    txt('INR '+Number(plan.fee||0).toLocaleString('en-IN'),L+6,y+15,15,true,[65,35,18]);
    line(92,y+3,92,y+16,gold,.6);icon('calendar',103,y+10);
    txt('APPLICABLE FOR',115,y+7,7,false,muted);txt(plan.monthLabel||plan.packageName||'Selected period',115,y+14,10,true,dark);
    // Page-one production credit sits in the intentional white space, matching the approved print layout.
    txt('Content Planning & Production by',W/2,249,7.2,true,dark,'center');
    if(headerLogo)pdf.addImage(headerLogo,'JPEG',W/2-34,253,68,15);
    else if(footerLogo)pdf.addImage(footerLogo,'JPEG',W/2-34,253,68,15);
    txt('Creative Studio · Vijayapura',W/2,271,6.2,false,muted,'center');
    addFooter(1);
    // PAGE 2 — agreement terms and acceptance record
    pdf.addPage();addHeader('AGREEMENT TERMS & ACCEPTANCE');
    txt('TERMS & CONDITIONS',W/2,49,17,true,dark,'center');line(66,53,144,53,gold,.7);
    y=62;
    for(let i=0;i<terms.length;i++){
      const before=y;y=wrap(String(i+1).padStart(2,'0')+'. '+terms[i],L+1,y,CW-2,7.4,false,dark,1.17);
      y+=2.1;if(y>238&&i<terms.length-1){addFooter(2);pdf.addPage();addHeader('AGREEMENT TERMS & ACCEPTANCE');y=48;}
      if(y<=238)line(L,before+1.2,R,before+1.2,[238,238,238],.18);
    }
    y=Math.max(y+5,terms.length?y+4:66);
    if(y>244){addFooter(2);pdf.addPage();addHeader('CLIENT ACCEPTANCE');y=48;}
    sectionTitle('Client Acknowledgement & Signatures','target',L,y,CW);y+=10;
    y=wrap('By accepting this agreement through the Royal Digital Client Portal, the Client confirms acceptance of the services, plan fee and Terms & Conditions set out in this agreement.',L,y,CW,7.5,false,dark)+5;
    const cardW=(CW-5)/2;
    rounded(L,y,cardW,42,[247,247,247],2);rounded(L+cardW+5,y,cardW,42,[247,247,247],2);
    txt('FOR THE CLIENT',L+4,y+6,8,true,dark);txt('Name: '+(name||client.contactName||''),L+4,y+13,7,false,dark);
    txt('Mobile: '+(phone||client.phone||''),L+4,y+19,7,false,dark);txt('Digital Acceptance: Accepted',L+4,y+25,6.4,true,[117,87,22]);
    txt('Accepted on: '+new Date(clientAcceptedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}),L+4,y+32,5.8,false,muted);
    txt('FOR ROYAL DIGITAL',L+cardW+9,y+6,8,true,dark);txt('Name: Royal Digital, Vijayapura',L+cardW+9,y+13,7,false,dark);
    txt('Approval: Pre-approved by Royal Digital',L+cardW+9,y+20,6.1,true,[117,87,22]);
    txt('Approved on: '+new Date(agencyApprovedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata',dateStyle:'medium',timeStyle:'short'}),L+cardW+9,y+27,5.3,false,muted);
    txt('Status: Agency approved',L+cardW+9,y+34,5.8,false,muted);
    y+=48;wrap('This document records portal-based electronic acceptance. It is not Aadhaar eSign or a third-party provider-verified digital signature.',L,y,CW,6.5,false,muted);
    addFooter(pdf.internal.getNumberOfPages());
    const data=pdf.output('datauristring');
    const b64=data.split(',')[1]||'';
    if(!b64||b64.length<1500)throw new Error('PDF could not be generated. Please retry.');
    return data;
  }
  async function createAgreementHtml(agreement,name,phone){
    const model=parsePlanSnapshot(agreement.agreement_html_snapshot);
    const doc=document.createElement('div');
    if(model){
      doc.className='rd-pdf-root';
      doc.innerHTML=renderPlanPages(model,{
        name:name||agreement.acceptance_name||agreement.client_name_snapshot||'',
        phone:phone||agreement.acceptance_phone||agreement.client_phone_snapshot||'',
        date:agreement.accepted_at||new Date().toISOString()
      },'rd-pdf-root-inner',agreement.created_at);
    }else{
      doc.style.cssText='font-family:Arial,sans-serif;color:#171717;background:#fff;padding:24px;width:720px;line-height:1.55';
      const title=document.createElement('h1');title.textContent=agreement.title;
      const ref=document.createElement('p');ref.textContent='Agreement: '+agreement.agreement_number;
      const body=document.createElement('div');body.style.whiteSpace='pre-wrap';body.textContent=agreement.agreement_html_snapshot||'';
      const footer=document.createElement('p');footer.style.cssText='margin-top:28px;border-top:1px solid #999;padding-top:16px';
      footer.textContent='Accepted electronically by: '+name+'\\nMobile: '+phone+'\\nAcceptance date: '+new Date(agreement.accepted_at||Date.now()).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+'\\nAcceptance method: Website agreement acceptance (not Aadhaar eSign).';
      doc.append(title,ref,body,footer);
    }
    const styleUrl=new URL('/client-portal/portal.css?v=20261215-branded-plan-pdf',location.origin).href;
    const baseUrl=new URL('/',location.origin).href;
    const googleFonts='https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&family=Playfair+Display:wght@600;700;800&display=swap';
    return '<!doctype html><html><head><meta charset="utf-8"><base href="'+baseUrl+'"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="'+googleFonts+'" rel="stylesheet"><link rel="stylesheet" href="'+styleUrl+'"><style>html,body{margin:0;padding:0;background:#fff!important}.rd-pdf-root{position:static!important;left:auto!important;top:auto!important;z-index:auto!important}</style></head><body>'+doc.outerHTML+'</body></html>';
  }
  async function createAgreementPdf(agreement,name,phone){
    const model=parsePlanSnapshot(agreement.agreement_html_snapshot);
    // Restore the prior PDF flow: render the approved HTML template first,
    // then fall back to the established jsPDF renderer if mobile capture is blank.
    if(!window.html2pdf)throw new Error('HTML PDF engine is not loaded. Refresh the portal and try again.');
    const doc=document.createElement('div');
    if(model){
      doc.className='rd-pdf-root';
      doc.innerHTML=renderPlanPages(
        model,
        {name:name||agreement.acceptance_name||agreement.client_name_snapshot||'',phone:phone||agreement.acceptance_phone||agreement.client_phone_snapshot||'',date:agreement.accepted_at||new Date().toISOString()},
        'rd-pdf-root-inner',
        agreement.created_at
      );
    }else{
      doc.style.cssText='font-family:Arial,sans-serif;color:#171717;background:#fff;padding:24px;width:720px;line-height:1.55';
      const title=document.createElement('h1');title.textContent=agreement.title;
      const ref=document.createElement('p');ref.textContent='Agreement: '+agreement.agreement_number;
      const body=document.createElement('div');body.style.whiteSpace='pre-wrap';body.textContent=agreement.agreement_html_snapshot||'';
      const footer=document.createElement('p');footer.style.cssText='margin-top:28px;border-top:1px solid #999;padding-top:16px';
      footer.textContent='Accepted electronically by: '+name+'\\nMobile: '+phone+'\\nAcceptance date: '+new Date(agreement.accepted_at||Date.now()).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+'\\nAcceptance method: Website agreement acceptance (not Aadhaar eSign).';
      doc.append(title,ref,body,footer);
    }
    const agreementDialog=document.getElementById('agreementDialog');
    const renderHost=agreementDialog?.open?agreementDialog:document.body;
    renderHost.appendChild(doc);
    try{
      await Promise.all(Array.from(doc.querySelectorAll('img')).map(img=>{
        if(img.complete&&img.naturalWidth>0)return Promise.resolve();
        return new Promise(resolve=>{img.onload=resolve;img.onerror=resolve;});
      }));
      if(document.fonts?.ready)await document.fonts.ready;
      const options=model?{
        margin:0,filename:(agreement.agreement_number||'Royal-Digital-Agreement')+'.pdf',
        image:{type:'jpeg',quality:.97},
        html2canvas:{scale:1.6,useCORS:true,allowTaint:false,backgroundColor:'#ffffff',windowWidth:794,scrollY:0,logging:false},
        jsPDF:{unit:'mm',format:'a4',orientation:'portrait'},
        pagebreak:{mode:['css','legacy']}
      }:{
        margin:10,filename:(agreement.agreement_number||'Royal-Digital-Agreement')+'.pdf',
        image:{type:'jpeg',quality:.96},html2canvas:{scale:1.5,useCORS:true},
        jsPDF:{unit:'mm',format:'a4',orientation:'portrait'}
      };
      const dataUri=await window.html2pdf().set(options).from(doc).outputPdf('datauristring');
      let finalDataUri=dataUri;
      let encoded=String(finalDataUri||'').split(',')[1]||'';
      if(model&&(!encoded||encoded.length<16000)){
        finalDataUri=await createVectorAgreementPdf(model,agreement,name,phone);
        encoded=String(finalDataUri||'').split(',')[1]||'';
      }
      if(!encoded||encoded.length<1500)throw new Error('PDF could not be generated. No changes were saved. Please retry.');
      return finalDataUri;
    }finally{doc.remove();}
  }
  function renderAgreements() {
    const host=$('agreementsList');
    if(!state.agreements.length) { host.innerHTML='<div class="empty-state">No agreements available yet.</div>'; return; }
    host.innerHTML=state.agreements.map(a=>{
      const pending=['invited','viewed'].includes(a.status);
      const action=a.status==='accepted'&&a.pdf_storage_path?'<button class="button primary" data-download-agreement="'+esc(a.id)+'">Download PDF</button><button class="button ghost" data-regenerate-agreement="'+esc(a.id)+'">Rebuild PDF</button>':pending?'<button class="button primary" data-review-agreement="'+esc(a.id)+'">Review agreement</button>':'<span class="muted">No action available</span>';
      return '<article class="doc-row"><div><div class="doc-title">'+esc(a.title)+'</div><div class="doc-meta">'+esc(a.agreement_number)+'</div><span class="tag '+(a.status==='accepted'?'accepted':'')+'">'+esc(a.status)+'</span></div><div class="doc-actions">'+action+'</div></article>';
    }).join('');
  }
  function renderReports(rows) {
    const host=$('reportsList');
    if(!rows.length) { host.innerHTML='<div class="empty-state">Your monthly Instagram reports will appear here when Royal Digital publishes them.</div>'; return; }
    host.innerHTML=rows.map(r=>{
      const branch=state.branches.find(x=>x.id===r.branch_id);
      return '<article class="doc-row"><div><div class="doc-title">'+esc(r.title)+'</div><div class="doc-meta">'+(branch?esc(branch.branch_name)+' · ':'All branches · ')+esc(r.period_start)+' to '+esc(r.period_end)+' · '+esc(r.file_name)+'</div></div><div class="doc-actions"><button class="button primary" data-download-report="'+esc(r.id)+'">Download PDF</button></div></article>';
    }).join('');
  }
  async function downloadPrivate(path,name) {
    const {data,error}=await supabase.storage.from('client-private-documents').createSignedUrl(path,90,{download:name});
    if(error) return msg('dashboardMessage',error.message,true);
    window.open(data.signedUrl,'_blank','noopener');
  }
  $('agreementsList').addEventListener('click',async event=>{
    const review=event.target.closest('[data-review-agreement]'), down=event.target.closest('[data-download-agreement]'), rebuild=event.target.closest('[data-regenerate-agreement]');
    if(rebuild){
      const a=state.agreements.find(x=>x.id===rebuild.dataset.regenerateAgreement);
      if(!a||a.status!=='accepted')return;
            rebuild.disabled=true;msg('dashboardMessage','Rebuilding your accepted agreement PDF…',false);
      try{
        const pdfHtml=await createAgreementHtml(a,a.acceptance_name||a.client_name_snapshot||'',a.acceptance_phone||a.client_phone_snapshot||'');
        await callFunction('accept-client-agreement',{action:'regenerate_pdf',agreement_id:a.id,acceptance_name:a.acceptance_name||a.client_name_snapshot||'',acceptance_phone:a.acceptance_phone||a.client_phone_snapshot||'',pdf_html:pdfHtml});
        msg('dashboardMessage','PDF rebuilt successfully. Download the updated copy.',false);await afterAuth();
      }catch(err){msg('dashboardMessage',err.message,true);}
      finally{rebuild.disabled=false;}
      return;
    }
    if(review) {
      const a=state.agreements.find(x=>x.id===review.dataset.reviewAgreement); if(!a)return;
      state.activeAgreement=a; $('agreementTitle').textContent=a.title;
      const planSnapshot=parsePlanSnapshot(a.agreement_html_snapshot);
      if(planSnapshot){$('agreementBody').classList.add('rd-doc-preview-host');$('agreementBody').innerHTML=renderPlanPages(planSnapshot,null,'rd-doc-preview-root',a.created_at);}
      else{$('agreementBody').classList.remove('rd-doc-preview-host');$('agreementBody').textContent=a.agreement_html_snapshot||'No agreement text found. Contact Royal Digital.';}
      $('acceptName').value=a.client_name_snapshot||''; $('acceptPhone').value=a.client_phone_snapshot||'';
      $('acceptForm').classList.remove('hidden'); $('agreementDialog').showModal();
    }
    if(down) { const a=state.agreements.find(x=>x.id===down.dataset.downloadAgreement); if(a?.pdf_storage_path) await downloadPrivate(a.pdf_storage_path,a.agreement_number+'.pdf'); }
  });
  $('reportsList').addEventListener('click',async event=>{
    const b=event.target.closest('[data-download-report]'); if(!b)return;
    const {data,error}=await supabase.from('client_reports').select('storage_path,file_name').eq('id',b.dataset.downloadReport).single();
    if(error||!data) return msg('dashboardMessage',error?.message||'Report not found.',true);
    await downloadPrivate(data.storage_path,data.file_name);
  });
  $('acceptForm').addEventListener('submit',async event=>{
    event.preventDefault();
    if(!state.activeAgreement||!$('acceptConsent').checked)return;
        const name=$('acceptName').value.trim(),phone=$('acceptPhone').value.trim();
    if(!name||!phone)return msg('acceptMessage','Enter your full name and mobile number.',true);
    $('acceptBtn').disabled=true; msg('acceptMessage','Preparing accepted agreement…',false);
    try {
      const pdfHtml=await createAgreementHtml(state.activeAgreement,name,phone);
      await callFunction('accept-client-agreement',{agreement_id:state.activeAgreement.id,acceptance_name:name,acceptance_phone:phone,acceptance_consent:true,pdf_html:pdfHtml});
      $('agreementDialog').close(); msg('dashboardMessage','Agreement accepted. Your PDF is saved in your portal.',false); await afterAuth();
    } catch(e) { msg('acceptMessage',e.message,true); }
    finally { $('acceptBtn').disabled=false; }
  });
  $('declineBtn').addEventListener('click',async()=>{
    if(!state.activeAgreement)return;
    try { await callFunction('accept-client-agreement',{agreement_id:state.activeAgreement.id,decision:'declined',acceptance_name:$('acceptName').value.trim(),acceptance_phone:$('acceptPhone').value.trim()}); $('agreementDialog').close(); msg('dashboardMessage','Your response was recorded as Not accepted.',false); await afterAuth(); }
    catch(e) { msg('acceptMessage',e.message,true); }
  });
  $('logoutBtn').addEventListener('click',async()=>{await supabase.auth.signOut();$('dashboardView').classList.add('hidden');$('authView').classList.remove('hidden');});
  supabase.auth.onAuthStateChange((event,session)=>{
    if(event==='SIGNED_OUT') { $('dashboardView').classList.add('hidden'); $('authView').classList.remove('hidden'); }
    else if(event==='SIGNED_IN'&&session?.user) setTimeout(afterAuth,0);
  });
  // Do not auto-run invitation registration with a previously restored admin session.
  // For an invite URL, wait for the client to complete Google/email sign-in first.
  supabase.auth.getSession().then(({data})=>{ if(data.session && !state.inviteToken) afterAuth(); });
})();