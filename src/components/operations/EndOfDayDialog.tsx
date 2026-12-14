import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { yardCloseoutService } from '@/services/yardCloseoutService';
import { yardDate } from '@/utils/yardDates';
import { formatBusinessDate, formatEasternTimestamp, type DayCloseout, type EndOfDayEntry } from '@/utils/yardCloseout';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);

export function EndOfDayDialog({ open, onOpenChange, canEdit }: { open: boolean; onOpenChange: (open: boolean) => void; canEdit: boolean }) {
  const [date, setDate] = useState(() => yardDate(new Date()));
  const [sales, setSales] = useState('');
  const [customers, setCustomers] = useState('');
  const [notes, setNotes] = useState('');
  const [entry, setEntry] = useState<EndOfDayEntry | null>(null);
  const [closeout, setCloseout] = useState<DayCloseout | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) setDate(yardDate(new Date()));
  }, [open]);

  useEffect(() => {
    if (!open || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
    let active = true;
    setLoading(true);
    yardCloseoutService.getEndOfDay(date).then((result) => {
      if (!active) return;
      setEntry(result.entry);
      setSales(result.entry ? String(result.entry.junkyardSales) : '');
      setCustomers(result.entry ? String(result.entry.customerCount) : '');
      setNotes(result.entry?.notes ?? '');
      setCloseout(result.entry ? result.closeout : null);
    }).catch((error: Error) => {
      if (active) toast.error(error.message || 'Could not load this day');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [open, date]);

  const save = async () => {
    const junkyardSales = Number(sales);
    const customerCount = Number(customers);
    if (!Number.isFinite(junkyardSales) || junkyardSales < 0) { toast.error('Enter junkyard sales as a dollar amount'); return; }
    if (!Number.isInteger(customerCount) || customerCount < 0) { toast.error('Enter the number of junkyard customers'); return; }
    setSaving(true);
    try {
      const saved = await yardCloseoutService.saveEndOfDay(date, { junkyardSales, customerCount, notes });
      setEntry(saved.entry);
      setCloseout(saved.closeout);
      toast.success(`Saved ${formatBusinessDate(date)}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save this day');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] w-[calc(100%-1.5rem)] max-w-3xl overflow-y-auto rounded-2xl border-slate-700 bg-slate-900 text-slate-100">
        <DialogHeader>
          <DialogTitle>End of Day</DialogTitle>
          <DialogDescription className="text-slate-400">One close-out per Eastern calendar day. An administrator or yard manager can change it later.</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="eod-date" className="text-xs text-slate-400">Date</Label>
            <Input id="eod-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} className="mt-1 h-11 bg-slate-950 border-slate-700" />
          </div>
          <div>
            <Label htmlFor="eod-sales" className="text-xs text-slate-400">Total junkyard sales ($)</Label>
            <Input id="eod-sales" type="number" min="0" step="0.01" inputMode="decimal" value={sales} disabled={!canEdit || loading} onChange={(event) => setSales(event.target.value)} className="mt-1 h-11 bg-slate-950 border-slate-700" />
          </div>
          <div>
            <Label htmlFor="eod-customers" className="text-xs text-slate-400">Customers in the junkyard</Label>
            <Input id="eod-customers" type="number" min="0" step="1" inputMode="numeric" value={customers} disabled={!canEdit || loading} onChange={(event) => setCustomers(event.target.value)} className="mt-1 h-11 bg-slate-950 border-slate-700" />
          </div>
          <div className="sm:col-span-2">
            <Label htmlFor="eod-notes" className="text-xs text-slate-400">Notes (optional)</Label>
            <Textarea id="eod-notes" value={notes} disabled={!canEdit || loading} onChange={(event) => setNotes(event.target.value)} className="mt-1 bg-slate-950 border-slate-700" />
          </div>
        </div>
        {entry && (
          <p className="text-xs text-slate-400">
            Entered by {entry.enteredByName} · {formatEasternTimestamp(entry.enteredAt)} ET
            {entry.updatedAt !== entry.enteredAt && ` · Updated by ${entry.updatedByName} · ${formatEasternTimestamp(entry.updatedAt)} ET`}
          </p>
        )}
        {!canEdit && <p className="text-xs text-amber-200">Only an administrator or yard manager can save this close-out.</p>}
        {canEdit && <Button onClick={() => void save()} disabled={saving || loading} className="h-11 bg-emerald-600 hover:bg-emerald-500">{saving ? 'Saving…' : entry ? 'Update this day' : 'Save end of day'}</Button>}
        {closeout && <CloseoutSummary closeout={closeout} />}
      </DialogContent>
    </Dialog>
  );
}

function CloseoutSummary({ closeout }: { closeout: DayCloseout }) {
  const rows = [
    ['Scale payouts', money(closeout.scalePayouts.total), `${money(closeout.scalePayouts.cash)} cash · ${money(closeout.scalePayouts.check)} check${closeout.scalePayouts.other ? ` · ${money(closeout.scalePayouts.other)} other` : ''} · ${closeout.scalePayouts.ticketCount} tickets`],
    ['Junkyard sales', money(closeout.junkyardSales), 'From this end-of-day entry'],
    ['Customers', closeout.customers == null ? '—' : String(closeout.customers), 'Counted in the junkyard'],
    ['Average spent per customer', closeout.averageSpentPerCustomer == null ? '—' : money(closeout.averageSpentPerCustomer), 'Junkyard sales ÷ customers'],
    ['Copart net', money(closeout.copartNet), `${closeout.copartSoldCount} car${closeout.copartSoldCount === 1 ? '' : 's'} sold · sale price − Copart charges − tow`],
    ['Mill payments', money(closeout.millPayments), `${closeout.millSettlementCount} settlement${closeout.millSettlementCount === 1 ? '' : 's'}`],
    ['Profit for the day', money(closeout.profit), 'Junkyard sales + Copart net + mill payments − scale payouts'],
  ];
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-950 p-4" aria-label="Day close-out">
      <h3 className="text-sm font-black">{formatBusinessDate(closeout.date)}</h3>
      <p className="mt-1 text-xs text-slate-400">Scale payouts use the Eastern day a completed ticket was paid, or the day it was created when no paid time is recorded.</p>
      <dl className="mt-3 divide-y divide-slate-800">
        {rows.map(([label, value, detail]) => (
          <div key={label} className="flex items-start justify-between gap-3 py-2">
            <div>
              <dt className="text-xs text-slate-400">{label}</dt>
              <dd className="text-[11px] text-slate-500">{detail}</dd>
            </div>
            <dd className={`font-mono text-sm font-bold ${label === 'Profit for the day' && closeout.profit < 0 ? 'text-rose-300' : 'text-emerald-300'}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
