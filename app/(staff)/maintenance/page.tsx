import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { Badge, Card, Field, Input, PageHeader, Select, Table, Td, Textarea, btnSecondary, link } from '@/components/ui';
import { staffCreateMaintenance, updateMaintenance } from '@/app/actions';
import { all } from '@/lib/db';
import { daysBetween, fmtDate, todayISO } from '@/lib/dates';

export default async function Maintenance({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const status = (await searchParams).status ?? 'active';
  const statuses = status === 'active' ? ['open', 'in_progress'] : status === 'all' ? ['open', 'in_progress', 'resolved'] : [status];
  const rows = all<{ id: number; title: string; description: string | null; priority: string; status: string; created_at: string; property_id: number; code: string; tenant: string | null; tenant_id: number | null; phone: string | null }>(
    `SELECT m.id, m.title, m.description, m.priority, m.status, m.created_at, p.id AS property_id, p.code, t.full_name AS tenant, t.id AS tenant_id, t.phone
       FROM maintenance_requests m JOIN properties p ON p.id=m.property_id LEFT JOIN tenants t ON t.id=m.tenant_id
      WHERE m.status IN (${statuses.map(() => '?').join(',')})
      ORDER BY CASE m.priority WHEN 'urgent' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END, m.created_at LIMIT 300`, ...statuses);
  const today = todayISO();
  return (
    <>
      <PageHeader title="Maintenance requests" subtitle="Requests logged by tenants (portal or assistant) and staff." />
      <div className="grid gap-6 xl:grid-cols-3">
        <Card title={
          <div className="flex gap-1">
            {[['active', 'Open'], ['resolved', 'Resolved'], ['all', 'All']].map(([k, l]) => (
              <Link key={k} href={`/maintenance?status=${k}`} className={`rounded-lg px-3 py-1 text-sm ${status === k || (k === 'active' && ['open', 'in_progress'].includes(status)) ? 'bg-blue-600 text-white' : `${btnSecondary} !py-1`}`}>{l}</Link>
            ))}
          </div>} className="xl:col-span-2">
          <Table head={['Logged', 'Property', 'Issue', 'Tenant', 'Priority', 'Status', 'Update']} empty={rows.length === 0}>
            {rows.map((m) => (
              <tr key={m.id}>
                <Td>{fmtDate(m.created_at)}<div className="text-xs text-slate-500">{daysBetween(m.created_at.slice(0, 10), today)} day(s) ago</div></Td>
                <Td><Link className={link} href={`/properties/${m.property_id}`}>{m.code}</Link></Td>
                <Td className="!whitespace-normal"><div className="font-medium">{m.title}</div>{m.description && <div className="max-w-xs text-xs text-slate-500">{m.description}</div>}</Td>
                <Td>{m.tenant ? <><Link className={link} href={`/tenants/${m.tenant_id}`}>{m.tenant}</Link><div className="text-xs text-slate-500">{m.phone}</div></> : '—'}</Td>
                <Td><Badge value={m.priority} /></Td>
                <Td><Badge value={m.status} /></Td>
                <Td>
                  <div className="flex gap-1">
                    {m.status === 'open' && <ActionForm action={updateMaintenance} submitLabel="Start" submitClass="rounded bg-blue-600 px-2 py-1 text-xs text-white"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="status" value="in_progress" /></ActionForm>}
                    {m.status !== 'resolved' && <ActionForm action={updateMaintenance} submitLabel="Resolved" submitClass="rounded bg-emerald-600 px-2 py-1 text-xs text-white"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="status" value="resolved" /></ActionForm>}
                    {m.status === 'resolved' && <ActionForm action={updateMaintenance} submitLabel="Reopen" submitClass="rounded border px-2 py-1 text-xs"><input type="hidden" name="id" value={m.id} /><input type="hidden" name="status" value="open" /></ActionForm>}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
        <Card title="Log a request">
          <ActionForm action={staffCreateMaintenance} submitLabel="Log request" grid={false}>
            <div className="space-y-4">
              <Field label="Property code *"><Input name="property_code" required placeholder="P-0001" /></Field>
              <Field label="Issue *"><Input name="title" required placeholder="e.g. Leaking kitchen tap" /></Field>
              <Field label="Details"><Textarea name="description" /></Field>
              <Field label="Priority"><Select name="priority" defaultValue="normal"><option value="low">Low</option><option value="normal">Normal</option><option value="urgent">Urgent</option></Select></Field>
            </div>
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
