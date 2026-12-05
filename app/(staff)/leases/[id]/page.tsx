import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/ActionForm';
import { Badge, Card, DL, Field, Input, PageHeader, Table, Td, btnDanger, btnSecondary, link } from '@/components/ui';
import { endLease, renewLease, uploadLeaseDocument } from '@/app/actions';
import { all, get } from '@/lib/db';
import { addMonths, daysBetween, fmtDate, money, todayISO } from '@/lib/dates';
import { leaseBalances } from '@/lib/finance';

export default async function LeasePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ doc_error?: string }> }) {
  const { id } = await params;
  const { doc_error } = await searchParams;
  const l = get<{ id: number; property_id: number; code: string; pname: string; owner_id: number; owner: string; tenant_id: number; tenant: string; start_date: string; end_date: string; monthly_rent: number; deposit: number; due_day: number; status: string; document_name: string | null }>(
    `SELECT l.*, p.code, p.name AS pname, o.id AS owner_id, o.name AS owner, t.full_name AS tenant
       FROM leases l JOIN properties p ON p.id=l.property_id JOIN owners o ON o.id=p.owner_id JOIN tenants t ON t.id=l.tenant_id WHERE l.id=?`, Number(id));
  if (!l) notFound();
  const bal = leaseBalances({ leaseId: l.id, activeOnly: false })[0];
  const notices = all<{ id: number; move_out_date: string; status: string }>('SELECT id, move_out_date, status FROM move_out_notices WHERE lease_id=? ORDER BY created_at DESC', l.id);
  const days = daysBetween(todayISO(), l.end_date);

  return (
    <>
      <PageHeader title={`Lease · ${l.code} · ${l.tenant}`} subtitle={<Badge value={l.status} />} />
      {doc_error && <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">The lease was created, but the agreement file could not be saved. Please upload it again below.</div>}
      {l.status === 'active' && days <= 60 && (
        <div className={`mb-4 rounded-lg border p-3 text-sm ${days < 0 ? 'border-red-200 bg-red-50 text-red-800' : 'border-amber-200 bg-amber-50 text-amber-800'}`}>
          🔔 {days < 0 ? `This lease expired ${-days} days ago.` : `This lease ends in ${days} days.`} Renew it below or end it if the tenant is leaving.
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Lease details">
            <DL items={[
              ['Property', <Link key="p" className={link} href={`/properties/${l.property_id}`}>{l.code} · {l.pname}</Link>],
              ['Tenant', <Link key="t" className={link} href={`/tenants/${l.tenant_id}`}>{l.tenant}</Link>],
              ['Owner', <Link key="o" className={link} href={`/owners/${l.owner_id}`}>{l.owner}</Link>],
              ['Period', `${fmtDate(l.start_date)} → ${fmtDate(l.end_date)}`],
              ['Monthly rent', money(l.monthly_rent)], ['Deposit', money(l.deposit)], ['Rent due', `Day ${l.due_day} of each month`],
              ['Balance', bal ? <span key="b" className={bal.balance > 0 ? 'text-red-700' : 'text-emerald-700'}>{money(bal.balance)}{bal.overdue > 0 ? ` (${money(bal.overdue)} overdue)` : ''}</span> : '—'],
            ]} />
          </Card>
          <Card title="Signed agreement">
            {l.document_name
              ? <p className="mb-4 text-sm">📎 <a className={link} href={`/api/leases/${l.id}/document`} target="_blank">{l.document_name}</a></p>
              : <p className="mb-4 text-sm text-amber-700">No agreement uploaded yet.</p>}
            <ActionForm action={uploadLeaseDocument} submitLabel={l.document_name ? 'Replace agreement' : 'Upload agreement'} submitClass={btnSecondary} grid={false}>
              <input type="hidden" name="id" value={l.id} />
              <Input type="file" name="document" required accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" />
            </ActionForm>
          </Card>
          {notices.length > 0 && (
            <Card title="Move-out notices">
              <Table head={['Moving out', 'Status']}>{notices.map((n) => <tr key={n.id}><Td>{fmtDate(n.move_out_date)}</Td><Td><Badge value={n.status} /></Td></tr>)}</Table>
            </Card>
          )}
        </div>
        {l.status === 'active' && (
          <div className="space-y-6">
            <Card title="Renew lease">
              <ActionForm action={renewLease} submitLabel="Renew" grid={false}>
                <input type="hidden" name="id" value={l.id} />
                <div className="space-y-4">
                  <Field label="New end date"><Input type="date" name="end_date" required defaultValue={addMonths(l.end_date, 12)} /></Field>
                  <Field label="New monthly rent" hint="Leave blank to keep current rent"><Input type="number" name="monthly_rent" min={1} step="0.01" placeholder={String(l.monthly_rent)} /></Field>
                </div>
              </ActionForm>
            </Card>
            <Card title="End lease">
              <p className="mb-3 text-sm text-slate-600">Use when the tenant has moved out. The property becomes available.</p>
              <ActionForm action={endLease} submitLabel="End lease now" submitClass={btnDanger} confirm="End this lease? The property will become available.">
                <input type="hidden" name="id" value={l.id} />
              </ActionForm>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}
