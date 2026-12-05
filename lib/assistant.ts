import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import crypto from 'node:crypto';
import { all, get, run } from './db';
import { addDays, todayISO } from './dates';
import { leaseBalances, ownerDues } from './finance';
import { getReminders, reminderSummary } from './reminders';
import * as ops from './ops';
import type { Session } from './auth';

const MODEL = process.env.ASSISTANT_MODEL || 'claude-opus-5-5';
const MAX_STEPS = 12;

type Tool = Anthropic.Beta.BetaTool;
type MessageParam = Anthropic.Beta.BetaMessageParam;
type Input = Record<string, unknown>;

function tool(name: string, description: string, properties: Record<string, unknown>, required: string[] = []): Tool {
  return {
    name,
    description,
    strict: true,
    input_schema: { type: 'object', properties, required, additionalProperties: false },
  } as Tool;
}
const S = (description: string) => ({ type: 'string', description });
const N = (description: string) => ({ type: 'number', description });
const I = (description: string) => ({ type: 'integer', description });
const E = (values: string[], description: string) => ({ type: 'string', enum: values, description });

// ---------------- Staff tools ----------------
const STAFF_TOOLS: Tool[] = [
  tool('dashboard_summary', 'Portfolio totals: properties by status, tenants, owners, rent arrears, open maintenance, reminders count.', {}),
  tool('get_reminders', 'Everything needing attention now: leases to renew, open maintenance, rent not received, tenant payments to confirm, owners not paid, move-out notices.',
    { kind: E(['all', 'lease', 'maintenance', 'rent', 'owner', 'moveout', 'payment_check'], 'Filter by reminder type') }, ['kind']),
  tool('search_properties', 'Search properties by code, name, address or city. Returns status, current tenant and owner.', {
    query: S('Text to search; empty string for all'),
    status: E(['any', 'available', 'occupied', 'unavailable'], 'Status filter'),
    limit: I('Max rows, up to 50'),
  }, ['query', 'status']),
  tool('get_property', 'Full details of one property including owner, active lease, tenant and maintenance.', { code: S('Property code like P-0001') }, ['code']),
  tool('search_tenants', 'Search tenants by name, email or phone.', { query: S('Text to search') }, ['query']),
  tool('get_tenant', 'Full tenant record: contact info, leases, balance, recent payments, maintenance and notices.', { tenant_id: I('Tenant id') }, ['tenant_id']),
  tool('search_owners', 'Search property owners by name/email/phone. Returns property counts and amount currently owed to them.', { query: S('Text to search; empty for all') }, ['query']),
  tool('get_owner', 'Owner details, their properties, and unpaid payout amounts by month.', { owner_id: I('Owner id') }, ['owner_id']),
  tool('list_rent_arrears', 'Tenants whose rent is overdue, largest first.', { limit: I('Max rows, up to 100') }, ['limit']),
  tool('list_expiring_leases', 'Active leases ending within N days (or already past their end date).', { days: I('Window in days, e.g. 60') }, ['days']),
  tool('list_maintenance', 'Maintenance requests filtered by status.', { status: E(['open', 'in_progress', 'resolved', 'active'], '"active" = open + in_progress') }, ['status']),
  tool('list_move_out_notices', 'Move-out notices that are not completed.', {}),
  tool('record_payment', 'Record a rent payment received from a tenant (counts immediately). Confirm the amount and lease with the user first if there is any doubt.', {
    lease_id: I('Lease id (get it from get_tenant or get_property)'),
    amount: N('Amount received'),
    paid_on: S('Date paid YYYY-MM-DD; empty string for today'),
    method: S('e.g. Bank transfer, Cash, Mobile money, Card'),
    reference: S('Receipt / transaction reference, may be empty'),
  }, ['lease_id', 'amount', 'paid_on', 'method', 'reference']),
  tool('review_tenant_payment', 'Confirm or reject a payment a tenant submitted (status pending).', {
    payment_id: I('Payment id'), decision: E(['confirmed', 'rejected'], 'Decision'),
  }, ['payment_id', 'decision']),
  tool('renew_lease', 'Extend an active lease to a new end date, optionally with new rent.', {
    lease_id: I('Lease id'), new_end_date: S('YYYY-MM-DD'), new_monthly_rent: N('New rent, or 0 to keep current rent'),
  }, ['lease_id', 'new_end_date', 'new_monthly_rent']),
  tool('end_lease', 'End an active lease (tenant moved out). The property becomes available. Always confirm with the user first.', { lease_id: I('Lease id') }, ['lease_id']),
  tool('log_maintenance_request', 'Log a maintenance request for a property.', {
    property_code: S('Property code'), title: S('Short summary'), description: S('Details'), priority: E(['low', 'normal', 'urgent'], 'Priority'),
  }, ['property_code', 'title', 'description', 'priority']),
  tool('update_maintenance_status', 'Change the status of a maintenance request.', {
    request_id: I('Request id'), status: E(['open', 'in_progress', 'resolved'], 'New status'),
  }, ['request_id', 'status']),
  tool('acknowledge_move_out', 'Acknowledge a move-out notice, or mark it completed (which ends the lease and frees the property).', {
    notice_id: I('Notice id'), status: E(['acknowledged', 'completed'], 'New status'),
  }, ['notice_id', 'status']),
  tool('record_owner_payout', 'Record that an owner has been paid their net rent for a month.', {
    owner_id: I('Owner id'), period: S('Month YYYY-MM'), reference: S('Payment reference, may be empty'),
  }, ['owner_id', 'period', 'reference']),
  tool('add_owner', 'Add a new property owner.', {
    name: S('Full name or company'), email: S('Email, may be empty'), phone: S('Phone, may be empty'),
    bank_details: S('Bank details for payouts, may be empty'), fee_percent: N('Management fee percentage, e.g. 10'),
  }, ['name', 'email', 'phone', 'bank_details', 'fee_percent']),
  tool('add_property', 'Add a newly listed property. It starts as available.', {
    name: S('Name, e.g. "Sunset Apartments 4B"'), address: S('Street address'), city: S('City'),
    type: S('Apartment, House, Townhouse, Studio, Commercial...'), bedrooms: I('Bedrooms'),
    monthly_rent: N('Monthly rent'), deposit: N('Deposit'), owner_id: I('Owner id (use search_owners)'),
  }, ['name', 'address', 'city', 'type', 'bedrooms', 'monthly_rent', 'deposit', 'owner_id']),
  tool('add_tenant', 'Add a new tenant. Returns their portal access code.', {
    full_name: S('Full name'), email: S('Email'), phone: S('Phone, may be empty'), id_number: S('ID/passport, may be empty'),
  }, ['full_name', 'email', 'phone', 'id_number']),
  tool('create_lease', 'Create a lease putting a tenant in an available property (property becomes occupied).', {
    property_code: S('Property code'), tenant_id: I('Tenant id'), start_date: S('YYYY-MM-DD'), end_date: S('YYYY-MM-DD'),
    monthly_rent: N('Rent, or 0 to use the property rent'), due_day: I('Day of month rent is due, 1-28'),
  }, ['property_code', 'tenant_id', 'start_date', 'end_date', 'monthly_rent', 'due_day']),
];

