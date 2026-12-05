'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const ITEMS = [
  ['/dashboard', 'Dashboard', '📊'],
  ['/assistant', 'AI Assistant', '🤖'],
  ['/properties', 'Properties', '🏢'],
  ['/tenants', 'Tenants', '👥'],
  ['/leases', 'Leases', '📄'],
  ['/payments', 'Rent payments', '💳'],
  ['/owners', 'Owners', '🧑‍💼'],
  ['/maintenance', 'Maintenance', '🛠️'],
  ['/move-outs', 'Move-out notices', '📦'],
] as const;

export function Nav({ badges }: { badges: Record<string, number> }) {
  const path = usePathname();
  return (
    <nav className="space-y-1">
      {ITEMS.map(([href, label, icon]) => {
        const active = path === href || path.startsWith(href + '/');
        const n = badges[href] ?? 0;
        return (
          <Link key={href} href={href}
            className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${active ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800 hover:text-white'}`}>
            <span aria-hidden>{icon}</span>
            <span className="flex-1">{label}</span>
            {n > 0 && <span className={`rounded-full px-2 text-xs ${active ? 'bg-white/20' : 'bg-red-500 text-white'}`}>{n}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
