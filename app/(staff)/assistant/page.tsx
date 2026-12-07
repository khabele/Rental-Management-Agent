import { Chat } from '@/components/Chat';
import { PageHeader } from '@/components/ui';
import { assistantConfigured } from '@/lib/assistant';

export default async function AssistantPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q } = await searchParams;
  return (
    <>
      <PageHeader title="AI Assistant" subtitle="Ask in plain language. It can look things up and take actions (record payments, renew leases, log maintenance, add properties…)." />
      {!assistantConfigured() && (
        <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          The assistant needs an Anthropic API key. Add <code>ANTHROPIC_API_KEY=...</code> to <code>.env.local</code> and restart. Everything else in the dashboard works without it.
        </div>
      )}
      <Chat
        initialQuestion={q}
        intro="Hi! I'm your property management assistant. What would you like to do?"
        suggestions={[
          'What needs my attention today?',
          'Which tenants are behind on rent?',
          'Which leases expire in the next 30 days?',
          'Show available 2-bedroom properties',
          'Which owners haven’t been paid for last month?',
          'List urgent maintenance requests',
        ]}
      />
    </>
  );
}
