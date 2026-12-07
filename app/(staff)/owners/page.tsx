import Link from 'next/link';
import { Card, Input, PageHeader, Table, Td, btnPrimary, link } from '@/components/ui';
import { all } from '@/lib/db';
import { money, todayISO } from '@/lib/dates';
import { ownerDues } from '@/lib/finance';

export default async function Owners({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const q = ((await searchParams).q ?? '').trim();
  const rows = all<{ id: number; name: string; email: string | null; phone: string | null; fee_percent: number; total: number; occupied: number; available: number }>(
    `SELECT o.id, o.name, o.email, o.phone, o.fee_percent, COUNT(p.id) AS total,
            COALESCE(SUM(p.status='occupied'),0) AS occupied, COALESCE(SUM(p.status='available'),0) AS available
       FROM owners o LEFT JOIN properties p ON p.owner_id=o.id
      WHERE o.name LIKE ? OR IFNULL(o.email,'') LIKE ? OR IFNULL(o.phone,'') LIKE ?
      GROUP BY o.id ORDER BY o.name`, `%${q}%`, `%${q}%`, `%${q}%`);
  const month = todayISO().slice(0, 7);
  const due = new Map<number, { past: number; current: number }>();
  for (const d of ownerDues()) {
    const e = due.get(d.owner_id) ?? { past: 0, current: 0 };
    if (d.period < month) e.past += d.net; else e.current += d.net;
    due.set(d.owner_id, e);
  }
  return (
    <>
      <PageHeader title="Owners" subtitle={`${rows.length} owner(s)`} actions={<Link className={btnPrimary} href="/owners/new">+ Add owner</Link>} />
      <Card>
        <form className="mb-4 flex gap-2"><Input name="q" defaultValue={q} placeholder="Search owners…" /><button className={btnPrimary}>Search</button></form>
        <Table head={['Owner', 'Contact', 'Properties', 'Occupied', 'Available', 'Fee', 'Unpaid (past months)', 'Accruing this month']} empty={rows.length === 0}>
          {rows.map((o) => {
            const d = due.get(o.id);
            return (
              <tr key={o.id} className="hover:bg-slate-50">
                <Td><Link className={`${link} font-medium`} href={`/owners/${o.id}`}>{o.name}</Link></Td>
                <Td><div>{o.phone ?? '—'}</div><div className="text-xs text-slate-500">{o.email}</div></Td>
                <Td>{o.total}</Td><Td>{o.occupied}</Td><Td>{o.available}</Td><Td>{o.fee_percent}%</Td>
                <Td className={d?.past ? 'font-medium text-red-700' : ''}>{money(d?.past)}</Td>
                <Td>{money(d?.current)}</Td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
