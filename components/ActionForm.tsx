'use client';
import { useActionState, type ReactNode } from 'react';
import { useFormStatus } from 'react-dom';
import { btnPrimary } from './ui';

export type FormState = { error?: string; ok?: string } | undefined;

function Submit({ label, className }: { label: string; className?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={className ?? btnPrimary}>
      {pending ? 'Saving…' : label}
    </button>
  );
}

export function ActionForm({
  action, children, submitLabel = 'Save', className = '', grid = true, submitClass, confirm,
}: {
  action: (state: FormState, fd: FormData) => Promise<FormState>;
  children?: ReactNode;
  submitLabel?: string;
  className?: string;
  grid?: boolean;
  submitClass?: string;
  confirm?: string;
}) {
  const [state, formAction] = useActionState(action, undefined);
  return (
    <form
      action={formAction}
      className={className}
      onSubmit={(e) => { if (confirm && !window.confirm(confirm)) e.preventDefault(); }}
    >
      {state?.error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{state.error}</div>}
      {state?.ok && <div className="mb-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{state.ok}</div>}
      {children && <div className={grid ? 'grid grid-cols-1 gap-4 sm:grid-cols-2' : ''}>{children}</div>}
      <div className={children ? 'mt-5' : ''}>
        <Submit label={submitLabel} className={submitClass} />
      </div>
    </form>
  );
}
