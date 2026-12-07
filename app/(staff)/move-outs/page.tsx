import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { Badge, Card, PageHeader, Table, Td, link } from '@/components/ui';
import { updateMoveOut } from '@/app/actions';
import { all } from '@/lib/db';
import { fmtDate } from '@/lib/dates';

export default function MoveOuts() {
  const rows = all<{ id: number; lease_id: number; move_out_date: string; reason: string | null; status: string; created_at: string; tenant: string; tenant_id: number; code: string; property_id: number }>(
    `SELECT n.id, n.lease_id, n.move_out_date, n.reason, n.status, n.created_at, t.full_name AS tenant, t.id AS tenant_id, p.code, p.id AS property_id
       FROM move_out_notices n JOIN leases l ON l.id=n.lease_id JOIN tenants t ON t.id=l.tenant_id JOIN properties p ON p.id=l.property_id
      ORDER BY CASE n.status WHEN 'pending' THEN 0 WHEN 'acknowledged' THEN 1 ELSE 2 END, n.move_out_date LIMIT 300`);
  return (
    <>
      <PageHeader title="Move-out notices" subtitle="Acknowledge new notices; mark completed once the tenant has left (ends the lease and makes the property available)." />
      <Card>
        <Table head={['Received', 'Tenant', 'Property', 'Moving out', 'Reason', 'Status', '']} empty={rows.length === 0}>
          {rows.map((n) => (
            <tr key={n.id}>
              <Td>{fmtDate(n.created_at)}</Td>
              <Td><Link className={link} href={`/tenants/${n.tenant_id}`}>{n.tenant}</Link></Td>
              <Td><Link className={link} href={`/properties/${n.property_id}`}>{n.code}</Link></Td>
              <Td className="font-medium">{fmtDate(n.move_out_date)}</Td>
              <Td className="!whitespace-normal max-w-xs">{n.reason ?? '—'}</Td>
              <Td><Badge value={n.status} /></Td>
              <Td>
                <div className="flex gap-1">
                  {n.status === 'pending' && <ActionForm action={updateMoveOut} submitLabel="Acknowledge" submitClass="rounded bg-blue-600 px-2 py-1 text-xs text-white"><input type="hidden" name="id" value={n.id} /><input type="hidden" name="status" value="acknowledged" /></ActionForm>}
                  {n.status !== 'completed' && <ActionForm action={updateMoveOut} submitLabel="Tenant left — complete" submitClass="rounded bg-emerald-600 px-2 py-1 text-xs text-white" confirm="Mark completed? This ends the lease and makes the property available."><input type="hidden" name="id" value={n.id} /><input type="hidden" name="status" value="completed" /></ActionForm>}
                </div>
              </Td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
