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
  let clientRecords = new Map();
  let publicClientRecords = new Map();
  let selectedPublicClientId = null;
  let editingPortalRecord = null;
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function say(text, error) { message.textContent = text; message.style.color = error ? '#e08b8b' : '#d4af37'; }
  async function ensureAdmin() {
    const result = await db.auth.getUser();
    if (result.error || !result.data.user || result.data.user.id !== ADMIN_ID) throw new Error('Only the Royal Digital admin can manage client portal records.');
    return result.data.user;
  }
  let portalView = 'clients';
  let portalReports = [];
  let portalInvites = [];
  let branchRecords = [];
  function portalNav() {
    return '<div class="rdp-portal-nav" id="rdPortalViews">' +
      ['clients','agreements','reports','invitations'].map(v =>
        '<button type="button" data-portal-view="'+v+'" class="'+(portalView===v?'active':'')+'">'+
        ({clients:'Clients',agreements:'Agreements',reports:'Monthly Reports',invitations:'Invitations'}[v])+'</button>'
      ).join('') + '</div>';
  }
  function renderPortalView() {
    const nav=portalNav();
    if(portalView==='clients') {
      const latest=new Map();
      Array.from(agreements.values()).forEach(a=>{if(!latest.has(a.portal_client_id))latest.set(a.portal_client_id,a);});
      const clients=Array.from(clientRecords.values());
      const rows=clients.length?clients.map(c=>{
        const a=latest.get(c.id);
        const price=c.package_price==null?'Price not set':'₹'+Number(c.package_price).toLocaleString('en-IN');
        const editProfile='<button class="secondary" data-client-edit="'+esc(c.id)+'">Edit Client</button>';
        const deleteClient='<button class="secondary" style="border-color:#a33;color:#f28b82" data-client-delete="'+esc(c.id)+'">Delete Client</button>';
        const edit=a&&a.status==='invited'&&!a.accepted_at&&!a.pdf_storage_path?'<button class="secondary" data-portal-edit="'+esc(a.id)+'">Edit Invitation</button>':'';
        const statusAction=c.status==='active'
          ? '<button class="secondary" data-portal-status="paused" data-client-id="'+esc(c.id)+'">Pause</button><button class="secondary" data-portal-status="closed" data-client-id="'+esc(c.id)+'">Close</button>'
          : c.status==='paused'
            ? '<button class="secondary" data-portal-status="active" data-client-id="'+esc(c.id)+'">Resume</button>'
            : c.status==='closed'
              ? '<button class="secondary" data-portal-status="active" data-client-id="'+esc(c.id)+'">Reopen</button>'
              : '<small>Awaiting client activation</small>';
        const pdf=a&&a.status==='accepted'&&a.pdf_storage_path?'<button class="secondary" data-portal-pdf="'+esc(a.id)+'">Accepted PDF</button>':'';
        const branches=branchRecords.filter(x=>x.portal_client_id===c.id);
        const mappedFrom=branches.filter(x=>x.source_client_id).length;
        const publicClient=c.public_client_id?publicClientRecords.get(String(c.public_client_id)):null;
        const clientLogo=publicClient&&publicClient.logo_url?'<img src="'+esc(publicClient.logo_url)+'" alt="'+esc(c.business_name)+' logo" loading="lazy" style="width:140px;height:140px;object-fit:contain;border-radius:12px;background:#080808;border:1px solid #333;padding:7px;flex:0 0 140px">':'<div class="video-thumb" style="width:140px;height:140px;flex:0 0 140px;font-size:30px">RD</div>';
        return '<div class="item"><div class="item-info" style="align-items:center;gap:18px">'+clientLogo+'<div style="min-width:0"><strong style="font-size:22px;line-height:1.25">'+esc(c.business_name)+'</strong><small>'+esc(c.contact_name)+' · '+esc(c.email)+' · '+esc(c.phone)+'</small><small>'+esc(c.package_name||'No package')+' · '+price+'</small><span class="status">'+esc(c.status)+'</span><small>'+(branches.length?branches.length+' child panel(s) / location(s)':'Single location / branches not added')+(mappedFrom?' · '+mappedFrom+' mapped existing client(s)':'')+'</small><small>'+(a?'Agreement '+esc(a.agreement_number)+' · '+esc(a.status):'No agreement yet')+'</small></div></div><div class="actions"><button class="secondary" data-portal-branches="'+esc(c.id)+'">Manage / Map Child Clients</button>'+editProfile+deleteClient+edit+pdf+statusAction+'</div></div>';
      }).join(''):'<div class="empty">No clients yet. Use Client Portal Actions to create a client invitation.</div>';
      box.innerHTML=nav+rows; return;
    }
    if(portalView==='agreements') {
      const rows=Array.from(agreements.values());
      box.innerHTML=nav+(rows.length?rows.map(a=>{
        const c=clientRecords.get(a.portal_client_id)||{};
        const publicClient=c.public_client_id?publicClientRecords.get(String(c.public_client_id)):null;
        const clientLogo=publicClient&&publicClient.logo_url?'<img src="'+esc(publicClient.logo_url)+'" alt="" style="width:76px;height:76px;object-fit:contain;border-radius:12px;background:#080808;border:1px solid #3d3d3d;padding:5px;flex:0 0 76px">':'<div class="video-thumb" style="width:76px;height:76px;flex:0 0 76px;font-size:22px">RD</div>';
        const clientName=c.business_name||publicClient&&publicClient.name||a.client_name_snapshot||'Client';
        const edit=a.status==='invited'&&!a.accepted_at&&!a.pdf_storage_path?'<button class="secondary" data-portal-edit="'+esc(a.id)+'">Edit</button>':'';
        const pdf=a.status==='accepted'&&a.pdf_storage_path?'<button class="secondary" data-portal-pdf="'+esc(a.id)+'">Download PDF</button>':'';
        return '<div class="item"><div style="display:flex;align-items:center;gap:14px;margin-bottom:12px;min-width:0">'+clientLogo+'<div style="min-width:0"><strong style="display:block;font-size:21px;line-height:1.25;color:#fff;font-weight:800">'+esc(clientName)+'</strong><small style="display:block;margin-top:4px">'+esc(a.client_email_snapshot||c.email||'')+'</small></div></div><div style="border-top:1px solid #333;padding-top:10px;margin-left:0"><small style="display:block;color:#aaa;font-size:12px;text-transform:uppercase;letter-spacing:.06em">Agreement</small><strong style="display:block;font-size:14px;line-height:1.35;color:#ddd;font-weight:600;margin-top:3px">'+esc(a.title||'Service Agreement')+'</strong><small style="display:block;margin-top:5px">'+esc(a.agreement_number)+' · '+esc(a.status)+'</small></div><div class="actions">'+edit+pdf+'</div></div>';
      }).join(''):'<div class="empty">No agreements found.</div>'); return;
    }
    if(portalView==='reports') {
      box.innerHTML=nav+(portalReports.length?portalReports.map(r=>{
        const c=clientRecords.get(r.portal_client_id)||{};
        const branch=branchRecords.find(x=>x.id===r.branch_id);
        return '<div class="item"><div class="item-info"><div class="video-thumb">PDF</div><div><strong>'+esc(r.title)+'</strong><small>'+esc(c.business_name||'Client')+' · '+(branch?esc(branch.branch_name):'All branches')+' · '+esc(r.period_start)+' to '+esc(r.period_end)+'</small><small>'+esc(r.file_name)+' · '+esc(r.status)+'</small></div></div><div class="actions">'+(r.status==='published'?'<button class="secondary" data-report-download="'+esc(r.id)+'">Download</button><button class="secondary" data-report-archive="'+esc(r.id)+'">Archive</button>':'<span class="status">Archived</span>')+'</div></div>';
      }).join(''):'<div class="empty">No monthly reports uploaded yet. Use Client Portal Actions → Upload Monthly PDF Report.</div>'); return;
    }
    box.innerHTML=nav+(portalInvites.length?portalInvites.map(i=>{
      const c=clientRecords.get(i.portal_client_id)||{};
      const state=i.revoked_at?'Revoked':i.used_at?'Used':new Date(i.expires_at)<new Date()?'Expired':'Pending';
      return '<div class="item"><div class="item-info"><div class="video-thumb">INV</div><div><strong>'+esc(c.business_name||'Client Invitation')+'</strong><small>'+esc(i.invite_email)+'</small><small>Expires: '+esc(new Date(i.expires_at).toLocaleString('en-IN'))+'</small><span class="status">'+state+'</span></div></div><div class="actions">'+(!i.used_at&&!i.revoked_at?'<button class="danger" data-invite-revoke="'+esc(i.id)+'">Revoke</button>':'')+'</div></div>';
    }).join(''):'<div class="empty">No invitations found.</div>');
  }
  async function load() {
    active = true;
    title.textContent = 'Client Portal — Management';
    addButton.textContent = '+ Client Portal Actions';
    tabs.querySelectorAll('button').forEach(b => b.classList.toggle('active', b === tab));
    box.textContent = 'Loading client portal records…';
    try {
      await ensureAdmin();
      const [cr,ar,rr,ir,br,pr]=await Promise.all([
        db.from('portal_clients').select('id,business_name,contact_name,email,phone,address,instagram_handle,public_client_id,package_name,package_price,package_frequency,package_details,service_start_date,service_end_date,status,created_at').order('created_at',{ascending:false}),
        db.from('client_agreements').select('id,portal_client_id,agreement_number,title,status,pdf_storage_path,accepted_at,viewed_at,template_id,package_snapshot,agreement_html_snapshot,client_name_snapshot,client_email_snapshot,client_phone_snapshot,created_at').order('created_at',{ascending:false}),
        db.from('client_reports').select('id,portal_client_id,title,period_start,period_end,storage_path,file_name,status,published_at,created_at,branch_id').order('created_at',{ascending:false}),
        db.from('client_invites').select('id,portal_client_id,agreement_id,invite_email,expires_at,used_at,revoked_at,created_at').order('created_at',{ascending:false}),
        db.from('client_branches').select('id,portal_client_id,branch_name,address,status,display_order,source_client_id').order('display_order'),
        db.from('clients').select('id,name,logo_url').order('display_order',{ascending:true})
      ]);
      for(const result of [cr,ar,rr,ir,br,pr]) if(result.error) throw result.error;
      agreements=new Map((ar.data||[]).map(a=>[a.id,a]));
      clientRecords=new Map((cr.data||[]).map(c=>[c.id,c]));
      publicClientRecords=new Map((pr.data||[]).map(c=>[String(c.id),c]));
      portalReports=rr.data||[];
      portalInvites=ir.data||[];
      branchRecords=br.data||[];
      renderPortalView();
    } catch(e) { box.textContent=e.message; }
  }

  const MONTHS = ['January','February','March','April','May','June','July','August','September','October','November','December'];
  const FIXED_OBJECTIVES = [
    'Showcase hotel ambiance, food and facilities to attract more guests.',
    'Create engaging and brand-focused content for better reach.',
    'Build trust through real customer experiences and reviews.',
    'Promote offers and events to increase footfall and bookings.'
  ];
  let portalPackages = [];
  function setupPortalModals() {
    if (document.getElementById('rdPortalActionModal')) return;
    const navStyle=document.createElement('style');
    navStyle.textContent='.rdp-portal-nav{display:flex;gap:7px;overflow-x:auto;padding:10px 0 16px;margin-bottom:8px}.rdp-portal-nav button{white-space:nowrap;background:#292929;color:#eee;border:1px solid #494949;border-radius:7px;padding:9px 13px;font-weight:700}.rdp-portal-nav button.active{background:#d4af37;color:#080808;border-color:#d4af37}';
    document.head.appendChild(navStyle);
    const style=document.createElement('style');
    style.textContent =
      '.rdp-overlay{position:fixed;inset:0;z-index:10020;display:none;align-items:center;justify-content:center;padding:14px;background:rgba(0,0,0,.82)}' +
      '.rdp-overlay.show{display:flex}.rdp-modal{width:min(100%,760px);max-height:94vh;overflow:auto;background:#141414;border:1px solid #94752b;border-radius:17px;padding:22px;box-shadow:0 20px 70px #000;color:#fff}' +
      '.rdp-modal h2{margin:0 0 6px;color:#d4af37;font-size:25px}.rdp-hint{color:#aaa;font-size:12px;margin:0 0 18px;line-height:1.5}' +
      '.rdp-section{border:1px solid #333;border-radius:12px;padding:14px;margin:14px 0}.rdp-section h3{font-size:14px;color:#d4af37;margin:0 0 12px;letter-spacing:.04em}' +
      '.rdp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 13px}.rdp-field{min-width:0}.rdp-field.full{grid-column:1/-1}' +
      '.rdp-field label{display:block;font-size:12px;color:#ddd;margin:0 0 5px}.rdp-field input,.rdp-field select,.rdp-field textarea{width:100%;margin:0;padding:11px 12px;background:#080808;color:#fff;border:1px solid #55451e;border-radius:8px;font:14px Arial,sans-serif;min-height:42px}' +
      '.rdp-field textarea{min-height:85px;resize:vertical;line-height:1.45}.rdp-actions{display:flex;justify-content:flex-end;gap:9px;flex-wrap:wrap;margin-top:17px}' +
      '.rdp-plan-entry{border:1px solid #4a3d22;border-radius:10px;padding:11px;margin:9px 0}.rdp-entry-head{color:#d4af37;font-size:12px;font-weight:800;letter-spacing:.08em;margin-bottom:8px}.rdp-mini-button{background:#292929;color:#f0d28e;border:1px solid #665226;border-radius:7px;padding:8px 11px;margin-top:8px}.rdp-objective-row{display:flex;gap:8px;align-items:center;margin:8px 0}.rdp-objective-row input{flex:1;min-width:0}.rdp-remove-objective{background:#382626;color:#f2b3b3;border:1px solid #784848;border-radius:7px;padding:9px 11px}' +
      '.rdp-actions button{padding:11px 16px;border-radius:8px;font-weight:700}.rdp-secondary{background:#333!important;color:#fff!important}.rdp-note{font-size:11px;color:#aaa;line-height:1.45;margin-top:5px}' +
      '.rdp-result-link{display:block;width:100%;background:#080808;color:#fff;border:1px solid #55451e;border-radius:8px;padding:12px;margin:12px 0;overflow-wrap:anywhere}' +
      '@media(max-width:560px){.rdp-modal{padding:16px}.rdp-grid{grid-template-columns:1fr}.rdp-field.full{grid-column:auto}.rdp-modal h2{font-size:22px}}';
    document.head.appendChild(style);
    const markup = [
      '<div class="rdp-overlay" id="rdPortalActionModal"><section class="rdp-modal" style="max-width:520px">',
      '<h2>Client Portal Actions</h2><p class="rdp-hint">Choose what you want to manage.</p><div class="rdp-section">',
      '<button type="button" style="width:100%;margin:5px 0" data-portal-action="new">+ New Client & 2-Page Agreement</button>',
      '<button type="button" class="rdp-secondary" style="width:100%;margin:5px 0" data-portal-action="template">Update Master Terms</button>',
      '<button type="button" class="rdp-secondary" style="width:100%;margin:5px 0" data-portal-action="report">Upload Monthly PDF Report</button>',
      '</div><div class="rdp-actions"><button type="button" class="rdp-secondary" data-portal-action="close">Close</button></div></section></div>',
      '<div class="rdp-overlay" id="rdPortalInviteModal"><form class="rdp-modal" id="rdPortalInviteForm">',
      '<h2>Create Client & Agreement</h2><p class="rdp-hint">Create a client invitation with a designed, two-page Royal Digital content plan and terms & conditions PDF. During testing, the invitation uses this preview environment.</p>',
      '<div class="rdp-section"><h3>01 · CLIENT DETAILS</h3><div class="rdp-grid">',
      '<div class="rdp-field full"><label for="rdRecordMode">Agreement For *</label><select id="rdRecordMode"><option value="new">New Client</option><option value="existing">Existing Client</option></select></div>',
      '<div class="rdp-field full" id="rdExistingClientWrap" style="display:none"><label for="rdExistingClient">Select Existing Client *</label><select id="rdExistingClient"><option value="">Select a client</option></select><div class="rdp-note">Select any existing client. Their profile/login will be reused and a separate new agreement will be created.</div></div>',
      '<div class="rdp-field full"><label for="rdClientType">Client Type *</label><select id="rdClientType"><option value="single">Single</option><option value="multiple">Multiple (Parent + Child Outlets)</option></select><div class="rdp-note">Multiple lets you list outlets covered by this parent agreement. You can map them later from Our Clients.</div></div>',
      '<div class="rdp-field"><label for="rdBusiness">Business / Client Name *</label><input id="rdBusiness" required maxlength="120" placeholder="e.g. Hotel Town Palace"></div>',
      '<div class="rdp-field"><label for="rdContact">Contact Person *</label><input id="rdContact" required maxlength="100" placeholder="Full name"></div>',
      '<div class="rdp-field"><label for="rdEmail">Client Email *</label><input id="rdEmail" type="email" required maxlength="180" placeholder="client@gmail.com"></div>',
      '<div class="rdp-field"><label for="rdPhone">Mobile Number *</label><input id="rdPhone" type="tel" required maxlength="20" placeholder="Mobile number"></div>',
      '<div class="rdp-field full"><label for="rdAddress">Business Address</label><input id="rdAddress" maxlength="300" placeholder="Full business address"></div>',
      '<div class="rdp-field full"><label for="rdInstagram">Instagram Handle</label><input id="rdInstagram" maxlength="100" placeholder="@business_handle"></div>',
      '</div></div>',
      '<div class="rdp-section" id="rdChildOutletsSection" style="display:none"><h3>CHILD OUTLETS COVERED BY THIS AGREEMENT</h3><div class="rdp-field full"><label for="rdChildOutlets">Child outlet names (one per line) *</label><textarea id="rdChildOutlets" placeholder="Anna Idli&#10;Anna Idli Express&#10;Oviya Cafe&#10;Cake Walk"></textarea><div class="rdp-note">These outlet names will appear in the agreement. Later map them under this parent from Our Clients. No separate agreement or login is created.</div></div></div>',
      '<div class="rdp-section"><h3>BRANCH DETAILS (OPTIONAL)</h3><div class="rdp-field full"><label for="rdBranches">Optional branch details (one per line)</label><textarea id="rdBranches" placeholder="Solapur Road | Full address | Phone | @instagram&#10;Station Road | Full address | Phone | @instagram"></textarea><div class="rdp-note">Format: Branch Name | Address | Phone | Instagram. Use only if you want branch panels created immediately; otherwise map later from Our Clients.</div></div></div>',
      '<div class="rdp-section"><h3>02 · PLAN & PACKAGE</h3><div class="rdp-grid">',
      '<div class="rdp-field full"><label for="rdPreset">Package Preset</label><select id="rdPreset"><option value="custom">Custom Monthly Content Plan</option></select><div class="rdp-note">Selecting a saved package auto-fills reels, creative posts and fee. You can still adjust the values below for a client-specific plan.</div></div>',
      '<div class="rdp-field"><label for="rdBilling">Billing Cycle *</label><select id="rdBilling"><option value="monthly">Monthly</option><option value="one_time">One-Time</option><option value="custom">Custom</option></select></div>',
      '<div class="rdp-field"><label for="rdMonth">Content Month *</label><select id="rdMonth"></select></div>',
      '<div class="rdp-field"><label for="rdYear">Year *</label><select id="rdYear"></select></div>',
      '<div class="rdp-field"><label for="rdReels">Video Content (Reels)</label><select id="rdReels"></select></div>',
      '<div class="rdp-field"><label for="rdPosts">Creative Posts</label><select id="rdPosts"></select></div>',
      '<div class="rdp-field"><label for="rdFee">Plan Fee (INR) *</label><input id="rdFee" type="number" min="0" step="1" required placeholder="e.g. 6000"></div>',
      '<div class="rdp-field full"><label for="rdPackageLabel">Package / Plan Name</label><input id="rdPackageLabel" maxlength="100" placeholder="e.g. Monthly Content Plan"></div>',
      '</div></div>',
      '<div class="rdp-section"><h3>03 · CONTENT PLAN DETAILS</h3><div class="rdp-grid">',
      '<div class="rdp-field full"><label for="rdVideoDetailMode">Video Details *</label><select id="rdVideoDetailMode"><option value="required">Required – Add reel-wise details</option><option value="not_required">Not Required – As per mutual requirements</option></select><div class="rdp-note">Not Required select karne par agreement mein automatically “As per mutual requirements” aayega.</div><div id="rdVideoItems"></div></div>',
      '<div class="rdp-field full"><label for="rdPostDetailMode">Creative Post Details *</label><select id="rdPostDetailMode"><option value="required">Required – Add post-wise details</option><option value="not_required">Not Required – As per mutual requirements</option></select><div class="rdp-note">Not Required select karne par agreement mein automatically “As per mutual requirements” aayega.</div><div id="rdPostItems"></div></div>',
      '<div class="rdp-field full"><label>Campaign Objectives – Editable defaults</label><div class="rdp-note">The four objectives below are pre-filled from your Hotel Town Palace reference. Edit the wording for each client category (restaurant, hospital, hotel, etc.).</div><div id="rdObjectiveItems"></div><button type="button" class="rdp-mini-button" id="rdAddObjective">+ Add Objective</button><div class="rdp-note">Up to 6 objectives. Remove any line that does not suit the client. The final text appears on Page 1.</div></div>',
      '<div class="rdp-field full"><label for="rdNotes">Additional Notes (optional)</label><textarea id="rdNotes" placeholder="Any extra inclusions, campaign notes or client-specific details..."></textarea></div>',
      '</div></div>',
      '<p class="rdp-note">The PDF follows the supplied manual layout: Page 1 Content Plan; Page 2 Terms & Conditions and acknowledgement. Existing signed agreements and the live website are not changed.</p>',
      '<div class="rdp-actions"><button type="button" class="rdp-secondary" id="rdInviteCancel">Cancel</button><button type="submit" id="rdInviteSubmit">Create Invitation</button></div>',
      '</form></div>',
      '<div class="rdp-overlay" id="rdPortalInviteResult"><section class="rdp-modal" style="max-width:560px">',
      '<h2>Invitation Created</h2><p class="rdp-hint" id="rdInviteResultText">Your client invitation is ready.</p>',
      '<input class="rdp-result-link" id="rdInviteResultLink" readonly><div class="rdp-actions">',
      '<button type="button" class="rdp-secondary" id="rdInviteResultClose">Close</button><button type="button" id="rdInviteCopy">Copy Invitation Link</button>',
      '</div></section></div>'
    ].join('');
    document.body.insertAdjacentHTML('beforeend',markup);
    document.getElementById('rdRecordMode').addEventListener('change',()=>toggleRecordMode());
    document.getElementById('rdExistingClient').addEventListener('change',event=>fillExistingClient(event.target.value));
    ['rdVideoDetailMode','rdPostDetailMode'].forEach(id=>document.getElementById(id).addEventListener('change',()=>toggleDetailRows()));
    document.getElementById('rdClientType').addEventListener('change',event=>{
      document.getElementById('rdChildOutletsSection').style.display=event.target.value==='multiple'?'block':'none';
    });
    const now=new Date();
    document.getElementById('rdMonth').innerHTML=MONTHS.map((m,i)=>'<option value="'+i+'">'+m+'</option>').join('');
    document.getElementById('rdMonth').value=String(now.getMonth());
    document.getElementById('rdYear').innerHTML=Array.from({length:4},(_,i)=>now.getFullYear()+i).map(y=>'<option value="'+y+'">'+y+'</option>').join('');
    document.getElementById('rdYear').value=String(now.getFullYear());
    ['rdReels','rdPosts'].forEach(id=>{document.getElementById(id).innerHTML=Array.from({length:16},(_,i)=>'<option value="'+i+'">'+i+'</option>').join('');});
    document.getElementById('rdReels').value='4';document.getElementById('rdPosts').value='6';
    document.getElementById('rdBilling').addEventListener('change',()=>{
      const monthly=document.getElementById('rdBilling').value==='monthly';
      document.getElementById('rdMonth').disabled=!monthly;document.getElementById('rdYear').disabled=!monthly;
    });
    document.getElementById('rdPreset').addEventListener('change',applyPackagePreset);
    document.getElementById('rdReels').addEventListener('change',()=>syncPlanRows('video',Number(document.getElementById('rdReels').value)));
    document.getElementById('rdPosts').addEventListener('change',()=>syncPlanRows('post',Number(document.getElementById('rdPosts').value)));
    document.getElementById('rdAddObjective').addEventListener('click',()=>addObjectiveInput(''));
    document.getElementById('rdObjectiveItems').addEventListener('click',e=>{
      const remove=e.target.closest('[data-remove-objective]');
      if(remove)remove.closest('.rdp-objective-row')?.remove();
    });
    document.getElementById('rdInviteCancel').addEventListener('click',()=>hidePortalModal('rdPortalInviteModal'));
    document.getElementById('rdPortalInviteForm').addEventListener('submit',submitPortalInvite);
    document.getElementById('rdPortalInviteModal').addEventListener('click',e=>{if(e.target.id==='rdPortalInviteModal')hidePortalModal('rdPortalInviteModal');});
    document.getElementById('rdPortalActionModal').addEventListener('click',async e=>{
      const b=e.target.closest('[data-portal-action]');if(!b)return;
      const action=b.dataset.portalAction;hidePortalModal('rdPortalActionModal');
      try{
        if(action==='new')await openInviteModal();
        else if(action==='template')await createTemplate();
        else if(action==='report')await uploadReport();
      }catch(err){say(err.message,true);}
    });
    document.getElementById('rdInviteResultClose').addEventListener('click',()=>hidePortalModal('rdPortalInviteResult'));
    document.getElementById('rdInviteCopy').addEventListener('click',async()=>{
      const input=document.getElementById('rdInviteResultLink');
      try{await navigator.clipboard.writeText(input.value);say('Invitation link copied.');}
      catch(_){input.focus();input.select();say('Select and copy the invitation link above.');}
    });
  }
  function toggleRecordMode(){
    const existing=document.getElementById('rdRecordMode').value==='existing';
    document.getElementById('rdExistingClientWrap').style.display=existing?'block':'none';
    ['rdBusiness','rdContact','rdEmail','rdPhone'].forEach(id=>{const el=document.getElementById(id);el.readOnly=existing;});
    if(!existing){document.getElementById('rdExistingClient').value='';selectedPublicClientId=null;['rdBusiness','rdContact','rdEmail','rdPhone'].forEach(id=>document.getElementById(id).readOnly=false);}
    else populateExistingClientOptions();
  }
  function populateExistingClientOptions(){
    const select=document.getElementById('rdExistingClient');
    const current=select.value;
    select.innerHTML='<option value="">Select from Our Clients</option>'+Array.from(publicClientRecords.values()).map(p=>{
      const linked=Array.from(clientRecords.values()).find(c=>String(c.public_client_id||'')===String(p.id));
      return '<option value="'+esc(p.id)+'">'+esc(p.name)+(linked?' · Portal linked':' · Portal setup needed')+'</option>';
    }).join('');
    if(current&&publicClientRecords.has(current))select.value=current;
  }
  function fillExistingClient(id){
    const p=publicClientRecords.get(String(id));if(!p)return;
    selectedPublicClientId=Number(p.id);
    const c=Array.from(clientRecords.values()).find(x=>String(x.public_client_id||'')===String(p.id));
    const fields={rdBusiness:c?.business_name||p.name,rdContact:c?.contact_name||'',rdEmail:c?.email||'',rdPhone:c?.phone||'',rdAddress:c?.address||'',rdInstagram:c?.instagram_handle||''};
    Object.entries(fields).forEach(([key,value])=>document.getElementById(key).value=value);
    ['rdBusiness','rdContact','rdEmail','rdPhone'].forEach(key=>{document.getElementById(key).readOnly=!!c;});
    const note=document.querySelector('#rdExistingClientWrap .rdp-note');
    if(note)note.textContent=c?'Linked portal profile found. A separate agreement will be created under this client login.':'This Our Clients entry has no portal profile yet. Add contact, email and phone below; a portal profile will be linked automatically when the agreement is created.';
  }
  function toggleDetailRows(){
    const video=document.getElementById('rdVideoDetailMode').value==='required';
    const post=document.getElementById('rdPostDetailMode').value==='required';
    const videoHost=document.getElementById('rdVideoItems');
    const postHost=document.getElementById('rdPostItems');
    videoHost.style.display=video?'block':'none';
    postHost.style.display=post?'block':'none';
    videoHost.querySelectorAll('.rdp-plan-title').forEach(input=>{input.required=video;});
    postHost.querySelectorAll('.rdp-plan-title').forEach(input=>{input.required=post;});
  }
  function hidePortalModal(id){const m=document.getElementById(id);if(m)m.classList.remove('show');}
  function showPortalModal(id){const m=document.getElementById(id);if(m)m.classList.add('show');}
  function splitLines(value){return String(value||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean).slice(0,16);}
  function syncPlanRows(kind,count){
    const isVideo=kind==='video';
    const host=document.getElementById(isVideo?'rdVideoItems':'rdPostItems');
    if(!host)return;
    const old=Array.from(host.querySelectorAll('.rdp-plan-entry')).map(row=>({
      title:row.querySelector('.rdp-plan-title')?.value||'',
      description:row.querySelector('.rdp-plan-description')?.value||''
    }));
    const noun=isVideo?'Reel':'Post';
    const detailsRequired=document.getElementById(isVideo?'rdVideoDetailMode':'rdPostDetailMode').value==='required';
    const safeCount=Math.max(0,Math.min(15,Number(count)||0));
    host.innerHTML='';
    for(let i=0;i<safeCount;i++){
      const title=old[i]?.title||'',description=old[i]?.description||'';
      host.insertAdjacentHTML('beforeend',
        '<div class="rdp-plan-entry" data-plan-index="'+i+'">'+
          '<div class="rdp-entry-head">'+noun.toUpperCase()+' '+String(i+1).padStart(2,'0')+'</div>'+
          '<div class="rdp-grid">'+
            '<div class="rdp-field"><label>'+noun+' '+(i+1)+' Title *</label><input class="rdp-plan-title"'+(detailsRequired?' required':'')+' maxlength="120" value="'+esc(title)+'" placeholder="Enter '+noun.toLowerCase()+' title"></div>'+
            '<div class="rdp-field"><label>'+noun+' '+(i+1)+' Description</label><input class="rdp-plan-description" maxlength="240" value="'+esc(description)+'" placeholder="Describe this '+noun.toLowerCase()+'"></div>'+
          '</div>'+
        '</div>');
    }
  }
  function collectPlanRows(kind){
    const host=document.getElementById(kind==='video'?'rdVideoItems':'rdPostItems');
    return Array.from(host.querySelectorAll('.rdp-plan-entry')).map((row,index)=>{
      const title=row.querySelector('.rdp-plan-title').value.trim();
      const description=row.querySelector('.rdp-plan-description').value.trim();
      if(!title)throw new Error((kind==='video'?'Reel ':'Creative Post ')+(index+1)+' needs a title.');
      return description?title+' | '+description:title;
    });
  }
  function addObjectiveInput(value){
    const host=document.getElementById('rdObjectiveItems');
    if(!host)return;
    const current=host.querySelectorAll('.rdp-objective-row').length;
    if(current>=6){say('Maximum 6 campaign objectives allowed.',true);return;}
    const n=current+1;
    host.insertAdjacentHTML('beforeend',
      '<div class="rdp-objective-row">'+
        '<input class="rdp-objective-input" maxlength="220" value="'+esc(value||'')+'" placeholder="Objective '+n+' – enter client-specific objective" aria-label="Campaign objective '+n+'">'+
        '<button type="button" class="rdp-remove-objective" data-remove-objective aria-label="Remove objective">×</button>'+
      '</div>');
  }
  function setObjectives(items){
    const host=document.getElementById('rdObjectiveItems');
    if(!host)return;
    host.innerHTML='';
    const values=Array.isArray(items)&&items.length?items:FIXED_OBJECTIVES;
    values.slice(0,6).forEach(item=>addObjectiveInput(String(item||'')));
  }
  function collectObjectives(){
    return Array.from(document.querySelectorAll('#rdObjectiveItems .rdp-objective-input'))
      .map(input=>input.value.trim()).filter(Boolean).slice(0,6);
  }
  function populatePlanRows(kind,items,count){
    const rows=Array.isArray(items)?items:[];
    const rowCount=Math.max(Number(count)||0,rows.length);
    syncPlanRows(kind,rowCount);
    const host=document.getElementById(kind==='video'?'rdVideoItems':'rdPostItems');
    Array.from(host.querySelectorAll('.rdp-plan-entry')).forEach((row,index)=>{
      const parts=String(rows[index]||'').split('|');
      row.querySelector('.rdp-plan-title').value=(parts.shift()||'').trim();
      row.querySelector('.rdp-plan-description').value=parts.join('|').trim();
    });
  }
  async function openInviteModal(editRecord){
    await ensureAdmin();
    const result=await db.from('packages').select('id,name,starting_price,description,features').eq('is_active',true).order('display_order',{ascending:true});
    if(result.error)throw result.error;
    portalPackages=result.data||[];
    const preset=document.getElementById('rdPreset');
    preset.innerHTML='<option value="custom">Custom Monthly Content Plan</option>'+portalPackages.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · ₹'+Number(p.starting_price||0).toLocaleString('en-IN')+'</option>').join('');
    const form=document.getElementById('rdPortalInviteForm');form.reset();
    document.getElementById('rdRecordMode').value='new';toggleRecordMode();
    document.getElementById('rdVideoDetailMode').value='required';document.getElementById('rdPostDetailMode').value='required';toggleDetailRows();
    document.getElementById('rdClientType').value='single';
    document.getElementById('rdChildOutlets').value='';
    document.getElementById('rdChildOutletsSection').style.display='none';
    const now=new Date();
    document.getElementById('rdMonth').value=String(now.getMonth());document.getElementById('rdYear').value=String(now.getFullYear());
    document.getElementById('rdReels').value='4';document.getElementById('rdPosts').value='6';document.getElementById('rdPreset').value='custom';
    document.getElementById('rdBilling').value='monthly';document.getElementById('rdPackageLabel').value='Monthly Content Plan';
    document.getElementById('rdFee').value='';document.getElementById('rdNotes').value='';
    populatePlanRows('video',[],4);populatePlanRows('post',[],6);
    setObjectives(FIXED_OBJECTIVES);
    document.getElementById('rdMonth').disabled=false;document.getElementById('rdYear').disabled=false;
    document.getElementById('rdEmail').readOnly=false;
    editingPortalRecord=null;
    const heading=document.querySelector('#rdPortalInviteModal h2');
    const intro=document.querySelector('#rdPortalInviteModal .rdp-hint');
    const submit=document.getElementById('rdInviteSubmit');
    heading.textContent='Create Client & Agreement';
    intro.textContent='Create a client invitation with a designed, two-page Royal Digital content plan and terms & conditions PDF. During testing, the invitation uses this preview environment.';
    submit.textContent='Create Invitation';
    if(editRecord){
      const client=editRecord.client,agreement=editRecord.agreement;
      const snapshot=agreement.package_snapshot||{};
      const details=snapshot.package_details||client.package_details||{};
      const plan=details.plan||client.package_details?.plan||{};
      editingPortalRecord={client,agreement};
      document.getElementById('rdBusiness').value=client.business_name||'';
      document.getElementById('rdClientType').value=plan.clientType==='multiple'?'multiple':'single';
      document.getElementById('rdChildOutlets').value=Array.isArray(plan.childOutlets)?plan.childOutlets.join('\n'):'';
      document.getElementById('rdChildOutletsSection').style.display=plan.clientType==='multiple'?'block':'none';
      document.getElementById('rdContact').value=client.contact_name||'';
      document.getElementById('rdEmail').value=client.email||'';
      document.getElementById('rdEmail').readOnly=true;
      document.getElementById('rdPhone').value=client.phone||'';
      document.getElementById('rdAddress').value=client.address||'';
      document.getElementById('rdInstagram').value=client.instagram_handle||'';
      const matchedPackage=portalPackages.find(p=>p.name===client.package_name);
      document.getElementById('rdPreset').value=matchedPackage?String(matchedPackage.id):'custom';
      const billing=plan.billingFrequency||client.package_frequency||'monthly';
      document.getElementById('rdBilling').value=billing;
      const monthIndex=MONTHS.indexOf(plan.month||'');
      if(monthIndex>=0)document.getElementById('rdMonth').value=String(monthIndex);
      if(plan.year)document.getElementById('rdYear').value=String(plan.year);
      document.getElementById('rdReels').value=String(Number(plan.reelsCount??4));
      document.getElementById('rdPosts').value=String(Number(plan.postsCount??6));
      document.getElementById('rdFee').value=String(plan.fee??client.package_price??'');
      document.getElementById('rdPackageLabel').value=plan.packageName||client.package_name||'Monthly Content Plan';
      document.getElementById('rdVideoDetailMode').value=plan.videoDetailMode==='not_required'?'not_required':'required';
      document.getElementById('rdPostDetailMode').value=plan.postDetailMode==='not_required'?'not_required':'required';
      toggleDetailRows();
      populatePlanRows('video',plan.videoDetailMode==='not_required'?[]:(plan.videoConcepts||[]),Number(plan.reelsCount??4));
      populatePlanRows('post',plan.postDetailMode==='not_required'?[]:(plan.postConcepts||[]),Number(plan.postsCount??6));
      setObjectives(plan.objectives);
      document.getElementById('rdNotes').value=plan.notes||'';
      document.getElementById('rdMonth').disabled=billing!=='monthly';
      document.getElementById('rdYear').disabled=billing!=='monthly';
      heading.textContent='Edit Existing Client Agreement';
      intro.textContent='Editing the existing '+client.email+' client record. The same Google login and agreement record will remain; no duplicate client or new invitation link will be created.';
      submit.textContent='Save Changes to Existing Agreement';
    }
    showPortalModal('rdPortalInviteModal');
  }
  function applyPackagePreset(){
    const id=document.getElementById('rdPreset').value;
    const p=portalPackages.find(x=>String(x.id)===String(id));
    if(!p){document.getElementById('rdPackageLabel').value='Monthly Content Plan';return;}
    const features=Array.isArray(p.features)?p.features.join('\n'):String(p.features||'');
    const videoMatch=features.match(/(\d+)\s+(?:Professional\s+)?Videos?/i);
    const postMatch=features.match(/(\d+)\s+(?:Premium\s+)?Creative(?:\s+Social Media)?\s+Posts?/i);
    if(videoMatch)document.getElementById('rdReels').value=String(Math.min(15,Number(videoMatch[1])));
    if(postMatch)document.getElementById('rdPosts').value=String(Math.min(15,Number(postMatch[1])));
    document.getElementById('rdFee').value=Number(p.starting_price||0);
    document.getElementById('rdPackageLabel').value=p.name;
    syncPlanRows('video',Number(document.getElementById('rdReels').value));
    syncPlanRows('post',Number(document.getElementById('rdPosts').value));
  }
  async function submitPortalInvite(event){
    event.preventDefault();
    const form=event.currentTarget,btn=document.getElementById('rdInviteSubmit');
    if(!form.reportValidity())return;
    try{
      await ensureAdmin();
      const business=document.getElementById('rdBusiness').value.trim();
      const contact=document.getElementById('rdContact').value.trim();
      const email=document.getElementById('rdEmail').value.trim().toLowerCase();
      const phone=document.getElementById('rdPhone').value.trim();
      const fee=Number(document.getElementById('rdFee').value);
      const reelsCount=Number(document.getElementById('rdReels').value),postsCount=Number(document.getElementById('rdPosts').value);
      if(!Number.isFinite(fee)||fee<0)throw new Error('Enter a valid plan fee.');
      if(reelsCount+postsCount===0)throw new Error('Select at least one deliverable: reels or creative posts.');
      const monthIndex=Number(document.getElementById('rdMonth').value),year=Number(document.getElementById('rdYear').value);
      const billingFrequency=document.getElementById('rdBilling').value;
      const monthLabel=MONTHS[monthIndex]+' '+year;
      const selectedId=document.getElementById('rdPreset').value;
      const pkg=selectedId==='custom'?null:portalPackages.find(x=>String(x.id)===String(selectedId));
      const packageName=document.getElementById('rdPackageLabel').value.trim()||(pkg?pkg.name:'Monthly Content Plan');
      const videoDetailMode=document.getElementById('rdVideoDetailMode').value;
      const postDetailMode=document.getElementById('rdPostDetailMode').value;
      const videoConcepts=videoDetailMode==='not_required'?(reelsCount?['As per mutual requirements']:[]):collectPlanRows('video');
      const postConcepts=postDetailMode==='not_required'?(postsCount?['As per mutual requirements']:[]):collectPlanRows('post');
      const objectives=collectObjectives();
      if(!objectives.length)throw new Error('Add at least one Campaign Objective. It will appear on Page 1.');
      const notes=document.getElementById('rdNotes').value.trim(),address=document.getElementById('rdAddress').value.trim(),instagram=document.getElementById('rdInstagram').value.trim();
      const clientType=document.getElementById('rdClientType').value;
      const childOutlets=document.getElementById('rdChildOutlets').value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
      if(clientType==='multiple'&&!childOutlets.length)throw new Error('Add at least one child outlet for a Multiple client.');
      if(childOutlets.length>100)throw new Error('Maximum 100 child outlets can be listed.');
      if(new Set(childOutlets.map(x=>x.toLowerCase())).size!==childOutlets.length)throw new Error('Duplicate child outlet names found.');
      const branchRows=document.getElementById('rdBranches').value.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map((line,index)=>{
        const parts=line.split('|').map(x=>x.trim());
        if(!parts[0])throw new Error('Branch '+(index+1)+' needs a name.');
        return {branch_name:parts[0],address:parts[1]||null,phone:parts[2]||null,instagram_handle:parts[3]||null,display_order:index};
      });
      if(branchRows.length>100)throw new Error('Maximum 100 branches can be added at once.');
      const firstDate=new Date(year,monthIndex,1),lastDate=new Date(year,monthIndex+1,0);
      const dateOnly=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
      const plan={
        schema:'rd-monthly-content-plan-v1',clientType,childOutlets:clientType==='multiple'?childOutlets:[],packageName,month:MONTHS[monthIndex],year,monthLabel,billingFrequency,
        reelsCount,postsCount,fee,videoDetailMode,postDetailMode,videoConcepts,postConcepts,objectives,notes,
        serviceStartDate:billingFrequency==='monthly'?dateOnly(firstDate):null,
        serviceEndDate:billingFrequency==='monthly'?dateOnly(lastDate):null
      };
      const isEditing=Boolean(editingPortalRecord);
      btn.disabled=true;btn.textContent=isEditing?'Saving changes…':'Creating invitation…';
      if(isEditing){
        say('Updating the existing client and invited agreement…');
        const update=await db.functions.invoke('update-client-agreement',{body:{
          portal_client_id:editingPortalRecord.client.id,
          agreement_id:editingPortalRecord.agreement.id,
          client:{business_name:business,contact_name:contact,email,phone,address,instagram_handle:instagram},
          agreement:{title:'Royal Digital Month Content Plan & Service Agreement',plan}
        }});
        if(update.error)throw update.error;
        if(!update.data||!update.data.success)throw new Error(update.data?.error||'The existing agreement could not be updated.');
        hidePortalModal('rdPortalInviteModal');
        editingPortalRecord=null;
        await load();
        say('Updated the existing agreement '+update.data.agreement_number+' for '+email+'. Same client login retained; no new invitation was created.');
        return;
      }
      const recordMode=document.getElementById('rdRecordMode').value;
      const selectedPublicClientIdValue=recordMode==='existing'?Number(document.getElementById('rdExistingClient').value)||null:null;
      const linkedPortalClient=selectedPublicClientIdValue?Array.from(clientRecords.values()).find(c=>String(c.public_client_id||'')===String(selectedPublicClientIdValue)):null;
      const existingPortalClientId=linkedPortalClient?.id||null;
      if(recordMode==='existing'&&!selectedPublicClientIdValue)throw new Error('Select a client from Our Clients first.');
      say(recordMode==='existing'?'Creating a new agreement for the existing client…':'Creating client and agreement invitation…');
      const result=await db.functions.invoke('create-client-invite',{body:{
        existing_portal_client_id:existingPortalClientId,
        public_client_id:selectedPublicClientIdValue,
        client:{business_name:business,contact_name:contact,email,phone,address,instagram_handle:instagram,package_name:packageName,package_price:fee,package_frequency:billingFrequency,package_details:{deliverables:['Video Content (Reels): '+reelsCount,'Creative Posts: '+postsCount,...videoConcepts,...postConcepts],plan}},
        agreement:{title:'Royal Digital Month Content Plan & Service Agreement',plan},
        portal_origin:location.origin
      }});
      if(result.error)throw result.error;
      const data=result.data;
      if(!data||!data.success||!data.invite_url)throw new Error(data&&data.error?data.error:'Invitation link was not created.');
      if(branchRows.length&&!existingPortalClientId){
        const parent=await db.from('portal_clients').select('id').eq('email',email).single();
        if(parent.error||!parent.data)throw new Error('Invitation created, but the parent client could not be located to save branch locations: '+(parent.error?.message||'Client not found.'));
        const savedBranches=await db.from('client_branches').insert(branchRows.map(x=>({...x,portal_client_id:parent.data.id})));
        if(savedBranches.error)throw new Error('Invitation created, but branch locations could not be saved: '+savedBranches.error.message);
      }
      document.getElementById('rdInviteResultText').textContent='Agreement '+data.agreement_number+' has been created for '+business+'. '+(branchRows.length?branchRows.length+' branch location(s) added under one client login. ':'')+'The invitation is valid until '+new Date(data.expires_at).toLocaleDateString('en-IN')+'.';
      document.getElementById('rdInviteResultLink').value=data.invite_url;
      hidePortalModal('rdPortalInviteModal');showPortalModal('rdPortalInviteResult');
      await load();say('Client invitation created: '+data.agreement_number);
    }catch(err){say(err.message,true);}
    finally{btn.disabled=false;btn.textContent=editingPortalRecord?'Save Changes to Existing Agreement':'Create Invitation';}
  }

  setupPortalModals();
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
  async function uploadReport() {
    await ensureAdmin();
    const {data:clients,error} = await db.from('portal_clients').select('id,business_name').order('business_name');
    if (error) throw error;
    if (!clients || !clients.length) { say('Create a client first.',true); return; }
    const options = clients.map((c,i)=>(i+1)+'. '+c.business_name).join('\n');
    const choice = Number(prompt('Choose client number:\n'+options,'1'));
    if (!choice || !clients[choice-1]) return;
    const client = clients[choice-1];
    const {data:branches,error:branchError}=await db.from('client_branches').select('id,branch_name').eq('portal_client_id',client.id).eq('status','active').order('display_order');
    if(branchError)throw branchError;
    let branchId=null;
    if(branches&&branches.length){
      const branchOptions=['0. All branches / combined report',...branches.map((b,i)=>(i+1)+'. '+b.branch_name)].join('\n');
      const selected=prompt('Choose report scope:\n'+branchOptions,'0');
      if(selected===null)return;
      const number=Number(selected);
      if(!Number.isInteger(number)||number<0||number>branches.length){say('Invalid branch selection.',true);return;}
      branchId=number===0?null:branches[number-1].id;
    }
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
        const insert = await db.from('client_reports').insert({portal_client_id:client.id,branch_id:branchId,title:reportTitle,period_start:start,period_end:end,storage_path:path,file_name:file.name,status:'published',published_at:new Date().toISOString()});
        if (insert.error) { await db.storage.from('client-private-documents').remove([path]); throw insert.error; }
        await load(); say('Report uploaded and published for ' + client.business_name + '.');
      } catch (e) { say(e.message,true); }
    };
    input.click();
  }
  function actions() { setupPortalModals(); showPortalModal('rdPortalActionModal'); }
  async function manageBranches(clientId){
    await ensureAdmin();
    const client=clientRecords.get(clientId);
    if(!client)throw new Error('Client record not found.');
    const {data:rows,error}=await db.from('client_branches').select('id,branch_name,address,phone,email,instagram_handle,status,display_order').eq('portal_client_id',clientId).order('display_order');
    if(error)throw error;
    const list=rows||[];
    const action=prompt('Manage child businesses / branches for '+client.business_name+'\n\n1. Add new child / branch\n2. Edit branch details\n3. Pause / resume branch\n4. Close branch\n5. Delete branch\n6. Map an existing client as a child\n7. Add an outlet listed in the agreement\n\nEnter 1–7.','1');
    if(action===null)return;
    if(action==='1'){
      const name=prompt('Branch name:');if(!name||!name.trim())return;
      const address=prompt('Branch address:')||'';
      const phone=prompt('Branch phone (optional):')||'';
      const instagram=prompt('Branch Instagram (optional):')||'';
      const result=await db.from('client_branches').insert({portal_client_id:clientId,branch_name:name.trim(),address:address.trim()||null,phone:phone.trim()||null,instagram_handle:instagram.trim()||null,display_order:list.length});
      if(result.error)throw result.error;
    }else if(action==='7'){
      const latestAgreement=Array.from(agreements.values()).filter(a=>a.portal_client_id===clientId).sort((a,b)=>new Date(b.created_at||0)-new Date(a.created_at||0))[0];
      const raw=String(latestAgreement?.agreement_html_snapshot||'');
      const marker='RD_CONTENT_PLAN_V1\n';
      let listed=[];
      try{if(raw.startsWith(marker)){const model=JSON.parse(raw.slice(marker.length));listed=Array.isArray(model.plan?.childOutlets)?model.plan.childOutlets:[];}}catch(_){listed=[];}
      const pending=listed.filter(name=>!list.some(b=>String(b.branch_name).toLowerCase()===String(name).toLowerCase()));
      if(!pending.length){say('No unmapped outlet names found in this parent agreement.',true);return;}
      const options=pending.map((name,i)=>(i+1)+'. '+name).join('\n');
      const selected=Number(prompt('Choose an outlet from the agreement list to map under '+client.business_name+':\n'+options,'1'));
      if(!Number.isInteger(selected)||selected<1||selected>pending.length)return;
      const result=await db.from('client_branches').insert({portal_client_id:clientId,branch_name:pending[selected-1],display_order:list.length});
      if(result.error)throw result.error;
    }else if(action==='6'){
      const candidates=Array.from(clientRecords.values()).filter(x=>x.id!==clientId&&!branchRecords.some(b=>b.source_client_id===x.id));
      if(!candidates.length){say('No unmapped client records available. Create the child client first, then map it here.',true);return;}
      const options=candidates.map((x,i)=>(i+1)+'. '+x.business_name+' · '+(x.email||'No email')).join('\n');
      const selected=Number(prompt('Select the existing client to map under '+client.business_name+':\n'+options,'1'));
      if(!Number.isInteger(selected)||selected<1||selected>candidates.length)return;
      const child=candidates[selected-1];
      const duplicate=list.some(b=>b.source_client_id===child.id);
      if(duplicate){say('This client is already mapped under this parent.',true);return;}
      const result=await db.from('client_branches').insert({portal_client_id:clientId,source_client_id:child.id,branch_name:child.business_name,address:child.address||null,phone:child.phone||null,instagram_handle:child.instagram_handle||null,display_order:list.length});
      if(result.error)throw result.error;
    }else if(['2','3','4','5'].includes(action)){
      if(!list.length){say('No branches are registered for this client yet.',true);return;}
      const choices=list.map((b,i)=>(i+1)+'. '+b.branch_name+' ('+b.status+')').join('\n');
      const selected=Number(prompt('Choose branch:\n'+choices,'1'));
      if(!Number.isInteger(selected)||selected<1||selected>list.length)return;
      const branch=list[selected-1];
      if(action==='2'){
        const name=prompt('Branch name:',branch.branch_name);if(name===null||!name.trim())return;
        const address=prompt('Address:',branch.address||'');if(address===null)return;
        const phone=prompt('Phone:',branch.phone||'');if(phone===null)return;
        const instagram=prompt('Instagram:',branch.instagram_handle||'');if(instagram===null)return;
        const result=await db.from('client_branches').update({branch_name:name.trim(),address:address.trim()||null,phone:phone.trim()||null,instagram_handle:instagram.trim()||null,updated_at:new Date().toISOString()}).eq('id',branch.id);
        if(result.error)throw result.error;
      }else if(action==='3'){
        const next=branch.status==='active'?'paused':'active';
        const result=await db.from('client_branches').update({status:next,updated_at:new Date().toISOString()}).eq('id',branch.id);
        if(result.error)throw result.error;
      }else if(action==='4'){
        if(!confirm('Close '+branch.branch_name+'? It will no longer appear in the client branch selector.'))return;
        const result=await db.from('client_branches').update({status:'closed',updated_at:new Date().toISOString()}).eq('id',branch.id);
        if(result.error)throw result.error;
      }else if(action==='5'){
        if(!confirm('Delete '+branch.branch_name+'? Branch-linked reports will become All Branches reports.'))return;
        const result=await db.from('client_branches').delete().eq('id',branch.id);
        if(result.error)throw result.error;
      }
    }else{say('Choose a valid action.',true);return;}
    await load();say('Branch details updated for '+client.business_name+'.');
  }
  box.addEventListener('click', async event => {
    const view=event.target.closest('[data-portal-view]');
    if(view){portalView=view.dataset.portalView;renderPortalView();return;}
    const branchButton=event.target.closest('[data-portal-branches]');
    if(branchButton){try{await manageBranches(branchButton.dataset.portalBranches);}catch(e){say(e.message,true);}return;}
    const clientEdit=event.target.closest('[data-client-edit]');
    if(clientEdit){
      const client=clientRecords.get(clientEdit.dataset.clientEdit);if(!client)return;
      try{
        await ensureAdmin();
        const business=prompt('Business / Client name:',client.business_name||'');if(business===null)return;
        const contact=prompt('Contact person:',client.contact_name||'');if(contact===null)return;
        const email=prompt('Email address:',client.email||'');if(email===null)return;
        const phone=prompt('Mobile number:',client.phone||'');if(phone===null)return;
        const address=prompt('Business address:',client.address||'');if(address===null)return;
        const instagram=prompt('Instagram handle:',client.instagram_handle||'');if(instagram===null)return;
        if(!business.trim()||!email.trim()){say('Business name and email are required.',true);return;}
        const {error}=await db.from('portal_clients').update({business_name:business.trim(),contact_name:contact.trim(),email:email.trim().toLowerCase(),phone:phone.trim(),address:address.trim(),instagram_handle:instagram.trim()||null,updated_at:new Date().toISOString()}).eq('id',client.id);
        if(error)throw error;
        await load();say('Client details updated.');
      }catch(e){say(e.message,true);}return;
    }
    const clientDelete=event.target.closest('[data-client-delete]');
    if(clientDelete){
      const client=clientRecords.get(clientDelete.dataset.clientDelete);if(!client)return;
      try{
        await ensureAdmin();
        const [agreementsCheck,reportsCheck]=await Promise.all([
          db.from('client_agreements').select('id,status,accepted_at,pdf_storage_path').eq('portal_client_id',client.id),
          db.from('client_reports').select('id').eq('portal_client_id',client.id).limit(1)
        ]);
        if(agreementsCheck.error)throw agreementsCheck.error;
        if(reportsCheck.error)throw reportsCheck.error;
        const accepted=(agreementsCheck.data||[]).some(a=>a.status==='accepted'||a.accepted_at||a.pdf_storage_path);
        if(accepted){say('This client has an accepted agreement/PDF. For legal record safety, it cannot be deleted. Use Close or Pause instead.',true);return;}
        if((reportsCheck.data||[]).length){say('This client has reports. Deletion is blocked to protect report history.',true);return;}
        const ok=confirm('Permanently delete '+client.business_name+'? This removes the client login, branches, pending agreements and unused invitation links. This cannot be undone.');
        if(!ok)return;
        // Pending/unaccepted agreements must be removed before the parent client because
        // client_agreements.portal_client_id uses ON DELETE RESTRICT.
        const {error:agreementDeleteError}=await db.from('client_agreements').delete().eq('portal_client_id',client.id);
        if(agreementDeleteError)throw agreementDeleteError;
        const {error:clientDeleteError}=await db.from('portal_clients').delete().eq('id',client.id);
        if(clientDeleteError)throw clientDeleteError;
        await load();say('Client '+client.business_name+' and its pending agreements deleted.');
      }catch(e){say(e.message,true);}return;
    }
    const statusButton=event.target.closest('[data-portal-status]');
    if(statusButton){
      try{await ensureAdmin();const {error}=await db.from('portal_clients').update({status:statusButton.dataset.portalStatus,updated_at:new Date().toISOString()}).eq('id',statusButton.dataset.clientId);if(error)throw error;say('Client status updated.');await load();}
      catch(e){say(e.message,true);}return;
    }
    const reportDownload=event.target.closest('[data-report-download]');
    if(reportDownload){
      try{await ensureAdmin();const report=portalReports.find(x=>x.id===reportDownload.dataset.reportDownload);if(!report)throw new Error('Report not found.');const {data,error}=await db.storage.from('client-private-documents').createSignedUrl(report.storage_path,90,{download:report.file_name});if(error)throw error;window.open(data.signedUrl,'_blank','noopener');}
      catch(e){say(e.message,true);}return;
    }
    const reportArchive=event.target.closest('[data-report-archive]');
    if(reportArchive){
      try{await ensureAdmin();const {error}=await db.from('client_reports').update({status:'archived'}).eq('id',reportArchive.dataset.reportArchive);if(error)throw error;say('Report archived.');await load();}
      catch(e){say(e.message,true);}return;
    }
    const inviteRevoke=event.target.closest('[data-invite-revoke]');
    if(inviteRevoke){
      if(!confirm('Revoke this unused invitation? The link will no longer be valid.'))return;
      try{await ensureAdmin();const {error}=await db.from('client_invites').update({revoked_at:new Date().toISOString()}).eq('id',inviteRevoke.dataset.inviteRevoke).is('used_at',null);if(error)throw error;say('Invitation revoked.');await load();}
      catch(e){say(e.message,true);}return;
    }
    const edit=event.target.closest('[data-portal-edit]');
    if(edit){
      const agreement=agreements.get(edit.dataset.portalEdit);
      const client=agreement&&clientRecords.get(agreement.portal_client_id);
      if(!agreement||!client)return;
      if(agreement.status!=='invited'||agreement.accepted_at||agreement.pdf_storage_path){
        say('Only an invited, not-yet-accepted agreement can be edited.',true);return;
      }
      try{await openInviteModal({client,agreement});}
      catch(e){say(e.message,true);}
      return;
    }
    const b=event.target.closest('[data-portal-pdf]');
    if(!b)return;
    const a=agreements.get(b.dataset.portalPdf);if(!a||!a.pdf_storage_path)return;
    try{
      await ensureAdmin();
      const {data,error}=await db.storage.from('client-private-documents').createSignedUrl(a.pdf_storage_path,90,{download:a.agreement_number+'.pdf'});
      if(error)throw error;
      window.open(data.signedUrl,'_blank','noopener');
    }catch(e){say(e.message,true);}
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