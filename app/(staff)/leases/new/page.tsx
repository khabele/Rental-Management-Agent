import Link from 'next/link';
import { ActionForm } from '@/components/ActionForm';
import { Card, Field, Input, PageHeader, Select, link } from '@/components/ui';
import { createLease } from '@/app/actions';
import { addDays, addMonths, money, todayISO } from '@/lib/dates';
import { availablePropertyOptions, tenantOptions } from '@/lib/ops';

export default async function NewLease({ searchParams }: { searchParams: Promise<{ property?: string; tenant?: string }> }) {
  const sp = await searchParams;
  const props = availablePropertyOptions();
  const tenants = tenantOptions();
  const start = todayISO();
  return (
    <>
      <PageHeader title="New lease" subtitle="Puts a tenant into an available property. The property becomes Occupied." />
      <Card>
        {props.length === 0 ? (
          <p className="text-sm">No available properties. <Link className={link} href="/properties/new">Add a property</Link> first.</p>
        ) : (
          <ActionForm action={createLease} submitLabel="Create lease">
            <Field label="Property (available only) *">
              <Select name="property_id" required defaultValue={sp.property ?? ''}>
                <option value="" disabled>Choose property…</option>
                {props.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.name} ({money(p.monthly_rent)}/mo)</option>)}
              </Select>
            </Field>
            <Field label="Tenant *" hint="New tenant? Add them under Tenants first.">
              <Select name="tenant_id" required defaultValue={sp.tenant ?? ''}>
                <option value="" disabled>Choose tenant…</option>
                {tenants.map((t) => <option key={t.id} value={t.id}>{t.full_name} — {t.email}</option>)}
              </Select>
            </Field>
            <Field label="Start date *"><Input type="date" name="start_date" required defaultValue={start} /></Field>
            <Field label="End date *"><Input type="date" name="end_date" required defaultValue={addDays(addMonths(start, 12), -1)} /></Field>
            <Field label="Monthly rent" hint="Leave blank to use the property's listed rent"><Input type="number" name="monthly_rent" min={1} step="0.01" /></Field>
            <Field label="Deposit" hint="Leave blank to use the property's deposit"><Input type="number" name="deposit" min={0} step="0.01" /></Field>
            <Field label="Rent due day of month"><Input type="number" name="due_day" min={1} max={28} defaultValue="1" /></Field>
            <Field label="Signed lease agreement" hint="PDF, Word or photo, up to 15 MB. You can also upload it later.">
              <Input type="file" name="document" accept=".pdf,.doc,.docx,.jpg,.jpeg,.png" />
            </Field>
          </ActionForm>
        )}
      </Card>
    </>
  );
}
