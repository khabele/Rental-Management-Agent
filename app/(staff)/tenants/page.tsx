import Link from 'next/link';
import { Badge, Card, Input, PageHeader, Pager, Select, Table, Td, btnPrimary, btnSecondary, link } from '@/components/ui';
import { all, get } from '@/lib/db';
import { fmtDate, money } from '@/lib/dates';
import { leaseBalances } from '@/lib/finance';

const PER_PAGE = 50;

export default async function Tenants({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim();
  const show = sp.show ?? 'current';
  const page = Math.max(1, Number(sp.page) || 1);
  const where: string[] = [];
  const params: string[] = [];
  if (q) { where.push("(t.full_name LIKE ? OR t.email LIKE ? OR IFNULL(t.phone,'') LIKE ? OR IFNULL(p.code,'') LIKE ?)"); params.push(...Array(4).fill(`%${q}%`)); }
  if (show === 'current') where.push('l.id IS NOT NULL');
  if (show === 'past') where.push('l.id IS NULL');
  const from = `FROM tenants t LEFT JOIN leases l ON l.tenant_id=t.id AND l.status='active'
                LEFT JOIN properties p ON p.id=l.property_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const total = get<{ n: number }>(`SELECT COUNT(*) AS n ${from}`, ...params)?.n ?? 0;
  const rows = all<{ id: number; full_name: string; email: string; phone: string | null; lease_id: number | null; property_id: number | null; code: string | null; end_date: string | null; has_doc: number }>(
    `SELECT t.id, t.full_name, t.email, t.phone, l.id AS lease_id, p.id AS property_id, p.code, l.end_date, l.document_path IS NOT NULL AS has_doc
     ${from} ORDER BY t.full_name LIMIT ${PER_PAGE} OFFSET ${(page - 1) * PER_PAGE}`, ...params);
  const bal = new Map(leaseBalances().map((b) => [b.lease_id, b]));
  const qs = (p: number) => `/tenants?${new URLSearchParams({ q, show, page: String(p) })}`;

  return (
    <>
      <PageHeader title="Tenants" subtitle={`${total} tenant(s)`} actions={<Link href="/tenants/new" className={btnPrimary}>+ Add tenant</Link>} />
      <Card>
        <form className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <div className="sm:col-span-2"><Input name="q" defaultValue={q} placeholder="Search name, email, phone, property code…" /></div>
          <Select name="show" defaultValue={show}>
            <option value="current">Current tenants</option>
            <option value="past">Past / no active lease</option>
            <option value="all">All</option>
          </Select>
          <div className="flex gap-2"><button className={btnPrimary}>Search</button><Link className={btnSecondary} href="/tenants">Clear</Link></div>
        </form>
        <Table head={['Tenant', 'Contact', 'Property', 'Lease ends', 'Agreement', 'Balance']} empty={rows.length === 0}>
          {rows.map((t) => {
            const b = t.lease_id ? bal.get(t.lease_id) : undefined;
            return (
              <tr key={t.id} className="hover:bg-slate-50">
                <Td><Link className={`${link} font-medium`} href={`/tenants/${t.id}`}>{t.full_name}</Link></Td>
                <Td><div>{t.phone ?? '—'}</div><div className="text-xs text-slate-500">{t.email}</div></Td>
                <Td>{t.code ? <Link className={link} href={`/properties/${t.property_id}`}>{t.code}</Link> : '—'}</Td>
                <Td>{fmtDate(t.end_date)}</Td>
                <Td>{t.lease_id ? (t.has_doc ? <a className={link} href={`/api/leases/${t.lease_id}/document`} target="_blank">📎 View</a> : <span className="text-amber-700">Missing</span>) : '—'}</Td>
                <Td>{b ? (b.overdue > 0 ? <Badge value="overdue" label={`${money(b.overdue)} overdue`} /> : <Badge value="paid" label={b.balance <= 0 ? 'Up to date' : `${money(b.balance)} due`} />) : '—'}</Td>
              </tr>
            );
          })}
        </Table>
        <Pager page={page} pages={Math.max(1, Math.ceil(total / PER_PAGE))} makeHref={qs} />
      </Card>
    </>
  );
}
