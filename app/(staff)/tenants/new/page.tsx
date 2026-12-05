import { Card, PageHeader } from '@/components/ui';
import { TenantForm } from '@/components/forms';

export default function NewTenant() {
  return (
    <>
      <PageHeader title="Add a new tenant" subtitle="After saving, create a lease to put them in a property. They get an access code for the tenant portal." />
      <Card><TenantForm /></Card>
    </>
  );
}
