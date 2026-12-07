import { Nav } from '@/components/Nav';
import { ReminderPopup } from '@/components/ReminderPopup';
import { requireStaff } from '@/lib/auth';
import { getReminders, reminderSummary } from '@/lib/reminders';
import { logout } from '../actions';

export default async function StaffLayout({ children }: { children: React.ReactNode }) {
  await requireStaff();
  const reminders = getReminders();
  const sum = reminderSummary(reminders);
  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 flex-col bg-slate-900 p-4 md:flex">
        <div className="mb-6 px-2 text-lg font-semibold text-white">🏠 Rental Manager</div>
        <Nav badges={{ '/maintenance': sum.maintenance, '/move-outs': sum.moveout, '/payments': sum.payment_check, '/leases': sum.lease }} />
        <form action={logout} className="mt-auto pt-6">
          <button className="w-full rounded-lg px-3 py-2 text-left text-sm text-slate-400 hover:bg-slate-800 hover:text-white">↩ Sign out</button>
        </form>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-200 bg-white px-6 py-3">
          <details className="md:hidden">
            <summary className="cursor-pointer text-sm font-medium">☰ Menu</summary>
            <div className="absolute z-40 mt-2 w-60 rounded-lg bg-slate-900 p-3 shadow-xl">
              <Nav badges={{}} />
            </div>
          </details>
          <span className="hidden text-sm text-slate-500 md:block">Office dashboard</span>
          <ReminderPopup reminders={reminders} />
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
