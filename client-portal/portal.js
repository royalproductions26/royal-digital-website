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
      const token=state.inviteToken||sessionStorage.getItem('rd_client_invite');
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
      supabase.from('client_agreements').select('id,title,agreement_number,status,accepted_at,pdf_storage_path,agreement_html_snapshot,client_name_snapshot,client_phone_snapshot').eq('portal_client_id',state.clientId).order('created_at',{ascending:false}),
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
  function renderPlanPages(model,acceptance,wrapperClass){
    const client=model.client||{},plan=model.plan||{},terms=Array.isArray(model.terms)?model.terms:[];
    const branding=model.branding||{};
    const logo=htmlEscape(location.origin+'/royal-full-logo.png');
    const monthLabel=plan.monthLabel||plan.packageName||'Content Plan';
    const objectives=(plan.objectives||[]).length?(plan.objectives||[]).slice(0,6):['Content will be planned in consultation with the Client.'];
    const objectiveHtml=objectives.map(x=>'<li>'+htmlEscape(x)+'</li>').join('');
    const accepted=Boolean(acceptance&&acceptance.name);
    const acceptedDate=accepted?new Date(acceptance.date||Date.now()).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'To be completed on portal acceptance';
    const acceptedName=accepted?acceptance.name:(client.contactName||'');
    const acceptedPhone=accepted?acceptance.phone:(client.phone||'');
    const termHtml=terms.map((term,index)=>'<div class="rd-term"><span class="rd-term-no">'+String(index+1).padStart(2,'0')+'</span><p>'+htmlEscape(term)+'</p></div>').join('');
    const brandPhones=(branding.phoneNumbers||['7019006750','9900644575']).join(', ');
    const footer='<div class="rd-footer"><span>⌖ '+htmlEscape(branding.agencyName||'Royal Digital')+', '+htmlEscape(branding.location||'Bijapur')+'</span><span>☎ '+htmlEscape(brandPhones)+'</span><span>◎ '+htmlEscape(branding.instagram||'@royal_digital_26')+'</span><span>◉ '+htmlEscape(branding.website||'royaldigitalindia.com')+'</span></div>';
    const pageOne=
      '<section class="rd-doc-page rd-doc-page-one">'+
        '<div class="rd-page-one-header">'+
          '<div class="rd-logo-wrap"><img src="'+logo+'" alt="Royal Digital"><small>Creative Studio · Vijayapura</small></div>'+
          '<div class="rd-client-box"><small>CLIENT</small><h2>'+htmlEscape(client.businessName||'Client Name')+'</h2>'+
          '<p>'+htmlEscape(client.address||'Business Address')+'</p><p>'+htmlEscape(client.instagramHandle||'')+'</p></div>'+
        '</div>'+
        '<div class="rd-doc-title"><h1>Month Content Plan</h1><p>Monthly Content &amp; Creative Strategy</p></div>'+
        ((plan.clientType==='multiple'&&(plan.childOutlets||[]).length)?'<div class="rd-child-outlets"><strong>CHILD OUTLETS COVERED UNDER THIS AGREEMENT</strong><ul>'+(plan.childOutlets||[]).map(name=>'<li>'+htmlEscape(name)+'</li>').join('')+'</ul></div>':'')+
        '<div class="rd-month-chip">▦ &nbsp;'+htmlEscape(monthLabel)+'</div>'+
        '<div class="rd-plan-tables">'+
          '<section class="rd-plan-table"><h2>▣ &nbsp; Video Content (Reels) — '+Number(plan.reelsCount||0)+'</h2><table><thead><tr><th>No.</th><th>Reel Concept</th></tr></thead><tbody>'+conceptRows(plan.videoConcepts,plan.reelsCount)+'</tbody></table></section>'+
          '<section class="rd-plan-table"><h2>▧ &nbsp; Creative Posts — '+Number(plan.postsCount||0)+'</h2><table><thead><tr><th>No.</th><th>Post Concept</th></tr></thead><tbody>'+conceptRows(plan.postConcepts,plan.postsCount)+'</tbody></table></section>'+
        '</div>'+
        '<div class="rd-objective"><div class="rd-objective-title">◎ &nbsp; Objective</div><ul>'+objectiveHtml+'</ul></div>'+
        (plan.notes?'<div class="rd-extra-notes"><strong>Additional Notes:</strong> '+htmlEscape(plan.notes)+'</div>':'')+
        '<div class="rd-total-bar"><span>▱ &nbsp; Total Deliverables</span><strong>'+Number(plan.reelsCount||0)+'</strong><span>Reels</span><i></i><strong>'+Number(plan.postsCount||0)+'</strong><span>Creative Posts</span></div>'+
        '<div class="rd-fee-band"><div><small>'+(plan.billingFrequency==='monthly'?'Month Fee':'Plan Fee')+'</small><strong>'+moneyINR(plan.fee)+'</strong></div><div class="rd-period"><span>▦</span><div><small>Applicable for</small><strong>'+htmlEscape(monthLabel)+(plan.billingFrequency==='monthly'?' Only':'')+'</strong></div></div></div>'+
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
          '<div class="rd-signature-card"><h3>FOR ROYAL DIGITAL</h3><p><b>Name:</b> Royal Digital, Bijapur</p><p><b>Signature:</b> __________________________</p><p><b>Date:</b> _______________________________</p><p><b>Agency:</b> Royal Digital</p></div>'+
        '</div>'+
        '<div class="rd-esign-note">This document records the Client’s portal-based electronic acceptance. It is not Aadhaar eSign or a third-party provider-verified digital signature.</div>'+
        footer+
      '</section>';
    return '<div class="'+htmlEscape(wrapperClass||'rd-doc-preview-root')+'">'+pageOne+pageTwo+'</div>';
  }
  function createVectorAgreementPdf(model,agreement,name,phone){
    const JsPdf=window.jspdf?.jsPDF;
    if(!JsPdf)throw new Error('PDF fallback library did not load. Refresh and retry.');
    const pdf=new JsPdf({unit:'mm',format:'a4',orientation:'portrait'});
    const pageW=210, left=16, right=194, usable=178;
    let y=18;
    const text=(value,size=9,bold=false,color=[35,35,35])=>{
      pdf.setFont('helvetica',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(...color);
      const lines=pdf.splitTextToSize(String(value??''),usable);
      for(const line of lines){if(y>278){pdf.addPage();y=18;}pdf.text(line,left,y);y+=size*.48+1.8;}
    };
    const rule=()=>{pdf.setDrawColor(205,165,75);pdf.setLineWidth(.5);pdf.line(left,y,right,y);y+=5;};
    const heading=value=>{y+=2;text(value,13,true,[120,87,20]);y+=1;};
    const client=model.client||{},plan=model.plan||{},branding=model.branding||{};
    pdf.setFillColor(18,18,18);pdf.rect(0,0,pageW,9,'F');
    pdf.setTextColor(240,210,142);pdf.setFont('helvetica','bold');pdf.setFontSize(9);pdf.text('ROYAL DIGITAL  |  CREATIVE STUDIO · VIJAYAPURA',left,6.2);
    y=19;text('MONTHLY CONTENT PLAN & SERVICE AGREEMENT',16,true,[20,20,20]);rule();
    text('Agreement: '+(agreement.agreement_number||model.agreementNumber||''),9,true);
    text('Client: '+(client.businessName||'Client'));text('Contact: '+(client.contactName||name||'')+'  |  Mobile: '+(phone||client.phone||''));text('Address: '+(client.address||''));
    heading('PLAN DETAILS');text((plan.monthLabel||plan.packageName||'Monthly Plan')+'  |  Fee: INR '+Number(plan.fee||0).toLocaleString('en-IN'),11,true);
    text('Deliverables: '+Number(plan.reelsCount||0)+' Reels and '+Number(plan.postsCount||0)+' Creative Posts');
    heading('VIDEO CONTENT (REELS)');
    (plan.videoConcepts||[]).slice(0,15).forEach((v,i)=>text((i+1)+'. '+String(v).replace('|',' — ')));
    heading('CREATIVE POSTS');
    (plan.postConcepts||[]).slice(0,15).forEach((v,i)=>text((i+1)+'. '+String(v).replace('|',' — ')));
    heading('OBJECTIVES');(plan.objectives||[]).forEach((v,i)=>text((i+1)+'. '+v));
    if(plan.notes) {heading('ADDITIONAL NOTES');text(plan.notes);}
    y+=3;rule();text('Prepared by '+(branding.agencyName||'Royal Digital')+', '+(branding.location||'Vijayapura'),8,true);
    pdf.addPage();y=18;
    pdf.setFillColor(18,18,18);pdf.rect(0,0,pageW,9,'F');
    pdf.setTextColor(240,210,142);pdf.setFont('helvetica','bold');pdf.setFontSize(9);pdf.text('ROYAL DIGITAL  |  TERMS & CONDITIONS',left,6.2);
    y=19;text('TERMS & CONDITIONS',16,true,[20,20,20]);rule();
    (model.terms||[]).forEach((term,i)=>{text(String(i+1).padStart(2,'0')+'. '+term,9);y+=1;});
    heading('CLIENT ACKNOWLEDGEMENT & SIGNATURES');
    text('By accepting this agreement through the Royal Digital Client Portal, the Client confirms acceptance of the services, plan fee and Terms & Conditions set out in this agreement.');
    y+=3;text('FOR THE CLIENT',10,true);text('Name: '+(name||client.contactName||''));text('Mobile: '+(phone||client.phone||''));text('Digital Acceptance: Accepted via Client Portal');text('Acceptance date: '+new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}));
    y+=4;text('FOR ROYAL DIGITAL',10,true);text('Name: Royal Digital, Vijayapura');text('Signature: ______________________________');text('Date: ___________________________________');
    y+=4;text('This document records portal-based electronic acceptance. It is not Aadhaar eSign or a third-party provider-verified digital signature.',8,false,[90,90,90]);
    y+=5;rule();text((branding.agencyName||'Royal Digital')+'  |  '+(branding.phoneNumbers||[]).join(' / ')+'  |  '+(branding.instagram||'@royal_digital_26')+'  |  '+(branding.website||'royaldigitalindia.com'),8,true);
    return pdf.output('datauristring');
  }
  async function createAgreementPdf(agreement,name,phone){
    const model=parsePlanSnapshot(agreement.agreement_html_snapshot);
    const doc=document.createElement('div');
    if(model){
      doc.className='rd-pdf-root';
      doc.innerHTML=renderPlanPages(model,{name,phone,date:new Date().toISOString()},'rd-pdf-root-inner');
    }else{
      doc.style.cssText='font-family:Arial,sans-serif;color:#171717;background:#fff;padding:24px;width:720px;line-height:1.55';
      const title=document.createElement('h1');title.textContent=agreement.title;
      const ref=document.createElement('p');ref.textContent='Agreement: '+agreement.agreement_number;
      const body=document.createElement('div');body.style.whiteSpace='pre-wrap';body.textContent=agreement.agreement_html_snapshot||'';
      const footer=document.createElement('p');footer.style.cssText='margin-top:28px;border-top:1px solid #999;padding-top:16px';
      footer.textContent='Accepted electronically by: '+name+'\nMobile: '+phone+'\nAcceptance date: '+new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+'\nAcceptance method: Website agreement acceptance (not Aadhaar eSign).';
      doc.append(title,ref,body,footer);
    }
    // During first acceptance the native dialog is open and sits in the browser
    // top layer, so render inside it. During PDF rebuild the dialog is closed;
    // closed-dialog descendants are not rendered/capturable, so use document.body.
    const agreementDialog=document.getElementById('agreementDialog');
    const renderHost=agreementDialog?.open?agreementDialog:document.body;
    renderHost.appendChild(doc);
    try{
      const images=Array.from(doc.querySelectorAll('img'));
      await Promise.all(images.map(img=>img.complete?Promise.resolve():new Promise(resolve=>{img.onload=resolve;img.onerror=resolve;})));
      const options=model?{
        margin:0,filename:agreement.agreement_number+'.pdf',
        image:{type:'jpeg',quality:.97},
        html2canvas:{scale:1.6,useCORS:true,allowTaint:false,backgroundColor:'#ffffff',windowWidth:794,scrollY:0},
        jsPDF:{unit:'mm',format:'a4',orientation:'portrait'},
        pagebreak:{mode:['css','legacy']}
      }:{
        margin:10,filename:agreement.agreement_number+'.pdf',
        image:{type:'jpeg',quality:.96},html2canvas:{scale:1.5,useCORS:true},
        jsPDF:{unit:'mm',format:'a4',orientation:'portrait'}
      };
      const dataUri=await window.html2pdf().set(options).from(doc).outputPdf('datauristring');
      let finalDataUri=dataUri;
      let encoded=String(finalDataUri||'').split(',')[1]||'';
      // If html2canvas returns a blank/near-empty document, build a text-based
      // two-page PDF with jsPDF instead of saving a blank file.
      if(model&&(!encoded||encoded.length<16000)){
        finalDataUri=createVectorAgreementPdf(model,agreement,name,phone);
        encoded=String(finalDataUri||'').split(',')[1]||'';
      }
      if(!encoded||encoded.length<1500)throw new Error('PDF could not be generated. No changes were saved. Please retry or contact Royal Digital.');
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
      if(!window.html2pdf)return msg('dashboardMessage','PDF generator did not load. Refresh and try again.',true);
      rebuild.disabled=true;msg('dashboardMessage','Rebuilding your accepted agreement PDF…',false);
      try{
        const dataUri=await createAgreementPdf(a,a.acceptance_name||a.client_name_snapshot||'',a.acceptance_phone||a.client_phone_snapshot||'');
        await callFunction('accept-client-agreement',{action:'regenerate_pdf',agreement_id:a.id,acceptance_name:a.acceptance_name||a.client_name_snapshot||'',acceptance_phone:a.acceptance_phone||a.client_phone_snapshot||'',pdf_base64:dataUri.split(',')[1]});
        msg('dashboardMessage','PDF rebuilt successfully. Download the updated copy.',false);await afterAuth();
      }catch(err){msg('dashboardMessage',err.message,true);}
      finally{rebuild.disabled=false;}
      return;
    }
    if(review) {
      const a=state.agreements.find(x=>x.id===review.dataset.reviewAgreement); if(!a)return;
      state.activeAgreement=a; $('agreementTitle').textContent=a.title;
      const planSnapshot=parsePlanSnapshot(a.agreement_html_snapshot);
      if(planSnapshot){$('agreementBody').classList.add('rd-doc-preview-host');$('agreementBody').innerHTML=renderPlanPages(planSnapshot,null,'rd-doc-preview-root');}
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
    if(!window.html2pdf)return msg('acceptMessage','PDF generator did not load. Refresh and try again.',true);
    const name=$('acceptName').value.trim(),phone=$('acceptPhone').value.trim();
    if(!name||!phone)return msg('acceptMessage','Enter your full name and mobile number.',true);
    $('acceptBtn').disabled=true; msg('acceptMessage','Preparing accepted agreement…',false);
    try {
      const dataUri=await createAgreementPdf(state.activeAgreement,name,phone);
      await callFunction('accept-client-agreement',{agreement_id:state.activeAgreement.id,acceptance_name:name,acceptance_phone:phone,acceptance_consent:true,pdf_base64:dataUri.split(',')[1]});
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
  supabase.auth.getSession().then(({data})=>{ if(data.session) afterAuth(); });
})();