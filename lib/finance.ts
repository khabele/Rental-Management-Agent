import 'server-only';
import { all } from './db';
import { addDays, dueDates, GRACE_DAYS, todayISO } from './dates';

export type LeaseBalance = {
  lease_id: number;
  tenant_id: number;
  tenant_name: string;
  tenant_phone: string | null;
  property_id: number;
  property_code: string;
  property_name: string;
  monthly_rent: number;
  billed: number; // rent due up to today
  paid: number; // confirmed payments
  balance: number; // billed - paid (positive = tenant owes)
  overdue: number; // owed past the grace period
  months_overdue: number;
  last_payment: string | null;
};

type LeaseRow = {
  id: number; tenant_id: number; tenant_name: string; tenant_phone: string | null;
  property_id: number; property_code: string; property_name: string;
  start_date: string; end_date: string; monthly_rent: number; due_day: number; status: string;
};

/** Rent balances for leases. Rent is billed monthly on the lease's due day. */
export function leaseBalances(opts: { leaseId?: number; tenantId?: number; activeOnly?: boolean } = {}): LeaseBalance[] {
  const today = todayISO();
  const where: string[] = [];
  const params: number[] = [];
  if (opts.activeOnly !== false) where.push("l.status = 'active'");
  if (opts.leaseId) { where.push('l.id = ?'); params.push(opts.leaseId); }
  if (opts.tenantId) { where.push('l.tenant_id = ?'); params.push(opts.tenantId); }
  const leases = all<LeaseRow>(
    `SELECT l.id, l.tenant_id, t.full_name AS tenant_name, t.phone AS tenant_phone,
            l.property_id, p.code AS property_code, p.name AS property_name,
            l.start_date, l.end_date, l.monthly_rent, l.due_day, l.status
       FROM leases l JOIN tenants t ON t.id = l.tenant_id JOIN properties p ON p.id = l.property_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`,
    ...params,
  );
  const paidRows = all<{ lease_id: number; paid: number; last: string }>(
    `SELECT lease_id, SUM(amount) AS paid, MAX(paid_on) AS last FROM payments WHERE status = 'confirmed' GROUP BY lease_id`,
  );
  const paidMap = new Map(paidRows.map((r) => [r.lease_id, r]));
  const overdueCutoff = addDays(today, -GRACE_DAYS);

  return leases.map((l) => {
    const billedDates = dueDates(l.start_date, l.end_date, l.due_day, today);
    const overdueDates = billedDates.filter((d) => d <= overdueCutoff);
    const billed = billedDates.length * l.monthly_rent;
    const p = paidMap.get(l.id);
    const paid = p?.paid ?? 0;
    const overdue = Math.max(0, overdueDates.length * l.monthly_rent - paid);
    return {
      lease_id: l.id,
      tenant_id: l.tenant_id,
      tenant_name: l.tenant_name,
      tenant_phone: l.tenant_phone,
      property_id: l.property_id,
      property_code: l.property_code,
      property_name: l.property_name,
      monthly_rent: l.monthly_rent,
      billed,
      paid,
      balance: round(billed - paid),
      overdue: round(overdue),
      months_overdue: l.monthly_rent > 0 ? Math.ceil(overdue / l.monthly_rent - 1e-9) : 0,
      last_payment: p?.last ?? null,
    };
  });
}

export type OwnerDue = {
  owner_id: number;
  owner_name: string;
  period: string; // YYYY-MM of rent collected
  gross: number;
  fee_percent: number;
  fee: number;
  net: number;
};

/**
 * Amounts owed to owners: confirmed rent collected per owner per month, minus the management fee,
 * for months with no payout recorded yet. The current month is included so staff can see it accrue.
 */
export function ownerDues(ownerId?: number): OwnerDue[] {
  const rows = all<{ owner_id: number; owner_name: string; fee_percent: number; period: string; gross: number }>(
    `SELECT o.id AS owner_id, o.name AS owner_name, o.fee_percent, substr(pay.paid_on, 1, 7) AS period, SUM(pay.amount) AS gross
       FROM payments pay
       JOIN leases l ON l.id = pay.lease_id
       JOIN properties p ON p.id = l.property_id
       JOIN owners o ON o.id = p.owner_id
      WHERE pay.status = 'confirmed' ${ownerId ? 'AND o.id = ?' : ''}
        AND NOT EXISTS (SELECT 1 FROM owner_payouts op WHERE op.owner_id = o.id AND op.period = substr(pay.paid_on, 1, 7))
      GROUP BY o.id, period
      ORDER BY period, o.name`,
    ...(ownerId ? [ownerId] : []),
  );
  return rows.map((r) => {
    const fee = round((r.gross * r.fee_percent) / 100);
    return { ...r, gross: round(r.gross), fee, net: round(r.gross - fee) };
  });
}

export function round(n: number) {
  return Math.round(n * 100) / 100;
}
