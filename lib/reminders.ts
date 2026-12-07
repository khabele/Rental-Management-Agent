import 'server-only';
import { all } from './db';
import { addDays, daysBetween, fmtDate, money, todayISO } from './dates';
import { leaseBalances, ownerDues } from './finance';

export const RENEWAL_WINDOW_DAYS = 60;

export type Reminder = {
  kind: 'lease' | 'maintenance' | 'rent' | 'owner' | 'moveout' | 'payment_check';
  severity: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  href: string;
};

export function getReminders(): Reminder[] {
  const today = todayISO();
  const out: Reminder[] = [];

  // 1. Leases to renew (expiring soon or already past end date)
  const expiring = all<{ id: number; end_date: string; tenant: string; code: string; tenant_id: number }>(
    `SELECT l.id, l.end_date, t.full_name AS tenant, p.code, l.tenant_id
       FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN properties p ON p.id = l.property_id
      WHERE l.status = 'active' AND l.end_date <= ?
        AND NOT EXISTS (SELECT 1 FROM move_out_notices m WHERE m.lease_id = l.id AND m.status != 'completed')
      ORDER BY l.end_date`,
    addDays(today, RENEWAL_WINDOW_DAYS),
  );
  for (const l of expiring) {
    const days = daysBetween(today, l.end_date);
    out.push({
      kind: 'lease',
      severity: days < 0 ? 'high' : days <= 30 ? 'medium' : 'low',
      title: days < 0 ? `Lease expired ${-days} days ago — renew or end it` : `Lease ends in ${days} days — renew?`,
      detail: `${l.tenant} · ${l.code} · ends ${fmtDate(l.end_date)}`,
      href: `/leases/${l.id}`,
    });
  }

  // 2. Maintenance requests still open
  const maint = all<{ id: number; title: string; priority: string; status: string; created_at: string; code: string }>(
    `SELECT m.id, m.title, m.priority, m.status, m.created_at, p.code
       FROM maintenance_requests m JOIN properties p ON p.id = m.property_id
      WHERE m.status IN ('open','in_progress')
      ORDER BY CASE m.priority WHEN 'urgent' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, m.created_at`,
  );
  for (const m of maint) {
    const age = daysBetween(m.created_at.slice(0, 10), today);
    out.push({
      kind: 'maintenance',
      severity: m.priority === 'urgent' ? 'high' : age > 7 ? 'medium' : 'low',
      title: `${m.priority === 'urgent' ? 'URGENT maintenance' : 'Maintenance'}: ${m.title}`,
      detail: `${m.code} · ${m.status.replace('_', ' ')} · logged ${age} day(s) ago`,
      href: `/maintenance?status=${m.status}`,
    });
  }

  // 3. Rent not received
  for (const b of leaseBalances().filter((x) => x.overdue > 0).sort((a, b) => b.overdue - a.overdue)) {
    out.push({
      kind: 'rent',
      severity: b.months_overdue >= 2 ? 'high' : 'medium',
      title: `Rent not received: ${money(b.overdue)} overdue`,
      detail: `${b.tenant_name} · ${b.property_code} · ${b.months_overdue} month(s) behind`,
      href: `/tenants/${b.tenant_id}`,
    });
  }

  // 4. Tenant-submitted payments waiting for staff confirmation
  const pending = all<{ id: number; amount: number; tenant: string; tenant_id: number; paid_on: string }>(
    `SELECT pay.id, pay.amount, t.full_name AS tenant, t.id AS tenant_id, pay.paid_on
       FROM payments pay JOIN leases l ON l.id = pay.lease_id JOIN tenants t ON t.id = l.tenant_id
      WHERE pay.status = 'pending' ORDER BY pay.paid_on`,
  );
  for (const p of pending) {
    out.push({
      kind: 'payment_check',
      severity: 'medium',
      title: `Confirm tenant payment of ${money(p.amount)}`,
      detail: `${p.tenant} · submitted ${fmtDate(p.paid_on)}`,
      href: `/payments?status=pending`,
    });
  }

  // 5. Owners not yet paid (completed months only)
  const thisMonth = today.slice(0, 7);
  for (const d of ownerDues().filter((x) => x.period < thisMonth && x.net > 0)) {
    out.push({
      kind: 'owner',
      severity: 'medium',
      title: `Owner unpaid: ${money(d.net)} for ${d.period}`,
      detail: `${d.owner_name} · collected ${money(d.gross)} less ${d.fee_percent}% fee`,
      href: `/owners/${d.owner_id}`,
    });
  }

  // 6. Move-out notices awaiting action
  const notices = all<{ id: number; move_out_date: string; tenant: string; code: string; status: string }>(
    `SELECT m.id, m.move_out_date, t.full_name AS tenant, p.code, m.status
       FROM move_out_notices m JOIN leases l ON l.id = m.lease_id
       JOIN tenants t ON t.id = l.tenant_id JOIN properties p ON p.id = l.property_id
      WHERE m.status != 'completed' ORDER BY m.move_out_date`,
  );
  for (const n of notices) {
    out.push({
      kind: 'moveout',
      severity: n.status === 'pending' || n.move_out_date <= today ? 'high' : 'low',
      title: n.status === 'pending' ? 'New move-out notice' : `Move-out on ${fmtDate(n.move_out_date)}`,
      detail: `${n.tenant} · ${n.code} · leaving ${fmtDate(n.move_out_date)}`,
      href: `/move-outs`,
    });
  }

  const rank = { high: 0, medium: 1, low: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

export function reminderSummary(rs: Reminder[]) {
  const count = (k: Reminder['kind']) => rs.filter((r) => r.kind === k).length;
  return {
    total: rs.length,
    high: rs.filter((r) => r.severity === 'high').length,
    lease: count('lease'),
    maintenance: count('maintenance'),
    rent: count('rent'),
    owner: count('owner'),
    moveout: count('moveout'),
    payment_check: count('payment_check'),
  };
}
