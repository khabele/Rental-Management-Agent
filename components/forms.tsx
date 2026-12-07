import { ActionForm } from './ActionForm';
import { Field, Input, Select, Textarea } from './ui';
import { saveOwner, saveProperty, saveTenant } from '@/app/actions';

type Row = Record<string, unknown> | undefined;
const v = (r: Row, k: string) => (r?.[k] == null ? undefined : String(r[k]));

export const PROPERTY_TYPES = ['Apartment', 'House', 'Townhouse', 'Studio', 'Room', 'Commercial', 'Other'];

export function PropertyForm({ owners, property }: { owners: { id: number; name: string }[]; property?: Row }) {
  return (
    <ActionForm action={saveProperty} submitLabel={property ? 'Save changes' : 'Add property'}>
      <input type="hidden" name="id" value={v(property, 'id') ?? ''} />
      {!property && <Field label="Property code" hint="Leave blank to auto-number (P-0001…)"><Input name="code" placeholder="auto" /></Field>}
      <Field label="Property name *"><Input name="name" required defaultValue={v(property, 'name')} placeholder="e.g. Sunset Apartments 4B" /></Field>
      <Field label="Street address *" wide><Input name="address" required defaultValue={v(property, 'address')} /></Field>
      <Field label="City / area"><Input name="city" defaultValue={v(property, 'city')} /></Field>
      <Field label="Type">
        <Select name="type" defaultValue={v(property, 'type') ?? 'Apartment'}>{PROPERTY_TYPES.map((t) => <option key={t}>{t}</option>)}</Select>
      </Field>
      <Field label="Bedrooms"><Input name="bedrooms" type="number" min={0} defaultValue={v(property, 'bedrooms') ?? '1'} /></Field>
      <Field label="Monthly rent *"><Input name="monthly_rent" type="number" min={1} step="0.01" required defaultValue={v(property, 'monthly_rent')} /></Field>
      <Field label="Deposit"><Input name="deposit" type="number" min={0} step="0.01" defaultValue={v(property, 'deposit') ?? '0'} /></Field>
      <Field label="Owner *" hint={owners.length === 0 ? 'Add an owner first (Owners → Add owner).' : undefined}>
        <Select name="owner_id" required defaultValue={v(property, 'owner_id') ?? ''}>
          <option value="" disabled>Choose owner…</option>
          {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </Select>
      </Field>
      {property && property.status !== 'occupied' && (
        <Field label="Status">
          <Select name="status" defaultValue={v(property, 'status')}>
            <option value="available">Available</option>
            <option value="unavailable">Unavailable (off market / repairs)</option>
          </Select>
        </Field>
      )}
      <Field label="Notes" wide><Textarea name="notes" defaultValue={v(property, 'notes')} /></Field>
    </ActionForm>
  );
}

export function TenantForm({ tenant }: { tenant?: Row }) {
  return (
    <ActionForm action={saveTenant} submitLabel={tenant ? 'Save changes' : 'Add tenant'}>
      <input type="hidden" name="id" value={v(tenant, 'id') ?? ''} />
      <Field label="Full name *"><Input name="full_name" required defaultValue={v(tenant, 'full_name')} /></Field>
      <Field label="Email *" hint="Used to sign in to the tenant portal"><Input name="email" type="email" required defaultValue={v(tenant, 'email')} /></Field>
      <Field label="Phone"><Input name="phone" type="tel" defaultValue={v(tenant, 'phone')} /></Field>
      <Field label="ID / passport number"><Input name="id_number" defaultValue={v(tenant, 'id_number')} /></Field>
      <Field label="Emergency contact" wide><Input name="emergency_contact" defaultValue={v(tenant, 'emergency_contact')} placeholder="Name and phone" /></Field>
      <Field label="Notes" wide><Textarea name="notes" defaultValue={v(tenant, 'notes')} /></Field>
    </ActionForm>
  );
}

export function OwnerForm({ owner }: { owner?: Row }) {
  return (
    <ActionForm action={saveOwner} submitLabel={owner ? 'Save changes' : 'Add owner'}>
      <input type="hidden" name="id" value={v(owner, 'id') ?? ''} />
      <Field label="Owner name *"><Input name="name" required defaultValue={v(owner, 'name')} placeholder="Person or company" /></Field>
      <Field label="Email"><Input name="email" type="email" defaultValue={v(owner, 'email')} /></Field>
      <Field label="Phone"><Input name="phone" type="tel" defaultValue={v(owner, 'phone')} /></Field>
      <Field label="Management fee %" hint="Deducted from rent collected before paying the owner"><Input name="fee_percent" type="number" min={0} max={100} step="0.1" defaultValue={v(owner, 'fee_percent') ?? '10'} /></Field>
      <Field label="Bank details for payouts" wide><Textarea name="bank_details" defaultValue={v(owner, 'bank_details')} /></Field>
      <Field label="Notes" wide><Textarea name="notes" defaultValue={v(owner, 'notes')} /></Field>
    </ActionForm>
  );
}
