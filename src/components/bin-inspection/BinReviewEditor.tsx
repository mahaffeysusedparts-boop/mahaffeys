import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import type { BinCycle, BinDeductionCatalog, BinSelection } from '@/types/binDeductions';
import { binInspectionService } from '@/services/binInspectionService';
import { resolveBinSelections } from '@/utils/binDeductionRules';
import { itemDeductionTotal } from '@/utils/weighingContract';
import { useEditableBinCatalog } from '@/hooks/useEditableBinCatalog';
import { BinReviewEvidence } from '@/components/intake/BinInspectionSummary';
import { BinPresetBoard } from './BinPresetBoard';

function selectionsFromReview(cycle: BinCycle, catalog?: BinDeductionCatalog): BinSelection[] {
  return cycle.review?.items.map(item => ({
    itemId: item.itemId,
    quantity: item.quantity,
    ...(catalog?.items.find(rule => rule.id === item.itemId)?.mode === 'RANGED' ? { poundsPerUnit: item.poundsPerUnit } : {}),
  })) ?? [];
}

export function BinReviewEditor({ cycle, embedded = false }: { cycle: BinCycle; embedded?: boolean }) {
  const queryClient = useQueryClient();
  const presets = useEditableBinCatalog();
  const catalog = presets.catalog;
  const [expectedRevision, setExpectedRevision] = useState(cycle.review?.revision ?? 0);
  const [selections, setSelections] = useState<BinSelection[]>(() => selectionsFromReview(cycle, catalog));
  const [status, setStatus] = useState(cycle.review ? 'Saved on server' : 'Unsaved');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  const locked = !cycle.open;
  const reviewKey = `${cycle.review?.revision ?? 0}:${cycle.review?.items.map(item => `${item.itemId}:${item.quantity}:${item.poundsPerUnit}`).join(',') ?? ''}`;
  useEffect(() => {
    const offline = () => { if (dirty && !sending) setStatus('Offline — not submitted'); };
    const online = () => { if (dirty && !sending) setStatus('Unsaved'); };
    window.addEventListener('offline', offline); window.addEventListener('online', online);
    return () => { window.removeEventListener('offline', offline); window.removeEventListener('online', online); };
  }, [dirty, sending]);
  useEffect(() => {
    if (dirtyRef.current || sending || !catalog) return;
    setExpectedRevision(cycle.review?.revision ?? 0);
    setSelections(selectionsFromReview(cycle, catalog));
  }, [reviewKey, sending, catalog, cycle]);
  const choose = (next: BinSelection[]) => {
    setSelections(next);
    setDirty(true);
    setStatus(navigator.onLine ? 'Unsaved' : 'Offline — not submitted');
    setError('');
  };
  let total: number | null = null;
  try { if (catalog) total = itemDeductionTotal(resolveBinSelections(catalog, selections)); } catch { /* Display invalid policy input without pretending it is a saved total. */ }
  const submit = async (empty = false) => {
    if (!catalog) return;
    if (!navigator.onLine) { setStatus('Offline — not submitted'); return; }
    setSending(true); setStatus('Sending'); setError('');
    try {
      const savedCatalog = await presets.flush();
      const review = await binInspectionService.submit(cycle.cycleId, expectedRevision, savedCatalog?.revision ?? catalog.revision, empty ? [] : selections);
      setExpectedRevision(review.revision); setDirty(false); if (empty) setSelections([]);
      setStatus('Saved on server');
      await queryClient.invalidateQueries({ queryKey: ['bin-inspections'] });
    } catch (submitError) { setStatus(navigator.onLine ? 'Failed / Retry' : 'Offline — not submitted'); setError(submitError instanceof Error ? submitError.message : 'Server did not confirm submission'); }
    finally { setSending(false); }
  };
  const reload = () => {
    setExpectedRevision(cycle.review?.revision ?? 0);
    setSelections(selectionsFromReview(cycle, catalog));
    setDirty(false); setError(''); setStatus(cycle.review ? 'Saved on server' : 'Unsaved');
    presets.reload();
  };
  const shell = embedded
    ? 'space-y-4 rounded-2xl border border-teal-800 bg-slate-950 p-4 text-slate-100'
    : 'space-y-5 rounded-3xl border border-teal-200 bg-white p-4 text-slate-900 shadow-sm sm:p-7';
  return <section className={shell}>
    {embedded ? <header><h3 className="text-lg font-extrabold text-teal-200">Bin deductions for this load</h3><p className="mt-1 text-sm text-slate-300">Tap + for each bin, barrel, or other item on the truck. Weights marked Estimate are typical empty weights you can change. Apply the deduction before confirming. Paid tickets keep what was saved.</p></header> : <header><p className="text-sm font-bold uppercase tracking-wider text-teal-700">Ticket {cycle.ticketId} · Load {cycle.number}</p><h2 className="text-2xl font-extrabold text-slate-900">{cycle.sellerName}</h2><p className="text-slate-600">Plate {cycle.plate || 'not recorded'} · IN {cycle.inLbs.toLocaleString()} lb</p></header>}
    {(locked || (cycle.review?.revision ?? 0) > expectedRevision) && <p role="alert" className={embedded ? 'rounded-xl bg-amber-500/15 p-3 text-amber-100' : 'rounded-xl bg-amber-50 p-3 text-amber-900'}>{locked ? 'Read-only: this review cannot be edited.' : 'A newer review is saved on server. Reload before correcting.'}</p>}
    {presets.query.isPending && <p>Loading deduction presets…</p>}
    {presets.query.isError && <p role="alert">Could not load presets. <Button type="button" variant="outline" className="ml-2 h-11" onClick={() => presets.query.refetch()}>Retry</Button></p>}
    {catalog && <BinPresetBoard tone={embedded ? 'dark' : 'light'} catalog={catalog} onCatalogChange={presets.update} selections={locked ? undefined : selections} onSelectionsChange={locked ? undefined : choose} disabled={sending} listClassName="max-h-[32rem] overflow-y-auto pr-1" />}
    {presets.message && <p role="status" className={embedded ? 'text-sm text-amber-200' : 'text-sm text-teal-800'}>{presets.message}</p>}
    <div className={embedded ? 'flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-teal-900 p-4 text-white' : 'flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-teal-800 p-4 text-white'}><p className="font-bold">Draft deduction total: {total === null ? 'Invalid selections' : `${total.toLocaleString()} lb`}</p><p role="status">{dirty && status === 'Saved on server' ? 'Unsaved' : status}</p></div>
    {cycle.review && <div className={embedded ? 'rounded-2xl border border-teal-800 p-4 text-sm text-slate-200' : 'rounded-2xl border border-teal-200 p-4 text-sm text-slate-700'}><p className="mb-2 font-bold">Latest server review</p><BinReviewEvidence review={cycle.review} /></div>}
    {error && <p role="alert" className={embedded ? 'text-red-300' : 'text-red-700'}>{error}</p>}
    {!locked && <div className="flex flex-wrap gap-3"><Button type="button" className="h-14 rounded-xl bg-teal-700 px-6 text-white hover:bg-teal-600" disabled={sending || total === null || !catalog} onClick={() => submit()}>{embedded ? 'Apply deductions to this load' : 'Submit bin review'}</Button><Button type="button" variant="outline" className={embedded ? 'h-14 rounded-xl border-teal-700 bg-slate-950 text-teal-100 hover:bg-slate-900' : 'h-14 rounded-xl border-teal-300 bg-white text-teal-800 hover:bg-teal-50 hover:text-teal-900'} disabled={sending} onClick={() => submit(true)}>No deduction items found</Button><Button type="button" variant="ghost" className={embedded ? 'h-14 rounded-xl text-teal-100 hover:bg-slate-900' : 'h-14 rounded-xl text-teal-800 hover:bg-teal-50 hover:text-teal-900'} disabled={sending} onClick={reload}>Reload saved review</Button></div>}
    {locked && <p className={embedded ? 'text-sm text-slate-400' : 'text-sm text-slate-600'}>Preset changes above are for the next load. This saved review stays as it was.</p>}
  </section>;
}
