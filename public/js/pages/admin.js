import { get, post, patch, put } from '../api.js';
import { html, mount, on } from '../ui/dom.js';
import { cr, num, label, ago, roleName } from '../ui/format.js';
import { table, modal, field, select, toast, toastError } from '../ui/components.js';

const ROLES = ['admin', 'head', 'management', 'branch_manager', 'rm', 'ops_manager', 'ops_executive'];
const ROLE_HELP = {
  admin: 'Everything, including users and undoing imports',
  head: 'Whole business: command centre, activity log, contests, targets, review checks', management: 'Sees the whole firm, sets targets',
  branch_manager: 'Sees and manages their branch', rm: 'Sees only their own clients',
  ops_manager: 'Runs the service desk, assigns work, imports NJ data', ops_executive: 'Works service requests',
};

export async function render(el) {
  let tab = 'users';
  let users; let branches; let codes; let cats; let rcfg;
  const load = async () => {
    [users, branches, codes, cats, rcfg] = await Promise.all([get('/api/org/users', { all: 1 }), get('/api/org/branches'),
      get('/api/org/rm-codes'), get('/api/tickets/categories', { all: 1 }), get('/api/reviews/config', { all: 1 })]);
  };
  const draw = () => {
    const rms = users.filter((u) => u.is_active && ['rm', 'branch_manager'].includes(u.role));
    const body = {
      users: html`<div class="panel-head"><h2>People</h2><button class="btn primary right" data-act="add-user">Add person</button></div>
        <div class="panel flush">${table([
          { label: 'Name', render: (u) => html`<strong>${u.full_name}</strong><div class="small muted">${u.username}</div>` },
          { label: 'Role', render: (u) => html`${roleName(u.role)}<div class="small muted">${ROLE_HELP[u.role]}</div>` },
          { label: 'Branch', render: (u) => u.branch_name || '—' }, { label: 'Reports to', render: (u) => u.manager_name || '—' },
          { label: 'ARN / EUIN', render: (u) => [u.arn, u.euin].filter(Boolean).join(' / ') || '—' },
          { label: 'Last sign-in', render: (u) => ago(u.last_login_at) },
          { label: 'Status', render: (u) => (u.is_active ? html`<span class="b ok">Active</span>` : html`<span class="b">Inactive</span>`) },
          { label: '', render: (u) => html`<button class="btn sm" data-edit="${u.id}">Edit</button> <button class="btn sm" data-reset="${u.id}">Reset password</button>` },
        ], users)}</div>`,
      codes: html`<h2>NJ codes → RMs</h2><p class="lede">The NJ report names each client's RM in "Partner/Employee". Link every code to a person. Several codes can point to the same person (e.g. "Khandelwal Monika" and "Monika Khandelwal"). Changing a link moves all those clients, their open actions and tickets.</p>
        <div class="panel flush">${table([
          { label: 'Code in NJ report', render: (c) => html`<strong>${c.display_code}</strong>` },
          { label: 'Clients', cls: 'r', render: (c) => num(c.investors) }, { label: 'AUM', cls: 'r', render: (c) => cr(c.aum) },
          { label: 'Linked to', render: (c) => html`<select data-code="${c.code}">${[html`<option value="">— Unassigned —</option>`,
            ...rms.map((u) => html`<option value="${u.id}" ${u.id === c.user_id ? 'selected' : ''}>${u.full_name}</option>`)]}</select>` },
        ], codes, { empty: 'Codes appear here after the first NJ import.' })}</div>`,
      branches: html`<div class="panel-head"><h2>Branches</h2><button class="btn primary right" data-act="add-branch">Add branch</button></div>
        <div class="panel flush">${table([{ label: 'Branch', key: 'name' }, { label: 'City', render: (b) => b.city || '—' }], branches)}</div>`,
      sla: html`<h2>Service request types and SLAs</h2><p class="lede">SLA hours start when a request is raised. Critical requests get half the time. The clock pauses while waiting on the client.</p>
        <div class="panel flush">${table([
          { label: 'Type', render: (c) => html`<strong>${c.name}</strong><div class="small muted">${c.checklist || ''}</div>` },
          { label: 'SLA (hours)', render: (c) => html`<input type="number" min="1" value="${c.sla_hours}" data-sla="${c.id}" style="width:90px">` },
          { label: 'Default priority', render: (c) => label(c.default_priority) },
          { label: 'Active', render: (c) => html`<input type="checkbox" data-active="${c.id}" ${c.is_active ? 'checked' : ''} style="width:auto">` },
        ], cats)}</div>`,
      questions: html`<div class="panel-head"><h2>Quarterly review questionnaire</h2><button class="btn primary right" data-act="add-q">Add question</button></div>
        <p class="lede">RMs answer these at every quarterly meeting. Rewording a question keeps old answers. Turn a question off instead of deleting it.</p>
        <div class="panel flush">${table([
          { label: 'Order', cls: 'r', key: 'sort' },
          { label: 'Question', render: (q) => html`<strong>${q.prompt}</strong>${q.help ? html`<div class="small muted">${q.help}</div>` : ''}
            ${q.options.length ? html`<div class="small muted">Choices: ${q.options.join(' / ')}</div>` : ''}` },
          { label: 'Answer type', render: (q) => label(q.kind) },
          { label: 'Required', render: (q) => html`<input type="checkbox" data-qreq="${q.id}" ${q.required ? 'checked' : ''} style="width:auto">` },
          { label: 'In use', render: (q) => html`<input type="checkbox" data-qact="${q.id}" ${q.is_active ? 'checked' : ''} style="width:auto">` },
          { label: '', render: (q) => html`<button class="btn sm" data-qedit="${q.id}">Edit</button>` },
        ], rcfg.questions)}</div>`,
      products: html`<div class="panel-head"><h2>Products checklist</h2><button class="btn primary right" data-act="add-p">Add product</button></div>
        <p class="lede">RMs mark Yes / No for each of these at every quarterly review. The answers power the Cross-sell page.</p>
        <div class="panel flush">${table([
          { label: 'Order', cls: 'r', key: 'sort' }, { label: 'Product', render: (p) => html`<strong>${p.name}</strong>` },
          { label: 'Group', render: (p) => label(p.category) },
          { label: 'In use', render: (p) => html`<input type="checkbox" data-pact="${p.code}" ${p.is_active ? 'checked' : ''} style="width:auto">` },
        ], rcfg.products)}</div>`,
    }[tab];
    mount(el, html`<div class="head"><div><h1>Team & settings</h1></div></div>
      <div class="tabs">${[['users', 'People'], ['codes', 'NJ code mapping'], ['branches', 'Branches'], ['sla', 'Service SLAs'], ['questions', 'Review questions'], ['products', 'Products']].map(([k, t]) =>
        html`<button data-tab="${k}" class="${tab === k ? 'on' : ''}">${t}${k === 'codes' && codes.some((c) => !c.user_id) ? ` (${codes.filter((c) => !c.user_id).length} unlinked)` : ''}</button>`)}</div>${body}`);
  };

  const userForm = (u = {}) => html`
    <div class="row">${field('Full name', html`<input name="fullName" required value="${u.full_name || ''}">`)}
      ${u.id ? '' : field('Username', html`<input name="username" required autocomplete="off">`)}</div>
    <div class="row">${field('Role', select('role', ROLES.map((r) => [r, roleName(r)]), u.role || 'rm'))}${field('Branch', select('branchId', branches.map((b) => [b.id, b.name]), u.branch_id, { blank: '—' }))}</div>
    <div class="row">${field('Reports to', select('managerId', users.filter((x) => x.is_active && x.id !== u.id).map((x) => [x.id, x.full_name]), u.manager_id, { blank: '—' }))}
      ${field('Email', html`<input name="email" type="email" value="${u.email || ''}">`)}</div>
    <div class="row">${field('ARN', html`<input name="arn" value="${u.arn || ''}">`)}${field('EUIN', html`<input name="euin" value="${u.euin || ''}">`)}</div>
    ${u.id ? field('Status', select('isActive', [['true', 'Active'], ['false', 'Inactive']], String(u.is_active))) : field('Temporary password (they must change it)', html`<input name="tempPassword" required minlength="10">`)}`;
  const userBody = (d) => ({ ...d, branchId: d.branchId ? Number(d.branchId) : null, managerId: d.managerId || null,
    email: d.email || null, arn: d.arn || null, euin: d.euin || null, ...(d.isActive !== undefined ? { isActive: d.isActive === 'true' } : {}) });

  on(el, 'click', '[data-tab]', (e, b) => { tab = b.dataset.tab; draw(); });
  on(el, 'click', '[data-act="add-user"]', async () => {
    if (await modal({ title: 'Add person', wide: true, submitLabel: 'Add person', body: userForm(), onSubmit: (d) => post('/api/org/users', userBody(d)) })) { toast('Person added'); await load(); draw(); }
  });
  on(el, 'click', '[data-edit]', async (e, b) => {
    const u = users.find((x) => x.id === b.dataset.edit);
    if (await modal({ title: `Edit ${u.full_name}`, wide: true, body: userForm(u), onSubmit: (d) => patch(`/api/org/users/${u.id}`, userBody(d)) })) { toast('Saved'); await load(); draw(); }
  });
  on(el, 'click', '[data-reset]', async (e, b) => {
    const u = users.find((x) => x.id === b.dataset.reset);
    if (await modal({ title: `Reset password for ${u.full_name}`, submitLabel: 'Reset password',
      body: field('New temporary password', html`<input name="tempPassword" required minlength="10">`),
      onSubmit: (d) => post(`/api/org/users/${u.id}/reset-password`, d) })) toast('Password reset. They will be signed out everywhere.');
  });
  on(el, 'click', '[data-act="add-branch"]', async () => {
    if (await modal({ title: 'Add branch', body: html`${field('Name', html`<input name="name" required>`)}${field('City', html`<input name="city">`)}`,
      onSubmit: (d) => post('/api/org/branches', d) })) { await load(); draw(); }
  });
  on(el, 'change', '[data-code]', async (e, s) => {
    try { const r = await put(`/api/org/rm-codes/${encodeURIComponent(s.dataset.code)}`, { userId: s.value || null }); toast(`${num(r.investorsMoved)} clients moved`); }
    catch (err) { toastError(err); }
    await load(); draw();
  });
  on(el, 'change', '[data-sla]', async (e, i) => { await patch(`/api/tickets/categories/${i.dataset.sla}`, { slaHours: Number(i.value) }); toast('SLA updated'); });
  on(el, 'change', '[data-active]', async (e, i) => { await patch(`/api/tickets/categories/${i.dataset.active}`, { isActive: i.checked }); toast('Saved'); });
  const KINDS = [['textarea', 'Long text'], ['text', 'Short text'], ['select', 'Pick one'], ['multiselect', 'Pick several'],
    ['rating', '1 to 5'], ['yesno', 'Yes / No'], ['amount', 'Amount (₹)'], ['date', 'Date']];
  const qForm = (q = {}) => html`${field('Question', html`<input name="prompt" required value="${q.prompt || ''}">`)}
    ${field('Help text (optional)', html`<input name="help" value="${q.help || ''}">`)}
    ${q.id ? '' : html`<div class="row">${field('Answer type', select('kind', KINDS, 'textarea'))}${field('Short code (letters, no spaces)', html`<input name="code" required pattern="[a-z][a-z0-9_]+">`)}</div>`}
    ${field('Choices, one per line (for Pick one / Pick several)', html`<textarea name="options">${(q.options || []).join('\n')}</textarea>`)}
    ${field('Order', html`<input name="sort" data-type="number" value="${q.sort ?? 200}">`)}`;
  const qBody = (d) => ({ ...d, options: d.options ? d.options.split('\n').map((x) => x.trim()).filter(Boolean) : undefined });
  const patchQ = (id, b) => patch(`/api/reviews/questions/${id}`, b);
  on(el, 'click', '[data-act="add-q"]', async () => {
    if (await modal({ title: 'Add question', wide: true, body: qForm(), submitLabel: 'Add question', onSubmit: (d) => post('/api/reviews/questions', qBody(d)) })) { await load(); draw(); }
  });
  on(el, 'click', '[data-qedit]', async (e, b) => {
    const q = rcfg.questions.find((x) => String(x.id) === b.dataset.qedit);
    if (await modal({ title: 'Edit question', wide: true, body: qForm(q), onSubmit: (d) => patchQ(q.id, qBody(d)) })) { await load(); draw(); }
  });
  on(el, 'change', '[data-qreq]', async (e, i) => { await patchQ(i.dataset.qreq, { required: i.checked }); toast('Saved'); });
  on(el, 'change', '[data-qact]', async (e, i) => { await patchQ(i.dataset.qact, { isActive: i.checked }); toast('Saved'); });
  on(el, 'change', '[data-pact]', async (e, i) => {
    const p = rcfg.products.find((x) => x.code === i.dataset.pact);
    await put('/api/reviews/products', { code: p.code, name: p.name, category: p.category, sort: p.sort, isActive: i.checked }); toast('Saved');
  });
  on(el, 'click', '[data-act="add-p"]', async () => {
    const ok = await modal({ title: 'Add product', body: html`${field('Name', html`<input name="name" required>`)}
      ${field('Short code (letters, no spaces)', html`<input name="code" required>`)}
      ${field('Group', select('category', ['protection', 'investment', 'fixed_income', 'retirement', 'estate', 'other'], 'other'))}
      ${field('Order', html`<input name="sort" data-type="number" value="200">`)}`,
      submitLabel: 'Add product', onSubmit: (d) => put('/api/reviews/products', d) });
    if (ok) { await load(); draw(); }
  });
  await load(); draw();
}
