(() => {
  'use strict';
  if (typeof db === 'undefined') return console.error('Admin Supabase client missing.');
  const ADMIN_ID = '5fcfd7f7-49b9-4a92-92ef-3cce22f1b8c7';
  const tabs = document.getElementById('tabs');
  const box = document.getElementById('records');
  const title = document.getElementById('sectionTitle');
  const message = document.getElementById('message');
  const addButton = document.querySelector('.toolbar button[onclick="addItem()"]');
  if (!tabs || !box || !title || !addButton) return;
  const tab = document.createElement('button');
  tab.type = 'button'; tab.dataset.table = 'portal'; tab.textContent = 'Client Portal'; tabs.appendChild(tab);
  let active = false;
  let agreements = new Map();
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function say(text, error) { message.textContent = text; message.style.color = error ? '#e08b8b' : '#d4af37'; }
  async function ensureAdmin() {
    const result = await db.auth.getUser();
    if (result.error || !result.data.user || result.data.user.id !== ADMIN_ID) throw new Error('Only the Royal Digital admin can manage client portal records.');
    return result.data.user;
  }
  async function load() {
    active = true;
    title.textContent = 'Client Portal — Clients, Agreements & Reports';
    addButton.textContent = '+ Client Portal Actions';
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === tab));
    box.textContent = 'Loading portal clients…';
    try {
      await ensureAdmin();
      const [cr, ar] = await Promise.all([
        db.from('portal_clients').select('id,business_name,contact_name,email,phone,package_name,package_price,status,created_at').order('created_at',{ascending:false}),
        db.from('client_agreements').select('id,portal_client_id,agreement_number,title,status,pdf_storage_path').order('created_at',{ascending:false})
      ]);
      if (cr.error) throw cr.error;
      if (ar.error) throw ar.error;
      agreements = new Map((ar.data || []).map(a => [a.id,a]));
      const latest = new Map();
      (ar.data || []).forEach(a => { if (!latest.has(a.portal_client_id)) latest.set(a.portal_client_id,a); });
      const clients = cr.data || [];
      if (!clients.length) { box.innerHTML = '<div class="empty">No clients yet. Use Client Portal Actions to create a client invitation.</div>'; return; }
      box.innerHTML = clients.map(c => {
        const a = latest.get(c.id);
        const status = a ? '<small>Agreement ' + esc(a.agreement_number) + ' · ' + esc(a.status) + '</small>' : '<small>No agreement yet</small>';
        const pdf = a && a.status === 'accepted' && a.pdf_storage_path ? '<button class="secondary" data-portal-pdf="' + esc(a.id) + '">Download accepted PDF</button>' : '';
        const price = c.package_price == null ? 'Price not set' : '₹' + Number(c.package_price).toLocaleString('en-IN');
        return '<div class="item"><div class="item-info"><div class="video-thumb">RD</div><div><strong>' + esc(c.business_name) + '</strong><small>' + esc(c.contact_name) + ' · ' + esc(c.email) + ' · ' + esc(c.phone) + '</small><small>' + esc(c.package_name || 'No package') + ' · ' + price + '</small><span class="status">' + esc(c.status) + '</span>' + status + '</div></div><div class="actions">' + pdf + '</div></div>';
      }).join('');
    } catch (e) { box.textContent = e.message; }
  }
  async function createTemplate() {
    await ensureAdmin();
    const current = await db.from('client_agreement_templates').select('template_name,version').eq('is_active',true).order('version',{ascending:false}).limit(1).maybeSingle();
    if (current.error) throw current.error;
    const name = prompt('Agreement template name:', current.data ? current.data.template_name : 'Royal Digital Service Agreement');
    if (name === null) return;
    const terms = prompt('Enter fixed terms and conditions. Placeholders: {{client_name}}, {{business_name}}, {{email}}, {{phone}}, {{address}}, {{package_name}}, {{package_price}}, {{package_frequency}}, {{deliverables}}, {{start_date}}, {{end_date}}');
    if (terms === null || !terms.trim()) return;
    if (current.data) {
      const off = await db.from('client_agreement_templates').update({is_active:false}).eq('is_active',true);
      if (off.error) throw off.error;
    }
    const {data:{user}} = await db.auth.getUser();
    const saved = await db.from('client_agreement_templates').insert({template_name:name.trim(),version:(current.data ? current.data.version : 0)+1,body_html:terms.trim(),is_active:true,created_by:user.id});
    if (saved.error) throw saved.error;
    say('Master agreement template saved.');
  }
  async function createInvite() {
    await ensureAdmin();
    const business = prompt('Business / Client name:'); if (business === null || !business.trim()) return;
    const contact = prompt('Contact person name:'); if (contact === null || !contact.trim()) return;
    const email = prompt('Client email (this will be their login email):'); if (email === null || !email.trim()) return;
    const phone = prompt('Mobile number:'); if (phone === null || !phone.trim()) return;
    const address = prompt('Address (optional):','') || '';
    const instagram = prompt('Instagram handle (optional):','') || '';
    const packageName = prompt('Package name:','') || '';
    const priceText = prompt('Package price in INR (optional):','');
    const price = priceText && priceText.trim() ? Number(priceText) : null;
    if (priceText && priceText.trim() && (!Number.isFinite(price) || price < 0)) throw new Error('Enter a valid package price.');
    const frequency = prompt('Billing frequency: monthly / one_time / custom','monthly') || 'monthly';
    const deliverables = prompt('Package deliverables (one per line):','') || '';
    const templateResult = await db.from('client_agreement_templates').select('id,template_name,version,body_html').eq('is_active',true).order('version',{ascending:false}).limit(1).maybeSingle();
    if (templateResult.error) throw templateResult.error;
    let templateId = null;
    let terms = '';
    if (templateResult.data) {
      const useMaster = confirm('Use saved master agreement template "' + templateResult.data.template_name + '" v' + templateResult.data.version + '?\\nOK = use master template\\nCancel = enter custom terms for this client');
      if (useMaster) templateId = templateResult.data.id;
      else {
        terms = prompt('Custom agreement terms for this client:');
        if (terms === null || !terms.trim()) return;
      }
    } else {
      terms = prompt('No master template is saved. Enter terms now, or cancel and choose TEMPLATE first:');
      if (terms === null || !terms.trim()) return;
    }
    const titleText = prompt('Agreement title:','Royal Digital Service Agreement') || 'Royal Digital Service Agreement';
    say('Creating client and agreement invite…');
    const {data,error} = await db.functions.invoke('create-client-invite',{body:{
      client:{business_name:business.trim(),contact_name:contact.trim(),email:email.trim(),phone:phone.trim(),address,instagram_handle:instagram,package_name:packageName,package_price:price,package_frequency:frequency,package_details:{deliverables:deliverables.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)}},
      agreement:{title:titleText,body:terms.trim(),template_id:templateId},
      portal_origin: location.origin
    }});
    if (error) throw error;
    if (!data || !data.success || !data.invite_url) throw new Error(data && data.error ? data.error : 'Invitation link was not created.');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      try { await navigator.clipboard.writeText(data.invite_url); } catch (_) {}
    }
    prompt('Invitation link created. Copy it from below and send it to the client:',data.invite_url);
    await load();
    say('Client invitation created: ' + data.agreement_number);
  }
  async function uploadReport() {
    await ensureAdmin();
    const {data:clients,error} = await db.from('portal_clients').select('id,business_name').order('business_name');
    if (error) throw error;
    if (!clients || !clients.length) { say('Create a client first.',true); return; }
    const options = clients.map((c,i)=>(i+1)+'. '+c.business_name).join('\n');
    const choice = Number(prompt('Choose client number:\n'+options,'1'));
    if (!choice || !clients[choice-1]) return;
    const client = clients[choice-1];
    const input = document.createElement('input'); input.type='file'; input.accept='application/pdf,.pdf';
    input.onchange = async () => {
      const file = input.files && input.files[0]; if (!file) return;
      if (file.type !== 'application/pdf' || file.size > 25*1024*1024) { say('Choose a PDF no larger than 25 MB.',true); return; }
      const reportTitle = prompt('Report title:','Instagram Monthly Report'); if (reportTitle === null) return;
      const start = prompt('Period start (YYYY-MM-DD):'); if (!start) return;
      const end = prompt('Period end (YYYY-MM-DD):'); if (!end) return;
      try {
        const path = client.id + '/reports/' + Date.now() + '-' + file.name.replace(/[^a-zA-Z0-9._-]/g,'_');
        const upload = await db.storage.from('client-private-documents').upload(path,file,{contentType:'application/pdf',upsert:false});
        if (upload.error) throw upload.error;
        const insert = await db.from('client_reports').insert({portal_client_id:client.id,title:reportTitle,period_start:start,period_end:end,storage_path:path,file_name:file.name,status:'published',published_at:new Date().toISOString()});
        if (insert.error) { await db.storage.from('client-private-documents').remove([path]); throw insert.error; }
        await load(); say('Report uploaded and published for ' + client.business_name + '.');
      } catch (e) { say(e.message,true); }
    };
    input.click();
  }
  async function actions() {
    const choice = prompt('Type NEW to create client + agreement link, TEMPLATE to save/update the master agreement, or REPORT to upload a monthly PDF report.');
    try {
      if (!choice) return;
      const action = choice.trim().toLowerCase();
      if (action === 'new') await createInvite();
      else if (action === 'template') await createTemplate();
      else if (action === 'report') await uploadReport();
    } catch (e) { say(e.message,true); }
  }
  box.addEventListener('click', async event => {
    const b = event.target.closest('[data-portal-pdf]'); if (!b) return;
    const a = agreements.get(b.dataset.portalPdf); if (!a || !a.pdf_storage_path) return;
    try {
      await ensureAdmin();
      const {data,error} = await db.storage.from('client-private-documents').createSignedUrl(a.pdf_storage_path,90,{download:a.agreement_number+'.pdf'});
      if (error) throw error;
      window.open(data.signedUrl,'_blank','noopener');
    } catch (e) { say(e.message,true); }
  });
  tabs.addEventListener('click',event=>{
    const b = event.target.closest('button');
    if (b === tab) { event.preventDefault(); event.stopImmediatePropagation(); load(); }
    else if (active) { active=false; addButton.textContent='+ Add New'; }
  },true);
  addButton.addEventListener('click',event=>{
    if (!active) return;
    event.preventDefault(); event.stopImmediatePropagation(); actions();
  },true);
})();