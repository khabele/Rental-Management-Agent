import { Card, PageHeader } from '@/components/ui';
import { PropertyForm } from '@/components/forms';
import { ownerOptions } from '@/lib/ops';

export default function NewProperty() {
  return (
    <>
      <PageHeader title="Add a newly listed property" subtitle="It will appear as Available until you create a lease for it." />
      <Card><PropertyForm owners={ownerOptions()} /></Card>
    </>
  );
}
