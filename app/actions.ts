'use server';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { clearSession, requireStaff, requireTenant, safeEqual, setSession, staffPassword } from '@/lib/auth';
import { get, run, UPLOAD_DIR } from '@/lib/db';
import * as ops from '@/lib/ops';
import type { FormState } from '@/components/ActionForm';

type Result<T> = { ok: true; value: T } | { ok: false; state: FormState };

function attempt<T>(fn: () => T): Result<T> {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    if (e instanceof ops.UserError) return { ok: false, state: { error: e.message } };
    console.error(e);
    return { ok: false, state: { error: 'Something went wrong while saving. Please try again.' } };
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- values are validated in lib/ops
const f = (fd: FormData) => Object.fromEntries(fd.entries()) as Record<string, any>;
const idOf = (fd: FormData, key = 'id') => Number(fd.get(key));

// ---------- Auth ----------
export async function staffLogin(_: FormState, fd: FormData): Promise<FormState> {
  if (!safeEqual(String(fd.get('password') ?? ''), staffPassword())) return { error: 'Wrong password.' };
  await setSession({ role: 'staff' });
  redirect('/dashboard');
}

export async function tenantLogin(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase();
  const code = String(fd.get('code') ?? '').trim();
  const t = get<{ id: number; access_code: string }>('SELECT id, access_code FROM tenants WHERE email=?', email);
  if (!t || !safeEqual(code, t.access_code)) return { error: 'Email or access code is not correct. Ask the office for your access code.' };
  await setSession({ role: 'tenant', tenantId: t.id });
  redirect('/portal');
}

export async function logout() {
  await clearSession();
  redirect('/login');
}

// ---------- Owners ----------
export async function saveOwner(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const id = idOf(fd);
  const r = attempt(() => (id ? (ops.updateOwner(id, f(fd)), id) : ops.createOwner(f(fd))));
  if (!r.ok) return r.state;
  revalidatePath('/owners');
  redirect(`/owners/${r.value}`);
}

export async function payOwner(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const r = attempt(() => ops.recordOwnerPayout(idOf(fd, 'owner_id'), String(fd.get('period')), fd.get('reference')));
  if (!r.ok) return r.state;
  revalidatePath('/', 'layout');
  return { ok: `Payout of ${r.value.net.toFixed(2)} for ${r.value.period} recorded.` };
}

// ---------- Properties ----------
export async function saveProperty(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const id = idOf(fd);
  const r = attempt(() => (id ? (ops.updateProperty(id, f(fd)), id) : ops.createProperty(f(fd))));
  if (!r.ok) return r.state;
  revalidatePath('/', 'layout');
  redirect(`/properties/${r.value}`);
}

// ---------- Tenants ----------
export async function saveTenant(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const id = idOf(fd);
  const r = attempt(() => (id ? (ops.updateTenant(id, f(fd)), id) : ops.createTenant(f(fd)).id));
  if (!r.ok) return r.state;
  revalidatePath('/tenants');
  redirect(`/tenants/${r.value}${id ? '' : '?created=1'}`);
}

export async function resetAccessCode(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const code = ops.newAccessCode();
  run('UPDATE tenants SET access_code=? WHERE id=?', code, idOf(fd));
  revalidatePath(`/tenants/${idOf(fd)}`);
  return { ok: `New access code: ${code}` };
}

// ---------- Leases ----------
const ALLOWED_DOCS = ['.pdf', '.png', '.jpg', '.jpeg', '.doc', '.docx'];
const MAX_DOC_BYTES = 15 * 1024 * 1024;

async function storeDocument(leaseId: number, file: FormDataEntryValue | null): Promise<string | null> {
  if (!(file instanceof File) || file.size === 0) return null;
  const ext = path.extname(file.name).toLowerCase();
  if (!ALLOWED_DOCS.includes(ext)) return 'The agreement must be a PDF, Word document or photo (PDF, DOC, DOCX, JPG, PNG).';
  if (file.size > MAX_DOC_BYTES) return 'The agreement file is larger than 15 MB.';
  fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  const stored = `lease-${leaseId}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  fs.writeFileSync(path.join(UPLOAD_DIR, stored), Buffer.from(await file.arrayBuffer()));
  ops.setLeaseDocument(leaseId, stored, path.basename(file.name).slice(0, 120));
  return null;
}

export async function createLease(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const file = fd.get('document');
  if (file instanceof File && file.size > 0 && !ALLOWED_DOCS.includes(path.extname(file.name).toLowerCase()))
    return { error: 'The agreement must be a PDF, Word document or photo (PDF, DOC, DOCX, JPG, PNG).' };
  const r = attempt(() => ops.createLease(f(fd)));
  if (!r.ok) return r.state;
  const docErr = await storeDocument(r.value, file);
  revalidatePath('/', 'layout');
  redirect(`/leases/${r.value}${docErr ? '?doc_error=1' : ''}`);
}

export async function uploadLeaseDocument(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const err = await storeDocument(idOf(fd), fd.get('document'));
  if (err) return { error: err };
  revalidatePath(`/leases/${idOf(fd)}`);
  return { ok: 'Agreement uploaded.' };
}

export async function renewLease(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const r = attempt(() => ops.renewLease(idOf(fd), fd.get('end_date'), fd.get('monthly_rent')));
  if (!r.ok) return r.state;
  revalidatePath('/', 'layout');
  return { ok: `Lease renewed until ${r.value.end_date}.` };
}

export async function endLease(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const r = attempt(() => ops.endLease(idOf(fd)));
  if (!r.ok) return r.state;
  revalidatePath('/', 'layout');
  return { ok: 'Lease ended. The property is now available.' };
}

// ---------- Payments ----------
export async function recordPayment(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const r = attempt(() => ops.recordPayment(f(fd), 'staff'));
  if (!r.ok) return r.state;
  revalidatePath('/', 'layout');
  return { ok: 'Payment recorded.' };
}

export async function reviewPayment(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const decision = fd.get('decision') === 'rejected' ? 'rejected' : 'confirmed';
  const r = attempt(() => ops.setPaymentStatus(idOf(fd), decision));
  if (!r.ok) return r.state;
  revalidatePath('/', 'layout');
  return { ok: `Payment ${decision}.` };
}

// ---------- Maintenance ----------
export async function staffCreateMaintenance(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const data = f(fd);
  const r = attempt(() => {
    const p = get<{ id: number }>('SELECT id FROM properties WHERE code=? COLLATE NOCASE', String(data.property_code ?? '').trim());
    if (!p) throw new ops.UserError('No property with that code.');
    const lease = get<{ tenant_id: number }>("SELECT tenant_id FROM leases WHERE property_id=? AND status='active'", p.id);
    return ops.createMaintenance({ ...data, property_id: p.id, tenant_id: lease?.tenant_id });
  });
  if (!r.ok) return r.state;
  revalidatePath('/', 'layout');
  return { ok: 'Maintenance request logged.' };
}

export async function updateMaintenance(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const r = attempt(() => ops.setMaintenanceStatus(idOf(fd), String(fd.get('status'))));
  if (!r.ok) return r.state;
  revalidatePath('/', 'layout');
  return { ok: 'Updated.' };
}

// ---------- Move-outs ----------
export async function updateMoveOut(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const status = fd.get('status') === 'completed' ? 'completed' : 'acknowledged';
  const r = attempt(() => ops.setMoveOutStatus(idOf(fd), status));
  if (!r.ok) return r.state;
  revalidatePath('/', 'layout');
  return { ok: status === 'completed' ? 'Move-out completed; lease ended and property available.' : 'Notice acknowledged.' };
}

// ---------- Tenant portal ----------
export async function tenantPay(_: FormState, fd: FormData): Promise<FormState> {
  const s = await requireTenant();
  const lease = ops.activeLeaseForTenant(s.tenantId);
  if (!lease) return { error: 'You have no active lease.' };
  const r = attempt(() => ops.recordPayment({ ...f(fd), lease_id: lease.id, paid_on: '' }, 'tenant'));
  if (!r.ok) return r.state;
  revalidatePath('/portal');
  return { ok: 'Thank you! Your payment was submitted and will show as confirmed once the office verifies it.' };
}

export async function tenantMaintenance(_: FormState, fd: FormData): Promise<FormState> {
  const s = await requireTenant();
  const lease = ops.activeLeaseForTenant(s.tenantId);
  if (!lease) return { error: 'You have no active lease.' };
  const r = attempt(() => ops.createMaintenance({ ...f(fd), property_id: lease.property_id, tenant_id: s.tenantId }));
  if (!r.ok) return r.state;
  revalidatePath('/portal');
  return { ok: 'Your maintenance request was logged. The office has been notified.' };
}

export async function tenantMoveOut(_: FormState, fd: FormData): Promise<FormState> {
  const s = await requireTenant();
  const lease = ops.activeLeaseForTenant(s.tenantId);
  if (!lease) return { error: 'You have no active lease.' };
  const r = attempt(() => ops.submitMoveOut(lease.id, fd.get('move_out_date'), fd.get('reason')));
  if (!r.ok) return r.state;
  revalidatePath('/portal');
  return { ok: 'Your move-out notice was submitted.' };
}
