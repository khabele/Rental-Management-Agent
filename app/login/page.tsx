import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { Field, Input } from '@/components/ui';
import { staffLogin, tenantLogin } from '../actions';
import { DEFAULT_STAFF_PASSWORD, staffPassword } from '@/lib/auth';

export default async function Login({ searchParams }: { searchParams: Promise<{ as?: string }> }) {
  const { as } = await searchParams;
  const tenant = as === 'tenant';
  const usingDefault = staffPassword() === DEFAULT_STAFF_PASSWORD;
  return (
    <main className="flex min-h-screen items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="text-3xl">🏠</div>
          <h1 className="mt-2 text-2xl font-semibold">Rental Manager</h1>
          <p className="text-sm text-slate-500">Property management with an AI assistant</p>
        </div>
        <div className="mb-4 grid grid-cols-2 rounded-lg border border-slate-200 bg-white p-1 text-sm">
          <Link href="/login" className={`rounded-md py-2 text-center ${!tenant ? 'bg-blue-600 text-white' : 'text-slate-600'}`}>Staff</Link>
          <Link href="/login?as=tenant" className={`rounded-md py-2 text-center ${tenant ? 'bg-blue-600 text-white' : 'text-slate-600'}`}>Tenant</Link>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          {tenant ? (
            <ActionForm action={tenantLogin} submitLabel="Sign in" grid={false}>
              <div className="space-y-4">
                <Field label="Email"><Input name="email" type="email" required autoComplete="email" /></Field>
                <Field label="Access code" hint="The 6-digit code you received from the office."><Input name="code" inputMode="numeric" required /></Field>
              </div>
            </ActionForm>
          ) : (
            <ActionForm action={staffLogin} submitLabel="Sign in" grid={false}>
              <Field label="Staff password"><Input name="password" type="password" required autoFocus /></Field>
              {usingDefault && (
                <p className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-800">
                  The default staff password (see README) is still in use. Set ADMIN_PASSWORD in .env.local before going live.
                </p>
              )}
            </ActionForm>
          )}
        </div>
      </div>
    </main>
  );
}
