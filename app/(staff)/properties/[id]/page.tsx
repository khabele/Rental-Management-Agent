import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Badge, Card, DL, PageHeader, Table, Td, btnPrimary, link } from '@/components/ui';
import { PropertyForm } from '@/components/forms';
import { all, get } from '@/lib/db';
import { fmtDate, money } from '@/lib/dates';
import { leaseBalances } from '@/lib/finance';
import { ownerOptions } from '@/lib/ops';

export default async function PropertyPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = get<Record<string, unknown> & { id: number; code: string; name: string; status: string; owner_id: number; owner: string; owner_phone: string | null; owner_email: string | null }>(
    `SELECT p.*, o.name AS owner, o.phone AS owner_phone, o.email AS owner_email FROM properties p JOIN owners o ON o.id=p.owner_id WHERE p.id=?`, Number(id));
  if (!p) notFound();
  const leases = all<{ id: number; tenant_id: number; tenant: string; start_date: string; end_date: string; monthly_rent: number; status: string }>(
    `SELECT l.id, l.tenant_id, t.full_name AS tenant, l.start_date, l.end_date, l.monthly_rent, l.status
       FROM leases l JOIN tenants t ON t.id=l.tenant_id WHERE l.property_id=? ORDER BY l.start_date DESC`, p.id);
  const active = leases.find((l) => l.status === 'active');
  const bal = active ? leaseBalances({ leaseId: active.id })[0] : null;
  const maint = all<{ id: number; title: string; priority: string; status: string; created_at: string }>(
    'SELECT id, title, priority, status, created_at FROM maintenance_requests WHERE property_id=? ORDER BY created_at DESC LIMIT 20', p.id);

  return (
    <>
      <PageHeader title={`${p.code} · ${p.name}`} subtitle={<Badge value={p.status} />}
        actions={p.status === 'available' ? <Link className={btnPrimary} href={`/leases/new?property=${p.id}`}>+ Create lease for this property</Link> : undefined} />
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-1">
          <Card title="Owner">
            <DL items={[
              ['Owner', <Link key="o" className={link} href={`/owners/${p.owner_id}`}>{p.owner}</Link>],
              ['Phone', p.owner_phone], ['Email', p.owner_email],
            ]} />
          </Card>
          <Card title="Tenant staying">
            {active && bal ? (
              <DL items={[
                ['Tenant', <Link key="t" className={link} href={`/tenants/${active.tenant_id}`}>{active.tenant}</Link>],
                ['Lease', <Link key="l" className={link} href={`/leases/${active.id}`}>{fmtDate(active.start_date)} → {fmtDate(active.end_date)}</Link>],
                ['Rent', money(active.monthly_rent)],
                ['Balance owed', <span key="b" className={bal.overdue > 0 ? 'font-medium text-red-700' : ''}>{money(bal.balance)}{bal.overdue > 0 ? ` (${money(bal.overdue)} overdue)` : ''}</span>],
              ]} />
            ) : <p className="text-sm text-slate-500">No tenant — the property is {p.status}.</p>}
          </Card>
        </div>
        <div className="space-y-6 lg:col-span-2">
          <Card title="Property details"><PropertyForm owners={ownerOptions()} property={p} /></Card>
          <Card title="Lease history">
            <Table head={['Tenant', 'Period', 'Rent', 'Status']} empty={leases.length === 0}>
              {leases.map((l) => (
                <tr key={l.id}>
                  <Td><Link className={link} href={`/leases/${l.id}`}>{l.tenant}</Link></Td>
                  <Td>{fmtDate(l.start_date)} → {fmtDate(l.end_date)}</Td>
                  <Td>{money(l.monthly_rent)}</Td>
                  <Td><Badge value={l.status} /></Td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Maintenance">
            <Table head={['Logged', 'Issue', 'Priority', 'Status']} empty={maint.length === 0}>
              {maint.map((m) => (
                <tr key={m.id}><Td>{fmtDate(m.created_at)}</Td><Td>{m.title}</Td><Td><Badge value={m.priority} /></Td><Td><Badge value={m.status} /></Td></tr>
              ))}
            </Table>
          </Card>
        </div>
      </div>
    </>
  );
}
