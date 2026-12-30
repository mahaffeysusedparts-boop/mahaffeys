import type { Ticket } from '@/types/scrap';
import { payoutDifferenceLabel } from '@/utils/ticketAmend';

function show(value: unknown): string {
  if (value == null || value === '') return '—';
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return `${value.length} item${value.length === 1 ? '' : 's'}`;
  if (typeof value === 'object') {
    return Object.entries(value as Record<string, unknown>)
      .filter(([key, entry]) => key !== 'complianceCaptures' && entry != null && entry !== '' && typeof entry !== 'object')
      .map(([key, entry]) => `${key}: ${String(entry)}`)
      .join(' · ') || 'updated';
  }
  return String(value);
}

function changedSummary(before: unknown, after: unknown): { before: string; after: string } {
  if (before && after && typeof before === 'object' && typeof after === 'object' && !Array.isArray(before) && !Array.isArray(after)) {
    const keys = [...new Set([...Object.keys(before as object), ...Object.keys(after as object)])];
    const changed = keys.filter((key) => JSON.stringify((before as Record<string, unknown>)[key] ?? null) !== JSON.stringify((after as Record<string, unknown>)[key] ?? null));
    const pick = (source: unknown) => changed.map((key) => `${key}: ${show((source as Record<string, unknown>)[key])}`).join(' · ') || '—';
    return { before: pick(before), after: pick(after) };
  }
  return { before: show(before), after: show(after) };
}

export function TicketEditHistory({ ticket }: { ticket: Ticket }) {
  const history = ticket.adminEditHistory ?? [];
  if (!ticket.adminEdited && !history.length && !ticket.payoutSettlement) return null;
  return (
    <section className="min-w-0 space-y-3 overflow-hidden rounded-2xl border border-amber-700/50 bg-amber-950/30 p-4 text-sm text-amber-50">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-amber-400 px-2 py-1 text-[11px] font-black uppercase tracking-wide text-slate-950">Edited by admin</span>
        {payoutDifferenceLabel(ticket.payoutSettlement) && <span className="text-amber-100">{payoutDifferenceLabel(ticket.payoutSettlement)}</span>}
      </div>
      {ticket.buying?.payment && ticket.payoutSettlement && ticket.payoutSettlement.status !== 'BALANCED' && (
        <p className="text-xs text-amber-100">Original amount paid: ${ticket.payoutSettlement.originalPaid.toFixed(2)}. Corrected purchase total: ${ticket.payoutSettlement.correctedPayout.toFixed(2)}. The original payment record was kept.</p>
      )}
      {history.length === 0 ? <p className="text-xs text-amber-200">No edit history is stored on this copy yet.</p> : (
        <ol className="space-y-3">
          {history.map((edit) => (
            <li key={edit.id} className="rounded-xl border border-amber-800/60 bg-slate-950/60 p-3">
              <p className="font-semibold text-white">{edit.by} · {new Date(edit.at).toLocaleString()}</p>
              <p className="mt-1 text-amber-100">Reason: {edit.reason}</p>
              <ul className="mt-2 space-y-1 text-xs text-slate-200">
                {edit.changes.map((change) => {
                  const summary = changedSummary(change.before, change.after);
                  return <li key={`${edit.id}-${change.field}`} className="break-words"><span className="font-mono text-amber-200">{change.field}</span>: {summary.before} → {summary.after}</li>;
                })}
              </ul>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
