import Link from 'next/link';
import { Badge, Card, Input, PageHeader, Pager, Select, Table, Td, btnPrimary, btnSecondary, link } from '@/components/ui';
import { all, get } from '@/lib/db';
import { money } from '@/lib/dates';
import { ownerOptions } from '@/lib/ops';

const PER_PAGE = 50;

export default async function Properties({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const q = (sp.q ?? '').trim();
  const status = sp.status ?? '';
  const owner = Number(sp.owner) || 0;
  const page = Math.max(1, Number(sp.page) || 1);

  const where: string[] = [];
  const params: (string | number)[] = [];
  if (q) {
    where.push("(p.code LIKE ? OR p.name LIKE ? OR p.address LIKE ? OR IFNULL(p.city,'') LIKE ? OR IFNULL(t.full_name,'') LIKE ?)");
    params.push(...Array(5).fill(`%${q}%`));
  }
  if (['available', 'occupied', 'unavailable'].includes(status)) { where.push('p.status = ?'); params.push(status); }
  if (owner) { where.push('p.owner_id = ?'); params.push(owner); }
  const from = `FROM properties p JOIN owners o ON o.id=p.owner_id
                LEFT JOIN leases l ON l.property_id=p.id AND l.status='active'
                LEFT JOIN tenants t ON t.id=l.tenant_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`;
  const total = get<{ n: number }>(`SELECT COUNT(*) AS n ${from}`, ...params)?.n ?? 0;
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const rows = all<{ id: number; code: string; name: string; address: string; city: string | null; type: string; bedrooms: number; monthly_rent: number; status: string; owner_id: number; owner: string; tenant_id: number | null; tenant: string | null; end_date: string | null }>(
    `SELECT p.id, p.code, p.name, p.address, p.city, p.type, p.bedrooms, p.monthly_rent, p.status,
            o.id AS owner_id, o.name AS owner, t.id AS tenant_id, t.full_name AS tenant, l.end_date
     ${from} ORDER BY p.code LIMIT ${PER_PAGE} OFFSET ${(page - 1) * PER_PAGE}`, ...params);
  const owners = ownerOptions();
  const qs = (p: number) => `/properties?${new URLSearchParams({ q, status, owner: owner ? String(owner) : '', page: String(p) })}`;

  return (
    <>
      <PageHeader title="Properties" subtitle={`${total} propert${total === 1 ? 'y' : 'ies'} found`}
        actions={<Link href="/properties/new" className={btnPrimary}>+ Add property</Link>} />
      <Card>
        <form className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-4">
          <Input name="q" defaultValue={q} placeholder="Search code, name, address, tenant…" />
          <Select name="status" defaultValue={status}>
            <option value="">All statuses</option>
            <option value="available">Available</option>
            <option value="occupied">Occupied</option>
            <option value="unavailable">Unavailable</option>
          </Select>
          <Select name="owner" defaultValue={owner || ''}>
            <option value="">All owners</option>
            {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </Select>
          <div className="flex gap-2"><button className={btnPrimary}>Search</button><Link className={btnSecondary} href="/properties">Clear</Link></div>
        </form>
        <Table head={['Code', 'Property', 'Type', 'Rent', 'Status', 'Tenant staying', 'Owner']} empty={rows.length === 0}>
          {rows.map((p) => (
            <tr key={p.id} className="hover:bg-slate-50">
              <Td><Link className={link} href={`/properties/${p.id}`}>{p.code}</Link></Td>
              <Td><div className="font-medium">{p.name}</div><div className="text-xs text-slate-500">{p.address}{p.city ? `, ${p.city}` : ''}</div></Td>
              <Td>{p.type} · {p.bedrooms} bd</Td>
              <Td>{money(p.monthly_rent)}</Td>
              <Td><Badge value={p.status} /></Td>
              <Td>{p.tenant ? <Link className={link} href={`/tenants/${p.tenant_id}`}>{p.tenant}</Link> : <span className="text-slate-400">—</span>}</Td>
              <Td><Link className={link} href={`/owners/${p.owner_id}`}>{p.owner}</Link></Td>
            </tr>
          ))}
        </Table>
        <Pager page={page} pages={pages} makeHref={qs} />
      </Card>
    </>
  );
}
