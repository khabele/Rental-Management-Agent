'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import type { Reminder } from '@/lib/reminders';

const ICON: Record<Reminder['kind'], string> = {
  lease: '📄', maintenance: '🛠️', rent: '💸', owner: '🧑‍💼', moveout: '📦', payment_check: '✅',
};
const LABEL: Record<Reminder['kind'], string> = {
  lease: 'Leases to renew', maintenance: 'Open maintenance', rent: 'Rent not received',
  owner: 'Owners not paid', moveout: 'Move-out notices', payment_check: 'Payments to confirm',
};

/** Pops up once per sign-in session with what needs attention; the bell reopens it any time. */
export function ReminderPopup({ reminders }: { reminders: Reminder[] }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (reminders.length && !sessionStorage.getItem('reminders-seen')) {
      setOpen(true);
      sessionStorage.setItem('reminders-seen', '1');
    }
  }, [reminders.length]);

  const groups = (Object.keys(LABEL) as Reminder['kind'][])
    .map((k) => ({ kind: k, items: reminders.filter((r) => r.kind === k) }))
    .filter((g) => g.items.length);
  const high = reminders.filter((r) => r.severity === 'high').length;

  return (
    <>
      <button onClick={() => setOpen(true)} className="relative rounded-full p-2 text-xl hover:bg-slate-100" title="Reminders" aria-label="Reminders">
        🔔
        {reminders.length > 0 && (
          <span className={`absolute -right-1 -top-1 min-w-5 rounded-full px-1.5 text-xs text-white ${high ? 'bg-red-600' : 'bg-amber-500'}`}>{reminders.length}</span>
        )}
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/40 p-4 pt-16" onClick={() => setOpen(false)}>
          <div className="max-h-[80vh] w-full max-w-2xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold">🔔 Your assistant's reminders</h2>
                <p className="text-sm text-slate-500">{reminders.length} item(s) need attention{high ? `, ${high} high priority` : ''}.</p>
              </div>
              <button onClick={() => setOpen(false)} className="rounded-lg px-3 py-1 text-slate-500 hover:bg-slate-100">Close</button>
            </div>
            <div className="max-h-[60vh] space-y-5 overflow-y-auto p-5">
              {groups.length === 0 && <p className="text-sm text-slate-500">All clear — nothing needs attention. 🎉</p>}
              {groups.map((g) => (
                <div key={g.kind}>
                  <h3 className="mb-2 text-sm font-semibold text-slate-700">{ICON[g.kind]} {LABEL[g.kind]} ({g.items.length})</h3>
                  <ul className="space-y-1">
                    {g.items.slice(0, 8).map((r, i) => (
                      <li key={i}>
                        <Link href={r.href} onClick={() => setOpen(false)} className="flex items-start gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50">
                          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${r.severity === 'high' ? 'bg-red-500' : r.severity === 'medium' ? 'bg-amber-500' : 'bg-slate-300'}`} />
                          <span className="text-sm"><span className="font-medium">{r.title}</span><br /><span className="text-slate-500">{r.detail}</span></span>
                        </Link>
                      </li>
                    ))}
                    {g.items.length > 8 && <li className="px-2 text-xs text-slate-500">…and {g.items.length - 8} more (see Dashboard)</li>}
                  </ul>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2 border-t px-5 py-3">
              <Link href="/assistant?q=What%20needs%20my%20attention%20today%3F" onClick={() => setOpen(false)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700">Ask the AI assistant to plan my day</Link>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
