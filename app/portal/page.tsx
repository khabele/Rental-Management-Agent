import { ActionForm } from '@/components/ActionForm';
import { Chat } from '@/components/Chat';
import { Badge, Card, DL, Field, Input, PageHeader, Select, Table, Td, Textarea, btnSecondary, link } from '@/components/ui';
import { tenantMaintenance, tenantMoveOut, tenantPay } from '@/app/actions';
import { requireTenant } from '@/lib/auth';
import { assistantConfigured } from '@/lib/assistant';
import { PAYMENT_METHODS } from '@/lib/constants';
import { all, get } from '@/lib/db';
import { addDays, daysBetween, fmtDate, money, todayISO } from '@/lib/dates';
import { leaseBalances } from '@/lib/finance';
import { activeLeaseForTenant } from '@/lib/ops';

export default async function Portal() {
  const s = await requireTenant();
  const lease = activeLeaseForTenant(s.tenantId);
  const full = lease ? get<{ start_date: string; end_date: string; deposit: number; due_day: number; document_name: string | null }>(
    'SELECT start_date, end_date, deposit, due_day, document_name FROM leases WHERE id=?', lease.id) : undefined;
  const bal = lease ? leaseBalances({ leaseId: lease.id })[0] : undefined;
  const payments = all<{ id: number; amount: number; paid_on: string; method: string; reference: string | null; status: string }>(
    `SELECT pay.id, pay.amount, pay.paid_on, pay.method, pay.reference, pay.status FROM payments pay JOIN leases l ON l.id=pay.lease_id
      WHERE l.tenant_id=? ORDER BY pay.paid_on DESC, pay.id DESC LIMIT 12`, s.tenantId);
  const maint = all<{ id: number; title: string; priority: string; status: string; created_at: string }>(
    'SELECT id, title, priority, status, created_at FROM maintenance_requests WHERE tenant_id=? ORDER BY created_at DESC LIMIT 10', s.tenantId);
  const notice = lease ? get<{ move_out_date: string; status: string }>("SELECT move_out_date, status FROM move_out_notices WHERE lease_id=? AND status != 'completed'", lease.id) : undefined;
  const daysLeft = full ? daysBetween(todayISO(), full.end_date) : 0;

  return (
    <>
      <PageHeader title="My home" subtitle={lease ? `${lease.code} · ${lease.name} · ${lease.address}` : 'You have no active lease.'} />
      {lease && full && bal && (
        <>
          {(bal.overdue > 0 || daysLeft <= 60) && (
            <div className="mb-6 space-y-2">
              {bal.overdue > 0 && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">🔔 You have <b>{money(bal.overdue)}</b> overdue rent. Please pay as soon as possible.</div>}
              {daysLeft <= 60 && !notice && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">🔔 Your lease ends on {fmtDate(full.end_date)} ({daysLeft} days). Contact the office to renew, or give notice below.</div>}
            </div>
          )}
          <div className="grid gap-6 lg:grid-cols-3">
            <div className="space-y-6 lg:col-span-2">
              <div className="grid gap-6 md:grid-cols-2">
                <Card title="My rent">
                  <DL items={[
                    ['Monthly rent', money(lease.monthly_rent)], ['Due', `Day ${full.due_day} of each month`],
                    ['Balance', <span key="b" className={bal.balance > 0 ? 'font-semibold text-red-700' : 'font-semibold text-emerald-700'}>{bal.balance > 0 ? `${money(bal.balance)} owed` : bal.balance < 0 ? `${money(-bal.balance)} credit` : 'Paid up ✓'}</span>],
                    ['Last payment', fmtDate(bal.last_payment)],
                  ]} />
                </Card>
                <Card title="My lease">
                  <DL items={[
                    ['Start', fmtDate(full.start_date)], ['End', fmtDate(full.end_date)], ['Deposit', money(full.deposit)],
                    ['Agreement', full.document_name ? <a key="d" className={link} href={`/api/leases/${lease.id}/document`} target="_blank">📎 Download</a> : 'Not uploaded yet'],
                  ]} />
                </Card>
              </div>
              <Card title="💳 Pay rent">
                <p className="mb-4 text-sm text-slate-600">Pay using your usual method (bank transfer, mobile money or card), then submit the details here. The office confirms it and your balance updates.</p>
                <ActionForm action={tenantPay} submitLabel="Submit payment">
                  <Field label="Amount paid *"><Input name="amount" type="number" min={0.01} step="0.01" required defaultValue={bal.balance > 0 ? bal.balance.toFixed(2) : lease.monthly_rent.toFixed(2)} /></Field>
                  <Field label="Method"><Select name="method">{PAYMENT_METHODS.filter((m) => m !== 'Cash').map((m) => <option key={m}>{m}</option>)}</Select></Field>
                  <Field label="Transaction reference *" wide><Input name="reference" required placeholder="e.g. bank or mobile money confirmation code" /></Field>
                </ActionForm>
              </Card>
              <Card title="🛠️ Report a maintenance problem">
                <ActionForm action={tenantMaintenance} submitLabel="Submit request">
                  <Field label="What is the problem? *"><Input name="title" required placeholder="e.g. Kitchen sink is leaking" /></Field>
                  <Field label="How urgent?"><Select name="priority" defaultValue="normal"><option value="low">Low – can wait</option><option value="normal">Normal</option><option value="urgent">Urgent – safety risk, flooding, no water/power</option></Select></Field>
                  <Field label="Details" wide><Textarea name="description" placeholder="Where is it, since when, anything else we should know" /></Field>
                </ActionForm>
              </Card>
              <Card title="📦 Notice to move out">
                {notice ? (
                  <p className="text-sm">You gave notice to move out on <b>{fmtDate(notice.move_out_date)}</b>. Status: <Badge value={notice.status} /></p>
                ) : (
                  <ActionForm action={tenantMoveOut} submitLabel="Submit notice" submitClass={btnSecondary} confirm="Submit your notice to move out?">
                    <Field label="Move-out date *"><Input type="date" name="move_out_date" required min={todayISO()} defaultValue={addDays(todayISO(), 30)} /></Field>
                    <Field label="Reason (optional)"><Input name="reason" /></Field>
                  </ActionForm>
                )}
              </Card>
              <Card title="My payments">
                <Table head={['Date', 'Amount', 'Method', 'Reference', 'Status']} empty={payments.length === 0}>
                  {payments.map((p) => <tr key={p.id}><Td>{fmtDate(p.paid_on)}</Td><Td>{money(p.amount)}</Td><Td>{p.method}</Td><Td>{p.reference ?? '—'}</Td><Td><Badge value={p.status} /></Td></tr>)}
                </Table>
              </Card>
              <Card title="My maintenance requests">
                <Table head={['Logged', 'Issue', 'Priority', 'Status']} empty={maint.length === 0}>
                  {maint.map((m) => <tr key={m.id}><Td>{fmtDate(m.created_at)}</Td><Td>{m.title}</Td><Td><Badge value={m.priority} /></Td><Td><Badge value={m.status} /></Td></tr>)}
                </Table>
              </Card>
            </div>
            <div className="lg:sticky lg:top-6 lg:self-start">
              {assistantConfigured() ? (
                <Chat intro="Hi! I can help with your rent, payments, repairs or moving out."
                  suggestions={['What is my balance?', 'I want to report a repair', 'I paid my rent', 'When does my lease end?']} />
              ) : (
                <Card title="🤖 Assistant"><p className="text-sm text-slate-500">The chat assistant is not available right now. Use the forms on this page.</p></Card>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
