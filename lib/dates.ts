export const GRACE_DAYS = 5;

export function todayISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseISO(s: string): Date {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(s: string, days: number): string {
  const d = parseISO(s);
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

export function addMonths(s: string, months: number): string {
  const d = parseISO(s);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, last));
  return todayISO(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseISO(b).getTime() - parseISO(a).getTime()) / 86400000);
}

export function isValidISO(s: unknown): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(parseISO(s).getTime());
}

/** Due dates (YYYY-MM-DD) of each monthly rent instalment from lease start up to `upTo` (inclusive). */
export function dueDates(start: string, end: string, dueDay: number, upTo: string): string[] {
  const out: string[] = [];
  const s = parseISO(start);
  let y = s.getFullYear();
  let m = s.getMonth();
  const limit = upTo < end ? upTo : end;
  for (let i = 0; i < 600; i++) {
    const last = new Date(y, m + 1, 0).getDate();
    const due = todayISO(new Date(y, m, Math.min(dueDay, last)));
    // The first instalment is due on the start date if the due day already passed that month.
    const effective = due < start ? start : due;
    if (effective > limit) break;
    out.push(effective);
    m++;
    if (m > 11) { m = 0; y++; }
  }
  return out;
}

export function money(n: number | null | undefined): string {
  const v = Number(n || 0);
  return v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtDate(s: string | null | undefined): string {
  if (!s) return '—';
  return parseISO(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}