// ---------------- Tenant tools ----------------
const TENANT_TOOLS: Tool[] = [
  tool('my_account', "The tenant's own lease, rent balance, recent payments, maintenance requests and move-out notice.", {}),
  tool('pay_rent', 'Submit a rent payment the tenant has made (bank transfer, mobile money, card...). It is sent to the office for confirmation. Confirm amount, method and reference with the tenant before calling.', {
    amount: N('Amount paid'), method: S('How it was paid'), reference: S('Transaction reference / receipt number'),
  }, ['amount', 'method', 'reference']),
  tool('log_maintenance_request', 'Report a maintenance problem in the tenant\'s home.', {
    title: S('Short summary'), description: S('What is wrong, where, since when'), priority: E(['low', 'normal', 'urgent'], 'urgent = safety risk, no water/power, flooding'),
  }, ['title', 'description', 'priority']),
  tool('submit_move_out_notice', 'Give notice to move out. Confirm the date with the tenant before calling.', {
    move_out_date: S('YYYY-MM-DD'), reason: S('Reason, may be empty'),
  }, ['move_out_date', 'reason']),
];

// ---------------- Tool implementations ----------------
function propertyByCode(code: unknown) {
  const p = get<{ id: number; code: string }>('SELECT id, code FROM properties WHERE code = ? COLLATE NOCASE', String(code ?? '').trim());
  if (!p) throw new ops.UserError(`No property with code "${code}".`);
  return p;
}

