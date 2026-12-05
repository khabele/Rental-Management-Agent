import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ActionForm } from '@/components/ActionForm';
import { Badge, Card, PageHeader, Table, Td, btnPrimary, link } from '@/components/ui';
import { OwnerForm } from '@/components/forms';
import { payOwner } from '@/app/actions';
import { all, get } from '@/lib/db';
import { fmtDate, money, todayISO } from '@/lib/dates';
import { ownerDues } from '@/lib/finance';

export default async function OwnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const o = get<Record<string, unknown> & { id: number; name: string }>('SELECT * FROM owners WHERE id=?', Number(id));
  if (!o) notFound();
  const props = all<{ id: number; code: string; name: string; status: string; monthly_rent: number; tenant: string | null; tenant_id: number | null }>(
    `SELECT p.id, p.code, p.name, p.status, p.monthly_rent, t.full_name AS tenant, t.id AS tenant_id FROM properties p
       LEFT JOIN leases l ON l.property_id=p.id AND l.status='active' LEFT JOIN tenants t ON t.id=l.tenant_id
      WHERE p.owner_id=? ORDER BY p.code`, o.id);
  const dues = ownerDues(o.id);
  const month = todayISO().slice(0, 7);
  const payouts = all<{ id: number; period: string; gross: number; fee: number; net: number; paid_on: string; reference: string | null }>(
    'SELECT * FROM owner_payouts WHERE owner_id=? ORDER BY period DESC', o.id);

  return (
    <>
      <PageHeader title={o.name} subtitle={`${props.length} properties · ${props.filter((p) => p.status === 'occupied').length} occupied`}
        actions={<Link className={btnPrimary} href="/properties/new">+ Add property</Link>} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="💰 Owed to owner (rent collected, not yet paid out)">
          <Table head={['Month', 'Collected', 'Fee', 'Net to pay', '']} empty={dues.length === 0}>
            {dues.map((d) => (
              <tr key={d.period}>
                <Td>{d.period}{d.period >= month && <span className="ml-1 text-xs text-slate-500">(in progress)</span>}</Td>
                <Td>{money(d.gross)}</Td><Td>{money(d.fee)} ({d.fee_percent}%)</Td>
                <Td className="font-medium">{money(d.net)}</Td>
                <Td>
                  <ActionForm action={payOwner} submitLabel="Mark paid" submitClass="rounded bg-emerald-600 px-2 py-1 text-xs text-white" confirm={`Record payout of ${money(d.net)} for ${d.period}?`}>
                    <input type="hidden" name="owner_id" value={o.id} /><input type="hidden" name="period" value={d.period} />
                  </ActionForm>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Payout history">
          <Table head={['Month', 'Net paid', 'Paid on', 'Reference']} empty={payouts.length === 0}>
            {payouts.map((p) => <tr key={p.id}><Td>{p.period}</Td><Td>{money(p.net)}</Td><Td>{fmtDate(p.paid_on)}</Td><Td>{p.reference ?? '—'}</Td></tr>)}
          </Table>
        </Card>
        <Card title="Properties" className="lg:col-span-2">
          <Table head={['Code', 'Property', 'Rent', 'Status', 'Tenant']} empty={props.length === 0}>
            {props.map((p) => (
              <tr key={p.id}>
                <Td><Link className={link} href={`/properties/${p.id}`}>{p.code}</Link></Td><Td>{p.name}</Td><Td>{money(p.monthly_rent)}</Td>
                <Td><Badge value={p.status} /></Td>
                <Td>{p.tenant ? <Link className={link} href={`/tenants/${p.tenant_id}`}>{p.tenant}</Link> : '—'}</Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Owner details" className="lg:col-span-2"><OwnerForm owner={o} /></Card>
      </div>
    </>
  );
}
