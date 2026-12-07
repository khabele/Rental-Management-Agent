import fs from 'node:fs';
import path from 'node:path';
import { getSession } from '@/lib/auth';
import { get, UPLOAD_DIR } from '@/lib/db';

export const runtime = 'nodejs';

const TYPES: Record<string, string> = {
  '.pdf': 'application/pdf', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.doc': 'application/msword', '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return new Response('Unauthorized', { status: 401 });
  const { id } = await ctx.params;
  const lease = get<{ tenant_id: number; document_path: string | null; document_name: string | null }>(
    'SELECT tenant_id, document_path, document_name FROM leases WHERE id=?', Number(id));
  // Tenants may only see their own agreements; don't reveal whether other leases exist.
  if (!lease || (session.role === 'tenant' && session.tenantId !== lease.tenant_id)) return new Response('Not found', { status: 404 });
  if (!lease.document_path) return new Response('No agreement uploaded', { status: 404 });
  const file = path.join(UPLOAD_DIR, path.basename(lease.document_path));
  if (!fs.existsSync(file)) return new Response('File missing', { status: 404 });
  const ext = path.extname(file).toLowerCase();
  return new Response(fs.readFileSync(file), {
    headers: {
      'Content-Type': TYPES[ext] ?? 'application/octet-stream',
      'Content-Disposition': `inline; filename="${(lease.document_name ?? 'agreement' + ext).replace(/["\r\n]/g, '')}"`,
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
