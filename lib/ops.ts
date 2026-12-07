import 'server-only';
import crypto from 'node:crypto';
import { all, get, run, tx } from './db';
import { isValidISO, todayISO } from './dates';
import { ownerDues } from './finance';

/** An error whose message is safe and helpful to show to the person using the app. */
export class UserError extends Error {}

const str = (v: unknown) => (v == null ? '' : String(v).trim());
const opt = (v: unknown) => str(v) || null;
function num(v: unknown, label: string, { min = 0, allowEmpty = false, fallback = 0 } = {}): number {
  const s = str(v).replace(/,/g, '');
  if (!s && allowEmpty) return fallback;
  const n = Number(s);
  if (!Number.isFinite(n) || n < min) throw new UserError(`${label} must be a number${min > 0 ? ` of at least ${min}` : ''}.`);
  return n;
}
function required(v: unknown, label: string): string {
  const s = str(v);
  if (!s) throw new UserError(`${label} is required.`);
  return s;
}
function date(v: unknown, label: string): string {
  const s = str(v);
  if (!isValidISO(s)) throw new UserError(`${label} must be a date (YYYY-MM-DD).`);
  return s;
}
function id(v: unknown, label: string): number {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw new UserError(`Please choose a ${label}.`);
  return n;
}

// ---------- Owners ----------
export type OwnerInput = { name?: unknown; email?: unknown; phone?: unknown; bank_details?: unknown; fee_percent?: unknown; notes?: unknown };

export function createOwner(i: OwnerInput) {
  const fee = num(i.fee_percent, 'Management fee %', { allowEmpty: true, fallback: 10 });
  if (fee > 100) throw new UserError('Management fee % cannot exceed 100.');
  return run(
    'INSERT INTO owners (name, email, phone, bank_details, fee_percent, notes) VALUES (?,?,?,?,?,?)',
    required(i.name, 'Owner name'), opt(i.email), opt(i.phone), opt(i.bank_details), fee, opt(i.notes),
  ).id;
}

export function updateOwner(ownerId: number, i: OwnerInput) {
  const fee = num(i.fee_percent, 'Management fee %', { allowEmpty: true, fallback: 10 });
  run(
    'UPDATE owners SET name=?, email=?, phone=?, bank_details=?, fee_percent=?, notes=? WHERE id=?',
    required(i.name, 'Owner name'), opt(i.email), opt(i.phone), opt(i.bank_details), fee, opt(i.notes), ownerId,
  );
}

export function recordOwnerPayout(ownerId: number, period: string, reference?: unknown) {
  if (!/^\d{4}-\d{2}$/.test(period)) throw new UserError('Period must look like 2026-11.');
  const due = ownerDues(ownerId).find((d) => d.period === period);
  if (!due) throw new UserError(`Nothing is owed to this owner for ${period} (or it was already paid).`);
  run(
    'INSERT INTO owner_payouts (owner_id, period, gross, fee, net, paid_on, reference) VALUES (?,?,?,?,?,?,?)',
    ownerId, period, due.gross, due.fee, due.net, todayISO(), opt(reference),
  );
  return due;
}

// ---------- Properties ----------
export type PropertyInput = {
  code?: unknown; name?: unknown; address?: unknown; city?: unknown; type?: unknown; bedrooms?: unknown;
  monthly_rent?: unknown; deposit?: unknown; owner_id?: unknown; notes?: unknown; status?: unknown;
};

function nextPropertyCode(): string {
  const r = get<{ n: number }>("SELECT COALESCE(MAX(CAST(substr(code, 3) AS INTEGER)), 0) AS n FROM properties WHERE code LIKE 'P-%'");
  return `P-${String((r?.n ?? 0) + 1).padStart(4, '0')}`;
}

