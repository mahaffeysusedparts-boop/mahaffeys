import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Scale } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/services/apiClient';
import { materialBinService, type MaterialBinTicketHit } from '@/services/materialBinService';
import {
  actionLabel,
  formatBinLbs,
  formatBinTons,
  nextBinWeight,
  parseBinWeight,
  wouldGoNegative,
  type MaterialBinEvent,
  type MaterialBinRecord,
  type MaterialBinWeightAction,
} from '@/utils/materialBins';

function when(value: string) {
  return new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export default function MaterialBinPage() {
  const { code = '' } = useParams();
  const { isAdmin, user } = useAuth();
  const [bin, setBin] = useState<MaterialBinRecord | null>(null);
  const [events, setEvents] = useState<MaterialBinEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [action, setAction] = useState<MaterialBinWeightAction | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [ticketQuery, setTicketQuery] = useState('');
  const [tickets, setTickets] = useState<MaterialBinTicketHit[]>([]);
  const [correctNote, setCorrectNote] = useState('');
  const [correctBalance, setCorrectBalance] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const result = await materialBinService.get(code);
      setBin(result.bin);
      setEvents(result.events);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not open this bin');
      setBin(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, [code]);

  const parsedAmount = parseBinWeight(amount);
  const preview = useMemo(() => {
    if (!bin || !action || parsedAmount == null) return null;
    return nextBinWeight(action, bin.currentLbs, parsedAmount);
  }, [action, bin, parsedAmount]);

  const submitWeight = async (confirmNegative = false) => {
    if (!bin || !action || parsedAmount == null) {
      toast.error('Enter a weight in pounds');
      return;
    }
    setSaving(true);
    try {
      const result = await materialBinService.weigh(bin.code, {
        action,
        amountLbs: parsedAmount,
        note: note.trim() || undefined,
        confirmNegative,
      });
      setBin(result.bin);
      setEvents((current) => [result.event, ...current]);
      setAction(null);
      setAmount('');
      setNote('');
      toast.success(`${actionLabel(result.event.action)} · ${formatBinLbs(result.bin.currentLbs)} lb now in the bin`);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not save the weight';
      if (error instanceof ApiError && error.status === 409 && isAdmin && preview != null && wouldGoNegative(preview)) {
        if (window.confirm(`${message}\n\nAdministrators can confirm a negative balance.`)) {
          setSaving(false);
          await submitWeight(true);
          return;
        }
      }
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const addFromTicket = async (ticket: MaterialBinTicketHit) => {
    if (!bin) return;
    setSaving(true);
    try {
      const result = await materialBinService.weigh(bin.code, {
        action: 'ADD',
        amountLbs: ticket.netLbs,
        note: `Added from ticket ${ticket.ticketNumber}`,
        sourceTicketId: ticket.id,
      });
      setBin(result.bin);
      setEvents((current) => [result.event, ...current]);
      toast.success(`Added ${formatBinLbs(ticket.netLbs)} lb from ticket ${ticket.ticketNumber}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not add the ticket weight');
    } finally {
      setSaving(false);
    }
  };

  const searchTickets = async () => {
    try {
      const result = await materialBinService.tickets(ticketQuery);
      setTickets(result.tickets);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not look up tickets');
    }
  };

  const correct = async (eventId?: string) => {
    const noteText = correctNote.trim() || (eventId ? 'Reversed mistaken entry' : '');
    if (!bin || !noteText) {
      toast.error('Write a short note for the correction');
      return;
    }
    const balance = correctBalance.trim() ? parseBinWeight(correctBalance) : undefined;
    if (correctBalance.trim() && balance == null) {
      toast.error('Enter the corrected balance in pounds');
      return;
    }
    try {
      const result = await materialBinService.correct(bin.code, {
        eventId,
        balanceLbs: balance ?? undefined,
        note: noteText,
        confirmNegative: isAdmin,
      });
      setBin(result.bin);
      setEvents((current) => [result.event, ...current]);
      setCorrectNote('');
      setCorrectBalance('');
      toast.success('Correction saved');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the correction');
    }
  };

  if (loading) {
    return <div className="app-safe-screen grid min-h-screen place-items-center bg-slate-950 text-slate-300">Opening bin…</div>;
  }
  if (!bin) {
    return (
      <div className="app-safe-screen grid min-h-screen place-items-center bg-slate-950 px-4 text-center text-slate-200">
        <div>
          <p className="text-xl font-bold">This bin QR code is not in the yard app.</p>
          <Link to="/bins" className="mt-4 inline-block text-emerald-400">Back to bins</Link>
        </div>
      </div>
    );
  }

  const readOnly = Boolean(bin.archivedAt);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-20 border-b border-slate-800 bg-slate-950/95 px-4 pb-3 pt-[calc(0.75rem+var(--app-safe-area-top))] backdrop-blur">
        <div className="mx-auto flex max-w-lg items-center justify-between gap-3">
          <Link to="/bins" className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-slate-300">
            <ArrowLeft className="h-5 w-5" />Bins
          </Link>
          <p className="truncate text-sm text-slate-400">{user?.fullName}</p>
        </div>
      </header>

      <main className="mx-auto max-w-lg space-y-5 px-4 py-5 pb-24">
        <section className="rounded-3xl border border-slate-800 bg-slate-900 p-5">
          <p className="text-sm font-bold uppercase tracking-[0.18em] text-emerald-400">{bin.materialName}</p>
          <h1 className="mt-1 text-3xl font-black leading-tight">{bin.name}</h1>
          {bin.location ? <p className="mt-1 text-slate-400">{bin.location}</p> : null}
          {readOnly ? <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-sm font-semibold text-amber-200">This bin is archived. Weights cannot be changed.</p> : null}
          <p className="mt-5 font-mono text-5xl font-black tracking-tight">{formatBinLbs(bin.currentLbs)}</p>
          <p className="text-lg text-slate-300">lb · {formatBinTons(bin.currentLbs)} tons</p>
          <p className="mt-3 text-sm text-slate-400">
            Last updated {bin.updatedByName || '—'} · {when(bin.updatedAt)}
          </p>
        </section>

        {!readOnly ? (
          <section className="grid grid-cols-3 gap-2">
            {([
              ['ADD', 'Add', 'bg-emerald-600'],
              ['REMOVE', 'Remove', 'bg-rose-600'],
              ['SET', 'Set balance', 'bg-sky-600'],
            ] as const).map(([value, label, color]) => (
              <button
                key={value}
                type="button"
                onClick={() => { setAction(value); setAmount(value === 'SET' ? String(bin.currentLbs) : ''); }}
                className={`min-h-20 rounded-2xl px-2 text-lg font-black text-white ${color} ${action === value ? 'ring-4 ring-white/40' : ''}`}
              >
                {label}
              </button>
            ))}
          </section>
        ) : null}

        {action && !readOnly ? (
          <section className="space-y-3 rounded-3xl border border-slate-800 bg-slate-900 p-4">
            <Label htmlFor="bin-weight" className="text-base font-bold">
              {action === 'SET' ? 'Balance in pounds' : 'Pounds'}
            </Label>
            <Input
              id="bin-weight"
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              className="h-16 rounded-2xl bg-slate-950 text-center font-mono text-3xl"
            />
            {preview != null ? (
              <p className={`text-sm ${wouldGoNegative(preview) ? 'font-bold text-amber-300' : 'text-slate-300'}`}>
                After this: {formatBinLbs(preview)} lb
                {wouldGoNegative(preview) ? ' — this would go below zero.' : ''}
              </p>
            ) : null}
            <Textarea value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional note" className="min-h-20 rounded-2xl bg-slate-950" />
            <Button onClick={() => void submitWeight()} disabled={saving} className="h-14 w-full rounded-2xl text-lg font-black">
              {saving ? 'Saving…' : 'Save weight'}
            </Button>
          </section>
        ) : null}

        <section className="space-y-3">
          <h2 className="text-lg font-black">Recent history</h2>
          {events.length === 0 ? <p className="text-slate-400">No changes yet.</p> : null}
          {events.map((event) => (
            <article key={event.id} className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="font-bold">{actionLabel(event.action)}{event.amountLbs != null ? ` ${formatBinLbs(event.amountLbs)} lb` : ''}</p>
                  <p className="text-sm text-slate-400">{event.actorName} · {when(event.createdAt)}</p>
                </div>
                <p className="font-mono text-sm">{formatBinLbs(event.beforeLbs)} → {formatBinLbs(event.afterLbs)}</p>
              </div>
              {event.note ? <p className="mt-2 text-sm text-slate-300">{event.note}</p> : null}
              {isAdmin && ['ADD', 'REMOVE', 'SET', 'CORRECT'].includes(event.action) ? (
                <Button variant="ghost" className="mt-2 h-10 px-0 text-amber-300" onClick={() => void correct(event.id)}>
                  Reverse this entry
                </Button>
              ) : null}
            </article>
          ))}
        </section>

        {!readOnly ? (
          <section className="space-y-3 rounded-3xl border border-slate-800 bg-slate-900 p-4">
            <div className="flex items-center gap-2">
              <Scale className="h-5 w-5 text-slate-400" />
              <h2 className="font-bold">Add from ticket</h2>
            </div>
            <p className="text-sm text-slate-400">Look up a saved weight ticket and add its net pounds. Scale intake is not changed.</p>
            <div className="flex gap-2">
              <Input value={ticketQuery} onChange={(event) => setTicketQuery(event.target.value)} placeholder="Ticket number" className="h-12 rounded-xl bg-slate-950" />
              <Button type="button" variant="outline" className="h-12 rounded-xl" onClick={() => void searchTickets()}>Find</Button>
            </div>
            {tickets.map((ticket) => (
              <button
                key={ticket.id}
                type="button"
                onClick={() => void addFromTicket(ticket)}
                className="flex w-full items-center justify-between rounded-2xl border border-slate-800 bg-slate-950 px-4 py-3 text-left"
              >
                <span>
                  <span className="block font-bold">#{ticket.ticketNumber}</span>
                  <span className="text-xs text-slate-400">{ticket.material || 'No material'} · {when(ticket.weighedAt)}</span>
                </span>
                <span className="font-mono font-bold">{formatBinLbs(ticket.netLbs)} lb</span>
              </button>
            ))}
          </section>
        ) : null}

        {isAdmin ? (
          <section className="space-y-3 rounded-3xl border border-slate-800 bg-slate-900 p-4">
            <h2 className="font-bold">Correct a mistake</h2>
            <p className="text-sm text-slate-400">History stays as written. A correction adds a new audited line.</p>
            <Input value={correctBalance} onChange={(event) => setCorrectBalance(event.target.value)} placeholder="Corrected balance lb" className="h-12 rounded-xl bg-slate-950" />
            <Textarea value={correctNote} onChange={(event) => setCorrectNote(event.target.value)} placeholder="Why this is being corrected" className="rounded-xl bg-slate-950" />
            <Button variant="outline" className="h-12 w-full rounded-xl" onClick={() => void correct()}>Save correction</Button>
          </section>
        ) : null}
      </main>
    </div>
  );
}
