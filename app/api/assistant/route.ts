import Anthropic from '@anthropic-ai/sdk';
import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { assistantConfigured, chat } from '@/lib/assistant';

export const runtime = 'nodejs';
export const maxDuration = 300;

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'Please sign in again.' }, { status: 401 });
  if (!assistantConfigured())
    return NextResponse.json(
      { error: 'The AI assistant is not set up yet. Add ANTHROPIC_API_KEY to the .env.local file and restart the app.' },
      { status: 503 },
    );
  const body = await req.json().catch(() => null);
  const message = typeof body?.message === 'string' ? body.message.trim() : '';
  if (!message) return NextResponse.json({ error: 'Message is empty.' }, { status: 400 });
  if (message.length > 4000) return NextResponse.json({ error: 'Message is too long.' }, { status: 400 });
  try {
    const result = await chat(session, typeof body?.conversationId === 'string' ? body.conversationId : undefined, message);
    return NextResponse.json(result);
  } catch (e) {
    console.error('assistant error', e);
    let msg = 'The assistant had a problem. Please try again.';
    if (e instanceof Anthropic.AuthenticationError) msg = 'The AI key is invalid. Check ANTHROPIC_API_KEY.';
    else if (e instanceof Anthropic.RateLimitError) msg = 'The assistant is busy (rate limited). Try again in a minute.';
    else if (e instanceof Anthropic.APIConnectionError) msg = 'Could not reach the AI service. Check the internet connection.';
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