function tenantAccount(tenantId: number) {
  const tenant = get('SELECT id, full_name, email, phone, id_number, emergency_contact, created_at FROM tenants WHERE id=?', tenantId);
  if (!tenant) throw new ops.UserError('Tenant not found.');
  const leases = all(
    `SELECT l.id AS lease_id, p.code AS property_code, p.name AS property, p.address, l.start_date, l.end_date,
            l.monthly_rent, l.deposit, l.due_day, l.status, l.document_name IS NOT NULL AS has_agreement
       FROM leases l JOIN properties p ON p.id=l.property_id WHERE l.tenant_id=? ORDER BY l.start_date DESC`, tenantId);
  const balances = leaseBalances({ tenantId }).map(({ lease_id, balance, overdue, months_overdue, last_payment }) =>
    ({ lease_id, balance_owed: balance, overdue, months_overdue, last_payment }));
  const payments = all(
    `SELECT pay.id, pay.lease_id, pay.amount, pay.paid_on, pay.method, pay.reference, pay.status
       FROM payments pay JOIN leases l ON l.id=pay.lease_id WHERE l.tenant_id=? ORDER BY pay.paid_on DESC LIMIT 12`, tenantId);
  const maintenance = all(
    `SELECT m.id, m.title, m.priority, m.status, m.created_at FROM maintenance_requests m WHERE m.tenant_id=? ORDER BY m.created_at DESC LIMIT 10`, tenantId);
  const notices = all(
    `SELECT n.id, n.lease_id, n.move_out_date, n.status FROM move_out_notices n JOIN leases l ON l.id=n.lease_id WHERE l.tenant_id=? ORDER BY n.created_at DESC`, tenantId);
  return { tenant, leases, balances, payments, maintenance, move_out_notices: notices };
}

