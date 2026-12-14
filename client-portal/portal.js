/* Royal Digital Client Portal */
(() => {
  'use strict';
  const SUPABASE_URL = 'https://kwczmrtgzuijunwkvkej.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_-O2kws00bL8L1nXiCVOlag_zhVa9mac';
  const supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const $ = id => document.getElementById(id);
  let busy = false;
  const state = { mode:'signin', inviteToken:new URLSearchParams(location.search).get('invite'), clientId:null, agreements:[], activeAgreement:null };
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
    const u = new URL('/client-portal/', location.origin);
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
    const [p,a,r]=await Promise.all([
      supabase.from('portal_clients').select('business_name,contact_name,status').eq('id',state.clientId).single(),
      supabase.from('client_agreements').select('id,title,agreement_number,status,accepted_at,pdf_storage_path,agreement_html_snapshot,client_name_snapshot,client_phone_snapshot').eq('portal_client_id',state.clientId).order('created_at',{ascending:false}),
      supabase.from('client_reports').select('id,title,period_start,period_end,storage_path,file_name').eq('portal_client_id',state.clientId).eq('status','published').order('period_start',{ascending:false})
    ]);
    if(p.error) return msg('dashboardMessage',p.error.message,true);
    if(a.error) return msg('dashboardMessage',a.error.message,true);
    if(r.error) return msg('dashboardMessage',r.error.message,true);
    $('welcomeTitle').textContent=p.data.business_name||p.data.contact_name||'Your dashboard';
    $('welcomeSub').textContent=(p.data.contact_name||'')+' · '+user.email;
    $('accountStatus').textContent=p.data.status||'Active';
    state.agreements=a.data||[];
    $('agreementCount').textContent=state.agreements.length;
    $('reportCount').textContent=(r.data||[]).length;
    renderAgreements(); renderReports(r.data||[]);
  }
  function esc(s) { return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function renderAgreements() {
    const host=$('agreementsList');
    if(!state.agreements.length) { host.innerHTML='<div class="empty-state">No agreements available yet.</div>'; return; }
    host.innerHTML=state.agreements.map(a=>{
      const pending=['invited','viewed'].includes(a.status);
      const action=a.status==='accepted'&&a.pdf_storage_path?'<button class="button primary" data-download-agreement="'+esc(a.id)+'">Download PDF</button>':pending?'<button class="button primary" data-review-agreement="'+esc(a.id)+'">Review agreement</button>':'<span class="muted">No action available</span>';
      return '<article class="doc-row"><div><div class="doc-title">'+esc(a.title)+'</div><div class="doc-meta">'+esc(a.agreement_number)+'</div><span class="tag '+(a.status==='accepted'?'accepted':'')+'">'+esc(a.status)+'</span></div><div class="doc-actions">'+action+'</div></article>';
    }).join('');
  }
  function renderReports(rows) {
    const host=$('reportsList');
    if(!rows.length) { host.innerHTML='<div class="empty-state">Your monthly Instagram reports will appear here when Royal Digital publishes them.</div>'; return; }
    host.innerHTML=rows.map(r=>'<article class="doc-row"><div><div class="doc-title">'+esc(r.title)+'</div><div class="doc-meta">'+esc(r.period_start)+' to '+esc(r.period_end)+' · '+esc(r.file_name)+'</div></div><div class="doc-actions"><button class="button primary" data-download-report="'+esc(r.id)+'">Download PDF</button></div></article>').join('');
  }
  async function downloadPrivate(path,name) {
    const {data,error}=await supabase.storage.from('client-private-documents').createSignedUrl(path,90,{download:name});
    if(error) return msg('dashboardMessage',error.message,true);
    window.open(data.signedUrl,'_blank','noopener');
  }
  $('agreementsList').addEventListener('click',async event=>{
    const review=event.target.closest('[data-review-agreement]'), down=event.target.closest('[data-download-agreement]');
    if(review) {
      const a=state.agreements.find(x=>x.id===review.dataset.reviewAgreement); if(!a)return;
      state.activeAgreement=a; $('agreementTitle').textContent=a.title;
      $('agreementBody').textContent=a.agreement_html_snapshot||'No agreement text found. Contact Royal Digital.';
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
    const doc=document.createElement('div');
    doc.style.cssText='font-family:Arial,sans-serif;color:#171717;background:#fff;padding:24px;width:720px;line-height:1.55';
    const title=document.createElement('h1'); title.textContent=state.activeAgreement.title;
    const ref=document.createElement('p'); ref.textContent='Agreement: '+state.activeAgreement.agreement_number;
    const body=document.createElement('div'); body.style.whiteSpace='pre-wrap'; body.textContent=state.activeAgreement.agreement_html_snapshot||'';
    const footer=document.createElement('p'); footer.style.cssText='margin-top:28px;border-top:1px solid #999;padding-top:16px';
    footer.textContent='Accepted electronically by: '+name+'\nMobile: '+phone+'\nAcceptance date: '+new Date().toLocaleString('en-IN',{timeZone:'Asia/Kolkata'})+'\nAcceptance method: Website agreement acceptance (not Aadhaar eSign).';
    doc.append(title,ref,body,footer); document.body.appendChild(doc);
    try {
      const dataUri=await window.html2pdf().set({margin:10,filename:state.activeAgreement.agreement_number+'.pdf',image:{type:'jpeg',quality:.96},html2canvas:{scale:1.5,useCORS:true},jsPDF:{unit:'mm',format:'a4',orientation:'portrait'}}).from(doc).outputPdf('datauristring');
      await callFunction('accept-client-agreement',{agreement_id:state.activeAgreement.id,acceptance_name:name,acceptance_phone:phone,acceptance_consent:true,pdf_base64:dataUri.split(',')[1]});
      $('agreementDialog').close(); msg('dashboardMessage','Agreement accepted. Your PDF is saved in your portal.',false); await afterAuth();
    } catch(e) { msg('acceptMessage',e.message,true); }
    finally { doc.remove(); $('acceptBtn').disabled=false; }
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