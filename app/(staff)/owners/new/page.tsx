import { Card, PageHeader } from '@/components/ui';
import { OwnerForm } from '@/components/forms';

export default function NewOwner() {
  return (<><PageHeader title="Add a property owner" /><Card><OwnerForm /></Card></>);
}
