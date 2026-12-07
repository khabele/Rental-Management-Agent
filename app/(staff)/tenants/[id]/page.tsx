import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/ActionForm';
import { Badge, Card, DL, PageHeader, Table, Td, btnPrimary, btnSecondary, link } from '@/components/ui';
import { TenantForm } from '@/components/forms';
import { resetAccessCode } from '@/app/actions';
import { all, get } from '@/lib/db';
import { fmtDate, money } from '@/lib/dates';
import { leaseBalances } from '@/lib/finance';

export default async function TenantPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string }> }) {
  const { id } = await params;
  const { created } = await searchParams;
  const t = get<Record<string, unknown> & { id: number; full_name: string; access_code: string; email: string }>('SELECT * FROM tenants WHERE id=?', Number(id));
  if (!t) notFound();
  const leases = all<{ id: number; property_id: number; code: string; name: string; start_date: string; end_date: string; monthly_rent: number; deposit: number; status: string; document_name: string | null }>(
    `SELECT l.id, l.property_id, p.code, p.name, l.start_date, l.end_date, l.monthly_rent, l.deposit, l.status, l.document_name
       FROM leases l JOIN properties p ON p.id=l.property_id WHERE l.tenant_id=? ORDER BY l.start_date DESC`, t.id);
  const balances = leaseBalances({ tenantId: t.id });
  const payments = all<{ id: number; amount: number; paid_on: string; method: string; reference: string | null; status: string; code: string }>(
    `SELECT pay.id, pay.amount, pay.paid_on, pay.method, pay.reference, pay.status, p.code
       FROM payments pay JOIN leases l ON l.id=pay.lease_id JOIN properties p ON p.id=l.property_id
      WHERE l.tenant_id=? ORDER BY pay.paid_on DESC LIMIT 24`, t.id);
  const maint = all<{ id: number; title: string; priority: string; status: string; created_at: string }>(
    'SELECT id, title, priority, status, created_at FROM maintenance_requests WHERE tenant_id=? ORDER BY created_at DESC LIMIT 10', t.id);
  const active = leases.find((l) => l.status === 'active');

  return (
    <>
      <PageHeader title={t.full_name} subtitle={active ? <>Living at <Link className={link} href={`/properties/${active.property_id}`}>{active.code} · {active.name}</Link></> : 'No active lease'}
        actions={<>
          {active && <Link className={btnSecondary} href={`/payments?lease=${active.id}`}>Record payment</Link>}
          {!active && <Link className={btnPrimary} href={`/leases/new?tenant=${t.id}`}>+ Create lease</Link>}
        </>} />
      {created && (
        <div className="mb-6 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          Tenant added. Give them their portal sign-in: email <b>{t.email}</b> and access code <b>{t.access_code}</b>.
          {' '}<Link className="font-medium underline" href={`/leases/new?tenant=${t.id}`}>Now create their lease →</Link>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6">
          <Card title="Rent balance">
            {balances.length ? balances.map((b) => (
              <DL key={b.lease_id} items={[
                ['Monthly rent', money(b.monthly_rent)], ['Billed to date', money(b.billed)], ['Paid (confirmed)', money(b.paid)],
                ['Balance', <span key="b" className={b.balance > 0 ? 'font-semibold text-red-700' : 'font-semibold text-emerald-700'}>{money(b.balance)}</span>],
                ['Overdue', b.overdue > 0 ? <Badge key="o" value="overdue" label={`${money(b.overdue)} · ${b.months_overdue} mo`} /> : 'None'],
                ['Last payment', fmtDate(b.last_payment)],
              ]} />
            )) : <p className="text-sm text-slate-500">No active lease.</p>}
          </Card>
          <Card title="Tenant portal access">
            <p className="text-sm">Email: <b>{t.email}</b><br />Access code: <b className="font-mono">{t.access_code}</b></p>
            <div className="mt-3"><ActionForm action={resetAccessCode} submitLabel="Generate new code" submitClass={btnSecondary} confirm="Generate a new access code? The old one will stop working."><input type="hidden" name="id" value={t.id} /></ActionForm></div>
          </Card>
        </div>
        <div className="space-y-6 lg:col-span-2">
          <Card title="Leases & agreements">
            <Table head={['Property', 'Period', 'Rent', 'Deposit', 'Agreement', 'Status']} empty={leases.length === 0}>
              {leases.map((l) => (
                <tr key={l.id}>
                  <Td><Link className={link} href={`/leases/${l.id}`}>{l.code}</Link></Td>
                  <Td>{fmtDate(l.start_date)} → {fmtDate(l.end_date)}</Td>
                  <Td>{money(l.monthly_rent)}</Td>
                  <Td>{money(l.deposit)}</Td>
                  <Td>{l.document_name ? <a className={link} href={`/api/leases/${l.id}/document`} target="_blank">📎 {l.document_name}</a> : <Link className="text-amber-700 hover:underline" href={`/leases/${l.id}`}>Upload</Link>}</Td>
                  <Td><Badge value={l.status} /></Td>
                </tr>
              ))}
            </Table>
          </Card>
          <Card title="Payments">
            <Table head={['Date', 'Property', 'Amount', 'Method', 'Reference', 'Status']} empty={payments.length === 0}>
              {payments.map((p) => (
                <tr key={p.id}><Td>{fmtDate(p.paid_on)}</Td><Td>{p.code}</Td><Td>{money(p.amount)}</Td><Td>{p.method}</Td><Td>{p.reference ?? '—'}</Td><Td><Badge value={p.status} /></Td></tr>
              ))}
            </Table>
          </Card>
          <Card title="Maintenance requests">
            <Table head={['Logged', 'Issue', 'Priority', 'Status']} empty={maint.length === 0}>
              {maint.map((m) => <tr key={m.id}><Td>{fmtDate(m.created_at)}</Td><Td>{m.title}</Td><Td><Badge value={m.priority} /></Td><Td><Badge value={m.status} /></Td></tr>)}
            </Table>
          </Card>
          <Card title="Tenant information"><TenantForm tenant={t} /></Card>
        </div>
      </div>
    </>
  );
}
