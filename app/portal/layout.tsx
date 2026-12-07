import { requireTenant } from '@/lib/auth';
import { get } from '@/lib/db';
import { logout } from '../actions';

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const s = await requireTenant();
  const t = get<{ full_name: string }>('SELECT full_name FROM tenants WHERE id=?', s.tenantId);
  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3">
          <span className="font-semibold">🏠 Tenant portal</span>
          <div className="flex items-center gap-4 text-sm">
            <span className="text-slate-600">{t?.full_name}</span>
            <form action={logout}><button className="text-slate-500 hover:text-slate-900">Sign out</button></form>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl p-6">{children}</main>
    </div>
  );
}
