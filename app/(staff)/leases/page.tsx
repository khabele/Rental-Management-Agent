import Link from 'next/link';
import { Badge, Card, Input, PageHeader, Pager, Select, Table, Td, btnPrimary, btnSecondary, link } from '@/components/ui';
import { all, get } from '@/lib/db';
import { addDays, daysBetween, fmtDate, money, todayISO } from '@/lib/dates';

const PER_PAGE = 50;

export default async function Leases({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim();
  const view = sp.view ?? 'active';
  const page = Math.max(1, Number(sp.page) || 1);
  const today = todayISO();
  const where: string[] = [];
  const params: string[] = [];
  if (q) { where.push('(p.code LIKE ? OR p.name LIKE ? OR t.full_name LIKE ?)'); params.push(...Array(3).fill(`%${q}%`)); }
  if (view === 'active') where.push("l.status='active'");
  if (view === 'ended') where.push("l.status='ended'");
  if (view === 'expiring') { where.push("l.status='active' AND l.end_date <= ?"); params.push(addDays(today, 60)); }
  if (view === 'nodoc') where.push("l.status='active' AND l.document_path IS NULL");
  const from = `FROM leases l JOIN tenants t ON t.id=l.tenant_id JOIN properties p ON p.id=l.property_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const total = get<{ n: number }>(`SELECT COUNT(*) AS n ${from}`, ...params)?.n ?? 0;
  const rows = all<{ id: number; code: string; property_id: number; tenant: string; tenant_id: number; start_date: string; end_date: string; monthly_rent: number; status: string; document_name: string | null }>(
    `SELECT l.id, p.code, p.id AS property_id, t.full_name AS tenant, t.id AS tenant_id, l.start_date, l.end_date, l.monthly_rent, l.status, l.document_name
     ${from} ORDER BY ${view === 'expiring' ? 'l.end_date' : 'p.code'} LIMIT ${PER_PAGE} OFFSET ${(page - 1) * PER_PAGE}`, ...params);
  const qs = (p: number) => `/leases?${new URLSearchParams({ q, view, page: String(p) })}`;

  return (
    <>
      <PageHeader title="Leases" subtitle={`${total} lease(s)`} actions={<Link className={btnPrimary} href="/leases/new">+ New lease</Link>} />
      <Card>
        <form className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2"><Input name="q" defaultValue={q} placeholder="Search property or tenant…" /></div>
          <Select name="view" defaultValue={view}>
            <option value="active">Active</option>
            <option value="expiring">Expiring within 60 days</option>
            <option value="nodoc">Active, agreement not uploaded</option>
            <option value="ended">Ended</option>
            <option value="all">All</option>
          </Select>
          <div className="flex gap-2"><button className={btnPrimary}>Search</button><Link className={btnSecondary} href="/leases">Clear</Link></div>
        </form>
        <Table head={['Property', 'Tenant', 'Start', 'End', 'Rent', 'Agreement', 'Status']} empty={rows.length === 0}>
          {rows.map((l) => {
            const days = daysBetween(today, l.end_date);
            return (
              <tr key={l.id} className="hover:bg-slate-50">
                <Td><Link className={link} href={`/leases/${l.id}`}>{l.code}</Link></Td>
                <Td><Link className={link} href={`/tenants/${l.tenant_id}`}>{l.tenant}</Link></Td>
                <Td>{fmtDate(l.start_date)}</Td>
                <Td>{fmtDate(l.end_date)}{l.status === 'active' && days <= 60 && <span className={`ml-2 text-xs ${days < 0 ? 'text-red-700' : 'text-amber-700'}`}>{days < 0 ? 'expired' : `${days}d left`}</span>}</Td>
                <Td>{money(l.monthly_rent)}</Td>
                <Td>{l.document_name ? <a className={link} href={`/api/leases/${l.id}/document`} target="_blank">📎 View</a> : <span className="text-amber-700">Missing</span>}</Td>
                <Td><Badge value={l.status} /></Td>
              </tr>
            );
          })}
        </Table>
        <Pager page={page} pages={Math.max(1, Math.ceil(total / PER_PAGE))} makeHref={qs} />
      </Card>
    </>
  );
}
