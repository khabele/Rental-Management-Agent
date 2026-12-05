import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { Badge, Card, Field, Input, PageHeader, Pager, Select, Table, Td, btnDanger, btnSecondary, link } from '@/components/ui';
import { recordPayment, reviewPayment } from '@/app/actions';
import { all, get } from '@/lib/db';
import { fmtDate, money, todayISO } from '@/lib/dates';
import { leaseBalances } from '@/lib/finance';
import { activeLeaseOptions } from '@/lib/ops';

const PER_PAGE = 50;
import { PAYMENT_METHODS as METHODS } from '@/lib/constants';

export default async function Payments({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const view = sp.view ?? (sp.status === 'pending' ? 'pending' : 'recent');
  const page = Math.max(1, Number(sp.page) || 1);
  const leases = activeLeaseOptions();
  const tabs = [['recent', 'All payments'], ['pending', 'To confirm'], ['arrears', 'Rent not received']] as const;

  let body: React.ReactNode;
  if (view === 'arrears') {
    const rows = leaseBalances().filter((b) => b.overdue > 0).sort((a, b) => b.overdue - a.overdue);
    body = (
      <>
        <p className="mb-3 text-sm text-slate-600">{rows.length} tenant(s) owe a total of <b className="text-red-700">{money(rows.reduce((s, r) => s + r.overdue, 0))}</b> overdue (more than 5 days past the due date).</p>
        <Table head={['Tenant', 'Phone', 'Property', 'Rent', 'Overdue', 'Months', 'Last paid', '']} empty={rows.length === 0}>
          {rows.map((b) => (
            <tr key={b.lease_id}>
              <Td><Link className={link} href={`/tenants/${b.tenant_id}`}>{b.tenant_name}</Link></Td>
              <Td>{b.tenant_phone ?? '—'}</Td>
              <Td>{b.property_code}</Td>
              <Td>{money(b.monthly_rent)}</Td>
              <Td className="font-medium text-red-700">{money(b.overdue)}</Td>
              <Td>{b.months_overdue}</Td>
              <Td>{fmtDate(b.last_payment)}</Td>
              <Td><Link className={link} href={`/payments?lease=${b.lease_id}`}>Record payment</Link></Td>
            </tr>
          ))}
        </Table>
      </>
    );
  } else {
    const pendingOnly = view === 'pending';
    const where = pendingOnly ? "WHERE pay.status='pending'" : '';
    const total = get<{ n: number }>(`SELECT COUNT(*) AS n FROM payments pay ${where}`)?.n ?? 0;
    const rows = all<{ id: number; amount: number; paid_on: string; method: string; reference: string | null; status: string; source: string; tenant: string; tenant_id: number; code: string }>(
      `SELECT pay.id, pay.amount, pay.paid_on, pay.method, pay.reference, pay.status, pay.source, t.full_name AS tenant, t.id AS tenant_id, p.code
         FROM payments pay JOIN leases l ON l.id=pay.lease_id JOIN tenants t ON t.id=l.tenant_id JOIN properties p ON p.id=l.property_id
         ${where} ORDER BY pay.paid_on DESC, pay.id DESC LIMIT ${PER_PAGE} OFFSET ${(page - 1) * PER_PAGE}`);
    body = (
      <>
        <Table head={['Date', 'Tenant', 'Property', 'Amount', 'Method', 'Reference', 'Entered by', 'Status', '']} empty={rows.length === 0}>
          {rows.map((p) => (
            <tr key={p.id}>
              <Td>{fmtDate(p.paid_on)}</Td>
              <Td><Link className={link} href={`/tenants/${p.tenant_id}`}>{p.tenant}</Link></Td>
              <Td>{p.code}</Td>
              <Td>{money(p.amount)}</Td>
              <Td>{p.method}</Td>
              <Td>{p.reference ?? '—'}</Td>
              <Td className="capitalize">{p.source}</Td>
              <Td><Badge value={p.status} /></Td>
              <Td>
                {p.status === 'pending' && (
                  <div className="flex gap-2">
                    <ActionForm action={reviewPayment} submitLabel="Confirm" submitClass="rounded bg-emerald-600 px-2 py-1 text-xs text-white"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="decision" value="confirmed" /></ActionForm>
                    <ActionForm action={reviewPayment} submitLabel="Reject" submitClass={`${btnDanger} !px-2 !py-1 text-xs`} confirm="Reject this payment?"><input type="hidden" name="id" value={p.id} /><input type="hidden" name="decision" value="rejected" /></ActionForm>
                  </div>
                )}
              </Td>
            </tr>
          ))}
        </Table>
        <Pager page={page} pages={Math.max(1, Math.ceil(total / PER_PAGE))} makeHref={(n) => `/payments?view=${view}&page=${n}`} />
      </>
    );
  }

  return (
    <>
      <PageHeader title="Rent payments" />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title="Record a payment received" className="xl:col-span-1">
          <ActionForm action={recordPayment} submitLabel="Record payment" grid={false}>
            <div className="space-y-4">
              <Field label="Lease (property — tenant) *">
                <Select name="lease_id" required defaultValue={sp.lease ?? ''}>
                  <option value="" disabled>Choose…</option>
                  {leases.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
                </Select>
              </Field>
              <Field label="Amount *"><Input name="amount" type="number" min={0.01} step="0.01" required /></Field>
              <Field label="Date paid"><Input name="paid_on" type="date" defaultValue={todayISO()} max={todayISO()} /></Field>
              <Field label="Method"><Select name="method">{METHODS.map((m) => <option key={m}>{m}</option>)}</Select></Field>
              <Field label="Reference / receipt no."><Input name="reference" /></Field>
            </div>
          </ActionForm>
        </Card>
        <Card className="xl:col-span-2" title={
          <div className="flex gap-1">
            {tabs.map(([k, label]) => <Link key={k} href={`/payments?view=${k}`} className={`rounded-lg px-3 py-1 text-sm ${view === k ? 'bg-blue-600 text-white' : `${btnSecondary} !py-1`}`}>{label}</Link>)}
          </div>
        }>{body}</Card>
      </div>
    </>
  );
}