export function createProperty(i: PropertyInput) {
  const ownerId = id(i.owner_id, 'owner');
  if (!get('SELECT id FROM owners WHERE id=?', ownerId)) throw new UserError('That owner does not exist.');
  const code = str(i.code).toUpperCase() || nextPropertyCode();
  if (get('SELECT id FROM properties WHERE code=?', code)) throw new UserError(`Property code ${code} is already used.`);
  return run(
    `INSERT INTO properties (code, name, address, city, type, bedrooms, monthly_rent, deposit, owner_id, notes)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    code, required(i.name, 'Property name'), required(i.address, 'Address'), opt(i.city), str(i.type) || 'Apartment',
    num(i.bedrooms, 'Bedrooms', { allowEmpty: true, fallback: 1 }), num(i.monthly_rent, 'Monthly rent', { min: 1 }),
    num(i.deposit, 'Deposit', { allowEmpty: true }), ownerId, opt(i.notes),
  ).id;
}

export function updateProperty(propertyId: number, i: PropertyInput) {
  const ownerId = id(i.owner_id, 'owner');
  const status = str(i.status);
  const current = get<{ status: string }>('SELECT status FROM properties WHERE id=?', propertyId);
  if (!current) throw new UserError('Property not found.');
  let newStatus = current.status;
  if (status && status !== current.status) {
    if (current.status === 'occupied') throw new UserError('This property has an active lease. End the lease to change its status.');
    if (status === 'occupied') throw new UserError('A property becomes occupied by creating a lease for it.');
    newStatus = status;
  }
  run(
    `UPDATE properties SET name=?, address=?, city=?, type=?, bedrooms=?, monthly_rent=?, deposit=?, owner_id=?, notes=?, status=? WHERE id=?`,
    required(i.name, 'Property name'), required(i.address, 'Address'), opt(i.city), str(i.type) || 'Apartment',
    num(i.bedrooms, 'Bedrooms', { allowEmpty: true, fallback: 1 }), num(i.monthly_rent, 'Monthly rent', { min: 1 }),
    num(i.deposit, 'Deposit', { allowEmpty: true }), ownerId, opt(i.notes), newStatus, propertyId,
  );
}

// ---------- Tenants ----------
export type TenantInput = { full_name?: unknown; email?: unknown; phone?: unknown; id_number?: unknown; emergency_contact?: unknown; notes?: unknown };

export function newAccessCode() {
  return crypto.randomInt(100000, 1000000).toString();
}

export function createTenant(i: TenantInput) {
  const email = required(i.email, 'Email').toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new UserError('Please enter a valid email address.');
  if (get('SELECT id FROM tenants WHERE email=?', email)) throw new UserError('A tenant with that email already exists.');
  const code = newAccessCode();
  const r = run(
    'INSERT INTO tenants (full_name, email, phone, id_number, emergency_contact, access_code, notes) VALUES (?,?,?,?,?,?,?)',
    required(i.full_name, 'Full name'), email, opt(i.phone), opt(i.id_number), opt(i.emergency_contact), code, opt(i.notes),
  );
  return { id: r.id, access_code: code };
}

export function updateTenant(tenantId: number, i: TenantInput) {
  const email = required(i.email, 'Email').toLowerCase();
  const other = get<{ id: number }>('SELECT id FROM tenants WHERE email=? AND id != ?', email, tenantId);
  if (other) throw new UserError('Another tenant already uses that email.');
  run(
    'UPDATE tenants SET full_name=?, email=?, phone=?, id_number=?, emergency_contact=?, notes=? WHERE id=?',
    required(i.full_name, 'Full name'), email, opt(i.phone), opt(i.id_number), opt(i.emergency_contact), opt(i.notes), tenantId,
  );
}

// ---------- Leases ----------
export type LeaseInput = {
  property_id?: unknown; tenant_id?: unknown; start_date?: unknown; end_date?: unknown;
  monthly_rent?: unknown; deposit?: unknown; due_day?: unknown;
};

export function createLease(i: LeaseInput) {
  const propertyId = id(i.property_id, 'property');
  const tenantId = id(i.tenant_id, 'tenant');
  const start = date(i.start_date, 'Start date');
  const end = date(i.end_date, 'End date');
  if (end <= start) throw new UserError('End date must be after the start date.');
  const prop = get<{ status: string; monthly_rent: number; deposit: number; code: string }>(
    'SELECT status, monthly_rent, deposit, code FROM properties WHERE id=?', propertyId);
  if (!prop) throw new UserError('Property not found.');
  if (!get('SELECT id FROM tenants WHERE id=?', tenantId)) throw new UserError('Tenant not found.');
  if (get("SELECT id FROM leases WHERE property_id=? AND status='active'", propertyId))
    throw new UserError(`${prop.code} already has an active lease. End it before creating a new one.`);
  if (prop.status === 'unavailable') throw new UserError(`${prop.code} is marked unavailable.`);
  const rent = str(i.monthly_rent) ? num(i.monthly_rent, 'Monthly rent', { min: 1 }) : prop.monthly_rent;
  const deposit = str(i.deposit) ? num(i.deposit, 'Deposit') : prop.deposit;
  const dueDay = num(i.due_day, 'Rent due day', { allowEmpty: true, fallback: 1 });
  if (dueDay < 1 || dueDay > 28 || !Number.isInteger(dueDay)) throw new UserError('Rent due day must be a whole number from 1 to 28.');
  return tx(() => {
    const r = run(
      'INSERT INTO leases (property_id, tenant_id, start_date, end_date, monthly_rent, deposit, due_day) VALUES (?,?,?,?,?,?,?)',
      propertyId, tenantId, start, end, rent, deposit, dueDay,
    );
    run("UPDATE properties SET status='occupied' WHERE id=?", propertyId);
    return r.id;
  });
}

export function renewLease(leaseId: number, newEnd?: unknown, newRent?: unknown) {
  const lease = get<{ end_date: string; status: string; monthly_rent: number }>('SELECT end_date, status, monthly_rent FROM leases WHERE id=?', leaseId);
  if (!lease) throw new UserError('Lease not found.');
  if (lease.status !== 'active') throw new UserError('Only active leases can be renewed.');
  const end = date(newEnd, 'New end date');
  if (end <= lease.end_date) throw new UserError('The new end date must be after the current end date.');
  const rent = str(newRent) ? num(newRent, 'New monthly rent', { min: 1 }) : lease.monthly_rent;
  run('UPDATE leases SET end_date=?, monthly_rent=? WHERE id=?', end, rent, leaseId);
  return { end_date: end, monthly_rent: rent };
}

export function endLease(leaseId: number) {
  const lease = get<{ property_id: number; status: string }>('SELECT property_id, status FROM leases WHERE id=?', leaseId);
  if (!lease) throw new UserError('Lease not found.');
  if (lease.status !== 'active') throw new UserError('This lease has already ended.');
  tx(() => {
    run("UPDATE leases SET status='ended' WHERE id=?", leaseId);
    run("UPDATE properties SET status='available' WHERE id=?", lease.property_id);
    run("UPDATE move_out_notices SET status='completed' WHERE lease_id=? AND status != 'completed'", leaseId);
  });
}

export function setLeaseDocument(leaseId: number, filePath: string, name: string) {
  run('UPDATE leases SET document_path=?, document_name=? WHERE id=?', filePath, name, leaseId);
}

export function activeLeaseForTenant(tenantId: number) {
  return get<{ id: number; property_id: number; monthly_rent: number; end_date: string; code: string; name: string; address: string }>(
    `SELECT l.id, l.property_id, l.monthly_rent, l.end_date, p.code, p.name, p.address
       FROM leases l JOIN properties p ON p.id = l.property_id
      WHERE l.tenant_id=? AND l.status='active' ORDER BY l.start_date DESC LIMIT 1`,
    tenantId,
  );
}

// ---------- Payments ----------
export type PaymentInput = {
  lease_id?: unknown; amount?: unknown; paid_on?: unknown; method?: unknown; reference?: unknown; notes?: unknown;
};

export function recordPayment(i: PaymentInput, source: 'staff' | 'tenant' | 'assistant') {
  const leaseId = id(i.lease_id, 'lease');
  if (!get('SELECT id FROM leases WHERE id=?', leaseId)) throw new UserError('Lease not found.');
  const amount = num(i.amount, 'Amount', { min: 0.01 });
  const paidOn = str(i.paid_on) ? date(i.paid_on, 'Payment date') : todayISO();
  if (paidOn > todayISO()) throw new UserError('Payment date cannot be in the future.');
  // Payments a tenant reports go to staff for confirmation before they count.
  const status = source === 'tenant' ? 'pending' : 'confirmed';
  if (source === 'tenant' && !str(i.reference)) throw new UserError('Please include the payment reference / transaction ID.');
  return run(
    'INSERT INTO payments (lease_id, amount, paid_on, method, reference, source, status, notes) VALUES (?,?,?,?,?,?,?,?)',
    leaseId, amount, paidOn, str(i.method) || 'Bank transfer', opt(i.reference), source, status, opt(i.notes),
  ).id;
}

export function setPaymentStatus(paymentId: number, status: 'confirmed' | 'rejected') {
  const r = run("UPDATE payments SET status=? WHERE id=? AND status='pending'", status, paymentId);
  if (!r.changes) throw new UserError('That payment is not waiting for confirmation.');
}

// ---------- Maintenance ----------
export function createMaintenance(i: { property_id?: unknown; tenant_id?: unknown; title?: unknown; description?: unknown; priority?: unknown }) {
  const propertyId = id(i.property_id, 'property');
  if (!get('SELECT id FROM properties WHERE id=?', propertyId)) throw new UserError('Property not found.');
  const priority = ['low', 'normal', 'urgent'].includes(str(i.priority)) ? str(i.priority) : 'normal';
  const tenantId = i.tenant_id ? Number(i.tenant_id) : null;
  return run(
    'INSERT INTO maintenance_requests (property_id, tenant_id, title, description, priority) VALUES (?,?,?,?,?)',
    propertyId, tenantId, required(i.title, 'Title'), opt(i.description), priority,
  ).id;
}

export function setMaintenanceStatus(requestId: number, status: string) {
  if (!['open', 'in_progress', 'resolved'].includes(status)) throw new UserError('Unknown status.');
  const r = run(
    "UPDATE maintenance_requests SET status=?, resolved_at=CASE WHEN ?='resolved' THEN datetime('now') ELSE NULL END WHERE id=?",
    status, status, requestId,
  );
  if (!r.changes) throw new UserError('Maintenance request not found.');
}

// ---------- Move-out notices ----------
export function submitMoveOut(leaseId: number, moveOutDate?: unknown, reason?: unknown) {
  const lease = get<{ status: string }>('SELECT status FROM leases WHERE id=?', leaseId);
  if (!lease || lease.status !== 'active') throw new UserError('There is no active lease to give notice on.');
  const d = date(moveOutDate, 'Move-out date');
  if (d < todayISO()) throw new UserError('Move-out date cannot be in the past.');
  if (get("SELECT id FROM move_out_notices WHERE lease_id=? AND status != 'completed'", leaseId))
    throw new UserError('A move-out notice has already been submitted for this lease.');
  return run('INSERT INTO move_out_notices (lease_id, move_out_date, reason) VALUES (?,?,?)', leaseId, d, opt(reason)).id;
}

export function setMoveOutStatus(noticeId: number, status: 'acknowledged' | 'completed') {
  const n = get<{ lease_id: number; status: string }>('SELECT lease_id, status FROM move_out_notices WHERE id=?', noticeId);
  if (!n) throw new UserError('Notice not found.');
  if (status === 'completed') {
    const lease = get<{ status: string }>('SELECT status FROM leases WHERE id=?', n.lease_id);
    if (lease?.status === 'active') endLease(n.lease_id);
    else run("UPDATE move_out_notices SET status='completed' WHERE id=?", noticeId);
  } else {
    run('UPDATE move_out_notices SET status=? WHERE id=?', status, noticeId);
  }
}

// ---------- Lookups for forms ----------
export function ownerOptions() {
  return all<{ id: number; name: string }>('SELECT id, name FROM owners ORDER BY name');
}
export function tenantOptions() {
  return all<{ id: number; full_name: string; email: string }>('SELECT id, full_name, email FROM tenants ORDER BY full_name');
}
export function availablePropertyOptions() {
  return all<{ id: number; code: string; name: string; monthly_rent: number }>(
    "SELECT id, code, name, monthly_rent FROM properties WHERE status='available' ORDER BY code");
}
export function activeLeaseOptions() {
  return all<{ id: number; label: string }>(
    `SELECT l.id, p.code || ' — ' || t.full_name AS label FROM leases l
       JOIN properties p ON p.id=l.property_id JOIN tenants t ON t.id=l.tenant_id
      WHERE l.status='active' ORDER BY p.code`);
}
