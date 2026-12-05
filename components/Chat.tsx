'use client';
import { useEffect, useRef, useState } from 'react';

type Msg = { role: 'user' | 'assistant' | 'error'; text: string; actions?: string[] };

function render(text: string) {
  // Minimal, safe formatting: **bold**, line breaks, bullet lists. No HTML injection.
  return text.split('\n').map((line, i) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g).map((p, j) =>
      p.startsWith('**') && p.endsWith('**') ? <strong key={j}>{p.slice(2, -2)}</strong> : <span key={j}>{p}</span>);
    return <div key={i} className={line.trim() === '' ? 'h-2' : /^\s*[-*•]\s/.test(line) ? 'pl-3' : ''}>{parts}</div>;
  });
}

export function Chat({ suggestions, intro, initialQuestion }: { suggestions: string[]; intro: string; initialQuestion?: string }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | undefined>();
  const endRef = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages, busy]);

  async function send(text: string) {
    const msg = text.trim();
    if (!msg || busy) return;
    setInput('');
    setMessages((m) => [...m, { role: 'user', text: msg }]);
    setBusy(true);
    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg, conversationId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Request failed');
      setConversationId(data.conversationId);
      setMessages((m) => [...m, { role: 'assistant', text: data.reply, actions: data.actions }]);
    } catch (e) {
      setMessages((m) => [...m, { role: 'error', text: e instanceof Error ? e.message : 'Something went wrong.' }]);
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialQuestion && !asked.current) { asked.current = true; send(initialQuestion); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion]);

  return (
    <div className="flex h-[calc(100vh-11rem)] min-h-[420px] flex-col rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b px-4 py-2 text-sm">
        <span className="text-slate-500">🤖 AI assistant</span>
        <button className="text-blue-700 hover:underline" onClick={() => { setMessages([]); setConversationId(undefined); }}>New conversation</button>
      </div>
      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {messages.length === 0 && (
          <div className="mx-auto max-w-xl py-6 text-center">
            <p className="text-slate-600">{intro}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {suggestions.map((s) => (
                <button key={s} onClick={() => send(s)} className="rounded-full border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">{s}</button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
              m.role === 'user' ? 'bg-blue-600 text-white' : m.role === 'error' ? 'border border-red-200 bg-red-50 text-red-700' : 'bg-slate-100 text-slate-800'}`}>
              {render(m.text)}
              {m.actions && m.actions.length > 0 && (
                <div className="mt-2 border-t border-slate-200 pt-1 text-xs text-slate-500">Used: {Array.from(new Set(m.actions)).join(', ').replaceAll('_', ' ')}</div>
              )}
            </div>
          </div>
        ))}
        {busy && <div className="text-sm text-slate-500">Assistant is working…</div>}
        <div ref={endRef} />
      </div>
      <form className="flex gap-2 border-t p-3" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Type a message…"
          className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none" />
        <button disabled={busy || !input.trim()} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50">Send</button>
      </form>
    </div>
  );
}
