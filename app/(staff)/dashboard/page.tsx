import Link from 'next/link';
import { Badge, Card, PageHeader, Stat, Table, Td, link } from '@/components/ui';
import { all, get } from '@/lib/db';
import { fmtDate, money, todayISO } from '@/lib/dates';
import { leaseBalances, ownerDues } from '@/lib/finance';
import { getReminders } from '@/lib/reminders';

export default function Dashboard() {
  const counts = Object.fromEntries(
    all<{ status: string; n: number }>('SELECT status, COUNT(*) AS n FROM properties GROUP BY status').map((r) => [r.status, r.n]),
  );
  const totalProps = (counts.available ?? 0) + (counts.occupied ?? 0) + (counts.unavailable ?? 0);
  const tenants = get<{ n: number }>("SELECT COUNT(DISTINCT tenant_id) AS n FROM leases WHERE status='active'")?.n ?? 0;
  const owners = get<{ n: number }>('SELECT COUNT(*) AS n FROM owners')?.n ?? 0;
  const balances = leaseBalances();
  const arrears = balances.filter((b) => b.overdue > 0).sort((a, b) => b.overdue - a.overdue);
  const overdueTotal = arrears.reduce((s, b) => s + b.overdue, 0);
  const month = todayISO().slice(0, 7);
  const collected = get<{ s: number }>("SELECT COALESCE(SUM(amount),0) AS s FROM payments WHERE status='confirmed' AND substr(paid_on,1,7)=?", month)?.s ?? 0;
  const expected = balances.reduce((s, b) => s + b.monthly_rent, 0);
  const dues = ownerDues().filter((d) => d.period < month);
  const ownersOwed = dues.reduce((s, d) => s + d.net, 0);
  const reminders = getReminders();
  const openMaint = reminders.filter((r) => r.kind === 'maintenance').length;
  const expiring = reminders.filter((r) => r.kind === 'lease');
  const occupancy = totalProps ? Math.round(((counts.occupied ?? 0) / totalProps) * 100) : 0;

  const recent = all<{ id: number; amount: number; paid_on: string; status: string; tenant: string; tenant_id: number; code: string }>(
    `SELECT pay.id, pay.amount, pay.paid_on, pay.status, t.full_name AS tenant, t.id AS tenant_id, p.code
       FROM payments pay JOIN leases l ON l.id=pay.lease_id JOIN tenants t ON t.id=l.tenant_id JOIN properties p ON p.id=l.property_id
      ORDER BY pay.paid_on DESC, pay.id DESC LIMIT 8`);

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Overview for ${fmtDate(todayISO())}`}
        actions={<Link href="/assistant" className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">🤖 Ask the assistant</Link>} />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="All listed properties" value={totalProps} hint={`${occupancy}% occupied`} href="/properties" />
        <Stat label="Available" value={counts.available ?? 0} tone="green" hint="Ready to let" href="/properties?status=available" />
        <Stat label="Occupied (tenant staying)" value={counts.occupied ?? 0} tone="blue" href="/properties?status=occupied" />
        <Stat label="Unavailable" value={counts.unavailable ?? 0} hint="Off market / repairs" href="/properties?status=unavailable" />
        <Stat label="Current tenants" value={tenants} href="/tenants" />
        <Stat label="Owners" value={owners} hint={ownersOwed > 0 ? `${money(ownersOwed)} owed to owners` : 'All paid'} tone={ownersOwed > 0 ? 'amber' : 'slate'} href="/owners" />
        <Stat label="Rent collected this month" value={money(collected)} hint={`of ${money(expected)} expected`} tone="green" href="/payments" />
        <Stat label="Overdue rent" value={money(overdueTotal)} hint={`${arrears.length} tenant(s) behind`} tone={overdueTotal > 0 ? 'red' : 'slate'} href="/payments?view=arrears" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card title={`🔔 Needs attention (${reminders.length})`}>
          <div className="mb-3 flex flex-wrap gap-2 text-xs">
            <Badge value="high" label={`${expiring.length} leases to renew`} />
            <Badge value="medium" label={`${openMaint} maintenance open`} />
            <Badge value="overdue" label={`${arrears.length} rent overdue`} />
            <Badge value="pending" label={`${dues.length} owner payouts due`} />
          </div>
          <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
            {reminders.slice(0, 40).map((r, i) => (
              <li key={i} className="py-2">
                <Link href={r.href} className="flex items-start gap-2 hover:underline">
                  <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${r.severity === 'high' ? 'bg-red-500' : r.severity === 'medium' ? 'bg-amber-500' : 'bg-slate-300'}`} />
                  <span className="text-sm"><span className="font-medium">{r.title}</span> <span className="text-slate-500">— {r.detail}</span></span>
                </Link>
              </li>
            ))}
            {reminders.length === 0 && <li className="py-4 text-sm text-slate-500">All clear 🎉</li>}
          </ul>
        </Card>

        <div className="space-y-6">
          <Card title="Top rent arrears" actions={<Link className={`${link} text-sm`} href="/payments?view=arrears">View all</Link>}>
            <Table head={['Tenant', 'Property', 'Overdue', 'Months']} empty={arrears.length === 0}>
              {arrears.slice(0, 6).map((b) => (
                <tr key={b.lease_id}>
                  <Td><Link className={link} href={`/tenants/${b.tenant_id}`}>{b.tenant_name}</Link></Td>
                  <Td>{b.property_code}</Td>
                  <Td className="font-medium text-red-700">{money(b.overdue)}</Td>
                  <Td>{b.months_overdue}</Td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Latest payments" actions={<Link className={`${link} text-sm`} href="/payments">All payments</Link>}>
            <Table head={['Date', 'Tenant', 'Property', 'Amount', 'Status']} empty={recent.length === 0}>
              {recent.map((p) => (
                <tr key={p.id}>
                  <Td>{fmtDate(p.paid_on)}</Td>
                  <Td><Link className={link} href={`/tenants/${p.tenant_id}`}>{p.tenant}</Link></Td>
                  <Td>{p.code}</Td>
                  <Td>{money(p.amount)}</Td>
                  <Td><Badge value={p.status} /></Td>
                </tr>
              ))}
            </Table>
          </Card>
        </div>
      </div>
    </>
  );
}