function runStaffTool(name: string, i: Input): unknown {
  const today = todayISO();
  switch (name) {
    case 'dashboard_summary': {
      const props = all<{ status: string; n: number }>('SELECT status, COUNT(*) AS n FROM properties GROUP BY status');
      const bal = leaseBalances();
      return {
        properties: Object.fromEntries(props.map((p) => [p.status, p.n])),
        tenants: get<{ n: number }>('SELECT COUNT(*) AS n FROM tenants')?.n,
        owners: get<{ n: number }>('SELECT COUNT(*) AS n FROM owners')?.n,
        active_leases: bal.length,
        total_overdue_rent: bal.reduce((s, b) => s + b.overdue, 0),
        tenants_in_arrears: bal.filter((b) => b.overdue > 0).length,
        reminders: reminderSummary(getReminders()),
      };
    }
    case 'get_reminders': {
      const rs = getReminders();
      const filtered = i.kind && i.kind !== 'all' ? rs.filter((r) => r.kind === i.kind) : rs;
      return { count: filtered.length, reminders: filtered.slice(0, 60) };
    }
    case 'search_properties': {
      const q = `%${String(i.query ?? '').trim()}%`;
      const limit = Math.min(Math.max(Number(i.limit) || 20, 1), 50);
      const statusSql = i.status && i.status !== 'any' ? 'AND p.status = ?' : '';
      const params: (string | number)[] = [q, q, q, q];
      if (statusSql) params.push(String(i.status));
      const rows = all(
        `SELECT p.id, p.code, p.name, p.address, p.city, p.type, p.bedrooms, p.monthly_rent, p.status,
                o.id AS owner_id, o.name AS owner, t.id AS tenant_id, t.full_name AS tenant, l.id AS lease_id
           FROM properties p JOIN owners o ON o.id=p.owner_id
           LEFT JOIN leases l ON l.property_id=p.id AND l.status='active'
           LEFT JOIN tenants t ON t.id=l.tenant_id
          WHERE (p.code LIKE ? OR p.name LIKE ? OR p.address LIKE ? OR IFNULL(p.city,'') LIKE ?) ${statusSql}
          ORDER BY p.code LIMIT ${limit}`, ...params);
      const total = get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM properties p WHERE (p.code LIKE ? OR p.name LIKE ? OR p.address LIKE ? OR IFNULL(p.city,'') LIKE ?) ${statusSql}`, ...params)?.n;
      return { total_matches: total, showing: rows.length, properties: rows };
    }
    case 'get_property': {
      const p = propertyByCode(i.code);
      const property = get(`SELECT p.*, o.name AS owner_name, o.phone AS owner_phone, o.email AS owner_email
                              FROM properties p JOIN owners o ON o.id=p.owner_id WHERE p.id=?`, p.id);
      const lease = get(`SELECT l.*, t.full_name AS tenant_name, t.phone AS tenant_phone, t.email AS tenant_email
                           FROM leases l JOIN tenants t ON t.id=l.tenant_id WHERE l.property_id=? AND l.status='active'`, p.id) as { id: number } | undefined;
      const balance = lease ? leaseBalances({ leaseId: lease.id })[0] : null;
      const maintenance = all('SELECT id, title, priority, status, created_at FROM maintenance_requests WHERE property_id=? ORDER BY created_at DESC LIMIT 10', p.id);
      return { property, active_lease: lease ?? null, balance, maintenance };
    }
    case 'search_tenants': {
      const q = `%${String(i.query ?? '').trim()}%`;
      return all(
        `SELECT t.id, t.full_name, t.email, t.phone, p.code AS property_code, l.id AS lease_id
           FROM tenants t LEFT JOIN leases l ON l.tenant_id=t.id AND l.status='active'
           LEFT JOIN properties p ON p.id=l.property_id
          WHERE t.full_name LIKE ? OR t.email LIKE ? OR IFNULL(t.phone,'') LIKE ? ORDER BY t.full_name LIMIT 25`, q, q, q);
    }
    case 'get_tenant':
      return tenantAccount(Number(i.tenant_id));
    case 'search_owners': {
      const q = `%${String(i.query ?? '').trim()}%`;
      const dues = ownerDues();
      const owners = all<{ id: number; name: string }>(
        `SELECT o.id, o.name, o.email, o.phone, o.fee_percent, COUNT(p.id) AS properties,
                SUM(p.status='occupied') AS occupied
           FROM owners o LEFT JOIN properties p ON p.owner_id=o.id
          WHERE o.name LIKE ? OR IFNULL(o.email,'') LIKE ? OR IFNULL(o.phone,'') LIKE ?
          GROUP BY o.id ORDER BY o.name LIMIT 30`, q, q, q);
      return owners.map((o) => ({ ...o, unpaid_net: dues.filter((d) => d.owner_id === o.id).reduce((s, d) => s + d.net, 0) }));
    }
    case 'get_owner': {
      const owner = get('SELECT * FROM owners WHERE id=?', Number(i.owner_id));
      if (!owner) throw new ops.UserError('Owner not found.');
      const properties = all(
        `SELECT p.code, p.name, p.status, p.monthly_rent, t.full_name AS tenant FROM properties p
           LEFT JOIN leases l ON l.property_id=p.id AND l.status='active' LEFT JOIN tenants t ON t.id=l.tenant_id
          WHERE p.owner_id=? ORDER BY p.code LIMIT 100`, Number(i.owner_id));
      const payouts = all('SELECT period, net, paid_on, reference FROM owner_payouts WHERE owner_id=? ORDER BY period DESC LIMIT 12', Number(i.owner_id));
      return { owner, properties, unpaid_by_month: ownerDues(Number(i.owner_id)), recent_payouts: payouts };
    }
    case 'list_rent_arrears': {
      const limit = Math.min(Math.max(Number(i.limit) || 25, 1), 100);
      const rows = leaseBalances().filter((b) => b.overdue > 0).sort((a, b) => b.overdue - a.overdue);
      return { tenants_in_arrears: rows.length, total_overdue: rows.reduce((s, r) => s + r.overdue, 0), rows: rows.slice(0, limit) };
    }
    case 'list_expiring_leases':
      return all(
        `SELECT l.id AS lease_id, l.end_date, l.monthly_rent, t.id AS tenant_id, t.full_name AS tenant, t.phone, p.code AS property_code
           FROM leases l JOIN tenants t ON t.id=l.tenant_id JOIN properties p ON p.id=l.property_id
          WHERE l.status='active' AND l.end_date <= ? ORDER BY l.end_date LIMIT 100`,
        addDays(today, Math.min(Math.max(Number(i.days) || 60, 1), 365)));
    case 'list_maintenance': {
      const statuses = i.status === 'active' ? ['open', 'in_progress'] : [String(i.status)];
      return all(
        `SELECT m.id, m.title, m.description, m.priority, m.status, m.created_at, p.code AS property_code, t.full_name AS tenant
           FROM maintenance_requests m JOIN properties p ON p.id=m.property_id LEFT JOIN tenants t ON t.id=m.tenant_id
          WHERE m.status IN (${statuses.map(() => '?').join(',')}) ORDER BY m.created_at DESC LIMIT 60`, ...statuses);
    }
    case 'list_move_out_notices':
      return all(
        `SELECT n.id, n.lease_id, n.move_out_date, n.reason, n.status, t.full_name AS tenant, p.code AS property_code
           FROM move_out_notices n JOIN leases l ON l.id=n.lease_id JOIN tenants t ON t.id=l.tenant_id JOIN properties p ON p.id=l.property_id
          WHERE n.status != 'completed' ORDER BY n.move_out_date`);
    case 'record_payment': {
      const id = ops.recordPayment({ lease_id: i.lease_id, amount: i.amount, paid_on: i.paid_on, method: i.method, reference: i.reference }, 'assistant');
      return { ok: true, payment_id: id, new_balance: leaseBalances({ leaseId: Number(i.lease_id) })[0] ?? null };
    }
    case 'review_tenant_payment':
      ops.setPaymentStatus(Number(i.payment_id), i.decision === 'rejected' ? 'rejected' : 'confirmed');
      return { ok: true };
    case 'renew_lease':
      return { ok: true, ...ops.renewLease(Number(i.lease_id), i.new_end_date, Number(i.new_monthly_rent) > 0 ? i.new_monthly_rent : '') };
    case 'end_lease':
      ops.endLease(Number(i.lease_id));
      return { ok: true };
    case 'log_maintenance_request': {
      const p = propertyByCode(i.property_code);
      const lease = get<{ tenant_id: number }>("SELECT tenant_id FROM leases WHERE property_id=? AND status='active'", p.id);
      return { ok: true, request_id: ops.createMaintenance({ property_id: p.id, tenant_id: lease?.tenant_id, title: i.title, description: i.description, priority: i.priority }) };
    }
    case 'update_maintenance_status':
      ops.setMaintenanceStatus(Number(i.request_id), String(i.status));
      return { ok: true };
    case 'acknowledge_move_out':
      ops.setMoveOutStatus(Number(i.notice_id), i.status === 'completed' ? 'completed' : 'acknowledged');
      return { ok: true };
    case 'record_owner_payout':
      return { ok: true, payout: ops.recordOwnerPayout(Number(i.owner_id), String(i.period), i.reference) };
    case 'add_owner':
      return { ok: true, owner_id: ops.createOwner(i as ops.OwnerInput) };
    case 'add_property': {
      const id = ops.createProperty(i as ops.PropertyInput);
      return { ok: true, property_id: id, code: get<{ code: string }>('SELECT code FROM properties WHERE id=?', id)?.code };
    }
    case 'add_tenant':
      return { ok: true, ...ops.createTenant(i as ops.TenantInput) };
    case 'create_lease': {
      const p = propertyByCode(i.property_code);
      const id = ops.createLease({
        property_id: p.id, tenant_id: i.tenant_id, start_date: i.start_date, end_date: i.end_date,
        monthly_rent: Number(i.monthly_rent) > 0 ? i.monthly_rent : '', due_day: i.due_day,
      });
      return { ok: true, lease_id: id, note: 'Upload the signed agreement on the lease page.' };
    }
  }
  throw new ops.UserError(`Unknown tool ${name}`);
}

function runTenantTool(tenantId: number, name: string, i: Input): unknown {
  const lease = ops.activeLeaseForTenant(tenantId);
  switch (name) {
    case 'my_account':
      return tenantAccount(tenantId);
    case 'pay_rent':
      if (!lease) throw new ops.UserError('You have no active lease.');
      return {
        ok: true,
        payment_id: ops.recordPayment({ lease_id: lease.id, amount: i.amount, method: i.method, reference: i.reference }, 'tenant'),
        status: 'pending — the office will confirm it shortly',
      };
    case 'log_maintenance_request':
      if (!lease) throw new ops.UserError('You have no active lease.');
      return { ok: true, request_id: ops.createMaintenance({ property_id: lease.property_id, tenant_id: tenantId, title: i.title, description: i.description, priority: i.priority }) };
    case 'submit_move_out_notice':
      if (!lease) throw new ops.UserError('You have no active lease.');
      return { ok: true, notice_id: ops.submitMoveOut(lease.id, i.move_out_date, i.reason) };
  }
  throw new ops.UserError(`Unknown tool ${name}`);
}

const STAFF_SYSTEM = `You are the AI assistant of a rental property management company that manages about 1,000 properties.
You help office staff (who are not programmers) look up and update properties, owners, tenants, leases, rent payments,
owner payouts, maintenance requests and move-out notices using your tools. The tools read and write the live database.

Guidelines:
- Always use tools to get facts; never invent tenants, amounts or dates.
- Before an action that records money, ends a lease or changes many things, restate the key details and ask for a yes,
  unless the user has already given every detail explicitly in their request.
- When asked "what needs attention" or similar, call get_reminders and summarise by priority with concrete next steps.
- Be concise. Use short bullet lists or small tables. Show amounts with 2 decimals. Refer to properties by code (P-0001).
- If something fails, explain the error in plain language and suggest how to fix it.`;

const TENANT_SYSTEM = `You are the friendly AI assistant for tenants of a rental property management company.
You are speaking with one tenant and can only see and act on their own account through your tools.
You can: explain their lease and rent balance, submit a rent payment they have made (bank transfer, mobile money, card)
for office confirmation, log maintenance requests, and submit a move-out notice.

Guidelines:
- Use my_account to look up facts; never guess balances or dates.
- Before pay_rent or submit_move_out_notice, confirm the details with the tenant and get a yes.
- For maintenance, ask enough to describe the problem clearly; mark it urgent only for safety risks, flooding, or no water/power.
- If the tenant asks about other tenants, properties or owners, politely say you can only help with their own account.
- Be warm, brief and clear.`;

export type AssistantReply = { conversationId: string; reply: string; actions: string[] };

function loadConversation(id: string | undefined, s: Session): { id: string; messages: MessageParam[] } {
  if (id) {
    const row = get<{ role: string; tenant_id: number | null; messages: string }>('SELECT role, tenant_id, messages FROM conversations WHERE id=?', id);
    const tenantId = s.role === 'tenant' ? s.tenantId : null;
    if (row && row.role === s.role && row.tenant_id === tenantId) return { id, messages: JSON.parse(row.messages) };
  }
  const newId = crypto.randomUUID();
  run('INSERT INTO conversations (id, role, tenant_id) VALUES (?,?,?)', newId, s.role, s.role === 'tenant' ? s.tenantId : null);
  return { id: newId, messages: [] };
}

function save(id: string, messages: MessageParam[]) {
  run("UPDATE conversations SET messages=?, updated_at=datetime('now') WHERE id=?", JSON.stringify(messages), id);
}

export function assistantConfigured() {
  return Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
}

export async function chat(s: Session, conversationId: string | undefined, userText: string): Promise<AssistantReply> {
  const client = new Anthropic();
  const convo = loadConversation(conversationId, s);
  const messages = convo.messages;
  messages.push({ role: 'user', content: userText });

  const isStaff = s.role === 'staff';
  const tools = isStaff ? STAFF_TOOLS : TENANT_TOOLS;
  const system = `${isStaff ? STAFF_SYSTEM : TENANT_SYSTEM}\n\nToday's date is ${todayISO()}. Currency amounts are in the local currency.`;
  const actions: string[] = [];

  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system,
      tools,
      messages,
      thinking: { type: 'adaptive' },
      output_config: { effort: 'medium' },
      cache_control: { type: 'ephemeral' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });

    messages.push({ role: 'assistant', content: response.content as Anthropic.Beta.BetaContentBlockParam[] });

    if (response.stop_reason === 'refusal') {
      save(convo.id, messages);
      return { conversationId: convo.id, reply: "Sorry, I can't help with that request.", actions };
    }
    if (response.stop_reason === 'pause_turn') continue;
    if (response.stop_reason !== 'tool_use') {
      save(convo.id, messages);
      const text = response.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
        .map((b) => b.text)
        .join('\n')
        .trim();
      const suffix = response.stop_reason === 'max_tokens' ? '\n\n(Reply was cut short — ask me to continue.)' : '';
      return { conversationId: convo.id, reply: (text || 'Done.') + suffix, actions };
    }

    const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;
      const input = (block.input ?? {}) as Input;
      try {
        const out = isStaff ? runStaffTool(block.name, input) : runTenantTool((s as { tenantId: number }).tenantId, block.name, input);
        results.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(out) });
        actions.push(block.name);
      } catch (e) {
        const msg = e instanceof ops.UserError ? e.message : 'Internal error while running this tool.';
        if (!(e instanceof ops.UserError)) console.error('assistant tool error', block.name, e);
        results.push({ type: 'tool_result', tool_use_id: block.id, content: msg, is_error: true });
      }
    }
    messages.push({ role: 'user', content: results });
  }
  save(convo.id, messages);
  return { conversationId: convo.id, reply: 'I had to stop after many steps. Please narrow down the request.', actions };
}
